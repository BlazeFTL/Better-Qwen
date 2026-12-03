package app.ftl.betterqwen

import android.net.Uri

object Blocklist {
    private val hosts = listOf(
        "fourier.taobao.com",
        "adjust.com",
        "adjust.world",
        "googletagmanager.com",
        "google-analytics.com",
        "analytics.google.com",
        "googleadservices.com",
        "doubleclick.net",
        "tdum.alibaba.com",
        "dw-data-channel-sg.ucweb.com",
        "aplus.qwen.ai",
        "ss.qwen.ai",
        "mmstat.com",
        "firebase.googleapis.com",
        "firebaseinstallations.googleapis.com",
        "app-measurement.com"
    )

    private val paths = listOf(
        Pair("g.alicdn.com", "/AWSC/"),
        Pair("g.alicdn.com", "/aes/"),
        Pair("chat.qwen.ai", "/scripts/stat.js")
    )

    fun blocked(u: Uri): Boolean {
        val h = (u.host ?: return false).lowercase()
        if (hosts.any { h == it || h.endsWith(".$it") }) return true
        val p = u.path ?: return false
        return paths.any { h == it.first && p.startsWith(it.second) }
    }
}
