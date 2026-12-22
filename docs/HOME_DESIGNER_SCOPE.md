# Home Designer — staged implementation

The public site links to `home-designer.html`, a responsive concept-planning workspace.

## Implemented in this upgrade
- Grid-based 2D plans with wall segments, attached door/window openings, room labels, rectangular and arbitrary polygon room boundaries, stairs and selectable furniture.
- Polygon room area uses the shoelace formula in grid coordinates; furniture can be selected, dragged and rotated in 15-degree increments.
- Doors and windows snap to nearby wall segments and become gaps in the 3D wall mesh, with fitted door leaves and glazed window assemblies.
- Room area is calculated from the two-corner room boundary and the selected metre-per-grid scale, to two decimal places. Wall lengths are labelled in metres.
- Configurable wall height and thickness, gable/flat roof concepts, selectable interior wall/floor finishes, a Three.js interior preview, connected stair flights with matching upper-floor slab openings, furniture blocks and WASD walk mode.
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
- Room boundaries support rectangles and arbitrary simple polygons; closed wall loops are detected automatically. Wall footprints and enclosed floor regions use Clipper boolean geometry, and valid internal voids are unioned before deduction. The internal-wall allowance remains approximate; balconies and complex multi-level slab relationships need further modelling.
- The estimate is a user-entered scenario, not a market survey, BOQ, contractor quotation or approved Boatswain price.
- The 3D view now includes scaled walls, room pads, stair treads, furniture blocks and selectable roof concepts. It remains a conceptual model, not a detailed BIM model, structural simulation or surveyed building.
- Cloud saving requires the API URL, a valid customer sign-in session and an operational database. The production/staging API must be configured and the additive migration applied before this feature can be used by customers.
- The browser-local draft is still available independently of cloud sync.
- Door/window openings are created only when placed close enough to an existing wall; unattached markers remain visual objects. Stair flights and openings are conceptual and not code-checked. Walk mode is basic keyboard navigation without collision detection. Roof forms are visual concepts, not engineered roof framing.
- No customer construction milestone approvals, contractor procurement, payment initiation or receipts are enabled by this feature.

## Next engineering stages
1. Strengthen polygon and wall-network validation, collinear-wall normalization, robust snapping, and floor-region boundary handling.
2. Parametric door/window sizes, collision-aware first-person walkthrough, detailed furniture assets and reviewed CC0/licensed material libraries.
3. Quantity-surveyor-reviewed BOQ line items, region/date price sources, labour/material breakdown and versioned estimate approvals.
4. Customer project milestones, progress evidence and permission-controlled document sharing.

Do not treat concept geometry or estimates as construction instructions, a survey, a legal representation or a sales commitment.


## Connected architectural model (next engineering layer)

The Home Designer now derives a shared architectural model from the wall network on each floor:

- Wall segments receive stable IDs. Door and window openings refer to their host wall by ID, with legacy `wallIndex` data upgraded in place.
- Wall intersections and T-junctions are split into connected graph segments; closed planar wall loops are traced into derived room faces.
- When closed wall loops exist, measured floor area is derived from those room faces. An estimated internal-wall allowance is shown separately; open/incomplete layouts continue to use the user's room-boundary shapes as a fallback.
- The 2D plan overlays derived enclosed-room faces and the 3D preview uses those faces for floor surfaces. Openings are segmented out of their host walls in the 3D model.
- The saved design document includes a versioned `architecture` derivation containing wall nodes, split wall segments, rooms, openings and area metrics. The editable wall/element records remain the source geometry.

Known limits: this remains a conceptual 2D/3D model. Collinear duplicate wall merging, robust polygon boolean operations, wall-core/finish layers, structural validation, surveyed dimensions, fire/egress rules, code compliance, and certified net floor-area measurement are not implemented. The internal-wall allowance is approximate and must not be used for legal, valuation, or construction certification.


## Wall thickness, junctions, openings and void measurements

The connected architectural model now includes a more detailed geometry and validation pass:

