import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';

// Keep source bindings initialized before assertions that inspect them.

const html = await fs.readFile(new URL('../index.html', import.meta.url), 'utf8');
const pwaManifest = JSON.parse(await fs.readFile(new URL('../manifest.webmanifest', import.meta.url), 'utf8'));
const serviceWorker = await fs.readFile(new URL('../sw.js', import.meta.url), 'utf8');
const pagesWorkflow = await fs.readFile(new URL('../.github/workflows/pages.yml', import.meta.url), 'utf8');
assert.ok(pagesWorkflow.includes('cp manifest.webmanifest public-site/manifest.webmanifest') && pagesWorkflow.includes('cp sw.js public-site/sw.js'), 'GitHub Pages must publish the PWA manifest and service worker');
assert.ok(pagesWorkflow.includes('test -s public-site/assets/boatswain-app-icon.svg'), 'GitHub Pages must publish the PWA app icon');
assert.ok(html.includes('viewport-fit=cover'), 'iOS Safari must use the full safe-area viewport');
assert.ok(html.includes('apple-mobile-web-app-capable') && html.includes('apple-mobile-web-app-title'), 'iOS Add to Home Screen metadata must be present');
assert.ok(html.includes('rel="manifest"') && html.includes('navigator.serviceWorker.register'), 'The website must expose and register its installable PWA shell');
assert.equal(pwaManifest.display, 'standalone', 'The installed app must launch in standalone mode');
assert.equal(pwaManifest.start_url, './', 'The PWA must launch at the GitHub Pages project root');
assert.ok(pwaManifest.icons.some(icon => icon.src === './assets/boatswain-app-icon.svg'), 'The PWA must provide its Boatswain app icon');
assert.ok(serviceWorker.includes('request.headers.has("authorization")') && serviceWorker.includes('/functions/v1/'), 'Offline caching must exclude authenticated and Supabase API requests');
assert.ok(serviceWorker.includes('request.mode === "navigate"'), 'The service worker must provide an offline navigation fallback');
const estateExperience = await fs.readFile(new URL('../assets/estate-experience.js', import.meta.url), 'utf8');
assert.ok(html.includes('estateAvatarRole') && html.includes('estateStartPoint') && html.includes('estateWalkToggle'), 'The 3D estate must allow visitor role selection, starting points and walking controls');
assert.ok(html.includes('estateDistrictSelect') && html.includes('estateExploreDistrict') && html.includes('estate360Toggle'), 'The 3D estate must expose district navigation and 360-degree view controls');
assert.ok(html.includes('estateAnimalPicker') && html.includes('estateFeedAnimal') && html.includes('estateWaterAnimal') && html.includes('estateCareHistory'), 'The 3D farm must expose animal interaction and saved-history controls');
assert.ok(estateExperience.includes('function selectAnimal') && estateExperience.includes('function moveAvatar') && estateExperience.includes('function careForAnimal'), 'The 3D experience must implement avatar navigation and animal interactions');
assert.ok(estateExperience.includes('function getAnimalMeshes') && estateExperience.includes('partInfo.carePulseUntil=pulseUntil'), 'Virtual animal care must apply to every Blender mesh part for the selected animal');
assert.ok(estateExperience.includes('makeHumanMixer.update(deltaSeconds)') && estateExperience.includes('locomotionAvailable'), 'MakeHuman runtime must advance imported idle and locomotion animation clips');
assert.ok(estateExperience.includes('detailed-procedural-full-body') && estateExperience.includes('hairGroup') && estateExperience.includes('longHairGroup'), 'The fallback visitor must include a detailed head, hair and selectable hairstyles');
assert.ok(estateExperience.includes('cargo-trousers') && estateExperience.includes('boots') && estateExperience.includes('meshCount'), 'The fallback visitor must include detailed clothing, hands and footwear');
assert.ok(estateExperience.includes('districtDefinitions') && estateExperience.includes('/api/me/farm-world/interactions'), 'The 3D experience must navigate estate districts and persist signed-in virtual farm interactions');
assert.ok(estateExperience.includes('boatswainWorldInteractionPrompt') && estateExperience.includes('function activateWorldAnchor') && estateExperience.includes("e.key.toLowerCase()==='e'"), 'Blender facility anchors must support proximity prompts and keyboard interaction');
const sceneHud = html.slice(html.indexOf('<div class="experience-view">'), html.indexOf('<div class="experience-controls">'));
assert.ok(sceneHud.includes('estate-scene-hud') && sceneHud.includes('estateWalkToggle') && sceneHud.includes('estateViewReset'), '3D walk and camera controls must be attached to the 3D viewport');
assert.ok(sceneHud.includes('data-avatar-move="w"') && sceneHud.includes('data-avatar-move="a"') && sceneHud.includes('data-avatar-move="s"') && sceneHud.includes('data-avatar-move="d"'), 'Touch movement controls must be inside the 3D viewport');
const visitorPanelStart = html.indexOf('<div class="estate-visitor-tools"');
const visitorPanel = html.slice(visitorPanelStart, visitorPanelStart + 3000);
assert.ok(!visitorPanel.includes('data-avatar-move'), 'Walking controls must not be misplaced below the 3D viewport');
assert.ok(sceneHud.includes('estatePlotSelection') && sceneHud.includes('estateLandscapeHint') && sceneHud.includes('scene-info-panel'), 'Selected plot and landscape context must stay inside the 3D exploration HUD');
for (const id of ['estateWalkToggle','estateViewReset','estateViewPlots','estateViewFarm','estateTour','estate360Toggle','estateFullscreen','estateVrButton']) assert.equal((html.match(new RegExp('id="' + id + '"','g')) || []).length, 1, '3D control ID must be unique: ' + id);
assert.ok(html.includes('.experience-shell.is-walking .visitor-pad') && html.includes('.estate-scene-tools'), '3D viewport must position touch movement and camera controls as an overlay');
assert.ok(estateExperience.includes('function syncWalkControls()') && estateExperience.includes("classList.toggle('is-walking',avatarWalking)"), 'Walking HUD visibility must track the avatar movement state');
assert.ok(estateExperience.includes('window.__boatswainEstateReady=true') && estateExperience.includes('window.__boatswainEstateAvatar=avatar'), 'Estate 3D runtime must expose a readiness signal after scene and avatar initialization');
assert.ok(estateExperience.includes('renderer.shadowMap.enabled = !compactDevice;') && estateExperience.includes('sun.castShadow = !compactDevice;') && estateExperience.includes('antialias: !compactDevice'), 'The estate scene must use a lower-power renderer profile on touch devices while retaining desktop shadows');
assert.ok(estateExperience.includes('Rotate to landscape to load the full 3D estate.') && estateExperience.includes('if(isCompactPhonePortrait())'), 'The full Blender asset and render loop must defer while a phone is in portrait orientation');
assert.ok(estateExperience.includes('walkHeading-=dx*.005') && estateExperience.includes('const speed=4.2*delta,fx=-Math.sin(walkHeading)'), 'Visitor look direction and movement must be camera-relative');
assert.ok(estateExperience.includes('function pointBlocked(x,z)') && estateExperience.includes('movementObstacles.some(box=>') && estateExperience.includes('boatswain_collision===true'), 'Visitor movement must use Blender-authored static collision bounds around structures and fences');
assert.ok(estateExperience.includes('new THREE.PerspectiveCamera(48, 1, 0.1, 3200)') && estateExperience.includes('maxX:499.25') && estateExperience.includes('maxZ:302.75') && estateExperience.includes('distance:1120'), 'The Game World camera and movement bounds must cover the full 1,000 m × 607.028 m project envelope');
assert.ok(estateExperience.includes('districtTargets.set(districtId,new THREE.Vector3(0,0,point.z))') && estateExperience.includes('distanceGoal=680'), 'District navigation must center full-width district overviews on Blender-authored 1:1 district anchors rather than small-scene placeholder coordinates');
assert.ok(html.includes('window.__boatswainGameOrientationUpdate=update') && html.includes('pointerCoarse&&Math.min(width,height)<=600'), 'Only compact touch-first phones should be gated to landscape; tablet portrait and desktop must remain usable');
assert.ok(estateExperience.includes("fetch(apiBase+'/api/farm/market'") && estateExperience.includes('visualOnly=true') && estateExperience.includes('spatialVerified===true'), 'The Game World must read operational stock from the farm ledger and never infer it from illustrative animal meshes');
assert.ok(estateExperience.includes("markerType:'verified-location-pin'") && estateExperience.includes('snapVerifiedPlotMarkerToTerrain') && estateExperience.includes('spatialVerified===true'), 'Verified plot records must appear as surveyed-reference location pins only; concept placeholders must never become parcel boundaries');
assert.ok(estateExperience.includes("./assets/3d/boatswain-estate.glb"), 'The estate experience must load the authored Blender GLB when available');
const blenderScene = await fs.readFile(new URL('../blender/boatswain_estate_scene.py', import.meta.url), 'utf8');
const blenderWorkflow = await fs.readFile(new URL('../.github/workflows/build-estate-3d-assets.yml', import.meta.url), 'utf8');
const glbValidator = await fs.readFile(new URL('../scripts/validate-estate-glb.py', import.meta.url), 'utf8');
const browserSmoke = await fs.readFile(new URL('../scripts/smoke-test-site.mjs', import.meta.url), 'utf8');
const plotSpatialMigration = await fs.readFile(new URL('../supabase/migrations/20261230130000_boatswain_plot_spatial_verification.sql', import.meta.url), 'utf8');
const farmCareAuditMigration = await fs.readFile(new URL('../supabase/migrations/20261230150000_boatswain_farm_care_actual_cost_audit.sql', import.meta.url), 'utf8');
assert.ok(blenderScene.includes('def build_scene()') && blenderScene.includes('bpy.ops.export_scene.gltf'), 'The authored estate scene must have a reproducible Blender GLB exporter');
assert.ok(blenderWorkflow.includes('blender --background') && blenderWorkflow.includes('boatswain-estate.glb') && blenderWorkflow.includes('actions/upload-artifact@v4'), 'CI must build and retain the authored 3D estate GLB for review');
assert.ok(glbValidator.includes('district_anchor_ids') && glbValidator.includes('collision_node_count < 10') && glbValidator.includes('internal_access_count < 1'), 'The generated GLB validator must enforce district anchors, collision meshes and internal access geometry');
assert.ok(blenderWorkflow.includes('BOATSWAIN_EXPECT_FULL_AUTHORED_GLTF:') && blenderWorkflow.includes('node scripts/smoke-test-site.mjs') && browserSmoke.includes("process.env.BOATSWAIN_EXPECT_FULL_AUTHORED_GLTF === 'true'"), 'Full browser acceptance must run against the freshly exported Blender asset rather than a stale repository GLB');
assert.ok(blenderScene.includes('site_width, site_depth = 1000.0, 607.028') && blenderScene.includes('scene.unit_settings.scale_length = 1.0'), 'The Blender estate must preserve the owner-approved 150-acre dimensions at one metre per Blender unit');
assert.ok(blenderScene.includes('scene["approved_site_area_acres"] = 150.0') && blenderScene.includes('scene["approved_site_length_m"] = 1000.0') && blenderScene.includes('scene["approved_site_width_m"] = 607.028'), 'The exported estate must carry explicit approved metric dimensions');
assert.ok(blenderScene.includes('def create_150_acre_district_framework()') && /marker\["district_id"\]\s*=\s*district_id/.test(blenderScene) && /marker\["proposed_area_acres"\]\s*=\s*acres/.test(blenderScene), 'The master scene must expose stable anchors and acreage metadata for all 13 district planning areas');

