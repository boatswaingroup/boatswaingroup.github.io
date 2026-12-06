# Boatswain Production Delivery Plan

**Status:** Active delivery plan; not a production approval.
**Source branch:** `codex/boatswain-experience-upgrade`
**Production backend target:** dedicated Supabase project `vpjqwkmnwdlbbibkzdip` (`eu-west-1`)
**Public web target:** existing GitHub Pages deployment from `main`
**Explicit exclusion:** Render is not part of the target architecture.

## Production definition

The broader product requirements are preserved in [Comprehensive Platform Scope](COMPREHENSIVE_PLATFORM_SCOPE.md). The supplied farm settlement visuals and data caveats are captured in [Farm World Visual Reference](FARM_WORLD_VISUAL_REFERENCE.md). The Nigerian virtual-account provider comparison is in [Payment Provider Decision](PAYMENT_PROVIDER_DECISION.md). That scope remains the roadmap source; this delivery plan records implementation sequence and verified release evidence.

Boatswain is production-ready only when the public website, authenticated customer application, staff operations, property inventory, reservation workflow, financial ledger, design projects, private asset storage, and operational modules work together against the same controlled production data. A successful static-site build or browser demo is not a production release.

Do not accept real customer money, reserve or allocate real plots, publish unverified inventory, or represent proposed Farm World facilities as operational until the relevant release gates below are evidenced.

## Verified starting point (6 December 2026)

- Repository: `boatswaingroup/boatswaingroup.github.io`; default branch: `main`.
- Active development remains PR #29 on `codex/boatswain-experience-upgrade`; it is not merged or deployed to GitHub Pages.
- The dedicated Supabase project `Boatswain Properties` is `ACTIVE_HEALTHY` in `eu-west-1`.
- Versioned Supabase migrations now create the customer, estate, plot, reservation, enquiry, payment plan, instalment, payment, payment-event, ledger, session, password-reset, design project/version/asset, construction estimate, virtual-account and wallet-funding tables.
- The private `boatswain-project-assets` Storage bucket is provisioned. GLB asset binaries are stored in private Storage; Postgres stores project-scoped metadata and object paths.
- RLS is enabled across application tables. Published estate/plot reads are public; customer financial, reservation, design, wallet and virtual-account reads are customer-scoped. Enquiries, sessions, password-reset tokens and provider events are not directly accessible to browser roles.
- Supabase Auth customer synchronization is installed: new Auth users receive a Boatswain customer record with default `CUSTOMER` role and `PENDING` account status. Active administrators can review account status and assign CUSTOMER/SALES/FINANCE roles with audited reasons; owner ADMIN accounts are protected from staff-console changes. Active SALES/FINANCE/ADMIN accounts have the staff enquiry inbox. Plot reservation holds require an approved customer account. Customer password hashes are no longer required for Supabase-managed accounts.
- The Supabase Edge Function `boatswain-api` is deployed (version 8). It provides public catalogue/enquiry routes, authenticated customer reads, design-project/version/asset routes, estimates, atomic plot holds, staff inventory routes, and read-only wallet/virtual-account views.
- Live smoke checks passed for API health, public estate catalogue, CORS, unauthenticated account-route denial, anonymous customer-table denial, and enquiry submission. The test enquiry was removed after verification.
- Database transaction tests passed for rejecting a second active hold on the same plot and for idempotent wallet-funding settlement. The wallet settlement test ran inside a rolled-back transaction; no QA wallet records were retained.
- Security advisor checks on the current schema reported no findings before the latest wallet additions. Re-run the advisors and CI after the current schema changes.
- PR #28's virtual-account concept has been adapted into the current Supabase data model and read-only customer views. Provider account issuance and signed webhooks remain unimplemented; no bank account number is generated or displayed unless a provider has actually issued an active account.
- PR #25's broader scope remains a roadmap input, not evidence that every planned module exists.
- No production customer data has been imported. No verified estate/plot inventory or surveyed Farm Settlement boundary has been loaded. No live payment provider, verified SMTP sender, production auth redirect configuration or authenticated customer end-to-end test account is configured.

