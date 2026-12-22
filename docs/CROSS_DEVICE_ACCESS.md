# Boatswain cross-device access and acceptance

## Supported access paths

| Device | Access method | Expected experience |
|---|---|---|
| Windows/macOS/Linux desktop | Current Chrome, Edge, Firefox or Safari | Full website, keyboard/mouse controls and 3D scene |
| iPad/tablet | Safari or Chrome | Responsive layout, touch navigation and landscape/portrait layouts |
| iPhone | Safari | Responsive website; install with Share → Add to Home Screen |
| Android phone/tablet | Chrome or supported browser | Responsive website; optional install prompt / Add to Home Screen |
| Android app | Signed or debug APK | Capacitor Android wrapper around the web application |
| iOS app | Safari-installed PWA for now | Standalone home-screen app; a native App Store build is a separate project |

## Install on iPhone or iPad

1. Open the published HTTPS website in **Safari** (not an embedded browser inside another app).
2. Tap **Share**.
3. Choose **Add to Home Screen**. If it is not visible, scroll the share actions and use **Edit Actions**.
4. Keep the suggested name, then tap **Add**.
5. Launch Boatswain from the new home-screen icon.

The iOS PWA uses the same account and website as Safari. It does not bypass sign-in, account approval, or server permissions. Keep an internet connection for account, payment, reservation, cloud design, and other live data.

## Offline behavior and boundaries

The service worker caches the public application shell and same-origin static assets. It does not cache authenticated requests, Supabase function calls, payment information, wallet data, reservations, customer records, or other private API responses. The 3D scene also loads external Three.js modules and assets, so full 3D operation is not promised offline.

## Device acceptance checklist

Run these checks against the published HTTPS deployment after the release is approved:

- iPhone Safari: landing page, menu open/close, registration/sign-in, property catalogue, forms, Home Designer, Farm World and 3D scene.
- iPhone home-screen PWA: launch, navigation between in-scope pages, return from background, portrait/landscape, safe-area spacing and update after a new deployment.
- iPad Safari: portrait and landscape layouts, keyboard focus, touch gestures, Home Designer canvas and 3D scene.
- Android Chrome: responsive layouts, install flow, touch interactions and browser back navigation.
- Android APK: cold launch, app resume, network loss/recovery, deep links, keyboard behavior and file export.
- Desktop: Chrome, Edge, Firefox and Safari; mouse, keyboard, zoom and window resizing.
- For all devices: verify that private pages remain protected, no horizontal overflow appears, controls are reachable, and API failures are communicated clearly.

## What automated checks can and cannot prove

CI runs static-site regression checks and Chromium browser tests at desktop/mobile viewport sizes, and builds the Android debug APK. Chromium emulation is not a substitute for a physical iPhone/iPad running Safari/WebKit. Before production sign-off, complete the checklist above on real Apple hardware and verify the production Auth redirect URLs, SMTP, Supabase migrations/functions, payment provider and operational monitoring.

A debug APK is for testing, not Play Store distribution. A signed iOS App Store application requires an Apple developer account, signing/provisioning, native iOS build configuration and App Store review; the PWA does not require those steps.
