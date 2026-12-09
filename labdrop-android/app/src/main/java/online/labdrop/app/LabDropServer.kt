package online.labdrop.app

import android.content.Context
import android.net.Uri
import fi.iki.elonen.NanoHTTPD
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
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
import java.net.InetAddress
import java.net.InetSocketAddress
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
            "window.LABDROP_CONFIG = { contactEmail: 'yuvaan.creates@gmail.com', portfolioUrl: '', isAndroidApp: true, onlineApiBase: 'https://labdrop.online', onlineProxyBase: '/online-proxy' };"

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

    override fun start(timeout: Int, daemon: Boolean) {
        super.start(timeout, daemon)
        startUdpDiscoveryResponder()
    }

    override fun stop() {
        udpRunning = false
        try { udpSocket?.close() } catch (_: Exception) {}
        udpSocket = null
        super.stop()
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
                    if (!msg.startsWith("LABDROP_FIND:")) continue
                    val targetCode = msg.removePrefix("LABDROP_FIND:").trim().uppercase()
                    if (targetCode.isEmpty()) continue
                    val now = System.currentTimeMillis()
                    val match = transfers.values.find {
                        !it.expired && it.expiresAt > now && it.shortCode.equals(targetCode, ignoreCase = true)
                    } ?: continue
                    val localIp = NetworkUtils.getLocalIpAddress(context)
                    val directUrl = "http://$localIp:8080/t/${match.id}"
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
        return transfers[trimmed] ?: transfers.values.find { it.shortCode.equals(trimmed, ignoreCase = true) }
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
                "window.LABDROP_CONFIG = { contactEmail: 'yuvaan.creates@gmail.com', portfolioUrl: '', isAndroidApp: true, appVersion: $safeVer, appVersionCode: $appVerCode, onlineApiBase: $safeOnline, onlineProxyBase: '/online-proxy' };"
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
                    put("appVersion", appVer)
                    put("appVersionCode", appVerCode)
                    put("onlineApiBase", onlineBase)
                    put("onlineProxyBase", "/online-proxy")
                }
            }
            return newJsonResponse(config.toString())
        }

        // 2c. LAN Peer Offline Discovery & Reachability Probe (only from local WebView)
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
            val now = System.currentTimeMillis()
            val transfer = transfers.values.find { it.shortCode.equals(code, ignoreCase = true) && it.expiresAt > now }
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

        // 13. Root or index: / or /index.html
        if (uri == "/" || uri == "/index.html") {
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

    private fun generate4DigitCode(): String {
        var code = (1000..9999).random().toString()
        while (transfers.values.any { it.shortCode == code }) {
            code = (1000..9999).random().toString()
        }
        return code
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

            val transferId = UUID.randomUUID().toString()
            val customCode = json.optString("customCode", "").trim().uppercase().replace(Regex("[^A-Z0-9]"), "")
            val now = System.currentTimeMillis()
            if (customCode.isNotEmpty()) {
                if (customCode.length < 4 || customCode.length > 20) {
                    return newFixedLengthResponse(Response.Status.BAD_REQUEST, "application/json", "{\"error\":\"Custom code must be 4-20 alphanumeric characters.\"}")
                }
                if (transfers.values.any { it.shortCode.equals(customCode, ignoreCase = true) && it.expiresAt > now }) {
                    return newFixedLengthResponse(Response.Status.CONFLICT, "application/json", "{\"error\":\"Transfer code \\\"$customCode\\\" is already in use.\"}")
                }
            }
            val shortCode = if (customCode.isNotEmpty()) customCode else generate4DigitCode()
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
            val customCode = (params["customCode"]?.firstOrNull()?.trim()?.uppercase() ?: "").replace(Regex("[^A-Z0-9]"), "")
            val transferName = params["transferName"]?.firstOrNull()?.ifBlank { null } ?: "Offline Transfer"
            val transferId = UUID.randomUUID().toString()
            val shortCode = if (customCode.isNotEmpty()) customCode else generate4DigitCode()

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

            val transferDir = File(uploadsDir, transferId)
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
        val transfer = transfers[transferId]
            ?: return newFixedLengthResponse(Response.Status.NOT_FOUND, MIME_PLAINTEXT, "Transfer not found")

        if (System.currentTimeMillis() > transfer.expiresAt) {
            return newFixedLengthResponse(Response.Status.GONE, MIME_PLAINTEXT, "This transfer has expired")
        }
        if (!verifyTransferPin(session, transfer)) {
            return newFixedLengthResponse(Response.Status.UNAUTHORIZED, MIME_PLAINTEXT, "Incorrect or missing PIN")
        }

        val fileRecord = transfer.files.find { it.id == fileId || it.storageName == fileId }
            ?: return newFixedLengthResponse(Response.Status.NOT_FOUND, MIME_PLAINTEXT, "File not found")

        val fileOnDisk = File(uploadsDir, "$transferId/${fileRecord.storageName}")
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
        val transfer = transfers[transferId]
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

        val transferDir = File(uploadsDir, transferId)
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
