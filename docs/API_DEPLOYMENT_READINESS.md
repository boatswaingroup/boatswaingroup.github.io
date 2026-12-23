# Boatswain Supabase API deployment readiness

**Target project:** `Boatswain Group` — `qjhhyspzanbvyayvtsiv` (`eu-west-1`).
**Production API:** `https://qjhhyspzanbvyayvtsiv.supabase.co/functions/v1/boatswain-api`.
**Production website:** `https://boatswaingroup.github.io/` (GitHub Pages deployment is managed from `main`).
**Hosting rule:** Render is not part of the target architecture.

## Verified deployment state — 23 December 2026

- Supabase project is `ACTIVE_HEALTHY`.
- All 41 recorded Supabase migrations are applied, including estate/plot inventory, reservations, customer accounts, the full-ledger wallet balance, finance review history, farm inventory/trading/care foundations, workforce and Academy.
- RLS is enabled on all 41 public tables (41/41); none of the public tables are left without RLS. Anonymous clients can read only published estate/plot catalogue records. Direct anonymous access to `Customer` is denied. Authenticated customer reads are scoped through the private `current_boatswain_customer_id()` mapping function.
- Supabase Auth user creation triggers a server-side customer profile with the default `CUSTOMER` role. Privileged roles must be assigned through trusted administrative operations; never use editable user metadata for roles.
- The `boatswain-project-assets` Storage bucket is private. Object policies bind each object to the owning design project.
- After the customer approval and wallet migrations, Supabase security and health advisors report no findings. Performance advisor reports unused-index informational notices on the empty project; indexes are retained for intended query paths until real workload data justifies tuning.
- Edge Function `boatswain-api` is deployed and active (Supabase reports version 2). Its deployed `index.ts` content was compared with `main` and matched exactly at the latest check.
- The function validates bearer tokens with Supabase Auth before any protected account route. It uses a server-side Supabase secret key; the key is not in the repository or browser.
- The production availability monitor passed against the active project: `/health`, `/ready`, public estates catalogue and Academy catalogue all returned their expected responses. PostgreSQL CI covers owner bootstrap, customer approval, role enforcement, farm inventory, finance settlement, workforce and Academy migrations. A live customer sign-up/verification journey has not yet been completed.
- The customer website and Home Designer integration are on `main`; local Three.js modules are vendored, and the Android package includes the 3D runtime assets.

## Current API routes

### Public

- `GET /health` and `GET /ready` — API/database readiness.
- `GET /api/estates` — published estate catalogue.
- `GET /api/estates/:slug/plots` — available plots for a published estate.
- `POST /api/enquiries` — validates contact consent and details, rate-limits by hashed source IP, and stores the enquiry.

### Authenticated customer

- `GET /api/me` — safe customer profile.
- The profile response includes the authoritative account status. Pending customers can sign in to review their status and browse the public catalogue, but server-side guards reject plot holds, cloud design writes/uploads/deletes/estimates, and Academy enrolment/progress changes until the customer is ACTIVE. The local Node/Prisma API applies the same policy and has regression tests for pending-account denial.
- `GET /api/me/reservations` — the signed-in customer's reservations.
- `GET /api/me/payment-plans` — payment plans and related ledger entries.
- `GET /api/me/wallet` — NGN balance aggregated across the complete immutable ledger; returns the latest 100 entries and indicates whether older entries remain.
- Customers can print a transaction record for a wallet ledger entry; this is not represented as a bank-issued receipt or tax invoice.
- `GET /api/me/virtual-account` — shows provider-issued account details only when an account is actually active; otherwise returns a clear unavailable state.
- `GET/POST /api/me/design-projects` — list and create owned projects.
- `GET/PUT /api/me/design-projects/:projectId` — load the latest version and save a new version.
- `GET/POST /api/me/design-projects/:projectId/assets` — list/upload GLB assets.
- `GET /api/me/design-projects/:projectId/assets/:assetId/content` — download an owned GLB.
- `DELETE /api/me/design-projects/:projectId/assets/:assetId` — delete an owned GLB.
- `POST /api/me/design-projects/:projectId/estimates` — save an indicative estimate.

### Staff

- `GET/POST /api/staff/estates` — administrator estate inventory.
- `POST /api/staff/estates/:estateId/plots` — add a plot.
- `PATCH /api/staff/plots/:plotId` — update a plot.
- `GET /api/staff/enquiries` — active SALES/FINANCE/ADMIN enquiry inbox.
- `GET /api/staff/finance/summary` and `GET /api/staff/finance/fundings` — finance/admin-only incoming provider-funding dashboard, aggregate totals and paginated funding records.
- `GET/POST /api/staff/finance/fundings/:fundingId/reviews` — append-only finance review history (`MATCHED`, `INVESTIGATING`, `ESCALATED`). Review notes never settle funding or change wallet balances.
- Operating procedure: `docs/FINANCE_FUNDING_OPERATIONS.md` defines role permissions, review dispositions, customer transaction documents and exception handling.
- Provider decision brief: `docs/PAYMENT_PROVIDER_SELECTION.md` compares Paystack, Flutterwave and Monnify's current Nigerian virtual-account requirements; no provider is selected yet.
- `PATCH /api/staff/customers/:customerId/role` — audited CUSTOMER/SALES/FINANCE assignment; ADMIN role remains owner-controlled.
- `GET /api/staff/customers`, `PATCH /api/staff/customers/:customerId/status`, `PATCH /api/staff/customers/:customerId/role` and `GET /api/staff/customers/:customerId/reviews` — administrator customer approval, role assignment, suspension and review history with mandatory reasons.

