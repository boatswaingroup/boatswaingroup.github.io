# Home Designer — staged implementation

The public site links to `home-designer.html`, a responsive concept-planning workspace.

## Implemented in this upgrade
- Grid-based 2D concept plans with wall segments, doors, windows, room labels and furniture markers.
- Independent Ground, First and Second floor plan layers. Each level retains its own element list when switching.
- Undo, remove, clear and zoom controls; browser-local draft save; JSON design and CSV estimate export.
- A lightweight Three.js walkthrough preview that stacks the saved floor layers and supports orbit and zoom.
- Authenticated customer project APIs: create, list, load and save versioned project snapshots.
- Customer ownership checks on project retrieval and updates.
- Construction estimate scenarios saved against a customer project, with integer kobo arithmetic and a recorded assumptions document.
- Optional plot/estate references are validated against published inventory. The project is not allowed to modify inventory or reservations.

## Data model
- `DesignProject`: customer ownership, optional published estate/plot reference, title and status.
- `DesignVersion`: immutable numbered JSON snapshots for each saved iteration.
- `ConstructionEstimate`: area, customer-entered rate, base amount, contingency, total and assumptions.

The migration is additive. It creates new design tables and relations without changing Customer authentication, Estate/Plot inventory, Reservation, PaymentPlan, Payment, PaymentEvent or LedgerEntry records.

## Limitations and launch gates
- Room area is currently a placeholder allowance of 12 m² per room label; it is not measured geometry.
- The estimate is a user-entered scenario, not a market survey, BOQ, contractor quotation or approved Boatswain price.
- The 3D view is a simple massing preview derived from concept walls, doors and windows. It is not a detailed BIM model, structural simulation or surveyed building.
- Cloud saving requires the API URL, a valid customer sign-in session and an operational database. The production/staging API must be configured and the additive migration applied before this feature can be used by customers.
- The browser-local draft is still available independently of cloud sync.
- The current 3D model has no roof, stairs, floor openings, door cut-outs, lighting simulation, material catalogue or measured room polygons.
- No customer construction milestone approvals, contractor procurement, payment initiation or receipts are enabled by this feature.

## Next engineering stages
1. Dimensioned room polygons, snapping, wall thickness and proper area calculation.
2. Detailed 3D components, staircases, roof, windows/doors as openings, materials and reviewed CC0/licensed assets.
3. Quantity-surveyor-reviewed BOQ line items, region/date price sources, labour/material breakdown and versioned estimate approvals.
4. Customer project milestones, progress evidence and permission-controlled document sharing.

Do not treat concept geometry or estimates as construction instructions, a survey, a legal representation or a sales commitment.
