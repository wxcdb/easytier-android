package com.kkrainbow.easytier

import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import java.util.Locale

class MainActivity : TauriActivity() {
    private var darkMode = false
    private var safeTop = 0
    private var safeBottom = 0
    private var imeBottom = 0
    private var backPending = false
    private val mainHandler = Handler(Looper.getMainLooper())
    private val themePoll = object : Runnable {
        override fun run() {
            syncWebView()
            mainHandler.postDelayed(this, 600)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        darkMode = isNightMode(resources.configuration)
        setupEdgeToEdge()
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                handleBack()
            }
        })
        initService()
        val content = findViewById<View>(android.R.id.content)
        content?.postDelayed({ syncWebView() }, 400)
        content?.postDelayed({ syncWebView() }, 1200)
    }

    private fun setupEdgeToEdge() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.isStatusBarContrastEnforced = false
            window.isNavigationBarContrastEnforced = false
        }
        applyBarStyle()
        val content = findViewById<View>(android.R.id.content) ?: return
        content.setBackgroundColor(backgroundColor())
        ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            safeTop = bars.top
            imeBottom = ime.bottom
            safeBottom = if (imeBottom > 0) 0 else bars.bottom
            applyImePadding(view)
            syncWebView()
            WindowInsetsCompat.CONSUMED
        }
        ViewCompat.requestApplyInsets(content)
    }

    private fun applyImePadding(content: View) {
        val web = findWebView(content) ?: return
        // The web UI consumes the IME height via the --kb CSS variable so bottom
        // sheets and fixed layouts stay above the keyboard. Native padding does
        // not shrink WebView's CSS viewport and would only double-offset.
        if (web.paddingBottom != 0) {
            web.setPadding(web.paddingLeft, web.paddingTop, web.paddingRight, 0)
        }
    }

    private fun syncWebView() {
        val content = findViewById<View>(android.R.id.content) ?: return
        val web = findWebView(content) ?: return
        applyImePadding(content)
        injectSafeArea(web)
        detectThemeFromWebView(web)
    }

    private fun handleBack() {
        if (backPending) return
        val content = findViewById<View>(android.R.id.content)
        val web = content?.let { findWebView(it) }
        if (web == null) {
            moveTaskToBack(true)
            return
        }
        backPending = true
        web.evaluateJavascript("(window.__etBack&&window.__etBack())?1:0") { value ->
            backPending = false
            if (value != "1") {
                moveTaskToBack(true)
            }
        }
    }

    private fun refreshThemeFromWebView() {
        val content = findViewById<View>(android.R.id.content) ?: return
        val web = findWebView(content) ?: return
        detectThemeFromWebView(web)
    }

    private fun injectSafeArea(web: WebView) {
        val density = resources.displayMetrics.density
        val top = safeTop / density
        val bottom = safeBottom / density
        val kb = imeBottom / density
        val js = "(function(){var r=document.documentElement;if(!r)return;" +
            "r.style.setProperty('--sat','" + String.format(Locale.US, "%.2f", top) + "px');" +
            "r.style.setProperty('--sab','" + String.format(Locale.US, "%.2f", bottom) + "px');" +
            "r.style.setProperty('--kb','" + String.format(Locale.US, "%.2f", kb) + "px');" +
            "})();"
        web.evaluateJavascript(js, null)
    }

    private fun detectThemeFromWebView(web: WebView) {
        web.evaluateJavascript(
            "(function(){var d=document.documentElement;if(d&&d.dataset&&d.dataset.theme){return d.dataset.theme==='dark'?'1':'0'}" +
                "return (window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches)?'1':'0'})()"
        ) { value ->
            if (value != null && value != "null" && value != "undefined") {
                val webDark = value.contains("1")
                if (webDark != darkMode) {
                    darkMode = webDark
                    applyBarStyle()
                    findViewById<View>(android.R.id.content)?.setBackgroundColor(backgroundColor())
                }
            }
        }
    }

    private fun findWebView(view: View): WebView? {
        if (view is WebView) return view
        if (view is ViewGroup) {
            for (i in 0 until view.childCount) {
                val found = findWebView(view.getChildAt(i))
                if (found != null) return found
            }
        }
        return null
    }

    private fun isNightMode(config: Configuration): Boolean =
        (config.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES

    private fun backgroundColor(): Int =
        if (darkMode) Color.BLACK else Color.parseColor("#F2F2F7")

    private fun applyBarStyle() {
        window.statusBarColor = Color.TRANSPARENT
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.navigationBarColor = Color.TRANSPARENT
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            window.navigationBarColor = backgroundColor()
        }
        val controller = WindowInsetsControllerCompat(window, window.decorView)
        controller.isAppearanceLightStatusBars = !darkMode
        controller.isAppearanceLightNavigationBars = !darkMode
    }

    override fun onResume() {
        super.onResume()
        window.decorView.postDelayed({ syncWebView() }, 250)
        mainHandler.removeCallbacks(themePoll)
        mainHandler.postDelayed(themePoll, 400)
    }

    override fun onPause() {
        super.onPause()
        mainHandler.removeCallbacks(themePoll)
    }

    override fun onDestroy() {
        mainHandler.removeCallbacks(themePoll)
        super.onDestroy()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) {
            window.decorView.postDelayed({ syncWebView() }, 150)
        }
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        darkMode = isNightMode(newConfig)
        applyBarStyle()
        val content = findViewById<View>(android.R.id.content)
        content?.setBackgroundColor(backgroundColor())
        content?.post { syncWebView() }
    }

    private fun initService() {
        val serviceIntent = Intent(this, MainForegroundService::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startForegroundService(serviceIntent)
        } else {
            startService(serviceIntent)
        }
    }
}