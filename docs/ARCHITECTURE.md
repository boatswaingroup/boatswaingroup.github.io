# Architecture and Production Guardrails

## Reference foundation
The requested reference is demtaiwo1-eng/Winning-game- on its main branch. Inspection confirms a TypeScript/React monorepo with an eventsss123/eventsss-main workspace, a web app, an API workspace, database/Prisma scripts, automated tests and GitHub Actions workflows. Treat these as candidate patterns, not proof that every workflow or subsystem is safe or production-ready.

The source repository has no declared licence. The Boatswain project owner explicitly authorized reuse of this repository as a foundation. A complete snapshot is now stored at `foundation/Winning-game/`; the original upstream repository remains untouched. Retain applicable notices and review dependencies, code provenance and third-party rights before adapting components. The nested `.github/workflows` directory is part of the snapshot only and is not a root workflow in this repository. The compatibility workflow checks out the source into an isolated CI workspace and runs its current test/build commands; it does not deploy the source application.

## Target platform

- GitHub Pages serves the public static frontend only.
- Supabase Auth is the identity provider for customers and staff.
- Supabase Postgres stores the transactional application data and migrations.
- Supabase Edge Functions host authenticated business operations and verified provider webhooks.
- Supabase Storage stores private customer documents and design assets, with ownership-scoped policies and expiring signed access.
- The dedicated Boatswain Supabase project is the backend target. Render is not part of the target architecture.
- The current Node/Express/Prisma API is a local development implementation. Its routes must be migrated to the Supabase runtime (or an explicitly approved alternative) before customer-facing production use.
- Secrets are held only in protected Supabase function/project settings, never committed or exposed to the browser.
- Browser code may contain only the project URL and publishable key; all data access remains protected by RLS.


## Core domains
users, profiles, roles, permissions; divisions and content; estates and plots; reservations and allocations; sales agreements; instalment plans and schedule items; payment intents and events; append-only ledger entries; receipts and refunds; enquiries and inspections; support tickets; documents; notifications; audit events.

## Invariants
1. A plot cannot have two active reservations or allocations.
2. Reservation and allocation transitions must be transactional and protected by database constraints/locking.
3. Payment events are idempotent by provider reference/event identifier.
4. Financial history is append-only; corrections use compensating entries.
5. Every customer query is scoped to the authenticated customer.
6. Staff privileges are checked server-side on every sensitive operation.
7. Private documents are not stored in the public Pages bundle.
8. Secrets are held only in deployment secret storage, never committed or exposed to the browser.

## Delivery controls
Use pull requests, CI for type/lint/test/build, dependency and secret scanning, staging with payment sandbox credentials, database backups, monitoring, post-deploy smoke tests and documented rollback. Do not label the platform production-ready until these controls and end-to-end flows are verified.


## Foundation compatibility results (11 November 2026)
The isolated CI workflow successfully installed the source lockfile, ran the API checks, web tests and KYC self-test, built the web client and compiled the API. This establishes that the source snapshot can pass its current automated checks in CI; it does not establish that its event-management domain is suitable as the Boatswain property backend. The web build emits a large JavaScript chunk warning (about 814 kB before gzip). A dependency audit also reported 9 advisories (2 low, 4 moderate, 2 high and 1 critical); review and remediate these before any production reuse.


## Payment and instalment accounting foundation (13 November 2026)

The API database now has the initial accounting entities: payment plans tied one-to-one to a reservation, dated instalments, provider payment records, idempotent provider-event records, and an immutable ledger. Monetary values are stored as integer kobo (BIGINT), never floating-point naira. The migration adds positive-amount checks, unique idempotency/provider references, and a PostgreSQL trigger that rejects updates/deletes to ledger rows; corrections must be compensating entries.

This is a data-model foundation only. No payment initialization endpoint, gateway SDK, webhook endpoint, customer charge, receipt issuance, or live collection is enabled by this change. A payment is not considered paid based on a browser redirect; future confirmation must verify the provider's signed webhook and/or server-to-server transaction lookup, then atomically record the payment event, payment state and ledger entry.

The ₦350,000 figure from the initial brief is 35,000,000 kobo. It is not hard-coded as a universal deposit: each plan stores its own depositDueKobo, and a staff-approved business rule must decide whether it applies to each estate/product. Total price, deposit, instalment count and interval must be agreed before a plan is issued. No provider is selected or activated; Paystack and Flutterwave remain candidates pending merchant-account ownership, credentials, settlement and refund procedures, and explicit approval.

Before enabling any gateway, add sandbox integration tests for signature verification, duplicate and out-of-order events, amount/currency/reference mismatches, failed and refunded payments, replay attacks, concurrent webhook delivery, ledger reconciliation and customer ownership. Never store card PAN, CVV, PIN or OTP data.


### Payment-plan API boundary
Administrator-only `POST /api/staff/reservations/:reservationId/payment-plan` creates a schedule only for a currently active reservation with an approved plot price. The schedule is calculated server-side in integer kobo; the remainder is distributed across the requested instalment count without losing kobo. `GET /api/me/payment-plans` returns only the authenticated customer's plans, instalments and ledger rows. These endpoints create a proposed schedule, not a payment request or proof of payment. No customer-facing collection endpoint exists.
