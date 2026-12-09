package online.labdrop.app

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.util.Base64
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import java.io.ByteArrayOutputStream
import java.net.Inet4Address
import java.net.NetworkInterface
import java.util.EnumMap

object NetworkUtils {

    private val EXCLUDED_PREFIXES = listOf(
        "rmnet", "r_rmnet", "ccmni", "iwlan", "epdg", "tun", "tunl", "tap", "ppp", "wg",
        "clat", "v4-", "ipsec", "dummy", "lo", "sit", "p2p", "wwan", "pdp", "radio", "ims",
        "vti", "ip_vti", "usb", "ncm"
    )

    private val HOTSPOT_PREFIXES = listOf(
        "ap", "swlan", "softap", "wlan1", "wlan2", "rndis", "tether"
    )

    private fun isExcludedInterface(name: String): Boolean {
        val lower = name.lowercase()
        return EXCLUDED_PREFIXES.any {
            lower.startsWith(it) ||
                lower.contains("rmnet") ||
                lower.contains("clat") ||
                lower.contains("epdg") ||
                lower.contains("iwlan") ||
                lower.contains("ccmni")
        }
    }

    private fun isHotspotInterface(name: String): Boolean {
        val lower = name.lowercase()
        if (isExcludedInterface(lower)) return false
        return HOTSPOT_PREFIXES.any { lower.startsWith(it) }
    }

    private fun isWifiInterface(name: String): Boolean {
        val lower = name.lowercase()
        if (isExcludedInterface(lower) || isHotspotInterface(lower)) return false
        return lower.startsWith("wlan") || lower.startsWith("wifi") || lower.startsWith("eth") || lower.startsWith("en")
    }

    fun getLocalIpAddress(context: Context? = null): String {
        val hotspot192 = mutableListOf<String>()
        val hotspotOther = mutableListOf<String>()
        val wifi192 = mutableListOf<String>()
        val wifiOther = mutableListOf<String>()
        val otherLan = mutableListOf<String>()

        try {
            val interfaces = NetworkInterface.getNetworkInterfaces()
            while (interfaces.hasMoreElements()) {
                val iface = interfaces.nextElement()
                if (iface.isLoopback || !iface.isUp || iface.isPointToPoint) continue
                val ifName = iface.name?.lowercase() ?: ""
                if (isExcludedInterface(ifName)) continue

                val addresses = iface.inetAddresses
                while (addresses.hasMoreElements()) {
                    val addr = addresses.nextElement()
                    if (addr is Inet4Address && !addr.isLoopbackAddress && addr.isSiteLocalAddress) {
                        val host = addr.hostAddress ?: continue
                        when {
                            isHotspotInterface(ifName) -> {
                                if (host.startsWith("192.168.")) hotspot192.add(host)
                                else hotspotOther.add(host)
                            }
                            isWifiInterface(ifName) -> {
                                if (host.startsWith("192.168.")) wifi192.add(host)
                                else wifiOther.add(host)
                            }
                            else -> {
                                if (host.startsWith("192.168.")) otherLan.add(0, host)
                                else otherLan.add(host)
                            }
                        }
                    }
                }
            }
        } catch (_: Exception) {}

        // 1. Prefer Hotspot / SoftAP IP (especially when both Wi-Fi and Hotspot are active)
        hotspot192.firstOrNull()?.let { return it }
        hotspotOther.firstOrNull()?.let { return it }

        // 2. Query Android ConnectivityManager for active non-VPN Wi-Fi IPv4
        if (context != null) {
            try {
                val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
                if (cm != null) {
                    @Suppress("DEPRECATION")
                    for (network in cm.allNetworks) {
                        val caps = cm.getNetworkCapabilities(network) ?: continue
                        if (!caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) continue
                        if (caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) continue
                        val lp = cm.getLinkProperties(network) ?: continue
                        val candidates = lp.linkAddresses
                            .mapNotNull { it.address }
                            .filterIsInstance<Inet4Address>()
                            .filter { !it.isLoopbackAddress && it.isSiteLocalAddress }
                            .mapNotNull { it.hostAddress }
                        candidates.firstOrNull { it.startsWith("192.168.") }?.let { return it }
                        candidates.firstOrNull()?.let { return it }
                    }
                }
            } catch (_: Exception) {}
        }

        // 3. Fallback to real Wi-Fi / LAN interface scan
        wifi192.firstOrNull()?.let { return it }
        wifiOther.firstOrNull()?.let { return it }
        otherLan.firstOrNull()?.let { return it }

        return "192.168.43.1"
    }

