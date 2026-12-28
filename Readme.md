# 💎 Beldex LWS Mobile

Native Android and iOS wallet apps for the **Beldex Light Wallet Service (LWS)**, built by wrapping the [beldex-lws-frontend](https://github.com/Beldex-Coin/beldex-lws-frontend) React/TypeScript codebase in [Capacitor](https://capacitorjs.com/) native shells.

The wallet's cryptography (address decoding, transaction construction, key derivation) runs through a compiled WASM module (`@bdxi/beldex-app-bridge`). WASM isn't portable to a plain React Native/Hermes runtime, but it runs unmodified inside the system WebView that Capacitor wraps — so this project reuses the existing web codebase and business logic as-is instead of re-implementing the wallet core natively per platform.

---

## What's different from the web frontend

* **Capacitor** wraps the built web app (`dist/`) into real Android (`/android`) and iOS (`/ios`) projects that build with Android Studio / Xcode and ship to the Play Store / App Store.
* **Local address book**: saved recipient addresses are persisted on-device via [`@capacitor/preferences`](https://capacitorjs.com/docs/apis/preferences) (backed by `SharedPreferences` on Android and `UserDefaults` on iOS), not the server. See [Saved addresses](#saved-addresses) below.
* Mobile-appropriate `<head>` meta (safe-area viewport, status bar), and Capacitor's `@capacitor/status-bar` / `@capacitor/splash-screen` / `@capacitor/app` plugins for a native feel.

Everything else (screens, Redux store, LWS API client, routing) is the same code as the web frontend.

---

## Saved addresses

A new "Saved Addresses" feature was added for the mobile apps:

* On the **Send** screen, the bookmark icon next to the address field saves the currently-entered address (with a label you choose) for reuse later; the contacts icon opens a picker of previously saved addresses (selecting one fills in the address and payment ID).
* **Settings → Manage Saved Addresses** opens the full address book to add, edit, or delete entries directly.
* Storage: `src/services/addressBookStorage.ts` (Capacitor Preferences read/write) and `src/stores/features/addressBookSlice.ts` (Redux Toolkit slice + thunks). Data lives only on the device — it is never sent to the LWS server.

On mobile the wallet is one dashboard with **Send** and **Receive** as separate views and a side drawer for everything else — see the mobile branch of `src/pages/myWallet/index.tsx` and `src/components/sideDrawer/SideDrawer.tsx`.

---

## App lock (PIN & biometrics)

Access to the app can be gated behind a PIN and, where available, device biometrics (Face ID / Touch ID / fingerprint).

* **Settings → Security (PIN & Biometrics)**: enable App Lock (sets a 6-digit PIN), change the PIN, toggle biometric unlock, pick the auto-lock delay, and switch Screen Protection on or off. Disabling the lock or changing the PIN asks for the current PIN first.
* When enabled, the app shows a full-screen lock (`src/pages/lock/index.tsx`) on launch, whenever it returns from the background, and after the idle delay on any screen. Unlock with the PIN, or biometrics if enabled.
* **Attempt limit**: five wrong PINs are free; after that each further miss forces a wait (30 s, 1 min, 5 min, 15 min, 1 h). The counter is stored, so restarting the app does not reset it, and every PIN prompt shares it (`checkPin` in `src/services/appLockStorage.ts`).
* **Saved wallets are encrypted under the PIN** (`src/services/keyVault.ts`). While a PIN is set, the wallet list is stored only as AES-256-GCM ciphertext under a random 256-bit key, and that key is stored only wrapped by a key derived from the PIN (PBKDF2-HMAC-SHA256, 600,000 rounds). All of it sits inside Keystore/Keychain-backed secure storage, so reading the wallets needs the device's secure storage *and* the PIN. Wallet keys are read into memory only after the app is unlocked. The PIN is checked by opening this store; no separate PIN hash is kept beside it (one left by an older install is deleted the first time the PIN is entered).
  * Limits worth knowing: a 6-digit PIN has a million values, so this layer is as strong as secure storage plus the attempt limit make it. While **biometric unlock is on**, a copy of the wallet key is kept in secure storage (a biometric match yields no PIN to derive it from); switching biometric unlock off removes that copy.
  * The seed and key scheme of the wallet itself is unchanged.
* Sending funds and revealing the recovery seed or private keys ask for the PIN or biometrics again.
* **Screen Protection** (on by default): Android refuses screenshots and screen recording and blanks the app in the recent-apps switcher (`FLAG_SECURE`, `ScreenGuardPlugin.java`); iOS covers the window in the app switcher (`AppDelegate.swift`).
* A seed phrase or private key copied from the app is wiped from the clipboard after 60 seconds.
* Biometrics use `@aparajita/capacitor-biometric-auth` (`src/services/biometric.ts`), pinned to **v8.x for Capacitor 6**. It degrades gracefully: on web, or on a device with no enrolled biometrics, the option is shown disabled and only the PIN is used. iOS needs `NSFaceIDUsageDescription` in `Info.plist` (present).
* State lives in `src/stores/features/securitySlice.ts`.

## Wallets, logout and networks

* Several wallets can be saved and switched between (**Wallets** page). **Log out** forgets which wallet is active, so the next launch starts at the login screen; the saved wallets stay and can be reopened from the Wallets page.
* Each saved wallet is tagged with the network it was created on and is not opened on another one. The header always shows a **Mainnet / Testnet / Stagenet** tag.
* **Privacy tokens are testnet-only for now.** Every token entry point asks `tokensEnabled()` in `src/services/network.ts`; change that one function to enable them elsewhere.

## Custom server / node

The wallet can point at your own Beldex Light Wallet Service instead of the build-time default.

* **Settings → Server / Node Settings**: enter a custom LWS API URL and pick the network (Mainnet / Testnet / Stagenet). Saving logs out and reloads so the wallet reconnects to the new endpoint.
* The override is persisted in Capacitor Preferences and read at startup by `src/services/runtimeConfig.ts`, which overrides the `.env` defaults (`SERVER_URL` / `NETTYPE`) app-wide. "Reset to Default" clears the override.

> **Networking note:** on device, WebView `fetch`/`XHR` is routed through the native HTTP stack via Capacitor's `CapacitorHttp` plugin (enabled in `capacitor.config.ts`), because the LWS server does not send CORS headers. `src/utils/netProbe.ts` logs a startup connectivity check to `adb logcat -s Capacitor/Console` for diagnosing endpoint issues.

**Relay fallback and certificate pinning**

* The fallback relay is used only when the wallet server cannot be reached at all (no answer, reset, timeout) - never for an HTTP error, which is the server answering. The built-in relay is ignored once you set your own server or network; a relay you type yourself is honoured. Relay addresses must be `https://` (plain `http://` only on this device).
* On Android, connections to the built-in servers (`*.rpcnode.stream`) are accepted only if the certificate chains to one of the pinned root authorities in `android/app/src/main/res/xml/network_security_config.xml`. The pin set has an `expiration` date after which Android falls back to normal validation - **refresh the pins and move the date forward with each release**. Servers you enter in Settings are not pinned.

---

## Prerequisites

* **Node.js** v18+ and npm v9+ (the bundled `sass` asks for Node 20.19+ and prints an engine warning on 18)
* **Android**: Android Studio (Giraffe or newer), JDK 17
* **iOS**: macOS with Xcode 15+ and [CocoaPods](https://cocoapods.org/) — the `ios/` project can only be built/run on macOS

### Installation

```bash
npm install
```

### Environment setup

Copy `.env.default` to `.env` and fill in the values described below, then rebuild/re-sync before shipping to a device.

| Variable | Description |
| :--- | :--- |
| `NETTYPE` | Network: `0` Mainnet, `1` Testnet, `2` Stagenet. |
| `SERVER_URL` | LWS API endpoint. |
| `APP_NAME` | App identity used in the User-Agent/headers. |
| `APP_VERSION` | App version string. |
| `WEB_VERSION` | Version shown in the header. |

#### Pointing the app at your own private testnet

`SERVER_URL` resolves a bare host over https. To reach a light wallet server on
your own machine, give it an explicit scheme and the machine's LAN IP — not
`localhost`, which the phone resolves to itself:

```
SERVER_URL=http://192.168.1.20:8444
NETTYPE=1
```

Start that server so it listens beyond loopback, and — if a browser build will
also talk to it — so it answers CORS:

```
beldex-lws-daemon --network test \
  --rest-server http://0.0.0.0:8444 --confirm-external-bind \
  --access-control-origin '*' \
  --db-path ... --daemon http://127.0.0.1:28081 --sub ipc://.../beldexd.sock
```

Both are runtime flags, not build settings, so they have to be passed every
time. Phone and machine must be on the same network. Plain http is permitted on
device by the app's network security config.

The APK bakes `SERVER_URL` in at build time, so edit `.env` **before**
`npm run build:prod`. It can also be changed at runtime in Settings → Server
without rebuilding.

---

## Development

Run in a desktop browser (fastest feedback loop for UI work; native plugins fall back to web implementations, e.g. Preferences uses `localStorage`):

```bash
npm start
```

---

## Building the native apps

```bash
# 1. Build the web bundle and copy it into android/ and ios/
npm run cap:sync

# 2. Open in the platform IDE to run on a simulator/device or produce a release build
npm run android   # opens Android Studio
npm run ios       # opens Xcode (macOS only)
```

`npm run android` / `npm run ios` both run `cap:sync` first, then open the native IDE via `npx cap open <platform>`.

### Building an APK from the command line

```bash
npm run cap:sync
cd android
./gradlew assembleDebug      # debug APK -> android/app/build/outputs/apk/debug/app-debug.apk
./gradlew assembleRelease    # release APK (unsigned) -> .../release/app-release-unsigned.apk
```

The release APK must be zipaligned and signed before it can be installed:

```bash
BT=$ANDROID_HOME/build-tools/35.0.0
$BT/zipalign -f -p 4 app-release-unsigned.apk app-release-aligned.apk
$BT/apksigner sign --ks <your-keystore> --out beldex-lws-mobile.apk app-release-aligned.apk
```

> ⚠️ **Before publishing:** generate a dedicated release keystore (`keytool -genkeypair ...`) and keep it safe — Play Store updates must always be signed with the same key. Do not ship builds signed with the Android debug keystore.

The Android and iOS projects (`/android`, `/ios`) are committed to this repo, since they hold platform config (permissions, signing, plugin registration) that isn't safe to regenerate blindly. If they're ever deleted, recreate them with:

```bash
npm run cap:add:android
npm run cap:add:ios   # macOS only - requires CocoaPods
```

---

## 🔗 Official Links

* **Official Web Wallet**: [wallet.beldex.io](https://wallet.beldex.io)
* **Official Website**: [beldex.io](https://beldex.io)
* **Block Explorer**: [explorer.beldex.io](https://explorer.beldex.io)

---

## 🏗 Technology Stack

* **Core**: React 18, TypeScript, Capacitor 6
* **State**: Redux Toolkit & Redux Persist
* **Local storage**: `@capacitor/preferences` (saved addresses)
* **Styling**: Material UI (MUI) & SASS
* **Bundler**: Webpack 5
* **Wallet crypto**: `@bdxi/beldex-app-bridge` (WASM)

---

## 📄 License

This project is proprietary. For licensing inquiries, please contact the [Beldex Team](https://beldex.io).
