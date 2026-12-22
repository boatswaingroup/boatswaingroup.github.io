# Boatswain Group Android build

The Android app is a Capacitor wrapper around the public Boatswain Group website.

## Build

The repository workflow `.github/workflows/boatswain-android-apk.yml` builds a debug APK on pushes to `main` that touch the website or this directory, and can also be run manually from GitHub Actions.

The workflow uses the committed `android/package-lock.json` with `npm ci` and runs a high-severity npm security audit before packaging. The shared backend and Android lockfiles are refreshed by `.github/workflows/dependency-lockfiles.yml` when their package manifests change.

The workflow:
1. Copies `index.html`, `home-designer.html`, `farm-world.html`, `academy.html`, `workforce.html`, `construction-studio.html`, `property-income.html`, the complete `assets/` directory, `docs/` and `vendor/` into the Capacitor web directory.
2. Generates the native Android project with Capacitor.
3. Builds and verifies the debug APK.
4. Uploads `boatswain-group-debug.apk` and its SHA-256 checksum as the `boatswain-group-android-apk` artifact.

The workflow runs on relevant pull requests and pushes to `main`. The debug APK is for installation and testing, not a Play Store release. A signed release build needs a separately managed Android signing key and release workflow.

## Current integration scope

This package embeds the existing public website and its static assets. The 3D estate viewer is bundled into the APK; immersive VR still depends on WebXR support in the Android device/browser runtime. The API allows the Capacitor web origins `http://localhost` and `capacitor://localhost`. Supabase Auth redirect allowlists must also include the app callback origins before registration and password recovery can complete inside a packaged build. Customer account, live inventory, reservations and payment flows are not represented as production-connected native features until the Boatswain API URL, database, authentication, and payment integrations have been configured and tested.