- Wall centerlines generate thickness-aware plan polygons. Intersections are split into a graph, and connected corners/T-junctions receive calculated miter-style join patches; the 2D plan and 3D preview render these joins.
- Door/window openings are checked against their host-wall length, wall height and sill-height combination. Openings that extend past wall ends, exceed wall height or overlap another opening are reported in the designer; invalid openings are not cut into the 3D wall preview.
- A new Shaft / void tool marks rectangular shafts on a floor. Their footprint is deducted only when the entire void lies inside a detected enclosed room; out-of-room voids are reported and not deducted.
- Stair footprints are transferred to the selected destination floor as stairwell voids, and the void is deducted from that destination floor's measured area.
- The area summary now includes void deductions and validation messages. The local/cloud design snapshot stores the resulting versioned derivation.

These are still conceptual geometry calculations. Wall joins are rendered as miter-style patches, not a complete polygon-union/offset CAD kernel; wall finish layers, structural lintels, jamb details, opening clearances, code checks, surveyed dimensions and certified net-area calculations remain out of scope. The area allowance for internal walls remains approximate. Review all dimensions with a qualified architect/engineer before construction.


## Polygon geometry engine (PR #29 follow-up)

The Home Designer now loads the pinned, locally vendored ClipperLib 6.4.2 browser build. The connected model uses Clipper's integer-coordinate polygon offset and boolean operations to:
- offset each wall centreline to a thickness-aware footprint using miter joins and butt ends;
- union overlapping wall footprints so connected corners, T-junctions and crossings form a single 2D wall region;
- union enclosed room regions before calculating gross area;
- validate each declared shaft/stairwell footprint against the enclosed floor region, union accepted voids to prevent double deductions, then subtract the combined void region.

The 2D plan renders the boolean-unioned wall paths when the library is available. A clearly labelled conceptual fallback remains for environments where the third-party library cannot load. The 3D preview still uses simplified wall solids and opening cut-outs; it is not a watertight BIM solid model.

A Selenium + Google Chrome workflow now runs real-browser checks for Clipper availability, L-shaped wall unions, concave room area, overlapping void union, partial/outside void rejection, opening-width validation and a basic canvas interaction. A workflow result must be green before merge; this source change alone does not prove the browser run passed.

ClipperLib is third-party software under the Boost Software License 1.0; see `docs/CLIPPER-LICENSE-NOTICE.md`.

**Limitations remain:** no surveyed dimensions, certified area, code/structural checks, full BIM semantics, material/finish-face modelling, watertight 3D boolean solid, construction documents or professional sign-off. The estimated internal-wall allowance remains approximate.


## Permanent measurement and engineering notice

The Home Designer interface displays a persistent notice that its dimensions and floor areas are preliminary concept estimates only. They are not surveyed measurements, certified floor-area calculations, structural engineering, code approval or construction documents. A qualified architect, surveyor and engineer must verify the design, site dimensions and requirements before construction.


## Polygon boundary validation

Explicit room and void polygons are checked before they enter area calculations. Boundaries with fewer than three vertices, non-finite coordinates, repeated adjacent points, zero area or self-intersections are rejected from area/void calculations and surfaced as structured model issues. Valid room polygons continue through Clipper region union and valid voids are checked against the complete enclosed floor region before deduction.

This validation prevents malformed drawn boundaries from silently creating misleading area totals. It does not replace professional review of surveyed geometry, boundary ownership, structural conditions or building-code compliance.


## Multi-floor area and overlapping region regression

The area engine now measures the perimeter of the merged floor region when applying its approximate internal-wall allowance. This avoids charging overlapping source room boundaries twice. Regression coverage includes overlapping room boundaries, courtyard-shaped regions with polygon holes, independent floor measurements, stairwell transfers between successive levels, and coincident stair footprints that must be deducted only once.

Polygon holes are treated as exclusions from the gross floor region. Area totals remain conceptual estimates; the internal-wall allowance is not a certified measurement.
