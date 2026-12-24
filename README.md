# Boatswain Group website

> **Production delivery:** See [docs/PRODUCTION_DELIVERY_PLAN.md](docs/PRODUCTION_DELIVERY_PLAN.md) for the complete delivery sequence, verified starting state and mandatory go-live gates. Availability checks and incident handling are documented in [docs/PRODUCTION_MONITORING_RUNBOOK.md](docs/PRODUCTION_MONITORING_RUNBOOK.md). Current status: not production-ready. See [docs/API_DEPLOYMENT_READINESS.md](docs/API_DEPLOYMENT_READINESS.md) for the Supabase-only backend release checklist. The broader workstreams are in [docs/COMPREHENSIVE_PLATFORM_SCOPE.md](docs/COMPREHENSIVE_PLATFORM_SCOPE.md), the virtual-account release contract is in [docs/VIRTUAL-ACCOUNT-PROVIDER-CONTRACT.md](docs/VIRTUAL-ACCOUNT-PROVIDER-CONTRACT.md), and the new planning modules are documented in [docs/CONSTRUCTION_STUDIO_GUIDE.md](docs/CONSTRUCTION_STUDIO_GUIDE.md) and [docs/PROPERTY_INCOME_RETIREMENT_PLANNER.md](docs/PROPERTY_INCOME_RETIREMENT_PLANNER.md).

A mobile-first Boatswain Group platform spanning Property World, Farm World, Home Designer, Construction Studio, Animation Studio and the Customer & Settlement Centre.

## Current implementation

- Blender-authored estate/farm GLB as the primary 3D environment, with a procedural compatibility fallback, a visitor avatar (MakeHuman GLB supported with built-in fallback), plot-based starting point, keyboard/touch navigation and local demonstration animal feeding/watering interactions. Three.js r170, GLTFLoader, GLTFExporter, VRButton and their geometry utility are vendored locally under the upstream MIT licence, removing the runtime dependency on a third-party CDN; the service-worker app shell caches these modules and the main public routes while keeping API and authenticated traffic network-only.
- Responsive six-module landing page linking the property catalogue, farm settlement concept, Home Designer, Construction Studio, planned Animation Studio and customer centre.
- Boatswain Properties catalogue, search, filters and detail links based on the audited public reference site; all commercial details remain unverified until approved by the business.
- Separate Node/Express/TypeScript API and PostgreSQL/Prisma data layer.
- Customer registration/login, customer profile, customer-scoped reservation history, public estate/plot inventory reads and consent-based enquiry API.
- Farm inventory movement ledger, supplier purchase-order receiving, customer livestock BUY/SELL API, approved-quote controls, customer portfolio, sale inspection and itemized care-plan API foundations.
- Administrator-only estate and plot inventory management endpoints.
- Transactional 20-minute exact-plot reservations and customer plot picker; no payment is taken when a plot is held.
- Initial payment-plan, instalment, provider-payment, provider-event idempotency and immutable-ledger database foundation.
- Construction & Quantity Surveying Studio with bungalow, duplex, hotel, retail/warehouse, office and mixed-use BOQ templates; user-entered rates, contingency, fees, VAT, local drafts and CSV/PDF export.
- Property Income & Retirement Planner for user-entered short-stay rental scenarios, operating cash flow, break-even occupancy, and illustrative long-term contributions; no guaranteed payouts or returns.
- Workforce directory, assignments, timesheets and append-only worker audit events in the local Node/Prisma API; administrator-only worker changes and independent timesheet approval.
- Academy course authoring/publishing, two- and six-month programmes, private enrolments and lesson progress in the local Node/Prisma API.
- GitHub Actions for API/database tests, static-site regression, Chromium browser smoke test and reference-site audit.

## Important status