assert.ok(blenderScene.includes('def create_district_internal_layouts()') && blenderScene.includes('create_district_facility(') && blenderScene.includes('Internal access | %s | asphalt'), 'All 13 gross district zones must receive practical internal access and use-specific conceptual blocks');
assert.ok(blenderScene.includes('facility_anchor_id="facility-%s-%s-%d-%d"'), 'Every generated facility entry anchor must have a stable unique identifier');
assert.ok(plotSpatialMigration.includes('"spatialVerified" BOOLEAN NOT NULL DEFAULT false') && plotSpatialMigration.includes('Plot_spatial_verified_requirements_check'), 'Plot spatial positions must remain unverified by default and require auditable coordinates before display');
assert.ok(farmCareAuditMigration.includes('actualRecordedAt') && farmCareAuditMigration.includes('actualRecordedBy') && farmCareAuditMigration.includes('record_farm_care_cost'), 'Actual care delivery costs must have timestamped staff audit fields and a database-enforced recording function');
assert.ok(farmCareAuditMigration.includes('actualCostKobo" IS NULL') && farmCareAuditMigration.includes(`"role" = 'ADMIN'`) && farmCareAuditMigration.includes(`"accountStatus" = 'ACTIVE'`), 'Actual care costs must be recorded once and only by an active administrator');
assert.ok(html.includes('care-cost-record') && html.includes('actualCostNaira') && html.includes('Record actual service'), 'The staff care-plan workspace must display unrecorded planned costs and allow actual service costs to be recorded');
const designer = await fs.readFile(new URL('../home-designer.html', import.meta.url), 'utf8');
assert.ok(designer.includes('window.__boatswainReturnToPlan=()=>') && designer.includes('window.__boatswainShowWalkView=(design)=>') && designer.includes('window.__boatswainDesignDocument=designDocument') && designer.includes('onclick="window.__boatswainReturnToPlan?.()"') && designer.includes('onclick="window.__boatswainShowWalkView?.('), 'Home Designer view transitions must be wired from the UI scope into the renderer scope');

