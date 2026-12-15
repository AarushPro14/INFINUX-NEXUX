package com.aarushiinfotech.infinuxnexux.notifications

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.RemoteInput

object NativeReplyNotifications {
    const val EXTRA_REPLY_TO_ID = "replyToId"
    const val EXTRA_NOTIFICATION_ID = "notificationId"
    const val EXTRA_TITLE = "notificationTitle"
    const val REMOTE_INPUT_KEY = "nexux_notification_reply"

    fun action(context: Context, notificationId: String, replyToId: String, title: String): NotificationCompat.Action {
        val requestCode = notificationId.hashCode().let { if (it == 0) replyToId.hashCode() else it }
        val intent = Intent(context, NotificationReplyReceiver::class.java).apply {
            putExtra(EXTRA_REPLY_TO_ID, replyToId)
            putExtra(EXTRA_NOTIFICATION_ID, notificationId)
            putExtra(EXTRA_TITLE, title)
        }
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else PendingIntent.FLAG_IMMUTABLE
        val pendingIntent = PendingIntent.getBroadcast(context, requestCode, intent, flags)
        val input = RemoteInput.Builder(REMOTE_INPUT_KEY).setLabel("Write a reply").build()
        return NotificationCompat.Action.Builder(android.R.drawable.ic_menu_send, "Reply", pendingIntent)
            .addRemoteInput(input)
            .setAllowGeneratedReplies(false)
            .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_REPLY)
            .build()
    }
}
