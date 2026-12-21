# Boatswain Group — one-click cloud deployment

This repository has a shared, allow-listed static-site build and deployment manifests for Render, Netlify and Vercel, plus a GitHub Pages Actions workflow. All three providers publish the same tested artifact from `deploy/public`.

## What gets deployed

- Main Boatswain Group landing page.
- Farm World page.
- Home Designer page and its required browser-side modelling assets.
- Interactive Three.js estate/farm experience, including WebXR entry when supported.
- Public finance-provider setup checklist.

The build deliberately excludes backend source, database migrations, local environment files, private project documentation and the Winning Game foundation archive. The public finance setup checklist contains field names and instructions only; it must never contain credentials.

## Production architecture boundary

The live customer website currently uses the configured Boatswain Supabase project for authentication, the customer API and the existing finance/marketplace Edge Function. The public Supabase URL and publishable key are browser configuration, not secret credentials. The Render, Netlify and Vercel manifests deploy the web frontend; they do not migrate or replace Supabase.

The Node/Prisma API and PostgreSQL setup in `backend/` remains available for local development and automated tests. It is not provisioned as a second production API/database by these static-site manifests because the current browser application does not authenticate against that API. Provisioning a duplicate backend would create disconnected customer records and unnecessary infrastructure. A future migration must explicitly unify identity, data, authorization, payments, webhooks and storage before switching the production API.

No bank, virtual-account, payout or live livestock-market provider is provisioned by this deployment. Those integrations remain disabled until Boatswain completes provider onboarding, adds credentials to the server-side Supabase Secrets vault and passes sandbox reconciliation tests. SMTP password-reset delivery also requires secure server-side configuration.

## Deploy to GitHub Pages

1. Merge the deployment changes into `main`.
2. In the GitHub repository, open **Settings → Pages** and set the build/deployment source to **GitHub Actions** if it is not already selected.
3. The `.github/workflows/pages.yml` workflow builds the same allow-listed `deploy/public` artifact and deploys it automatically on pushes to `main`.
4. Open the Pages URL shown in the workflow run and verify the estate 3D assets, Farm World and Home Designer.

## Deploy to Render

1. Merge the deployment changes and their prerequisite pull requests into the repository's default branch.
2. Open [Render Blueprint setup](https://dashboard.render.com/blueprint/new?repo=https://github.com/boatswaingroup/boatswaingroup.github.io).
3. Connect the GitHub repository and select the default branch.
4. Review the static website resource and its settings, then apply the Blueprint.
5. Wait for the build and verify the deployed homepage, Farm World and Home Designer pages.

The Render Blueprint creates a static site only. It does not create a paid API service or duplicate database. Automatic deployment is configured to wait for successful repository checks.

## Deploy to Netlify

1. Open [Import this Boatswain repository into Netlify](https://app.netlify.com/start/deploy?repository=https://github.com/boatswaingroup/boatswaingroup.github.io).
2. Choose GitHub and select `boatswaingroup/boatswaingroup.github.io`.
3. Netlify reads `netlify.toml`; confirm the build command `node scripts/build-cloud-site.mjs` and publish directory `deploy/public`.
4. Deploy, then verify the same three main pages and the finance setup checklist.

## Deploy to Vercel

1. Open [Import this Boatswain repository into Vercel](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fboatswaingroup%2Fboatswaingroup.github.io).
2. Import `boatswaingroup/boatswaingroup.github.io` from GitHub.
3. Vercel reads `vercel.json`; confirm the build command `node scripts/build-cloud-site.mjs` and output directory `deploy/public`.
4. Deploy, then verify the same three main pages and the finance setup checklist.

## Verification after deployment

- Open the main landing page and confirm that the 3D estate canvas renders.
- Test plot selection, the farm camera, guided tour, full-screen mode and the Home Designer.
- Test registration/login and customer dashboard against the existing Supabase project.
- Check browser console/network errors and confirm that all local JS assets load.
- Test on a desktop browser and a real mobile device. WebXR requires a compatible headset/browser and a secure HTTPS origin.
- Confirm that Supabase Edge Function secrets, database policies and production backups are correctly configured independently of static hosting.

## Domains and release safety

Attach a custom domain in the selected hosting provider and follow its DNS instructions. The Supabase authentication redirect allowlist and any configured site-origin/CORS settings must include the final HTTPS domain before customer login is considered ready. Keep the existing domain live until the new deployment has passed smoke tests.

The deployment does not merge code, change DNS, provision Supabase, create merchant accounts, enable payment processing, issue virtual accounts, or certify production compliance. Those are separate authorized release steps.

## Android APK packaging

The Android build now calls the same allow-listed website builder before Capacitor sync. This keeps the estate 3D module, farm market, Farm World, Home Designer, architectural model and Clipper vendor asset together in the APK web bundle.

After the changes are merged into `main`, open **Actions → Boatswain Group Android APK → Run workflow** to build the debug APK. The workflow verifies the APK signature and publishes an artifact named `boatswain-group-android-apk` with a SHA-256 checksum. This is a debug build for controlled testing, not a Play Store production release. WebXR/VR inside the Android WebView depends on device/browser support and must be tested on the target headset.

## Local development

The repository's local development command remains `npm run dev`. It starts the frontend on port 5173, the Node API on port 5000 and PostgreSQL on port 5432 through the development stack. The local stack is not the same thing as the static production deployment described above.