const farmWorld = await fs.readFile(new URL('../farm-world.html', import.meta.url), 'utf8');
const academyPage = await fs.readFile(new URL('../academy.html', import.meta.url), 'utf8');
const workforcePage = await fs.readFile(new URL('../workforce.html', import.meta.url), 'utf8');
const workforceScript = await fs.readFile(new URL('../assets/workforce-portal.js', import.meta.url), 'utf8');
const academyScript = await fs.readFile(new URL('../assets/academy-portal.js', import.meta.url), 'utf8');
const constructionPage = await fs.readFile(new URL('../construction-studio.html', import.meta.url), 'utf8');
const constructionScript = await fs.readFile(new URL('../assets/construction-studio.js', import.meta.url), 'utf8');
const incomePage = await fs.readFile(new URL('../property-income.html', import.meta.url), 'utf8');
const incomeScript = await fs.readFile(new URL('../assets/property-income-planner.js', import.meta.url), 'utf8');
const workforceMigration = await fs.readFile(new URL('../supabase/migrations/20261222110000_boatswain_workforce_academy.sql', import.meta.url), 'utf8');
const walletMigration = await fs.readFile(new URL('../supabase/migrations/20261221120000_boatswain_full_ledger_wallet_balance.sql', import.meta.url), 'utf8');
const financeMigration = await fs.readFile(new URL('../supabase/migrations/20261221130000_boatswain_finance_funding_reviews.sql', import.meta.url), 'utf8');
const financeApi = await fs.readFile(new URL('../supabase/functions/boatswain-api/index.ts', import.meta.url), 'utf8');
assert.ok(financeApi.includes('/api/staff/farm/care-costs/') && financeApi.includes('record_farm_care_cost'), 'Staff must be able to record actual care service costs against planned monthly care lines');
assert.ok(financeApi.includes('validDesignLocation') && financeApi.includes('FarmWorldInteraction'), 'Cloud designs must be linked to valid plots and 3D farm actions must be persisted');
assert.ok(financeApi.includes('spatialVerified') && financeApi.includes('/spatial-location') && financeApi.includes('Only an active Boatswain administrator may verify plot spatial positions'), 'Only active administrators may verify a plot position and the public world API must return its verification status');
const providerSetup = await fs.readFile(new URL('../docs/FINANCE_PROVIDER_CREDENTIALS_SETUP.md', import.meta.url), 'utf8');
const readinessMatrix = await fs.readFile(new URL('../docs/PRODUCTION_READINESS_MATRIX.md', import.meta.url), 'utf8');
assert.ok(designer.includes('walkPad') && designer.includes('Boatswain visitor avatar') && designer.includes('avatarRole'), 'Home Designer must render a role-specific 3D human and touch navigation controls');
assert.ok(designer.includes('window.__boatswainAvatarInfo') && designer.includes('walkX=startX'), 'Selected estate plot must seed the Home Designer avatar position');
assert.ok(readinessMatrix.includes('Release rule'), 'Production readiness must be gated by evidence, not prototypes');
assert.ok(readinessMatrix.includes('Known CI caveat'), 'Known development-stack CI failure and fix must be tracked');
assert.ok(readinessMatrix.includes('Required farm and livestock controls'), 'Livestock production controls must be documented');
assert.ok(readinessMatrix.includes('Mandatory finance controls'), 'Finance security controls must be documented');
assert.ok(providerSetup.includes('Supabase project → Edge Functions → Secrets'), 'Provider credentials must have a documented server-side vault destination');
assert.ok(providerSetup.includes('BOATSWAIN_PAYMENT_PROVIDER=none'), 'Provider setup must default to no connected provider');
assert.ok(providerSetup.includes('Non-negotiable settlement rule'), 'Provider setup must document verified settlement requirements');
assert.ok(html.includes('/functions/secrets'), 'Finance workspace must link to the secure provider credential vault');
assert.ok(html.includes('FINANCE_PROVIDER_CREDENTIALS_SETUP.md'), 'Finance workspace must link to the provider setup sheet');
assert.ok(!html.includes('PAYSTACK_SECRET_KEY'), 'Provider secret names must not be embedded in customer-facing HTML');
assert.ok(financeMigration.includes('CREATE TABLE public."FinanceFundingReview"'), 'Finance funding reviews must be stored in an audit table');
assert.ok(financeMigration.includes('ENABLE ROW LEVEL SECURITY'), 'Finance review records must have RLS enabled');
assert.ok(financeMigration.includes('FinanceFundingReview_immutable'), 'Finance review events must be append-only');
assert.ok(financeMigration.includes('prevent_finance_funding_review_mutation'), 'Finance review update/delete must be rejected by the database');
assert.ok(financeMigration.includes('REVOKE ALL ON public."FinanceFundingReview" FROM PUBLIC, anon, authenticated'), 'Finance review records must not be directly writable by browser clients');
assert.ok(financeMigration.includes('get_finance_funding_summary'), 'Finance summary must be calculated server-side');
assert.ok(!financeMigration.includes('INSERT INTO public."LedgerEntry"'), 'Finance review migration must never create wallet ledger credits');
assert.ok(financeApi.includes('customer?.role==="FINANCE"&&(financeStaffRoute||staffEnquiryRoute||workforceRoute||academyStaffRoute)'), 'Finance role must be explicitly scoped to finance routes and the shared enquiry inbox');
assert.ok(financeApi.includes('ledgerChanged:false'), 'Finance review endpoint must explicitly avoid changing wallet balances');
assert.ok(workforceMigration.includes('worker_audit_immutable'), 'Worker audit history must be append-only');
assert.ok(workforceMigration.includes('ENABLE ROW LEVEL SECURITY'), 'Workforce and Academy tables must have RLS enabled');
assert.ok(financeApi.includes('path === "/api/staff/workers"'), 'Supabase API must expose the workforce directory');
assert.ok(financeApi.includes('path==="/api/academy/courses"'), 'Supabase API must expose the Academy catalogue');
assert.ok(academyPage.includes('courseCatalog') && academyPage.includes('courseForm'), 'Academy portal must include catalogue and course authoring UI');
assert.ok(workforcePage.includes('workerForm') && workforcePage.includes('timesheets'), 'Workforce portal must include worker records and timesheet UI');
assert.ok(workforcePage.includes('exportTimesheets') && workforcePage.includes('workerAuditPanel'), 'Workforce portal must expose payroll-safe CSV export and worker audit history');
assert.ok(workforceScript.includes('exportTimesheetsCsv') && workforceScript.includes('View audit trail') && workforceScript.includes('/audit'), 'Workforce UI must export filtered hours and retrieve append-only audit events');
assert.ok(workforceScript.includes("encodeURIComponent(worker.id)+'/audit'"), 'Workforce audit requests must be scoped to the selected worker');
assert.ok(academyPage.includes('courseLibraryPanel') && academyPage.includes('adminCourseList'), 'Academy must include an administrator course library');
assert.ok(academyScript.includes('loadAdminCourses') && academyScript.includes("status: 'PUBLISHED'") && academyScript.includes("status: 'ARCHIVED'"), 'Academy administrators must be able to publish and archive saved courses');
assert.ok(constructionPage.includes('boqRows') && constructionPage.includes('buildingType'), 'Construction Studio must include templates and BOQ editor');
assert.ok(constructionScript.includes('loadTemplate') && constructionScript.includes('grandTotal'), 'Construction Studio must calculate an editable estimate');
assert.ok(incomePage.includes('rentalForm') && incomePage.includes('retirementForm'), 'Property Income page must include rental and retirement scenarios');
assert.ok(incomeScript.includes('breakEven') && incomeScript.includes('future'), 'Property Income planner must calculate rental and retirement scenarios');

