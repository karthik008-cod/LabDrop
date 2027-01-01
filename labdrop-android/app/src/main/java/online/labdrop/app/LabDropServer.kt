package online.labdrop.app

import android.content.Context
import android.net.Uri
import android.net.wifi.WifiManager
import fi.iki.elonen.NanoHTTPD
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.FilterInputStream
import java.io.InputStream
import java.io.PipedInputStream
import java.io.PipedOutputStream
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.HttpURLConnection
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.MulticastSocket
import java.net.NetworkInterface
import java.net.URL
import java.net.URLEncoder
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

data class ShareSessionFile(
    val name: String,
    val mimetype: String,
    val file: File
)

data class ShareSessionRecord(
    val files: List<ShareSessionFile>,
    val text: String,
    val title: String,
    val expiresAt: Long,
    val errors: List<String> = emptyList()
)

data class TransferFileRecord(
    val id: String,
    val originalName: String,
    val storageName: String,
    var size: Long,
    val mimetype: String,
    val category: String = "general"
)

data class TransferRecord(
    val id: String,
    val shortCode: String,
    val transferName: String,
    val createdAt: Long,
    var expiresAt: Long,
    val files: MutableList<TransferFileRecord>,
    val links: MutableList<String> = mutableListOf(),
    val folderStructure: JSONObject = JSONObject(),
    val pin: String? = null,
    var totalSize: Long = 0,
    val isOffline: Boolean = true,
    var qrCode: String = "",
    var directUrl: String = "",
    val pendingAppends: MutableList<TransferFileRecord> = mutableListOf(),
    val updateLock: java.lang.Object = java.lang.Object(),
    @Volatile var updateVersion: Long = 0L,
    @Volatile var expired: Boolean = false
)

