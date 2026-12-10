package online.labdrop.app

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.pm.PackageInfoCompat
import com.google.firebase.messaging.FirebaseMessaging
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

object HubNotificationHelper {
    const val PREFS_NAME = "labdrop_prefs"
    const val KEY_AUTH_TOKEN = "auth_token"
    const val KEY_HUB_DEVICE_KEY = "hub_device_key"
    const val KEY_HUB_HAS_WATCHES = "hub_has_watches"
    const val KEY_LAST_WATCH_AT = "hub_last_watch_at"
    const val KEY_FCM_TOKEN = "hub_fcm_token"
    private const val KEY_FCM_REG_FINGERPRINT = "hub_fcm_reg_fingerprint"
    private const val KEY_SEEN_NOTIF_IDS = "hub_seen_notif_ids"
    private const val KEY_TEST_NOTIF_TOKEN = "hub_test_notif_token"
    private const val CHANNEL_ID = "labdrop_hub_alerts"
    private const val CHANNEL_CLASS = "labdrop_class_alerts"
    private const val CHANNEL_PUBLIC_REQUESTS = "labdrop_public_requests"
    private const val JOB_ID = 7401
    internal const val JOB_ID_FAST = 7402
    internal const val JOB_ID_TEST = 7403
    private const val FAST_WATCH_WINDOW_MS = 2 * 60 * 60 * 1000L
    const val DEFAULT_ONLINE_BASE = "https://labdrop.online"
    private val testLock = Any()

