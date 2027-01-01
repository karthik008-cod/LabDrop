package online.labdrop.app

import android.app.AlertDialog
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.provider.Settings
import android.util.Log
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.webkit.CookieManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.Locale

data class RemoteAppVersion(
    val version: String,
    val versionCode: Long,
    val apkUrl: String,
    val sha256: String,
    val sizeBytes: Long,
    val releaseNotes: String
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("available", true)
        put("version", version)
        put("versionCode", versionCode)
        put("apkUrl", apkUrl)
        put("downloadUrl", apkUrl)
        put("sha256", sha256)
        put("sizeBytes", sizeBytes)
        put("releaseNotes", releaseNotes)
    }
}

class AppUpdateManager(
    private val activity: AppCompatActivity,
    private val mainHandler: Handler,
    private val canShowDialogNow: () -> Boolean,
    private val onAvailableForWeb: (String) -> Unit,
    private val onStateForWeb: (String, Int, String) -> Unit,
    private val launchUnknownSourcesSettings: (Intent) -> Unit
) {
    companion object {
        private const val TAG = "LabDropUpdater"
        private const val PREFS_NAME = "labdrop_prefs"
        private const val KEY_DISMISSED_CODE = "dismissed_update_version_code"
        private const val KEY_DISMISSED_AT = "dismissed_update_at_ms"
        private const val DISMISS_WINDOW_MS = 24 * 60 * 60 * 1000L
        private const val AUTO_RECHECK_INTERVAL_MS = 2 * 60 * 1000L
        const val EXTRA_QA_VERSION_URL = "qa_version_url"
        const val EXTRA_QA_VERSION_CODE = "qa_version_code"
        const val EXTRA_QA_VERSION_NAME = "qa_version_name"
    }

    private val isDebuggable: Boolean =
        (activity.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0

    @Volatile
    private var qaVersionUrlOverride: String? = null

    @Volatile
    private var qaVersionCodeOverride: Long? = null

    @Volatile
    private var qaVersionNameOverride: String? = null

    @Volatile
    private var checkInFlight = false

    @Volatile
    private var lastAutoCheckAtMs = 0L

    @Volatile
    private var autoRetryScheduled = false

    @Volatile
    private var downloadInFlight = false

    @Volatile
    private var latestUpdate: RemoteAppVersion? = null

    @Volatile
    private var pendingAutoDialog: RemoteAppVersion? = null

    @Volatile
    private var pendingInstallApk: File? = null

    private var activeDialog: AlertDialog? = null
    private var dialogProgressBox: LinearLayout? = null
    private var dialogProgressBar: ProgressBar? = null
    private var dialogStatusText: TextView? = null
    private var dialogPrimaryBtn: Button? = null
    private var dialogLaterBtn: Button? = null
    private var currentState: String = "idle"

    fun configureQaOverridesFromIntent(intent: Intent?) {
        if (!isDebuggable || intent == null) return
        val qaUrl = intent.getStringExtra(EXTRA_QA_VERSION_URL)?.trim()?.takeIf { it.isNotEmpty() }
        if (qaUrl != null) qaVersionUrlOverride = qaUrl
        if (intent.hasExtra(EXTRA_QA_VERSION_CODE)) {
            val code = intent.getLongExtra(EXTRA_QA_VERSION_CODE, -1L)
            if (code > 0L) qaVersionCodeOverride = code
        }
        val qaName = intent.getStringExtra(EXTRA_QA_VERSION_NAME)?.trim()?.takeIf { it.isNotEmpty() }
        if (qaName != null) qaVersionNameOverride = qaName
    }

    fun getAvailableUpdateJson(): String {
        if (!BuildConfig.ENABLE_SELF_UPDATE) return ""
        val upd = latestUpdate ?: return ""
        val (instName, instCode) = getEffectiveInstalledVersion()
        return if (isRemoteNewer(instCode, instName, upd)) upd.toJson().toString() else ""
    }

    fun onSplashSettled() {
        if (!BuildConfig.ENABLE_SELF_UPDATE) {
            pendingAutoDialog = null
            return
        }
        val pending = pendingAutoDialog ?: return
        pendingAutoDialog = null
        mainHandler.post {
            if (isActivityAlive() && activeDialog?.isShowing != true) {
                showUpdateDialog(pending)
            }
        }
    }

    fun onResumeCheck() {
        if (!BuildConfig.ENABLE_SELF_UPDATE) return
        val now = System.currentTimeMillis()
        if (now - lastAutoCheckAtMs >= AUTO_RECHECK_INTERVAL_MS && activeDialog?.isShowing != true && !downloadInFlight) {
            checkForUpdates(force = false, showFeedbackIfCurrent = false)
        }
    }

    fun checkForUpdates(force: Boolean = false, showFeedbackIfCurrent: Boolean = false) {
        if (!BuildConfig.ENABLE_SELF_UPDATE) {
            if (showFeedbackIfCurrent) {
                mainHandler.post {
                    if (isActivityAlive()) {
                        Toast.makeText(activity, "Updates are delivered through Google Play.", Toast.LENGTH_SHORT).show()
                    }
                }
            }
            return
        }
        if (!force && activeDialog?.isShowing == true) return
        if (checkInFlight) return
        val now = System.currentTimeMillis()
        if (!force && now - lastAutoCheckAtMs < AUTO_RECHECK_INTERVAL_MS && latestUpdate == null) {
            return
        }
        checkInFlight = true
        if (!force) lastAutoCheckAtMs = now

        Thread({
            try {
                val remote = fetchRemoteVersionMetadata()
                val (instName, instCode) = getEffectiveInstalledVersion()
                if (remote != null && isRemoteNewer(instCode, instName, remote)) {
                    latestUpdate = remote
                    autoRetryScheduled = false
                    val json = remote.toJson().toString()
                    mainHandler.post {
                        if (!isActivityAlive()) return@post
                        onAvailableForWeb(json)
                        val dismissed = !force && isUpdateDismissedRecently(remote.versionCode)
                        if (dismissed) return@post
                        if (!force && !canShowDialogNow()) {
                            pendingAutoDialog = remote
                        } else {
                            pendingAutoDialog = null
                            showUpdateDialog(remote)
                        }
                    }
                } else {
                    if (remote != null) {
                        latestUpdate = null
                        autoRetryScheduled = false
                    }
                    if (showFeedbackIfCurrent) {
                        mainHandler.post {
                            if (isActivityAlive()) {
                                val msg = if (remote != null) {
                                    "LabDrop v$instName is up to date."
                                } else {
                                    "Could not check for updates right now. Please check your internet connection."
                                }
                                Toast.makeText(activity, msg, Toast.LENGTH_SHORT).show()
                            }
                        }
                    }
                    // Render cold-start tolerance: if first auto check failed offline/cold, retry once after 5s
                    if (remote == null && !force && !autoRetryScheduled) {
                        autoRetryScheduled = true
                        mainHandler.postDelayed({
                            if (isActivityAlive()) {
                                lastAutoCheckAtMs = 0L
                                checkForUpdates(force = false, showFeedbackIfCurrent = false)
                            }
                        }, 5000L)
                    }
                }
            } finally {
                checkInFlight = false
            }
        }, "LabDropUpdateCheck").start()
    }

    fun startDownloadAndInstallFromBridge(apkUrl: String?, expectedSha256: String?) {
        if (!BuildConfig.ENABLE_SELF_UPDATE) {
            openDownloadPageInBrowser()
            return
        }
        val current = latestUpdate
        val target = RemoteAppVersion(
            version = current?.version ?: "",
            versionCode = current?.versionCode ?: 0L,
            apkUrl = apkUrl?.trim().takeUnless { it.isNullOrEmpty() } ?: current?.apkUrl ?: "/download/LabDrop.apk",
            sha256 = expectedSha256?.trim().takeUnless { it.isNullOrEmpty() } ?: current?.sha256 ?: "",
            sizeBytes = current?.sizeBytes ?: 0L,
            releaseNotes = current?.releaseNotes ?: ""
        )
        startDownloadAndVerify(target)
    }

    fun retryPendingInstall(): Boolean {
        if (!BuildConfig.ENABLE_SELF_UPDATE) return false
        val apkFile = pendingInstallApk ?: return false
        if (!apkFile.exists()) {
            pendingInstallApk = null
            return false
        }
        val canInstall = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            activity.packageManager.canRequestPackageInstalls()
        } else {
            true
        }
        if (canInstall) {
            pendingInstallApk = null
            mainHandler.post { launchPackageInstaller(apkFile) }
            return true
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            openUnknownAppSourcesScreen()
        }
        return false
    }

    fun handleUnknownSourcesSettingsReturn() {
        if (!BuildConfig.ENABLE_SELF_UPDATE) {
            pendingInstallApk = null
            return
        }
        val apkFile = pendingInstallApk ?: return
        if (!apkFile.exists()) {
            pendingInstallApk = null
            emitProgressState("error", 0, "Downloaded update expired. Tap Retry Update.", isError = true)
            return
        }
        val canInstall = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            activity.packageManager.canRequestPackageInstalls()
        } else {
            true
        }
        if (canInstall) {
            pendingInstallApk = null
            launchPackageInstaller(apkFile)
        } else {
            emitProgressState(
                "permission_denied",
                100,
                "Enable 'Allow from this source' for LabDrop, then tap Allow & Install.",
                isError = true
            )
        }
    }

    fun openDownloadPageInBrowser() {
        val targetUrl = if (BuildConfig.IS_PLAY_STORE_BUILD) {
            "https://play.google.com/store/apps/details?id=${activity.packageName}"
        } else {
            "${getUpdateBaseOrigin()}/app.html"
        }
        mainHandler.post {
            try {
                activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(targetUrl)))
            } catch (e: Exception) {
                Toast.makeText(activity, "Could not open browser: ${e.message}", Toast.LENGTH_SHORT).show()
            }
        }
    }

    fun destroy() {
        try {
            activeDialog?.dismiss()
        } catch (_: Exception) {}
        activeDialog = null
    }

    private fun isActivityAlive(): Boolean = !activity.isFinishing && !activity.isDestroyed

    private fun getEffectiveInstalledVersion(): Pair<String, Long> {
        val (name, code) = HubNotificationHelper.getAppVersionInfo(activity.applicationContext)
        val qaName = if (isDebuggable) qaVersionNameOverride else null
        val qaCode = if (isDebuggable) qaVersionCodeOverride else null
        return Pair(qaName ?: name, qaCode ?: code)
    }

    private fun getUpdateBaseOrigin(): String {
        val qaUrl = if (isDebuggable) qaVersionUrlOverride else null
        if (!qaUrl.isNullOrBlank()) {
            try {
                val u = URL(qaUrl)
                val portPart = if (u.port != -1) ":${u.port}" else ""
                return "${u.protocol}://${u.host}$portPart"
            } catch (_: Exception) {}
        }
        return HubNotificationHelper.getOnlineBase(activity.applicationContext).trimEnd('/')
    }

    private fun fetchRemoteVersionMetadata(): RemoteAppVersion? {
        val qaUrl = if (isDebuggable) qaVersionUrlOverride else null
        val onlineBase = HubNotificationHelper.getOnlineBase(activity.applicationContext).trimEnd('/')
        val candidates = if (!qaUrl.isNullOrBlank()) {
            listOf(qaUrl)
        } else {
            listOf("$onlineBase/version.json", "$onlineBase/api/app-info")
        }

        for (baseEndpoint in candidates) {
            val sep = if (baseEndpoint.contains("?")) "&" else "?"
            val urlWithBust = "$baseEndpoint${sep}t=${System.currentTimeMillis()}"
            var conn: HttpURLConnection? = null
            try {
                conn = openHttpConnectionWithRedirects(urlWithBust, connectMs = 15000, readMs = 20000)
                val code = conn.responseCode
                if (code !in 200..299) continue
                val raw = conn.inputStream.bufferedReader().use { it.readText() }
                val json = JSONObject(raw)
                if (!json.optBoolean("available", true)) continue
                val version = json.optString("version", "").trim()
                val versionCode = json.optLong("versionCode", 0L)
                if (version.isEmpty() && versionCode <= 0L) continue
                val apkUrl = json.optString("apkUrl", "").trim()
                    .ifEmpty { json.optString("downloadUrl", "/download/LabDrop.apk").trim() }
                val sha256 = json.optString("sha256", "").trim()
                val sizeBytes = json.optLong("sizeBytes", 0L)
                val notes = json.optString("releaseNotes", "").trim()
                    .ifEmpty { "A newer version of LabDrop for Android is available with bug fixes and improvements." }
                return RemoteAppVersion(version, versionCode, apkUrl, sha256, sizeBytes, notes)
            } catch (e: Exception) {
                Log.w(TAG, "Update metadata check failed for $baseEndpoint: ${e.message}")
            } finally {
                try { conn?.disconnect() } catch (_: Exception) {}
            }
        }
        return null
    }

    private fun isRemoteNewer(installedCode: Long, installedName: String, remote: RemoteAppVersion): Boolean {
        if (remote.versionCode > 0L && installedCode > 0L) {
            return remote.versionCode > installedCode
        }
        if (remote.version.isNotEmpty() && installedName.isNotEmpty()) {
            return compareSemver(remote.version, installedName) > 0
        }
        return false
    }

    private fun compareSemver(a: String, b: String): Int {
        val pa = a.trim().removePrefix("v").removePrefix("V").split(".").map { it.toIntOrNull() ?: 0 }
        val pb = b.trim().removePrefix("v").removePrefix("V").split(".").map { it.toIntOrNull() ?: 0 }
        val n = maxOf(pa.size, pb.size, 3)
        for (i in 0 until n) {
            val va = pa.getOrElse(i) { 0 }
            val vb = pb.getOrElse(i) { 0 }
            if (va > vb) return 1
            if (va < vb) return -1
        }
        return 0
    }

    private fun isUpdateDismissedRecently(versionCode: Long): Boolean {
        if (versionCode <= 0L) return false
        val prefs = activity.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val savedCode = prefs.getLong(KEY_DISMISSED_CODE, -1L)
        val savedAt = prefs.getLong(KEY_DISMISSED_AT, 0L)
        return savedCode == versionCode && (System.currentTimeMillis() - savedAt) < DISMISS_WINDOW_MS
    }

    private fun markDismissed(versionCode: Long) {
        if (versionCode <= 0L) return
        activity.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
            .putLong(KEY_DISMISSED_CODE, versionCode)
            .putLong(KEY_DISMISSED_AT, System.currentTimeMillis())
            .apply()
    }

    private fun dp(value: Int): Int =
        TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value.toFloat(), activity.resources.displayMetrics).toInt()

    private fun showUpdateDialog(remote: RemoteAppVersion) {
        if (!isActivityAlive()) return
        if (activeDialog?.isShowing == true) return

        val (instName, _) = getEffectiveInstalledVersion()
        val sizeMb = if (remote.sizeBytes > 0L) {
            String.format(Locale.US, "%.1f MB", remote.sizeBytes / (1024.0 * 1024.0))
        } else {
            ""
        }

        val root = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(20), dp(20), dp(16))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#FFFDF8"))
                cornerRadius = dp(18).toFloat()
                setStroke(dp(2), Color.parseColor("#D97706"))
            }
        }

        val pill = TextView(activity).apply {
            text = "UPDATE AVAILABLE"
            setTextColor(Color.parseColor("#92400E"))
            textSize = 11f
            setTypeface(null, Typeface.BOLD)
            setPadding(dp(10), dp(4), dp(10), dp(4))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#FEF3C7"))
                cornerRadius = dp(999).toFloat()
                setStroke(dp(1), Color.parseColor("#FCD34D"))
            }
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
        }
        root.addView(pill)

        val title = TextView(activity).apply {
            text = "Update LabDrop to v${remote.version}"
            setTextColor(Color.parseColor("#111827"))
            textSize = 19f
            setTypeface(null, Typeface.BOLD)
            setPadding(0, dp(10), 0, dp(4))
        }
        root.addView(title)

        val metaText = buildString {
            append("Installed: v$instName  •  Latest: v${remote.version}")
            if (sizeMb.isNotEmpty()) append(" ($sizeMb)")
        }
        val subtitle = TextView(activity).apply {
            text = metaText
            setTextColor(Color.parseColor("#6B7280"))
            textSize = 12.5f
            setPadding(0, 0, 0, dp(12))
        }
        root.addView(subtitle)

        val notesBox = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(12), dp(10), dp(12), dp(10))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#FAF5E8"))
                cornerRadius = dp(10).toFloat()
                setStroke(dp(1), Color.parseColor("#E5DEC9"))
            }
        }
        val notesLabel = TextView(activity).apply {
            text = "What's new:"
            setTextColor(Color.parseColor("#374151"))
            textSize = 12f
            setTypeface(null, Typeface.BOLD)
        }
        val notesBody = TextView(activity).apply {
            text = remote.releaseNotes
            setTextColor(Color.parseColor("#4B5563"))
            textSize = 13f
            setPadding(0, dp(3), 0, 0)
        }
        notesBox.addView(notesLabel)
        notesBox.addView(notesBody)
        val notesScroll = ScrollView(activity).apply {
            addView(notesBox)
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                bottomMargin = dp(12)
            }
        }
        root.addView(notesScroll)

        val progressContainer = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            visibility = View.GONE
            setPadding(0, 0, 0, dp(12))
        }
        val progressBar = ProgressBar(activity, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 100
            progress = 0
            progressTintList = ColorStateList.valueOf(Color.parseColor("#D97706"))
            progressBackgroundTintList = ColorStateList.valueOf(Color.parseColor("#E5DEC9"))
        }
        val statusView = TextView(activity).apply {
            textSize = 12.5f
            setTextColor(Color.parseColor("#92400E"))
            setTypeface(null, Typeface.BOLD)
            setPadding(0, dp(6), 0, 0)
        }
        progressContainer.addView(progressBar)
        progressContainer.addView(statusView)
        root.addView(progressContainer)

        val actionsRow = LinearLayout(activity).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }

        val laterBtn = Button(activity).apply {
            text = "Later"
            isAllCaps = false
            setTextColor(Color.parseColor("#374151"))
            textSize = 14f
            setTypeface(null, Typeface.BOLD)
            background = GradientDrawable().apply {
                setColor(Color.WHITE)
                cornerRadius = dp(10).toFloat()
                setStroke(dp(1), Color.parseColor("#D1D5DB"))
            }
            layoutParams = LinearLayout.LayoutParams(0, dp(44), 1f).apply {
                marginEnd = dp(8)
            }
        }

        val updateBtn = Button(activity).apply {
            text = "Update Now"
            isAllCaps = false
            setTextColor(Color.parseColor("#111827"))
            textSize = 14f
            setTypeface(null, Typeface.BOLD)
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#FFD166"))
                cornerRadius = dp(10).toFloat()
                setStroke(dp(1), Color.parseColor("#D97706"))
            }
            layoutParams = LinearLayout.LayoutParams(0, dp(44), 1.4f)
        }

        actionsRow.addView(laterBtn)
        actionsRow.addView(updateBtn)
        root.addView(actionsRow)

        val browserLink = TextView(activity).apply {
            text = "Or download from labdrop.online in browser"
            gravity = Gravity.CENTER
            textSize = 12f
            setTextColor(Color.parseColor("#6B7280"))
            setPadding(0, dp(10), 0, dp(2))
            setOnClickListener { openDownloadPageInBrowser() }
        }
        root.addView(browserLink)

        val dialog = AlertDialog.Builder(activity)
            .setView(root)
            .setCancelable(true)
            .create()
        dialog.window?.setBackgroundDrawableResource(android.R.color.transparent)

        dialogProgressBox = progressContainer
        dialogProgressBar = progressBar
        dialogStatusText = statusView
        dialogPrimaryBtn = updateBtn
        dialogLaterBtn = laterBtn
        activeDialog = dialog

        laterBtn.setOnClickListener {
            markDismissed(remote.versionCode)
            dialog.dismiss()
        }
        dialog.setOnCancelListener {
            markDismissed(remote.versionCode)
        }
        updateBtn.setOnClickListener {
            if (currentState == "permission_needed" || currentState == "permission_denied") {
                retryPendingInstall()
            } else {
                startDownloadAndVerify(remote)
            }
        }

        dialog.show()
    }

    private fun emitProgressState(status: String, percent: Int, message: String, isError: Boolean = false) {
        currentState = status
        mainHandler.post {
            onStateForWeb(status, percent, message)
            val dlg = activeDialog
            if (dlg != null && dlg.isShowing) {
                dialogProgressBox?.visibility = View.VISIBLE
                dialogProgressBar?.progress = percent.coerceIn(0, 100)
                dialogStatusText?.apply {
                    text = message
                    setTextColor(Color.parseColor(if (isError) "#B91C1C" else "#92400E"))
                }
                when (status) {
                    "downloading", "verifying" -> {
                        dlg.setCancelable(false)
                        dialogPrimaryBtn?.isEnabled = false
                        dialogPrimaryBtn?.text = if (status == "verifying") "Verifying..." else "Downloading ${percent}%"
                        dialogLaterBtn?.isEnabled = false
                    }
                    "permission_needed", "permission_denied" -> {
                        dlg.setCancelable(true)
                        dialogPrimaryBtn?.isEnabled = true
                        dialogPrimaryBtn?.text = "Allow & Install"
                        dialogLaterBtn?.isEnabled = true
                    }
                    "installing" -> {
                        dlg.setCancelable(true)
                        dialogPrimaryBtn?.isEnabled = false
                        dialogPrimaryBtn?.text = "Opening Installer..."
                        dialogLaterBtn?.isEnabled = true
                    }
                    "error" -> {
                        dlg.setCancelable(true)
                        dialogPrimaryBtn?.isEnabled = true
                        dialogPrimaryBtn?.text = "Retry Update"
                        dialogLaterBtn?.isEnabled = true
                    }
                }
            }
        }
    }

    private fun startDownloadAndVerify(remote: RemoteAppVersion) {
        if (downloadInFlight) return
        downloadInFlight = true
        val baseOrigin = getUpdateBaseOrigin()
        val raw = remote.apkUrl.trim()
        val resolvedUrl = when {
            raw.startsWith("http://") || raw.startsWith("https://") -> raw
            raw.startsWith("/online-proxy/") -> "$baseOrigin/" + raw.removePrefix("/online-proxy/")
            raw.startsWith("/") -> "$baseOrigin$raw"
            else -> "$baseOrigin/download/LabDrop.apk"
        }

        Thread({
            var conn: HttpURLConnection? = null
            val updatesDir = File(activity.cacheDir, "apk_updates").apply { mkdirs() }
            val tmpFile = File(updatesDir, "LabDrop-update.tmp")
            val apkFile = File(updatesDir, "LabDrop-update.apk")
            try {
                emitProgressState("downloading", 0, "Connecting to LabDrop...")
                conn = openHttpConnectionWithRedirects(resolvedUrl, connectMs = 15000, readMs = 120000)
                val code = conn.responseCode
                if (code !in 200..299) {
                    throw RuntimeException("Server returned HTTP $code")
                }
                val totalLen = if (conn.contentLengthLong > 0L) conn.contentLengthLong else remote.sizeBytes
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
                            val pct = if (totalLen > 0L) ((downloaded * 100L) / totalLen).toInt().coerceIn(0, 99) else 0
                            val now = System.currentTimeMillis()
                            if (pct != lastPct && (pct - lastPct >= 3 || now - lastEmitAt >= 200L)) {
                                lastPct = pct
                                lastEmitAt = now
                                val dlMb = String.format(Locale.US, "%.1f", downloaded / (1024.0 * 1024.0))
                                val label = if (totalLen > 0L) {
                                    val totMb = String.format(Locale.US, "%.1f", totalLen / (1024.0 * 1024.0))
                                    "Downloading update... $pct% ($dlMb / $totMb MB)"
                                } else {
                                    "Downloading update... ($dlMb MB)"
                                }
                                emitProgressState("downloading", pct, label)
                            }
                        }
                        output.flush()
                    }
                }

                if (downloaded < 100_000L) {
                    throw RuntimeException("Downloaded update file is incomplete.")
                }

                emitProgressState("verifying", 100, "Verifying SHA-256 checksum...")
                val actualHash = digest.digest().joinToString("") { "%02x".format(it) }
                if (remote.sha256.isNotEmpty() && !actualHash.equals(remote.sha256, ignoreCase = true)) {
                    throw RuntimeException("SHA-256 checksum verification failed. Please retry.")
                }

                if (apkFile.exists()) apkFile.delete()
                if (!tmpFile.renameTo(apkFile)) {
                    tmpFile.copyTo(apkFile, overwrite = true)
                    tmpFile.delete()
                }

                mainHandler.post {
                    if (!isActivityAlive()) return@post
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !activity.packageManager.canRequestPackageInstalls()) {
                        pendingInstallApk = apkFile
                        emitProgressState(
                            "permission_needed",
                            100,
                            "Checksum verified! Allow 'Install unknown apps' once to install."
                        )
                        openUnknownAppSourcesScreen()
                    } else {
                        launchPackageInstaller(apkFile)
                    }
                }
            } catch (e: Exception) {
                try { if (tmpFile.exists()) tmpFile.delete() } catch (_: Exception) {}
                Log.e(TAG, "APK update failed", e)
                emitProgressState("error", 0, e.message ?: "Update download failed.", isError = true)
            } finally {
                downloadInFlight = false
                try { conn?.disconnect() } catch (_: Exception) {}
            }
        }, "LabDropApkDownload").start()
    }

    private fun openUnknownAppSourcesScreen() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        try {
            launchUnknownSourcesSettings(
                Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:${activity.packageName}")
                )
            )
        } catch (e: Exception) {
            emitProgressState("error", 0, e.message ?: "Could not open Install permission settings.", isError = true)
        }
    }

    private fun launchPackageInstaller(apkFile: File) {
        try {
            val apkUri = FileProvider.getUriForFile(activity, "${activity.packageName}.fileprovider", apkFile)
            val installIntent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(apkUri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            emitProgressState("installing", 100, "Checksum verified! Launching Android installer...")
            activity.startActivity(installIntent)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to start package installer", e)
            emitProgressState("error", 0, e.message ?: "Could not launch package installer.", isError = true)
        }
    }

    private fun openHttpConnectionWithRedirects(resolvedUrl: String, connectMs: Int, readMs: Int): HttpURLConnection {
        var currentUrl = resolvedUrl
        var redirects = 0
        var conn: HttpURLConnection
        while (true) {
            conn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
                connectTimeout = connectMs
                readTimeout = readMs
                useCaches = false
                instanceFollowRedirects = false
                setRequestProperty("Cache-Control", "no-cache")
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
}