assert.ok(financeApi.includes('Number.isSafeInteger(requestedOffset)'), 'Finance funding pagination must reject invalid offsets');
assert.ok(financeApi.includes('Wallet balances change only after trusted provider verification'), 'Finance review responses must explain the provider verification boundary');
assert.ok(walletMigration.includes('get_customer_wallet_balance'), 'Wallet balance must be aggregated over the complete ledger');
assert.ok(walletMigration.includes('TO service_role'), 'Only the trusted server role may execute the full-ledger wallet balance function');
const required = [
  'Boatswain Properties',
  './home-designer.html',
  'GreenFarm Settlement, Omi Adio',
  'Moniya Gateway Estate',
  'Lagos-Ibadan Expressway Plots',
  'Boatswain Royal Estate, Ido',
  'Ago-Are Commercial Plots',
  'Ona Ara Residential Plots',
  'does not publish a verified deposit amount',
  'wa.me/2348033635755',
  'boatswainproperties@gmail.com',
  'media/boatlogo.png',
  'locationFilter',
  'minPrice',
  'maxPrice',
  'property-detail',
  'paymentPlanner',
  'detailEnquire',
  'customerPaymentsPanel',
  'customerPaymentPlans',
  'customerLedger',
  'customerWalletPanel',
  'customerAccountStatusNotice',
  'staffCustomerList',
  'staffEnquiryPanel',
  'staffFinancePanel',
  'financeFundingList',
  'financeFundingLoadMore',
  'financeFundingOffset',
  'financeReceivedAmount',
  'loadStaffFinanceWorkspace',
  'recordFinanceFundingReview',
  '/api/staff/finance/summary',
  '/api/staff/finance/fundings',
  'Incoming transfer reconciliation',
  'Record statement match',
  'loadStaffEnquiries',
  'loadStaffCustomers',
  'Review history',
  'Save role',
  'Administrator access is owner-controlled.',
  '/api/staff/customers/',
  '/api/staff/customers/',
  'customerWalletBalance',
  'Print transaction record',
  'printWalletTransaction',
  'escapeReceiptHtml',
  '/api/me/wallet',
  '/api/me/virtual-account',
  '/api/me/payment-plans',
  'loadCustomerFinancials',
  'Verified payment ledger',
  'forgotPasswordButton',
  'passwordResetRequestForm',
  'passwordResetConfirmForm',
  'passwordResetToken',
  'client.auth.signInWithPassword',
  'client.auth.signUp',
  'resetPasswordForEmail',
  'updateUser({password})',
  'supabase-publishable-key',
  'boatswain-api-url',
  'qjhhyspzanbvyayvtsiv.supabase.co/functions/v1/boatswain-api',
  'one-time',
  'Buyer due diligence',
  'does not publish a verified deposit amount',
  'availabilityFilter',
  'menuToggle',
  'resetFilters',
  'aria-live="polite"',
  'Your written offer must state the exact deposit'
];
for (const value of required) assert.ok(html.includes(value), `Missing expected site content: ${value}`);
assert.equal((html.match(/class="property"/g) || []).length, 6, 'Expected six property cards');
assert.ok(html.includes('./farm-world.html'), 'The main site must link to Farm World');
for (const value of ['Boatswain Farm Settlement', '150-acre', '607,028 m²', '1,500,000 m²', 'Crop plantations', 'Greenhouse & nursery', 'Aquaculture', 'Compost & waste management']) assert.ok(farmWorld.includes(value), 'Farm World page is missing expected reference content: ' + value);
assert.ok(farmWorld.toLowerCase().includes('subject to survey'), 'Farm World page must clearly label the concept as subject to survey');
const landUseBody = farmWorld.split('<tbody>')[1].split('</tbody>')[0];
const landUseAcres = [...landUseBody.matchAll(/<td>(\d+)<\/td><\/tr>/g)].map(match => Number(match[1]));
assert.equal(landUseAcres.reduce((sum, acres) => sum + acres, 0), 150, 'The reference land-use schedule must total 150 acres');
assert.ok(farmWorld.includes('not equivalent'), 'The square-metre discrepancy must remain visible for verification');

