# Better Qwen

Android app for [chat.qwen.ai](https://chat.qwen.ai/) with an extra **+** menu in the composer.

## Features

- **Upload File:** Qwen's own uploader.
- **Upload Folder:** pick any folder; text files are bundled into one `.txt` and attached.
- **GitHub Repo:** public or private (token), optional commit history.
- **Fetch Web Page:** readable article as markdown.
- **Other:** ZIP / multiple files, GitLab, Codeberg, HuggingFace repos.
- **Attach as File / Text:** attach a file or insert into the message box.
- **Paste as file:** pasted text of 1000+ characters is attached as a `.txt` file.
- **Native attachment strip:** attached images and files show in one horizontally scrolling row of compact cards (name, type icon, extension and size), like the Qwen app.
- **Native chat look:** smaller chat text, copy / read aloud / like / dislike action row, compact image thumbnails, and code blocks collapsed by default; View all opens a fullscreen code view that Back closes.
- Native file chooser, voice input permission, file downloads.
- **Element blocker:** icon in the top-right of the header. Tap it, then tap any elements; the picker stays active while the panel is open. Edit the selector, browse the page as a scrollable **DOM tree** (tap a row to select it, tap the arrow to expand; red rows match the current selector) or switch to the **Selectors** tab, then **Preview** and **Create**. The panel is draggable, can be minimized, and works with the sidebar and the upload sheet open. **Rules** lists, toggles and deletes saved rules.
- **Speed:** trackers are blocked natively (`Blocklist.kt`), static Qwen assets are cached on disk (`AssetCache.kt`), the app download banner is hidden, and Back closes the sidebar or the blocker panel first, then goes back, and at the root sends the app to the background so it reopens instantly.

## Build

Push to `main`, or run **Build and release** from the Actions tab and set a version. The signed APK is attached to the release. Sources for the injected script live in `web/`; `scripts/build-js.js` bundles them into `app/src/main/assets/bq.js`.

## Notes

- Release builds are signed with the key in `keystore/ftl.jks`, so updates install over older builds. The workflow prints the signing certificate fingerprint in the job summary; it is identical on every build.
- If login captcha breaks, remove the `g.alicdn.com` `/AWSC/` entry in `Blocklist.kt`.
- Google sign-in may be blocked inside a WebView. Use email or GitHub login.