### Transactional database functions

- `create_plot_reservation` locks the plot row, expires stale holds and creates a 20-minute hold atomically. A second active hold is rejected.
- `settle_verified_wallet_funding` posts an immutable ledger credit once, and returns the existing entry on repeat calls. It is callable only by the server role after a payment provider webhook has been cryptographically verified.

## Required protected settings and outstanding work

| Setting / task | Status |
| --- | --- |
| Supabase project and private Storage bucket | Provisioned |
| Application schema and RLS | Applied; security and health advisors clean |
| Supabase Auth customer trigger | Applied; isolated PostgreSQL regression tests pass; live customer sign-up and verification still need testing |
| Auth Site URL and allowed redirect URLs | Must be confirmed for the official production domain |
| Verified SMTP sender (SPF/DKIM/DMARC) | Not configured/verified |
| Supabase Edge Function API | Active; deployed source matches `main`; health, readiness, estate and Academy public checks pass |
| Production customer account | No Auth users or Customer profiles exist; first owner bootstrap record is `FAILED` because the corrected invitation has not yet been sent |
| Customer KYC evidence workflow | Not implemented; accepted document types, private upload, reviewer evidence and retention policy need owner/legal approval |
| Estate/plot inventory | No live estate or plot records yet; awaiting verified company records |
| Payment provider merchant account and webhook secret | Not selected/configured |
| Virtual-account issuance and provider webhook | Not implemented; no real account number is shown |
| Wallet funding settlement | Database idempotent settlement function is ready; provider verification adapter is not; no virtual accounts or funding records exist |
| Full-ledger wallet balance | Migration applied; deployed Edge Function source matches `main`; live customer balance acceptance test remains outstanding |
| Printable wallet transaction records | Customer dashboard generates a clearly labelled printable ledger record; this is not a bank receipt or tax invoice |
| Finance funding review workflow | Append-only migration applied; scoped API and dashboard source are on `main`; live Finance-role acceptance test remains outstanding |
| Production monitoring | Corrected public availability monitor passes; backup/restore rehearsal and alert ownership remain outstanding |
| Official support, privacy and customer contracts | Require business approval |

## Security requirements

- Keep the service-role/secret key only in protected Supabase Edge Function secrets. Never commit it or expose it to browser code.
- The browser may use only the project URL and publishable key. RLS is mandatory.
- Every protected request must derive its user from a verified Supabase Auth token. Never trust a client-supplied customer ID or role.
- Keep `Customer.role` server-controlled. New Auth users receive only `CUSTOMER`; the staff console may assign SALES/FINANCE with an audit reason, but ADMIN is owner-controlled.
- Finance staff may read incoming provider funding records and append investigation notes only. They cannot create wallet credits, settle or reverse transfers, manage customer roles, or change account approval. Finance review events are append-only.
- Account approval status is audited, but KYC document collection/verification is not yet implemented. Do not approve a real buyer until the business-approved identity checks have been completed and recorded.
- Keep enquiries, password-reset data, sessions and payment provider events inaccessible to browser roles.
- Never display a pending virtual account number. Never invent account details.
- A client redirect, uploaded receipt or unverified webhook is not proof of payment.
- Ledger entries are immutable; correct errors with compensating entries.
- All financial amounts are integer kobo. Reconcile amount, currency, destination and provider transaction reference before settlement.
- Keep private project assets in private Storage and enforce project ownership on every API route.

## Production go-live checklist

- [ ] Confirm official website domain and set Supabase Auth Site URL and redirect allowlist.
- [ ] Configure and test verified email delivery and account recovery.
- [ ] Complete customer sign-up, confirmation, sign-in, profile, sign-out and password-reset journeys using a controlled test account.
- [ ] Test customer A/customer B isolation for profile, reservations, wallet, payment plans, projects, versions, assets and virtual accounts.
- [x] Run Supabase security/performance/health advisors after the latest migrations; security and health advisors clean. Independent human review of RLS and Storage policies remains required.
- [ ] Load company-approved estate, plot, price, availability, survey and title records.
- [ ] Select and contract a payment/virtual-account provider; configure merchant credentials and signed webhooks; test replay, duplicate, delayed and out-of-order events.
- [ ] Verify reservation, expiry, cancellation and allocation workflows with concurrent requests.
- [ ] Configure monitoring, alerts, backup retention, restore testing, incident response and rollback.
- [ ] Complete mobile, accessibility, browser, load and security testing.
- [ ] Approve the controlled pilot and public launch.

**Current release decision: NOT PRODUCTION READY.** The backend foundation is deployed and key controls have been smoke-tested, but authentication email configuration, real customer journeys, verified business inventory, provider integration, operations and independent release approval remain outstanding.
