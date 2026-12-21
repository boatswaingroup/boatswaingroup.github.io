# Boatswain Group — one-click cloud deployment

This repository includes a Render Blueprint at `render.yaml`. Once the Blueprint is merged into the repository's default branch, Render can provision the web frontend, API service and PostgreSQL database together.

## What the Blueprint provisions

| Resource | Purpose |
| --- | --- |
| `boatswain-group-web` | CDN-hosted website, Farm World and Home Designer pages |
| `boatswain-group-api` | Node.js API, Prisma client and database migrations |
| `boatswain-group-postgres` | Private PostgreSQL database for the API |

The web build runs `scripts/build-cloud-site.mjs`. It publishes only the approved public HTML pages and browser assets into `deploy/public`; it does not publish backend source, migrations, environment files, documentation or the foundation archive.

The API build installs dependencies, generates Prisma Client and compiles TypeScript. Its start command applies checked-in Prisma migrations before starting the API. The `/ready` health check verifies database connectivity.

## One-click setup

1. Merge the cloud-deployment pull request and its prerequisite pull requests into `main`.
2. Open [Render Blueprint setup](https://dashboard.render.com/blueprint/new?repo=https://github.com/boatswaingroup/boatswaingroup.github.io).
3. Connect the GitHub repository if prompted and select the `main` branch.
4. Review the three resources and their current charges before applying. The API and PostgreSQL use paid baseline plans; do not click Apply until the workspace owner accepts those costs.
5. Render generates `JWT_SECRET` and provisions the database. Keep generated secrets in Render's environment settings; never add them to GitHub or chat.
6. After the first deploy, verify the web URL, API `/health` and `/ready` endpoints, and the database connection in Render logs.

The API's CORS origin and password-reset URL are set to the Blueprint's predictable static-site hostname. If a custom domain is attached later, update both values to the final HTTPS origin and redeploy the API.

## Optional email delivery

Password-reset email delivery requires SMTP configuration. Add `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` and `SMTP_FROM` to the API service in Render's secret environment settings. Do not put credentials in this file. Until SMTP is configured and tested, password-reset delivery is not operational.

## Existing integrations and boundaries

- The customer-facing website currently calls the configured Boatswain Supabase Edge Function for its existing account, finance and marketplace flows. The Render API/Postgres service is the separately deployed Node/Prisma API; this Blueprint does not migrate the Supabase project or its data.
- No bank, virtual-account, payout or livestock-market provider credentials are provisioned by this Blueprint. Those integrations remain disabled until Boatswain completes provider onboarding and adds credentials securely.
- The 3D estate and farm experience is a browser-based Three.js concept model. Plot colours and stock markers are illustrative, not surveyed cadastral boundaries, live inventory or an allocation promise. WebXR/VR depends on a compatible headset, browser and secure HTTPS context.
- The Blueprint creates cloud resources only after a workspace owner reviews and approves the Render plan. It does not merge code, approve commercial charges, configure DNS or certify production readiness.

## Local verification

From the repository root:

```bash
node scripts/build-cloud-site.mjs
node scripts/test-cloud-site.mjs
```

For the API:

```bash
npm install --prefix backend
npm run build:api
npm run test:api
```

Run the full repository checks in GitHub Actions before merging.
