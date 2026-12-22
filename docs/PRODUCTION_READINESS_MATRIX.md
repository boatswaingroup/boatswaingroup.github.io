# Boatswain Group — production readiness and release gates

**Branch:** `codex/boatswain-experience-upgrade`  
**Review date:** 21 December 2026  
**Purpose:** a truthful release-control checklist for the Boatswain Group estate, agriculture, finance and workforce platform. A visual prototype or passing static test is not evidence that a live business workflow is ready.

## Release rule

A module is production-ready only when its server-side data model, authorization, audit trail, customer/staff interface, failure handling, migration, automated tests, operational procedure and real-environment acceptance test are all complete. Demo data and simulated prices must be labelled and must never be represented as live business records.

## Current implementation boundary

| Area | Present in this branch | Remaining production gate |
| --- | --- | --- |
| Main Boatswain Properties site | Estate catalogue, property details, enquiries, customer registration/login, customer financial views and staff workspaces. | Verify all published property data, pricing, legal title, inventory and customer-facing disclosures against approved company records. |
| Estate plot reservations | Plot inventory, reservation and payment-plan foundations, admin inventory controls. | Survey-backed plot map, concurrency/expiry acceptance, signed allocation agreements, exact plot/title validation and end-to-end customer acceptance. |
| Property design / 3D | Home Designer project/version records, private GLB asset access, indicative estimate endpoint, procedural estate/farm navigation, touch/keyboard controls and persisted authenticated farm-world interaction history are present. | Validate complete design journeys and 3D assets on actual iOS/Android/desktop devices; optimize model size/performance; verify every upload/download permission; connect saved designs to verified cadastral plot data and approved quantity-surveyor pricing. |
| Farm settlement / livestock | Main now includes append-only inventory movements, stock balances, supplier purchase orders with partial receiving, admin-controlled receiving, sourced/indicative market quote records, persistent itemised care plans and authenticated 3D farm interaction history. PostgreSQL regression tests cover incremental orders, partial/full receiving, overselling rejection, immutable movements and four-month care-plan creation. The customer-facing market remains a paper-trading simulation. | Apply and verify the farm migrations in the target Supabase project; connect customer orders/holdings to the operational ledger; implement verified customer sale/withdrawal settlement; add ownership certificates, mortality/loss and reserved-stock workflows; integrate a named, approved market data source; validate care costs with farm operations. |
| Customer wallet / funding | Ledger-backed wallet balance function, verified settlement SQL, funding records, finance review queue and append-only review history. | Select provider, merchant approval, virtual-account issuance, signed webhook adapter, transaction re-query, reconciliation, reversal/chargeback compensating entries, migration deployment and end-to-end sandbox/live verification. |
| Staff and workforce | Main includes Prisma workforce models and API workflows for worker directory, assignments, timesheets and append-only audit events; the workforce/academy Supabase migration and PostgreSQL regression test are present. | Complete the production Supabase API parity, employer/contractor onboarding, attendance/payroll and contract records, approval workflows, merit/recognition, loans and notification integrations; deploy migrations and verify staff role boundaries against production data. |
| Academy / LMS | Main includes Prisma course, lesson, enrolment and lesson-progress models/API foundations, plus a workforce/academy Supabase migration and migration regression test. | Complete learner/tutor workflows, publish approved 2- and 6-month curricula, assessments, attendance, certificate issuance and verification; any National Diploma claim requires a verified accredited partner and formal approval. |
| Retirement, rentals and Airbnb | Not established as a complete booking/retirement product in the current application. | Property availability, occupancy calendar, booking and cancellation rules, revenue-share/return disclosures, investor suitability and legal review, payout ledger and host operations. |
| Agreements and transaction documents | Wallet transaction record/print flow and finance document procedures. | Versioned approved templates for reservations, plot sales, instalments, livestock orders, service charges, rentals, refunds, workforce contracts and consent; e-signature, document retention and delivery audit. |
| Android app | Android project/build path requires independent verification. | Reproducible release build, secure configuration, device testing, accessibility, signing key custody, Play distribution and APK/AAB artifact verification. |
| Operations and deployment | Local `npm run dev` orchestration and GitHub CI. Supabase Edge Function integration is present in the branch. | Production environment variables/secrets, deployed reviewed migrations, backups/restore drill, monitoring/alerts, rate limits, incident response, domain/SSL, release rollback and security review. |

## Mandatory finance controls

1. No provider credentials in source control, client JavaScript, customer-visible forms or APK resources.
2. A customer virtual account is assigned only by an approved provider adapter after required customer consent and identity checks.
3. A customer receipt or screenshot is not proof of provider settlement.
4. Verify provider signature, transaction state by provider-side lookup, amount, currency, account mapping, customer mapping and unique transaction identity before settlement.
5. Store provider events idempotently. Duplicate and out-of-order events must not create duplicate credits.
6. Preserve original ledger entries. Reversals require a separate, authorised compensating ledger transaction; never delete or edit a settled credit.
7. Staff finance reviews are append-only notes and must never change wallet balances.
8. Reconcile daily provider events, settlement reports and ledger totals; alert on unmatched, reversed, delayed and duplicated items.

## Required farm and livestock controls

1. Distinguish company-owned inventory, customer-owned holdings, reserved stock, sold stock, mortality/loss and stock in transit.
2. Every inventory change must have a source document, responsible actor, timestamp, quantity, unit, valuation and reason.
3. Preserve original purchase cost separately from current market valuation and sale price.
4. Market prices need a named source, currency, unit, observation timestamp and stale-data indicator. Until a source is integrated, display demo/simulated prices only.
5. Orders must be idempotent and must not allow overselling. Increasing an order must append the additional quantity and preserve prior order documents.
6. Four-month feeding, veterinary, labour, maintenance and service charges must be explicit, itemized schedules approved by operations; never silently deduct estimates from customer balances.
7. Sale proceeds must pass through the verified ledger. Customer withdrawals need separate authorization, destination validation and audit trail.

## Test and release gates

- [ ] Unit and integration tests for each business workflow, including invalid inputs and permission failures.
- [ ] PostgreSQL migrations tested from an empty database and from the previous production schema.
- [ ] Concurrency tests for plot reservation, inventory orders and duplicate funding events.
- [ ] Browser tests for desktop, tablet and mobile breakpoints.
- [ ] Real-device 3D tests on iOS Safari and Android Chrome; no WebGL support must fail gracefully.
- [ ] Accessibility review for keyboard navigation, contrast, labels, focus and screen readers.
- [ ] Security review for authentication, role changes, session revocation, file access, secrets and rate limits.
- [ ] Backup restoration and rollback rehearsal.
- [ ] Finance, property/legal, farm operations and customer support sign-off.
- [ ] Production release notes and rollback plan approved.

## Known CI caveat

The GitHub Actions full-stack smoke test previously failed at a shell pipeline that allowed `curl` to exit with code 23 when `grep -q` closed the pipe early. The check now downloads the page to a temporary file before asserting its API configuration. The rerun must pass before the development-stack smoke test is considered green.

## Release decision

Do not label the complete Boatswain Group platform production-ready until every applicable release gate above has evidence attached to the pull request. A module can be released independently once its own gates pass and its integration boundaries are safe.