for (const value of ['Ground floor', 'First floor', 'Second floor', 'boatswain:design-updated', '/api/me/design-projects', 'Save estimate to account', 'Export JSON', 'roomBoundary', 'roomArea', 'Estimated net floor area', 'wallHeight', 'roofStyle', 'furnitureType', 'roomPolygon', 'finishPolygon', 'wallFinish', 'floorFinish', 'walkModeBtn', 'rotateBtn']) assert.ok(designer.includes(value), `Home Designer is missing expected functionality: ${value}`);
assert.ok(html.includes('window.open(url'), 'Enquiry forms should open WhatsApp for user-reviewed sending');
assert.ok(html.includes('Not currently open for payment'), 'Coming-soon listing must not imply payment availability');
assert.ok(html.includes('Submitting sends your enquiry to Boatswain for follow-up'), 'Form data handling must be disclosed');
console.log('Boatswain static-site checks passed: six property cards, enquiry handoff, contact details and disclosures.');

const clipperSource = await fs.readFile(new URL('../vendor/clipper-lib-6.4.2.js', import.meta.url), 'utf8');
const architectureSource = await fs.readFile(new URL('../architectural-model.js', import.meta.url), 'utf8');
const architectureWindow = { dispatchEvent() {} };
const architectureSandbox = { window: architectureWindow, globalThis: architectureWindow, Math, Date, document: {}, navigator: { userAgent: 'Node.js test', appName: 'Netscape' }, Event: class { constructor(type) { this.type = type; } } };
runInNewContext(clipperSource + '\n' + architectureSource, architectureSandbox);
assert.equal(architectureWindow.ClipperLib?.version, '6.4.2.2', 'The pinned ClipperLib engine must initialise in the test runtime');
const architecture = architectureWindow.BoatswainArchitecture;
assert.ok(architecture, 'Connected architectural model must initialise');
const squareWalls = [
  { type: 'wall', x: 0, y: 0, x2: 10, y2: 0 },
  { type: 'wall', x: 10, y: 0, x2: 10, y2: 10 },
  { type: 'wall', x: 10, y: 10, x2: 0, y2: 10 },
  { type: 'wall', x: 0, y: 10, x2: 0, y2: 0 },
  { type: 'door', x: 5, y: 0, width: 1, height: 2.1, wallIndex: 0 }
];
const squareModel = architecture.buildModel(squareWalls, 1, 150);
assert.equal(squareModel.metrics.enclosedRoomCount, 1, 'A closed wall loop should derive one room');
assert.equal(squareModel.rooms[0].areaSqm, 100, 'A 10m x 10m wall loop should derive 100m² gross area');
assert.equal(squareModel.openings[0].hosted, true, 'A door should remain attached to its host wall');
assert.ok(squareWalls[0].id && squareWalls[4].wallId === squareWalls[0].id, 'Wall IDs should be stable opening references');
const splitModel = architecture.buildModel([
  { type: 'wall', x: 0, y: 0, x2: 10, y2: 0 },
  { type: 'wall', x: 5, y: -5, x2: 5, y2: 5 }
], 1, 150);
assert.equal(splitModel.metrics.splitWallSegmentCount, 4, 'Crossing walls should split into four connected segments');
const snappedJoin = architecture.buildModel([
  { type: 'wall', id: 'snap-main', x: 0, y: 0, x2: 8, y2: 0 },
  { type: 'wall', id: 'snap-branch', x: 4.01, y: 0.008, x2: 4.01, y2: 4 }
], 1, 150);
assert.ok(snappedJoin.wallNodes.some(n => Math.abs(n.x - 4.01) < 1e-8 && Math.abs(n.y) < 1e-8), 'A near-miss T-junction should project onto the exact host-wall position');
assert.equal(snappedJoin.metrics.splitWallSegmentCount, 3, 'A snapped T-junction should split the host wall and retain the branch');
const multiJunctionItems = [
  { type: 'wall', id: 'multi-host', x: 0, y: 0, x2: 8, y2: 0 },
  { type: 'wall', id: 'multi-north', x: 4.01, y: 0.008, x2: 4.01, y2: 4 },
  { type: 'wall', id: 'multi-south', x: 4.008, y: -0.009, x2: 4.008, y2: -4 },
  { type: 'wall', id: 'multi-east', x: 4, y: 0.01, x2: 8, y2: 4 },
  { type: 'door', id: 'multi-door', x: 2, y: 0, width: 0.9, height: 2.1, wallId: 'multi-host', t: 0.25 },
  { type: 'window', id: 'multi-window', x: 6, y: 0, width: 1.2, height: 1.1, sill: 0.9, wallId: 'multi-host', t: 0.75 }
];
const multiJunctionModel = architecture.buildModel(multiJunctionItems, 1, 150);
const sharedJunction = multiJunctionModel.wallNodes.filter(n => Math.hypot(n.x - 4.01, n.y) < 1e-8);
assert.ok(sharedJunction.length === 1, 'Three branch walls should resolve to one shared host-wall junction');
assert.equal(multiJunctionModel.wallNodes.filter(n => Math.hypot(n.x - 4.01, n.y) < 1e-8).length, 1, 'A multi-wall junction must not create duplicate near-coincident graph nodes');
const hostedDoor = multiJunctionItems.find(i => i.id === 'multi-door');
const hostedWindow = multiJunctionItems.find(i => i.id === 'multi-window');
assert.equal(hostedDoor.wallId, 'multi-host', 'Snapping must preserve the door host wall ID');
assert.equal(hostedWindow.wallId, 'multi-host', 'Snapping must preserve the window host wall ID');
assert.equal(hostedDoor.t, 0.25, 'Snapping must preserve the door normalized position on its host');
assert.equal(hostedWindow.t, 0.75, 'Snapping must preserve the window normalized position on its host');
assert.ok(Math.abs(hostedDoor.x - 2) < 1e-8 && Math.abs(hostedDoor.y) < 1e-8, 'The door must remain at its original host-relative position after normalization');
assert.ok(Math.abs(hostedWindow.x - 6) < 1e-8 && Math.abs(hostedWindow.y) < 1e-8, 'The window must remain at its original host-relative position after normalization');
assert.ok(multiJunctionModel.openings.filter(o => o.id === 'multi-door' || o.id === 'multi-window').every(o => o.hosted && o.valid), 'Hosted door and window validation must remain valid after snapping');
const collinearOverlap = architecture.buildModel([
  { type: 'wall', x: 0, y: 0, x2: 8, y2: 0 },
  { type: 'wall', x: 3, y: 0, x2: 10, y2: 0 }
], 1, 150);
assert.ok(collinearOverlap.wallNodes.some(n => Math.abs(n.x - 3) < 1e-8 && Math.abs(n.y) < 1e-8), 'An overlapping collinear wall should contribute a split node');
assert.ok(collinearOverlap.wallNodes.some(n => Math.abs(n.x - 8) < 1e-8 && Math.abs(n.y) < 1e-8), 'The end of an overlapping collinear wall should contribute a split node');

