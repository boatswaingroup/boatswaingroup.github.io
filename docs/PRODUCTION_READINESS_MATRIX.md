# Boatswain Group — production readiness and release gates

**Branch:** `main`  
**Review date:** 23 December 2026  
**Purpose:** a truthful release-control checklist for the Boatswain Group estate, agriculture, finance and workforce platform. A visual prototype or passing static test is not evidence that a live business workflow is ready.

## Release rule

A module is production-ready only when its server-side data model, authorization, audit trail, customer/staff interface, failure handling, migration, automated tests, operational procedure and real-environment acceptance test are all complete. Demo data and simulated prices must be labelled and must never be represented as live business records.

## Current implementation boundary

| Area | Present in this branch | Remaining production gate |
| --- | --- | --- |
| Main Boatswain Properties site | Estate catalogue, property details, enquiries, customer registration/login, customer financial views and staff workspaces. | Verify all published property data, pricing, legal title, inventory and customer-facing disclosures against approved company records. |
| Estate plot reservations | Plot inventory, reservation and payment-plan foundations, admin inventory controls. | Survey-backed plot map, concurrency/expiry acceptance, signed allocation agreements, exact plot/title validation and end-to-end customer acceptance. |
| Property design / 3D | Home Designer, project records, 3D asset upload/access controls, design estimate endpoint, procedural estate/farm scene, WebXR controls and browser geometry tests. Three.js r170, GLTFLoader, GLTFExporter and WebXR helpers are now vendored locally to avoid CDN module-load failures; real-device WebGL initialization remains unverified. | Verify on real iOS Safari, Android Chrome and desktop GPU browsers; capture the actual initialization error; optimize model size/performance; verify upload/download permissions; complete a qualified quantity-surveyor pricing library and professional review. |
| Farm settlement / livestock | Immutable farm inventory movement ledger; supplier purchase orders and partial receiving; customer livestock BUY/SELL APIs tied atomically to the wallet ledger; approved executable quote controls; livestock/poultry/aquaculture category guard; inspection-gated customer sale requests; customer holdings and itemized 2/4/6/12-month care-plan APIs. | Apply and verify the customer trading migrations and matching Edge Function in Supabase; load physically counted company stock and verified supplier records; approve sourced/time-stamped executable quotes; record actual care delivery evidence; test provider-backed wallet funding and reconciliation end-to-end. No external live livestock price feed is integrated. |
| Customer wallet / funding | Immutable wallet ledger, balance/read APIs, verified-settlement SQL foundation, funding records, finance review queue and append-only review history; customer livestock trades use atomic wallet debit/credit only after the relevant business checks. | Select and onboard Paystack, Flutterwave or Monnify; deploy reviewed migrations and Edge Functions; implement provider-issued virtual-account creation, signed webhook verification, provider-side transaction re-query, reconciliation, reversals/chargebacks, payout controls and sandbox/live end-to-end verification. No provider is connected and no virtual account is issued. |
| Staff and workforce | Admin, Sales and Finance roles; staff directory, department/job categories, worker assignments, timesheet submission/review and append-only worker audit-event API foundations. Farm inventory, quote and sale-inspection routes are administrator-only. | Verify live Edge Function deployment and account permissions; complete contractor onboarding, attendance/payroll integration, approvals, recognition, loans, notification providers and full role/permission end-to-end tests. |
| Academy / LMS | Course authoring/publishing, 2- and 6-month programme fields, learner enrolment and lesson-progress API foundations plus public Academy UI. A live browser smoke test displayed a network-level “Failed to fetch” error on the Academy catalogue. | Verify/deploy the Academy Edge Function routes and migrations, diagnose CORS/API availability, complete assessment/attendance/instructor workflows, and validate any National Diploma awarding-body partnership before claiming accreditation. |
| Retirement, rentals and Airbnb | Not established as a complete booking/retirement product in the current application. | Property availability, occupancy calendar, booking and cancellation rules, revenue-share/return disclosures, investor suitability and legal review, payout ledger and host operations. |
| Agreements and transaction documents | Wallet transaction record/print flow and finance document procedures. | Versioned approved templates for reservations, plot sales, instalments, livestock orders, service charges, rentals, refunds, workforce contracts and consent; e-signature, document retention and delivery audit. |
| Android app | GitHub Actions has produced successful Android APK artifacts, including the build following the latest farm marketplace work. | Install and test on physical Android devices; verify secure production configuration, accessibility, signing-key custody, Play distribution and release AAB/APK provenance. |
| Operations and deployment | Local `npm run dev` orchestration; GitHub CI for API/database/browser tests; offline app-shell regression workflow; Supabase Edge Function source and read-only availability monitor. The production monitor previously targeted a retired Supabase hostname; its endpoint configuration is being corrected to the active Boatswain project and must pass a fresh runner check before scheduled monitoring is enabled. | Verify the correct Supabase project reference and restore DNS/API reachability; confirm successful Pages deployment; apply reviewed Supabase migrations; deploy the matching Edge Function; connect approved providers; configure backups/restore drill, monitoring/alerts, rate limits, incident response, domain/SSL, release rollback and security review. |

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
