# Boatswain Farm Settlement — reference scope

## Supplied visual references

The current design brief is based on these three user-supplied images:

1. `Boatswain Farm Settlement Poster.png` — portrait poster with the 150-acre land-use schedule, crop programme and 19 numbered facility concepts.
2. `Boatswain Farm Settlement Masterplan.png` — landscape masterplan showing a central access spine, residential clusters, agricultural production, livestock, processing, storage, utilities and community facilities.
3. `Boatswain Farm Settlement Masterplan(1).png` — square poster showing the crop and facility schedule, machinery depot, fruit orchard and circular farm ecosystem.

The images are reference artwork supplied in the conversation. They are not yet stored as public website assets in this repository. Additional images can extend the visual library and detail for each district.

## Project identity and stated concept

- Name: Boatswain Farm Settlement.
- Positioning: 150-acre integrated mechanised agricultural city.
- Location stated in the artwork: Ibadan, Oyo State, Nigeria.
- Themes: food security, wealth creation, sustainable agriculture, community prosperity.
- The proposal combines housing, farming, business and shared infrastructure.

## Land-use schedule transcribed from the portrait poster

| Category | Acres |
|---|---:|
| Crop plantations | 62 |
| Residential estates | 25 |
| Roads and green corridors | 18 |
| Livestock and aquaculture | 10 |
| Feed mill | 4 |
| Greenhouse and nursery | 5 |
| Market and abattoir | 6 |
| Farm input market | 2 |
| Food storage and cold chain | 5 |
| Energy farm | 3 |
| Water and biogas | 3 |
| Waste management | 2 |
| Community and training | 5 |
| **Total** | **150** |

The 150-acre conversion is approximately 607,028 m² (60.70 hectares).

## Crop programme

The references explicitly allocate:
- Maize — 10 acres
- Cassava — 8 acres
- Rice paddies — 6 acres
- Beans and soybeans — 5 acres
- Cocoa agroforestry — 5 acres
- Banana and plantain — 4 acres
- Vegetable fields — 4 acres
- Tomatoes and onions — 3 acres
- Watermelon and cucumber — 3 acres

These specified crop figures total 48 acres. The broader crop-plantation allocation is 62 acres. Fruit orchard is named in the square masterplan poster but no orchard acreage is specified. Do not invent the remaining crop allocation.

## Facility concepts shown

Greenhouse and nursery; mechanised machinery depot; livestock village; aquaculture; feed mill; agro-processing and wholesale market; grain silos and cold-chain storage; solar farm and biogas energy plant; water treatment, reservoir and irrigation; compost and waste management; farm academy, laboratory, clinic and staff housing; residential homes; estate hospital; supermarket; farm market; recreation centre; roads and green corridors.

## Important measurement discrepancy

The landscape masterplan graphic states a total of 1,500,000 m² while also describing the project as 150 acres. These figures are inconsistent: 150 acres is approximately 607,028 m². The website uses the 150-acre schedule as the stated concept total and flags the square-metre discrepancy for confirmation. Do not silently reconcile or publish 1,500,000 m² as the site area.

## Product and data rules

- Mark all plans, acreage, facility positions and visuals as **conceptual / proposed** until verified.
- Do not represent illustrative plots, facilities, prices, production volumes or availability as live inventory.
- Do not publish surveyed boundaries, engineering dimensions, title status, approvals or operational capacity without verified source records.
- Keep the future Farm World records separate from the existing estate/plot inventory until the business confirms the legal site boundary and land-use plan.
- Build the future module around independently managed districts, plots, crop blocks, facilities, operators, production cycles and project phases.
- Keep the visual style aligned with Boatswain forest green, gold and cream, with restrained layouts and mobile-first controls.

## Implementation sequence

1. Confirm site boundary, acreage and land-use schedule against a survey.
2. Define districts and their relationships to the masterplan.
3. Create the Farm World project record and versioned plan.
4. Add crop blocks, livestock, aquaculture and facility registers.
5. Add phase, operator, asset, production and maintenance records.
6. Add cost and operational dashboards only when source data is verified.


## Farm inventory ledger implementation status

The database foundation now includes a controlled asset register for cattle, chickens, horses and fish; purchase orders with separate order lines; append-only stock movements; separately timestamped market observations; and four-month care-plan and cost records.

Operational rules:

- The stock balance is derived from signed movement entries. A new order line is additive; it does not overwrite an earlier purchase or its original unit cost.
- Acquisition cost and market quote are different fields and must never be substituted for one another. Quotes are labelled with their source and observation time and are indicative unless independently verified. A negative sale/loss movement carries the inventory cost basis removed from stock, not the sale price; actual sale proceeds belong in a separate trade/settlement record.
- Corrections are new movements. Existing stock movements and market observations cannot be edited or deleted.
- Opening stock must be entered only after a physical count is approved. The project-brief examples (4 cattle, 20 chickens, 3 horses and 100 fish) are not automatically posted as real stock.
- Care plans are budgets, not proof of feeding, veterinary treatment or maintenance. Actual service costs need dated evidence and a service reference.
- Browser roles have no direct access to farm operational tables. Writes must go through authenticated server-side routes with role checks and validation.

The operational inventory, supplier receiving and four-month care-plan RPCs are merged foundations. A follow-on feature branch now authors the customer-facing farm catalogue, wallet-funded purchases, customer-owned livestock portfolios, four-month customer care budgets, and staff-inspected resale requests. Purchases atomically check received stock and wallet funds; accepted resales alone return inspected livestock to stock and credit the customer ledger. The branch includes PostgreSQL regression coverage and a release runbook. It is not yet a live production feature: the pull request must pass CI, the Supabase migration must be applied, and the updated Edge Function must be deployed before customers can trade.

## Persistent 3D farm-world interaction history

Signed-in customers can save FEED, WATER, INSPECT and PET actions for demonstration animals to a private append-only account history. These events are rate-limited and stored separately from operational farm-care records. They do not prove that feed was physically delivered, water supplied, an animal examined, or that inventory, health, staff activity, feed stores, costs or wallet balances changed.

The browser has no direct table access. Writes and reads pass through the authenticated Boatswain API; only the service role can access the history table. The Supabase migration and Edge Function must be applied/deployed before this history is available in production.