const cornerModel = architecture.buildModel([
  { type: 'wall', x: 0, y: 0, x2: 8, y2: 0 },
  { type: 'wall', x: 8, y: 0, x2: 8, y2: 8 }
], 1, 200);
assert.equal(cornerModel.wallGeometry.joins.length, 1, 'An L corner should produce one connected wall join');
assert.equal(cornerModel.wallGeometry.joins[0].kind, 'mitered-corner-or-through', 'An L corner should retain its topology join marker');
assert.equal(cornerModel.wallGeometry.engine, 'clipper-lib-6.4.2', 'Wall footprints must use the polygon offset/union engine');
assert.ok(cornerModel.wallGeometry.unionPaths?.length, 'Connected wall footprints must be boolean-unioned');
assert.ok(cornerModel.wallGeometry.joins[0].polygon.length >= 3, 'A wall join must have a renderable polygon');
const openingModel = architecture.buildModel([
  { type: 'wall', x: 0, y: 0, x2: 3, y2: 0 },
  { type: 'door', x: 1.5, y: 0, width: 4, height: 2.1, wallIndex: 0 }
], 1, 150, 3);
assert.ok(openingModel.issues.some(issue => issue.code === 'OPENING_OUT_OF_BOUNDS'), 'An opening wider than its host wall must be flagged');
const overlapModel = architecture.buildModel([
  { type: 'wall', x: 0, y: 0, x2: 8, y2: 0 },
  { type: 'door', x: 3, y: 0, width: 1.2, height: 2.1, wallIndex: 0 },
  { type: 'window', x: 3.2, y: 0, width: 1.2, height: 1.1, sill: .9, wallIndex: 0 }
], 1, 150, 3);
assert.ok(overlapModel.issues.some(issue => issue.code === 'OPENING_OVERLAP'), 'Overlapping wall openings must be flagged');
const voidModel = architecture.buildModel([
  ...squareWalls.slice(0, 4),
  { type: 'shaft', x: 2, y: 2, x2: 4, y2: 4 }
], 1, 150);
assert.equal(voidModel.metrics.voidAreaSqm, 4, 'A 2m x 2m shaft inside a room should deduct 4m²');
const outsideVoidModel = architecture.buildModel([
  ...squareWalls.slice(0, 4),
  { type: 'shaft', x: 12, y: 12, x2: 14, y2: 14 }
], 1, 150);
assert.equal(outsideVoidModel.metrics.voidAreaSqm, 0, 'A void outside the enclosed room must not reduce floor area');
assert.ok(outsideVoidModel.issues.some(issue => issue.code === 'VOID_OUTSIDE_ROOM'), 'An out-of-room shaft must be reported');
const stairProject = architecture.buildProject({
  'Ground floor': [...squareWalls.slice(0, 4), { type: 'stairs', x: 2, y: 2, width: 1, run: 4, targetFloor: 'First floor' }],
  'First floor': squareWalls.slice(0, 4)
}, 1, 150);
assert.equal(stairProject.levels['First floor'].metrics.voidAreaSqm, 4, 'A staircase void must be deducted from its destination floor');

