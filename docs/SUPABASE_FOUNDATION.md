# Boatswain Supabase foundation

## Project

- Project: `Boatswain Properties`
- Project ref: `vpjqwkmnwdlbbibkzdip`
- Region: `eu-west-1` (Ireland)
- API URL: `https://vpjqwkmnwdlbbibkzdip.supabase.co`

This is a new, dedicated project. Do not point Boatswain at the STEM or Masses Coalition projects.

## Provisioned in Stage 1

- Created the Supabase project and verified that it reached `ACTIVE_HEALTHY`.
- Confirmed the application schema was initially empty.
- Created private Storage bucket `boatswain-project-assets`.
- Restricted each object to 15 MiB and limited accepted MIME types to GLB, glTF JSON and JSON/octet-stream.
- Confirmed Supabase Security, Performance and Health advisors returned no lints immediately after provisioning.

The project currently has no application tables or migrations other than `boatswain_private_assets`. No object-level access policies have been added yet, so browser uploads and downloads remain denied. This is intentional until the application has a verified Supabase Auth identity linked to its Boatswain customer and project ownership record. Do not make this bucket public to work around authorization. Security and health advisors returned no lints at the latest check.

The matching idempotent bucket migration is in `supabase/migrations/20261205100000_boatswain_private_assets.sql`.

## Existing application architecture

The current API is Express + TypeScript + Prisma. Its customer authentication currently uses application-issued JWTs and database sessions. Supabase Auth must be introduced with a deliberate customer-linking path; do not assume the current Boatswain customer IDs are Supabase Auth UUIDs, and do not trust editable user metadata for authorization.

The current Prisma model stores uploaded GLB bytes in PostgreSQL. The intended target is:
- PostgreSQL for project, version and asset metadata;
- private Supabase Storage for GLB bytes;
- Supabase Auth for customer identity;
- ownership checks on every project and asset operation;
- RLS policies for direct client access, with no service-role key in browser code.

## Required secure configuration before API cutover

The project URL and publishable key are public client configuration. The database password, database connection string, secret API key and any service-role credential are private server-side secrets and must never be committed or placed in a `NEXT_PUBLIC_*` variable.

The current Express API still requires `DATABASE_URL` and `JWT_SECRET`, but Render is not part of the target architecture. The API must be moved to Supabase Edge Functions and/or secure database operations, or hosted in another explicitly selected Supabase-compatible runtime, before the public site can rely on it. Keep database credentials and secret keys server-side only. Do not paste credentials into source files or chat.

## Hosting boundary

The public static website can remain on GitHub Pages. Render is not part of the target architecture. The existing Express API is not automatically hosted by GitHub Pages; API routes must be migrated to Supabase Edge Functions and/or secure Supabase database operations before the live website is switched over.

## Safety gates

- Do not import customer or payment data into this new project without a separately approved migration plan.
- Do not enable public bucket access.
- Do not deploy a service-role key to the browser.
- Do not switch the live website to this backend until Auth, RLS, database schema, storage ownership, and end-to-end tests pass.
- Keep PR #29 open; no merge or production deployment is authorized by this Stage 1 setup.
