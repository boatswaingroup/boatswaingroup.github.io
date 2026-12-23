import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { CustomerRole, PrismaClient } from '@prisma/client';
import jwt from 'jsonwebtoken';
import { createHash, randomUUID } from 'node:crypto';
import { app, prisma, setPasswordResetEmailSenderForTests } from './server.js';
import { settleVerifiedWalletFunding } from './wallet-funding-ledger.js';

const suffix = `test-${randomUUID()}`;
function testAccountNumber(label: string) {
  const hash = createHash('sha256').update(`${suffix}-${label}`).digest('hex').slice(0, 16);
  return (1000000000n + BigInt(`0x${hash}`) % 9000000000n).toString();
}
const password = 'Correct-Horse-Battery-42!';
let customerToken = '';
let secondCustomerToken = '';
let pendingCustomerToken = '';
let estateId = '';
let plotId = '';
let adminToken = '';
let salesToken = '';
let managedEstateId = '';
let workforceWorkerId = '';
let academyCourseId = '';
let virtualAccountId = '';
let walletFundingId = '';
let pendingVirtualAccountId = '';
let pendingWalletFundingId = '';

async function register(email: string) {
  const response = await request(app).post('/api/auth/register').send({
    fullName: 'Boatswain Test Customer', email, phone: '+2348030000000', password
  });
  expect(response.status).toBe(201);
  return response.body.accessToken as string;
}

beforeAll(async () => {
  const estate = await prisma.estate.create({ data: {
    name: 'Automated Test Estate', slug: suffix, location: 'Ibadan, Oyo State', published: true
  }});
  estateId = estate.id;
  const plot = await prisma.plot.create({ data: {
    estateId, plotCode: 'TEST-001', sizeSqm: 300, priceKobo: 350000000n
  }});
  plotId = plot.id;
  customerToken = await register(`${suffix}-one@example.test`);
  secondCustomerToken = await register(`${suffix}-two@example.test`);
  // Transactional customer journeys are available only after an explicit account approval.
  await prisma.customer.updateMany({
    where: { email: { in: [`${suffix}-one@example.test`, `${suffix}-two@example.test`] } },
    data: { accountStatus: 'ACTIVE' }
  });
  pendingCustomerToken = await register(`${suffix}-pending@example.test`);
  const admin = await prisma.customer.create({ data: {
    fullName: 'Boatswain Test Admin', email: `${suffix}-admin@example.test`, phone: '+2348030000001',
    passwordHash: await bcrypt.hash(password, 12), role: CustomerRole.ADMIN, accountStatus: 'ACTIVE'
  }});
  const adminSession = await prisma.session.create({ data: { customerId: admin.id, expiresAt: new Date(Date.now() + 60 * 60 * 1000) } });
  adminToken = jwt.sign({ sid: adminSession.id }, process.env.JWT_SECRET!, { subject: admin.id, expiresIn: '1h', issuer: 'boatswain-property-api', audience: 'boatswain-web' });
  const sales = await prisma.customer.create({ data: {
    fullName: 'Boatswain Sales Staff', email: `${suffix}-sales@example.test`, phone: '+2348030000003',
    passwordHash: await bcrypt.hash(password, 12), role: CustomerRole.SALES, accountStatus: 'ACTIVE'
  }});
  const salesSession = await prisma.session.create({ data: { customerId: sales.id, expiresAt: new Date(Date.now() + 60 * 60 * 1000) } });
  salesToken = jwt.sign({ sid: salesSession.id }, process.env.JWT_SECRET!, { subject: sales.id, expiresIn: '1h', issuer: 'boatswain-property-api', audience: 'boatswain-web' });
});