const overlappingRoomRegions = architecture.buildModel([
  { type: 'roomArea', x: 0, y: 0, x2: 10, y2: 10 },
  { type: 'roomArea', x: 5, y: 0, x2: 15, y2: 10 }
], 1, 150);
assert.equal(overlappingRoomRegions.metrics.grossFloorAreaSqm, 150, 'Overlapping room boundaries must be unioned instead of double-counted');
assert.equal(overlappingRoomRegions.metrics.estimatedInternalWallAllowanceSqm, 3.75, 'The wall allowance must use the perimeter of the merged room region, not overlapping source perimeters');
const courtyardRegion = architecture.buildModel([
  { type: 'roomArea', x: 0, y: 0, x2: 10, y2: 2 },
  { type: 'roomArea', x: 0, y: 8, x2: 10, y2: 10 },
  { type: 'roomArea', x: 0, y: 2, x2: 2, y2: 8 },
  { type: 'roomArea', x: 8, y: 2, x2: 10, y2: 8 }
], 1, 150);
assert.equal(courtyardRegion.metrics.grossFloorAreaSqm, 64, 'Polygon holes must subtract from the floor-region area instead of being added');
const sixMetreWalls = [
  { type: 'wall', x: 0, y: 0, x2: 6, y2: 0 },
  { type: 'wall', x: 6, y: 0, x2: 6, y2: 6 },
  { type: 'wall', x: 6, y: 6, x2: 0, y2: 6 },
  { type: 'wall', x: 0, y: 6, x2: 0, y2: 0 }
];
const multiFloorProject = architecture.buildProject({
  'Ground floor': [
    ...squareWalls.slice(0, 4),
    { type: 'stairs', id: 'ground-stair-a', x: 2, y: 2, width: 1, run: 4, targetFloor: 'First floor' },
    { type: 'stairs', id: 'ground-stair-b', x: 2, y: 2, width: 1, run: 4, targetFloor: 'First floor' }
  ],
  'First floor': [
    ...squareWalls.slice(0, 4),
    { type: 'stairs', id: 'first-stair', x: 2, y: 2, width: 1, run: 4, targetFloor: 'Second floor' }
  ],
  'Second floor': sixMetreWalls
}, 1, 150);
assert.equal(multiFloorProject.levels['Ground floor'].metrics.grossFloorAreaSqm, 100, 'Ground-floor area must be calculated independently');
assert.equal(multiFloorProject.levels['Ground floor'].metrics.voidAreaSqm, 0, 'A stair flight must not deduct a void from its source floor');
assert.equal(multiFloorProject.levels['First floor'].metrics.grossFloorAreaSqm, 100, 'First-floor gross area must be independent of other floors');
assert.equal(multiFloorProject.levels['First floor'].metrics.voidAreaSqm, 4, 'Duplicate overlapping stair transfers must be unioned and deducted once');
assert.equal(multiFloorProject.levels['First floor'].metrics.areaAfterVoidsSqm, 96, 'First-floor area after stairwell deduction must be correct');
assert.equal(multiFloorProject.levels['Second floor'].metrics.grossFloorAreaSqm, 36, 'Second-floor gross area must use its own wall geometry');
assert.equal(multiFloorProject.levels['Second floor'].metrics.voidAreaSqm, 4, 'The second-floor stairwell must be deducted from its destination floor');
assert.equal(multiFloorProject.levels['Second floor'].metrics.areaAfterVoidsSqm, 32, 'Second-floor area after stairwell deduction must be correct');



