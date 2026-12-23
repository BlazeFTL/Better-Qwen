<div align="center">

<img src="docs/banner.svg" alt="Better Qwen" width="100%">

<br>

[![Release](https://img.shields.io/github/v/release/BlazeFTL/Better-Qwen?style=for-the-badge&logo=github&logoColor=white&color=615CED&label=Release)](https://github.com/BlazeFTL/Better-Qwen/releases/latest)
[![Build](https://img.shields.io/github/actions/workflow/status/BlazeFTL/Better-Qwen/build.yml?style=for-the-badge&logo=githubactions&logoColor=white&label=Build)](https://github.com/BlazeFTL/Better-Qwen/actions/workflows/build.yml)
[![Downloads](https://img.shields.io/github/downloads/BlazeFTL/Better-Qwen/total?style=for-the-badge&logo=android&logoColor=white&color=22C55E&label=Downloads)](https://github.com/BlazeFTL/Better-Qwen/releases)
[![Stars](https://img.shields.io/github/stars/BlazeFTL/Better-Qwen?style=for-the-badge&logo=github&logoColor=white&color=F59E0B)](https://github.com/BlazeFTL/Better-Qwen/stargazers)

![Android 10+](https://img.shields.io/badge/Android-10%2B-3DDC84?style=flat-square&logo=android&logoColor=white)
![Kotlin](https://img.shields.io/badge/Kotlin-7F52FF?style=flat-square&logo=kotlin&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=black)
![WebView](https://img.shields.io/badge/WebView-4285F4?style=flat-square&logo=googlechrome&logoColor=white)
![Gradle](https://img.shields.io/badge/Gradle-9.9-02303A?style=flat-square&logo=gradle&logoColor=white)
![Signed](https://img.shields.io/badge/Signed-stable%20key-615CED?style=flat-square)

<br>

[**Download APK**](https://github.com/BlazeFTL/Better-Qwen/releases/latest) &nbsp;·&nbsp; [Features](#features) &nbsp;·&nbsp; [How it works](#how-it-works) &nbsp;·&nbsp; [Build](#build) &nbsp;·&nbsp; [Notes](#notes)

<br>

<img src="docs/preview.png" alt="Better Qwen screenshots" width="100%">

</div>

<br>

## Highlights

<table>
  <tr>
    <td width="33%" valign="top">
      <h3>Attach anything</h3>
      A <b>+</b> menu in the composer turns folders, repos, web pages and ZIPs into a single file or inline text for Qwen.
    </td>
    <td width="33%" valign="top">
      <h3>Hide anything</h3>
      A built-in <b>element blocker</b> with a live DOM tree, preview and saved rules. Works with the sidebar and sheets open.
    </td>
    <td width="33%" valign="top">
      <h3>Feels native</h3>
      Native tracker blocking, on-disk asset cache, compact chat UI and instant resume from the background.
    </td>
  </tr>
</table>

<br>

## Features

### Attach anything

<table>
  <tr>
    <td valign="top">

The composer **+** menu adds sources that Qwen does not offer by default.

| Action | Result |
| --- | --- |
| **Upload File** | Qwen's own uploader |
| **Upload Folder** | Pick any folder. Text files are bundled into one `.txt` and attached. |
| **GitHub Repo** | Public or private (token). Optional commit history, 1 to 100 commits. |
| **Fetch Web Page** | Readable article converted to markdown |
| **Other** | ZIP, multiple files, GitLab, Codeberg and HuggingFace repos |

Pick **Attach as File** or **Text** to attach a file or insert the content into the message box. Pasted text of 1000+ characters is attached as a `.txt` file automatically.

The native file chooser supports multiple selection and camera capture.

</td>
    <td width="270" valign="top" align="center">
      <img src="docs/screenshots/menu.png" alt="Attach menu" width="250">
    </td>
  </tr>
</table>

### Element blocker

<table>
  <tr>
    <td width="270" valign="top" align="center">
      <img src="docs/screenshots/blocker.png" alt="Element blocker" width="250">
    </td>
    <td valign="top">

Tap the blocker icon in the top-right of the header, then tap any element on the page.

- **DOM tree:** scrollable, tap a row to select it, tap the arrow to expand. Red rows match the current selector.
- **Selectors tab:** edit the selector by hand.
- **Preview**, then **Create** to save the rule.
- **Rules** lists, toggles and deletes saved rules.
- The picker stays active while the panel is open.
- The panel is draggable and can be minimized.
- Works with the sidebar and the upload sheet open.

</td>
  </tr>
</table>

### Native chat look

<table>
  <tr>
    <td valign="top">

- **Attachment strip:** attached images and files show in one horizontally scrolling row of compact cards with name, type icon, extension and size.
- **Chat text:** smaller, with a copy / read aloud / like / dislike action row.
- **Images:** compact thumbnails.
- **Code blocks:** collapsed by default. **View all** opens a fullscreen code view that Back closes.
- **Back button:** closes the sidebar or the blocker panel first, then goes back. At the root it sends the app to the background, so it reopens instantly.
- Voice input permission and file downloads work natively.

</td>
    <td width="270" valign="top" align="center">
      <img src="docs/screenshots/sidebar.png" alt="Sidebar" width="250">
    </td>
  </tr>
</table>

### Speed

| | |
| --- | --- |
| **Tracker blocking** | Analytics, ad and telemetry hosts are blocked natively in `Blocklist.kt` before they leave the device. |
| **Asset cache** | Static Qwen assets are cached on disk by `AssetCache.kt`. 25 MB per file, 300 MB total, least recently used entries pruned. |
| **Banner removed** | The app download banner is hidden. |
| **Warm resume** | Back at the root backgrounds the app instead of closing it. |

<br>

## How it works

```mermaid
flowchart LR
    subgraph App["Android app (Kotlin)"]
        MA["MainActivity<br/>WebView, pickers, back"]
        BL["Blocklist.kt<br/>block trackers"]
        AC["AssetCache.kt<br/>disk cache"]
        BR["Bridge.kt<br/>folder, file, fetch proxy"]
    end
    subgraph Web["Injected script (JavaScript)"]
        BQ["bq.js<br/>built from web/src"]
        UI["+ menu · blocker · chat UI"]
    end
    Q[("chat.qwen.ai")]
    MA --> Q
    Q -- requests --> BL --> AC --> Q
    MA -- injects --> BQ --> UI
    UI <--> BR
```

`web/src/*.js` is bundled by `scripts/build-js.js` into `app/src/main/assets/bq.js`, which the app injects into every page. Anything that needs native access (folder picker, saving files, cross-origin fetches for repos and web pages) goes through `Bridge.kt`.

<br>

## Project structure

```text
.
├── app/                         Android app
│   └── src/main/
│       ├── java/app/ftl/betterqwen/
│       │   ├── MainActivity.kt  WebView, pickers, camera, back handling
│       │   ├── Blocklist.kt     tracker host and path rules
│       │   ├── AssetCache.kt    on-disk cache for static assets
│       │   └── Bridge.kt        JS interface and fetch proxy
│       └── assets/bq.js         generated bundle (do not edit)
├── web/                         injected script sources
│   ├── polyfill.js
│   └── src/                     ui, blocker, readers, paste, chatui, codeblock ...
├── scripts/build-js.js          bundles web/ into bq.js
├── keystore/ftl.jks             signing key
└── .github/workflows/build.yml  build and release
```

<br>

## Build

**With GitHub Actions**

1. Push to `main` builds a signed, shrunk `-dev` APK, uploaded as a direct (unzipped) artifact.
2. To build manually, open **Actions → Build and release → Run workflow**.

| Option | Default | Effect |
| --- | --- | --- |
| Make a release | off | Publishes a release with the APK and an auto changelog |
| Bump version | on | `v1.0.0` → `v1.0.9` → `v1.1.0`. Off: reuses the latest version and replaces that release's APK |
| Shrink APK | on | R8, resource shrinking, compressed dex, English-only resources |

**Locally**

```bash
node scripts/build-js.js
gradle assembleRelease -PappVersion=1.0.0 -PappCode=1
```

Requires JDK 17, Node 24 and Gradle 9.9.4.

<br>

## Notes

> [!NOTE]
> Release builds are signed with the key in `keystore/ftl.jks`, so updates install over older builds. The workflow prints the signing certificate fingerprint in the job summary. It is identical on every build.

<details>
<summary><b>Login captcha breaks</b></summary>

<br>

Remove the `g.alicdn.com` `/AWSC/` entry in `Blocklist.kt`.

</details>

<details>
<summary><b>Google sign-in does not work</b></summary>

<br>

Google may block sign-in inside a WebView. Use email or GitHub login.

</details>

<br>

<div align="center">

Unofficial project. Not affiliated with Alibaba or Qwen.

Made by [BlazeFTL](https://github.com/BlazeFTL)

</div>
