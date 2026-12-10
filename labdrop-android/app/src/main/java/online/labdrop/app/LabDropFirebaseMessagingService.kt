package online.labdrop.app

import android.util.Log
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import org.json.JSONArray

class LabDropFirebaseMessagingService : FirebaseMessagingService() {

    override fun onNewToken(token: String) {
        super.onNewToken(token)
        Log.i("LabDropFCM", "Received refreshed FCM token")
        HubNotificationHelper.saveAndRegisterFcmToken(applicationContext, token)
    }

    override fun onMessageReceived(remoteMessage: RemoteMessage) {
        super.onMessageReceived(remoteMessage)
        val data = remoteMessage.data
        val notif = remoteMessage.notification

        val title = data["title"]?.takeIf { it.isNotBlank() }
            ?: notif?.title?.takeIf { it.isNotBlank() }
            ?: "LabDrop Hub: Resource Uploaded"
        val message = data["message"]?.takeIf { it.isNotBlank() }
            ?: notif?.body?.takeIf { it.isNotBlank() }
            ?: "Someone uploaded a requested lab resource!"
        val targetUrl = data["url"]?.takeIf { it.trim().startsWith("/") }
            ?: "/community.html"
        val isTest = data["isTest"] == "1"
        val notifIdsJson = data["notificationIds"].orEmpty()
        val ackTokensJson = data["ackTokens"].orEmpty()

        val incomingIds = mutableListOf<String>()
        if (notifIdsJson.isNotBlank()) {
            try {
                val arr = JSONArray(notifIdsJson)
                for (i in 0 until arr.length()) {
                    val id = arr.optString(i, "")
                    if (id.isNotEmpty()) incomingIds.add(id)
                }
            } catch (_: Exception) {}
        }

        if (!isTest && incomingIds.isNotEmpty() && !HubNotificationHelper.markSeenIfNew(applicationContext, incomingIds)) {
            Log.d("LabDropFCM", "Skipping already-seen notification IDs: $incomingIds")
            return
        }

        HubNotificationHelper.showHubNotification(applicationContext, title, message, targetUrl, data["kind"])

        if (!isTest && ackTokensJson.isNotBlank()) {
            HubNotificationHelper.ackPushTokens(applicationContext, ackTokensJson)
        }
    }
}