afterAll(async () => {
  if (academyCourseId) {
    await prisma.academyLessonProgress.deleteMany({ where: { enrollment: { courseId: academyCourseId } } });
    await prisma.academyEnrollment.deleteMany({ where: { courseId: academyCourseId } });
    await prisma.academyLesson.deleteMany({ where: { courseId: academyCourseId } });
    await prisma.academyCourse.deleteMany({ where: { id: academyCourseId } });
  }
  if (workforceWorkerId) {
    await prisma.timesheet.deleteMany({ where: { workerId: workforceWorkerId } });
    await prisma.workAssignment.deleteMany({ where: { workerId: workforceWorkerId } });
    await prisma.$executeRawUnsafe('ALTER TABLE "WorkerAuditEvent" DISABLE TRIGGER "WorkerAuditEvent_immutable"');
    await prisma.workerAuditEvent.deleteMany({ where: { workerId: workforceWorkerId } });
    await prisma.$executeRawUnsafe('ALTER TABLE "WorkerAuditEvent" ENABLE TRIGGER "WorkerAuditEvent_immutable"');
    await prisma.worker.deleteMany({ where: { id: workforceWorkerId } });
  }
  if (pendingWalletFundingId) await prisma.walletFunding.deleteMany({ where: { id: pendingWalletFundingId } });
  if (pendingVirtualAccountId) await prisma.virtualAccount.deleteMany({ where: { id: pendingVirtualAccountId } });
  if (walletFundingId) {
    await prisma.$executeRawUnsafe('ALTER TABLE "LedgerEntry" DISABLE TRIGGER "LedgerEntry_immutable_update"');
    try {
      await prisma.ledgerEntry.deleteMany({ where: { walletFundingId } });
    } finally {
      await prisma.$executeRawUnsafe('ALTER TABLE "LedgerEntry" ENABLE TRIGGER "LedgerEntry_immutable_update"');
    }
    await prisma.walletFunding.deleteMany({ where: { id: walletFundingId } });
  }
  if (virtualAccountId) await prisma.virtualAccount.deleteMany({ where: { id: virtualAccountId } });
  await prisma.installment.deleteMany({ where: { paymentPlan: { reservation: { plotId } } } });
  await prisma.paymentPlan.deleteMany({ where: { reservation: { plotId } } });
  await prisma.reservation.deleteMany({ where: { OR: [{ plotId }, { plot: { estateId } }, { plot: { estateId: managedEstateId } }] } });
  if (managedEstateId) await prisma.plot.deleteMany({ where: { estateId: managedEstateId } });
  if (managedEstateId) await prisma.estate.deleteMany({ where: { id: managedEstateId } });
  await prisma.enquiry.deleteMany({ where: { email: { contains: suffix } } });
  await prisma.plot.deleteMany({ where: { estateId } });
  await prisma.estate.deleteMany({ where: { id: estateId } });
  await prisma.customer.deleteMany({ where: { email: { contains: suffix } } });
  await prisma.$disconnect();
});