## Target architecture

1. GitHub Pages serves only public, non-sensitive web assets.
2. Supabase Auth is the identity provider for customer and staff sessions.
3. Supabase Postgres stores the application domain data.
4. Row Level Security (RLS) protects all exposed tables; authorization is based on trusted database role mappings, never user-editable metadata.
5. Supabase Storage keeps private customer design files and documents. The bucket is private and every object path is ownership-scoped.
6. Supabase Edge Functions provide authenticated server-side workflows, webhooks and privileged transactional operations. Service-role credentials remain server-side only.
7. The existing Prisma/Express code is migrated deliberately: either adapt its server-side data/auth integration to Supabase without creating a second identity system, or port each API capability to Edge Functions. Do not leave an unhosted API or ship frontend calls that depend on localhost.
8. GitHub Actions runs static, API, database, security and real-browser regression suites. Production deployments are gated and observable.

## Delivery phases and exit criteria

### Phase 0 — Stabilise the source of truth
- Review PR #29 against current `main`, including every changed file, dependency, migration, and workflow.
- Reconcile PR #28 and PR #25 without merging overlapping or stale changes blindly.
- Remove stale Render instructions and manifests; document the Supabase runtime and deployment model.
- Require CI green, no unresolved high-severity security findings, and independent review before merge.

### Phase 1 — Supabase database and identity
- Design and commit versioned migrations for the full application schema.
- Preserve the existing domain model: customers, roles, estates, plots, reservations, payment plans, instalments, payments, provider events, immutable ledger, enquiries, password recovery, design projects, versions and estimates.
- Link each application customer to a Supabase Auth user using a stable unique identity mapping. Do not rely on email alone for authorization and do not copy plaintext or reusable passwords.
- Keep role/permission assignments server-controlled. Add MFA and staff access review gates for privileged operations.
- Enable RLS on every exposed table and test both positive ownership access and cross-customer denial.
- Create and verify private Storage object policies for upload, download, update and delete.
- Apply migrations to a non-production branch/environment first; run schema, constraint, RLS, storage and advisor checks before production schema changes.

### Phase 2 — Backend and business workflows
- Replace the custom login/session dependency with Supabase Auth validation, or document and prove a safe transitional bridge before any customer release.
- Implement server-side authorization for customer, sales, finance and administrator operations.
- Complete the customer KYC evidence workflow only after the owner approves required identity documents, private storage, reviewer process, retention and privacy terms. Current account-status approval is not a substitute for KYC verification.
- Implement atomic plot holds, expiry/release, reservation conversion, allocation and concurrency protections.
- Keep financial entries append-only and monetary arithmetic in integer kobo.
- Integrate a payment provider only after the business confirms merchant ownership, currency, fees, settlement, refund, chargeback and reconciliation rules.
- Verify signed webhooks, server-to-server payment status, amount/currency/reference, duplicate/replay and out-of-order events before posting ledger entries.
- Implement verified email delivery and password recovery; never expose whether an account exists.
- Add audit trails, rate limits, abuse protection, idempotency and operational alerts.

### Phase 3 — Home Designer and construction
- Complete project create/read/update/version restore and cloud asset flows.
- Move GLB binary data from Postgres bytea to private Storage with metadata in Postgres; enforce per-project ownership, limits, checksums and signed access.
- Verify all floor, wall, opening, room-union, void, stair and export behaviours with regression fixtures.
- Connect designs to real estate/plot records only when the selected estate and plot are approved.
- Label estimates as indicative scenarios until a qualified professional and approved pricing source validate them.
- Keep structural, fire, accessibility, planning and building-code certification outside the scope of an illustrative editor unless separately engineered and professionally approved.

