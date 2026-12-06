package app.ftl.betterqwen

import android.content.Context
import android.net.Uri
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

class AssetCache(context: Context) {

    private val dir = File(context.cacheDir, "bq-assets").apply { mkdirs() }

    init {
        Thread { prune() }.start()
    }

    private fun cacheable(u: Uri): Boolean {
        if (u.scheme != "https") return false
        val h = u.host ?: return false
        val p = u.path ?: return false
        return when (h) {
            "assets.alicdn.com" -> QWEN_FE.containsMatchIn(p)
            "at.alicdn.com" -> p.startsWith("/t/a/font_")
            "img.alicdn.com" -> p.startsWith("/imgextra/")
            "g.alicdn.com" -> VERSIONED.containsMatchIn(p) && !p.startsWith("/AWSC/") && !p.startsWith("/aes/")
            else -> false
        }
    }

    fun serve(req: WebResourceRequest): WebResourceResponse? {
        if (req.method != "GET") return null
        val u = req.url
        if (!cacheable(u)) return null
        val hdr = req.requestHeaders ?: emptyMap()
        if (hdr.keys.any { it.equals("Range", true) }) return null
        val url = u.toString()
        val key = key(url)
        val body = File(dir, key)
        val meta = File(dir, "$key.meta")
        val headers = responseHeaders(hdr)
        if (body.isFile && meta.isFile) {
            try {
                val type = meta.readText().trim()
                if (type.isNotEmpty()) {
                    val stream = FileInputStream(body)
                    body.setLastModified(System.currentTimeMillis())
                    return build(type, headers, stream)
                }
            } catch (e: Exception) {
            }
        }
        return fetch(url, hdr, body, meta, key, headers)
    }

    private fun fetch(
        url: String,
        hdr: Map<String, String>,
        body: File,
        meta: File,
        key: String,
        headers: Map<String, String>
    ): WebResourceResponse? {
        val conn = try {
            URL(url).openConnection() as HttpURLConnection
        } catch (e: Exception) {
            return null
        }
        try {
            conn.connectTimeout = 15_000
            conn.readTimeout = 30_000
            for ((k, v) in hdr) {
                if (FORWARD.any { it.equals(k, true) }) conn.setRequestProperty(k, v)
            }
            if (conn.responseCode != 200) {
                conn.disconnect()
                return null
            }
            if (conn.contentLengthLong > MAX_FILE) {
                conn.disconnect()
                return null
            }
            val type = conn.contentType ?: guessType(url)
            val tmp = File(dir, "$key.${System.nanoTime()}.tmp")
            val out: OutputStream? = try {
                FileOutputStream(tmp)
            } catch (e: Exception) {
                null
            }
            val src = conn.inputStream
            val stream: InputStream = if (out == null) {
                src
            } else {
                Tee(src, out, MAX_FILE) { ok ->
                    if (ok) {
                        try {
                            meta.writeText(type)
                            if (!tmp.renameTo(body)) tmp.delete()
                        } catch (e: Exception) {
                            tmp.delete()
                        }
                    } else {
                        tmp.delete()
                    }
                    conn.disconnect()
                }
            }
            return build(type, headers, stream)
        } catch (e: Exception) {
            conn.disconnect()
            return null
        }
    }

    private fun responseHeaders(hdr: Map<String, String>): Map<String, String> {
        val origin = hdr.entries.firstOrNull { it.key.equals("Origin", true) }?.value
        val out = mutableMapOf(
            "Access-Control-Allow-Origin" to (origin ?: "*"),
            "Cross-Origin-Resource-Policy" to "cross-origin",
            "Timing-Allow-Origin" to "*",
            "Cache-Control" to "public, max-age=31536000, immutable"
        )
        if (origin != null) out["Access-Control-Allow-Credentials"] = "true"
        return out
    }

    private fun build(type: String, headers: Map<String, String>, stream: InputStream): WebResourceResponse {
        val parts = type.split(";")
        val mime = parts[0].trim().ifEmpty { "application/octet-stream" }
        val enc = parts.drop(1)
            .map { it.trim() }
            .firstOrNull { it.startsWith("charset=", true) }
            ?.substringAfter("=")
            ?.trim('"', ' ')
        return WebResourceResponse(mime, enc, 200, "OK", headers, stream)
    }

    private fun guessType(url: String): String {
        val path = url.substringBefore('?').substringBefore('#').lowercase()
        return when (path.substringAfterLast('.', "")) {
            "js", "mjs" -> "text/javascript; charset=utf-8"
            "css" -> "text/css; charset=utf-8"
            "json" -> "application/json; charset=utf-8"
            "woff2" -> "font/woff2"
            "woff" -> "font/woff"
            "ttf" -> "font/ttf"
            "png" -> "image/png"
            "apng" -> "image/apng"
            "jpg", "jpeg" -> "image/jpeg"
            "gif" -> "image/gif"
            "webp" -> "image/webp"
            "svg" -> "image/svg+xml"
            else -> "application/octet-stream"
        }
    }

    private fun key(url: String): String {
        val d = MessageDigest.getInstance("SHA-256").digest(url.toByteArray())
        return d.joinToString("") { "%02x".format(it) }
    }

    private fun prune() {
        try {
            val files = dir.listFiles() ?: return
            val now = System.currentTimeMillis()
            files.filter { it.name.endsWith(".tmp") && now - it.lastModified() > 3_600_000L }.forEach { it.delete() }
            val bodies = files.filter { !it.name.endsWith(".meta") && !it.name.endsWith(".tmp") }
            var total = bodies.sumOf { it.length() }
            if (total <= MAX_TOTAL) return
            for (f in bodies.sortedBy { it.lastModified() }) {
                if (total <= TARGET) break
                total -= f.length()
                f.delete()
                File(dir, f.name + ".meta").delete()
            }
        } catch (e: Exception) {
        }
    }

    private class Tee(
        private val src: InputStream,
        private var out: OutputStream?,
        private var room: Long,
        private val done: (Boolean) -> Unit
    ) : InputStream() {
        private var finished = false

        private fun put(b: ByteArray, off: Int, n: Int) {
            val o = out ?: return
            try {
                room -= n
                if (room < 0) throw IOException("too large")
                o.write(b, off, n)
            } catch (e: Exception) {
                try {
                    o.close()
                } catch (e2: Exception) {
                }
                out = null
            }
        }

        private fun finish(ok: Boolean) {
            if (finished) return
            finished = true
            val o = out
            out = null
            var good = ok && o != null
            try {
                o?.close()
            } catch (e: Exception) {
                good = false
            }
            done(good)
        }

        override fun read(): Int {
            val b = src.read()
            if (b >= 0) put(byteArrayOf(b.toByte()), 0, 1) else finish(true)
            return b
        }

        override fun read(b: ByteArray, off: Int, len: Int): Int {
            val n = src.read(b, off, len)
            if (n > 0) put(b, off, n) else if (n < 0) finish(true)
            return n
        }

        override fun available(): Int = src.available()

        override fun close() {
            try {
                src.close()
            } finally {
                finish(false)
            }
        }
    }

    companion object {
        private val QWEN_FE = Regex("^/g/qwenweb/[^/]+/\\d+\\.\\d+\\.\\d+/")
        private val VERSIONED = Regex("/\\d+\\.\\d+\\.\\d+/")
        private val FORWARD = listOf("User-Agent", "Accept", "Accept-Language", "Referer")
        private const val MAX_FILE = 25L * 1024 * 1024
        private const val MAX_TOTAL = 300L * 1024 * 1024
        private const val TARGET = 220L * 1024 * 1024
    }
}
