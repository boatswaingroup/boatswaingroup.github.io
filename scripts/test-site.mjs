import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';

const html = await fs.readFile(new URL('../index.html', import.meta.url), 'utf8');
const designer = await fs.readFile(new URL('../home-designer.html', import.meta.url), 'utf8');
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
  '/api/me/payment-plans',
  'loadCustomerFinancials',
  'Verified payment ledger',
  'forgotPasswordButton',
  'passwordResetRequestForm',
  'passwordResetConfirmForm',
  'passwordResetToken',
  '/api/auth/password-reset/request',
  '/api/auth/password-reset/confirm',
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
for (const value of ['Ground floor', 'First floor', 'Second floor', 'boatswain:design-updated', '/api/me/design-projects', 'Save estimate to account', 'Export JSON', 'roomBoundary', 'roomArea', 'Estimated net floor area', 'wallHeight', 'roofStyle', 'furnitureType', 'roomPolygon', 'finishPolygon', 'wallFinish', 'floorFinish', 'walkModeBtn', 'rotateBtn']) assert.ok(designer.includes(value), `Home Designer is missing expected functionality: ${value}`);
assert.ok(html.includes('window.open(url'), 'Enquiry forms should open WhatsApp for user-reviewed sending');
assert.ok(html.includes('Not currently open for payment'), 'Coming-soon listing must not imply payment availability');
assert.ok(html.includes('This website does not store the form'), 'Form data handling must be disclosed');
console.log('Boatswain static-site checks passed: six property cards, enquiry handoff, contact details and disclosures.');

const architectureSource = await fs.readFile(new URL('../architectural-model.js', import.meta.url), 'utf8');
const architectureWindow = { dispatchEvent() {} };
runInNewContext(architectureSource, { window: architectureWindow, globalThis: architectureWindow, Math, Date, Event: class { constructor(type) { this.type = type; } } });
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