class LabDropServer(
    private val context: Context,
    port: Int = 8080,
    @Volatile var onDownloadCompleted: ((String) -> Unit)? = null
) : NanoHTTPD("0.0.0.0", port) {

    companion object {
        const val SITE_CONFIG_JS =
            "window.LABDROP_CONFIG = { contactEmail: 'yuvaan.creates@gmail.com', portfolioUrl: '', isAndroidApp: true, isPlayStoreBuild: ${BuildConfig.IS_PLAY_STORE_BUILD}, selfUpdateEnabled: ${BuildConfig.ENABLE_SELF_UPDATE}, onlineApiBase: 'https://labdrop.online', onlineProxyBase: '/online-proxy' };"

        @Volatile
        private var instance: LabDropServer? = null
        private val webAssetCache = ConcurrentHashMap<String, ByteArray>()
        private val hotWebAssets = listOf(
            "index.html",
            "css/style.css",
            "js/bg.js",
            "js/dialogs.js",
            "js/main.js",
            "js/ai-upgrades.js",
            "js/marked.min.js",
            "LabDropTextLogoNoBG.webp",
            "LabDropAILogo-icon.webp"
        )

        fun readWebAssetCached(context: Context, assetPath: String): ByteArray? {
            val cleanPath = assetPath.trimStart('/')
            if (cleanPath.isEmpty() || cleanPath.contains("..")) return null
            webAssetCache[cleanPath]?.let { return it }
            return try {
                val bytes = context.assets.open("web/$cleanPath").use { it.readBytes() }
                webAssetCache[cleanPath] = bytes
                bytes
            } catch (_: Exception) {
                null
            }
        }

        fun preloadCoreAssets(context: Context) {
            val appCtx = context.applicationContext
            for (path in hotWebAssets) {
                readWebAssetCached(appCtx, path)
            }
        }

        fun getBaseMimeTypeForAsset(path: String): String {
            val lower = path.lowercase()
            return when {
                lower.endsWith(".html") -> "text/html"
                lower.endsWith(".css") -> "text/css"
                lower.endsWith(".js") -> "application/javascript"
                lower.endsWith(".png") -> "image/png"
                lower.endsWith(".jpg") || lower.endsWith(".jpeg") -> "image/jpeg"
                lower.endsWith(".gif") -> "image/gif"
                lower.endsWith(".webp") -> "image/webp"
                lower.endsWith(".svg") -> "image/svg+xml"
                lower.endsWith(".ico") -> "image/x-icon"
                lower.endsWith(".pdf") -> "application/pdf"
                lower.endsWith(".txt") || lower.endsWith(".md") || lower.endsWith(".csv") || lower.endsWith(".c") || lower.endsWith(".cpp") || lower.endsWith(".h") || lower.endsWith(".py") || lower.endsWith(".java") || lower.endsWith(".sql") -> "text/plain"
                lower.endsWith(".woff2") -> "font/woff2"
                lower.endsWith(".woff") -> "font/woff"
                lower.endsWith(".json") -> "application/json"
                else -> "application/octet-stream"
            }
        }

        @Synchronized
        fun getOrStart(
            context: Context,
            port: Int = 8080,
            onDownloadCompleted: ((String) -> Unit)? = null
        ): LabDropServer {
            val existing = instance
            if (existing != null && existing.isAlive) {
                if (onDownloadCompleted != null) {
                    existing.onDownloadCompleted = onDownloadCompleted
                }
                return existing
            }
            existing?.let {
                try { it.stop() } catch (_: Exception) {}
            }
            val created = LabDropServer(context.applicationContext, port, onDownloadCompleted)
            created.start(15000, true)
            instance = created
            return created
        }

        @Synchronized
        fun isServerAlive(): Boolean {
            return instance?.isAlive == true
        }

        @Synchronized
        fun stopSingleton() {
            instance?.let {
                try { it.stop() } catch (_: Exception) {}
            }
            instance = null
        }
    }

    private val transfers = ConcurrentHashMap<String, TransferRecord>()
    private val shareSessions = ConcurrentHashMap<String, ShareSessionRecord>()
    private val uploadsDir = File(context.filesDir, "uploads").apply { mkdirs() }
    private val shareCacheDir = File(context.cacheDir, "share_sessions").apply { mkdirs() }

    @Volatile
    private var udpRunning = false
    @Volatile
    private var udpSocket: DatagramSocket? = null

    @Volatile
    private var mdnsRunning = false
    @Volatile
    private var mdnsSocket: MulticastSocket? = null
    @Volatile
    private var multicastLock: WifiManager.MulticastLock? = null

    override fun start(timeout: Int, daemon: Boolean) {
        super.start(timeout, daemon)
        startUdpDiscoveryResponder()
        startMdnsResponder()
    }

    override fun stop() {
        udpRunning = false
        try { udpSocket?.close() } catch (_: Exception) {}
        udpSocket = null

        mdnsRunning = false
        try { mdnsSocket?.close() } catch (_: Exception) {}
        mdnsSocket = null
        try {
            if (multicastLock?.isHeld == true) multicastLock?.release()
        } catch (_: Exception) {}
        multicastLock = null

        super.stop()
    }

    private fun getActiveTransfersNewestFirst(): List<TransferRecord> {
        val now = System.currentTimeMillis()
        return transfers.values
            .filter { !it.expired && it.expiresAt > now }
            .sortedByDescending { it.createdAt }
    }

    private fun buildActiveSummaryJson(transfer: TransferRecord, baseOrigin: String): JSONObject {
        val fileCount: Int
        val linkCount: Int
        synchronized(transfer.updateLock) {
            fileCount = transfer.files.size
            linkCount = transfer.links.size
        }
        return JSONObject().apply {
            put("id", transfer.id)
            put("transferName", transfer.transferName)
            put("fileCount", fileCount)
            put("linkCount", linkCount)
            put("totalSize", transfer.totalSize)
            put("requirePin", transfer.pin != null)
            put("hasPin", transfer.pin != null)
            put("createdAt", transfer.createdAt)
            put("expiresAt", transfer.expiresAt)
            put("url", "${baseOrigin.trimEnd('/')}/t/${transfer.id}")
        }
    }

    private fun startUdpDiscoveryResponder() {
        if (udpRunning) return
        udpRunning = true
        Thread({
            try {
                val sock = DatagramSocket(null).apply {
                    reuseAddress = true
                    bind(InetSocketAddress(41236))
                }
                udpSocket = sock
                val buf = ByteArray(1024)
                while (udpRunning && !sock.isClosed) {
                    val pkt = DatagramPacket(buf, buf.size)
                    sock.receive(pkt)
                    val msg = String(pkt.data, pkt.offset, pkt.length, Charsets.UTF_8).trim()
                    val localIp = NetworkUtils.getLocalIpAddress(context)
                    val baseOrigin = "http://$localIp:8080"

                    if (msg == "LABDROP_NEARBY") {
                        val active = getActiveTransfersNewestFirst()
                        if (active.isEmpty()) continue
                        val listArr = JSONArray()
                        for (t in active) {
                            listArr.put(buildActiveSummaryJson(t, baseOrigin))
                        }
                        val replyBytes = JSONObject().apply {
                            put("found", true)
                            put("hostIp", localIp)
                            put("transfers", listArr)
                        }.toString().toByteArray(Charsets.UTF_8)
                        val replyPkt = DatagramPacket(replyBytes, replyBytes.size, pkt.address, pkt.port)
                        try { sock.send(replyPkt) } catch (_: Exception) {}
                        continue
                    }

                    if (!msg.startsWith("LABDROP_FIND:")) continue
                    val targetCode = msg.removePrefix("LABDROP_FIND:").trim().uppercase()
                    if (targetCode.isEmpty()) continue
                    val match = getActiveTransfersNewestFirst().find {
                        it.id.equals(targetCode, ignoreCase = true) ||
                            (it.shortCode.isNotEmpty() && it.shortCode.equals(targetCode, ignoreCase = true))
                    } ?: continue
                    val directUrl = "$baseOrigin/t/${match.id}"
                    val replyBytes = JSONObject().apply {
                        put("found", true)
                        put("id", match.id)
                        put("shortCode", match.shortCode)
                        put("url", directUrl)
                    }.toString().toByteArray(Charsets.UTF_8)
                    val replyPkt = DatagramPacket(replyBytes, replyBytes.size, pkt.address, pkt.port)
                    try { sock.send(replyPkt) } catch (_: Exception) {}
                }
            } catch (_: Exception) {
                // Socket closed cleanly on shutdown or port busy
            } finally {
                udpRunning = false
                try { udpSocket?.close() } catch (_: Exception) {}
                udpSocket = null
            }
        }, "LabDropUdpDiscovery").apply {
            isDaemon = true
            start()
        }
    }

    private fun startMdnsResponder() {
        if (mdnsRunning) return
        mdnsRunning = true
        Thread({
            try {
                try {
                    val wm = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
                    val lock = wm?.createMulticastLock("LabDropMdns")?.apply {
                        setReferenceCounted(false)
                        acquire()
                    }
                    multicastLock = lock
                } catch (_: Exception) {}

                val mdnsGroup = InetAddress.getByName("224.0.0.251")
                val sock = MulticastSocket(null).apply {
                    reuseAddress = true
                    bind(InetSocketAddress(5353))
                    timeToLive = 255
                }
                mdnsSocket = sock

                // Interfaces already joined (name -> NetworkInterface). Re-scanned every few seconds so a
                // hotspot that is switched on AFTER the transfer starts still gets joined.
                val joinedIfaces = HashMap<String, NetworkInterface>()
                fun refreshMdnsMembership() {
                    try {
                        val seen = HashSet<String>()
                        val ifaces = NetworkInterface.getNetworkInterfaces()
                        while (ifaces != null && ifaces.hasMoreElements()) {
                            val iface = ifaces.nextElement()
                            if (!iface.isUp || iface.isLoopback || !iface.supportsMulticast()) continue
                            val hasV4 = iface.interfaceAddresses.any { it.address is Inet4Address }
                            if (!hasV4) continue
                            seen.add(iface.name)
                            if (joinedIfaces.containsKey(iface.name)) continue
                            try {
                                sock.joinGroup(InetSocketAddress(mdnsGroup, 5353), iface)
                                joinedIfaces[iface.name] = iface
                            } catch (_: Exception) {}
                        }
                        joinedIfaces.keys.retainAll(seen)
                    } catch (_: Exception) {}
                }
                refreshMdnsMembership()
                if (joinedIfaces.isEmpty()) {
                    @Suppress("DEPRECATION")
                    try { sock.joinGroup(mdnsGroup) } catch (_: Exception) {}
                }
                sock.soTimeout = 3000

                val buf = ByteArray(1500)
                while (mdnsRunning && !sock.isClosed) {
                    val pkt = DatagramPacket(buf, buf.size)
                    try {
                        sock.receive(pkt)
                    } catch (_: java.net.SocketTimeoutException) {
                        refreshMdnsMembership()
                        continue
                    }
                    if (pkt.length < 12) continue

                    val txId = ((buf[0].toInt() and 0xFF) shl 8) or (buf[1].toInt() and 0xFF)
                    val flags = ((buf[2].toInt() and 0xFF) shl 8) or (buf[3].toInt() and 0xFF)
                    if ((flags and 0x8000) != 0) continue // Ignore DNS responses

                    val qdCount = ((buf[4].toInt() and 0xFF) shl 8) or (buf[5].toInt() and 0xFF)
                    if (qdCount <= 0 || qdCount > 16) continue

                    var offset = 12
                    var matchedLabDrop = false
                    var preferUnicast = false
                    for (q in 0 until qdCount) {
                        val parsed = parseDnsName(buf, pkt.length, offset) ?: break
                        val qName = parsed.first.lowercase()
                        offset = parsed.second
                        if (offset + 4 > pkt.length) break
                        val qType = ((buf[offset].toInt() and 0xFF) shl 8) or (buf[offset + 1].toInt() and 0xFF)
                        val qClassRaw = ((buf[offset + 2].toInt() and 0xFF) shl 8) or (buf[offset + 3].toInt() and 0xFF)
                        offset += 4
                        val qClass = qClassRaw and 0x7FFF
                        if (qName == "labdrop.local" && (qType == 1 || qType == 255) && (qClass == 1 || qClass == 255)) {
                            matchedLabDrop = true
                            if ((qClassRaw and 0x8000) != 0) preferUnicast = true
                        }
                    }

                    if (!matchedLabDrop) continue
                    // Refresh in case the hotspot came up since the last timeout tick
                    refreshMdnsMembership()

                    // Answer with the phone's address on the SAME subnet as the asker (the hotspot IP
                    // for a laptop on the hotspot), falling back to the preferred LAN address.
                    var replyIface: NetworkInterface? = null
                    var replyAddr: Inet4Address? = null
                    try {
                        val asker = pkt.address?.address
                        if (asker != null && asker.size == 4) {
                            for (iface in joinedIfaces.values) {
                                for (ia in iface.interfaceAddresses) {
                                    val mine = ia.address as? Inet4Address ?: continue
                                    val prefix = ia.networkPrefixLength.toInt()
                                    if (prefix <= 0 || prefix > 32) continue
                                    val m = mine.address
                                    var same = true
                                    var bits = prefix
                                    var i = 0
                                    while (bits > 0 && i < 4) {
                                        val take = Math.min(8, bits)
                                        val mask = (0xFF shl (8 - take)) and 0xFF
                                        if ((m[i].toInt() and mask) != (asker[i].toInt() and mask)) { same = false; break }
                                        bits -= take; i++
                                    }
                                    if (same) { replyIface = iface; replyAddr = mine; break }
                                }
                                if (replyAddr != null) break
                            }
                        }
                    } catch (_: Exception) {}
                    val addrBytes = replyAddr?.address ?: run {
                        val localIp = NetworkUtils.getLocalIpAddress(context)
                        if (localIp.startsWith("127.")) null
                        else try { (InetAddress.getByName(localIp) as? Inet4Address)?.address } catch (_: Exception) { null }
                    } ?: continue

                    val replyBytes = buildMdnsAResponse(if (preferUnicast) txId else 0, addrBytes)
                    val unicastBytes = buildMdnsAResponse(txId, addrBytes)
                    // Direct reply to the asker always works, even if multicast leaves on a wrong interface
                    try {
                        if (pkt.address != null) {
                            sock.send(DatagramPacket(unicastBytes, unicastBytes.size, pkt.address, pkt.port))
                        }
                    } catch (_: Exception) {}
                    // Multicast reply on the asker's interface (or all joined ones when unknown)
                    try {
                        val targets: List<NetworkInterface> = if (replyIface != null) listOfNotNull(replyIface) else joinedIfaces.values.toList()
                        if (targets.isEmpty()) {
                            sock.send(DatagramPacket(replyBytes, replyBytes.size, mdnsGroup, 5353))
                        } else {
                            for (t in targets) {
                                try {
                                    sock.networkInterface = t
                                    sock.send(DatagramPacket(replyBytes, replyBytes.size, mdnsGroup, 5353))
                                } catch (_: Exception) {}
                            }
                        }
                    } catch (_: Exception) {}
                }
            } catch (_: Exception) {
                // Socket closed cleanly on shutdown or OS restricted multicast
            } finally {
                mdnsRunning = false
                try { mdnsSocket?.close() } catch (_: Exception) {}
                mdnsSocket = null
                try {
                    if (multicastLock?.isHeld == true) multicastLock?.release()
                } catch (_: Exception) {}
                multicastLock = null
            }
        }, "LabDropMdnsResponder").apply {
            isDaemon = true
            start()
        }
    }

    private fun parseDnsName(pkt: ByteArray, limit: Int, startOffset: Int): Pair<String, Int>? {
        val parts = mutableListOf<String>()
        var pos = startOffset
        var nextOffset = -1
        var hops = 0
        while (pos < limit && hops < 64) {
            val len = pkt[pos].toInt() and 0xFF
            if (len == 0) {
                if (nextOffset == -1) nextOffset = pos + 1
                break
            }
            if ((len and 0xC0) == 0xC0) {
                if (pos + 1 >= limit) return null
                if (nextOffset == -1) nextOffset = pos + 2
                pos = ((len and 0x3F) shl 8) or (pkt[pos + 1].toInt() and 0xFF)
                hops++
                continue
            }
            pos++
            if (pos + len > limit) return null
            parts.add(String(pkt, pos, len, Charsets.UTF_8))
            pos += len
            hops++
        }
        if (nextOffset == -1) return null
        return Pair(parts.joinToString("."), nextOffset)
    }

    private fun buildMdnsAResponse(txId: Int, ipv4Bytes: ByteArray): ByteArray {
        val baos = ByteArrayOutputStream(64)
        // Header: TXID, Flags 0x8400 (Response + AA), QD=0, AN=1, NS=0, AR=0
        baos.write((txId shr 8) and 0xFF); baos.write(txId and 0xFF)
        baos.write(0x84); baos.write(0x00)
        baos.write(0x00); baos.write(0x00)
        baos.write(0x00); baos.write(0x01)
        baos.write(0x00); baos.write(0x00)
        baos.write(0x00); baos.write(0x00)
        // Answer RR: labdrop.local IN A (cache-flush) TTL=30s
        val label1 = "labdrop".toByteArray(Charsets.UTF_8)
        val label2 = "local".toByteArray(Charsets.UTF_8)
        baos.write(label1.size); baos.write(label1)
        baos.write(label2.size); baos.write(label2)
        baos.write(0x00)
        baos.write(0x00); baos.write(0x01) // TYPE A
        baos.write(0x80); baos.write(0x01) // CLASS IN + Cache Flush
        baos.write(0x00); baos.write(0x00); baos.write(0x00); baos.write(0x1E) // TTL 30s
        baos.write(0x00); baos.write(0x04) // RDLENGTH 4
        baos.write(ipv4Bytes)
        return baos.toByteArray()
    }

    fun createShareSession(
        files: List<ShareSessionFile>,
        text: String = "",
        title: String = "",
        errors: List<String> = emptyList()
    ): String {
        val now = System.currentTimeMillis()
        val expiredKeys = shareSessions.entries.filter { it.value.expiresAt <= now }.map { it.key }
        for (k in expiredKeys) {
            shareSessions.remove(k)
        }
        shareCacheDir.listFiles()?.forEach { child ->
            if (now - child.lastModified() > 10 * 60 * 1000L) {
                try { child.deleteRecursively() } catch (_: Exception) {}
            }
        }
        val sessionId = UUID.randomUUID().toString()
        shareSessions[sessionId] = ShareSessionRecord(
            files = files,
            text = text,
            title = title,
            expiresAt = now + 5 * 60 * 1000L,
            errors = errors
        )
        return sessionId
    }

    private fun drainRequestBody(session: IHTTPSession) {
        if (session.method != Method.POST && session.method != Method.PUT) return
        try {
            val contentLength = session.headers["content-length"]?.toLongOrNull() ?: -1L
            if (contentLength > 0L) {
                val buf = ByteArray(4096)
                var remaining = contentLength
                while (remaining > 0L) {
                    val toRead = Math.min(buf.size.toLong(), remaining).toInt()
                    val read = session.inputStream.read(buf, 0, toRead)
                    if (read <= 0) break
                    remaining -= read
                }
            } else if (session.headers["transfer-encoding"]?.contains("chunked", ignoreCase = true) == true) {
                session.parseBody(HashMap())
            }
        } catch (_: Exception) {}
    }

    private val blockedAppendExtensions = setOf(
        ".exe", ".bat", ".cmd", ".com", ".msi", ".scr", ".pif",
        ".vbs", ".vbe", ".js", ".jse", ".wsf", ".wsh", ".ps1"
    )

    private fun findTransfer(idOrCode: String): TransferRecord? {
        val trimmed = idOrCode.trim()
        if (trimmed.isEmpty()) return null
        return transfers[trimmed]
            ?: transfers.values.find {
                it.id.equals(trimmed, ignoreCase = true) ||
                    (it.shortCode.isNotEmpty() && it.shortCode.equals(trimmed, ignoreCase = true))
            }
    }

    private fun notifyTransferUpdated(transfer: TransferRecord) {
        synchronized(transfer.updateLock) {
            transfer.updateVersion += 1L
            transfer.updateLock.notifyAll()
        }
    }

    override fun serve(session: IHTTPSession): Response {
        val response = serveInternal(session)
        response.addHeader("Access-Control-Allow-Origin", "*")
        response.addHeader("Access-Control-Allow-Private-Network", "true")
        response.addHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        response.addHeader("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept, Authorization, x-transfer-pin, x-receiver-lat, x-receiver-lon, x-space-pin, x-labdrop-device")
        if ((session.uri.startsWith("/api/") || session.uri.startsWith("/online-proxy/api/")) && !session.uri.endsWith("/events")) {
            response.addHeader("Cache-Control", "no-store, no-cache, must-revalidate")
            response.addHeader("Pragma", "no-cache")
        }
        return response
    }

    private fun serveInternal(session: IHTTPSession): Response {
        val uri = session.uri
        val method = session.method

        if (method == Method.OPTIONS) {
            return newFixedLengthResponse(Response.Status.OK, MIME_PLAINTEXT, "")
        }

        val hostHdr = (session.headers["host"] ?: "").lowercase()
        val isLocalWebViewHost = hostHdr.startsWith("127.0.0.1") || hostHdr.startsWith("localhost") || hostHdr.isEmpty()

        // 1. Static Configuration for Frontend
        if (uri == "/js/site-config.js") {
            val onlineBase = HubNotificationHelper.DEFAULT_ONLINE_BASE
            val (appVer, appVerCode) = HubNotificationHelper.getAppVersionInfo(context)
            val safeVer = JSONObject.quote(appVer)
            val safeOnline = JSONObject.quote(onlineBase)
            val dynamicConfigJs = if (isLocalWebViewHost) {
                "window.LABDROP_CONFIG = { contactEmail: 'yuvaan.creates@gmail.com', portfolioUrl: '', isAndroidApp: true, isPlayStoreBuild: ${BuildConfig.IS_PLAY_STORE_BUILD}, selfUpdateEnabled: ${BuildConfig.ENABLE_SELF_UPDATE}, appVersion: $safeVer, appVersionCode: $appVerCode, onlineApiBase: $safeOnline, onlineProxyBase: '/online-proxy' };"
            } else {
                "window.LABDROP_CONFIG = { contactEmail: 'yuvaan.creates@gmail.com', portfolioUrl: '', isAndroidApp: false };"
            }
            return newFixedLengthResponse(Response.Status.OK, "application/javascript; charset=UTF-8", dynamicConfigJs)
        }

        // 2. API: Config
        if (uri == "/api/config") {
            val onlineBase = HubNotificationHelper.DEFAULT_ONLINE_BASE
            val (appVer, appVerCode) = HubNotificationHelper.getAppVersionInfo(context)
            val config = JSONObject().apply {
                put("contactEmail", "yuvaan.creates@gmail.com")
                put("portfolioUrl", "")
                put("isAndroidApp", isLocalWebViewHost)
                if (isLocalWebViewHost) {
                    put("isPlayStoreBuild", BuildConfig.IS_PLAY_STORE_BUILD)
                    put("selfUpdateEnabled", BuildConfig.ENABLE_SELF_UPDATE)
                    put("appVersion", appVer)
                    put("appVersionCode", appVerCode)
                    put("onlineApiBase", onlineBase)
                    put("onlineProxyBase", "/online-proxy")
                }
            }
            return newJsonResponse(config.toString())
        }

        // 2c. LAN Peer Offline Discovery & Reachability Probe
        if (uri == "/api/offline/active" && method == Method.GET) {
            return handleOfflineActiveList(session)
        }
        if (uri == "/api/offline/nearby" && method == Method.GET && isLocalWebViewHost) {
            return handleOfflineNearby()
        }
        if (uri == "/api/offline/discover" && method == Method.GET && isLocalWebViewHost) {
            return handleOfflineDiscover(session)
        }
        if (uri == "/api/offline/probe" && method == Method.GET && isLocalWebViewHost) {
            return handleOfflineProbe(session)
        }

        // 2b. Same-origin reverse proxy to https://labdrop.online (avoids browser CORS issues in WebView)
        if (uri.startsWith("/online-proxy/")) {
            return handleOnlineProxy(session, uri, method)
        }

        // 3. API: Analytics visit ping
        if (uri == "/api/analytics/visit") {
            drainRequestBody(session)
            return newJsonResponse("{\"success\":true}")
        }

        // 3b. API: Local Share Sheet session endpoints (for Android Share -> LabDrop)
        if (uri.startsWith("/api/share-session/") && uri.contains("/file/") && method == Method.GET) {
            val rest = uri.removePrefix("/api/share-session/")
            val parts = rest.split("/file/")
            if (parts.size == 2) {
                val sessionId = parts[0].trim()
                val idx = parts[1].trim().toIntOrNull()
                val record = shareSessions[sessionId]
                val fileItem = if (record != null && idx != null && idx in record.files.indices) record.files[idx] else null
                if (fileItem != null && fileItem.file.exists()) {
                    val fis = FileInputStream(fileItem.file)
                    val safeName = URLEncoder.encode(fileItem.name, "UTF-8").replace("+", "%20")
                    val res = newFixedLengthResponse(Response.Status.OK, fileItem.mimetype.ifBlank { "application/octet-stream" }, fis, fileItem.file.length())
                    res.addHeader("Content-Disposition", "inline; filename=\"${fileItem.name.replace(Regex("[\r\n\"]"), "_")}\"; filename*=UTF-8''$safeName")
                    return res
                }
            }
            return newFixedLengthResponse(Response.Status.NOT_FOUND, "application/json", "{\"error\":\"Shared file not found or expired\"}")
        }

        if (uri.startsWith("/api/share-session/") && method == Method.GET) {
            val sessionId = uri.removePrefix("/api/share-session/").trim()
            val record = shareSessions[sessionId]
                ?: return newFixedLengthResponse(Response.Status.NOT_FOUND, "application/json", "{\"error\":\"Share session not found or expired\"}")

            val filesArr = JSONArray()
            record.files.forEachIndexed { idx, f ->
                filesArr.put(JSONObject().apply {
                    put("name", f.name)
                    put("mimetype", f.mimetype)
                    put("size", f.file.length())
                    put("fileUrl", "/api/share-session/$sessionId/file/$idx")
                })
            }
            val trimmedText = record.text.trim()
            val sharedUrl = if (trimmedText.startsWith("http://", ignoreCase = true) || trimmedText.startsWith("https://", ignoreCase = true)) trimmedText else ""
            val payload = JSONObject().apply {
                put("files", filesArr)
                put("text", record.text)
                put("title", record.title)
                if (sharedUrl.isNotEmpty()) put("url", sharedUrl)
                if (record.errors.isNotEmpty()) put("errors", JSONArray(record.errors))
            }
            return newJsonResponse(payload.toString())
        }

        // 4. API: Upload Initiate (POST)
        if (uri == "/api/upload/initiate" && method == Method.POST) {
            return handleUploadInitiate(session)
        }

        // 4b. API: Fallback Form-Relayed Upload (POST /api/upload)
        if (uri == "/api/upload" && method == Method.POST) {
            return handleMultipartUpload(session)
        }

        // 5. Local File Upload Stream (PUT /api/upload/local/:transferId/:storageName)
        if (uri.startsWith("/api/upload/local/") && method == Method.PUT) {
            return handleLocalUploadPut(session, uri)
        }

        // 6. API: Upload Complete (POST)
        if (uri == "/api/upload/complete" && method == Method.POST) {
            return handleUploadComplete(session)
        }

        // 7. API: Custom Code Availability Check (GET /api/transfer/check-code/:code)
        if (uri.startsWith("/api/transfer/check-code/") && method == Method.GET) {
            val code = uri.removePrefix("/api/transfer/check-code/").trim().uppercase()
            if (code.length < 4) {
                return newFixedLengthResponse(Response.Status.BAD_REQUEST, "application/json", "{\"available\":false,\"error\":\"Custom code must be at least 4 characters long.\"}")
            }
            if (code.length > 20) {
                return newFixedLengthResponse(Response.Status.BAD_REQUEST, "application/json", "{\"available\":false,\"error\":\"Custom code cannot exceed 20 characters.\"}")
            }
            if (!Regex("^[A-Z0-9]+$").matches(code)) {
                return newFixedLengthResponse(Response.Status.BAD_REQUEST, "application/json", "{\"available\":false,\"error\":\"Custom code must contain only letters and numbers (alphanumeric).\"}")
            }
            val now = System.currentTimeMillis()
            val existing = transfers.values.find { it.shortCode.equals(code, ignoreCase = true) && it.expiresAt > now }
            return if (existing != null) {
                newJsonResponse(JSONObject().put("available", false).put("error", "Transfer code \"$code\" is already in use.").toString())
            } else {
                newJsonResponse(JSONObject().put("available", true).put("code", code).toString())
            }
        }

        // 7b. API: Code Lookup (GET /api/transfer/code/:code)
        if (uri.startsWith("/api/transfer/code/") && method == Method.GET) {
            val code = uri.removePrefix("/api/transfer/code/").trim().uppercase()
            if (code.isEmpty()) {
                return newFixedLengthResponse(Response.Status.NOT_FOUND, "application/json", "{\"error\":\"Transfer code not found\"}")
            }
            val transfer = getActiveTransfersNewestFirst().find {
                (it.shortCode.isNotEmpty() && it.shortCode.equals(code, ignoreCase = true)) ||
                    it.id.equals(code, ignoreCase = true)
            }
            return if (transfer != null) {
                newJsonResponse(JSONObject().put("id", transfer.id).put("shortCode", transfer.shortCode).toString())
            } else {
                newFixedLengthResponse(Response.Status.NOT_FOUND, "application/json", "{\"error\":\"Transfer code not found\"}")
            }
        }

        // 7c. API: Extend Transfer (POST /api/transfer/:id/extend)
        if (uri.startsWith("/api/transfer/") && uri.endsWith("/extend") && method == Method.POST) {
            drainRequestBody(session)
            val id = uri.removePrefix("/api/transfer/").removeSuffix("/extend").trim()
            val transfer = findTransfer(id)
                ?: return newFixedLengthResponse(Response.Status.NOT_FOUND, "application/json", "{\"error\":\"Transfer not found\"}")
            transfer.expiresAt += 15 * 60 * 1000L
            notifyTransferUpdated(transfer)
            return newJsonResponse(JSONObject().put("success", true).put("expiresAt", transfer.expiresAt).toString())
        }

        // 7d. API: Append Files to Active Transfer (Initiate / Complete / Multipart Fallback)
        if (uri.startsWith("/api/transfer/") && uri.endsWith("/append/initiate") && method == Method.POST) {
            val id = uri.removePrefix("/api/transfer/").removeSuffix("/append/initiate").trim()
            return handleAppendInitiate(session, id)
        }
        if (uri.startsWith("/api/transfer/") && uri.endsWith("/append/complete") && method == Method.POST) {
            val id = uri.removePrefix("/api/transfer/").removeSuffix("/append/complete").trim()
            return handleAppendComplete(session, id)
        }
        if (uri.startsWith("/api/transfer/") && uri.endsWith("/append") && method == Method.POST) {
            val id = uri.removePrefix("/api/transfer/").removeSuffix("/append").trim()
            return handleAppendMultipart(session, id)
        }

        // 7e. API: Real-time SSE Updates (GET /api/transfer/:id/events)
        if (uri.startsWith("/api/transfer/") && uri.endsWith("/events") && method == Method.GET) {
            val id = uri.removePrefix("/api/transfer/").removeSuffix("/events").trim()
            return handleTransferEvents(session, id)
        }

        // 7f. API: Delete / Cancel Transfer (DELETE /api/transfer/:id)
        if (uri.startsWith("/api/transfer/") && method == Method.DELETE) {
            val id = uri.removePrefix("/api/transfer/").trim()
            val removed = transfers.remove(id)
            if (removed != null) {
                removed.expired = true
                notifyTransferUpdated(removed)
            }
            try { File(uploadsDir, id).deleteRecursively() } catch (_: Exception) {}
            return newJsonResponse("{\"success\":true}")
        }

        // 8. API: Get Transfer Metadata (GET /api/transfer/:id)
        if (uri.startsWith("/api/transfer/") && !uri.contains("/verify-") && method == Method.GET) {
            val id = uri.removePrefix("/api/transfer/").trim()
            val transfer = findTransfer(id)
            return if (transfer != null) {
                if (System.currentTimeMillis() > transfer.expiresAt || transfer.expired) {
                    newFixedLengthResponse(Response.Status.GONE, "application/json", "{\"error\":\"This transfer has expired.\"}")
                } else if (!verifyTransferPin(session, transfer)) {
                    newFixedLengthResponse(Response.Status.UNAUTHORIZED, "application/json", "{\"error\":\"Incorrect or missing PIN\"}")
                } else {
                    handleGetTransfer(transfer)
                }
            } else {
                newFixedLengthResponse(Response.Status.NOT_FOUND, "application/json", "{\"error\":\"Transfer not found\"}")
            }
        }

        // 9. API: Proximity & PIN Verification endpoints
        if (uri.contains("/verify-proximity") || uri.contains("/verify-pin")) {
            drainRequestBody(session)
            return newJsonResponse("{\"success\":true,\"verified\":true}")
        }

        // 10. File Download (GET /download/:transferId/:fileId or /api/download/:transferId/:fileId)
        if ((uri.startsWith("/download/") || uri.startsWith("/api/download/")) && !uri.endsWith("/zip") && method == Method.GET) {
            val stripped = if (uri.startsWith("/api/download/")) uri.removePrefix("/api/download/") else uri.removePrefix("/download/")
            val parts = stripped.split("/")
            if (parts.size >= 2) {
                return handleFileDownload(session, parts[0], parts[1])
            }
        }

        // 11. Download All as ZIP (GET /download/:transferId/zip)
        if (uri.startsWith("/download/") && uri.endsWith("/zip") && method == Method.GET) {
            val transferId = uri.removePrefix("/download/").removeSuffix("/zip").trim()
            return handleZipDownload(session, transferId)
        }

        // 12. Frontend Pages: /t/:id -> transfer.html, /space/:code -> community.html, /my-classes -> my-classes.html
        if (uri.startsWith("/t/", ignoreCase = true) || uri.startsWith("/transfer.html", ignoreCase = true)) {
            return serveAssetFile("transfer.html", "text/html; charset=UTF-8")
                ?: newFixedLengthResponse(Response.Status.NOT_FOUND, MIME_PLAINTEXT, "404 Not Found")
        }
        if (uri.startsWith("/space/", ignoreCase = true)) {
            return serveAssetFile("community.html", "text/html; charset=UTF-8")
                ?: newFixedLengthResponse(Response.Status.NOT_FOUND, MIME_PLAINTEXT, "404 Not Found")
        }
        if (uri.equals("/my-classes", ignoreCase = true)) {
            return serveAssetFile("my-classes.html", "text/html; charset=UTF-8")
                ?: newFixedLengthResponse(Response.Status.NOT_FOUND, MIME_PLAINTEXT, "404 Not Found")
        }
        if (uri.equals("/pair", ignoreCase = true)) {
            return serveAssetFile("pair.html", "text/html; charset=UTF-8")
                ?: newFixedLengthResponse(Response.Status.NOT_FOUND, MIME_PLAINTEXT, "404 Not Found")
        }
        if (uri.equals("/link", ignoreCase = true)) {
            return serveAssetFile("link.html", "text/html; charset=UTF-8")
                ?: newFixedLengthResponse(Response.Status.NOT_FOUND, MIME_PLAINTEXT, "404 Not Found")
        }

        // 13. Root or index: / or /index.html
        if (uri == "/" || uri == "/index.html") {
            if (!isLocalWebViewHost && uri == "/") {
                return handleExternalLanRoot(session)
            }
            return serveAssetFile("index.html", "text/html; charset=UTF-8")
                ?: newFixedLengthResponse(Response.Status.NOT_FOUND, MIME_PLAINTEXT, "404 Not Found")
        }

        // 14. Static Assets: /css/*, /js/*, *.png, etc.
        if (method == Method.POST || method == Method.PUT) {
            drainRequestBody(session)
            return newFixedLengthResponse(Response.Status.NOT_FOUND, "application/json", "{\"error\":\"Endpoint not found\"}")
        }
        val assetPath = uri.removePrefix("/")
        val mime = getMimeTypeForAsset(assetPath)
        val assetResponse = serveAssetFile(assetPath, mime)
        if (assetResponse != null) return assetResponse

        return newFixedLengthResponse(Response.Status.NOT_FOUND, MIME_PLAINTEXT, "404 Not Found")
    }

    private fun generateShortTransferId(): String {
        val alphabet = "abcdefghjkmnpqrstuvwxyz23456789"
        while (true) {
            val sb = StringBuilder(4)
            for (i in 0 until 4) {
                sb.append(alphabet[(0 until alphabet.length).random()])
            }
            val candidate = sb.toString()
            if (!transfers.containsKey(candidate)) return candidate
        }
    }

    private fun getFileCategory(name: String): String {
        val ext = name.substringAfterLast('.', "").lowercase()
        return when (ext) {
            "jpg", "jpeg", "png", "gif", "webp", "svg", "bmp" -> "image"
            "pdf" -> "pdf"
            "doc", "docx", "txt", "rtf", "odt" -> "document"
            "xls", "xlsx", "csv" -> "spreadsheet"
            "ppt", "pptx" -> "presentation"
            "zip", "rar", "7z", "tar", "gz" -> "archive"
            "mp4", "mkv", "avi", "mov", "webm" -> "video"
            "mp3", "wav", "flac", "m4a", "ogg" -> "audio"
            "js", "ts", "py", "java", "c", "cpp", "cs", "html", "css", "json", "xml", "kt" -> "code"
            else -> "file"
        }
    }

    private fun generate6DigitPin(): String {
        return (100000..999999).random().toString()
    }

    private fun verifyTransferPin(session: IHTTPSession, transfer: TransferRecord): Boolean {
        val expected = transfer.pin ?: return true
        val headerPin = session.headers["x-transfer-pin"]?.trim()
        val queryPin = session.parameters["pin"]?.firstOrNull()?.trim()
        return headerPin == expected || queryPin == expected
    }

    private fun handleUploadInitiate(session: IHTTPSession): Response {
        return try {
            val map = HashMap<String, String>()
            session.parseBody(map)
            val postData = map["postData"] ?: ""
            val json = JSONObject(postData)

            val transferId = generateShortTransferId()
            val now = System.currentTimeMillis()
            val shortCode = ""
            val transferName = json.optString("transferName", "Offline Lab Transfer").ifBlank { "Offline Lab Transfer" }

            val linksList = mutableListOf<String>()
            val linksJson = json.optJSONArray("links")
            if (linksJson != null) {
                for (i in 0 until linksJson.length()) {
                    val item = linksJson.optString(i, "")
                    if (item.trim().isNotEmpty()) linksList.add(item)
                }
            }
            val folderStructure = json.optJSONObject("folderStructure") ?: JSONObject()

            val requirePin = json.optBoolean("requirePin", false)
            val customPinRaw = json.optString("customPin", "").trim()
            val pin: String? = if (requirePin) {
                if (customPinRaw.length == 6 && customPinRaw.all { it.isDigit() }) customPinRaw else generate6DigitPin()
            } else null

            val filesArray = json.optJSONArray("files") ?: JSONArray()
            val fileRecords = mutableListOf<TransferFileRecord>()
            val uploadUrlsArray = JSONArray()

            for (i in 0 until filesArray.length()) {
                val fileObj = filesArray.getJSONObject(i)
                val originalName = fileObj.optString("name", "file_$i")
                val safeName = originalName.replace(Regex("[/\\\\]"), "_")
                val size = fileObj.optLong("size", 0L)
                val type = fileObj.optString("type", "application/octet-stream")
                val fileId = UUID.randomUUID().toString()
                val storageName = "${fileId}__${safeName}"

                val record = TransferFileRecord(
                    id = fileId,
                    originalName = originalName,
                    storageName = storageName,
                    size = size,
                    mimetype = type
                )
                fileRecords.add(record)

                val uploadUrlObj = JSONObject().apply {
                    put("fileId", fileId)
                    put("name", originalName)
                    put("originalName", originalName)
                    put("storageName", storageName)
                    put("uploadUrl", "/api/upload/local/$transferId/$storageName")
                }
                uploadUrlsArray.put(uploadUrlObj)
            }

            val expiresAt = now + 30 * 60 * 1000L // 30 minutes
            val transfer = TransferRecord(
                id = transferId,
                shortCode = shortCode,
                transferName = transferName,
                createdAt = now,
                expiresAt = expiresAt,
                files = fileRecords,
                links = linksList,
                folderStructure = folderStructure,
                pin = pin
            )
            transfers[transferId] = transfer

            if (fileRecords.isEmpty()) {
                val localIp = NetworkUtils.getLocalIpAddress(context)
                val directUrl = "http://$localIp:8080/t/$transferId"
                val qrCodeDataUrl = NetworkUtils.generateQrBase64(directUrl, 400)
                transfer.directUrl = directUrl
                transfer.qrCode = qrCodeDataUrl
                val transferJson = buildTransferJsonObject(transfer)
                val completeRes = JSONObject().apply {
                    put("success", true)
                    put("isComplete", true)
                    put("transferId", transfer.id)
                    put("shortCode", transfer.shortCode)
                    put("code", transfer.shortCode)
                    put("transferName", transfer.transferName)
                    put("url", directUrl)
                    put("directUrl", directUrl)
                    put("qrCode", qrCodeDataUrl)
                    put("expiresAt", transfer.expiresAt)
                    put("fileCount", 0)
                    put("linkCount", linksList.size)
                    put("totalSize", 0)
                    put("files", transferJson.optJSONArray("files"))
                    put("links", transferJson.optJSONArray("links"))
                    put("folderStructure", folderStructure)
                    if (pin != null) put("pin", pin)
                    put("transfer", transferJson)
                }
                return newJsonResponse(completeRes.toString())
            }

            val res = JSONObject().apply {
                put("success", true)
                put("isComplete", false)
                put("transferId", transferId)
                put("shortCode", shortCode)
                put("files", uploadUrlsArray)
                put("uploadUrls", uploadUrlsArray)
                if (pin != null) put("pin", pin)
                put("expiresAt", expiresAt)
                put("proximity", JSONObject().put("enabled", false))
            }
            newJsonResponse(res.toString())
        } catch (e: Exception) {
            newFixedLengthResponse(Response.Status.INTERNAL_ERROR, "application/json", "{\"error\":\"${e.message}\"}")
        }
    }

    private fun handleMultipartUpload(session: IHTTPSession): Response {
        return try {
            val filesMap = HashMap<String, String>()
            session.parseBody(filesMap)

            val params = session.parameters
            val transferName = params["transferName"]?.firstOrNull()?.ifBlank { null } ?: "Offline Transfer"
            val transferId = generateShortTransferId()
            val shortCode = ""

            val linksList = mutableListOf<String>()
            val linksRaw = params["links"]?.firstOrNull()
            if (!linksRaw.isNullOrBlank()) {
                try {
                    val arr = JSONArray(linksRaw)
                    for (i in 0 until arr.length()) {
                        val s = arr.optString(i, "")
                        if (s.trim().isNotEmpty()) linksList.add(s)
                    }
                } catch (_: Exception) {}
            }
            val folderStructure = try {
                val fsRaw = params["folderStructure"]?.firstOrNull()
                if (!fsRaw.isNullOrBlank()) JSONObject(fsRaw) else JSONObject()
            } catch (_: Exception) { JSONObject() }

            val requirePin = params["requirePin"]?.firstOrNull() == "true"
            val customPinRaw = params["customPin"]?.firstOrNull()?.trim() ?: ""
            val pin: String? = if (requirePin) {
                if (customPinRaw.length == 6 && customPinRaw.all { it.isDigit() }) customPinRaw else generate6DigitPin()
            } else null

            val transferDir = File(uploadsDir, transferId).apply { mkdirs() }
            val fileRecords = mutableListOf<TransferFileRecord>()
            var totalBytes = 0L

            for ((key, tempFilePath) in filesMap) {
                if (key.startsWith("files") || key == "files") {
                    val tempFile = File(tempFilePath)
                    if (tempFile.exists()) {
                        val originalName = params[key]?.firstOrNull() ?: tempFile.name
                        val safeName = originalName.replace(Regex("[/\\\\]"), "_")
                        val fileId = UUID.randomUUID().toString()
                        val storageName = "${fileId}__$safeName"
                        val destFile = File(transferDir, storageName)
                        tempFile.copyTo(destFile, overwrite = true)
                        val fileSize = destFile.length()
                        totalBytes += fileSize
                        fileRecords.add(
                            TransferFileRecord(
                                id = fileId,
                                originalName = originalName,
                                storageName = storageName,
                                size = fileSize,
                                mimetype = getMimeTypeForAsset(originalName)
                            )
                        )
                    }
                }
            }

            val now = System.currentTimeMillis()
            val expiresAt = now + 30 * 60 * 1000L
            val localIp = NetworkUtils.getLocalIpAddress(context)
            val directUrl = "http://$localIp:8080/t/$transferId"
            val qrCodeDataUrl = NetworkUtils.generateQrBase64(directUrl, 400)

            val transfer = TransferRecord(
                id = transferId,
                shortCode = shortCode,
                transferName = transferName,
                createdAt = now,
                expiresAt = expiresAt,
                totalSize = totalBytes,
                files = fileRecords,
                links = linksList,
                folderStructure = folderStructure,
                pin = pin,
                directUrl = directUrl,
                qrCode = qrCodeDataUrl
            )
            transfers[transferId] = transfer

            val transferJson = buildTransferJsonObject(transfer)
            val res = JSONObject().apply {
                put("success", true)
                put("transferId", transferId)
                put("shortCode", shortCode)
                put("code", shortCode)
                put("transferName", transfer.transferName)
                put("url", directUrl)
                put("directUrl", directUrl)
                put("qrCode", qrCodeDataUrl)
                put("expiresAt", expiresAt)
                put("fileCount", fileRecords.size)
                put("linkCount", linksList.size)
                put("totalSize", totalBytes)
                put("files", transferJson.optJSONArray("files"))
                put("links", transferJson.optJSONArray("links"))
                put("folderStructure", folderStructure)
                if (pin != null) put("pin", pin)
                put("transfer", transferJson)
            }
            newJsonResponse(res.toString())
        } catch (e: Exception) {
            newFixedLengthResponse(Response.Status.INTERNAL_ERROR, "application/json", "{\"error\":\"${e.message}\"}")
        }
    }

    private fun handleLocalUploadPut(session: IHTTPSession, uri: String): Response {
        return try {
            val parts = uri.removePrefix("/api/upload/local/").split("/", limit = 2)
            if (parts.size < 2) {
                drainRequestBody(session)
                return newFixedLengthResponse(Response.Status.BAD_REQUEST, "application/json", "{\"error\":\"Invalid upload URL\"}")
            }
            val transferId = parts[0]
            val rawStorageName = parts[1]
            val fileId = rawStorageName.substringBefore("__")

            val transfer = transfers[transferId]
            val matchedFile = transfer?.let {
                synchronized(it.updateLock) {
                    it.files.find { f -> f.id == fileId || f.storageName == rawStorageName }
                        ?: it.pendingAppends.find { f -> f.id == fileId || f.storageName == rawStorageName }
                }
            }
            val actualStorageName = matchedFile?.storageName ?: rawStorageName.replace(Regex("[/\\\\]"), "_")

            val destDir = File(uploadsDir, transferId).apply { mkdirs() }
            val destFile = File(destDir, actualStorageName)

            val contentLength = session.headers["content-length"]?.toLongOrNull() ?: -1L
            FileOutputStream(destFile).use { fos ->
                val buf = ByteArray(64 * 1024)
                var remaining = contentLength
                while (remaining > 0 || contentLength == -1L) {
                    val toRead = if (contentLength == -1L) buf.size else Math.min(buf.size.toLong(), remaining).toInt()
                    val read = session.inputStream.read(buf, 0, toRead)
                    if (read <= 0) break
                    fos.write(buf, 0, read)
                    if (contentLength != -1L) remaining -= read
                }
            }

            matchedFile?.let {
                it.size = destFile.length()
            }

            newJsonResponse("{\"success\":true}")
        } catch (e: Exception) {
            newFixedLengthResponse(Response.Status.INTERNAL_ERROR, "application/json", "{\"error\":\"${e.message}\"}")
        }
    }

    private fun handleUploadComplete(session: IHTTPSession): Response {
        return try {
            val map = HashMap<String, String>()
            session.parseBody(map)
            val postData = map["postData"] ?: ""
            val json = JSONObject(postData)
            val transferId = json.optString("transferId", "")

            val transfer = transfers[transferId]
                ?: return newFixedLengthResponse(Response.Status.NOT_FOUND, "application/json", "{\"error\":\"Transfer not found\"}")

            val canonicalId = transfer.id
        val transferDir = File(uploadsDir, canonicalId)
            var totalBytes = 0L
            for (f in transfer.files) {
                val fileOnDisk = File(transferDir, f.storageName)
                if (fileOnDisk.exists()) {
                    f.size = fileOnDisk.length()
                    totalBytes += f.size
                }
            }
            transfer.totalSize = totalBytes

            val localIp = NetworkUtils.getLocalIpAddress(context)
            val directUrl = "http://$localIp:8080/t/${transfer.id}"
            val qrCodeDataUrl = NetworkUtils.generateQrBase64(directUrl, 400)
            transfer.directUrl = directUrl
            transfer.qrCode = qrCodeDataUrl

            val transferJson = buildTransferJsonObject(transfer)
            val res = JSONObject().apply {
                put("success", true)
                put("transferId", transfer.id)
                put("shortCode", transfer.shortCode)
                put("code", transfer.shortCode)
                put("transferName", transfer.transferName)
                put("url", directUrl)
                put("directUrl", directUrl)
                put("qrCode", qrCodeDataUrl)
                put("expiresAt", transfer.expiresAt)
                put("fileCount", transfer.files.size)
                put("linkCount", transfer.links.size)
                put("totalSize", transfer.totalSize)
                put("files", transferJson.optJSONArray("files"))
                put("links", transferJson.optJSONArray("links"))
                put("folderStructure", transfer.folderStructure)
                if (transfer.pin != null) put("pin", transfer.pin)
                put("transfer", transferJson)
            }
            newJsonResponse(res.toString())
        } catch (e: Exception) {
            newFixedLengthResponse(Response.Status.INTERNAL_ERROR, "application/json", "{\"error\":\"${e.message}\"}")
        }
    }

    private fun handleAppendInitiate(session: IHTTPSession, idOrCode: String): Response {
        return try {
            val map = HashMap<String, String>()
            session.parseBody(map)
            val postData = map["postData"] ?: "{}"
            val json = JSONObject(postData)

            val transfer = findTransfer(idOrCode)
                ?: return newFixedLengthResponse(Response.Status.NOT_FOUND, "application/json", "{\"error\":\"Transfer not found.\"}")

            if (System.currentTimeMillis() > transfer.expiresAt || transfer.expired) {
                return newFixedLengthResponse(Response.Status.GONE, "application/json", "{\"error\":\"Transfer has already expired.\"}")
            }

            val bodyPin = json.optString("pin", "").trim()
            val expectedPin = transfer.pin
            if (expectedPin != null) {
                val hdrPin = session.headers["x-transfer-pin"]?.trim() ?: ""
                if (hdrPin != expectedPin && bodyPin != expectedPin) {
                    return newFixedLengthResponse(Response.Status.UNAUTHORIZED, "application/json", "{\"error\":\"Incorrect or missing PIN\",\"requirePin\":true}")
                }
            }

            val filesArray = json.optJSONArray("files") ?: JSONArray()
            if (filesArray.length() == 0) {
                return newFixedLengthResponse(Response.Status.BAD_REQUEST, "application/json", "{\"error\":\"No files provided to append.\"}")
            }

            val existingCount = synchronized(transfer.updateLock) { transfer.files.size }
            if (existingCount + filesArray.length() > 30) {
                return newFixedLengthResponse(Response.Status.BAD_REQUEST, "application/json", "{\"error\":\"Cannot exceed 30 files per transfer.\"}")
            }

            var appendTotalSize = 0L
            for (i in 0 until filesArray.length()) {
                val fObj = filesArray.getJSONObject(i)
                val name = fObj.optString("name", "")
                val dotIdx = name.lastIndexOf('.')
                val ext = if (dotIdx >= 0) name.substring(dotIdx).lowercase() else ""
                if (blockedAppendExtensions.contains(ext)) {
                    return newFixedLengthResponse(Response.Status.BAD_REQUEST, "application/json", "{\"error\":\"File type \\\"$ext\\\" is not allowed for security reasons.\"}")
                }
                val sz = fObj.optLong("size", 0L)
                if (sz > 250L * 1024L * 1024L) {
                    return newFixedLengthResponse(Response.Status.PAYLOAD_TOO_LARGE, "application/json", "{\"error\":\"File exceeds 250MB limit.\"}")
                }
                appendTotalSize += sz
            }
            if (transfer.totalSize + appendTotalSize > 1024L * 1024L * 1024L) {
                return newFixedLengthResponse(Response.Status.PAYLOAD_TOO_LARGE, "application/json", "{\"error\":\"Total transfer size exceeds 1GB limit.\"}")
            }

            val newPending = mutableListOf<TransferFileRecord>()
            val uploadUrls = JSONArray()
            for (i in 0 until filesArray.length()) {
                val fObj = filesArray.getJSONObject(i)
                val originalName = fObj.optString("name", "file_$i")
                val safeName = originalName.replace(Regex("[/\\\\]"), "_")
                val size = fObj.optLong("size", 0L)
                val type = fObj.optString("type", "application/octet-stream")
                val fileId = UUID.randomUUID().toString()
                val storageName = "${fileId}__$safeName"

                newPending.add(
                    TransferFileRecord(
                        id = fileId,
                        originalName = safeName,
                        storageName = storageName,
                        size = size,
                        mimetype = type,
                        category = getFileCategory(safeName)
                    )
                )
                uploadUrls.put(JSONObject().apply {
                    put("id", fileId)
                    put("name", safeName)
                    put("storageName", storageName)
                    put("uploadUrl", "/api/upload/local/${transfer.id}/$storageName")
                    put("type", type)
                    put("size", size)
                })
            }

            synchronized(transfer.updateLock) {
                transfer.pendingAppends.addAll(newPending)
            }

            val res = JSONObject().apply {
                put("success", true)
                put("transferId", transfer.id)
                put("files", uploadUrls)
            }
            newJsonResponse(res.toString())
        } catch (e: Exception) {
            newFixedLengthResponse(Response.Status.INTERNAL_ERROR, "application/json", "{\"error\":\"${e.message}\"}")
        }
    }

    private fun handleAppendComplete(session: IHTTPSession, idOrCode: String): Response {
        return try {
            val map = HashMap<String, String>()
            session.parseBody(map)
            val postData = map["postData"] ?: "{}"
            val json = JSONObject(postData)

            val transfer = findTransfer(idOrCode)
                ?: return newFixedLengthResponse(Response.Status.NOT_FOUND, "application/json", "{\"error\":\"Transfer not found.\"}")

            if (System.currentTimeMillis() > transfer.expiresAt || transfer.expired) {
                return newFixedLengthResponse(Response.Status.GONE, "application/json", "{\"error\":\"Transfer has already expired.\"}")
            }

            val bodyPin = json.optString("pin", "").trim()
            val expectedPin = transfer.pin
            if (expectedPin != null) {
                val hdrPin = session.headers["x-transfer-pin"]?.trim() ?: ""
                if (hdrPin != expectedPin && bodyPin != expectedPin) {
                    return newFixedLengthResponse(Response.Status.UNAUTHORIZED, "application/json", "{\"error\":\"Incorrect or missing PIN\",\"requirePin\":true}")
                }
            }

            val requestedIdsJson = json.optJSONArray("fileIds")
            val requestedIds = if (requestedIdsJson != null && requestedIdsJson.length() > 0) {
                (0 until requestedIdsJson.length()).mapNotNull { requestedIdsJson.optString(it, null) }.toSet()
            } else null

            val transferDir = File(uploadsDir, transfer.id)
            var appendedCount = 0
            synchronized(transfer.updateLock) {
                val toCommit = if (requestedIds != null) {
                    transfer.pendingAppends.filter { requestedIds.contains(it.id) }
                } else {
                    transfer.pendingAppends.toList()
                }
                if (toCommit.isEmpty()) {
                    return newFixedLengthResponse(Response.Status.BAD_REQUEST, "application/json", "{\"error\":\"No pending files to append.\"}")
                }
                val existingIds = transfer.files.map { it.id }.toSet()
                for (f in toCommit) {
                    if (!existingIds.contains(f.id)) {
                        val onDisk = File(transferDir, f.storageName)
                        if (onDisk.exists()) {
                            f.size = onDisk.length()
                        }
                        transfer.files.add(f)
                        appendedCount += 1
                    }
                    transfer.pendingAppends.remove(f)
                }
                transfer.totalSize = transfer.files.sumOf { it.size }
            }
            notifyTransferUpdated(transfer)

            val transferJson = buildTransferJsonObject(transfer)
            val res = JSONObject().apply {
                put("success", true)
                put("transferId", transfer.id)
                put("shortCode", transfer.shortCode)
                put("expiresAt", transfer.expiresAt)
                put("fileCount", synchronized(transfer.updateLock) { transfer.files.size })
                put("totalSize", transfer.totalSize)
                put("appendedCount", appendedCount)
                put("files", transferJson.optJSONArray("files"))
            }
            newJsonResponse(res.toString())
        } catch (e: Exception) {
            newFixedLengthResponse(Response.Status.INTERNAL_ERROR, "application/json", "{\"error\":\"${e.message}\"}")
        }
    }

    private fun handleAppendMultipart(session: IHTTPSession, idOrCode: String): Response {
        return try {
            val filesMap = HashMap<String, String>()
            session.parseBody(filesMap)
            val transfer = findTransfer(idOrCode)
                ?: return newFixedLengthResponse(Response.Status.NOT_FOUND, "application/json", "{\"error\":\"Transfer not found.\"}")

            if (System.currentTimeMillis() > transfer.expiresAt || transfer.expired) {
                return newFixedLengthResponse(Response.Status.GONE, "application/json", "{\"error\":\"Transfer has already expired.\"}")
            }
            if (!verifyTransferPin(session, transfer)) {
                return newFixedLengthResponse(Response.Status.UNAUTHORIZED, "application/json", "{\"error\":\"Incorrect or missing PIN\"}")
            }

            val params = session.parameters
            val transferDir = File(uploadsDir, transfer.id).apply { mkdirs() }
            val added = mutableListOf<TransferFileRecord>()
            for ((key, tempFilePath) in filesMap) {
                if (key.startsWith("files") || key == "files") {
                    val tempFile = File(tempFilePath)
                    if (tempFile.exists()) {
                        val originalName = params[key]?.firstOrNull() ?: tempFile.name
                        val safeName = originalName.replace(Regex("[/\\\\]"), "_")
                        val fileId = UUID.randomUUID().toString()
                        val storageName = "${fileId}__$safeName"
                        val destFile = File(transferDir, storageName)
                        tempFile.copyTo(destFile, overwrite = true)
                        added.add(
                            TransferFileRecord(
                                id = fileId,
                                originalName = safeName,
                                storageName = storageName,
                                size = destFile.length(),
                                mimetype = getMimeTypeForAsset(safeName),
                                category = getFileCategory(safeName)
                            )
                        )
                    }
                }
            }
            if (added.isEmpty()) {
                return newFixedLengthResponse(Response.Status.BAD_REQUEST, "application/json", "{\"error\":\"No files uploaded.\"}")
            }

            synchronized(transfer.updateLock) {
                transfer.files.addAll(added)
                transfer.totalSize = transfer.files.sumOf { it.size }
            }
            notifyTransferUpdated(transfer)

            val transferJson = buildTransferJsonObject(transfer)
            val res = JSONObject().apply {
                put("success", true)
                put("transferId", transfer.id)
                put("shortCode", transfer.shortCode)
                put("expiresAt", transfer.expiresAt)
                put("fileCount", synchronized(transfer.updateLock) { transfer.files.size })
                put("totalSize", transfer.totalSize)
                put("appendedCount", added.size)
                put("files", transferJson.optJSONArray("files"))
            }
            newJsonResponse(res.toString())
        } catch (e: Exception) {
            newFixedLengthResponse(Response.Status.INTERNAL_ERROR, "application/json", "{\"error\":\"${e.message}\"}")
        }
    }

    private fun handleTransferEvents(session: IHTTPSession, idOrCode: String): Response {
        val transfer = findTransfer(idOrCode)
            ?: return newFixedLengthResponse(Response.Status.NOT_FOUND, "application/json", "{\"error\":\"Transfer not found\"}")
        if (System.currentTimeMillis() > transfer.expiresAt || transfer.expired) {
            return newFixedLengthResponse(Response.Status.GONE, "application/json", "{\"error\":\"Transfer expired\"}")
        }
        if (!verifyTransferPin(session, transfer)) {
            return newFixedLengthResponse(Response.Status.UNAUTHORIZED, "application/json", "{\"error\":\"Incorrect or missing PIN\"}")
        }

        val pipedIn = PipedInputStream(16384)
        val pipedOut = PipedOutputStream(pipedIn)

        Thread {
            try {
                pipedOut.use { out ->
                    var knownVersion = transfer.updateVersion
                    val initJson = JSONObject().apply {
                        put("reason", "ready")
                        put("transfer", buildTransferJsonObject(transfer))
                    }.toString()
                    out.write("retry: 1000\nevent: ready\ndata: $initJson\n\n".toByteArray(Charsets.UTF_8))
                    out.flush()

                    val deadline = System.currentTimeMillis() + 20000L
                    while (System.currentTimeMillis() < deadline && !transfer.expired) {
                        val remainingWait = Math.min(8000L, Math.max(200L, deadline - System.currentTimeMillis()))
                        synchronized(transfer.updateLock) {
                            if (transfer.updateVersion == knownVersion && !transfer.expired) {
                                try {
                                    transfer.updateLock.wait(remainingWait)
                                } catch (_: InterruptedException) {
                                    return@Thread
                                }
                            }
                        }
                        if (transfer.expired) {
                            out.write("event: expired\ndata: {}\n\n".toByteArray(Charsets.UTF_8))
                            out.flush()
                            break
                        }
                        val nextVer = transfer.updateVersion
                        if (nextVer != knownVersion) {
                            knownVersion = nextVer
                            val updateJson = JSONObject().apply {
                                put("reason", "files_added")
                                put("transfer", buildTransferJsonObject(transfer))
                            }.toString()
                            out.write("event: files_added\ndata: $updateJson\n\n".toByteArray(Charsets.UTF_8))
                            out.flush()
                        } else {
                            out.write(": ping\n\n".toByteArray(Charsets.UTF_8))
                            out.flush()
                        }
                    }
                }
            } catch (_: Exception) {
                try { pipedOut.close() } catch (_: Exception) {}
            }
        }.apply {
            isDaemon = true
            start()
        }

        val sseResponse = newChunkedResponse(Response.Status.OK, "text/event-stream; charset=UTF-8", pipedIn)
        sseResponse.setGzipEncoding(false)
        sseResponse.setChunkedTransfer(true)
        sseResponse.addHeader("Cache-Control", "no-cache, no-store, no-transform")
        sseResponse.addHeader("Connection", "keep-alive")
        return sseResponse
    }

    private fun handleGetTransfer(transfer: TransferRecord): Response {
        val transferJson = buildTransferJsonObject(transfer)
        // Return flat properties for modern web clients AND nested "transfer" object for backwards compatibility
        transferJson.put("transfer", JSONObject(transferJson.toString()))
        return newJsonResponse(transferJson.toString())
    }

    private fun buildTransferJsonObject(transfer: TransferRecord): JSONObject {
        val filesCopy: List<TransferFileRecord>
        val linksCopy: List<String>
        synchronized(transfer.updateLock) {
            filesCopy = transfer.files.toList()
            linksCopy = transfer.links.toList()
        }
        val filesArray = JSONArray()
        for (f in filesCopy) {
            val fObj = JSONObject().apply {
                put("id", f.id)
                put("name", f.originalName)
                put("originalName", f.originalName)
                put("customName", f.originalName)
                put("storageName", f.storageName)
                put("size", f.size)
                put("mimetype", f.mimetype)
                put("mimeType", f.mimetype)
                put("category", getFileCategory(f.originalName))
            }
            filesArray.put(fObj)
        }
        val linksArray = JSONArray()
        for (l in linksCopy) {
            linksArray.put(l)
        }
        return JSONObject().apply {
            put("id", transfer.id)
            put("shortCode", transfer.shortCode)
            put("code", transfer.shortCode)
            put("transferName", transfer.transferName)
            put("totalSize", transfer.totalSize)
            put("fileCount", filesCopy.size)
            put("linkCount", linksCopy.size)
            put("createdAt", transfer.createdAt)
            put("expiresAt", transfer.expiresAt)
            put("isOffline", true)
            put("requirePin", transfer.pin != null)
            put("hasPin", transfer.pin != null)
            put("qrCode", transfer.qrCode)
            put("directUrl", transfer.directUrl)
            put("url", transfer.directUrl)
            put("files", filesArray)
            put("links", linksArray)
            put("folderStructure", transfer.folderStructure)
            put("version", transfer.updateVersion)
        }
    }

    private fun handleFileDownload(session: IHTTPSession, transferId: String, fileId: String): Response {
        val transfer = findTransfer(transferId)
            ?: return newFixedLengthResponse(Response.Status.NOT_FOUND, MIME_PLAINTEXT, "Transfer not found")

        if (System.currentTimeMillis() > transfer.expiresAt) {
            return newFixedLengthResponse(Response.Status.GONE, MIME_PLAINTEXT, "This transfer has expired")
        }
        if (!verifyTransferPin(session, transfer)) {
            return newFixedLengthResponse(Response.Status.UNAUTHORIZED, MIME_PLAINTEXT, "Incorrect or missing PIN")
        }

        val fileRecord = transfer.files.find { it.id == fileId || it.storageName == fileId }
            ?: return newFixedLengthResponse(Response.Status.NOT_FOUND, MIME_PLAINTEXT, "File not found")

        val fileOnDisk = File(uploadsDir, "${transfer.id}/${fileRecord.storageName}")
        if (!fileOnDisk.exists()) {
            return newFixedLengthResponse(Response.Status.NOT_FOUND, MIME_PLAINTEXT, "File missing on disk")
        }

        return try {
            val fis = FileInputStream(fileOnDisk)
            val customName = session.parameters["name"]?.firstOrNull()?.takeIf { it.isNotBlank() } ?: fileRecord.originalName
            val cleanHeaderName = customName.replace(Regex("[\r\n\"]"), "_")
            val isInline = session.parameters["inline"]?.firstOrNull() == "1"
            val dispositionType = if (isInline) "inline" else "attachment"
            val safeName = URLEncoder.encode(customName, "UTF-8").replace("+", "%20")
            val inferredMime = if (fileRecord.mimetype.isBlank() || fileRecord.mimetype == "application/octet-stream") {
                getMimeTypeForAsset(fileRecord.originalName)
            } else {
                fileRecord.mimetype
            }
            val res = newFixedLengthResponse(
                Response.Status.OK,
                inferredMime,
                fis,
                fileOnDisk.length()
            )
            res.addHeader("Content-Disposition", "$dispositionType; filename=\"$cleanHeaderName\"; filename*=UTF-8''$safeName")
            res.addHeader("Accept-Ranges", "bytes")

            if (!isInline) {
                onDownloadCompleted?.invoke(fileRecord.originalName)
            }
            res
        } catch (e: Exception) {
            newFixedLengthResponse(Response.Status.INTERNAL_ERROR, MIME_PLAINTEXT, "Download error: ${e.message}")
        }
    }

    private fun handleZipDownload(session: IHTTPSession, transferId: String): Response {
        val transfer = findTransfer(transferId)
            ?: return newFixedLengthResponse(Response.Status.NOT_FOUND, MIME_PLAINTEXT, "Transfer not found")

        if (System.currentTimeMillis() > transfer.expiresAt) {
            return newFixedLengthResponse(Response.Status.GONE, MIME_PLAINTEXT, "This transfer has expired")
        }
        if (!verifyTransferPin(session, transfer)) {
            return newFixedLengthResponse(Response.Status.UNAUTHORIZED, MIME_PLAINTEXT, "Incorrect or missing PIN")
        }

        val selectedFilter = session.parameters["files"]?.firstOrNull()
            ?.split(",")
            ?.map { it.trim() }
            ?.filter { it.isNotEmpty() }
            ?.toSet()

        val canonicalId = transfer.id
        val transferDir = File(uploadsDir, canonicalId)
        val filesToZip = transfer.files
            .filter { selectedFilter == null || selectedFilter.contains(it.id) }
            .mapNotNull { f ->
                val diskFile = File(transferDir, f.storageName)
                if (diskFile.exists()) Pair(f.originalName, diskFile) else null
            }

        if (filesToZip.isEmpty()) {
            return newFixedLengthResponse(Response.Status.NOT_FOUND, MIME_PLAINTEXT, "No files found to zip")
        }

        val pipedOut = PipedOutputStream()
        val pipedIn = PipedInputStream(pipedOut, 64 * 1024)

        Thread {
            try {
                ZipOutputStream(pipedOut).use { zos ->
                    val buffer = ByteArray(32 * 1024)
                    val usedNames = HashSet<String>()
                    for ((rawName, diskFile) in filesToZip) {
                        try {
                            var entryName = rawName
                            var counter = 1
                            while (!usedNames.add(entryName)) {
                                val dot = rawName.lastIndexOf('.')
                                entryName = if (dot > 0) {
                                    "${rawName.substring(0, dot)} ($counter)${rawName.substring(dot)}"
                                } else {
                                    "$rawName ($counter)"
                                }
                                counter++
                            }
                            FileInputStream(diskFile).use { fis ->
                                zos.putNextEntry(ZipEntry(entryName))
                                var len: Int
                                while (fis.read(buffer).also { len = it } > 0) {
                                    zos.write(buffer, 0, len)
                                }
                                zos.closeEntry()
                            }
                        } catch (_: Exception) {}
                    }
                    zos.finish()
                }
            } catch (_: Exception) {}
        }.start()

        val baseName = session.parameters["name"]?.firstOrNull()?.takeIf { it.isNotBlank() } ?: transfer.transferName
        val zipFileName = if (baseName.lowercase().endsWith(".zip")) baseName else "$baseName.zip"
        val response = newChunkedResponse(Response.Status.OK, "application/zip", pipedIn)
        response.addHeader("Content-Disposition", "attachment; filename=\"$zipFileName\"")
        onDownloadCompleted?.invoke("All Files (ZIP)")
        return response
    }

    private fun serveAssetFile(path: String, mimeType: String): Response? {
        val bytes = readWebAssetCached(context, path) ?: return null
        val res = newFixedLengthResponse(
            Response.Status.OK,
            mimeType,
            ByteArrayInputStream(bytes),
            bytes.size.toLong()
        )
        val lower = path.lowercase()
        if (lower.endsWith(".html")) {
            res.addHeader("Cache-Control", "no-store")
        } else {
            res.addHeader("Cache-Control", "public, max-age=3600")
        }
        return res
    }

    private fun getMimeTypeForAsset(path: String): String {
        val base = getBaseMimeTypeForAsset(path)
        return when (base) {
            "text/html", "text/css", "application/javascript", "text/plain", "application/json" -> "$base; charset=UTF-8"
            else -> base
        }
    }

    private fun handleOnlineProxy(session: IHTTPSession, uri: String, method: Method): Response {
        val remotePath = uri.removePrefix("/online-proxy")
        val qs = session.queryParameterString?.takeIf { it.isNotBlank() }?.let { "?$it" } ?: ""
        val onlineBase = HubNotificationHelper.DEFAULT_ONLINE_BASE
        val targetUrl = "$onlineBase$remotePath$qs"
        val isSse = remotePath.endsWith("/events")

        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(targetUrl).openConnection() as HttpURLConnection).apply {
                requestMethod = method.name
                connectTimeout = 15000
                readTimeout = if (isSse) 65000 else 120000
                useCaches = false
                instanceFollowRedirects = true

                session.headers["content-type"]?.let { setRequestProperty("Content-Type", it) }
                session.headers["authorization"]?.let { setRequestProperty("Authorization", it) }
                session.headers["accept"]?.let { setRequestProperty("Accept", it) }
                session.headers["user-agent"]?.let { setRequestProperty("User-Agent", it) }
                if (isSse) setRequestProperty("Accept-Encoding", "identity")
                session.headers["x-transfer-pin"]?.let { setRequestProperty("x-transfer-pin", it) }
                session.headers["x-receiver-lat"]?.let { setRequestProperty("x-receiver-lat", it) }
                session.headers["x-receiver-lon"]?.let { setRequestProperty("x-receiver-lon", it) }
                session.headers["x-space-pin"]?.let { setRequestProperty("x-space-pin", it) }
                session.headers["x-labdrop-device"]?.let { setRequestProperty("x-labdrop-device", it) }

                if (method == Method.POST || method == Method.PUT) {
                    val contentLength = session.headers["content-length"]?.toLongOrNull() ?: -1L
                    val isChunked = session.headers["transfer-encoding"]?.contains("chunked", ignoreCase = true) == true
                    doOutput = true
                    if (contentLength >= 0L) {
                        setFixedLengthStreamingMode(contentLength)
                        outputStream.use { out ->
                            val buf = ByteArray(32 * 1024)
                            var remaining = contentLength
                            while (remaining > 0L) {
                                val toRead = Math.min(buf.size.toLong(), remaining).toInt()
                                val read = session.inputStream.read(buf, 0, toRead)
                                if (read <= 0) break
                                out.write(buf, 0, read)
                                remaining -= read
                            }
                            out.flush()
                        }
                    } else if (isChunked) {
                        setChunkedStreamingMode(0)
                        outputStream.use { out ->
                            val buf = ByteArray(32 * 1024)
                            while (true) {
                                val read = session.inputStream.read(buf)
                                if (read <= 0) break
                                out.write(buf, 0, read)
                            }
                            out.flush()
                        }
                    }
                }
            }

            val code = conn.responseCode
            val contentType = conn.contentType ?: "application/json; charset=UTF-8"
            val rawStream = if (code in 200..399) {
                conn.inputStream
            } else {
                conn.errorStream ?: java.io.ByteArrayInputStream(ByteArray(0))
            }

            val statusObj: Response.IStatus = Response.Status.lookup(code) ?: object : Response.IStatus {
                override fun getDescription(): String = "$code HTTP Status"
                override fun getRequestStatus(): Int = code
            }

            val activeConn = conn
            val wrappedStream = object : FilterInputStream(rawStream) {
                override fun close() {
                    try {
                        super.close()
                    } finally {
                        try { activeConn.disconnect() } catch (_: Exception) {}
                    }
                }
            }

            val upstreamDisposition = conn.getHeaderField("Content-Disposition")
            val len = conn.contentLengthLong
            val proxyResponse = if (len >= 0L) {
                newFixedLengthResponse(statusObj, contentType, wrappedStream, len)
            } else {
                newChunkedResponse(statusObj, contentType, wrappedStream)
            }
            if (!upstreamDisposition.isNullOrBlank()) {
                proxyResponse.addHeader("Content-Disposition", upstreamDisposition)
            }
            if (isSse || contentType.contains("text/event-stream", ignoreCase = true)) {
                // NanoHTTPD auto-enables GZIPOutputStream for "text/*" MIME types, which buffers
                // small initial SSE frames in memory and stalls EventSource on "Pairing...".
                proxyResponse.setGzipEncoding(false)
                proxyResponse.setChunkedTransfer(true)
                proxyResponse.addHeader("Cache-Control", "no-cache, no-store, no-transform")
                proxyResponse.addHeader("X-Accel-Buffering", "no")
            }
            proxyResponse
        } catch (e: Exception) {
            try { conn?.disconnect() } catch (_: Exception) {}
            val errJson = JSONObject().apply {
                put("error", "Could not connect to labdrop.online. Please check your internet connection.")
            }.toString()
            newFixedLengthResponse(Response.Status.SERVICE_UNAVAILABLE, "application/json; charset=UTF-8", errJson)
        }
    }

    private fun escapeHtmlText(text: String): String {
        return text
            .replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
            .replace("\"", "&quot;")
    }

    private fun formatReadableBytes(bytes: Long): String {
        if (bytes < 1024L) return "$bytes B"
        val kb = bytes / 1024.0
        if (kb < 1024.0) return String.format(java.util.Locale.US, "%.1f KB", kb)
        val mb = kb / 1024.0
        if (mb < 1024.0) return String.format(java.util.Locale.US, "%.1f MB", mb)
        return String.format(java.util.Locale.US, "%.2f GB", mb / 1024.0)
    }

    private fun handleExternalLanRoot(session: IHTTPSession): Response {
        val active = getActiveTransfersNewestFirst()
        if (active.size == 1) {
            val redirect = newFixedLengthResponse(Response.Status.REDIRECT, MIME_HTML, "")
            redirect.addHeader("Location", "/t/${active[0].id}")
            redirect.addHeader("Cache-Control", "no-store, no-cache, must-revalidate")
            redirect.addHeader("Pragma", "no-cache")
            return redirect
        }

        val itemsHtml = if (active.isEmpty()) {
            """
            <div style="text-align:center; padding: 28px 18px; border: 1.5px dashed #E2D9C8; border-radius: 14px; background: #FFFDF8;">
              <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#C48B28" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom:10px;"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/></svg>
              <div style="font-size:1.05rem; font-weight:700; color:#1E293B; margin-bottom:6px;">Connected to Sender Device</div>
              <div style="font-size:0.9rem; color:#64748B; line-height:1.5;">Waiting for the sender to start sharing files. This page will open automatically as soon as files are ready.</div>
            </div>
            <script>
              setInterval(function () {
                fetch('/api/offline/active', { cache: 'no-store' })
                  .then(function (r) { return r.json(); })
                  .then(function (d) {
                    if (d && Array.isArray(d.transfers) && d.transfers.length === 1 && d.transfers[0].id) {
                      window.location.href = '/t/' + encodeURIComponent(d.transfers[0].id);
                    } else if (d && Array.isArray(d.transfers) && d.transfers.length > 1) {
                      window.location.reload();
                    }
                  }).catch(function () {});
              }, 2200);
            </script>
            """.trimIndent()
        } else {
            val sb = StringBuilder()
            sb.append("""<div style="display:flex; flex-direction:column; gap:10px;">""")
            for (t in active) {
                val safeName = escapeHtmlText(t.transferName)
                val fCount = synchronized(t.updateLock) { t.files.size }
                val lCount = synchronized(t.updateLock) { t.links.size }
                val metaParts = mutableListOf<String>()
                if (fCount > 0) metaParts.add("$fCount ${if (fCount == 1) "file" else "files"}")
                if (lCount > 0) metaParts.add("$lCount ${if (lCount == 1) "note" else "notes"}")
                if (t.totalSize > 0) metaParts.add(formatReadableBytes(t.totalSize))
                val pinChip = if (t.pin != null) """<span style="padding:2px 8px; border-radius:999px; background:#FEF3C7; color:#92400E; font-size:0.75rem; font-weight:700;">PIN</span>""" else ""
                sb.append(
                    """
                    <a href="/t/${escapeHtmlText(t.id)}" style="display:flex; align-items:center; justify-content:space-between; gap:12px; padding:14px 16px; border:1px solid #E5DEC9; border-radius:12px; background:#FFFDF8; text-decoration:none; color:#1E293B;">
                      <div style="min-width:0;">
                        <div style="font-weight:700; font-size:0.98rem; display:flex; align-items:center; gap:8px; flex-wrap:wrap;"><span>$safeName</span>$pinChip</div>
                        <div style="font-size:0.82rem; color:#64748B; margin-top:3px;">${metaParts.joinToString(" • ").ifEmpty { "Ready to open" }}</div>
                      </div>
                      <span style="padding:7px 14px; border-radius:8px; background:#F59E0B; color:#111827; font-weight:700; font-size:0.84rem; white-space:nowrap;">Open</span>
                    </a>
                    """.trimIndent()
                )
            }
            sb.append("</div>")
            sb.toString()
        }

        val pageHtml = """
            <!DOCTYPE html>
            <html lang="en">
            <head>
              <meta charset="UTF-8">
              <meta name="viewport" content="width=device-width, initial-scale=1.0">
              <title>LabDrop — Offline LAN Transfer</title>
            </head>
            <body style="margin:0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif; background:#FAF7F0; color:#1E293B; min-height:100vh; display:flex; align-items:center; justify-content:center; padding:20px; box-sizing:border-box;">
              <div style="width:100%; max-width:460px; background:#FFFFFF; border:1px solid #EAE2D0; border-radius:18px; padding:24px; box-shadow:0 12px 30px rgba(30,41,59,0.08);">
                <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:18px;">
                  <div style="font-weight:800; font-size:1.25rem; letter-spacing:-0.02em; color:#111827;">Lab<span style="color:#D97706;">Drop</span></div>
                  <span style="padding:4px 10px; border-radius:999px; background:#ECFDF5; color:#047857; font-size:0.75rem; font-weight:700;">Offline LAN</span>
                </div>
                $itemsHtml
                <div style="margin-top:16px; text-align:center; font-size:0.78rem; color:#94A3B8;">Direct Wi-Fi / Hotspot transfer · Zero internet needed</div>
              </div>
            </body>
            </html>
        """.trimIndent()
        val res = newFixedLengthResponse(Response.Status.OK, "text/html; charset=UTF-8", pageHtml)
        res.addHeader("Cache-Control", "no-store, no-cache, must-revalidate")
        res.addHeader("Pragma", "no-cache")
        return res
    }

    private fun handleOfflineActiveList(session: IHTTPSession): Response {
        val localIp = NetworkUtils.getLocalIpAddress(context)
        val reqHost = (session.headers["host"] ?: "").trim()
        val baseOrigin = if (reqHost.isNotEmpty() && !reqHost.startsWith("127.0.0.1") && !reqHost.startsWith("localhost")) {
            "http://$reqHost"
        } else {
            "http://$localIp:8080"
        }
        val active = getActiveTransfersNewestFirst()
        val arr = JSONArray()
        for (t in active) {
            arr.put(buildActiveSummaryJson(t, baseOrigin))
        }
        return newJsonResponse(JSONObject().apply {
            put("transfers", arr)
            put("hostIp", localIp)
        }.toString())
    }

    private fun handleOfflineNearby(): Response {
        val targets = NetworkUtils.getLanDiscoveryTargets(context)
        val foundMap = ConcurrentHashMap<String, JSONObject>()
        val threads = mutableListOf<Thread>()

        // 1. Parallel HTTP checks to LAN gateway / hotspot peers
        for (host in targets.candidateHosts) {
            if (targets.selfIps.contains(host)) continue
            val t = Thread({
                var conn: HttpURLConnection? = null
                try {
                    val probeUrl = URL("http://$host:8080/api/offline/active")
                    conn = (probeUrl.openConnection() as HttpURLConnection).apply {
                        connectTimeout = 650
                        readTimeout = 750
                    }
                    if (conn.responseCode == 200) {
                        val body = conn.inputStream.bufferedReader().use { it.readText() }
                        val parsed = JSONObject(body)
                        val arr = parsed.optJSONArray("transfers") ?: JSONArray()
                        for (i in 0 until arr.length()) {
                            val item = arr.optJSONObject(i) ?: continue
                            val id = item.optString("id", "")
                            if (id.isEmpty()) continue
                            item.put("hostIp", host)
                            item.put("url", "http://$host:8080/t/$id")
                            foundMap["$host|$id"] = item
                        }
                    }
                } catch (_: Exception) {
                } finally {
                    try { conn?.disconnect() } catch (_: Exception) {}
                }
            }, "LabDropNearbyHttp")
            t.start()
            threads.add(t)
        }

        // 2. UDP broadcast LABDROP_NEARBY across active local broadcast interfaces
        val udpThread = Thread({
            var sock: DatagramSocket? = null
            try {
                sock = DatagramSocket().apply {
                    broadcast = true
                    soTimeout = 750
                }
                val payload = "LABDROP_NEARBY".toByteArray(Charsets.UTF_8)
                for (bcast in targets.broadcastAddresses) {
                    try {
                        sock.send(DatagramPacket(payload, payload.size, InetAddress.getByName(bcast), 41236))
                    } catch (_: Exception) {}
                }
                val deadline = System.currentTimeMillis() + 750L
                val buf = ByteArray(4096)
                while (System.currentTimeMillis() < deadline) {
                    val pkt = DatagramPacket(buf, buf.size)
                    sock.receive(pkt)
                    val senderIp = pkt.address?.hostAddress ?: ""
                    if (targets.selfIps.contains(senderIp)) continue
                    val text = String(pkt.data, pkt.offset, pkt.length, Charsets.UTF_8).trim()
                    val parsed = try { JSONObject(text) } catch (_: Exception) { null } ?: continue
                    val hostIp = parsed.optString("hostIp", "").ifEmpty { senderIp }
                    val arr = parsed.optJSONArray("transfers") ?: JSONArray()
                    for (i in 0 until arr.length()) {
                        val item = arr.optJSONObject(i) ?: continue
                        val id = item.optString("id", "")
                        if (id.isEmpty()) continue
                        item.put("hostIp", hostIp)
                        item.put("url", "http://$hostIp:8080/t/$id")
                        foundMap["$hostIp|$id"] = item
                    }
                }
            } catch (_: Exception) {
            } finally {
                try { sock?.close() } catch (_: Exception) {}
            }
        }, "LabDropNearbyUdp")
        udpThread.start()
        threads.add(udpThread)

        for (t in threads) {
            try { t.join(900) } catch (_: Exception) {}
        }

        val sorted = foundMap.values.sortedByDescending { it.optLong("createdAt", 0L) }
        val resultArr = JSONArray()
        for (item in sorted) {
            resultArr.put(item)
        }
        return newJsonResponse(JSONObject().apply {
            put("transfers", resultArr)
        }.toString())
    }

    private fun handleOfflineDiscover(session: IHTTPSession): Response {
        val code = (session.parameters["code"]?.firstOrNull() ?: "").trim().uppercase()
        if (code.length < 3 || !Regex("^[A-Z0-9]{3,20}$").matches(code)) {
            return newJsonResponse("{\"found\":false}")
        }
        val targets = NetworkUtils.getLanDiscoveryTargets(context)
        val resultRef = AtomicReference<JSONObject?>(null)
        val latch = CountDownLatch(1)

        // 1. Parallel HTTP probes against Wi-Fi gateway and common hotspot hosts
        for (host in targets.candidateHosts) {
            if (targets.selfIps.contains(host)) continue
            Thread({
                var conn: HttpURLConnection? = null
                try {
                    val probeUrl = URL("http://$host:8080/api/transfer/code/$code")
                    conn = (probeUrl.openConnection() as HttpURLConnection).apply {
                        connectTimeout = 650
                        readTimeout = 700
                    }
                    if (conn.responseCode == 200) {
                        val body = conn.inputStream.bufferedReader().use { it.readText() }
                        val parsed = JSONObject(body)
                        val id = parsed.optString("id", "")
                        if (id.isNotEmpty()) {
                            val hit = JSONObject().apply {
                                put("found", true)
                                put("id", id)
                                put("shortCode", parsed.optString("shortCode", code))
                                put("url", "http://$host:8080/t/$id")
                            }
                            if (resultRef.compareAndSet(null, hit)) latch.countDown()
                        }
                    }
                } catch (_: Exception) {
                } finally {
                    try { conn?.disconnect() } catch (_: Exception) {}
                }
            }, "LabDropPeerHttpProbe").start()
        }

        // 2. UDP broadcast ping across local interfaces
        Thread({
            var sock: DatagramSocket? = null
            try {
                sock = DatagramSocket().apply {
                    broadcast = true
                    soTimeout = 700
                }
                val payload = "LABDROP_FIND:$code".toByteArray(Charsets.UTF_8)
                for (bcast in targets.broadcastAddresses) {
                    try {
                        val addr = InetAddress.getByName(bcast)
                        sock.send(DatagramPacket(payload, payload.size, addr, 41236))
                    } catch (_: Exception) {}
                }
                val deadline = System.currentTimeMillis() + 700L
                val buf = ByteArray(1024)
                while (resultRef.get() == null && System.currentTimeMillis() < deadline) {
                    val pkt = DatagramPacket(buf, buf.size)
                    sock.receive(pkt)
                    val senderIp = pkt.address?.hostAddress ?: ""
                    if (targets.selfIps.contains(senderIp)) continue
                    val text = String(pkt.data, pkt.offset, pkt.length, Charsets.UTF_8).trim()
                    val parsed = try { JSONObject(text) } catch (_: Exception) { null } ?: continue
                    if (parsed.optBoolean("found", false) && parsed.optString("id", "").isNotEmpty()) {
                        val resolvedUrl = parsed.optString("url", "").ifEmpty {
                            "http://$senderIp:8080/t/${parsed.optString("id")}"
                        }
                        val hit = JSONObject().apply {
                            put("found", true)
                            put("id", parsed.optString("id"))
                            put("shortCode", parsed.optString("shortCode", code))
                            put("url", resolvedUrl)
                        }
                        if (resultRef.compareAndSet(null, hit)) latch.countDown()
                        break
                    }
                }
            } catch (_: Exception) {
            } finally {
                try { sock?.close() } catch (_: Exception) {}
            }
        }, "LabDropUdpDiscover").start()

        try {
            latch.await(800, TimeUnit.MILLISECONDS)
        } catch (_: Exception) {}

        val hit = resultRef.get()
        return newJsonResponse(hit?.toString() ?: "{\"found\":false}")
    }

    private fun handleOfflineProbe(session: IHTTPSession): Response {
        val rawUrl = (session.parameters["url"]?.firstOrNull() ?: "").trim()
        if (!rawUrl.startsWith("http://", ignoreCase = true)) {
            return newJsonResponse("{\"reachable\":false,\"error\":\"Only local http:// probe URLs supported\"}")
        }
        val parsed = try { Uri.parse(rawUrl) } catch (_: Exception) { null }
        val host = parsed?.host?.lowercase() ?: ""
        val isPrivateLan = Regex("^(localhost|127\\.|10\\.|192\\.168\\.|172\\.(1[6-9]|2\\d|3[01])\\.)").containsMatchIn(host)
        if (!isPrivateLan) {
            return newJsonResponse("{\"reachable\":false,\"error\":\"Non-LAN host rejected\"}")
        }
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(rawUrl).openConnection() as HttpURLConnection).apply {
                connectTimeout = 1800
                readTimeout = 2000
                instanceFollowRedirects = false
            }
            val code = conn.responseCode
            newJsonResponse(JSONObject().apply {
                put("reachable", code in 200..499)
                put("status", code)
            }.toString())
        } catch (e: Exception) {
            newJsonResponse(JSONObject().apply {
                put("reachable", false)
                put("error", e.message ?: "Unreachable")
            }.toString())
        } finally {
            try { conn?.disconnect() } catch (_: Exception) {}
        }
    }

    private fun newJsonResponse(json: String): Response {
        return newFixedLengthResponse(Response.Status.OK, "application/json; charset=UTF-8", json)
    }
}
