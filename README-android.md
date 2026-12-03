# Quidey for Android (Capacitor)

This repo is a clone of `quidey_react-main` (the web app) plus a Capacitor shell that packs the
same React app into an Android app. **All app code is written in the web repo first** and comes
here with `git pull web <branch>`; this repo only adds what is truly Android: `android/`,
`capacitor.config.json`, `.env.android`, the build scripts, signing and the store listing
(`STORE.md`, `store/`).

## Build

Needs Node 22+, the Android SDK (Android Studio) and a JDK 21+ (the script finds Android Studio's
own `jbr` when `JAVA_HOME` is older).

```sh
npm ci
npm run apk           # debug APK  → android/app/build/outputs/apk/debug/app-debug.apk
npm run bundle        # release AAB for Google Play → android/app/build/outputs/bundle/release/app-release.aab
npm run apk:release   # signed release APK (to install directly)
npm run apk:web       # signed release APK into ../quidey_react-main/public/download/ (the download in Settings → App)
npm run build:android # only web build + cap sync (then build in Android Studio: npm run android:open)
```

Every command runs `vite build --mode android` (API `https://api.quidey.com` from `.env.android`)
and `cap sync android` first.

- **Push notifications** are built in only when `android/app/google-services.json` (Firebase) is
  there (`VITE_NATIVE_PUSH=on`); without it the app says notifications aren't available.
- **Sign in with Google** needs `VITE_GOOGLE_CLIENT_ID` in `.env.android` (the web client id).
- **Signing**: `android/keystore.properties` (git-ignored) points to the upload key in
  `C:\Users\eesge\Quidey\quidey-android-keys\` (keystore, password, fingerprints). Back that
  folder up somewhere safe; every update must be signed with the same upload key (with Play App
  Signing, Google can reset a lost upload key).
- Before a release raise `versionCode` / `versionName` in `android/app/build.gradle`.

Install a build: `adb install -r <apk>` or copy the APK to the phone.

## Download from the web app

Until the app is in Google Play (and besides it), Android phones can download it in the web app:
Settings → App → "Android-App". `npm run apk:web` builds the signed release APK and copies it with
its details (`quidey-android.json`: version, size, SHA-256) into the web repo's `public/download/`
(git-ignored there; `WEB_REPO=…` for another path). It goes online with the next web deploy
(`npm run build`, `npx wrangler deploy` in `quidey_react-main`). Raise `versionCode` / `versionName`
in `android/app/build.gradle` for every new APK, or Android won't install it over the old one.
Note: Google Play re-signs with its own app signing key, so an APK from the website and the Play
Store version can't update each other; switching means uninstalling once.

## Taking over changes of the web app

```sh
git pull web refactor           # or whichever branch of quidey_react-main
npm install
npm run apk
```

`src/` here is always the web repo's; conflicts can only come up in `package.json`,
`package-lock.json` (run `npm install`) and `CLAUDE.md`.

## Releasing an update

The web layer is bundled in the app, so **every change of the web app reaches phones only through a
new build in Google Play** (the web version at app.quidey.com updates by itself). Steps:

1. `git pull web <branch>`, `npm install`, `npm test`.
2. Raise `versionCode` (by 1) and `versionName` in `android/app/build.gradle`.
3. `npm run bundle` and upload the `.aab` in Play Console → Testing (internal first), then
   Production with a **staged rollout** (e.g. 10 % → 50 % → 100 %).
4. Once it is live: on the server set `ANDROID_LATEST_VERSION_CODE` (and `…_NAME`) in `.env` and
   restart. From then on installed apps offer the update (a card; Play downloads it in the
   background and the app asks for a restart).
5. To **force** an update (an API change old apps can't handle, a serious bug): set
   `ANDROID_MIN_VERSION_CODE` to the first good build. Older apps then show a window that stays
   until they are updated. Set it only after the new build reached everybody (rollout 100 %),
   or people get stuck on a window with no update to take. Alternatively mark the release with
   update priority 5 when uploading through the Play API.
6. Backend changes that old apps can't handle go out *after* the app (or with a MIN raise).

Offline changes of a user survive an update (they live in the app's IndexedDB). A build that is
not from Play (the APK download in Settings) has no in-app update; the app opens the store/download
page instead.

## What is Android-only

| Where | What |
|---|---|
| `capacitor.config.json` | app id `com.quidey.app`, served as `https://app.quidey.com` (CORS and password autofill like the web), SystemBars insets |
| `android/app/src/main/java/com/quidey/app/` | `MainActivity` registers `GoogleSignInPlugin` ("QuideyGoogle": Credential Manager account picker → ID token with the server's nonce) and `BillingPlugin` ("QuideyBilling": Google Play Billing 8.3, products `quidey_pro` and `quidey_max`, base plans `monthly`/`yearly`; a Pro -> Max upgrade is a replace purchase with `oldPurchaseToken`, offered by the web code only when `getCapabilities()` answers `{ replace: true }`) |
| `android/app/src/main/AndroidManifest.xml` | no backups (the WebView storage holds the sign-in token), `POST_NOTIFICATIONS`, FCM defaults (icon `ic_stat_quidey`, colour, channel) |
| `android/app/src/main/res/` | launcher icon (vector + monochrome), splash, notification icon |
| `scripts/apk.mjs`, `scripts/store-graphic.mjs` | builds; the Play feature graphic |
| `STORE.md`, `store/` | everything for the Play Console: services setup, listing texts, data safety, content rating |

The JavaScript side of those plugins and the Android branches (`features/native/`,
`features/pro/pro.js`, `features/auth/google.js`, `features/pwa/push.js`) live in the web repo
and do nothing in a browser.

## Services to set up (once)

See `STORE.md` § 0: Firebase (`google-services.json` + server key), Google Cloud OAuth clients
(web + Android with the SHA-1s in `quidey-android-keys/fingerprints.txt` and Play's app signing
key), the Play subscriptions `quidey_pro` and `quidey_max`, the Play service account and real-time notifications,
Stripe. Server settings in the backend's `.env.example`; database migrations 034 and 035.