    fun getAppVersionInfo(context: Context): Pair<String, Long> {
        return try {
            val pkgInfo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                context.packageManager.getPackageInfo(
                    context.packageName,
                    PackageManager.PackageInfoFlags.of(0)
                )
            } else {
                @Suppress("DEPRECATION")
                context.packageManager.getPackageInfo(context.packageName, 0)
            }
            val verName = pkgInfo.versionName ?: "1.2.8"
            val verCode = PackageInfoCompat.getLongVersionCode(pkgInfo)
            Pair(verName, verCode)
        } catch (_: Exception) {
            Pair("1.2.8", 16L)
        }
    }

    fun getOnlineBase(@Suppress("UNUSED_PARAMETER") context: Context): String = DEFAULT_ONLINE_BASE

    fun ensureNotificationChannel(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
            if (nm.getNotificationChannel(CHANNEL_ID) == null) {
                val ch = NotificationChannel(
                    CHANNEL_ID,
                    "Lab Hub Resource Alerts",
                    NotificationManager.IMPORTANCE_HIGH
                ).apply {
                    description = "Notifications when requested lab resources are uploaded."
                    enableVibration(true)
                }
                nm.createNotificationChannel(ch)
            }
            // Separate channels so people can tune each kind of alert in Android settings.
            if (nm.getNotificationChannel(CHANNEL_CLASS) == null) {
                nm.createNotificationChannel(NotificationChannel(
                    CHANNEL_CLASS,
                    "Class updates",
                    NotificationManager.IMPORTANCE_HIGH
                ).apply {
                    description = "New files and requests in your private classes."
                    enableVibration(true)
                })
            }
            if (nm.getNotificationChannel(CHANNEL_PUBLIC_REQUESTS) == null) {
                nm.createNotificationChannel(NotificationChannel(
                    CHANNEL_PUBLIC_REQUESTS,
                    "New requests on Lab Hub",
                    NotificationManager.IMPORTANCE_DEFAULT
                ).apply {
                    description = "When someone asks for a lab file on the public Lab Hub."
                })
            }
        }
    }

    /** Maps a server alert kind (request_fulfilled, class_pack, class_request, public_request) to a channel. */
    private fun channelForKind(kind: String?): String = when (kind) {
        "class_pack", "class_request" -> CHANNEL_CLASS
        "public_request" -> CHANNEL_PUBLIC_REQUESTS
        else -> CHANNEL_ID
    }

    fun hasNotificationPermission(context: Context): Boolean {
        val enabledInSystem = NotificationManagerCompat.from(context).areNotificationsEnabled()
        if (!enabledInSystem) return false
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
    }

    fun showHubNotification(context: Context, title: String, message: String, targetPath: String, kind: String? = null) {
        if (!hasNotificationPermission(context)) return
        ensureNotificationChannel(context)

        val safePath = if (targetPath.trim().startsWith("/")) targetPath.trim() else "/community.html"
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(MainActivity.EXTRA_OPEN_PATH, safePath)
        }
        val notifId = ((title + "|" + safePath).hashCode() and 0x7FFFFFFF).coerceAtLeast(1001)
        val pendingIntent = PendingIntent.getActivity(
            context,
            notifId,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val channelId = channelForKind(kind)
        val builder = NotificationCompat.Builder(context, channelId)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title.ifBlank { "LabDrop Hub: Resource Uploaded" })
            .setContentText(message.ifBlank { "Someone uploaded the requested lab resource!" })
            .setStyle(NotificationCompat.BigTextStyle().bigText(message))
            .setPriority(if (channelId == CHANNEL_PUBLIC_REQUESTS) NotificationCompat.PRIORITY_DEFAULT else NotificationCompat.PRIORITY_HIGH)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)

        try {
            NotificationManagerCompat.from(context).notify(notifId, builder.build())
        } catch (se: SecurityException) {
            Log.w("LabDropNotify", "POST_NOTIFICATIONS denied", se)
        } catch (e: Exception) {
            Log.w("LabDropNotify", "Could not display notification", e)
        }
    }

    fun scheduleSyncJob(context: Context, enable: Boolean) {
        val scheduler = context.getSystemService(Context.JOB_SCHEDULER_SERVICE) as? JobScheduler ?: return
        if (!enable) {
            scheduler.cancel(JOB_ID)
            scheduler.cancel(JOB_ID_FAST)
            return
        }
        if (scheduler.getPendingJob(JOB_ID) == null) {
            val job = JobInfo.Builder(JOB_ID, ComponentName(context, HubNotificationSyncService::class.java))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(15 * 60 * 1000L)
                .setPersisted(true)
                .build()
            try {
                scheduler.schedule(job)
            } catch (e: Exception) {
                Log.w("LabDropNotify", "Could not schedule periodic sync job", e)
            }
        }
        maybeScheduleFastSyncJob(context)
    }

    fun maybeScheduleFastSyncJob(context: Context, forceReschedule: Boolean = false) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val hasWatches = prefs.getBoolean(KEY_HUB_HAS_WATCHES, false)
        val lastWatchAt = prefs.getLong(KEY_LAST_WATCH_AT, 0L)
        val withinWindow = hasWatches && (System.currentTimeMillis() - lastWatchAt <= FAST_WATCH_WINDOW_MS)
        val scheduler = context.getSystemService(Context.JOB_SCHEDULER_SERVICE) as? JobScheduler ?: return
        if (!withinWindow) {
            scheduler.cancel(JOB_ID_FAST)
            return
        }
        if (!forceReschedule && scheduler.getPendingJob(JOB_ID_FAST) != null) return
        val fastJob = JobInfo.Builder(JOB_ID_FAST, ComponentName(context, HubNotificationSyncService::class.java))
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
            .setMinimumLatency(35_000L)
            .setOverrideDeadline(75_000L)
            .build()
        try {
            scheduler.schedule(fastJob)
        } catch (e: Exception) {
            Log.w("LabDropNotify", "Could not schedule fast sync job", e)
        }
    }

    fun scheduleTestNotification(context: Context, delayMs: Long): Boolean {
        if (!hasNotificationPermission(context)) return false
        ensureNotificationChannel(context)
        val appCtx = context.applicationContext
        val clampedDelay = delayMs.coerceIn(500L, 15_000L)
        val token = "${System.currentTimeMillis()}_${System.nanoTime()}"
        synchronized(testLock) {
            appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putString(KEY_TEST_NOTIF_TOKEN, token)
                .apply()
        }
        val scheduler = appCtx.getSystemService(Context.JOB_SCHEDULER_SERVICE) as? JobScheduler
        if (scheduler != null) {
            try {
                scheduler.cancel(JOB_ID_TEST)
                val job = JobInfo.Builder(JOB_ID_TEST, ComponentName(appCtx, HubNotificationSyncService::class.java))
                    .setMinimumLatency(clampedDelay)
                    .setOverrideDeadline(clampedDelay + 4000L)
                    .build()
                scheduler.schedule(job)
            } catch (e: Exception) {
                Log.w("LabDropNotify", "Could not schedule JobScheduler test notification", e)
            }
        }
        Handler(Looper.getMainLooper()).postDelayed({
            dispatchPendingTestNotification(appCtx, token)
        }, clampedDelay)
        return true
    }

    fun dispatchPendingTestNotification(context: Context, expectedToken: String? = null) {
        val appCtx = context.applicationContext
        val prefs = appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        synchronized(testLock) {
            val activeToken = prefs.getString(KEY_TEST_NOTIF_TOKEN, "") ?: ""
            if (activeToken.isEmpty()) return
            if (expectedToken != null && expectedToken != activeToken) return
            prefs.edit().remove(KEY_TEST_NOTIF_TOKEN).apply()
        }
        val scheduler = appCtx.getSystemService(Context.JOB_SCHEDULER_SERVICE) as? JobScheduler
        try { scheduler?.cancel(JOB_ID_TEST) } catch (_: Exception) {}
        showHubNotification(
            appCtx,
            "LabDrop Background Alert Works!",
            "Even with LabDrop minimized or closed, uploaded lab alerts arrive right here on Android.",
            "/community.html"
        )
    }

    fun pollAndDispatch(context: Context): Int {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val token = prefs.getString(KEY_AUTH_TOKEN, "")?.trim().orEmpty()
        val devKey = prefs.getString(KEY_HUB_DEVICE_KEY, "")?.trim().orEmpty()
        val hasWatches = prefs.getBoolean(KEY_HUB_HAS_WATCHES, false)
        if (token.isEmpty() && devKey.isEmpty()) return 0
        if (token.isEmpty() && !hasWatches) return 0

        var dispatchedCount = 0
        var conn: HttpURLConnection? = null
        val onlineBase = getOnlineBase(context)
        try {
            val encodedDev = URLEncoder.encode(devKey, "UTF-8")
            val url = URL("$onlineBase/api/hub/notifications?unreadOnly=1&deviceKey=$encodedDev")
            conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 10000
                readTimeout = 15000
                if (token.isNotEmpty()) setRequestProperty("Authorization", "Bearer $token")
                if (devKey.isNotEmpty()) setRequestProperty("X-LabDrop-Device", devKey)
            }
            if (conn.responseCode !in 200..299) return 0
            val body = conn.inputStream.bufferedReader().use { it.readText() }
            val json = JSONObject(body)
            val arr = json.optJSONArray("notifications") ?: return 0
            if (arr.length() == 0) return 0

            val seen = loadSeenIds(prefs)
            val ackIds = JSONArray()
            for (i in 0 until arr.length()) {
                val n = arr.optJSONObject(i) ?: continue
                val id = n.optString("id", "")
                if (id.isEmpty() || seen.contains(id)) continue
                seen.add(id)
                val group = n.optJSONArray("ackIds")
                if (group != null && group.length() > 0) {
                    for (j in 0 until group.length()) ackIds.put(group.optString(j))
                } else {
                    ackIds.put(id)
                }
                showHubNotification(
                    context,
                    n.optString("title", "LabDrop Hub Update"),
                    n.optString("message", "Someone uploaded a requested resource!"),
                    n.optString("url", "/community.html"),
                    n.optString("kind", "request_fulfilled")
                )
                dispatchedCount += 1
            }
            saveSeenIds(prefs, seen)

            if (ackIds.length() > 0) {
                ackNotifications(onlineBase, token, devKey, ackIds)
            }
        } catch (e: Exception) {
            Log.w("LabDropNotify", "Background poll error: ${e.message}")
        } finally {
            try { conn?.disconnect() } catch (_: Exception) {}
        }
        return dispatchedCount
    }

    private fun ackNotifications(onlineBase: String, token: String, devKey: String, ids: JSONArray) {
        var conn: HttpURLConnection? = null
        try {
            val url = URL("$onlineBase/api/hub/notifications/ack")
            val payload = JSONObject().apply {
                put("ids", ids)
                if (devKey.isNotEmpty()) put("deviceKey", devKey)
            }.toString()
            conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 10000
                readTimeout = 10000
                doOutput = true
                setRequestProperty("Content-Type", "application/json")
                if (token.isNotEmpty()) setRequestProperty("Authorization", "Bearer $token")
                if (devKey.isNotEmpty()) setRequestProperty("X-LabDrop-Device", devKey)
            }
            conn.outputStream.use { out ->
                out.write(payload.toByteArray(Charsets.UTF_8))
                out.flush()
            }
            conn.responseCode
        } catch (_: Exception) {
        } finally {
            try { conn?.disconnect() } catch (_: Exception) {}
        }
    }

    private fun loadSeenIds(prefs: android.content.SharedPreferences): MutableList<String> {
        val out = mutableListOf<String>()
        try {
            val arr = JSONArray(prefs.getString(KEY_SEEN_NOTIF_IDS, "[]") ?: "[]")
            for (i in 0 until arr.length()) {
                val id = arr.optString(i, "")
                if (id.isNotEmpty()) out.add(id)
            }
        } catch (_: Exception) {}
        return out
    }

    private fun saveSeenIds(prefs: android.content.SharedPreferences, list: List<String>) {
        val trimmed = list.takeLast(120)
        val arr = JSONArray()
        trimmed.forEach { arr.put(it) }
        prefs.edit().putString(KEY_SEEN_NOTIF_IDS, arr.toString()).apply()
    }

    fun getStoredFcmToken(context: Context): String {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(KEY_FCM_TOKEN, "")
            ?.trim()
            .orEmpty()
    }

    fun refreshAndRegisterFcmToken(context: Context, forceRegister: Boolean = false) {
        val appCtx = context.applicationContext
        try {
            FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
                if (!task.isSuccessful) {
                    Log.w("LabDropFCM", "Fetching FCM token failed", task.exception)
                    return@addOnCompleteListener
                }
                val token = task.result?.trim().orEmpty()
                if (token.isNotEmpty()) {
                    saveAndRegisterFcmToken(appCtx, token, forceRegister)
                }
            }
        } catch (e: Exception) {
            Log.w("LabDropFCM", "FirebaseMessaging unavailable: ${e.message}")
        }
    }

    fun saveAndRegisterFcmToken(context: Context, rawToken: String?, forceRegister: Boolean = true) {
        val appCtx = context.applicationContext
        val cleanToken = (rawToken ?: "").trim()
        if (cleanToken.isEmpty()) return
        val prefs = appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val prev = prefs.getString(KEY_FCM_TOKEN, "")?.trim().orEmpty()
        prefs.edit().putString(KEY_FCM_TOKEN, cleanToken).apply()
        val shouldForce = forceRegister || cleanToken != prev
        Thread({
            registerStoredFcmTokenWithServer(appCtx, shouldForce)
        }, "LabDropFcmReg").start()
    }

    fun registerStoredFcmTokenWithServer(context: Context, force: Boolean = false): Boolean {
        val appCtx = context.applicationContext
        val prefs = appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val fcmToken = prefs.getString(KEY_FCM_TOKEN, "")?.trim().orEmpty()
        if (fcmToken.isEmpty()) return false

        val authToken = prefs.getString(KEY_AUTH_TOKEN, "")?.trim().orEmpty()
        val devKey = prefs.getString(KEY_HUB_DEVICE_KEY, "")?.trim().orEmpty()
        if (authToken.isEmpty() && devKey.isEmpty()) return false

        val onlineBase = getOnlineBase(appCtx)
        val fingerprint = "$onlineBase|${authToken.hashCode()}|$devKey|$fcmToken"
        if (!force && prefs.getString(KEY_FCM_REG_FINGERPRINT, "") == fingerprint) {
            return true
        }

        var conn: HttpURLConnection? = null
        return try {
            val url = URL("$onlineBase/api/hub/push/fcm/register")
            val (appVer, _) = getAppVersionInfo(appCtx)
            val payload = JSONObject().apply {
                put("fcmToken", fcmToken)
                put("appVersion", appVer)
                if (devKey.isNotEmpty()) put("deviceKey", devKey)
            }.toString()
            conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 10000
                readTimeout = 12000
                doOutput = true
                setRequestProperty("Content-Type", "application/json")
                if (authToken.isNotEmpty()) setRequestProperty("Authorization", "Bearer $authToken")
                if (devKey.isNotEmpty()) setRequestProperty("X-LabDrop-Device", devKey)
            }
            conn.outputStream.use { out ->
                out.write(payload.toByteArray(Charsets.UTF_8))
                out.flush()
            }
            val code = conn.responseCode
            if (code in 200..299) {
                prefs.edit().putString(KEY_FCM_REG_FINGERPRINT, fingerprint).apply()
                Log.i("LabDropFCM", "Registered FCM token with $onlineBase")
                true
            } else {
                Log.w("LabDropFCM", "FCM token registration returned HTTP $code from $onlineBase")
                false
            }
        } catch (e: Exception) {
            Log.w("LabDropFCM", "FCM token registration error: ${e.message}")
            false
        } finally {
            try { conn?.disconnect() } catch (_: Exception) {}
        }
    }

    fun markSeenIfNew(context: Context, incomingIds: List<String>): Boolean {
        if (incomingIds.isEmpty()) return true
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val seen = loadSeenIds(prefs)
        val hasFresh = incomingIds.any { it.isNotEmpty() && !seen.contains(it) }
        if (!hasFresh) return false
        for (id in incomingIds) {
            if (id.isNotEmpty() && !seen.contains(id)) seen.add(id)
        }
        saveSeenIds(prefs, seen)
        return true
    }

    fun ackPushTokens(context: Context, ackTokensJson: String) {
        if (ackTokensJson.isBlank()) return
        val appCtx = context.applicationContext
        Thread({
            var conn: HttpURLConnection? = null
            try {
                val items = JSONArray(ackTokensJson)
                if (items.length() == 0) return@Thread
                val onlineBase = getOnlineBase(appCtx)
                val url = URL("$onlineBase/api/hub/notifications/push-ack")
                val payload = JSONObject().put("items", items).toString()
                conn = (url.openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    connectTimeout = 8000
                    readTimeout = 8000
                    doOutput = true
                    setRequestProperty("Content-Type", "application/json")
                }
                conn.outputStream.use { out ->
                    out.write(payload.toByteArray(Charsets.UTF_8))
                    out.flush()
                }
                conn.responseCode
            } catch (_: Exception) {
            } finally {
                try { conn?.disconnect() } catch (_: Exception) {}
            }
        }, "LabDropFcmAck").start()
    }
}

class HubNotificationSyncService : JobService() {
    override fun onStartJob(params: JobParameters?): Boolean {
        val jobId = params?.jobId ?: 0
        if (jobId == HubNotificationHelper.JOB_ID_TEST) {
            HubNotificationHelper.dispatchPendingTestNotification(applicationContext, null)
            return false
        }
        Thread({
            try {
                HubNotificationHelper.pollAndDispatch(applicationContext)
                if (jobId == HubNotificationHelper.JOB_ID_FAST) {
                    HubNotificationHelper.maybeScheduleFastSyncJob(applicationContext, forceReschedule = true)
                } else {
                    HubNotificationHelper.maybeScheduleFastSyncJob(applicationContext, forceReschedule = false)
                }
            } finally {
                jobFinished(params, false)
            }
        }, "LabDropHubNotifJob").start()
        return true
    }

    override fun onStopJob(params: JobParameters?): Boolean {
        return false
    }
}
