package com.aarushiinfotech.infinuxnexux

import android.annotation.SuppressLint
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import com.onesignal.OneSignal

class MainActivity : AppCompatActivity() {
    private lateinit var webView: WebView

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = android.graphics.Color.rgb(6, 9, 13)
        window.navigationBarColor = android.graphics.Color.rgb(6, 9, 13)

        webView = WebView(this).apply {
            setBackgroundColor(android.graphics.Color.rgb(6, 9, 13))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.javaScriptCanOpenWindowsAutomatically = false
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.mixedContentMode = android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW
            webChromeClient = WebChromeClient()
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    val uri = request.url
                    if (uri.scheme == "https" && uri.host == "infinux-nexux.vercel.app") return false
                    if (uri.scheme == "http" || uri.scheme == "https") {
                        runCatching { startActivity(Intent(Intent.ACTION_VIEW, uri)) }
                        return true
                    }
                    return true
                }
            }
            addJavascriptInterface(NativeIdentityBridge(), "NexuxNative")
        }
        setContentView(webView)

        CookieManager.getInstance().setAcceptCookie(true)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            CookieManager.getInstance().setAcceptThirdPartyCookies(webView, false)
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) webView.goBack() else finish()
            }
        })

        if (BuildConfig.ONESIGNAL_APP_ID.isNotBlank() && Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED
        ) {
            ActivityCompat.requestPermissions(this, arrayOf(android.Manifest.permission.POST_NOTIFICATIONS), REQUEST_NOTIFICATIONS)
        }

        val requestedUrl = intent.getStringExtra(EXTRA_URL)
        webView.loadUrl(safeAppUrl(requestedUrl) ?: "${BuildConfig.APP_BASE_URL}/continue")
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        safeAppUrl(intent.getStringExtra(EXTRA_URL))?.let(webView::loadUrl)
    }

    override fun onDestroy() {
        if (::webView.isInitialized) {
            webView.removeJavascriptInterface("NexuxNative")
            webView.stopLoading()
            webView.destroy()
        }
        super.onDestroy()
    }

    private fun safeAppUrl(value: String?): String? {
        if (value.isNullOrBlank()) return null
        return runCatching {
            val uri = Uri.parse(value).let { parsed ->
                if (parsed.isRelative) Uri.parse(BuildConfig.APP_BASE_URL).buildUpon().encodedPath(parsed.encodedPath).encodedQuery(parsed.encodedQuery).build()
                else parsed
            }
            if (uri.scheme == "https" && uri.host == Uri.parse(BuildConfig.APP_BASE_URL).host) uri.toString() else null
        }.getOrNull()
    }

    inner class NativeIdentityBridge {
        @JavascriptInterface
        fun setOneSignalUser(externalId: String): Boolean {
            if (BuildConfig.ONESIGNAL_APP_ID.isBlank()) return false
            val safeId = externalId.take(128).filterNot(Char::isISOControl)
            runOnUiThread {
                if (safeId.isBlank()) OneSignal.logout() else OneSignal.login(safeId)
            }
            return true
        }
    }

    companion object {
        const val EXTRA_URL = "com.aarushiinfotech.infinuxnexux.EXTRA_URL"
        private const val REQUEST_NOTIFICATIONS = 901
    }
}