const adjacentRoomModel = architecture.buildModel([
  ...squareWalls.slice(0, 4),
  { type: 'wall', x: 5, y: 0, x2: 5, y2: 10 }
], 1, 150);
assert.equal(adjacentRoomModel.metrics.enclosedRoomCount, 2, 'A shared partition should preserve two adjacent rooms');
assert.equal(adjacentRoomModel.metrics.grossFloorAreaSqm, 100, 'Adjacent room polygons should be unioned without double-counting');
const explicitConcaveModel = architecture.buildModel([
  { type: 'roomPolygon', points: [{x:0,y:0},{x:6,y:0},{x:6,y:2},{x:2,y:2},{x:2,y:6},{x:0,y:6}] },
  { type: 'shaft', x: .5, y: .5, x2: 1.5, y2: 1.5 }
], 1, 150);
assert.equal(explicitConcaveModel.metrics.grossFloorAreaSqm, 20, 'An explicit concave room polygon should be included in the floor region');
assert.equal(explicitConcaveModel.metrics.voidAreaSqm, 1, 'A contained shaft should be deducted from an explicit polygon room');
const selfCrossingRoom = architecture.buildModel([
  { type: 'roomPolygon', points: [{x:0,y:0},{x:4,y:4},{x:0,y:4},{x:4,y:0}] }
], 1, 150);
assert.equal(selfCrossingRoom.metrics.grossFloorAreaSqm, 0, 'A self-intersecting room boundary must not contribute floor area');
assert.ok(selfCrossingRoom.issues.some(issue => issue.code === 'POLYGON_SELF_INTERSECTION'), 'A self-intersecting room boundary must be reported');
const repeatedVertexVoid = architecture.buildModel([
  ...squareWalls.slice(0, 4),
  { type: 'shaft', points: [{x:2,y:2},{x:4,y:2},{x:4,y:2},{x:2,y:4}] }
], 1, 150);
assert.equal(repeatedVertexVoid.metrics.voidAreaSqm, 0, 'A void with a repeated adjacent vertex must not be deducted');
assert.ok(repeatedVertexVoid.issues.some(issue => issue.code === 'VOID_POLYGON_DUPLICATE_ADJACENT_POINT'), 'An invalid void boundary must be reported');
const overlappingVoids = architecture.buildModel([
  ...squareWalls.slice(0, 4),
  { type: 'shaft', x: 2, y: 2, x2: 4, y2: 4 },
  { type: 'shaft', x: 3, y: 2, x2: 5, y2: 4 }
], 1, 150);
assert.equal(overlappingVoids.metrics.voidAreaSqm, 6, 'Overlapping shafts must be unioned before area deduction');

const movedWall = { type: 'wall', x: 0, y: 0, x2: 10, y2: 0 };
const anchoredDoor = { type: 'door', x: 2, y: 0, width: 1, height: 2.1, wallIndex: 0 };
const anchorItems = [movedWall, anchoredDoor];
architecture.sync(anchorItems);
const originalDoorT = anchoredDoor.t;
movedWall.x = 5;
movedWall.x2 = 15;
architecture.sync(anchorItems);
assert.equal(anchoredDoor.t, originalDoorT, 'A hosted opening should preserve its normalized wall position when the wall moves');
assert.equal(anchoredDoor.x, 7, 'A hosted opening should follow its moved wall at the preserved normalized position');