describe('Boatswain Property API', () => {
  it('exposes authenticated virtual-account status and a customer-isolated wallet', async () => {
    const unavailable = await request(app).get('/api/me/virtual-account')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(unavailable.status).toBe(200);
    expect(unavailable.body.available).toBe(false);
    expect(unavailable.body.virtualAccount).toBeNull();
    expect(unavailable.body.message).toContain('Do not transfer funds');

    const wallet = await request(app).get('/api/me/wallet')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(wallet.status).toBe(200);
    expect(wallet.body.wallet).toEqual({ currency: 'NGN', balanceKobo: '0' });
    expect(wallet.body.entries).toEqual([]);
    expect((await request(app).get('/api/me/wallet')).status).toBe(401);
    const secondWallet = await request(app).get('/api/me/wallet')
      .set('Authorization', `Bearer ${secondCustomerToken}`);
    expect(secondWallet.status).toBe(200);
    expect(secondWallet.body.wallet.balanceKobo).toBe('0');
  });

  it('settles a verified bank transfer once and credits only its receiving customer', async () => {
    const customer = await prisma.customer.findUniqueOrThrow({
      where: { email: `${suffix}-one@example.test` }, select: { id: true }
    });
    const pendingAccount = await prisma.virtualAccount.create({ data: {
      customerId: customer.id, provider: 'test-provider', providerAccountRef: `pending-ref-${suffix}`,
      accountName: 'Boatswain Test Customer', bankName: 'Test Bank', accountNumber: testAccountNumber('pending'),
      currency: 'NGN', status: 'PENDING'
    }});
    pendingVirtualAccountId = pendingAccount.id;
    const pendingFunding = await prisma.walletFunding.create({ data: {
      customerId: customer.id, virtualAccountId: pendingAccount.id, provider: 'test-provider',
      providerTransactionId: `pending-tx-${suffix}`, amountKobo: 100n, currency: 'NGN', status: 'RECEIVED'
    }});
    pendingWalletFundingId = pendingFunding.id;
    await expect(settleVerifiedWalletFunding(prisma, pendingFunding.id))
      .rejects.toThrow('Receiving virtual account is not active');
    await prisma.walletFunding.delete({ where: { id: pendingFunding.id } });
    pendingWalletFundingId = '';
    await prisma.virtualAccount.delete({ where: { id: pendingAccount.id } });
    pendingVirtualAccountId = '';

    const account = await prisma.virtualAccount.create({ data: {
      customerId: customer.id, provider: 'test-provider', providerAccountRef: `ref-${suffix}`,
      accountName: 'Boatswain Test Customer', bankName: 'Test Bank', accountNumber: testAccountNumber('active'),
      currency: 'NGN', status: 'ACTIVE'
    }});
    virtualAccountId = account.id;
    const funding = await prisma.walletFunding.create({ data: {
      customerId: customer.id, virtualAccountId: account.id, provider: 'test-provider',
      providerTransactionId: `tx-${suffix}`, amountKobo: 35000000n, currency: 'NGN', status: 'RECEIVED'
    }});
    walletFundingId = funding.id;

    const [first, second] = await Promise.all([
      settleVerifiedWalletFunding(prisma, funding.id),
      settleVerifiedWalletFunding(prisma, funding.id)
    ]);
    expect(first.id).toBe(second.id);
    expect(first.amountKobo).toBe(35000000n);
    expect(first.direction).toBe('CREDIT');
    expect(first.entryType).toBe('WALLET_FUNDING');

    const accountResponse = await request(app).get('/api/me/virtual-account')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(accountResponse.status).toBe(200);
    expect(accountResponse.body.available).toBe(true);
    expect(accountResponse.body.virtualAccount.accountNumber).toBe(account.accountNumber);

    const wallet = await request(app).get('/api/me/wallet')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(wallet.status).toBe(200);
    expect(wallet.body.wallet.balanceKobo).toBe('35000000');
    const fundingEntries = wallet.body.entries.filter((entry: { reference?: string }) => entry.reference === `wallet-funding:test-provider:tx-${suffix}`);
    expect(fundingEntries).toHaveLength(1);
  });

  it('blocks pending customers from reserving plots and creating cloud transactions', async () => {
    const reservation = await request(app).post(`/api/plots/${plotId}/reservations`)
      .set('Authorization', `Bearer ${pendingCustomerToken}`);
    expect(reservation.status).toBe(403);
    expect(reservation.body.error).toContain('approved and active');
    const design = await request(app).post('/api/me/design-projects')
      .set('Authorization', `Bearer ${pendingCustomerToken}`)
      .send({ title: 'Pending customer design', document: { schemaVersion: 1 } });
    expect(design.status).toBe(403);
    const enrollment = await request(app).post('/api/me/academy/enrollments')
      .set('Authorization', `Bearer ${pendingCustomerToken}`)
      .send({ courseId: 'not-a-course' });
    expect(enrollment.status).toBe(403);
    const pendingProfile = await request(app).get('/api/me')
      .set('Authorization', `Bearer ${pendingCustomerToken}`);
    expect(pendingProfile.status).toBe(200);
    expect(pendingProfile.body.customer.accountStatus).toBe('PENDING');
  });

  it('enforces staff-only workforce access and records worker, assignment and timesheet audit', async () => {
    expect((await request(app).get('/api/staff/workers').set('Authorization', 'Bearer ' + customerToken)).status).toBe(403);
    expect((await request(app).get('/api/staff/workers').set('Authorization', 'Bearer ' + salesToken)).status).toBe(403);
    const created = await request(app).post('/api/staff/workers').set('Authorization', 'Bearer ' + adminToken).send({
      fullName: 'Test Farm Worker', email: 'farm-worker@example.test', phone: '+2348030000099',
      workerType: 'DAILY_LABOURER', department: 'FARM', jobTitle: 'Field Assistant',
      site: 'Ibadan Farm', emailOptIn: false, whatsappOptIn: false
    });
    expect(created.status).toBe(201);
    workforceWorkerId = created.body.worker.id;
    const assignment = await request(app).post('/api/staff/workers/' + workforceWorkerId + '/assignments').set('Authorization', 'Bearer ' + adminToken).send({
      title: 'Prepare nursery beds', description: 'Prepare and label seedling beds',
      site: 'Ibadan Farm', startsAt: new Date(Date.now() + 86400000).toISOString()
    });
    expect(assignment.status).toBe(201);
    const submitted = await request(app).post('/api/staff/workers/' + workforceWorkerId + '/timesheets').set('Authorization', 'Bearer ' + adminToken).send({
      assignmentId: assignment.body.assignment.id, workDate: new Date().toISOString().slice(0,10),
      hours: 7.5, workSummary: 'Prepared and watered nursery seedling beds.'
    });
    expect(submitted.status).toBe(201);
    expect(submitted.body.timesheet.status).toBe('SUBMITTED');
    const selfReview = await request(app).patch('/api/staff/timesheets/' + submitted.body.timesheet.id + '/review').set('Authorization', 'Bearer ' + adminToken).send({ status: 'APPROVED', reason: 'Verified work completed' });
    expect(selfReview.status).toBe(403);
    const reviewer = await prisma.customer.create({ data: {
      fullName: 'Boatswain Independent Reviewer', email: suffix + '-reviewer@example.test', phone: '+2348030000002',
      passwordHash: await bcrypt.hash(password, 12), role: CustomerRole.ADMIN, accountStatus: 'ACTIVE'
    }});
    const reviewerSession = await prisma.session.create({ data: { customerId: reviewer.id, expiresAt: new Date(Date.now() + 60 * 60 * 1000) } });
    const reviewerToken = jwt.sign({ sid: reviewerSession.id }, process.env.JWT_SECRET!, { subject: reviewer.id, expiresIn: '1h', issuer: 'boatswain-property-api', audience: 'boatswain-web' });
    const approved = await request(app).patch('/api/staff/timesheets/' + submitted.body.timesheet.id + '/review').set('Authorization', 'Bearer ' + reviewerToken).send({ status: 'APPROVED', reason: 'Verified against assignment and supervisor record' });
    expect(approved.status).toBe(200);
    expect(approved.body.timesheet.status).toBe('APPROVED');
    const listed = await request(app).get('/api/staff/workers?department=FARM&status=ACTIVE').set('Authorization', 'Bearer ' + adminToken);
    expect(listed.status).toBe(200);
    expect(listed.body.workers.some((worker: { id: string }) => worker.id === workforceWorkerId)).toBe(true);
    const audit = await request(app).get('/api/staff/workers/' + workforceWorkerId + '/audit').set('Authorization', 'Bearer ' + adminToken);
    expect(audit.body.events.some((event: { action: string }) => event.action === 'WORKER_CREATED')).toBe(true);
    await expect(prisma.workerAuditEvent.update({ where: { id: audit.body.events[0].id }, data: { action: 'ALTERED' } })).rejects.toThrow();
  });

  it('publishes an academy course and tracks private customer lesson completion', async () => {
    const forbidden = await request(app).post('/api/staff/academy/courses').set('Authorization', 'Bearer ' + customerToken).send({});
    expect(forbidden.status).toBe(403);
    const created = await request(app).post('/api/staff/academy/courses').set('Authorization', 'Bearer ' + adminToken).send({
      slug: suffix + '-farm-foundations', title: 'Farm Operations Foundations',
      description: 'Practical introduction to crop production, soil care, livestock routines and safe farm operations.',
      durationMonths: 2, lessons: [
        { title: 'Farm safety and site induction', summary: 'Safety basics', content: 'Understand personal protective equipment, hazard reporting, hygiene and safe movement around farm sites.', sequence: 1 },
        { title: 'Soil and crop preparation', summary: 'Field preparation', content: 'Learn soil preparation, seed selection, planting schedules, irrigation basics and field record keeping.', sequence: 2 }
      ]
    });
    expect(created.status).toBe(201);
    academyCourseId = created.body.course.id;
    expect((await request(app).get('/api/academy/courses')).body.courses.some((course: { id: string }) => course.id === academyCourseId)).toBe(false);
    const published = await request(app).patch('/api/staff/academy/courses/' + academyCourseId + '/status').set('Authorization', 'Bearer ' + adminToken).send({ status: 'PUBLISHED' });
    expect(published.status).toBe(200);
    const catalog = await request(app).get('/api/academy/courses');
    expect(catalog.body.courses.some((course: { id: string; durationMonths: number }) => course.id === academyCourseId && course.durationMonths === 2)).toBe(true);
    const enrolled = await request(app).post('/api/me/academy/enrollments').set('Authorization', 'Bearer ' + customerToken).send({ courseId: academyCourseId });
    expect(enrolled.status).toBe(200);
    const lessons = created.body.course.lessons;
    const first = await request(app).post('/api/me/academy/enrollments/' + enrolled.body.enrollment.id + '/lessons/' + lessons[0].id + '/complete').set('Authorization', 'Bearer ' + customerToken).send({});
    expect(first.status).toBe(200);
    expect(first.body.progressPercent).toBe(50);
    const second = await request(app).post('/api/me/academy/enrollments/' + enrolled.body.enrollment.id + '/lessons/' + lessons[1].id + '/complete').set('Authorization', 'Bearer ' + customerToken).send({});
    expect(second.status).toBe(200);
    expect(second.body.progressPercent).toBe(100);
    expect(second.body.enrollment.status).toBe('COMPLETED');
    const privateEnrollments = await request(app).get('/api/me/academy/enrollments').set('Authorization', 'Bearer ' + secondCustomerToken);
    expect(privateEnrollments.body.enrollments).toHaveLength(0);
  });

  it('reports liveness and database readiness', async () => {
    expect((await request(app).get('/health')).status).toBe(200);
    expect((await request(app).get('/ready')).status).toBe(200);
  });

  it('authenticates customers and scopes the profile to the token', async () => {
    const response = await request(app).get('/api/me').set('Authorization', `Bearer ${customerToken}`);
    expect(response.status).toBe(200);
    expect(response.body.customer.email).toBe(`${suffix}-one@example.test`);
    expect((await request(app).get('/api/me')).status).toBe(401);
  });

  it('publishes estate plots and serializes Naira amounts safely', async () => {
    const estates = await request(app).get('/api/estates');
    expect(estates.status).toBe(200);
    expect(estates.body.estates.some((e: { slug: string }) => e.slug === suffix)).toBe(true);
    const plots = await request(app).get(`/api/estates/${suffix}/plots`);
    expect(plots.status).toBe(200);
    expect(plots.body.plots[0].priceKobo).toBe('350000000');
  });

  it('requires explicit consent and stores a valid enquiry', async () => {
    const body = { fullName: 'Test Buyer', email: `${suffix}-enquiry@example.test`, phone: '+2348030000000', interest: 'Property', message: 'Please contact me about a plot.' };
    expect((await request(app).post('/api/enquiries').send({ ...body, contactConsent: false })).status).toBe(400);
    const accepted = await request(app).post('/api/enquiries').send({ ...body, contactConsent: true });
    expect(accepted.status).toBe(201);
  });

  it('does not allow customer tokens into staff-only enquiries', async () => {
    const response = await request(app).get('/api/staff/enquiries').set('Authorization', `Bearer ${customerToken}`);
    expect(response.status).toBe(403);
  });


  it('restricts inventory management to administrators and supports verified plot records', async () => {
    const denied = await request(app).post('/api/staff/estates').set('Authorization', `Bearer ${customerToken}`)
      .send({ name: 'Forbidden Estate', slug: `${suffix}-forbidden`, location: 'Ibadan, Oyo State' });
    expect(denied.status).toBe(403);

    const created = await request(app).post('/api/staff/estates').set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Managed Test Estate', slug: `${suffix}-managed`, location: 'Ibadan, Oyo State', published: true });
    expect(created.status).toBe(201);
    managedEstateId = created.body.estate.id;

    const plot = await request(app).post(`/api/staff/estates/${managedEstateId}/plots`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ plotCode: 'A-001', sizeSqm: 300, priceKobo: '350000000' });
    expect(plot.status).toBe(201);
    expect(plot.body.plot.priceKobo).toBe('350000000');

    const updated = await request(app).patch(`/api/staff/plots/${plot.body.plot.id}`)
      .set('Authorization', `Bearer ${adminToken}`).send({ priceKobo: '375000000' });
    expect(updated.status).toBe(200);
    expect(updated.body.plot.priceKobo).toBe('375000000');

    const publicPlots = await request(app).get(`/api/estates/${suffix}-managed/plots`);
    expect(publicPlots.status).toBe(200);
    expect(publicPlots.body.plots).toHaveLength(1);
  });

  it('allows only one customer to hold a plot at a time', async () => {
    const attempts = await Promise.all([
      request(app).post(`/api/plots/${plotId}/reservations`).set('Authorization', `Bearer ${customerToken}`),
      request(app).post(`/api/plots/${plotId}/reservations`).set('Authorization', `Bearer ${secondCustomerToken}`)
    ]);
    expect(attempts.map(r => r.status).sort()).toEqual([201, 409]);
    expect(attempts.find(r => r.status === 201)?.body.reservation.status).toBe('ACTIVE');
    const winningAttempt = attempts.findIndex(r => r.status === 201);
    const winnerToken = winningAttempt === 0 ? customerToken : secondCustomerToken;
    const loserToken = winningAttempt === 0 ? secondCustomerToken : customerToken;
    const ownReservations = await request(app).get('/api/me/reservations').set('Authorization', `Bearer ${winnerToken}`);
    const otherReservations = await request(app).get('/api/me/reservations').set('Authorization', `Bearer ${loserToken}`);
    expect(ownReservations.status).toBe(200);
    expect(ownReservations.body.reservations).toHaveLength(1);
    expect(ownReservations.body.reservations[0].plot.estate.name).toBe('Automated Test Estate');
    expect(otherReservations.body.reservations).toHaveLength(0);

    const reservationId = attempts.find(r => r.status === 201)!.body.reservation.id as string;
    const customerPlanDenied = await request(app).post(`/api/staff/reservations/${reservationId}/payment-plan`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ depositKobo: '35000000', installmentCount: 6, intervalDays: 30 });
    expect(customerPlanDenied.status).toBe(403);

    const createdPlan = await request(app).post(`/api/staff/reservations/${reservationId}/payment-plan`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ depositKobo: '35000000', installmentCount: 6, intervalDays: 30 });
    expect(createdPlan.status).toBe(201);
    expect(createdPlan.body.paymentPlan.totalPriceKobo).toBe('350000000');
    expect(createdPlan.body.paymentPlan.depositDueKobo).toBe('35000000');
    expect(createdPlan.body.paymentPlan.installments).toHaveLength(6);
    expect(createdPlan.body.paymentPlan.installments.every((item: { amountKobo: string }) => item.amountKobo === '52500000')).toBe(true);

    const ownPlans = await request(app).get('/api/me/payment-plans').set('Authorization', `Bearer ${winnerToken}`);
    const otherPlans = await request(app).get('/api/me/payment-plans').set('Authorization', `Bearer ${loserToken}`);
    expect(ownPlans.status).toBe(200);
    expect(ownPlans.body.paymentPlans).toHaveLength(1);
    expect(ownPlans.body.paymentPlans[0].installments).toHaveLength(6);
    expect(ownPlans.body.paymentPlans[0].ledgerEntries).toHaveLength(0);
    expect(otherPlans.body.paymentPlans).toHaveLength(0);
  });

  it('stores versioned design projects per customer and creates an indicative estimate', async () => {
    const body = { title: 'Test family home', description: 'A concept design', document: { schemaVersion: 3, level: 'Ground floor', gridMetres: 1, items: [{ type: 'wall', id: 'ground-wall', x: 1, y: 1, x2: 4, y2: 1 }], floors: { 'Ground floor': [{ type: 'wall', id: 'ground-wall', x: 1, y: 1, x2: 4, y2: 1 }], 'First floor': [{ type: 'wall', id: 'first-wall', x: 1, y: 1, x2: 4, y2: 1 }, { type: 'stairwell', id: 'first-stair-void', x: 2, y: 2, x2: 3, y2: 6 }] }, architecture: { schemaVersion: 2, levels: { 'Ground floor': { metrics: { grossFloorAreaSqm: 100, voidAreaSqm: 0 } }, 'First floor': { metrics: { grossFloorAreaSqm: 100, voidAreaSqm: 4 } } } } } };
    expect((await request(app).post('/api/me/design-projects').send(body)).status).toBe(401);
    const created = await request(app).post('/api/me/design-projects').set('Authorization', `Bearer ${customerToken}`).send(body);
    expect(created.status).toBe(201);
    const id = created.body.project.id as string;
    const glbFixture = Buffer.alloc(12); glbFixture.write('glTF', 0, 'ascii'); glbFixture.writeUInt32LE(2, 4); glbFixture.writeUInt32LE(12, 8);
    const uploadedAsset = await request(app).post(`/api/me/design-projects/${id}/assets`).set('Authorization', `Bearer ${customerToken}`).set('Content-Type', 'model/gltf-binary').set('X-Asset-Filename', 'family-home.glb').send(glbFixture);
    expect(uploadedAsset.status).toBe(201);
    expect(uploadedAsset.body.asset.fileName).toBe('family-home.glb');
    expect(uploadedAsset.body.asset.byteSize).toBe(12);
    const duplicateAsset = await request(app).post(`/api/me/design-projects/${id}/assets`).set('Authorization', `Bearer ${customerToken}`).set('Content-Type', 'model/gltf-binary').set('X-Asset-Filename', 'duplicate.glb').send(glbFixture);
    expect(duplicateAsset.status).toBe(200);
    expect(duplicateAsset.body.reused).toBe(true);
    expect((await request(app).post(`/api/me/design-projects/${id}/assets`).set('Authorization', `Bearer ${customerToken}`).set('Content-Type', 'model/gltf-binary').send(Buffer.alloc(12))).status).toBe(415);
    expect((await request(app).get(`/api/me/design-projects/${id}/assets`).set('Authorization', `Bearer ${customerToken}`)).body.assets).toHaveLength(1);
    expect((await request(app).get(`/api/me/design-projects/${id}/assets/${uploadedAsset.body.asset.id}/content`).set('Authorization', `Bearer ${secondCustomerToken}`)).status).toBe(404);
    const downloadedAsset = await request(app).get(`/api/me/design-projects/${id}/assets/${uploadedAsset.body.asset.id}/content`).set('Authorization', `Bearer ${customerToken}`).buffer(true).parse((response, callback) => {
      const chunks: Buffer[] = [];
      response.on('data', chunk => chunks.push(Buffer.from(chunk)));
      response.on('end', () => callback(null, Buffer.concat(chunks)));
    });
    expect(downloadedAsset.status).toBe(200);
    expect(downloadedAsset.body).toEqual(glbFixture);
    const ownList = await request(app).get('/api/me/design-projects').set('Authorization', `Bearer ${customerToken}`);
    const otherList = await request(app).get('/api/me/design-projects').set('Authorization', `Bearer ${secondCustomerToken}`);
    expect(ownList.body.projects.some((p: { id: string }) => p.id === id)).toBe(true);
    expect(otherList.body.projects.some((p: { id: string }) => p.id === id)).toBe(false);
    expect((await request(app).get(`/api/me/design-projects/${id}`).set('Authorization', `Bearer ${secondCustomerToken}`)).status).toBe(404);
    const updated = await request(app).put(`/api/me/design-projects/${id}`).set('Authorization', `Bearer ${customerToken}`)
      .send({ ...body, title: 'Updated family home', document: { ...body.document, level: 'First floor', assetRefs: [{ id: uploadedAsset.body.asset.id, fileName: uploadedAsset.body.asset.fileName }] } });
    expect(updated.status).toBe(200);
    expect(updated.body.versionNumber).toBe(2);
    const concurrentSaves = await Promise.all([
      request(app).put(`/api/me/design-projects/${id}`).set('Authorization', `Bearer ${customerToken}`)
        .send({ ...body, title: 'Concurrent save A', document: { ...body.document, assetRefs: [{ id: uploadedAsset.body.asset.id }] } }),
      request(app).put(`/api/me/design-projects/${id}`).set('Authorization', `Bearer ${customerToken}`)
        .send({ ...body, title: 'Concurrent save B', document: { ...body.document, assetRefs: [{ id: uploadedAsset.body.asset.id }] } })
    ]);
    expect(concurrentSaves.map(result => result.status)).toEqual([200, 200]);
    expect(concurrentSaves.map(result => result.body.versionNumber).sort()).toEqual([3, 4]);
    const separateProject = await request(app).post('/api/me/design-projects').set('Authorization', `Bearer ${customerToken}`).send({ ...body, title: 'Separate design project' });
    const crossProjectAsset = await request(app).put(`/api/me/design-projects/${separateProject.body.project.id}`).set('Authorization', `Bearer ${customerToken}`).send({ ...body, document: { ...body.document, assetRefs: [{ id: uploadedAsset.body.asset.id }] } });
    expect(crossProjectAsset.status).toBe(400);
    expect((await request(app).put(`/api/me/design-projects/${id}`).set('Authorization', `Bearer ${secondCustomerToken}`).send(body)).status).toBe(404);
    const estimate = await request(app).post(`/api/me/design-projects/${id}/estimates`).set('Authorization', `Bearer ${customerToken}`)
      .send({ floorAreaSqm: 120, rateNairaPerSqm: 250000, contingencyPercent: 10, assumptions: { source: 'customer-entered scenario' } });
    expect(estimate.status).toBe(201);
    expect(estimate.body.estimate.baseAmountKobo).toBe('3000000000');
    expect(estimate.body.estimate.totalEstimateKobo).toBe('3300000000');
    const decimalEstimate = await request(app).post(`/api/me/design-projects/${id}/estimates`).set('Authorization', `Bearer ${customerToken}`)
      .send({ floorAreaSqm: 120.5, rateNairaPerSqm: 250000, contingencyPercent: 10, assumptions: { source: 'measured room polygons' } });
    expect(decimalEstimate.status).toBe(201);
    expect(decimalEstimate.body.estimate.baseAmountKobo).toBe('3012500000');
    expect(decimalEstimate.body.estimate.totalEstimateKobo).toBe('3313750000');
    const loaded = await request(app).get(`/api/me/design-projects/${id}`).set('Authorization', `Bearer ${customerToken}`);
    expect(loaded.body.project.versions).toHaveLength(4);
    expect(loaded.body.project.versions[0].document.floors['First floor'][1].type).toBe('stairwell');
    expect(loaded.body.project.versions[0].document.assetRefs[0].id).toBe(uploadedAsset.body.asset.id);
    expect(loaded.body.project.assets[0].checksum).toBe(uploadedAsset.body.asset.checksum);
    expect(loaded.body.project.versions[0].document.architecture.levels['First floor'].metrics.voidAreaSqm).toBe(4);
    expect(loaded.body.project.versions.find((version: { versionNumber: number }) => version.versionNumber === 1).document.level).toBe('Ground floor');
    expect(loaded.body.project.estimates).toHaveLength(2);
    expect(loaded.body.project.estimates.map((item: { floorAreaSqm: string }) => Number(item.floorAreaSqm)).sort((a: number, b: number) => a - b)).toEqual([120, 120.5]);
  });

  it('releases expired plot holds when public inventory is read', async () => {
    const created = await prisma.plot.create({ data: {
      estateId, plotCode: 'TEST-EXPIRED', sizeSqm: 300, priceKobo: 350000000n
    } });
    const held = await request(app).post(`/api/plots/${created.id}/reservations`)
      .set('Authorization', `Bearer ${customerToken}`);
    expect(held.status).toBe(201);
    await prisma.reservation.update({
      where: { id: held.body.reservation.id },
      data: { expiresAt: new Date(Date.now() - 1000) }
    });

    const inventory = await request(app).get(`/api/estates/${suffix}/plots`);
    expect(inventory.status).toBe(200);
    expect(inventory.body.plots.some((plot: { id: string }) => plot.id === created.id)).toBe(true);

    const reservation = await prisma.reservation.findUnique({ where: { id: held.body.reservation.id } });
    const releasedPlot = await prisma.plot.findUnique({ where: { id: created.id } });
    expect(reservation?.status).toBe('EXPIRED');
    expect(releasedPlot?.status).toBe('AVAILABLE');
  });

  it('returns generic password recovery responses and consumes a hashed one-time token', async () => {
    const email = `${suffix}-password-reset@example.test`;
    const oldSession = await register(email);
    let deliveredUrl = '';
    process.env.PASSWORD_RESET_URL = 'https://boatswaingroup.github.io/';
    setPasswordResetEmailSenderForTests(async (recipient, url) => { expect(recipient).toBe(email); deliveredUrl = url; });
    const known = await request(app).post('/api/auth/password-reset/request').send({ email });
    const unknown = await request(app).post('/api/auth/password-reset/request').send({ email: `${suffix}-unknown@example.test` });
    expect(known.status).toBe(202);
    expect(unknown.status).toBe(202);
    expect(known.body.message).toBe(unknown.body.message);
    const rawToken = new URLSearchParams(new URL(deliveredUrl).hash.slice(1)).get('passwordResetToken');
    expect(rawToken).toMatch(/^[a-f0-9]{64}$/);
    const tokenHash = createHash('sha256').update(rawToken!).digest('hex');
    const stored = await prisma.passwordResetToken.findUnique({ where: { tokenHash } });
    expect(stored).not.toBeNull();
    expect(stored!.tokenHash).not.toBe(rawToken);
    const reset = await request(app).post('/api/auth/password-reset/confirm').send({ token: rawToken, password: 'sample-value-123456' });
    expect(reset.status).toBe(200);
    expect((await request(app).get('/api/me').set('Authorization', `Bearer ${oldSession}`)).status).toBe(401);
    expect((await request(app).post('/api/auth/login').send({ email, password: 'sample-value-123456' })).status).toBe(200);
    const reused = await request(app).post('/api/auth/password-reset/confirm').send({ token: rawToken, password: 'another-sample-123456' });
    expect(reused.status).toBe(400);
    setPasswordResetEmailSenderForTests(null);
  });

  it('rejects expired password recovery links', async () => {
    const email = `${suffix}-expired-reset@example.test`;
    await register(email);
    let deliveredUrl = '';
    process.env.PASSWORD_RESET_URL = 'https://boatswaingroup.github.io/';
    setPasswordResetEmailSenderForTests(async (_recipient, url) => { deliveredUrl = url; });
    const requested = await request(app).post('/api/auth/password-reset/request').send({ email });
    expect(requested.status).toBe(202);
    const rawToken = new URLSearchParams(new URL(deliveredUrl).hash.slice(1)).get('passwordResetToken')!;
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    await prisma.passwordResetToken.update({ where: { tokenHash }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const expired = await request(app).post('/api/auth/password-reset/confirm').send({ token: rawToken, password: 'sample-value-123456' });
    expect(expired.status).toBe(400);
    setPasswordResetEmailSenderForTests(null);
  });

  it('revokes the current session and all sessions on request', async () => {
    const current = await register(`${suffix}-logout@example.test`);
    const logout = await request(app).post('/api/auth/logout').set('Authorization', `Bearer ${current}`);
    expect(logout.status).toBe(200);
    expect((await request(app).get('/api/me').set('Authorization', `Bearer ${current}`)).status).toBe(401);

    const first = await register(`${suffix}-logout-all@example.test`);
    const login = await request(app).post('/api/auth/login').send({ email: `${suffix}-logout-all@example.test`, password });
    expect(login.status).toBe(200);
    const second = login.body.accessToken as string;
    const revokeAll = await request(app).post('/api/auth/logout-all').set('Authorization', `Bearer ${first}`);
    expect(revokeAll.status).toBe(200);
    expect(revokeAll.body.revokedSessions).toBe(2);
    expect((await request(app).get('/api/me').set('Authorization', `Bearer ${second}`)).status).toBe(401);
  });

});