The Home Designer and comprehensive platform foundation from PR #29 were merged into `main` on 22 December 2026. Farm purchasing and care-plan fulfilment from PR #46, customer livestock trading from PR #48, farm staff role hardening from PR #49, and customer marketplace/care safeguards from PR #50 have also been merged. These add atomic supplier-order receiving, immutable stock movements, customer BUY/SELL APIs tied to the wallet ledger, approved-quote requirements, inspection-gated sale credits and itemized four-month care budgets. Merging source code does not apply database migrations to Supabase or deploy Edge Functions: the new farm migrations and matching API release must be applied and verified through the documented release process before those workflows are used against production data. The overall system remains a staging/preview, **not yet a production transaction system**. Keep real customer charges, virtual-account funding, plot allocation and livestock trading disabled until provider integration, verified business data, customer/staff end-to-end tests, security review, monitoring and recovery gates pass. The local development stack includes PostgreSQL, the API, customer account foundations, estate/plot inventory endpoints, reservations and payment-plan ledger structures. The dedicated Boatswain Supabase project and private asset bucket are part of the target architecture; see [Supabase API deployment readiness](docs/API_DEPLOYMENT_READINESS.md) for the exact backend release state and outstanding gates.

The landing page's 3D estate/farm model is illustrative, not a survey-accurate cadastral plan or live plot inventory. The customer livestock market is ledger-backed in source code but remains activation-gated until its database migrations, matching Edge Function, physical stock records and verified execution quotes are deployed and tested. The separate Farm World care worksheet is a planning tool, not proof that services were delivered. No live payment gateway, customer charge, virtual-account issuance or provider settlement is enabled. Before launch, confirm estate maps, plot inventory, prices, deposits, allocation rules, legal documents, payment provider credentials, reconciliation and operational controls with Boatswain.

## Farm World

The new `farm-world.html` page introduces the proposed 150-acre Boatswain Farm Settlement in Ibadan, using the supplied concept references. It presents the poster's land-use schedule, crop programme, facilities and circular farm workflow. The source images contain a discrepancy between 150 acres (about 607,028 m²) and a separate 1,500,000 m² label; the page flags this for survey confirmation. All farm layout, acreage and facility information remains conceptual until verified.

## Cross-device access

See [Cross-device access and acceptance](docs/CROSS_DEVICE_ACCESS.md) for iPhone/iPad Safari installation, Android access, offline boundaries and the physical-device release checklist.

## Local full-stack development

Requirements: Node.js 22+ and Docker Desktop (or Docker Engine with Docker Compose v2).

From the repository root:

```bash
npm ci --prefix backend
npm run dev
```

One command now:
1. Creates a private local `backend/.env` with a generated JWT secret if it does not exist.
2. Starts PostgreSQL 16 using Docker Compose on `localhost:5432`.
3. Waits for PostgreSQL readiness.
4. Generates Prisma Client and applies database migrations.
5. Starts the website and API together.

- Frontend: http://localhost:5173
- Backend API: http://localhost:5000
- API health: http://localhost:5000/health
- Database readiness: http://localhost:5000/ready
- PostgreSQL: localhost:5432 (database `boatswain`)

Press Ctrl+C to stop the frontend and API. PostgreSQL stays running with its persistent Docker volume. Stop it using `docker compose down`; remove local database data only with `docker compose down -v`. Local Docker credentials are development-only and must never be reused in staging or production.

Override ports with `WEB_PORT` and `API_PORT`, or supply a custom `DATABASE_URL`, before starting.

## Home Designer and customer design projects

The upgrade branch adds a linked Home Designer at `home-designer.html`. It supports independent ground/first/second-floor concept layers, dimensioned wall segments, rectangular and polygon room boundaries with measured area, configurable wall height/thickness, wall-hosted door/window openings, connected conceptual stair flights and upper-floor openings, movable/rotatable furniture, interior wall/floor finishes, gable/flat roof concepts, a scaled Three.js interior preview and basic WASD walk mode, browser-local drafts, JSON export and CSV estimate scenarios. Irregular room outlines are supported. Locally vendored ClipperLib performs 2D wall offsets, polygon unions and contained void deductions; the model remains conceptual and is not a certified CAD/BIM or structural validation system. The 3D preview still uses simplified wall/opening solids.

