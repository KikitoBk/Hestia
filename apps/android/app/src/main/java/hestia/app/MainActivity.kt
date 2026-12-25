package hestia.app

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.Message
import android.util.Base64
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import androidx.core.content.edit
import androidx.core.net.toUri
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject

/**
 * Hestia as an app: the same page as on the web, and a browser to read the
 * archives in. The page comes from the site, so it is always up to date.
 */
class MainActivity : Activity() {
    lateinit var home: WebView
        private set
    private lateinit var room: FrameLayout
    private lateinit var browser: Browser

    /** The frame that drives the browser: Hestia's, alone or inside Alvéa. */
    private var owner: JavaScriptReplyProxy? = null
    private var choosing: ValueCallback<Array<Uri>>? = null
    private var saving: ByteArray? = null
    private var site = BuildConfig.SITE
    private val kept by lazy { getSharedPreferences("hestia", MODE_PRIVATE) }

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        // Tests put a site of their own in its place.
        if (BuildConfig.DEBUG) site = intent.getStringExtra("site") ?: site
        WindowCompat.setDecorFitsSystemWindows(window, false)
        room = FrameLayout(this)
        setContentView(room)
        ViewCompat.setOnApplyWindowInsetsListener(room) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }
        WindowCompat.getInsetsController(window, room).isAppearanceLightStatusBars = false
        browser = Browser(this, room) { event -> owner?.let { runCatching { it.postMessage(JSONObject().put("event", event).toString()) } } }
        openHome()
        if (android.os.Build.VERSION.SDK_INT >= 33) onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, OnBackInvokedCallback(::back))
        start(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (intent.action == WHERE) start(intent)
    }

    private fun openHome() {
        home = WebView(this).apply {
            setBackgroundColor(getColor(R.color.night))
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                allowFileAccess = false
                allowContentAccess = false
                setSupportZoom(false)
                setSupportMultipleWindows(true)
            }
            webViewClient = client
            webChromeClient = chrome
        }
        room.addView(home, 0, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        // Only the app's own site gets the browser, in whichever frame Hestia is.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(home, "hestiaPort", setOf(site)) { _, message, _, _, reply ->
                owner = reply
                message.data?.let { answer(JSONObject(it), reply) }
            }
        }
    }

    private fun answer(asked: JSONObject, reply: JavaScriptReplyProxy) {
        val id = asked.getInt("id")
        fun send(result: Any?) {
            val out = JSONObject().put("id", id)
            if (result is Throwable) out.put("error", result.message ?: "failed") else out.put("result", result ?: JSONObject.NULL)
            runCatching { reply.postMessage(out.toString()) }
        }
        try {
            val args = asked.optJSONObject("args") ?: JSONObject()
            if (asked.getString("method") == "save") save(args).also { send(null) } else browser.call(asked.getString("method"), args, ::send)
        } catch (e: Exception) {
            send(e)
        }
    }

    private fun start(from: Intent) {
        if (from.action == WHERE) kept.edit { remove("place") }
        val place = kept.getString("place", null)
        home.loadUrl(if (place == null) START else "$site/$place/")
    }

    private val client = object : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val url = request.url
            if (url.scheme == "hestia-start") {
                // The buttons of the first page, and of no other.
                if (view.url?.startsWith(START) != true) return true
                when (url.schemeSpecificPart) {
                    "alvea" -> kept.edit { putString("place", "Alvea") }
                    "hestia" -> kept.edit { putString("place", "Hestia") }
                }
                start(Intent())
                return true
            }
            // Signing in goes through GitHub and comes back. The rest opens outside.
            val host = url.host ?: ""
            if (!request.isForMainFrame || host == site.toUri().host || host == "github.com" || host.endsWith(".supabase.co")) return false
            outside(url)
            return true
        }

        // Another page took the place of the one that showed them.
        override fun onPageStarted(view: WebView, url: String?, favicon: android.graphics.Bitmap?) = browser.hideAll()

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (request.isForMainFrame) view.loadUrl("$START#offline")
        }

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            browser.dropAll()
            room.removeView(view)
            view.destroy()
            owner = null
            openHome()
            start(Intent())
            return true
        }
    }

    private val chrome = object : WebChromeClient() {
        override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, result: Message): Boolean {
            catchWindow(this@MainActivity, result) { if (isWeb(it)) outside(it.toUri()) }
            return true
        }

        override fun onShowFileChooser(view: WebView, found: ValueCallback<Array<Uri>>, asked: FileChooserParams): Boolean {
            choosing?.onReceiveValue(null)
            choosing = found
            // Android does not know what a .ged is: anything can be picked, the page then checks.
            val intent = Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, asked.mode == FileChooserParams.MODE_OPEN_MULTIPLE)
            return runCatching { startActivityForResult(intent, CHOOSE) }.isSuccess.also { if (!it) choosing = null }
        }
    }

    /** A file made by the page: Android asks where to put it. */
    private fun save(args: JSONObject) {
        saving = Base64.decode(args.getString("data"), Base64.DEFAULT)
        startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(args.optString("type").ifEmpty { "application/octet-stream" }).putExtra(Intent.EXTRA_TITLE, args.getString("name")), SAVE)
    }

    @Deprecated("The replacement needs a library for the same thing")
    override fun onActivityResult(request: Int, result: Int, data: Intent?) {
        if (request == CHOOSE) {
            choosing?.onReceiveValue(if (result == RESULT_OK) data?.clipData?.let { all -> Array(all.itemCount) { all.getItemAt(it).uri } } ?: data?.data?.let { arrayOf(it) } else null)
            choosing = null
        } else if (request == SAVE) {
            val bytes = saving
            saving = null
            val to = data?.data
            if (result == RESULT_OK && to != null && bytes != null) Thread { runCatching { contentResolver.openOutputStream(to)?.use { it.write(bytes) } } }.start()
        }
    }

    private fun back() {
        if (home.canGoBack() && home.url?.startsWith(START) != true) home.goBack() else moveTaskToBack(true)
    }

    /** Before Android 13; since then, the dispatcher calls back(). */
    @android.annotation.SuppressLint("GestureBackNavigation")
    @Deprecated("Before Android 13")
    override fun onBackPressed() = back()

    override fun onDestroy() {
        browser.dropAll()
        home.destroy()
        super.onDestroy()
    }

    companion object {
        private const val START = "file:///android_asset/start.html"
        private const val WHERE = "hestia.app.WHERE"
        private const val CHOOSE = 1
        private const val SAVE = 2
    }
}
