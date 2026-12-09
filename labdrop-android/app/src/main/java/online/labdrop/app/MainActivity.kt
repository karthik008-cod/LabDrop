package online.labdrop.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.AlertDialog
import android.app.DownloadManager
import android.content.ClipData
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.ImageDecoder
import android.graphics.drawable.Animatable2
import android.graphics.drawable.AnimatedImageDrawable
import android.graphics.drawable.Drawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.provider.Settings
import android.util.Log
import android.view.View
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.MimeTypeMap
import android.webkit.PermissionRequest
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.ImageView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger

class MainActivity : AppCompatActivity() {

    companion object {
        private val activeActivityCount = AtomicInteger(0)
        private const val PREFS_NAME = "labdrop_prefs"
        private const val KEY_AUTH_TOKEN = "auth_token"
        private const val KEY_AUTH_EMAIL = "auth_email"
        private const val KEY_FIRST_LAUNCH_DONE = "first_launch_prompt_done"
        const val EXTRA_OPEN_PATH = "open_path"
    }

    private var server: LabDropServer? = null
    private lateinit var webView: WebView
    private lateinit var swipeRefresh: SwipeRefreshLayout
    private lateinit var splashOverlay: View
    private lateinit var splashAnimView: ImageView
    private lateinit var splashPosterImage: View
    private var splashAnimatedDrawable: Drawable? = null
    private val mainHandler = Handler(Looper.getMainLooper())
    private val backgroundExecutor = Executors.newSingleThreadExecutor()
    @Volatile
    private var splashDismissed = false
    @Volatile
    private var startupReady = false
    @Volatile
    private var webViewInitialized = false
    @Volatile
    private var pendingInitialUrl: String? = null
    @Volatile
    private var uiReadyNotified = false
    @Volatile
    private var pageFinishedForSplash = false
    @Volatile
    private var webUiReady = false
    @Volatile
    private var launchAnimDone = false
    @Volatile
    private var localRecoveryAttempted = false

    @Volatile
    private var currentWebOrigin: String = "http://127.0.0.1:8080"

    @Volatile
    private var pendingShareSessionId: String? = null

    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var pendingCameraCaptureUri: Uri? = null

    private data class PendingSaveRequest(
        val url: String,
        val filename: String,
        val mimetype: String,
        val callbackId: String
    )

    @Volatile
    private var pendingSaveRequest: PendingSaveRequest? = null

    @Volatile
    private var pendingUpdateApkPath: String? = null

    @Volatile
    private var appUpdateDownloadInFlight = false