The backend adds customer-owned `DesignProject`, numbered `DesignVersion` snapshots and `ConstructionEstimate` records. Authenticated endpoints scope all project reads and writes to the signed-in customer. Estimate amounts use integer kobo arithmetic and preserve the customer's assumptions. The additive migration does not alter the existing property reservation or payment-ledger tables.

Cloud saving requires the dedicated Supabase project, a verified Supabase Auth customer link, row-level security, private Storage ownership policies and secure API functions. These controls are not yet deployed; cloud saving must remain gated for public customers. Enclosed room areas are derived from connected wall loops, unioned as polygons and reduced by fully-contained shaft/stairwell voids. Internal-wall allowance remains approximate, and estimates are user-entered scenarios, not approved quotations or BOQs. The 3D view is a concept massing preview, not a construction-ready model.

## Interactive estate and farm experience

The landing page includes an illustrative Three.js estate/farm scene with orbit controls, selectable demonstration plots, a four-stage development timeline and a WebXR VR entry point where the browser and headset support immersive VR. The scene is a product prototype, not a cadastral survey or live inventory. Exact plot geometry, availability, pricing and reservations must come from approved Boatswain inventory before sales use.


## Deployment

The GitHub Actions workflow at .github/workflows/pages.yml deploys the repository root on pushes to main.

In GitHub, open **Settings → Pages** and set **Build and deployment → Source** to **GitHub Actions**. Then inspect the Actions tab for the deployment result.

## Branding and content still needed

- Replace the temporary lettermark with the official Boatswain Group logo when supplied.
- Confirm the official names and services for divisions 3–6.
- Supply approved Boatswain Properties estate descriptions, verified images, locations, plot maps, prices and legal documents.
- Confirm the approved deposit rule and six-month instalment formula for each property; exact deposits are not published on the public website.

## Source-code and third-party rights

The design and code in this repository are independently implemented for Boatswain Group. External products such as Zillow are feature references only; no proprietary Zillow source, branding or listings are reproduced. The separate demtaiwo1-eng/Winning-game- repository has no declared licence file. The project owner has explicitly authorized reuse as a foundation; keep the source untouched and review third-party notices, dependencies and security before adapting code.


## Latest implementation update
- The public property catalogue now lists the six property pages found during the 20-page reference-site audit, with links to the original detail pages.
- Listing prices, sizes and availability are explicitly presented as values displayed on the reference website, not verified current inventory. Several source descriptions are marked as demo placeholders; confirm all facts with the business before accepting payment.
- Enquiry forms open a pre-filled WhatsApp message to the published Boatswain contact number; customers review and send the message themselves. No form data is stored by this static website.
- The official Boatswain Properties logo image is used as the temporary group mark pending the group logo.
- Automated static-site regression checks cover all six listings, contact handoff and important disclosures.


## Development branch and review

