package app.ftl.betterqwen

import android.Manifest
import android.annotation.SuppressLint
import android.app.DownloadManager
import android.content.ClipData
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Bitmap
import android.net.Uri
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.ActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.UserAgentMetadata
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject
import java.io.File
import java.net.InetAddress

private val CHROME_VERSION = Regex("""\bChrome/(\d+(?:\.\d+)*)""")

private fun deriveUa(ua: String): String =
    ua.replace(Regex(""";\s*wv(?=\))"""), "")
        .replace(Regex("""\bVersion/\d+(?:\.\d+)*\s*"""), "")
        .replace(Regex("""\s+"""), " ")
        .trim()

private fun uaMetadata(ua: String): UserAgentMetadata {
    val b = UserAgentMetadata.Builder().setPlatform("Android").setMobile(true)
    val full = CHROME_VERSION.find(ua)?.groupValues?.get(1)
    if (full != null) {
        val major = full.substringBefore('.')
        val brands = listOf(
            UserAgentMetadata.BrandVersion.Builder().setBrand("Not/A)Brand").setMajorVersion("8").setFullVersion("8.0.0.0").build(),
            UserAgentMetadata.BrandVersion.Builder().setBrand("Chromium").setMajorVersion(major).setFullVersion(full).build(),
            UserAgentMetadata.BrandVersion.Builder().setBrand("Google Chrome").setMajorVersion(major).setFullVersion(full).build()
        )
        b.setFullVersion(full).setBrandVersionList(brands)
    }
    b.setArchitecture("").setBitness(UserAgentMetadata.BITNESS_DEFAULT)
    Regex("""Android\s+(\d+(?:\.\d+)*)""").find(ua)?.groupValues?.get(1)?.let { b.setPlatformVersion(it) }
    Regex("""Android\s+[\d.]+;\s*([^;)]+)""").find(ua)?.groupValues?.get(1)?.trim()
        ?.substringBefore(" Build/")?.trim()?.takeIf { it.isNotEmpty() }?.let { b.setModel(it) }
    return b.build()
}

class MainActivity : AppCompatActivity() {

    private lateinit var root: FrameLayout
    private lateinit var web: WebView
    private lateinit var bridge: Bridge
    private var script = ""
    private var docStart = false
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var permRequest: PermissionRequest? = null
    private var captureFile: File? = null
    private var cameraOk: (() -> Unit)? = null
    private var cameraFail: (() -> Unit)? = null
    private var lastUrl = HOME
    private var rendererGone = false

    private fun pickEnd(ok: Boolean) {
        web.evaluateJavascript("(function(){try{window.__bqPickEnd&&window.__bqPickEnd($ok)}catch(e){}})()", null)
    }

    private fun pickedUris(r: ActivityResult): Array<Uri>? {
        if (r.resultCode != RESULT_OK) return null
        val d = r.data ?: return null
        val out = ArrayList<Uri>()
        val clip = d.clipData
        if (clip != null) {
            for (i in 0 until clip.itemCount) {
                clip.getItemAt(i).uri?.let { out.add(it) }
            }
        }
        if (out.isEmpty()) d.data?.let { out.add(it) }
        val list = out.distinct()
        return if (list.isEmpty()) null else list.toTypedArray()
    }

