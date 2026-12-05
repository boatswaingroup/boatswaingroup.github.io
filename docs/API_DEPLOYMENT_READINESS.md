# Boatswain backend deployment readiness

**Target:** Supabase project `Boatswain Properties` (`vpjqwkmnwdlbbibkzdip`, `eu-west-1`).
**Hosting rule:** Render is not part of the target architecture.
**Current status:** Not production-ready. This document is a release checklist, not evidence that the backend has been deployed.

## Current verified state

- Supabase project is healthy.
- Private Storage bucket `boatswain-project-assets` has been provisioned.
- The Supabase application schema is not yet installed; the `public` schema currently has no application tables.
- Supabase Auth has not yet been linked to the existing Boatswain customer model.
- RLS policies and customer-specific Storage policies still require implementation and negative-access tests.
- The current Express/Prisma API is a local development service. It is not a live production API and must not be configured to call localhost from GitHub Pages.
- No live payment gateway, SMTP sender or production customer data is configured.

## Target runtime

- GitHub Pages serves the static public website only.
- Supabase Auth owns user identity and sessions.
- Supabase Postgres stores application records.
- Supabase Edge Functions host authenticated business operations and verified provider webhooks.
- Supabase Storage holds private project assets and customer documents.
- The service-role key and any secret API credentials stay exclusively in protected server-side function secrets.
- The browser receives only the Supabase project URL and publishable key. RLS remains mandatory.

The Express/Prisma API must be migrated route-by-route to the Supabase runtime, or replaced by an explicitly approved alternative that still uses Supabase Auth, Postgres and private Storage. Do not leave a production dependency on a local API, localhost URL or Render Blueprint.

## Required protected settings

| Setting | Purpose |
| --- | --- |
| Supabase project URL | Public client endpoint |
| Supabase publishable key | Browser client; never grants row access without RLS |
| Supabase service-role/secret key | Edge Function only; never expose to browser or Git |
| Approved site origins | CORS allowlist |
| Auth site URL and redirect allowlist | Password recovery and email verification |
| SMTP sender configuration | Verified account emails and recovery |
| Payment provider secrets | Only after provider and merchant account approval |
| Webhook signing secret | Verify provider-originated events |
| Monitoring/alert destinations | Operational incidents |

Secrets must be entered through Supabase protected project/function settings, not committed to repository files, GitHub Pages assets, issue comments or chat.

## Database and identity release gates

1. Commit reviewed, versioned migrations for the full Boatswain data model.
2. Link Supabase Auth UUIDs to stable Boatswain customer records. Do not use email as an authorization key and do not trust user-editable metadata for roles.
3. Keep staff roles and permission changes server-controlled and auditable.
4. Enable RLS on every exposed table. Add explicit ownership policies for customer records, reservations, plans, ledger, design projects, versions and assets.
5. Add narrowly scoped staff policies and test role escalation attempts.
6. Add public read-only policies only for approved published estate/plot data.
7. Ensure payment events, ledger records, password/security data and internal audit data are not publicly readable.
8. Create private Storage policies requiring authenticated ownership of the referenced project. Test upload, download, replace, delete, cross-customer denial and expired signed access.
9. Run schema, migration, security, performance and health advisors after applying migrations.
10. Test both allowed and denied access with real customer A, customer B, staff and anonymous identities.

## API and business workflow release gates

- Validate JWTs and obtain the user identity from the verified token on every authenticated request.
- Never accept a client-provided customer ID or role as proof of authority.
- Apply server-side input validation, rate limiting, request-size limits, idempotency and safe error handling.
- Use database transactions/constraints for reservation holds, expiry, allocation, payment processing and ledger posting.
- Preserve money as integer kobo. Posted ledger entries are append-only; corrections use compensating entries.
- Verify payment webhooks cryptographically and reconcile amount, currency, provider reference, destination and transaction state before recording success.
- A browser redirect, uploaded receipt or client message is never proof of payment.
- Add operational audit logs without storing passwords, access tokens, card data, PINs or OTPs.

## Email and account recovery

- Confirm the official Boatswain sending domain and verify SPF, DKIM and DMARC.
- Configure the approved SMTP/email provider and auth redirect URLs.
- Test verification, password reset, expiry, single use, replay rejection, session revocation and delivery/bounce monitoring.
- Use generic responses that do not reveal whether an email address is registered.

## Production operations

- Confirm the Supabase plan supports the required uptime, compute, storage, egress, backup and recovery objectives. Any paid upgrade requires explicit approval.
- Define retention, backup frequency, recovery point objective and recovery time objective.
- Run a restore drill before launch; a configured backup without a tested restore is not sufficient.
- Configure uptime checks, application error reporting, database monitoring, function logs and alerts.
- Establish incident response, access reviews, credential rotation, rollback and customer support procedures.
- Run load, abuse, accessibility, mobile, browser and end-to-end tests.
- Use sandbox payment credentials and staff test accounts for a controlled pilot before enabling real customer activity.

## Production go-live checklist

- [ ] Business identity, official domain and customer support contacts confirmed.
- [ ] Legal review of property title, sale, reservation, refund, privacy and customer terms complete.
- [ ] Estate maps, survey references, plot prices, inventory and allocation rules approved.
- [ ] Farm Settlement site boundary and land-use schedule survey-verified; the 150-acre / 1,500,000 m² discrepancy resolved by authoritative records.
- [ ] Supabase migrations, Auth linking, RLS, Storage and Edge Functions deployed and independently reviewed.
- [ ] Cross-customer and role-escalation tests pass.
- [ ] Payment provider, merchant account, fees, settlement, refunds and reconciliation approved and sandbox-tested.
- [ ] Email verification and recovery tested with the official sender.
- [ ] Monitoring, backup, restore, rollback and incident response tested.
- [ ] Desktop/mobile accessibility and browser journeys pass.
- [ ] Production smoke test passes with staff test identities.
- [ ] Business owner signs off the controlled pilot and public launch.

## Explicit exclusions until their gates pass

Do not enable real plot reservations, plot allocation, payment collection, wallet funding, withdrawals, livestock trading, production inventory, customer file uploads or claims of operational Farm World capacity until their respective security, data, legal and operational controls are verified.