### Phase 4 — Property and Estate operations
- Load only business-approved estate, plot, survey, title, price, availability and allocation records.
- Validate plot uniqueness, reservation expiry, concurrent booking and allocation transitions at database level.
- Add staff workflows for inventory approvals, document review, enquiries, inspections, customer communications and dispute handling.
- Test every customer journey against production-like data without creating real reservations or charges.

### Phase 5 — Farm World operations
- Preserve the supplied Boatswain Farm Settlement references and forest-green/gold/cream visual identity.
- Keep the 150-acre schedule conceptual until a survey validates boundaries and land use.
- Resolve the source-art discrepancy: 150 acres is about 607,028 m², while one masterplan image separately says 1,500,000 m².
- Do not invent the remaining 14 acres in the crop schedule; the listed crop allocations account for 48 of the 62 crop acres.
- Build districts, plots, crop blocks, livestock, aquaculture, machinery, water, energy, storage, processing, operators, production cycles and maintenance as separate records.
- Do not show projected facilities, yields, livestock or agricultural market prices as live operational facts.

### Phase 6 — Remaining platform modules
- Construction Studio: approved materials catalogue, quantity calculations, labour/equipment, cost versions and progress evidence.
- Animation Studio: scene timelines, keyframes, camera paths, lighting, day/night, asset import/export and walkthrough reliability.
- Customer & Settlement Centre: account statements, reservations, approved plans, verified payments, support, documents and notifications.
- Agribusiness marketplace: verified seller identity, stock ownership, pricing, orders, fulfilment, returns and payment reconciliation. Demo/paper trading must be clearly separated from real transactions.
- Workforce, academy, rental, loans/retirement and other previously requested modules must each have their own requirements, permissions, accounting and release gates; do not surface non-functional controls as live features.

### Phase 7 — Production operations and launch
- Confirm official domain, email sender, support contacts, privacy/terms, refund/reservation/allocation contracts and legal approvals.
- Select the Supabase plan and retention/backup configuration needed for the required uptime, point-in-time recovery and restore objectives; no paid upgrade is made without approval.
- Configure secrets only in protected project settings; rotate any credential exposed in development history.
- Establish monitoring, error reporting, uptime checks, audit review, incident response, backup verification, restore drills and rollback.
- Run load, security, accessibility, mobile, browser and end-to-end tests.
- Use a controlled pilot with staff/test accounts and sandbox payments before public customer activation.
- Release only after a signed go-live checklist and an independently reviewed production smoke test.

## Non-negotiable safety rules

- Never put Supabase service-role or secret keys in the browser, public repository or logs.
- Never trust client-supplied customer IDs, roles, prices, payment status, plot availability or ledger values.
- Never use editable user metadata for authorization.
- Never allow a browser redirect alone to mark a payment as paid.
- Never update or delete a posted ledger entry; correct it with a compensating entry.
- Never expose private customer files through public URLs.
- Never treat concept artwork, estimates, paper-trading data or placeholder inventory as verified facts.
- Never migrate or delete existing customer/payment data without an approved, tested migration and recovery plan.
- Never merge or deploy a release with failing checks or unresolved critical security issues.

## Business decisions and evidence still required

- Official Boatswain legal entity, domain and public contact channels.
- Verified estate surveys, plot maps, titles, prices, inventory and allocation/refund rules.
- Approved payment provider, merchant account, fees, settlement account, refund and reconciliation procedures.
- Verified sender email, support operations, privacy notice and customer contracts.
- Surveyed Farm Settlement boundary, approved acreage allocation, facility plans, operators and implementation phases.
- Production availability target, retention period, recovery point objective and recovery time objective.
- Approval of any paid hosting, Supabase plan upgrade, payment gateway or third-party service.

## Current release status

**NOT PRODUCTION READY.** The public preview and development tests are useful foundations, but the Supabase application schema, Supabase Auth integration, RLS, backend runtime, real business data, payment integration, operational controls and production recovery evidence are outstanding.
