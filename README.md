# Better Qwen

Android app for [chat.qwen.ai](https://chat.qwen.ai/) with an extra **+** menu in the composer.

## Features

- **Upload File:** Qwen's own uploader.
- **Upload Folder:** pick any folder; text files are bundled into one `.txt` and attached.
- **GitHub Repo:** public or private (token), optional commit history.
- **Fetch Web Page:** readable article as markdown.
- **Other:** ZIP / multiple files, GitLab, Codeberg, HuggingFace repos.
- **Attach as File / Text:** attach a file or insert into the message box.
- Native file chooser, voice input permission, file downloads.

## Build

Push to `main`, or run **Build and release** from the Actions tab and set a version. The signed APK is attached to the release. Sources for the injected script live in `web/`; `scripts/build-js.js` bundles them into `app/src/main/assets/bq.js`.

## Notes

- Release builds are signed with the key in `keystore/ftl.jks`, so updates install over older builds.
- Google sign-in may be blocked inside a WebView. Use email or GitHub login.
