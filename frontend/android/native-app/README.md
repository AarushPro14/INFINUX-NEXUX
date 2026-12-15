# INFINUX NEXUX native Android app

This is the editable Android app project for native OneSignal notifications with Android Direct Reply. It keeps the existing Next.js site as the app UI and backend. Message pushes are displayed by OneSignal with a native **Reply** action that opens Android's inline text input; the receiver posts the typed text to `/api/work/notification-reply` using the logged-in WebView session cookie.

## Install on an Android phone

The debug APK can be installed directly on an Android phone. Connect the phone by USB, enable **Developer options > USB debugging**, accept the authorization prompt on the phone, then run from this folder:

```powershell
.\build-debug.ps1
.\install-debug.ps1
```

You can also copy `app/build/outputs/apk/debug/app-debug.apk` to the phone, open it, and allow Android to install apps from that source. The APK opens the live NEXUX site; sign in and use the app normally.

## One-time push setup

1. In Firebase, register an Android app with package ID `com.aarushiinfotech.infinuxnexux` in the same Firebase project connected to the OneSignal app. Download its `google-services.json` to `app/google-services.json`.
2. In OneSignal, configure Android FCM credentials for that same Firebase project. The app ID is read from `frontend/.env.local` (`ONESIGNAL_APP_ID`) or can be provided as a Gradle property. The app ID is present in this workspace; Firebase configuration and OneSignal FCM credentials are not.
3. Keep the OneSignal app ID and Firebase project aligned with the server's `ONESIGNAL_APP_ID`. Do not put the OneSignal REST API key or Firebase service account JSON in this Android project.

If you change the package ID, change it in both `app/build.gradle` and Firebase's Android app registration. The current OneSignal app also needs Android/FCM push credentials enabled.

## Build and install a debug APK

Install Android Studio and its Android SDK (API 36), then open this `native-app` folder in Android Studio and let Gradle sync. Or from PowerShell in this folder run:

```powershell
.\build-debug.ps1
```

The APK is created at `app/build/outputs/apk/debug/app-debug.apk`. Install it on an Android device with Google Play services. Sign in to NEXUX in the app and allow notifications. The website login updates the native OneSignal identity automatically. Until the Firebase Android app and FCM credentials are configured, you can install and use the app, but OneSignal cannot deliver a real push notification to it, so notification replies cannot be exercised yet.

The first debug install is a separate Android app from the FreeWebToAPK build. Publishing it as an update to an existing APK requires the same package ID and original signing key; if that key is unavailable, users install this build as a separate app.

This first shell uses an Android WebView. Google sign-in must be checked in the target build before replacing the current app; Google's embedded-browser restrictions may require moving the shell to a Trusted Web Activity or adding a native sign-in handoff.

## Direct Reply flow

OneSignal's Android notification service extension adds `RemoteInput` to message notifications. Android sends the typed response to `NotificationReplyReceiver`, which forwards it with the WebView's NextAuth cookies to the existing workspace-authorized API. A reply is rejected if the user is signed out, removed, or no longer a member of the message's session.
