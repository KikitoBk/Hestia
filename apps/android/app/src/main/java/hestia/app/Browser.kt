package hestia.app

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Rect
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.util.Base64
import android.view.Gravity
import android.view.KeyCharacterMap
import android.view.KeyEvent
import android.view.PixelCopy
import android.view.View
import android.view.inputmethod.InputMethodManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.core.net.toUri
import androidx.webkit.ProfileStore
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream

fun isWeb(url: String?): Boolean = url != null && url.toUri().scheme?.lowercase() in setOf("http", "https")

/** Opens an address outside of the app, in the browser the person has. */
fun Context.outside(url: Uri) {
    runCatching { startActivity(Intent(Intent.ACTION_VIEW, url).addCategory(Intent.CATEGORY_BROWSABLE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
}

/**
 * The sites of the archives, each in its own view over the app's page: the same
 * contract as apps/desktop/src/browser.cjs. They get nothing from the app.
 */
class Browser(private val activity: Activity, private val room: FrameLayout, private val tell: (JSONObject) -> Unit) {
    private class Tab(val web: WebView) {
        var loading = false
        var failed: String? = null
    }

    private val tabs = LinkedHashMap<String, Tab>()
    private val density get() = activity.resources.displayMetrics.density

    fun call(method: String, args: JSONObject, answer: (Any?) -> Unit) {
        when (method) {
            "open" -> open(args.getString("tab"), args.getString("url")).also { answer(null) }
            "tabs" -> {
                tabs.keys.forEach(::state)
                answer(JSONArray(tabs.keys.toList()))
            }
            "close" -> tabs.remove(args.getString("tab"))?.web?.let(::drop).also { answer(null) }
            "place" -> place(args.getJSONArray("tabs")).also { answer(null) }
            "go" -> go(need(args), args.getString("to")).also { answer(null) }
            "look" -> look(need(args).web, answer)
            "type" -> type(need(args).web, args.getString("text")).also { answer(null) }
            "run" -> need(args).web.evaluateJavascript(args.getString("script")) { answer(parse(it)) }
            else -> throw IllegalArgumentException("unknown")
        }
    }

    private fun need(args: JSONObject) = tabs[args.getString("tab")] ?: throw IllegalArgumentException("no such tab")

    private fun drop(web: WebView) {
        room.removeView(web)
        web.destroy()
    }

    fun dropAll() {
        tabs.values.forEach { drop(it.web) }
        tabs.clear()
    }

    fun hideAll() = tabs.values.forEach { it.web.visibility = View.GONE }

    private fun state(id: String) {
        val tab = tabs[id] ?: return
        tell(
            JSONObject()
                .put("kind", "tab").put("tab", id)
                .put("url", tab.web.url ?: "").put("title", tab.web.title ?: "")
                .put("loading", tab.loading)
                .put("back", tab.web.canGoBack()).put("forward", tab.web.canGoForward())
                .put("error", tab.failed ?: JSONObject.NULL),
        )
    }

    private fun popup(id: String, url: String?) {
        if (isWeb(url)) tell(JSONObject().put("kind", "popup").put("tab", id).put("url", url))
    }

    private fun open(id: String, url: String) {
        require(isWeb(url)) { "not a web address" }
        val known = tabs[id]
        // Already there: the page of the app was only opened again.
        if (known != null) {
            if (known.web.url != url) known.web.loadUrl(url)
            return
        }
        val tab = Tab(make(id))
        tabs[id] = tab
        room.addView(tab.web, FrameLayout.LayoutParams(1, 1, Gravity.TOP or Gravity.START))
        tab.web.loadUrl(url)
    }

    private fun make(id: String): WebView = WebView(activity).apply {
        // Their cookies stay among them.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) {
            ProfileStore.getInstance().getOrCreateProfile("archives")
            WebViewCompat.setProfile(this, "archives")
        }
        visibility = View.GONE
        setBackgroundColor(Color.WHITE)
        settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            useWideViewPort = true
            loadWithOverviewMode = true
            builtInZoomControls = true
            displayZoomControls = false
            allowFileAccess = false
            allowContentAccess = false
            setSupportMultipleWindows(true)
        }
        webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = !isWeb(request.url.toString())

            override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
                tabs[id]?.apply { loading = true; failed = null }
                state(id)
            }

            override fun onPageFinished(view: WebView, url: String?) {
                tabs[id]?.loading = false
                state(id)
            }

            override fun doUpdateVisitedHistory(view: WebView, url: String?, isReload: Boolean) = state(id)

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (request.isForMainFrame) tabs[id]?.failed = error.description.toString()
            }

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                val url = tabs.remove(id)?.web?.url
                drop(view)
                tell(JSONObject().put("kind", "tab").put("tab", id).put("url", url ?: "").put("title", "").put("loading", false).put("back", false).put("forward", false).put("error", "gone"))
                return true
            }
        }
        webChromeClient = object : WebChromeClient() {
            override fun onReceivedTitle(view: WebView, title: String?) = state(id)

            /** A page asks for another window: a throwaway one says which address it wanted. */
            override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, result: Message): Boolean {
                catchWindow(activity, result) { popup(id, it) }
                return true
            }
        }
        setDownloadListener { url, _, _, _, _ -> if (isWeb(url)) activity.outside(url.toUri()) }
    }

    /** Which tabs are seen, and where. All the others are hidden, and stay as they are. */
    private fun place(boxes: JSONArray) {
        val seen = (0 until boxes.length()).map { boxes.getJSONObject(it) }.associateBy { it.getString("tab") }
        for ((id, tab) in tabs) {
            val box = seen[id]
            if (box == null) {
                tab.web.visibility = View.GONE
                continue
            }
            fun px(name: String) = Math.round(box.getDouble(name) * density).toInt()
            tab.web.layoutParams = FrameLayout.LayoutParams(px("w"), px("h"), Gravity.TOP or Gravity.START).apply {
                leftMargin = px("x")
                topMargin = px("y")
            }
            tab.web.visibility = View.VISIBLE
        }
    }

    private fun go(tab: Tab, to: String) = when (to) {
        "back" -> tab.web.goBack()
        "forward" -> tab.web.goForward()
        "reload" -> tab.web.reload()
        else -> tab.web.stopLoading()
    }

    /** What is seen of a tab, as a picture. */
    private fun look(web: WebView, answer: (Any?) -> Unit) {
        val at = IntArray(2).also(web::getLocationInWindow)
        val bitmap = Bitmap.createBitmap(web.width, web.height, Bitmap.Config.ARGB_8888)
        PixelCopy.request(activity.window, Rect(at[0], at[1], at[0] + web.width, at[1] + web.height), bitmap, { result ->
            if (result != PixelCopy.SUCCESS) return@request answer(IllegalStateException("not seen"))
            Thread {
                val bytes = ByteArrayOutputStream().also { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }.toByteArray()
                val picture = "data:image/png;base64," + Base64.encodeToString(bytes, Base64.NO_WRAP)
                activity.runOnUiThread { answer(picture) }
            }.start()
        }, Handler(Looper.getMainLooper()))
    }

    /** Types in the field that has the keyboard, then Enter: as a hand would. */
    private fun type(web: WebView, text: String) {
        web.requestFocus()
        KeyCharacterMap.load(KeyCharacterMap.VIRTUAL_KEYBOARD).getEvents(text.take(20).toCharArray())?.forEach(web::dispatchKeyEvent)
        for (action in listOf(KeyEvent.ACTION_DOWN, KeyEvent.ACTION_UP)) web.dispatchKeyEvent(KeyEvent(action, KeyEvent.KEYCODE_ENTER))
        activity.getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(web.windowToken, 0)
    }

    /** What evaluateJavascript gives back is written in JSON, a lone value too. */
    private fun parse(text: String?): Any? = if (text == null || text == "null") null else JSONArray("[$text]").get(0)
}

/** Tells the address a page wanted in a new window, without opening one. */
fun catchWindow(context: Context, result: Message, found: (String) -> Unit) {
    val once = WebView(context)
    once.webViewClient = object : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            found(request.url.toString())
            view.post { view.destroy() }
            return true
        }
    }
    (result.obj as WebView.WebViewTransport).webView = once
    result.sendToTarget()
}
