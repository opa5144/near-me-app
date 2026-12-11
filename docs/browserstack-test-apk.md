# BrowserStack accessibility test APK

## Connection reset: temporary public HTTPS

The reset uses a temporary HTTPS address for the backend, so the Android app can reach it directly from BrowserStack:

**Installed APK -> public HTTPS tunnel -> this computer's backend on port 5000 -> MongoDB Atlas**

This HTTPS build does not depend on BrowserStack Local, its proxy, or its Local Testing indicator. The user approved temporarily exposing the backend through this connection for testing. The app's existing authentication still applies to protected API routes. Anyone with the tunnel URL can reach the service's public endpoints while the tunnel is running.

The APK includes its JavaScript, Hermes code, and assets. Metro and Expo Go are not required.

## Current delivery status

The backend and HTTPS tunnel are running in the background on this computer. Both the local and public `/api/auth/me` endpoints were verified to return **HTTP 401** with `{"message":"Please log in."}`. These read-only checks used no BrowserStack device session and did not submit login or signup requests.

Public API base address:

```text
https://indianapolis-brooks-are-unique.trycloudflare.com/api
```

HTTPS APK delivery path:

```text
mobile/android/app/build/outputs/apk/release/NearMe-HTTPS.apk
```

The final HTTPS release build and package verification are complete. The delivery copy is approximately **107 MiB**; Android signature verification, native-library ZIP alignment, bundled HTTPS endpoint inspection, and compiled HTTPS-only network-policy inspection passed.

The earlier `bs-local.com` APK belongs to the previous BrowserStack Local setup. Upload the new HTTPS artifact after it is delivered.

## Configuration

The same complete HTTPS API base address is used by the mobile app and backend.

| Setting | Purpose |
| --- | --- |
| Mobile: `app.json` -> `extra.apiBaseUrl` | Records the public HTTPS API address bundled into the APK. `EXPO_PUBLIC_API_URL` remains the highest-priority build-time override. |
| Backend process: `PUBLIC_API_URL` | Makes returned photo/avatar URLs use the same public HTTPS address. |

The backend setting matters because the tunnel terminates HTTPS and forwards HTTP to the local server. Without an explicit public address, origin-derived media URLs may use HTTP, which the release app blocks for unrelated hosts. No MongoDB credentials or BrowserStack access key belong in the APK.

The client reads `Constants.expoConfig.extra.apiBaseUrl` for the standalone app, supports the public build-time override, and retains Expo's discovered development host when no override is supplied during development. It no longer falls back to `bs-local.com`. The release network policy permits HTTPS and removes the previous BrowserStack Local HTTP exception.

`PUBLIC_API_URL` is set only for the managed backend process. No backend `.env` or source file was changed to publish this temporary address.

## Before using a BrowserStack session

1. The managed backend and tunnel are already running. Do not start another `npm start` process while this backend owns port 5000.
2. Keep this computer awake, online, and running both managed processes.
3. The public connectivity check has already passed. If checking it again in an ordinary browser, open `https://indianapolis-brooks-are-unique.trycloudflare.com/api/auth/me`. **HTTP 401 with `{"message":"Please log in."}` is expected** for this request without a token.
4. Upload **NearMe-HTTPS.apk** through **Uploaded Apps -> Upload** in BrowserStack App Accessibility. Select the new HTTPS artifact rather than an older uploaded app.
5. Use one Android testing session with Local Testing off to sign in and inspect the desired screens. The old BrowserStack Local helpers have been closed. A previous device session that retained a broken Local proxy should not be used to judge the new direct HTTPS connection.

APK SHA-256: `b5c84ac2f309cfb3018b303676347aa6116f6b2f6af3790c55d056ec88b9efaa`.

The December 11 accessibility update rebuilt this artifact with rotation support, corrected action/photo labels, category caption contrast, clearer attendance counts, and responsive controls. The build completed in 48 seconds; TypeScript, APK signature, ZIP alignment, compiled MainActivity orientation, bundled new navigation labels, the unchanged HTTPS endpoint, and the compiled network policy were verified. See [the complete accessibility finding review and changed-file list](browserstack-accessibility-report-fixes.md). The report's unexplained rendered colors and experimental scrolling findings remain for manual review on this new APK.

