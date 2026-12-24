# Boatswain Game World — Senior Game Design Direction

## Product direction

Boatswain Game World is an interactive estate, agriculture and property-operations simulation. It is not an arcade game and it is not a conventional admin dashboard placed over a 3D background. The world is the primary way to explore the estate; business information is presented as clear, credible operational information in context.

The visual target is a premium real-estate / farm-management simulation: believable scale, calm natural materials, restrained interface chrome, legible typography, subtle motion, and consistent interactions. The 3D environment should feel immersive while the information remains professional and trustworthy.

## Experience principles

1. **World first, information second.** Keep the environment visible and uncluttered. Show details when a user selects a parcel, building, animal, facility or service point.
2. **Professional information design.** Use clear labels, units, status text, dates and source context. Avoid emoji navigation, arcade badges, exaggerated game jargon, tiny controls and decorative dashboards.
3. **Progressive disclosure.** The default view is an overview. Detailed parcel, livestock, care, workforce, construction and account information opens in an inspector or dedicated service workspace.
4. **Real data must look real; concept data must be labelled.** Published estate and plot records, received farm inventory, approved execution prices and authenticated wallet entries may be shown as operational facts only when returned by their authorized APIs. Conceptual map placement, sample interactions and unverified masterplan assumptions must remain visibly illustrative.
5. **No false transactions.** Selecting a plot or animal in the simulation must not allocate land, move money, create a trade or certify care delivery. Those actions require the existing authenticated business workflows and server-side authorization.
6. **One interaction model across devices.** Keyboard, mouse, touch and supported WebXR controls should share the same world state and selected-object model. Touch targets remain large enough for phones and tablets.
7. **Performance before spectacle.** Use authored Blender GLB assets, level-of-detail and texture budgets, lazy loading, frustum-aware work, bounded shadows and reduced motion/quality on constrained devices. Do not block the business landing page with 3D downloads.

## Core player journey

- Enter Game World explicitly from the business landing page.
- Arrive at an estate overview with a clear location title, subtle session state and concise navigation.
- Explore the environment by orbiting, walking or using the guided tour.
- Select a parcel or facility to open a location inspector with its name, type, size, published status and available next actions.
- Move from the world to the relevant service workflow: property enquiry / reservation, home design, farm operations, livestock care, academy, workforce, construction, property income or customer account.
- Return to the same world context where practical, preserving the selected estate/district and camera position.

## Interface architecture

### Persistent world layer
- Full-screen Blender-authored estate/farm scene.
- Minimal top navigation with text destinations grouped by service area.
- Compact scene controls for walk/orbit, reset, guided tour, district view and supported VR.
- Clear selected-location indicator and unobtrusive help hint.
- Responsive landscape-first play on phones, with a clear manual rotation prompt where needed.

### Context inspector
- Opens only after a user selects a world object.
- Parcel inspector: parcel code, estate, area and status from the published inventory API; unavailable facts shown as unavailable, not inferred.
- Facility inspector: facility name, purpose and relevant service link; concept facilities marked as proposed.
- Animal inspector: species/asset identity, customer ownership or operational stock context only when verified, and care actions only when supported by the service workflow.
- Every inspector has a clear close/back action and keyboard/touch accessibility.

### Service workspaces
The 3D world should not try to display every business form at once. Detailed tasks open the existing dedicated service pages or focused panels:
- Property desk and home design.
- Farm operations, animal care and livestock marketplace.
- Academy and workforce.
- Construction / quantity surveying.
- Property income planning.
- Customer account and wallet.

The simulation is an exploration and context layer, not a replacement for the secure service applications.

## Art and technical direction

- Blender is the source of truth for authored estate, buildings, facilities, animals and character meshes.
- Runtime delivery uses optimized GLB assets with documented scale, axis, origin, material, naming and collision conventions.
- MakeHuman project files (.mhm) are source projects, not browser-ready characters. Export and validate a licensed mesh (GLB/FBX) before runtime use.
- Keep a shared XYZ coordinate convention and documented units. Confirm real-world dimensions before representing a scene as survey-accurate.
- Use simple collision proxies where appropriate; do not use decorative mesh geometry as authoritative plot boundaries.
- Use consistent lighting, physically based materials, environment color management and restrained post-processing.
- Provide a non-WebGL fallback and a clear error state if the scene cannot load.

## Acceptance criteria for the next game-development iterations

- Landing page remains a fast business portal and does not initialize WebGL or download the 3D engine.
- Enter Game World reliably reveals the simulation and initializes the 3D runtime.
- The scene is navigable on desktop, tablet and mobile; supported WebXR entry is optional and feature-detected.
- Selecting each supported parcel/facility/animal produces a readable, accessible inspector with verified or explicitly conceptual information.
- Service links open the correct workflow and do not imply that a simulation interaction completed a business transaction.
- The game HUD remains legible at common desktop and mobile landscape sizes; no critical controls overlap the scene or each other.
- Performance, browser errors, scene load time, asset sizes, memory use and frame rate are checked on representative devices.
- Regression tests cover landing isolation, entry, scene initialization, navigation, object selection, inspector behavior and service handoffs.

## Current implementation boundary

The current environment is a conceptual estate/farm simulation. Its layout is not a cadastral survey, its visual plot positions are not legal boundaries, and concept facilities are not proof of constructed assets. Live inventory, payment, account and trading workflows remain governed by their backend release gates. A successful visual interaction must never be represented as a confirmed property allocation, payment, livestock trade or delivered service.