The current implementation is maintained on `main`. The full-stack local launcher and 3D estate/farm experience were merged in [PR #18](https://github.com/boatswaingroup/boatswain.github.io/pull/18); Android asset packaging was fixed in [PR #19](https://github.com/boatswaingroup/boatswain.github.io/pull/19); the farm market paper-trading preview was merged in [PR #20](https://github.com/boatswaingroup/boatswain.github.io/pull/20). The public site remains a preview; production API, database, authentication, security and operational gates are tracked in `docs/PRODUCTION_DELIVERY_PLAN.md` and `docs/API_DEPLOYMENT_READINESS.md`. Render is not part of the target architecture. See `docs/ARCHITECTURE.md` for payment safeguards and launch gates.


## Product-design improvements (13 November 2026)
- Completed a read-only TinyFish browser review of the live Boatswain Properties reference and the public group preview. Findings and caveats are recorded in `docs/TINYFISH_PRODUCT_DESIGN_AUDIT.md`.
- Added a mobile navigation menu, more useful catalogue filters (type, location and availability), visible result count, empty state and clear-filters action.
- Added lazy-loaded property imagery and meaningful alt text, plus a photographic hero treatment.
- Fixed price sorting so the cards actually reorder in the displayed grid.
- Removed provisional deposit figures from property cards after the 13 November public-site audit found that exact deposits were not published. Property details now request a written quote.
- Sign-out now revokes the current server session when the API is configured.
- Expanded Chromium smoke coverage for the filters, empty state and mobile navigation.

These design improvements are merged into `main` and deployed on the public preview.


## Property-detail and purchase-planning journey
- Catalogue cards now open an in-app property-detail view with the reference listing's displayed title, location, size, price range, status and source-page link.
- Property details do not display an unverified deposit amount as if it were a published fact.
- The detail view includes a buyer due-diligence checklist covering survey references, title review, boundaries/access, written price and instalment terms, allocation/refund conditions and official receipts.
- An illustrative planner calculates a remaining balance and equal monthly scenario from a buyer-entered written total/deposit. It rejects deposits greater than the total and does not assume an approved rate, fees or contractual terms.
- The property-specific enquiry CTA pre-fills the selected property and asks the team for verified inventory, title documents and written payment terms. It does not reserve a plot or collect money.
- Chromium smoke coverage verifies the detail navigation, warning, planner calculation/validation, prefilled enquiry, back-to-catalogue flow and the existing catalogue/mobile checks.


## Customer payment-plan dashboard
- Authenticated customers now have a dashboard section for approved payment plans, instalment due dates/statuses and the ledger entries associated with each plan.
- The display labels the deposit as the amount required by the plan, not as an amount already paid.
- Ledger credits/debits are formatted from integer kobo values without converting through floating-point arithmetic.
- Empty states distinguish between no approved plan and no provider-verified payment entries.
- This is a read-only account statement view. It does not initiate payments or issue receipts; only provider-verified ledger entries are shown as recorded payments.


## Secure account recovery
- Added rate-limited, email-based password reset with generic account-existence responses, 30-minute single-use tokens stored only as hashes, password update and revocation of all active sessions.
- SMTP and reset URL settings are deployment-only environment variables; no email credentials are committed. Password recovery is not live until a verified SMTP sender and HTTPS customer-site URL are configured.
- The customer account modal now supports requesting a reset link and completing the reset from the emailed link. Browser and API tests use mocked email delivery.


## Password recovery
The account modal now includes forgot-password and reset-link journeys. The backend stores only hashed one-time reset tokens, applies a 30-minute expiry and rate limit, uses generic account-existence responses, and revokes all active sessions after a successful password change. SMTP and the HTTPS reset URL must be configured in the hosting provider's environment before real email delivery is enabled. Automated browser/API tests use a mocked sender and do not send emails.


## Supabase backend deployment
- The dedicated Boatswain Supabase project and private design-asset bucket are provisioned.
- The application schema, Auth linking, RLS policies, Edge Functions, email delivery and payment integration remain release blockers until implemented and tested.
- See [Production Delivery Plan](docs/PRODUCTION_DELIVERY_PLAN.md) and [Supabase API deployment readiness](docs/API_DEPLOYMENT_READINESS.md). No Render services or database are part of the target architecture.


## Imported Winning-game source foundation

A complete snapshot of `demtaiwo1-eng/Winning-game-` has been copied into `foundation/Winning-game/` on `main`. The snapshot includes the upstream repository files and assets (3,864 upstream tree entries), plus a Boatswain import note. The upstream repository itself has not been modified. The copy is retained as a reference foundation; its EPHINTA/event-commerce screens and workflows are not the Boatswain product.

Useful candidate patterns include React/TypeScript, Express, PostgreSQL/Prisma, authentication, listings/enquiries, payment-ledger patterns, notifications and audit logs. Review the nested source workflows, dependency advisories, licences/notices, and remove generated or unnecessary dependencies from any production build. Never run imported payment, signing, mobile release or backup workflows against production without a separate review.

The backend and Android projects use committed npm lockfiles; CI installs with `npm ci` and fails on high or critical dependency advisories. Dependabot checks npm and GitHub Actions updates weekly.
