package hestia.app

import android.content.Intent
import android.graphics.BitmapFactory
import android.os.SystemClock
import android.util.Base64
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.net.InetAddress
import java.net.ServerSocket
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

/** On a real Android: what the page asks of the browser, with a make-believe archive that only turns its pages for a real keyboard. */
@RunWith(AndroidJUnit4::class)
class BrowserTest {
    private val tools = InstrumentationRegistry.getInstrumentation()
    private val server = ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"))
    private val site = "http://localhost:${server.localPort}"
    private val archive = "http://127.0.0.1:${server.localPort}"
    private lateinit var app: MainActivity

    private val hestia = """<!doctype html><meta name="viewport" content="width=device-width"><title>Hestia</title><script>
        let last = 0; const waiting = {}; window.events = []; window.done = {};
        if (window.hestiaPort) hestiaPort.onmessage = (e) => { const m = JSON.parse(e.data); if (m.event) events.push(m.event); else done[m.id] = m; };
        window.ask = (method, args) => { hestiaPort.postMessage(JSON.stringify({ id: ++last, method, args })); return last; };
        </script>"""

    private fun register(page: String) = """<!doctype html><title>Registre</title><body style="background:#c00"><input id="n" value="$page"> / 24 <a id="new" target="_blank" href="/autre">x</a><script>
        document.title += ' ' + typeof window.hestiaPort;
        document.getElementById('n').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.isTrusted) location.href = '/vue?page=' + e.target.value; });</script>"""

    @Before
    fun open() {
        thread(isDaemon = true) {
            while (!server.isClosed) runCatching {
                val socket = server.accept()
                thread(isDaemon = true) {
                    socket.use {
                        val lines = it.getInputStream().bufferedReader()
                        val path = lines.readLine()?.split(' ')?.getOrNull(1) ?: return@use
                        while (!lines.readLine().isNullOrEmpty()) Unit
                        val body = (if (path.startsWith("/Hestia") || path.startsWith("/Alvea")) hestia else register(path.substringAfter("page=", "1"))).toByteArray()
                        it.getOutputStream().apply {
                            write("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nX-Frame-Options: DENY\r\nContent-Length: ${body.size}\r\nConnection: close\r\n\r\n".toByteArray())
                            write(body)
                            flush()
                        }
                    }
                }
            }
        }
        tools.targetContext.getSharedPreferences("hestia", 0).edit().clear().commit()
        app = tools.startActivitySync(Intent(tools.targetContext, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK).putExtra("site", site)) as MainActivity
    }

    @After
    fun close() {
        tools.runOnMainSync { app.finish() }
        server.close()
    }

    private fun js(script: String): Any? {
        val out = ArrayBlockingQueue<String>(1)
        tools.runOnMainSync { app.home.evaluateJavascript(script) { out.put(it) } }
        val text = out.poll(20, TimeUnit.SECONDS)
        return if (text == null || text == "null") null else JSONArray("[$text]").get(0)
    }

    private fun <T : Any> until(what: String, look: () -> T?): T {
        val end = SystemClock.uptimeMillis() + 40_000
        while (SystemClock.uptimeMillis() < end) {
            look()?.let { return it }
            SystemClock.sleep(250)
        }
        throw AssertionError(what)
    }

    private fun ask(method: String, args: String): JSONObject {
        val id = js("ask('$method', $args)")
        val said = until("no answer to $method") { js("JSON.stringify(done[$id] ?? null)")?.toString()?.takeIf { it != "null" } }
        return JSONObject(said)
    }

    private fun tabAt(end: String) = until("no tab at $end") {
        val all = JSONArray(js("JSON.stringify(events)").toString())
        (0 until all.length()).map { all.getJSONObject(it) }.lastOrNull { it.optString("url").endsWith(end) && !it.optBoolean("loading") }
    }

    @Test
    fun aRegisterIsReadInTheApp() {
        // The first page asks where the trees are, once.
        until("the first page does not open") { js("document.querySelector('a[href=\"hestia-start:hestia\"]')?.textContent") }
        js("document.querySelector('a[href=\"hestia-start:hestia\"]').click()")
        until("the app's page does not open") { js("typeof ask === 'function' && location.pathname === '/Hestia/' && typeof hestiaPort === 'object' ? 1 : null") }

        ask("open", "{ tab: 'a', url: '$archive/vue?page=3' }")
        val tab = tabAt("page=3")
        assertEquals("the archive sees the app", "Registre undefined", until("no title") { tabAt("page=3").getString("title").takeIf { it.contains(' ') } })
        assertEquals("a", tab.getString("tab"))
        ask("place", "{ tabs: [{ tab: 'a', x: 10, y: 60, w: 200, h: 300 }] }")
        assertEquals("3", ask("run", "{ tab: 'a', script: 'document.getElementById(\"n\").value' }").getString("result"))

        // What is seen of it, and nothing else.
        SystemClock.sleep(1500)
        val picture = ask("look", "{ tab: 'a' }").getString("result")
        val bytes = Base64.decode(picture.substringAfter(','), Base64.DEFAULT)
        val seen = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        assertNotNull(seen)
        val density = app.resources.displayMetrics.density
        assertEquals(200 * density, seen.width.toFloat(), 2f)
        assertEquals("the picture is not of the archive", 0xFFCC0000.toInt(), seen.getPixel(seen.width / 2, seen.height - 8))

        // Its page is turned from the app.
        ask("run", "{ tab: 'a', script: '(() => { const n = document.getElementById(\"n\"); n.focus(); n.select(); return { type: \"7\" }; })()' }")
        ask("type", "{ tab: 'a', text: '7' }")
        tabAt("page=7")

        // Another window is another tab of the app: when a hand asks for it, here with Enter on the link.
        ask("run", "{ tab: 'a', script: 'document.getElementById(\"new\").focus()' }")
        ask("type", "{ tab: 'a', text: '' }")
        val asked = until("the link is lost") {
            val all = JSONArray(js("JSON.stringify(events.filter((e) => e.kind === 'popup'))").toString())
            if (all.length() > 0) all.getJSONObject(0) else null
        }
        assertEquals("$archive/autre", asked.getString("url"))
        assertTrue(ask("open", "{ tab: 'b', url: 'file:///etc/hosts' }").has("error"))
        assertEquals("[\"a\"]", ask("tabs", "{}").getJSONArray("result").toString())

        // Found again when the app is opened again.
        assertEquals("Hestia", tools.targetContext.getSharedPreferences("hestia", 0).getString("place", null))
    }
}