    data class LanDiscoveryTargets(
        val broadcastAddresses: List<String>,
        val candidateHosts: List<String>,
        val selfIps: Set<String>
    )

    fun getLanDiscoveryTargets(context: Context? = null): LanDiscoveryTargets {
        val broadcasts = linkedSetOf<String>()
        val hosts = linkedSetOf<String>()
        val selfIps = linkedSetOf<String>()

        try {
            val interfaces = NetworkInterface.getNetworkInterfaces()
            while (interfaces.hasMoreElements()) {
                val iface = interfaces.nextElement()
                if (iface.isLoopback || !iface.isUp || iface.isPointToPoint) continue
                val ifName = iface.name?.lowercase() ?: ""
                if (isExcludedInterface(ifName)) continue

                for (ifaceAddr in iface.interfaceAddresses) {
                    val addr = ifaceAddr.address
                    if (addr is Inet4Address && !addr.isLoopbackAddress && addr.isSiteLocalAddress) {
                        addr.hostAddress?.let { selfIps.add(it) }
                        ifaceAddr.broadcast?.hostAddress?.let { b ->
                            if (b != "0.0.0.0") broadcasts.add(b)
                        }
                    }
                }
            }
        } catch (_: Exception) {}

        broadcasts.add("255.255.255.255")

        if (context != null) {
            try {
                val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
                if (cm != null) {
                    @Suppress("DEPRECATION")
                    for (network in cm.allNetworks) {
                        val caps = cm.getNetworkCapabilities(network) ?: continue
                        if (!caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) continue
                        if (caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) continue
                        val lp = cm.getLinkProperties(network) ?: continue
                        for (route in lp.routes) {
                            val gw = route.gateway
                            if (gw is Inet4Address && !gw.isLoopbackAddress && gw.isSiteLocalAddress) {
                                gw.hostAddress?.let { hosts.add(it) }
                            }
                        }
                    }
                }
            } catch (_: Exception) {}
        }

        // Fallback common Android / Windows / iOS hotspot gateway hosts
        listOf("192.168.43.1", "192.168.137.1", "192.168.49.1", "172.20.10.1", "10.42.0.1")
            .forEach { if (!selfIps.contains(it)) hosts.add(it) }

        return LanDiscoveryTargets(broadcasts.toList(), hosts.toList(), selfIps)
    }

    fun generateQrBitmap(content: String, size: Int = 512): Bitmap {
        val hints = EnumMap<EncodeHintType, Any>(EncodeHintType::class.java).apply {
            put(EncodeHintType.MARGIN, 1)
            put(EncodeHintType.CHARACTER_SET, "UTF-8")
        }
        val writer = QRCodeWriter()
        val bitMatrix = writer.encode(content, BarcodeFormat.QR_CODE, size, size, hints)
        val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.RGB_565)
        for (x in 0 until size) {
            for (y in 0 until size) {
                bitmap.setPixel(x, y, if (bitMatrix.get(x, y)) Color.BLACK else Color.WHITE)
            }
        }
        return bitmap
    }

    fun generateQrBase64(content: String, size: Int = 400): String {
        return try {
            val bitmap = generateQrBitmap(content, size)
            val baos = ByteArrayOutputStream()
            bitmap.compress(Bitmap.CompressFormat.PNG, 100, baos)
            val base64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
            "data:image/png;base64,$base64"
        } catch (_: Exception) {
            ""
        }
    }
}
