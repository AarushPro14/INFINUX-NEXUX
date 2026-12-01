# Android APK (Trusted Web Activity)

The Android app opens the production site at <https://infinux-nexux.vercel.app> in a Trusted Web Activity. It needs the deployed Next.js app for login, API routes, and database access.

## Build the signed APK

1. Deploy the current frontend so the production site serves `/manifest.webmanifest`, `/app-icon-192.png`, `/app-icon-512.png`, and `/.well-known/assetlinks.json`.
2. Install Node.js 18+ and JDK 17. Android Studio can provide the Android SDK; the build script automatically detects the usual Windows SDK location (`%LOCALAPPDATA%\Android\Sdk`). It also accepts `ANDROID_HOME` or `ANDROID_SDK_ROOT`. Set `JAVA_HOME` to the JDK 17 installation (Android Studio's bundled runtime can be a different Java version) and make sure `npx` is on `PATH`.
3. From `frontend`, run the build script:

   ```powershell
   .\android\build-apk.ps1
   ```

   The script creates the Bubblewrap Android project at `android/project`. Open that folder in Android Studio (**File → Open**) to inspect or run it on an emulator/device. Use JDK 17 for the Gradle JDK in Android Studio settings.

   To package a different deployed site, pass its manifest URL:

   ```powershell
   .\android\build-apk.ps1 -ManifestUrl "https://your-domain.example/manifest.webmanifest"
   ```

   On the first run, Bubblewrap asks to confirm the app ID `com.aarushiinfotech.infinuxnexux`, app name `INFINUX NEXUX`, production origin, and create a signing key. Keep the keystore and passwords backed up securely. Never commit them. Bubblewrap writes `app-release-signed.apk` under `android/project`. The first build may download Android build tools and request license acceptance.

## Verify the website and APK

The website serves Digital Asset Links from `/.well-known/assetlinks.json`. Set the Vercel environment variable `ANDROID_SHA256_CERT_FINGERPRINTS` to the SHA-256 certificate fingerprint of the APK signing key. For multiple trusted signing certificates, separate fingerprints with commas. Fingerprints may be entered with or without colons. Redeploy and confirm that the URL returns a JSON array containing package ID `com.aarushiinfotech.infinuxnexux` before distributing the APK. If the website cannot verify the signing key, Android falls back to a browser tab instead of the full-screen app.

The signing key is required for updates: future APKs must use the same key, and its fingerprint must remain listed on the website.
