package com.aarushiinfotech.infinuxnexux.notifications

import androidx.annotation.Keep
import com.onesignal.notifications.INotificationReceivedEvent
import com.onesignal.notifications.INotificationServiceExtension
import org.json.JSONObject

@Keep
class NexuxNotificationServiceExtension : INotificationServiceExtension {
    override fun onNotificationReceived(event: INotificationReceivedEvent) {
        val notification = event.notification
        val data = notification.additionalData ?: JSONObject()
        val replyToId = data.optString("replyToId").trim()
        if (data.optString("category") != "MESSAGE" || replyToId.isBlank()) return

        val context = event.context
        val action = NativeReplyNotifications.action(
            context = context,
            notificationId = notification.notificationId.orEmpty(),
            replyToId = replyToId,
            title = notification.title?.toString().orEmpty(),
        )
        notification.setExtender { builder ->
            builder.clearActions()
                .addAction(action)
                .setCategory(androidx.core.app.NotificationCompat.CATEGORY_MESSAGE)
        }
    }
}