    private val unknownSourcesLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) {
        val cachedPath = pendingUpdateApkPath
        if (cachedPath.isNullOrBlank()) return@registerForActivityResult
        val apkFile = File(cachedPath)
        if (!apkFile.exists()) {
            pendingUpdateApkPath = null
            notifyWebAppUpdateState("error", 0, "Update package expired; tap Update Now to retry.")
            return@registerForActivityResult
        }
        val canInstall = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            packageManager.canRequestPackageInstalls()
        } else {
            true
        }
        if (canInstall) {
            pendingUpdateApkPath = null
            launchApkInstallerIntent(apkFile)
        } else {
            notifyWebAppUpdateState(
                "permission_denied",
                100,
                "Allow 'Install unknown apps' for LabDrop to apply the update."
            )
        }
    }

    private val saveLocationLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val req = pendingSaveRequest
        pendingSaveRequest = null
        val destUri = result.data?.data
        if (req == null) return@registerForActivityResult
        if (result.resultCode == RESULT_OK && destUri != null) {
            downloadUrlToDocumentUri(req.url, req.filename, req.mimetype, destUri, req.callbackId)
        } else {
            notifyWebDownloadState(req.callbackId, "cancelled", req.filename, "Cancelled")
        }
    }

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (filePathCallback == null) {
            pendingCameraCaptureUri = null
            return@registerForActivityResult
        }

        val uris = mutableListOf<Uri>()
        val data = result.data

        if (result.resultCode == RESULT_OK) {
            val clipData = data?.clipData
            if (clipData != null) {
                for (i in 0 until clipData.itemCount) {
                    uris.add(clipData.getItemAt(i).uri)
                }
            } else if (data?.data != null) {
                uris.add(data.data!!)
            } else if (pendingCameraCaptureUri != null) {
                uris.add(pendingCameraCaptureUri!!)
            }
        }

        pendingCameraCaptureUri = null
        filePathCallback?.onReceiveValue(if (uris.isNotEmpty()) uris.toTypedArray() else null)
        filePathCallback = null
    }

    private var pendingPermissionRequest: PermissionRequest? = null

    private val cameraPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { isGranted ->
        val req = pendingPermissionRequest
        pendingPermissionRequest = null
        if (isGranted) {
            try {
                req?.grant(req.resources)
            } catch (_: Exception) {}
        } else {
            try {
                req?.deny()
            } catch (_: Exception) {}
            if (!shouldShowRequestPermissionRationale(Manifest.permission.CAMERA)) {
                AlertDialog.Builder(this)
                    .setTitle("Camera Permission Needed")
                    .setMessage("Camera access was denied. Enable Camera in LabDrop App Settings to scan QR codes, or use the QR photo option.")
                    .setPositiveButton("Open Settings") { _, _ ->
                        try {
                            val settingsIntent = Intent(
                                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                                Uri.fromParts("package", packageName, null)
                            )
                            startActivity(settingsIntent)
                        } catch (_: Exception) {}
                    }
                    .setNegativeButton("Cancel", null)
                    .show()
            } else {
                Toast.makeText(this, "Camera permission is required to scan QR codes", Toast.LENGTH_LONG).show()
            }
        }
    }

    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { isGranted ->
        if (isGranted) {
            HubNotificationHelper.ensureNotificationChannel(this)
            HubNotificationHelper.refreshAndRegisterFcmToken(applicationContext, forceRegister = true)
            val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val hasWatches = prefs.getBoolean(HubNotificationHelper.KEY_HUB_HAS_WATCHES, false)
            val hasAuth = !prefs.getString(KEY_AUTH_TOKEN, "").isNullOrBlank()
            HubNotificationHelper.scheduleSyncJob(applicationContext, hasWatches || hasAuth)
            backgroundExecutor.execute {
                HubNotificationHelper.pollAndDispatch(applicationContext)
            }
            if (webViewInitialized && !isFinishing && !isDestroyed) {
                webView.evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('labdrop:android-notification-permission',{detail:{granted:true}}));",
                    null
                )
            }
            Toast.makeText(this, "Notifications enabled! You'll be notified when requested labs are uploaded.", Toast.LENGTH_SHORT).show()
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            !shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS)
        ) {
            AlertDialog.Builder(this)
                .setTitle("Enable Notifications")
                .setMessage("Notification permission is off. Allow notifications in LabDrop App Settings so you get alerted as soon as requested labs are uploaded.")
                .setPositiveButton("Open Settings") { _, _ ->
                    try {
                        val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                            putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
                        }
                        startActivity(intent)
                    } catch (_: Exception) {
                        try {
                            startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", packageName, null)))
                        } catch (_: Exception) {}
                    }
                }
                .setNegativeButton("Not Now", null)
                .show()
        } else {
            Toast.makeText(this, "Allow notifications so LabDrop can alert you when files are uploaded.", Toast.LENGTH_LONG).show()
        }
    }

    private val localNetworkPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { results ->
        val allGranted = results.values.all { it }
        if (webViewInitialized && !isFinishing && !isDestroyed) {
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('labdrop:android-local-network-permission',{detail:{granted:$allGranted}}));",
                null
            )
        }
        if (!allGranted) {
            val anyPermanentDeny = results.entries.any { (perm, ok) ->
                !ok && !shouldShowRequestPermissionRationale(perm)
            }
            if (anyPermanentDeny) {
                AlertDialog.Builder(this)
                    .setTitle("Allow Local Network Access")
                    .setMessage("Android requires 'Nearby devices' / 'Local network' permission for offline LAN transfers. Allow it in App Settings -> Permissions.")
                    .setPositiveButton("Open App Settings") { _, _ -> openAppPermissionSettingsScreen() }
                    .setNegativeButton("Not Now", null)
                    .show()
            } else {
                Toast.makeText(this, "Allow Nearby Devices / Local Network access for offline transfers.", Toast.LENGTH_LONG).show()
            }
        }
    }

    private fun openAppPermissionSettingsScreen() {
        try {
            startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", packageName, null)))
        } catch (_: Exception) {}
    }

    private fun getMissingLocalNetworkPermissions(): List<String> {
        val missing = mutableListOf<String>()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.NEARBY_WIFI_DEVICES) != PackageManager.PERMISSION_GRANTED) {
                missing.add(Manifest.permission.NEARBY_WIFI_DEVICES)
            }
        }
        val localNetPerm = "android.permission.ACCESS_LOCAL_NETWORK"
        val supportsLocalNetPerm = try {
            packageManager.getPermissionInfo(localNetPerm, 0)
            true
        } catch (_: Exception) {
            false
        }
        if (supportsLocalNetPerm &&
            ContextCompat.checkSelfPermission(this, localNetPerm) != PackageManager.PERMISSION_GRANTED
        ) {
            missing.add(localNetPerm)
        }
        return missing
    }

    private fun ensureLocalNetworkPermissions(): Boolean {
        val missing = getMissingLocalNetworkPermissions()
        if (missing.isEmpty()) return true
        mainHandler.post {
            try {
                localNetworkPermissionLauncher.launch(missing.toTypedArray())
            } catch (_: Exception) {}
        }
        return false
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        HubNotificationHelper.ensureNotificationChannel(this)
        HubNotificationHelper.refreshAndRegisterFcmToken(applicationContext)
        activeActivityCount.incrementAndGet()
        window.statusBarColor = Color.WHITE
        window.navigationBarColor = Color.WHITE
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = true
            isAppearanceLightNavigationBars = true
        }
        setContentView(R.layout.activity_main)

        initViews()
        // Launch server, asset preloading, share-intent handling, and WebP splash decode in parallel
        startBackgroundInitialization(intent)
        setupSplashAnimation()

        // Cap launch animation gate so splash never holds past ~2.4s
        mainHandler.postDelayed({
            launchAnimDone = true
            ensureWebViewInitialized()
            tryDismissSplashOverlay()
        }, 2400L)

        // Fail-safe splash dismissal so slow WebView initializations never stall splash indefinitely
        mainHandler.postDelayed({
            webUiReady = true
            launchAnimDone = true
            ensureWebViewInitialized()
            tryDismissSplashOverlay(force = true)
        }, 4800L)
    }

    override fun onResume() {
        super.onResume()
        backgroundExecutor.execute {
            if (!LabDropServer.isServerAlive()) {
                startOfflineServer()
            }
            HubNotificationHelper.registerStoredFcmTokenWithServer(applicationContext)
            HubNotificationHelper.pollAndDispatch(applicationContext)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val openPath = intent.getStringExtra(EXTRA_OPEN_PATH)?.trim()?.takeIf { it.startsWith("/") }
        backgroundExecutor.execute {
            if (!LabDropServer.isServerAlive()) {
                startOfflineServer()
            }
            val shareSessionId = extractShareSessionFromIntent(intent)
            if (shareSessionId != null) {
                pendingShareSessionId = shareSessionId
                val shareUrl = "http://127.0.0.1:8080/?shared_session=$shareSessionId"
                pendingInitialUrl = shareUrl
                mainHandler.post {
                    if (webViewInitialized && !isFinishing && !isDestroyed) {
                        webView.loadUrl(shareUrl)
                    }
                }
            } else if (openPath != null) {
                val targetUrl = "http://127.0.0.1:8080$openPath"
                pendingInitialUrl = targetUrl
                mainHandler.post {
                    if (webViewInitialized && !isFinishing && !isDestroyed) {
                        webView.loadUrl(targetUrl)
                    }
                }
            }
        }
    }

    private fun startBackgroundInitialization(initialIntent: Intent?) {
        val openPath = initialIntent?.getStringExtra(EXTRA_OPEN_PATH)?.trim()?.takeIf { it.startsWith("/") }
        backgroundExecutor.execute {
            startOfflineServer()
            val shareSessionId = extractShareSessionFromIntent(initialIntent)
            if (shareSessionId != null) {
                pendingShareSessionId = shareSessionId
            }
            startupReady = true
            val targetUrl = when {
                shareSessionId != null -> "http://127.0.0.1:8080/?shared_session=$shareSessionId"
                openPath != null -> "http://127.0.0.1:8080$openPath"
                else -> "http://127.0.0.1:8080"
            }
            pendingInitialUrl = targetUrl
            mainHandler.post {
                if (webViewInitialized && !isFinishing && !isDestroyed) {
                    localRecoveryAttempted = false
                    webView.loadUrl(targetUrl)
                }
            }
        }
    }

    private fun ensureWebViewInitialized() {
        if (webViewInitialized || isFinishing || isDestroyed) return
        webViewInitialized = true
        setupWebView()
        localRecoveryAttempted = false
        val targetUrl = pendingInitialUrl ?: "http://127.0.0.1:8080"
        webView.loadUrl(targetUrl)
    }

    private fun tryDismissSplashOverlay(force: Boolean = false) {
        if (splashDismissed) return
        if (!force && (!webUiReady || !launchAnimDone)) return
        dismissSplashOverlay()
    }

    private fun dismissSplashOverlay() {
        if (splashDismissed || !::splashOverlay.isInitialized) return
        splashDismissed = true
        mainHandler.post {
            window.statusBarColor = Color.parseColor("#FAF5E8")
            window.navigationBarColor = Color.parseColor("#FAF5E8")
            if (splashOverlay.visibility == View.VISIBLE) {
                splashOverlay.animate()
                    .alpha(0f)
                    .setDuration(240L)
                    .withEndAction {
                        splashOverlay.visibility = View.GONE
                        releaseSplashAnimation()
                    }
                    .start()
            } else {
                releaseSplashAnimation()
            }
        }
    }

    private fun releaseSplashAnimation() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            try {
                (splashAnimatedDrawable as? AnimatedImageDrawable)?.stop()
            } catch (_: Throwable) {}
        }
        splashAnimatedDrawable = null
        if (::splashAnimView.isInitialized) {
            splashAnimView.setImageDrawable(null)
        }
    }

    private fun setupSplashAnimation() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P || !::splashAnimView.isInitialized) {
            launchAnimDone = true
            mainHandler.post { ensureWebViewInitialized() }
            return
        }

        // Let the 60 FPS flight play uninterrupted (~0-1.62s) before Chromium initializes WebView
        mainHandler.postDelayed({ ensureWebViewInitialized() }, 1620L)

        // Decode off the IO/server thread so large share intents cannot delay frame 1 of the splash
        Thread({
            try {
                val source = ImageDecoder.createSource(resources, R.raw.labdrop_launch_hd)
                val decoded = ImageDecoder.decodeDrawable(source) { decoder, info, _ ->
                    val targetW = info.size.width.coerceAtMost(1920)
                    val targetH = info.size.height.coerceAtMost(768)
                    decoder.setTargetSize(targetW, targetH)
                }
                mainHandler.post {
                    if (splashDismissed || isFinishing || isDestroyed) return@post
                    splashAnimatedDrawable = decoded
                    if (decoded is AnimatedImageDrawable) {
                        decoded.repeatCount = 0
                        decoded.registerAnimationCallback(object : Animatable2.AnimationCallback() {
                            override fun onAnimationEnd(drawable: Drawable?) {
                                launchAnimDone = true
                                ensureWebViewInitialized()
                                tryDismissSplashOverlay()
                            }
                        })
                        splashAnimView.setImageDrawable(decoded)
                        splashAnimView.alpha = 1f
                        splashPosterImage.animate().alpha(0f).setDuration(60L).start()
                        decoded.start()
                    } else {
                        splashAnimView.setImageDrawable(decoded)
                        splashAnimView.alpha = 1f
                        launchAnimDone = true
                        ensureWebViewInitialized()
                        tryDismissSplashOverlay()
                    }
                }
            } catch (e: Throwable) {
                Log.w("LabDropSplash", "Animated WebP fallback to poster", e)
                launchAnimDone = true
                mainHandler.post {
                    ensureWebViewInitialized()
                    tryDismissSplashOverlay()
                }
            }
        }, "LabDropSplashDecode").start()
    }

    private fun extractShareSessionFromIntent(incomingIntent: Intent?): String? {
        if (incomingIntent == null) return null
        val action = incomingIntent.action ?: return null
        if (action != Intent.ACTION_SEND && action != Intent.ACTION_SEND_MULTIPLE) return null

        val activeServer = server ?: try {
            LabDropServer.getOrStart(applicationContext, 8080).also { server = it }
        } catch (e: Exception) {
            Log.e("LabDropShare", "Failed to start server for share intent", e)
            null
        } ?: return null

        val uris = LinkedHashSet<Uri>()
        if (action == Intent.ACTION_SEND) {
            val singleUri: Uri? = if (Build.VERSION.SDK_INT >= 33) {
                incomingIntent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
            } else {
                @Suppress("DEPRECATION")
                incomingIntent.getParcelableExtra(Intent.EXTRA_STREAM)
            }
            if (singleUri != null) uris.add(singleUri)
        } else {
            val multiUris: ArrayList<Uri>? = if (Build.VERSION.SDK_INT >= 33) {
                incomingIntent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java)
            } else {
                @Suppress("DEPRECATION")
                incomingIntent.getParcelableArrayListExtra(Intent.EXTRA_STREAM)
            }
            if (multiUris != null) uris.addAll(multiUris)
        }

        val clipData = incomingIntent.clipData
        if (clipData != null) {
            for (i in 0 until clipData.itemCount) {
                clipData.getItemAt(i)?.uri?.let { uris.add(it) }
            }
        }
        incomingIntent.data?.let { uris.add(it) }

        var sharedText = incomingIntent.getStringExtra(Intent.EXTRA_TEXT) ?: ""
        if (sharedText.isBlank() && uris.isEmpty() && clipData != null) {
            for (i in 0 until clipData.itemCount) {
                val clipText = clipData.getItemAt(i)?.text?.toString()
                if (!clipText.isNullOrBlank()) {
                    sharedText = clipText
                    break
                }
            }
        }
        val sharedTitle = incomingIntent.getStringExtra(Intent.EXTRA_SUBJECT)
            ?: incomingIntent.getStringExtra(Intent.EXTRA_TITLE)
            ?: ""

        val sessionFolder = File(File(cacheDir, "share_sessions"), System.currentTimeMillis().toString()).apply { mkdirs() }
        val copiedFiles = mutableListOf<ShareSessionFile>()
        val errors = mutableListOf<String>()

        uris.forEachIndexed { idx, uri ->
            var displayName: String? = null
            try {
                val mime = contentResolver.getType(uri) ?: "application/octet-stream"
                displayName = resolveDisplayName(uri)
                if (displayName.isNullOrBlank()) {
                    val ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(mime)
                    displayName = if (!ext.isNullOrBlank()) "shared_file_${idx + 1}.$ext" else "shared_file_${idx + 1}"
                }
                val safeName = displayName.replace(Regex("[/\\\\]"), "_")
                val destFile = File(sessionFolder, "${idx}__$safeName")

                val inputStream = contentResolver.openInputStream(uri)
                    ?: if (uri.scheme == "file" && !uri.path.isNullOrBlank()) FileInputStream(File(uri.path!!)) else null

                if (inputStream == null) {
                    errors.add("Android did not provide read access to \"$safeName\".")
                } else {
                    inputStream.use { input ->
                        FileOutputStream(destFile).use { output ->
                            input.copyTo(output)
                        }
                    }
                    if (destFile.exists()) {
                        copiedFiles.add(ShareSessionFile(name = safeName, mimetype = mime, file = destFile))
                    }
                }
            } catch (e: Exception) {
                Log.w("LabDropShare", "Could not read shared URI: $uri", e)
                errors.add("Could not read \"${displayName ?: "shared file"}\": ${e.message ?: "permission denied"}")
            }
        }

        // Prevent re-importing the same share intent on configuration changes
        incomingIntent.action = null

        if (copiedFiles.isEmpty() && sharedText.isBlank() && errors.isEmpty()) {
            return null
        }

        return activeServer.createShareSession(copiedFiles, sharedText, sharedTitle, errors)
    }

    private fun resolveDisplayName(uri: Uri): String? {
        try {
            contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (idx >= 0) return cursor.getString(idx)
                }
            }
        } catch (_: Exception) {}
        return uri.lastPathSegment?.substringAfterLast('/')
    }

    private fun initViews() {
        webView = findViewById(R.id.webView)
        swipeRefresh = findViewById(R.id.swipeRefresh)
        splashOverlay = findViewById(R.id.splashOverlay)
        splashAnimView = findViewById(R.id.splashAnimView)
        splashPosterImage = findViewById(R.id.splashPosterImage)

        // Ensure Android 15 (targetSdk 35) status bar / camera cutout / nav bar never overlap WebView content
        ViewCompat.setOnApplyWindowInsetsListener(swipeRefresh) { v, windowInsets ->
            val bars = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() or
                    WindowInsetsCompat.Type.displayCutout() or
                    WindowInsetsCompat.Type.ime()
            )
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            windowInsets
        }
        ViewCompat.requestApplyInsets(swipeRefresh)

        swipeRefresh.setOnRefreshListener {
            backgroundExecutor.execute {
                if (!LabDropServer.isServerAlive()) {
                    startOfflineServer()
                }
                mainHandler.post {
                    if (webViewInitialized) webView.reload()
                    else swipeRefresh.isRefreshing = false
                }
            }
        }
    }

    private fun startOfflineServer() {
        try {
            val mainHandler = Handler(Looper.getMainLooper())
            val appCtx = applicationContext
            server = LabDropServer.getOrStart(appCtx, 8080) { fileName ->
                mainHandler.post {
                    Toast.makeText(appCtx, "Friend downloading: $fileName", Toast.LENGTH_SHORT).show()
                }
            }
        } catch (e: Exception) {
            Log.e("LabDropServer", "Failed to start local server", e)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setupWebView() {
        val settings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.allowFileAccess = true
        settings.allowContentAccess = true
        settings.mediaPlaybackRequiresUserGesture = false
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = true
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        settings.textZoom = 100
        settings.displayZoomControls = false
        settings.builtInZoomControls = false

        // Disable horizontal scrollbar and overscroll to ensure an exact, clean 100% wide fit
        webView.isHorizontalScrollBarEnabled = false
        webView.isVerticalScrollBarEnabled = true
        webView.overScrollMode = View.OVER_SCROLL_NEVER
        webView.setBackgroundColor(Color.parseColor("#FAF5E8"))

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                val host = request?.url?.host?.lowercase() ?: ""
                if (host == "pagead2.googlesyndication.com" ||
                    host == "googleads.g.doubleclick.net" ||
                    host == "adservice.google.com" ||
                    host == "fundingchoicesmessages.google.com"
                ) {
                    return WebResourceResponse(
                        "application/javascript",
                        "UTF-8",
                        ByteArrayInputStream(ByteArray(0))
                    )
                }
                return super.shouldInterceptRequest(view, request)
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                super.onPageStarted(view, url, favicon)
                updateCurrentWebOrigin(url)
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                updateCurrentWebOrigin(url)
                swipeRefresh.isRefreshing = false
                if (startupReady && !splashDismissed) {
                    pageFinishedForSplash = true
                    val finishSplash = {
                        if (uiReadyNotified) {
                            webUiReady = true
                            tryDismissSplashOverlay()
                        } else {
                            mainHandler.postDelayed({
                                webUiReady = true
                                tryDismissSplashOverlay()
                            }, 220L)
                        }
                    }
                    try {
                        view?.postVisualStateCallback(0L, object : WebView.VisualStateCallback() {
                            override fun onComplete(requestId: Long) {
                                finishSplash()
                            }
                        }) ?: finishSplash()
                    } catch (_: Throwable) {
                        mainHandler.postDelayed({
                            webUiReady = true
                            tryDismissSplashOverlay()
                        }, 180L)
                    }
                }
            }

            override fun shouldOverrideUrlLoading(view: WebView?, url: String?): Boolean {
                if (url == null) return false
                if (url.startsWith("whatsapp://") || url.startsWith("https://wa.me/") || url.startsWith("https://api.whatsapp.com/")) {
                    try {
                        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
                        this@MainActivity.startActivity(intent)
                        return true
                    } catch (e: Exception) {
                        Toast.makeText(this@MainActivity, "WhatsApp not installed", Toast.LENGTH_SHORT).show()
                        return true
                    }
                }
                if (url.startsWith("intent://")) {
                    try {
                        val intent = Intent.parseUri(url, Intent.URI_INTENT_SCHEME)
                        this@MainActivity.startActivity(intent)
                        return true
                    } catch (e: Exception) {
                        return true
                    }
                }
                if (url.startsWith("mailto:") || url.startsWith("tel:")) {
                    try {
                        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
                        this@MainActivity.startActivity(intent)
                        return true
                    } catch (e: Exception) {
                        val fallbackMsg = if (url.startsWith("mailto:")) {
                            "No email app found — email yuvaan.creates@gmail.com or use the Contact form"
                        } else {
                            "No phone app available for this link"
                        }
                        Toast.makeText(this@MainActivity, fallbackMsg, Toast.LENGTH_LONG).show()
                        return true
                    }
                }
                if (url == "labdrop://open-app-settings") {
                    openAppPermissionSettingsScreen()
                    return true
                }
                if (url.contains("/download/") && !url.contains("inline=1") && !url.startsWith("blob:")) {
                    startFileDownload(url)
                    return true
                }
                try {
                    val parsed = Uri.parse(url)
                    val host = parsed.host?.lowercase() ?: ""
                    val path = parsed.path ?: ""
                    val isLabDropHost = (host == "labdrop.online" || host == "www.labdrop.online")
                    val isInternalAppRoute = (
                        path.isEmpty() ||
                        path == "/" ||
                        path.startsWith("/t/") ||
                        path.startsWith("/T/") ||
                        path == "/transfer.html" ||
                        path == "/my-files.html" ||
                        path == "/my-classes.html" ||
                        path == "/my-classes" ||
                        path == "/community.html" ||
                        path.startsWith("/space/") ||
                        path == "/features.html" ||
                        path == "/how-to-use.html" ||
                        path == "/app.html" ||
                        path == "/whats-new.html" ||
                        path == "/about.html" ||
                        path == "/security.html" ||
                        path == "/privacy.html" ||
                        path == "/terms.html" ||
                        path == "/contact.html" ||
                        path == "/feedback.html"
                    )
                    if (isLabDropHost && isInternalAppRoute) {
                        val normalizedPath = if (path.isEmpty()) "/" else path
                        val query = parsed.encodedQuery?.takeIf { it.isNotBlank() }?.let { "?$it" } ?: ""
                        view?.loadUrl("http://127.0.0.1:8080$normalizedPath$query")
                        return true
                    }
                } catch (_: Exception) {}
                return false
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame != true || view == null) return
                val failedUrl = request.url?.toString() ?: ""
                if (failedUrl.startsWith("http://127.0.0.1:8080") && !localRecoveryAttempted) {
                    localRecoveryAttempted = true
                    backgroundExecutor.execute {
                        startOfflineServer()
                        mainHandler.postDelayed({
                            if (!isFinishing && !isDestroyed) {
                                view.loadUrl(failedUrl)
                            }
                        }, 250L)
                    }
                    return
                }
                val errDesc = error?.description?.toString()?.takeIf { it.isNotBlank() } ?: "Connection failed or timed out"
                val isLocalNetErr = errDesc.contains("LOCAL_NETWORK", ignoreCase = true)
                if (isLocalNetErr) {
                    ensureLocalNetworkPermissions()
                }
                val safeUrl = failedUrl
                    .replace("&", "&amp;")
                    .replace("<", "&lt;")
                    .replace(">", "&gt;")
                    .replace("\"", "&quot;")
                val safeDesc = errDesc
                    .replace("&", "&amp;")
                    .replace("<", "&lt;")
                    .replace(">", "&gt;")
                val bodyHelpText = if (isLocalNetErr) {
                    "Android blocked local network access ($safeDesc). Tap 'Grant Local Network Permission' -> Permissions -> Nearby devices / Local network -> Allow, then Retry."
                } else {
                    "$safeDesc. Make sure you are on the same Wi-Fi/hotspot as the sender (or check internet access)."
                }
                val extraPermBtn = if (isLocalNetErr) {
                    "<a class=\"btn btn-primary\" href=\"labdrop://open-app-settings\">Open App Permissions</a>"
                } else {
                    ""
                }
                val html = """
                    <!DOCTYPE html>
                    <html>
                    <head>
                      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
                      <style>
                        body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #FAF5E8; color: #1F2937; display: flex; align-items: center; justify-content: center; min-height: 100vh; padding: 20px; box-sizing: border-box; }
                        .card { background: #FFFDF8; border: 1.5px solid #E5DEC9; border-top: 4px solid #F59E0B; border-radius: 16px; padding: 24px 20px; max-width: 380px; width: 100%; text-align: center; box-shadow: 0 8px 24px rgba(0,0,0,0.06); }
                        h2 { margin: 0 0 8px 0; font-size: 1.2rem; color: #111827; }
                        p { margin: 0 0 12px 0; font-size: 0.9rem; line-height: 1.5; color: #4B5563; }
                        .url { background: #F3EFE4; border-radius: 8px; padding: 8px 10px; font-family: monospace; font-size: 0.78rem; color: #374151; word-break: break-all; margin-bottom: 14px; }
                        .btn { display: block; width: 100%; padding: 12px 16px; border-radius: 10px; font-weight: 700; font-size: 0.95rem; text-decoration: none; border: none; cursor: pointer; box-sizing: border-box; margin-top: 8px; }
                        .btn-primary { background: #FFD166; color: #111827; }
                        .btn-outline { background: #fff; color: #374151; border: 1.5px solid #D1D5DB; }
                      </style>
                    </head>
                    <body>
                      <div class="card">
                        <h2>Could Not Reach Page</h2>
                        <p>$bodyHelpText</p>
                        <div class="url">$safeUrl</div>
                        $extraPermBtn
                        <a class="btn ${if (isLocalNetErr) "btn-outline" else "btn-primary"}" href="$safeUrl">Retry</a>
                        <a class="btn btn-outline" href="http://127.0.0.1:8080/">Back to LabDrop Home</a>
                      </div>
                    </body>
                    </html>
                """.trimIndent()
                view.loadDataWithBaseURL("http://127.0.0.1:8080/", html, "text/html", "UTF-8", null)
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun getDefaultVideoPoster(): Bitmap {
                return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888)
            }

            override fun onPermissionRequest(request: PermissionRequest?) {
                if (request == null) return
                runOnUiThread {
                    val requestedResources = request.resources ?: arrayOf()
                    val needsCamera = requestedResources.any { it == PermissionRequest.RESOURCE_VIDEO_CAPTURE }

                    if (needsCamera) {
                        if (ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                            try {
                                request.grant(requestedResources)
                            } catch (_: Exception) {}
                        } else {
                            try {
                                pendingPermissionRequest?.deny()
                            } catch (_: Exception) {}
                            pendingPermissionRequest = request
                            cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
                        }
                    } else {
                        try {
                            request.grant(requestedResources)
                        } catch (_: Exception) {}
                    }
                }
            }

            override fun onPermissionRequestCanceled(request: PermissionRequest?) {
                runOnUiThread {
                    if (pendingPermissionRequest == request) {
                        pendingPermissionRequest = null
                    }
                }
            }

            override fun onShowFileChooser(
                mWebView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                this@MainActivity.filePathCallback?.onReceiveValue(null)
                this@MainActivity.filePathCallback = filePathCallback
                pendingCameraCaptureUri = null

                val acceptTypes = fileChooserParams?.acceptTypes?.joinToString(",") ?: ""
                val isImageOnly = acceptTypes.contains("image") && !acceptTypes.contains("*/*")
                val wantsCapture = fileChooserParams?.isCaptureEnabled == true
                val allowMultiple = fileChooserParams?.mode == FileChooserParams.MODE_OPEN_MULTIPLE

                val contentIntent = Intent(Intent.ACTION_GET_CONTENT).apply {
                    type = if (isImageOnly) "image/*" else "*/*"
                    if (allowMultiple) putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                    addCategory(Intent.CATEGORY_OPENABLE)
                }

                val extraIntents = mutableListOf<Intent>()
                if ((wantsCapture || isImageOnly) && ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                    try {
                        val captureDir = File(cacheDir, "camera_capture").apply { mkdirs() }
                        val photoFile = File(captureDir, "qr_capture_${System.currentTimeMillis()}.jpg")
                        val photoUri = FileProvider.getUriForFile(
                            this@MainActivity,
                            "${packageName}.fileprovider",
                            photoFile
                        )
                        pendingCameraCaptureUri = photoUri
                        val captureIntent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                            putExtra(MediaStore.EXTRA_OUTPUT, photoUri)
                            addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        }
                        extraIntents.add(captureIntent)
                    } catch (_: Exception) {
                        pendingCameraCaptureUri = null
                    }
                }

                val chooserTitle = if (wantsCapture || isImageOnly) "Select or Capture QR Image" else "Select Files to Transfer"
                val chooser = Intent.createChooser(contentIntent, chooserTitle).apply {
                    if (extraIntents.isNotEmpty()) {
                        putExtra(Intent.EXTRA_INITIAL_INTENTS, extraIntents.toTypedArray())
                    }
                }

                try {
                    fileChooserLauncher.launch(chooser)
                } catch (e: Exception) {
                    pendingCameraCaptureUri = null
                    this@MainActivity.filePathCallback = null
                    return false
                }
                return true
            }
        }

        webView.setDownloadListener { url, userAgent, contentDisposition, mimetype, contentLength ->
            startFileDownload(url, contentDisposition, mimetype)
        }

        webView.addJavascriptInterface(WebAppInterface(this), "AndroidBridge")
    }

    class WebAppInterface(private val activity: MainActivity) {
        @JavascriptInterface
        fun notifyUiReady() {
            activity.uiReadyNotified = true
            if (activity.pageFinishedForSplash && !activity.splashDismissed) {
                activity.webUiReady = true
                activity.mainHandler.post { activity.tryDismissSplashOverlay() }
            }
        }

        @JavascriptInterface
        fun showOfflineTransferCreated(code: String, url: String) {
            // Floating banner removed per user requirement
        }

        @JavascriptInterface
        fun hideOfflineBanner() {
            // Floating banner removed per user requirement
        }

        @JavascriptInterface
        fun getAuthToken(): String {
            return activity.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .getString(KEY_AUTH_TOKEN, "") ?: ""
        }

        @JavascriptInterface
        fun getAuthEmail(): String {
            return activity.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .getString(KEY_AUTH_EMAIL, "") ?: ""
        }

        @JavascriptInterface
        fun saveAuthSession(token: String?, email: String?) {
            val prefs = activity.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            prefs.edit()
                .putString(KEY_AUTH_TOKEN, token ?: "")
                .putString(KEY_AUTH_EMAIL, email ?: "")
                .putBoolean(KEY_FIRST_LAUNCH_DONE, true)
                .apply()
            if (!token.isNullOrBlank()) {
                HubNotificationHelper.scheduleSyncJob(activity.applicationContext, true)
            }
            activity.backgroundExecutor.execute {
                HubNotificationHelper.registerStoredFcmTokenWithServer(activity.applicationContext, force = true)
            }
        }

        @JavascriptInterface
        fun clearAuthSession() {
            val prefs = activity.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            prefs.edit()
                .remove(KEY_AUTH_TOKEN)
                .remove(KEY_AUTH_EMAIL)
                .apply()
            val hasWatches = prefs.getBoolean(HubNotificationHelper.KEY_HUB_HAS_WATCHES, false)
            HubNotificationHelper.scheduleSyncJob(activity.applicationContext, hasWatches)
            activity.backgroundExecutor.execute {
                HubNotificationHelper.registerStoredFcmTokenWithServer(activity.applicationContext, force = true)
            }
        }

        @JavascriptInterface
        fun isFirstLaunchPromptDone(): Boolean {
            return activity.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .getBoolean(KEY_FIRST_LAUNCH_DONE, false)
        }

        @JavascriptInterface
        fun markFirstLaunchPromptDone() {
            activity.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putBoolean(KEY_FIRST_LAUNCH_DONE, true)
                .apply()
        }

        @JavascriptInterface
        fun peekPendingShareSession(): String {
            return activity.pendingShareSessionId ?: ""
        }

        @JavascriptInterface
        fun clearPendingShareSession(sessionId: String?) {
            if (sessionId.isNullOrBlank() || activity.pendingShareSessionId == sessionId) {
                activity.pendingShareSessionId = null
            }
        }

        @JavascriptInterface
        fun hasNotificationPermission(): Boolean {
            return HubNotificationHelper.hasNotificationPermission(activity.applicationContext)
        }

        @JavascriptInterface
        fun requestNotificationPermission(): Boolean {
            if (HubNotificationHelper.hasNotificationPermission(activity.applicationContext)) {
                return true
            }
            activity.mainHandler.post {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    activity.notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                } else {
                    AlertDialog.Builder(activity)
                        .setTitle("Enable Notifications")
                        .setMessage("Notifications are disabled for LabDrop. Enable notifications in App Settings to be alerted when requested files arrive.")
                        .setPositiveButton("Open Settings") { _, _ ->
                            try {
                                val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                                    putExtra(Settings.EXTRA_APP_PACKAGE, activity.packageName)
                                }
                                activity.startActivity(intent)
                            } catch (_: Exception) {}
                        }
                        .setNegativeButton("Later", null)
                        .show()
                }
            }
            return false
        }

        @JavascriptInterface
        fun showHubNotification(title: String?, message: String?, targetPath: String?) {
            HubNotificationHelper.showHubNotification(
                activity.applicationContext,
                title ?: "LabDrop Hub: Resource Uploaded",
                message ?: "Someone uploaded a requested lab resource!",
                targetPath ?: "/community.html"
            )
        }

        @JavascriptInterface
        fun scheduleTestNotification(delayMs: Long): Boolean {
            return HubNotificationHelper.scheduleTestNotification(activity.applicationContext, delayMs)
        }

        @JavascriptInterface
        fun hasFcmToken(): Boolean {
            return HubNotificationHelper.getStoredFcmToken(activity.applicationContext).isNotEmpty()
        }

        @JavascriptInterface
        fun syncHubWatchConfig(deviceKey: String?, hasWatches: Boolean) {
            val prefs = activity.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val cleanDev = deviceKey?.trim().orEmpty()
            prefs.edit()
                .apply {
                    if (cleanDev.isNotEmpty()) putString(HubNotificationHelper.KEY_HUB_DEVICE_KEY, cleanDev)
                    putBoolean(HubNotificationHelper.KEY_HUB_HAS_WATCHES, hasWatches)
                    if (hasWatches) putLong(HubNotificationHelper.KEY_LAST_WATCH_AT, System.currentTimeMillis())
                }
                .apply()
            val hasAuth = !prefs.getString(KEY_AUTH_TOKEN, "").isNullOrBlank()
            HubNotificationHelper.scheduleSyncJob(activity.applicationContext, hasWatches || hasAuth)
            activity.backgroundExecutor.execute {
                HubNotificationHelper.registerStoredFcmTokenWithServer(activity.applicationContext)
            }
        }

        @JavascriptInterface
        fun shareText(title: String, text: String, url: String) {
            val combined = listOf(text.trim(), url.trim()).filter { it.isNotEmpty() }.joinToString("\n")
            if (combined.isEmpty()) return
            activity.runOnUiThread {
                try {
                    val intent = Intent(Intent.ACTION_SEND).apply {
                        type = "text/plain"
                        if (title.isNotBlank()) putExtra(Intent.EXTRA_SUBJECT, title)
                        putExtra(Intent.EXTRA_TEXT, combined)
                    }
                    activity.startActivity(Intent.createChooser(intent, title.ifBlank { "Share via LabDrop" }))
                } catch (e: Exception) {
                    Toast.makeText(activity, "Could not open share sheet: ${e.message}", Toast.LENGTH_SHORT).show()
                }
            }
        }

        @JavascriptInterface
        fun shareFilesFromJson(filesJson: String, fallbackUrl: String) {
            Thread {
                try {
                    val arr = JSONArray(filesJson)
                    val outboundRoot = File(activity.cacheDir, "outbound_share").apply { mkdirs() }
                    val now = System.currentTimeMillis()
                    outboundRoot.listFiles()?.forEach { oldDir ->
                        if (now - oldDir.lastModified() > 30 * 60 * 1000L) {
                            try { oldDir.deleteRecursively() } catch (_: Exception) {}
                        }
                    }
                    val shareDir = File(outboundRoot, now.toString()).apply { mkdirs() }

                    if (arr.length() > 0) {
                        activity.runOnUiThread {
                            Toast.makeText(activity, "Preparing files to share...", Toast.LENGTH_SHORT).show()
                        }
                    }

                    val uris = ArrayList<Uri>()
                    val mimeTypes = LinkedHashSet<String>()

                    for (i in 0 until arr.length()) {
                        val obj = arr.optJSONObject(i) ?: continue
                        val fileUrl = obj.optString("url", "").trim()
                        if (fileUrl.isEmpty()) continue
                        val rawName = obj.optString("name", "shared_file_${i + 1}").ifBlank { "shared_file_${i + 1}" }
                        val safeName = rawName.replace(Regex("[/\\\\:*?\"<>|]"), "_")
                        val itemMime = obj.optString("mimetype", "").ifBlank { "application/octet-stream" }

                        val conn = (URL(fileUrl).openConnection() as HttpURLConnection).apply {
                            connectTimeout = 10000
                            readTimeout = 120000
                            instanceFollowRedirects = true
                            val cookies = try { CookieManager.getInstance().getCookie(fileUrl) } catch (_: Exception) { null }
                            if (!cookies.isNullOrBlank()) setRequestProperty("Cookie", cookies)
                        }

                        try {
                            if (conn.responseCode in 200..299) {
                                val outFile = File(shareDir, "${i}_$safeName")
                                conn.inputStream.use { input ->
                                    FileOutputStream(outFile).use { output ->
                                        input.copyTo(output)
                                    }
                                }
                                if (outFile.exists() && outFile.length() >= 0L) {
                                    val contentUri = FileProvider.getUriForFile(
                                        activity,
                                        "${activity.packageName}.fileprovider",
                                        outFile
                                    )
                                    uris.add(contentUri)
                                    mimeTypes.add(itemMime)
                                }
                            }
                        } finally {
                            conn.disconnect()
                        }
                    }

                    if (uris.isEmpty()) {
                        if (fallbackUrl.isNotBlank()) {
                            shareText("LabDrop Shared Files", "Download LabDrop Shared Files", fallbackUrl)
                        } else {
                            activity.runOnUiThread {
                                Toast.makeText(activity, "Could not prepare files for sharing", Toast.LENGTH_SHORT).show()
                            }
                        }
                        return@Thread
                    }

                    val resolvedMime = when {
                        mimeTypes.size == 1 -> mimeTypes.first()
                        mimeTypes.isNotEmpty() && mimeTypes.all { it.startsWith(mimeTypes.first().substringBefore('/') + "/") } ->
                            mimeTypes.first().substringBefore('/') + "/*"
                        else -> "*/*"
                    }

                    val shareIntent = if (uris.size == 1) {
                        Intent(Intent.ACTION_SEND).apply {
                            type = resolvedMime
                            putExtra(Intent.EXTRA_STREAM, uris[0])
                            putExtra(Intent.EXTRA_SUBJECT, "LabDrop Shared File")
                            clipData = ClipData.newRawUri("LabDrop File", uris[0])
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        }
                    } else {
                        val clip = ClipData.newRawUri("LabDrop Files", uris[0])
                        for (idx in 1 until uris.size) {
                            clip.addItem(ClipData.Item(uris[idx]))
                        }
                        Intent(Intent.ACTION_SEND_MULTIPLE).apply {
                            type = resolvedMime
                            putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris)
                            putExtra(Intent.EXTRA_SUBJECT, "LabDrop Shared Files")
                            clipData = clip
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        }
                    }

                    activity.runOnUiThread {
                        try {
                            activity.startActivity(Intent.createChooser(shareIntent, "Share LabDrop Files"))
                        } catch (e: Exception) {
                            Toast.makeText(activity, "No app available to share files", Toast.LENGTH_SHORT).show()
                        }
                    }
                } catch (e: Exception) {
                    Log.e("LabDropShare", "Outbound file share failed", e)
                    if (fallbackUrl.isNotBlank()) {
                        shareText("LabDrop Shared Files", "Download LabDrop Shared Files", fallbackUrl)
                    } else {
                        activity.runOnUiThread {
                            Toast.makeText(activity, "Share failed: ${e.message}", Toast.LENGTH_SHORT).show()
                        }
                    }
                }
            }.start()
        }

        @JavascriptInterface
        fun downloadDirect(url: String?, filename: String?, mimetype: String?, callbackId: String?) {
            val targetUrl = url?.trim().orEmpty()
            val cbId = callbackId?.trim().orEmpty()
            if (targetUrl.isEmpty()) {
                activity.notifyWebDownloadState(cbId, "error", filename ?: "file", "Invalid download URL")
                return
            }
            activity.mainHandler.post {
                activity.startFileDownload(
                    url = targetUrl,
                    contentDisposition = null,
                    mimetype = mimetype,
                    preferredFilename = filename?.trim()?.takeIf { it.isNotEmpty() },
                    callbackId = cbId
                )
            }
        }

        @JavascriptInterface
        fun downloadAtLocation(url: String?, filename: String?, mimetype: String?, callbackId: String?) {
            val targetUrl = url?.trim().orEmpty()
            val cbId = callbackId?.trim().orEmpty()
            if (targetUrl.isEmpty()) {
                activity.notifyWebDownloadState(cbId, "error", filename ?: "file", "Invalid download URL")
                return
            }
            activity.mainHandler.post {
                activity.launchSaveLocationPicker(
                    rawUrl = targetUrl,
                    preferredFilename = filename?.trim()?.takeIf { it.isNotEmpty() },
                    mimetype = mimetype,
                    callbackId = cbId
                )
            }
        }

        @JavascriptInterface
        fun getAppVersionInfo(): String {
            val (verName, verCode) = HubNotificationHelper.getAppVersionInfo(activity.applicationContext)
            return JSONObject().apply {
                put("versionName", verName)
                put("versionCode", verCode)
            }.toString()
        }

        @JavascriptInterface
        fun startAppUpdateInstall(apkUrl: String?, expectedSha256: String?) {
            val url = apkUrl?.trim().orEmpty().ifEmpty { "/download/LabDrop.apk" }
            activity.downloadAndInstallAppUpdate(url, expectedSha256?.trim().orEmpty())
        }

        @JavascriptInterface
        fun retryPendingAppUpdateInstall(): Boolean {
            val path = activity.pendingUpdateApkPath ?: return false
            val file = File(path)
            if (!file.exists()) {
                activity.pendingUpdateApkPath = null
                return false
            }
            val canInstall = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                activity.packageManager.canRequestPackageInstalls()
            } else {
                true
            }
            if (canInstall) {
                activity.pendingUpdateApkPath = null
                activity.mainHandler.post { activity.launchApkInstallerIntent(file) }
                return true
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                activity.mainHandler.post {
                    try {
                        activity.unknownSourcesLauncher.launch(
                            Intent(
                                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                Uri.parse("package:${activity.packageName}")
                            )
                        )
                    } catch (_: Exception) {}
                }
            }
            return false
        }

        @JavascriptInterface
        fun openAppDownloadPage() {
            val onlineBase = HubNotificationHelper.getOnlineBase(activity.applicationContext).trimEnd('/')
            activity.mainHandler.post {
                try {
                    activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("$onlineBase/app.html")))
                } catch (e: Exception) {
                    Toast.makeText(activity, "Could not open browser: ${e.message}", Toast.LENGTH_SHORT).show()
                }
            }
        }

        @JavascriptInterface
        fun requestLocalNetworkAccess(): Boolean {
            return activity.ensureLocalNetworkPermissions()
        }

        @JavascriptInterface
        fun openAppPermissionSettings() {
            activity.mainHandler.post { activity.openAppPermissionSettingsScreen() }
        }
    }

    private fun updateCurrentWebOrigin(url: String?) {
        if (url.isNullOrBlank()) return
        try {
            val parsed = Uri.parse(url)
            val scheme = parsed.scheme?.lowercase() ?: return
            val authority = parsed.authority?.takeIf { it.isNotBlank() } ?: return
            if (scheme == "http" || scheme == "https") {
                currentWebOrigin = "$scheme://$authority"
            }
        } catch (_: Exception) {}
    }

    private fun normalizeDownloadUrl(rawUrl: String): String {
        val trimmed = rawUrl.trim()
        val onlineBase = HubNotificationHelper.DEFAULT_ONLINE_BASE
        val activeBase = currentWebOrigin.trimEnd('/').ifEmpty { "http://127.0.0.1:8080" }
        return when {
            trimmed.startsWith("http://127.0.0.1:8080/online-proxy/") ->
                "$onlineBase/" + trimmed.removePrefix("http://127.0.0.1:8080/online-proxy/")
            trimmed.startsWith("http://localhost:8080/online-proxy/") ->
                "$onlineBase/" + trimmed.removePrefix("http://localhost:8080/online-proxy/")
            trimmed.startsWith("/online-proxy/") ->
                "$onlineBase/" + trimmed.removePrefix("/online-proxy/")
            trimmed.startsWith("/") ->
                "$activeBase$trimmed"
            else -> trimmed
        }
    }

    private fun sanitizeDownloadFilename(raw: String?, fallback: String = "LabDrop_Download"): String {
        val cleaned = (raw ?: "")
            .trim()
            .replace(Regex("[/\\\\:*?\"<>|\\r\\n]"), "_")
            .trim('.')
        return cleaned.ifBlank { fallback }
    }

    private fun resolveMimeTypeForFilename(filename: String, explicitMime: String? = null): String {
        val normalizedExplicit = explicitMime?.substringBefore(';')?.trim()?.lowercase()
        if (!normalizedExplicit.isNullOrBlank() && normalizedExplicit != "application/octet-stream" && normalizedExplicit != "*/*") {
            return normalizedExplicit
        }
        val ext = filename.substringAfterLast('.', "").lowercase()
        if (ext == "zip") return "application/zip"
        if (ext == "pdf") return "application/pdf"
        if (ext.isNotEmpty()) {
            MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext)?.let { mapped ->
                if (mapped.isNotBlank() && mapped != "*/*") return mapped
            }
            if (ext in listOf("c", "cpp", "cc", "h", "hpp", "py", "java", "kt", "js", "ts", "json", "md", "csv", "txt", "sql", "sh", "xml", "yml", "yaml")) {
                return "text/plain"
            }
        }
        return "application/octet-stream"
    }

    private fun openHttpDownloadConnection(resolvedUrl: String): HttpURLConnection {
        var currentUrl = resolvedUrl
        var redirects = 0
        var conn: HttpURLConnection
        while (true) {
            conn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
                connectTimeout = 15000
                readTimeout = 120000
                instanceFollowRedirects = false
                val cookies = try { CookieManager.getInstance().getCookie(currentUrl) } catch (_: Exception) { null }
                if (!cookies.isNullOrBlank()) setRequestProperty("Cookie", cookies)
            }
            val code = conn.responseCode
            if (code in listOf(301, 302, 303, 307, 308) && redirects < 5) {
                val nextLoc = conn.getHeaderField("Location")
                conn.disconnect()
                if (nextLoc.isNullOrBlank()) break
                currentUrl = URL(URL(currentUrl), nextLoc).toString()
                redirects++
                continue
            }
            break
        }
        return conn
    }

    private fun notifyWebDownloadState(callbackId: String?, status: String, filename: String, message: String) {
        if (callbackId.isNullOrBlank()) return
        val cbJson = JSONObject.quote(callbackId)
        val stJson = JSONObject.quote(status)
        val fnJson = JSONObject.quote(filename)
        val msgJson = JSONObject.quote(message)
        mainHandler.post {
            if (!webViewInitialized || isDestroyed) return@post
            try {
                webView.evaluateJavascript(
                    "window.__onAndroidDownloadState && window.__onAndroidDownloadState($cbJson,$stJson,$fnJson,$msgJson);",
                    null
                )
            } catch (_: Exception) {}
        }
    }

    private fun notifyWebAppUpdateState(status: String, percent: Int, message: String) {
        val stJson = JSONObject.quote(status)
        val msgJson = JSONObject.quote(message)
        mainHandler.post {
            if (!webViewInitialized || isDestroyed) return@post
            try {
                webView.evaluateJavascript(
                    "window.__onAndroidAppUpdateState && window.__onAndroidAppUpdateState($stJson,$percent,$msgJson);",
                    null
                )
            } catch (_: Exception) {}
        }
    }

    private fun launchApkInstallerIntent(apkFile: File) {
        try {
            val apkUri = FileProvider.getUriForFile(this, "${packageName}.fileprovider", apkFile)
            val installIntent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(apkUri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            notifyWebAppUpdateState("installing", 100, "Opening Android package installer...")
            startActivity(installIntent)
        } catch (e: Exception) {
            Log.e("LabDropUpdate", "Failed to start APK installer", e)
            notifyWebAppUpdateState("error", 0, e.message ?: "Could not open installer")
        }
    }

    private fun downloadAndInstallAppUpdate(rawUrl: String, expectedSha256: String) {
        if (appUpdateDownloadInFlight) return
        appUpdateDownloadInFlight = true
        val onlineBase = HubNotificationHelper.getOnlineBase(this).trimEnd('/')
        val trimmed = rawUrl.trim()
        val resolvedUrl = when {
            trimmed.startsWith("http://") || trimmed.startsWith("https://") -> trimmed
            trimmed.startsWith("/online-proxy/") -> "$onlineBase/" + trimmed.removePrefix("/online-proxy/")
            trimmed.startsWith("/") -> "$onlineBase$trimmed"
            else -> "$onlineBase/download/LabDrop.apk"
        }
        Thread {
            var conn: HttpURLConnection? = null
            val updatesDir = File(cacheDir, "apk_updates").apply { mkdirs() }
            val tmpFile = File(updatesDir, "LabDrop-update.tmp")
            val apkFile = File(updatesDir, "LabDrop-update.apk")
            try {
                notifyWebAppUpdateState("downloading", 0, "Connecting to LabDrop...")
                conn = openHttpDownloadConnection(resolvedUrl)
                val code = conn.responseCode
                if (code !in 200..299) {
                    throw RuntimeException("Server returned HTTP $code")
                }
                val totalLen = conn.contentLengthLong
                val digest = MessageDigest.getInstance("SHA-256")
                var downloaded = 0L
                var lastPct = -1
                var lastEmitAt = 0L
                if (tmpFile.exists()) tmpFile.delete()
                conn.inputStream.use { input ->
                    FileOutputStream(tmpFile).use { output ->
                        val buf = ByteArray(16384)
                        while (true) {
                            val n = input.read(buf)
                            if (n <= 0) break
                            output.write(buf, 0, n)
                            digest.update(buf, 0, n)
                            downloaded += n
                            val pct = if (totalLen > 0) ((downloaded * 100L) / totalLen).toInt().coerceIn(0, 99) else 0
                            val now = System.currentTimeMillis()
                            if (pct != lastPct && (pct - lastPct >= 4 || now - lastEmitAt >= 250L)) {
                                lastPct = pct
                                lastEmitAt = now
                                val label = if (totalLen > 0) "Downloading update... $pct%" else "Downloading update..."
                                notifyWebAppUpdateState("downloading", pct, label)
                            }
                        }
                        output.flush()
                    }
                }
                if (downloaded < 100_000L) {
                    throw RuntimeException("Downloaded update package is incomplete")
                }
                val actualHash = digest.digest().joinToString("") { "%02x".format(it) }
                if (expectedSha256.isNotEmpty() && !actualHash.equals(expectedSha256, ignoreCase = true)) {
                    throw RuntimeException("Checksum mismatch — download may be corrupt")
                }
                if (apkFile.exists()) apkFile.delete()
                if (!tmpFile.renameTo(apkFile)) {
                    tmpFile.copyTo(apkFile, overwrite = true)
                    tmpFile.delete()
                }
                mainHandler.post {
                    if (isFinishing || isDestroyed) return@post
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !packageManager.canRequestPackageInstalls()) {
                        pendingUpdateApkPath = apkFile.absolutePath
                        notifyWebAppUpdateState(
                            "permission_needed",
                            100,
                            "Enable 'Allow from this source' once to install update."
                        )
                        try {
                            unknownSourcesLauncher.launch(
                                Intent(
                                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                    Uri.parse("package:$packageName")
                                )
                            )
                        } catch (e: Exception) {
                            notifyWebAppUpdateState("error", 0, e.message ?: "Could not open install settings")
                        }
                    } else {
                        launchApkInstallerIntent(apkFile)
                    }
                }
            } catch (e: Exception) {
                try { if (tmpFile.exists()) tmpFile.delete() } catch (_: Exception) {}
                Log.e("LabDropUpdate", "APK update download failed", e)
                notifyWebAppUpdateState("error", 0, e.message ?: "Update download failed")
            } finally {
                appUpdateDownloadInFlight = false
                try { conn?.disconnect() } catch (_: Exception) {}
            }
        }.start()
    }

    private fun launchSaveLocationPicker(
        rawUrl: String,
        preferredFilename: String?,
        mimetype: String?,
        callbackId: String
    ) {
        val resolvedUrl = normalizeDownloadUrl(rawUrl)
        if (!resolvedUrl.startsWith("http://") && !resolvedUrl.startsWith("https://")) {
            Toast.makeText(this, "Direct link download unavailable for this preview", Toast.LENGTH_SHORT).show()
            notifyWebDownloadState(callbackId, "error", preferredFilename ?: "file", "Unsupported download URL")
            return
        }
        val uri = Uri.parse(resolvedUrl)
        val paramName = uri.getQueryParameter("name")?.takeIf { it.isNotBlank() }
        val suggestedName = sanitizeDownloadFilename(
            preferredFilename ?: paramName ?: if (uri.path?.endsWith("/zip") == true) "LabDrop_Files.zip" else URLUtil.guessFileName(resolvedUrl, null, mimetype)
        )
        val pickerMime = resolveMimeTypeForFilename(suggestedName, mimetype)
        pendingSaveRequest = PendingSaveRequest(resolvedUrl, suggestedName, pickerMime, callbackId)
        try {
            val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = pickerMime
                putExtra(Intent.EXTRA_TITLE, suggestedName)
            }
            saveLocationLauncher.launch(intent)
        } catch (e: Exception) {
            pendingSaveRequest = null
            Log.e("LabDropDownload", "Could not open save location picker", e)
            Toast.makeText(this, "Could not open folder picker: ${e.message}", Toast.LENGTH_LONG).show()
            notifyWebDownloadState(callbackId, "error", suggestedName, e.message ?: "Could not open folder picker")
        }
    }

    private fun downloadUrlToDocumentUri(
        resolvedUrl: String,
        fallbackFilename: String,
        fallbackMime: String,
        destUri: Uri,
        callbackId: String
    ) {
        val displayFromUri = try {
            applicationContext.contentResolver.query(destUri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                if (c.moveToFirst()) {
                    val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (idx >= 0) c.getString(idx) else null
                } else null
            }
        } catch (_: Exception) { null }
        val finalName = sanitizeDownloadFilename(displayFromUri, fallbackFilename)
        Toast.makeText(this, "Saving $finalName to selected location...", Toast.LENGTH_SHORT).show()

        Thread {
            var conn: HttpURLConnection? = null
            var writeSucceeded = false
            try {
                conn = openHttpDownloadConnection(resolvedUrl)
                val code = conn.responseCode
                if (code !in 200..299) {
                    throw java.io.IOException("Server returned HTTP $code")
                }
                val resolver = applicationContext.contentResolver
                resolver.openOutputStream(destUri)?.use { out ->
                    conn.inputStream.use { input ->
                        input.copyTo(out, 32 * 1024)
                    }
                    out.flush()
                } ?: throw java.io.IOException("Could not open selected destination for writing")

                writeSucceeded = true
                mainHandler.post {
                    Toast.makeText(this@MainActivity, "Saved to selected location: $finalName", Toast.LENGTH_LONG).show()
                }
                notifyWebDownloadState(callbackId, "success", finalName, "Saved $finalName to selected location")
            } catch (e: Exception) {
                Log.e("LabDropDownload", "Save at location failed: $resolvedUrl", e)
                if (!writeSucceeded) {
                    try {
                        DocumentsContract.deleteDocument(applicationContext.contentResolver, destUri)
                    } catch (_: Exception) {}
                }
                mainHandler.post {
                    Toast.makeText(this@MainActivity, "Save failed: ${e.message ?: "network error"}", Toast.LENGTH_LONG).show()
                }
                notifyWebDownloadState(callbackId, "error", finalName, e.message ?: "Download failed")
            } finally {
                try { conn?.disconnect() } catch (_: Exception) {}
            }
        }.start()
    }

    private fun extractFilenameFromDisposition(disposition: String?): String? {
        if (disposition.isNullOrBlank()) return null
        val utf8Match = Regex("filename\\*=UTF-8''([^;]+)", RegexOption.IGNORE_CASE).find(disposition)
        if (utf8Match != null) {
            try {
                return java.net.URLDecoder.decode(utf8Match.groupValues[1].trim(), "UTF-8")
            } catch (_: Exception) {}
        }
        val plainMatch = Regex("filename=\"?([^\";]+)\"?", RegexOption.IGNORE_CASE).find(disposition)
        if (plainMatch != null) {
            return plainMatch.groupValues[1].trim()
        }
        return null
    }

    private fun startFileDownload(
        url: String,
        contentDisposition: String? = null,
        mimetype: String? = null,
        preferredFilename: String? = null,
        callbackId: String? = null
    ) {
        val resolvedUrl = normalizeDownloadUrl(url)
        if (!resolvedUrl.startsWith("http://") && !resolvedUrl.startsWith("https://")) {
            Toast.makeText(this, "Direct link download unavailable for this preview", Toast.LENGTH_SHORT).show()
            notifyWebDownloadState(callbackId, "error", preferredFilename ?: "file", "Unsupported download URL")
            return
        }
        try {
            val uri = Uri.parse(resolvedUrl)
            val paramName = uri.getQueryParameter("name")?.takeIf { it.isNotBlank() }
            val dispName = extractFilenameFromDisposition(contentDisposition)?.takeIf { it.isNotBlank() }
            val fallbackFilename = sanitizeDownloadFilename(
                when {
                    !preferredFilename.isNullOrBlank() -> preferredFilename
                    paramName != null -> paramName
                    dispName != null -> dispName
                    uri.path?.endsWith("/zip") == true -> "LabDrop_Files.zip"
                    else -> URLUtil.guessFileName(resolvedUrl, contentDisposition, mimetype ?: "application/octet-stream")
                }
            )

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                Toast.makeText(this, "Downloading $fallbackFilename...", Toast.LENGTH_SHORT).show()
                Thread {
                    var conn: HttpURLConnection? = null
                    var insertedUri: Uri? = null
                    try {
                        conn = openHttpDownloadConnection(resolvedUrl)
                        val code = conn.responseCode
                        if (code !in 200..299) {
                            throw java.io.IOException("Server returned HTTP $code")
                        }

                        val upstreamDisp = conn.getHeaderField("Content-Disposition")
                        val headerName = extractFilenameFromDisposition(upstreamDisp)?.takeIf { it.isNotBlank() }
                        val finalFilename = sanitizeDownloadFilename(
                            preferredFilename ?: paramName ?: headerName ?: fallbackFilename
                        )

                        val rawMime = resolveMimeTypeForFilename(
                            finalFilename,
                            conn.contentType ?: mimetype
                        )

                        val values = ContentValues().apply {
                            put(MediaStore.Downloads.DISPLAY_NAME, finalFilename)
                            put(MediaStore.Downloads.MIME_TYPE, rawMime)
                            put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                            put(MediaStore.Downloads.IS_PENDING, 1)
                        }
                        val resolver = applicationContext.contentResolver
                        insertedUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                            ?: throw java.io.IOException("Could not create Downloads entry")

                        resolver.openOutputStream(insertedUri)?.use { out ->
                            conn.inputStream.use { input ->
                                input.copyTo(out, 32 * 1024)
                            }
                            out.flush()
                        } ?: throw java.io.IOException("Could not open Downloads stream")

                        val doneValues = ContentValues().apply {
                            put(MediaStore.Downloads.IS_PENDING, 0)
                        }
                        resolver.update(insertedUri, doneValues, null, null)

                        mainHandler.post {
                            Toast.makeText(this@MainActivity, "Saved to Downloads: $finalFilename", Toast.LENGTH_LONG).show()
                        }
                        notifyWebDownloadState(callbackId, "success", finalFilename, "Saved to Downloads: $finalFilename")
                    } catch (e: Exception) {
                        Log.e("LabDropDownload", "Direct download failed: $resolvedUrl", e)
                        insertedUri?.let { orphan ->
                            try { applicationContext.contentResolver.delete(orphan, null, null) } catch (_: Exception) {}
                        }
                        mainHandler.post {
                            Toast.makeText(this@MainActivity, "Download failed: ${e.message ?: "network error"}", Toast.LENGTH_LONG).show()
                        }
                        notifyWebDownloadState(callbackId, "error", fallbackFilename, e.message ?: "Download failed")
                    } finally {
                        try { conn?.disconnect() } catch (_: Exception) {}
                    }
                }.start()
                return
            }

            val request = DownloadManager.Request(uri).apply {
                setTitle(fallbackFilename)
                setDescription("Downloading from LabDrop")
                setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fallbackFilename)
            }
            val dm = getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
            dm.enqueue(request)
            Toast.makeText(this, "Downloading $fallbackFilename...", Toast.LENGTH_SHORT).show()
            notifyWebDownloadState(callbackId, "success", fallbackFilename, "Downloading $fallbackFilename to Downloads")
        } catch (e: Exception) {
            Toast.makeText(this, "Download failed: ${e.message}", Toast.LENGTH_SHORT).show()
            notifyWebDownloadState(callbackId, "error", preferredFilename ?: "file", e.message ?: "Download failed")
        }
    }

    override fun onBackPressed() {
        if (webViewInitialized && webView.canGoBack()) {
            webView.goBack()
        } else {
            super.onBackPressed()
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        releaseSplashAnimation()
        backgroundExecutor.shutdownNow()
        if (!isChangingConfigurations && activeActivityCount.decrementAndGet() <= 0 && isFinishing) {
            LabDropServer.stopSingleton()
        } else if (isChangingConfigurations) {
            activeActivityCount.decrementAndGet()
        }
    }
}