    private val chooser = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
        val cb = fileCallback
        fileCallback = null
        val uris = pickedUris(r)
        cb?.onReceiveValue(uris)
        pickEnd(uris != null)
    }

    private val folderPicker = registerForActivityResult(ActivityResultContracts.OpenDocumentTree()) { uri ->
        if (uri == null) bridge.folderCancelled() else bridge.scanTree(uri)
    }

    private val capture = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
        val f = captureFile
        captureFile = null
        var result: Array<Uri>? = null
        if (r.resultCode == RESULT_OK) {
            if (f != null && f.length() > 0) {
                result = arrayOf(FileProvider.getUriForFile(this, "$packageName.files", f))
            } else {
                val d = r.data?.data
                if (d != null) result = arrayOf(d)
            }
        }
        fileCallback?.onReceiveValue(result)
        fileCallback = null
        pickEnd(result != null)
    }

    private val webPermission = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        val req = permRequest
        permRequest = null
        if (req != null) grantWeb(req)
    }

    private val camPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        val ok = cameraOk
        val fail = cameraFail
        cameraOk = null
        cameraFail = null
        if (granted) ok?.invoke() else fail?.invoke()
    }

    private fun has(p: String) = ContextCompat.checkSelfPermission(this, p) == PackageManager.PERMISSION_GRANTED

    private fun grantWeb(req: PermissionRequest) {
        val ok = ArrayList<String>()
        for (r in req.resources) {
            val p = when (r) {
                PermissionRequest.RESOURCE_AUDIO_CAPTURE -> Manifest.permission.RECORD_AUDIO
                PermissionRequest.RESOURCE_VIDEO_CAPTURE -> Manifest.permission.CAMERA
                else -> null
            }
            if (p != null && has(p)) ok.add(r)
        }
        if (ok.isEmpty()) req.deny() else req.grant(ok.toTypedArray())
    }

    private fun withCamera(ok: () -> Unit, fail: () -> Unit) {
        if (has(Manifest.permission.CAMERA)) {
            ok()
        } else {
            cameraOk = ok
            cameraFail = fail
            camPermission.launch(Manifest.permission.CAMERA)
        }
    }

    private fun launchCapture(video: Boolean): Boolean {
        return try {
            val dir = File(cacheDir, "captures")
            dir.mkdirs()
            val cutoff = System.currentTimeMillis() - 24L * 3600L * 1000L
            dir.listFiles()?.forEach { if (it.lastModified() < cutoff) it.delete() }
            val f = File(dir, (if (video) "VID_" else "IMG_") + System.currentTimeMillis() + (if (video) ".mp4" else ".jpg"))
            val u = FileProvider.getUriForFile(this, "$packageName.files", f)
            captureFile = f
            val i = Intent(if (video) MediaStore.ACTION_VIDEO_CAPTURE else MediaStore.ACTION_IMAGE_CAPTURE)
            i.putExtra(MediaStore.EXTRA_OUTPUT, u)
            i.clipData = ClipData.newRawUri("", u)
            i.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
            capture.launch(i)
            true
        } catch (e: Exception) {
            captureFile = null
            false
        }
    }

    private fun launchPicker(p: WebChromeClient.FileChooserParams) {
        try {
            val i = p.createIntent()
            i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
            chooser.launch(i)
        } catch (e: Exception) {
            fileCallback?.onReceiveValue(null)
            fileCallback = null
            pickEnd(false)
        }
    }

    fun launchFolderPicker() {
        folderPicker.launch(null)
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)

        root = FrameLayout(this)
        root.setBackgroundColor(ContextCompat.getColor(this, R.color.bg))
        web = WebView(this)
        root.addView(web, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        setContentView(root)

        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val b = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or
                    WindowInsetsCompat.Type.displayCutout() or
                    WindowInsetsCompat.Type.ime()
            )
            v.setPadding(b.left, b.top, b.right, b.bottom)
            WindowInsetsCompat.CONSUMED
        }

        Thread {
            for (h in arrayOf("chat.qwen.ai", "assets.alicdn.com", "auth.qwen.ai")) {
                try {
                    InetAddress.getByName(h)
                } catch (e: Exception) {
                }
            }
        }.start()

        bridge = Bridge(this, web)
        script = assets.open("bq.js").bufferedReader().use { it.readText() }.replace("__BQ_TOKEN__", bridge.token)

        val s = web.settings
        s.javaScriptEnabled = true
        s.domStorageEnabled = true
        s.mediaPlaybackRequiresUserGesture = false
        s.allowFileAccess = false
        s.allowContentAccess = false
        s.setSupportMultipleWindows(false)
        s.setSupportZoom(false)
        s.builtInZoomControls = false
        s.safeBrowsingEnabled = false
        web.setBackgroundColor(ContextCompat.getColor(this, R.color.bg))
        val ua = deriveUa(s.userAgentString)
        s.userAgentString = ua
        if (WebViewFeature.isFeatureSupported(WebViewFeature.REQUESTED_WITH_HEADER_ALLOW_LIST)) {
            WebSettingsCompat.setRequestedWithHeaderOriginAllowList(s, emptySet<String>())
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.USER_AGENT_METADATA)) {
            WebSettingsCompat.setUserAgentMetadata(s, uaMetadata(ua))
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) {
            WebSettingsCompat.setAlgorithmicDarkeningAllowed(s, false)
        }

        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true)

        web.addJavascriptInterface(bridge, "BQNative")

        docStart = WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)
        if (docStart) {
            WebViewCompat.addDocumentStartJavaScript(web, script, setOf("https://chat.qwen.ai"))
        }

        web.webViewClient = object : WebViewClient() {
            override fun doUpdateVisitedHistory(view: WebView?, url: String?, isReload: Boolean) {
                if (url != null && url.startsWith(HOME)) lastUrl = url
            }

            override fun onRenderProcessGone(view: WebView?, detail: RenderProcessGoneDetail?): Boolean {
                rendererGone = true
                root.removeView(web)
                web.destroy()
                recreate()
                return true
            }

            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val u = request?.url ?: return false
                val scheme = u.scheme ?: ""
                if ((scheme == "https" || scheme == "http") && allowedHost(u.host)) return false
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, u))
                } catch (e: Exception) {
                }
                return true
            }

            override fun shouldInterceptRequest(view: WebView?, request: WebResourceRequest?): WebResourceResponse? {
                if (request == null) return null
                return bridge.intercept(request)
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                if (!docStart && url != null && url.startsWith("https://chat.qwen.ai")) {
                    view?.evaluateJavascript(script, null)
                }
            }
        }

        web.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView?,
                callback: ValueCallback<Array<Uri>>?,
                params: WebChromeClient.FileChooserParams?
            ): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = callback
                if (params == null) {
                    fileCallback = null
                    callback?.onReceiveValue(null)
                    return true
                }
                if (params.isCaptureEnabled) {
                    val types = params.acceptTypes.filter { it.isNotBlank() }
                    val video = types.isNotEmpty() && types.all { it.startsWith("video/") }
                    withCamera(
                        { if (!launchCapture(video)) launchPicker(params) },
                        { launchPicker(params) }
                    )
                } else {
                    launchPicker(params)
                }
                return true
            }

            override fun onPermissionRequest(request: PermissionRequest?) {
                if (request == null) return
                val need = ArrayList<String>()
                for (r in request.resources) {
                    val p = when (r) {
                        PermissionRequest.RESOURCE_AUDIO_CAPTURE -> Manifest.permission.RECORD_AUDIO
                        PermissionRequest.RESOURCE_VIDEO_CAPTURE -> Manifest.permission.CAMERA
                        else -> null
                    }
                    if (p != null && !has(p)) need.add(p)
                }
                if (need.isEmpty()) {
                    grantWeb(request)
                } else {
                    permRequest?.deny()
                    permRequest = request
                    webPermission.launch(need.toTypedArray())
                }
            }
        }

        web.setDownloadListener { url, userAgent, contentDisposition, mime, _ ->
            val name = URLUtil.guessFileName(url, contentDisposition, mime)
            if (url.startsWith("blob:") || url.startsWith("data:")) {
                val type = mime ?: "application/octet-stream"
                web.evaluateJavascript(
                    "(async()=>{try{const b=await (await fetch(${JSONObject.quote(url)})).blob();" +
                        "const f=new FileReader();f.onload=()=>BQNative.saveFile(${JSONObject.quote(name)}," +
                        "b.type||${JSONObject.quote(type)},String(f.result).split(',')[1]);f.readAsDataURL(b);}catch(e){}})()",
                    null
                )
            } else {
                try {
                    val req = DownloadManager.Request(Uri.parse(url))
                    req.setMimeType(mime)
                    req.addRequestHeader("Cookie", CookieManager.getInstance().getCookie(url) ?: "")
                    req.addRequestHeader("User-Agent", userAgent)
                    req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                    req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name)
                    (getSystemService(DOWNLOAD_SERVICE) as DownloadManager).enqueue(req)
                    bridge.toast("Downloading $name")
                } catch (e: Exception) {
                    bridge.toast("Download failed: ${e.message}")
                }
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                web.evaluateJavascript(
                    "(function(){try{return !!(window.__bqBack&&window.__bqBack())}catch(e){return false}})()"
                ) { r ->
                    if (r != "true") {
                        if (web.canGoBack()) web.goBack() else moveTaskToBack(true)
                    }
                }
            }
        })

        if (savedInstanceState != null) lastUrl = savedInstanceState.getString(STATE_URL) ?: HOME
        if (savedInstanceState == null || web.restoreState(savedInstanceState) == null) {
            web.loadUrl(lastUrl)
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        if (!rendererGone) web.saveState(outState)
        outState.putString(STATE_URL, lastUrl)
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        enableEdgeToEdge()
        root.setBackgroundColor(ContextCompat.getColor(this, R.color.bg))
    }

    override fun onPause() {
        super.onPause()
        CookieManager.getInstance().flush()
        if (!rendererGone) web.onPause()
    }

    override fun onResume() {
        super.onResume()
        if (!rendererGone) web.onResume()
    }

    override fun onDestroy() {
        if (!rendererGone) {
            root.removeView(web)
            web.destroy()
        }
        super.onDestroy()
    }

    private fun allowedHost(h: String?): Boolean {
        if (h == null) return false
        return ALLOWED.any { h == it || h.endsWith(".$it") }
    }

    companion object {
        private const val HOME = "https://chat.qwen.ai/"
        private const val STATE_URL = "url"
        private val ALLOWED = listOf(
            "qwen.ai", "qwenlm.ai", "aliyun.com", "alibabacloud.com", "alibaba.com",
            "google.com", "gstatic.com", "github.com", "apple.com", "microsoft.com", "live.com"
        )
    }
}