The build, static TypeScript, and Git whitespace checks also passed. No BrowserStack device session, login/signup submission, or account-data test was run by the agent.

A successful unauthenticated connectivity check does not verify credentials, MFA, or every app workflow. Actual sign-in and accessibility scanning remain manual. See BrowserStack's [APK upload instructions](https://www.browserstack.com/docs/app-accessibility/app-source/upload-apps).

## Keep the connection alive

The computer, backend, and tunnel must stay running during the BrowserStack session. A Cloudflare Quick Tunnel's hostname changes when it is recreated. The APK contains the hostname assigned at build time; restarting the tunnel with a new hostname requires updating the public API settings and rebuilding the APK. Existing database records do not need to be migrated or reset.

Stopping the tunnel ends public access through that temporary URL. Cloudflare documents the temporary URL, lifecycle, and development-use limitations in its [Quick Tunnel guide](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/). Browser-based email protection is not used for this native API connection because it requires an interactive browser session.

## Check status and stop after testing

From the repository root in PowerShell, inspect the managed session:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\mobile\scripts\browserstack-https.ps1 -Action Status
```

When testing is finished, stop the managed public tunnel and managed backend:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\mobile\scripts\browserstack-https.ps1 -Action Stop
```

The script uses the private, ignored session record at `mobile/android/.gradle/browserstack-https/session.json`. It verifies tracked process IDs, start times, and executable paths before stopping them. It does not stop unrelated Node or tunnel processes. The `ExecutionPolicy` option applies only to this PowerShell invocation; it does not change system policy.

After the managed backend has stopped, normal local development can resume with `npm start` in `backend`. Restarting a public tunnel later requires a new endpoint/build setup because the temporary hostname changes.

## Rebuild notes

- Start the backend with `PUBLIC_API_URL` set to the currently assigned HTTPS API base address.
- Set `app.json` -> `extra.apiBaseUrl` to that same address for the mobile release; `EXPO_PUBLIC_API_URL` can explicitly override it.
- Regenerate the JavaScript bundle when the address changes. A cached bundle containing an old endpoint must not be reused.
- Reuse the compiled native libraries; rerunning every native task is unnecessary for an API-address change.
- Verify signing, package contents, and the embedded address before uploading.

The standard Gradle artifact path is `mobile/android/app/build/outputs/apk/release/app-release.apk`; the verified delivery copy is named `NearMe-HTTPS.apk` in the same directory. The final delivery record includes its checksum to distinguish it from an older upload.

## Retained Windows native-build fix

- [gradle.properties](../mobile/android/gradle.properties) selects Android SDK CMake **3.31.6**, which includes Ninja with Windows long-path support.
- [app/build.gradle](../mobile/android/app/build.gradle) no longer forces native object paths to 240 characters. Expo's native-build configuration handles them instead.
- Windows long-path support was already enabled; no registry settings were changed. Android SDK CMake 3.22.1 is retained alongside the newer tool.

On another Windows computer, install CMake 3.31.6 through **Android Studio -> SDK Manager -> SDK Tools -> Show Package Details -> CMake** before building. See [Expo's Windows path guidance](https://docs.expo.dev/troubleshooting/windows-long-paths/).

## Relevant files

| File | Responsibility |
| --- | --- |
| [client.ts](../mobile/src/api/client.ts) | Chooses the configured API address and retains existing authentication/session behavior. |
| [app.json](../mobile/app.json) | Holds the public HTTPS endpoint in `extra.apiBaseUrl`. |
| [Release manifest](../mobile/android/app/src/release/AndroidManifest.xml) | Applies the release network security resource. |
| [Network security resource](../mobile/android/app/src/release/res/xml/network_security_config.xml) | Uses the HTTPS-only release policy; the former BrowserStack Local HTTP exception is removed. |
| [browserstack-https.ps1](../mobile/scripts/browserstack-https.ps1) | Reports status or stops only the verified managed tunnel/backend processes. |
| [controllerUtils.js](../backend/src/controllers/controllerUtils.js) | Existing, unchanged code reads the backend public API address when serializing media URLs. |
| This document | Records the connection workflow, delivery, and verification requirements. |

The connection reset does not require changes to the app's account data, event data, database schema, or UI.
