package com.macanaliz.app

import android.annotation.SuppressLint
import android.graphics.Color
import android.os.Bundle
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import com.chaquo.python.Python
import com.chaquo.python.android.AndroidPlatform
import java.net.Socket

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private val port = 8765
    private val baseUrl = "http://127.0.0.1:$port"

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#0b120e"))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.cacheMode = WebSettings.LOAD_DEFAULT
            webViewClient = WebViewClient()
            webChromeClient = WebChromeClient()
        }
        setContentView(webView)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    finish()
                }
            }
        })

        // Yükleme ekranı
        webView.loadDataWithBaseURL(
            null,
            """
            <html><body style="margin:0;background:#0b120e;color:#c8f560;font-family:sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;">
              <div style="font-size:42px;font-weight:900;letter-spacing:-2px;">MA</div>
              <div style="margin-top:10px;color:#9eb3a4;font-size:15px;">MacAnaliz başlatılıyor...</div>
            </body></html>
            """.trimIndent(),
            "text/html",
            "UTF-8",
            null
        )

        Thread {
            if (!Python.isStarted()) {
                Python.start(AndroidPlatform(this))
            }
            val py = Python.getInstance()
            val entry = py.getModule("android_entry")
            entry.callAttr("start_server", filesDir.absolutePath, port)

            // Sunucu hazır olana kadar bekle
            val deadline = System.currentTimeMillis() + 10_000L
            while (System.currentTimeMillis() < deadline) {
                try {
                    Socket("127.0.0.1", port).use { break }
                } catch (_: Exception) {
                    Thread.sleep(150)
                }
            }

            runOnUiThread {
                webView.loadUrl(baseUrl)
            }
        }.start()
    }
}
