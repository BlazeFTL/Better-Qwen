package app.ftl.betterqwen

import android.content.ContentValues
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.widget.Toast
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.URL
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

class Bridge(private val activity: MainActivity, private val web: WebView) {

    val token: String = UUID.randomUUID().toString().replace("-", "")

    private val files = ConcurrentHashMap<Int, Uri>()
    private val ids = AtomicInteger(0)

    @JavascriptInterface
    fun pickFolder() {
        activity.runOnUiThread { activity.launchFolderPicker() }
    }

    @JavascriptInterface
    fun saveFile(name: String, mime: String, b64: String) {
        Thread {
            try {
                val bytes = Base64.decode(b64, Base64.DEFAULT)
                val safe = name.replace(Regex("[/\\\\:*?\"<>|]"), "_").ifBlank { "download" }
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, safe)
                    put(MediaStore.Downloads.MIME_TYPE, mime)
                    put(MediaStore.Downloads.IS_PENDING, 1)
                }
                val resolver = activity.contentResolver
                val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                    ?: throw IOException("Could not create file")
                resolver.openOutputStream(uri)?.use { it.write(bytes) }
                values.clear()
                values.put(MediaStore.Downloads.IS_PENDING, 0)
                resolver.update(uri, values, null, null)
                toast("Saved to Downloads: $safe")
            } catch (e: Exception) {
                toast("Save failed: ${e.message}")
            }
        }.start()
    }

    @JavascriptInterface
    fun notify(msg: String) {
        toast(msg)
    }

    fun describe(uris: List<Uri>): String {
        val out = JSONArray()
        val resolver = activity.contentResolver
        for (u in uris) {
            var name = "file"
            var size = -1L
            try {
                resolver.query(u, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c ->
                    if (c.moveToFirst()) {
                        c.getString(0)?.let { name = it }
                        if (!c.isNull(1)) size = c.getLong(1)
                    }
                }
            } catch (e: Exception) {
            }
            val type = try {
                resolver.getType(u) ?: ""
            } catch (e: Exception) {
                ""
            }
            val n = ids.incrementAndGet()
            files[n] = u
            out.put(JSONObject().put("id", n).put("name", name).put("type", type).put("size", size))
        }
        return out.toString()
    }

    fun toast(msg: String) {
        activity.runOnUiThread { Toast.makeText(activity, msg, Toast.LENGTH_SHORT).show() }
    }

    private fun js(code: String) {
        activity.runOnUiThread { web.evaluateJavascript(code, null) }
    }

    fun folderCancelled() {
        js("window.__bqFolder && window.__bqFolder(null)")
    }

    fun scanTree(tree: Uri) {
        Thread {
            val out = JSONArray()
            var rootName = "folder"
            try {
                val resolver = activity.contentResolver
                val rootId = DocumentsContract.getTreeDocumentId(tree)
                val rootUri = DocumentsContract.buildDocumentUriUsingTree(tree, rootId)
                resolver.query(
                    rootUri,
                    arrayOf(DocumentsContract.Document.COLUMN_DISPLAY_NAME),
                    null, null, null
                )?.use { c ->
                    if (c.moveToFirst()) rootName = c.getString(0) ?: rootName
                }
                files.clear()
                val stack = mutableListOf(Pair(rootId, ""))
                while (stack.isNotEmpty() && out.length() < MAX_ENTRIES) {
                    val (docId, rel) = stack.removeAt(stack.size - 1)
                    val children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, docId)
                    resolver.query(
                        children,
                        arrayOf(
                            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                            DocumentsContract.Document.COLUMN_MIME_TYPE,
                            DocumentsContract.Document.COLUMN_SIZE
                        ),
                        null, null, null
                    )?.use { c ->
                        while (c.moveToNext()) {
                            val id = c.getString(0) ?: continue
                            val name = c.getString(1) ?: continue
                            val mime = c.getString(2) ?: ""
                            val size = if (c.isNull(3)) 0L else c.getLong(3)
                            val path = if (rel.isEmpty()) name else "$rel/$name"
                            if (mime == DocumentsContract.Document.MIME_TYPE_DIR) {
                                if (name !in SKIP_DIRS) stack.add(Pair(id, path))
                            } else if (out.length() < MAX_ENTRIES) {
                                val n = ids.incrementAndGet()
                                files[n] = DocumentsContract.buildDocumentUriUsingTree(tree, id)
                                out.put(JSONObject().put("id", n).put("path", path).put("size", size))
                            }
                        }
                    }
                }
            } catch (e: Exception) {
                toast("Folder scan failed: ${e.message}")
            }
            val json = JSONObject().put("name", rootName).put("files", out).toString()
            js("window.__bqFolder && window.__bqFolder($json)")
        }.start()
    }

    private val cache = AssetCache(activity.applicationContext)

    fun intercept(req: WebResourceRequest): WebResourceResponse? {
        val u = req.url
        if (u.host == "chat.qwen.ai") {
            val p = u.path ?: ""
            if (p.startsWith("/__bq/")) {
                if (req.method != "GET" || u.getQueryParameter("t") != token) return deny()
                return when (p) {
                    "/__bq/fetch" -> proxy(u)
                    "/__bq/file" -> localFile(u)
                    else -> deny()
                }
            }
        }
        if (!req.isForMainFrame && Blocklist.blocked(u)) return blocked()
        return cache.serve(req)
    }

    private fun empty(): InputStream = ByteArrayInputStream(ByteArray(0))

    private fun blocked(): WebResourceResponse =
        WebResourceResponse("text/plain", "utf-8", 403, "Blocked", mapOf("Cache-Control" to "no-store"), empty())

    private fun deny(): WebResourceResponse =
        WebResourceResponse("text/plain", "utf-8", 403, "Forbidden", emptyMap(), empty())

    private fun failure(msg: String): WebResourceResponse =
        WebResourceResponse(
            "application/octet-stream", null, 200, "OK",
            mapOf("X-BQ-Error" to Uri.encode(msg), "Cache-Control" to "no-store"),
            empty()
        )

    private fun localFile(u: Uri): WebResourceResponse {
        val id = u.getQueryParameter("id")?.toIntOrNull() ?: return deny()
        val uri = files[id] ?: return deny()
        val stream: InputStream? = try {
            activity.contentResolver.openInputStream(uri)
        } catch (e: Exception) {
            null
        }
        if (stream == null) return deny()
        return WebResourceResponse(
            "application/octet-stream", null, 200, "OK",
            mapOf("Cache-Control" to "no-store"), stream
        )
    }

    private fun allowedUrl(s: String): Boolean {
        return try {
            val url = URL(s)
            if (url.protocol != "http" && url.protocol != "https") return false
            val host = url.host.lowercase()
            if (host.isEmpty() || host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".localhost")) {
                return false
            }
            val addrs = InetAddress.getAllByName(host)
            addrs.none { it.isAnyLocalAddress || it.isLoopbackAddress || it.isLinkLocalAddress || it.isSiteLocalAddress }
        } catch (e: Exception) {
            false
        }
    }

    private fun proxy(u: Uri): WebResourceResponse {
        val target = u.getQueryParameter("u") ?: return failure("Missing URL.")
        val max = u.getQueryParameter("max")?.toLongOrNull() ?: 60_000_000L
        val timeout = u.getQueryParameter("to")?.toIntOrNull() ?: 60_000
        val hdrs = try {
            JSONObject(u.getQueryParameter("h") ?: "{}")
        } catch (e: Exception) {
            JSONObject()
        }
        val originHost = try {
            URL(target).host
        } catch (e: Exception) {
            return failure("Invalid URL.")
        }
        var current = target
        try {
            for (hop in 0..8) {
                if (!allowedUrl(current)) return failure("URL not allowed.")
                val conn = URL(current).openConnection() as HttpURLConnection
                conn.instanceFollowRedirects = false
                conn.connectTimeout = 20_000
                conn.readTimeout = timeout
                conn.setRequestProperty("User-Agent", UA)
                conn.setRequestProperty("Accept", "*/*")
                if (URL(current).host == originHost) {
                    val keys = hdrs.keys()
                    while (keys.hasNext()) {
                        val k = keys.next()
                        conn.setRequestProperty(k, hdrs.optString(k))
                    }
                }
                val code = conn.responseCode
                if (code in 300..399 && code != 304) {
                    val loc = conn.getHeaderField("Location")
                    conn.disconnect()
                    if (loc == null) return failure("Bad redirect.")
                    current = URL(URL(current), loc).toString()
                    continue
                }
                if (conn.contentLengthLong > max) {
                    conn.disconnect()
                    return failure("Response too large.")
                }
                val stream: InputStream = (if (code >= 400) conn.errorStream else conn.inputStream) ?: empty()
                val headers = mapOf(
                    "X-BQ-Status" to code.toString(),
                    "X-BQ-Url" to Uri.encode(current),
                    "X-BQ-Type" to (conn.contentType ?: ""),
                    "Cache-Control" to "no-store"
                )
                return WebResourceResponse(
                    "application/octet-stream", null, 200, "OK", headers, LimitedStream(stream, max)
                )
            }
            return failure("Too many redirects.")
        } catch (e: Exception) {
            return failure(e.message ?: "Network error.")
        }
    }

    private class LimitedStream(private val src: InputStream, private var left: Long) : InputStream() {
        override fun read(): Int {
            if (left <= 0) {
                if (src.read() >= 0) throw IOException("Response too large.")
                return -1
            }
            val b = src.read()
            if (b >= 0) left--
            return b
        }

        override fun read(b: ByteArray, off: Int, len: Int): Int {
            if (left <= 0) {
                if (src.read() >= 0) throw IOException("Response too large.")
                return -1
            }
            val n = src.read(b, off, minOf(len.toLong(), left).toInt())
            if (n > 0) left -= n
            return n
        }

        override fun close() {
            src.close()
        }
    }

    companion object {
        private const val MAX_ENTRIES = 20_000
        private const val UA =
            "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36"
        private val SKIP_DIRS = setOf(
            "node_modules", ".git", ".idea", ".vscode", ".vs", "dist", "build", "out", "target", "bin", "obj",
            "__pycache__", ".next", ".nuxt", ".gradle", ".venv", "venv", "vendor", "Pods", ".cache", "coverage", ".dart_tool"
        )
    }
}
