# Home Designer — initial implementation

The public site now links to `home-designer.html`, an independent client-side concept-planning workspace.

## Included
- Grid-based 2D concept plan with wall segments, doors, windows, room labels and furniture markers.
- Undo, remove, clear, zoom controls and a placed-element list.
- Project name and level label, browser-local draft save, JSON export and CSV estimate export.
- Editable cost-per-square-metre and contingency assumptions.
- Responsive layout and explicit notice that this is not an architectural, structural, cadastral or contractor-approved drawing.

## Important limitations
- The room-area figure is a placeholder allowance (12 m² per room label), not measured geometry.
- The cost estimate is a user-entered scenario, not a market quote, BOQ or approved Boatswain price.
- The level selector currently labels the draft; it does not yet maintain separate coordinated floor plans.
- Drafts stay in the current browser/device. They are not synced to customer accounts or the server.
- There is no 3D house walkthrough, structural engineering validation, CAD/BIM export or construction approval workflow yet.

## Next engineering stages
1. Persist projects, versions and elements through authenticated API records.
2. Add dimensioned rooms, polygon geometry, independent floor layers and snapping.
3. Add a synchronized 3D walkthrough and a reviewed asset/material catalogue.
4. Build a professional BOQ estimator with region/date/specification assumptions and quantity-surveyor review.
5. Add customer project milestones and controlled document sharing.

Do not treat concept geometry or estimates as construction instructions or a sales commitment.
