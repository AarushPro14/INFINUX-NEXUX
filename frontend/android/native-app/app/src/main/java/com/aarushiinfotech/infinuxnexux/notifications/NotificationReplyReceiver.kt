package com.aarushiinfotech.infinuxnexux.notifications

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.widget.Toast
import android.webkit.CookieManager
import androidx.core.app.RemoteInput
import com.aarushiinfotech.infinuxnexux.BuildConfig
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import org.json.JSONObject

class NotificationReplyReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val text = RemoteInput.getResultsFromIntent(intent)
            ?.getCharSequence(NativeReplyNotifications.REMOTE_INPUT_KEY)
            ?.toString()
            ?.trim()
            .orEmpty()
        val replyToId = intent.getStringExtra(NativeReplyNotifications.EXTRA_REPLY_TO_ID).orEmpty()
        if (text.isBlank() || replyToId.isBlank()) return

        val pendingResult = goAsync()
        executor.execute {
            try {
                val sent = postReply(replyToId, text)
                showMessage(context, if (sent) "Reply sent" else "Reply not sent. Open NEXUX and sign in to try again.")
            } catch (_: Exception) {
                showMessage(context, "Reply not sent. Check your connection and try again.")
            } finally {
                pendingResult.finish()
            }
        }
    }

    private fun postReply(replyToId: String, text: String): Boolean {
        val url = URL("${BuildConfig.APP_BASE_URL}/api/work/notification-reply")
        val cookies = CookieManager.getInstance().getCookie(BuildConfig.APP_BASE_URL).orEmpty()
        if (cookies.isBlank()) return false

        val connection = (url.openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 15_000
            readTimeout = 15_000
            doOutput = true
            setRequestProperty("Content-Type", "application/json; charset=utf-8")
            setRequestProperty("Accept", "application/json")
            setRequestProperty("Cookie", cookies)
        }
        return try {
            val payload = JSONObject().put("replyToId", replyToId).put("body", text).toString()
            connection.outputStream.use { stream -> stream.write(payload.toByteArray(Charsets.UTF_8)) }
            connection.responseCode in 200..299
        } finally {
            connection.disconnect()
        }
    }

    private fun showMessage(context: Context, message: String) {
        Handler(Looper.getMainLooper()).post {
            Toast.makeText(context.applicationContext, message, Toast.LENGTH_LONG).show()
        }
    }

    companion object {
        private val executor = Executors.newSingleThreadExecutor()
    }
}
