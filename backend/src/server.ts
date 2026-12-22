import 'dotenv/config';
import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Prisma, PrismaClient, CustomerRole, PlotStatus, ReservationStatus } from '@prisma/client';
import { z } from 'zod';
import { pathToFileURL } from 'node:url';
import { createHash, randomBytes } from 'node:crypto';
import nodemailer from 'nodemailer';

const required = ['DATABASE_URL', 'JWT_SECRET'] as const;
for (const key of required) {
  if (!process.env[key]) throw new Error(`Missing required environment variable: ${key}`);
}
if ((process.env.JWT_SECRET ?? '').length < 32) throw new Error('JWT_SECRET must contain at least 32 characters');

export const prisma = new PrismaClient();
export const app = express();
app.disable('x-powered-by');
app.use(helmet());
app.use(cors({ origin: (process.env.CORS_ORIGIN ?? '').split(',').map(v => v.trim()).filter(Boolean), credentials: false }));
app.use(express.json({ limit: '32kb' }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false }));
app.use('/api/auth/password-reset/request', rateLimit({ windowMs: 60 * 60 * 1000, limit: 5, standardHeaders: 'draft-7', legacyHeaders: false }));
app.use('/api/auth/password-reset/confirm', rateLimit({ windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false }));
app.use('/api/enquiries', rateLimit({ windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false }));

type AuthUser = { id: string; role: CustomerRole; accountStatus: string; sessionId: string };
type AuthedRequest = Request & { user?: AuthUser };
const asyncRoute = (fn: (req: AuthedRequest, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req as AuthedRequest, res)).catch(next);

async function withSerializableRetry<T>(operation: () => Promise<T>, attempts = 5): Promise<T> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      const conflict = error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034';
      if (!conflict) throw error;
      if (attempt === attempts - 1) throw Object.assign(new Error('A concurrent update prevented this save. Refresh and try again.'), { statusCode: 409 });
      await new Promise(resolve => setTimeout(resolve, 20 * (attempt + 1)));
    }
  }
  throw new Error('Serializable transaction retry limit reached');
}

function authenticate(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = req.header('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Authentication required' });
  let decoded: jwt.JwtPayload;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET!, { issuer: 'boatswain-property-api', audience: 'boatswain-web' }) as jwt.JwtPayload;
  } catch {
    return res.status(401).json({ error: 'Invalid or expired access token' });
  }
  if (typeof decoded.sub !== 'string' || typeof decoded.sid !== 'string') {
    return res.status(401).json({ error: 'Invalid access token' });
  }
  void prisma.session.findUnique({
    where: { id: decoded.sid },
    include: { customer: { select: { id: true, role: true, accountStatus: true } } }
  }).then(session => {
    if (!session || session.customerId !== decoded.sub || session.revokedAt || session.expiresAt <= new Date()) {
      return res.status(401).json({ error: 'Session is no longer active' });
    }
    req.user = { id: session.customer.id, role: session.customer.role, accountStatus: session.customer.accountStatus, sessionId: session.id };
    next();
  }).catch(next);
}
function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user || req.user.role !== CustomerRole.ADMIN || req.user.accountStatus !== 'ACTIVE') return res.status(403).json({ error: 'An active administrator account is required' });
  next();
}
function requireActiveCustomer(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user || req.user.role !== CustomerRole.CUSTOMER || req.user.accountStatus !== 'ACTIVE') {
    return res.status(403).json({ error: 'Your Boatswain customer account must be approved and active before you can reserve plots, save cloud designs, or enrol in courses.' });
  }
  next();
}

function requireStaff(req: AuthedRequest, res: Response, next: NextFunction) {
  const staffRoles = new Set<CustomerRole>([CustomerRole.ADMIN, CustomerRole.SALES, CustomerRole.FINANCE]);
  if (!req.user || req.user.accountStatus !== 'ACTIVE' || !staffRoles.has(req.user.role)) {
    return res.status(403).json({ error: 'Staff access required' });
  }
  next();
}

function requirePeopleOps(req: AuthedRequest, res: Response, next: NextFunction) {
  const allowed = req.user?.role === CustomerRole.ADMIN || req.user?.role === CustomerRole.FINANCE;
  if (!req.user || req.user.accountStatus !== 'ACTIVE' || !allowed) {
    return res.status(403).json({ error: 'Active administrator or finance access required' });
  }
  next();
}

async function releaseExpiredReservations(): Promise<void> {
  const now = new Date();
  await prisma.$transaction(async tx => {
    const expired = await tx.reservation.findMany({
      where: { status: ReservationStatus.ACTIVE, expiresAt: { lte: now } },
      select: { id: true, plotId: true }
    });
    if (expired.length === 0) return;
    const reservationIds = expired.map(item => item.id);
    const plotIds = [...new Set(expired.map(item => item.plotId))];
    await tx.reservation.updateMany({
      where: { id: { in: reservationIds }, status: ReservationStatus.ACTIVE, expiresAt: { lte: now } },
      data: { status: ReservationStatus.EXPIRED }
    });
    await tx.plot.updateMany({
      where: {
        id: { in: plotIds },
        status: PlotStatus.RESERVED,
        reservations: { none: { status: ReservationStatus.ACTIVE, expiresAt: { gt: now } } }
      },
      data: { status: PlotStatus.AVAILABLE }
    });
  });
}
const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254).transform(v => v.toLowerCase()),
  phone: z.string().trim().min(7).max(24),
  password: z.string().min(12).max(128)
});
const loginSchema = z.object({ email: z.string().email().transform(v => v.toLowerCase()), password: z.string().min(1).max(128) });
const passwordResetRequestSchema = z.object({ email: z.string().trim().email().max(254).transform(v => v.toLowerCase()) });
const passwordResetConfirmSchema = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/i), password: z.string().min(12).max(128) });

type PasswordResetEmailSender = (email: string, resetUrl: string) => Promise<void>;
const defaultPasswordResetEmailSender: PasswordResetEmailSender = async (email, resetUrl) => {
  const host = process.env.SMTP_HOST;
  const from = process.env.SMTP_FROM;
  if (!host || !from) throw new Error('SMTP password-reset delivery is not configured');
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASSWORD;
  const transport = nodemailer.createTransport({ host, port: Number(process.env.SMTP_PORT || 587), secure: process.env.SMTP_SECURE === 'true', auth: user && pass ? { user, pass } : undefined });
  await transport.sendMail({
    from, to: email, subject: 'Reset your Boatswain account password',
    text: 'We received a request to reset your Boatswain account password. This link expires in 30 minutes and can only be used once:\n\n' + resetUrl + '\n\nIf you did not request this, you can ignore this email.',
    html: '<p>We received a request to reset your Boatswain account password.</p><p><a href="' + resetUrl + '">Choose a new password</a></p><p>This link expires in 30 minutes and can only be used once. If you did not request this, you can ignore this email.</p>'
  });
};
let passwordResetEmailSender: PasswordResetEmailSender = defaultPasswordResetEmailSender;
export function setPasswordResetEmailSenderForTests(sender: PasswordResetEmailSender | null) { passwordResetEmailSender = sender ?? defaultPasswordResetEmailSender; }
const estateCreateSchema = z.object({
  name: z.string().trim().min(2).max(160),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(100),
  location: z.string().trim().min(2).max(200),
  description: z.string().trim().max(5000).optional(),
  published: z.boolean().optional()
});
const plotCreateSchema = z.object({
  plotCode: z.string().trim().min(1).max(40),
  sizeSqm: z.number().int().positive().max(1000000).optional(),
  priceKobo: z.string().regex(/^\d{1,18}$/).optional()
});
const plotUpdateSchema = z.object({
  sizeSqm: z.number().int().positive().max(1000000).nullable().optional(),
  priceKobo: z.string().regex(/^\d{1,18}$/).nullable().optional(),
  status: z.nativeEnum(PlotStatus).optional()
}).refine(value => Object.keys(value).length > 0, 'At least one field is required');
const paymentPlanCreateSchema = z.object({
  depositKobo: z.string().regex(/^\d{1,18}$/),
  installmentCount: z.number().int().min(0).max(120),
  intervalDays: z.number().int().min(1).max(365).optional()
}).superRefine((value, ctx) => {
  if (value.installmentCount > 0 && value.intervalDays === undefined) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['intervalDays'], message: 'An interval is required when instalments are enabled' });
  }
  if (value.installmentCount === 0 && value.intervalDays !== undefined) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['intervalDays'], message: 'An interval is not used for a full-balance payment' });
  }
});

async function issueSession(customer: { id: string; role: CustomerRole; fullName: string; email: string }) {
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
  const session = await prisma.session.create({ data: { customerId: customer.id, expiresAt } });
  const accessToken = jwt.sign({ sid: session.id }, process.env.JWT_SECRET!, {
    subject: customer.id, expiresIn: '1h', issuer: 'boatswain-property-api', audience: 'boatswain-web'
  });
  return { customer: { id: customer.id, fullName: customer.fullName, email: customer.email, role: customer.role }, accessToken, tokenType: 'Bearer', expiresIn: 3600 };
}

const enquirySchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254),
  phone: z.string().trim().min(7).max(24),
  interest: z.string().trim().min(2).max(100),
  message: z.string().trim().min(5).max(3000),
  contactConsent: z.literal(true)
});

app.get('/health', (_req, res) => res.json({ ok: true, service: 'boatswain-property-api' }));
app.get('/ready', asyncRoute(async (_req, res) => {
  await prisma.$queryRaw`SELECT 1`;
  res.json({ ok: true, database: 'connected' });
}));

app.post('/api/auth/register', asyncRoute(async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid registration details', details: parsed.error.flatten() });
  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  try {
    const customer = await prisma.customer.create({ data: {
      fullName: parsed.data.fullName, email: parsed.data.email, phone: parsed.data.phone, passwordHash
    }, select: { id: true, fullName: true, email: true, role: true } });
    const sessionResponse = await issueSession(customer);
    return res.status(201).json(sessionResponse);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return res.status(409).json({ error: 'An account with this email already exists' });
    throw error;
  }
}));

app.post('/api/auth/login', asyncRoute(async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid login details' });
  const customer = await prisma.customer.findUnique({ where: { email: parsed.data.email } });
  if (!customer || !customer.passwordHash || !(await bcrypt.compare(parsed.data.password, customer.passwordHash))) return res.status(401).json({ error: 'Email or password is incorrect' });
  return res.json(await issueSession(customer));
}));

app.post('/api/auth/password-reset/request', asyncRoute(async (req, res) => {
  const parsed = passwordResetRequestSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Enter a valid email address' });
  const startedAt = Date.now();
  const genericMessage = 'If an account with that email exists, a password reset link will be sent.';
  const customer = await prisma.customer.findUnique({ where: { email: parsed.data.email }, select: { id: true, email: true } });
  if (customer) {
    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const now = new Date();
    await prisma.passwordResetToken.updateMany({ where: { customerId: customer.id, usedAt: null }, data: { usedAt: now } });
    const resetToken = await prisma.passwordResetToken.create({ data: { customerId: customer.id, tokenHash, expiresAt: new Date(now.getTime() + 30 * 60 * 1000) } });
    try {
      const configuredUrl = process.env.PASSWORD_RESET_URL;
      if (!configuredUrl) throw new Error('PASSWORD_RESET_URL is not configured');
      const resetUrl = new URL(configuredUrl);
      if (resetUrl.protocol !== 'https:' && resetUrl.hostname !== 'localhost') throw new Error('PASSWORD_RESET_URL must use HTTPS outside local development');
      resetUrl.hash = new URLSearchParams({ passwordResetToken: rawToken }).toString();
      void passwordResetEmailSender(customer.email, resetUrl.toString()).catch(async () => {
        await prisma.passwordResetToken.delete({ where: { id: resetToken.id } }).catch(() => undefined);
        console.error('Password reset email delivery failed; verify the configured email service.');
      });
    } catch {
      await prisma.passwordResetToken.delete({ where: { id: resetToken.id } }).catch(() => undefined);
      console.error('Password reset email delivery is unavailable; verify the configured email service.');
    }
  }
  const minimumResponseMs = 250;
  const remainingDelay = minimumResponseMs - (Date.now() - startedAt);
  if (remainingDelay > 0) await new Promise(resolve => setTimeout(resolve, remainingDelay));
  return res.status(202).json({ message: genericMessage });
}));

app.post('/api/auth/password-reset/confirm', asyncRoute(async (req, res) => {
  const parsed = passwordResetConfirmSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'The reset link is invalid or has expired. Request a new link.' });
  const tokenHash = createHash('sha256').update(parsed.data.token).digest('hex');
  const token = await prisma.passwordResetToken.findUnique({ where: { tokenHash } });
  const now = new Date();
  if (!token || token.usedAt || token.expiresAt <= now) return res.status(400).json({ error: 'The reset link is invalid or has expired. Request a new link.' });
  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  const completed = await prisma.$transaction(async tx => {
    const claimed = await tx.passwordResetToken.updateMany({ where: { id: token.id, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } });
    if (claimed.count !== 1) return false;
    await tx.customer.update({ where: { id: token.customerId }, data: { passwordHash } });
    await tx.session.updateMany({ where: { customerId: token.customerId, revokedAt: null }, data: { revokedAt: now } });
    await tx.passwordResetToken.updateMany({ where: { customerId: token.customerId, id: { not: token.id }, usedAt: null }, data: { usedAt: now } });
    return true;
  });
  if (!completed) return res.status(400).json({ error: 'The reset link is invalid or has expired. Request a new link.' });
  return res.json({ message: 'Your password has been reset. You can now sign in with your new password.' });
}));
app.post('/api/auth/logout', authenticate, asyncRoute(async (req, res) => {
  await prisma.session.updateMany({
    where: { id: req.user!.sessionId, customerId: req.user!.id, revokedAt: null },
    data: { revokedAt: new Date() }
  });
  return res.json({ ok: true, message: 'This session has been revoked' });
}));

app.post('/api/auth/logout-all', authenticate, asyncRoute(async (req, res) => {
  const result = await prisma.session.updateMany({
    where: { customerId: req.user!.id, revokedAt: null },
    data: { revokedAt: new Date() }
  });
  return res.json({ ok: true, revokedSessions: result.count });
}));

app.get('/api/me', authenticate, asyncRoute(async (req, res) => {
  const customer = await prisma.customer.findUnique({ where: { id: req.user!.id }, select: { id: true, fullName: true, email: true, phone: true, role: true, accountStatus: true, createdAt: true } });
  if (!customer) return res.status(404).json({ error: 'Customer account not found' });
  return res.json({ customer });
}));

app.get('/api/me/virtual-account', authenticate, asyncRoute(async (req, res) => {
  const account = await prisma.virtualAccount.findFirst({
    where: { customerId: req.user!.id, status: { in: ['ACTIVE', 'PENDING'] } },
    orderBy: { createdAt: 'desc' },
    select: { id: true, accountName: true, bankName: true, accountNumber: true, currency: true, status: true, createdAt: true }
  });
  if (!account || account.status !== 'ACTIVE') {
    return res.json({
      virtualAccount: account ? { status: account.status, currency: account.currency } : null,
      available: false,
      message: 'A dedicated bank account is not available yet. Do not transfer funds until official account details appear here.'
    });
  }
  return res.json({ virtualAccount: account, available: true });
}));

app.get('/api/me/wallet', authenticate, asyncRoute(async (req, res) => {
  const customerId = req.user!.id;
  const [credits, debits, entries] = await Promise.all([
    prisma.ledgerEntry.aggregate({ where: { customerId, direction: 'CREDIT', currency: 'NGN' }, _sum: { amountKobo: true } }),
    prisma.ledgerEntry.aggregate({ where: { customerId, direction: 'DEBIT', currency: 'NGN' }, _sum: { amountKobo: true } }),
    prisma.ledgerEntry.findMany({
      where: { customerId, currency: 'NGN' },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: { id: true, direction: true, entryType: true, amountKobo: true, currency: true, reference: true, description: true, createdAt: true }
    })
  ]);
  const credited = credits._sum.amountKobo ?? 0n;
  const debited = debits._sum.amountKobo ?? 0n;
  return res.json({
    wallet: { currency: 'NGN', balanceKobo: (credited - debited).toString() },
    entries: entries.map(entry => ({ ...entry, amountKobo: entry.amountKobo.toString() }))
  });
}));

app.get('/api/me/reservations', authenticate, asyncRoute(async (req, res) => {
  await releaseExpiredReservations();
  const reservations = await prisma.reservation.findMany({
    where: { customerId: req.user!.id },
    orderBy: { createdAt: 'desc' },
    take: 100,
    select: {
      id: true, status: true, expiresAt: true, createdAt: true,
      plot: { select: { plotCode: true, sizeSqm: true, priceKobo: true, estate: { select: { name: true, location: true } } } }
    }
  });
  return res.json({ reservations: reservations.map(item => ({
    ...item,
    plot: { ...item.plot, priceKobo: item.plot.priceKobo?.toString() ?? null }
  })) });
}));

app.get('/api/estates', asyncRoute(async (_req, res) => {
  await releaseExpiredReservations();
  const estates = await prisma.estate.findMany({ where: { published: true }, orderBy: { name: 'asc' }, include: { _count: { select: { plots: { where: { status: PlotStatus.AVAILABLE } } } } } });
  return res.json({ estates });
}));

app.get('/api/estates/:slug/plots', asyncRoute(async (req, res) => {
  await releaseExpiredReservations();
  const estate = await prisma.estate.findUnique({ where: { slug: req.params.slug } });
  if (!estate || !estate.published) return res.status(404).json({ error: 'Estate not found' });
  const plots = await prisma.plot.findMany({ where: { estateId: estate.id, status: PlotStatus.AVAILABLE }, select: { id: true, plotCode: true, sizeSqm: true, priceKobo: true, status: true }, orderBy: { plotCode: 'asc' } });
  return res.json({ estate: { id: estate.id, name: estate.name, slug: estate.slug }, plots: plots.map(plot => ({ ...plot, priceKobo: plot.priceKobo?.toString() ?? null })) });
}));

app.post('/api/enquiries', asyncRoute(async (req, res) => {
  const parsed = enquirySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid enquiry details', details: parsed.error.flatten() });
  const customerId = (req as AuthedRequest).user?.id;
  const enquiry = await prisma.enquiry.create({ data: { ...parsed.data, customerId } });
  return res.status(201).json({ enquiry: { id: enquiry.id, createdAt: enquiry.createdAt }, message: 'Enquiry received' });
}));

app.get('/api/staff/estates', authenticate, requireAdmin, asyncRoute(async (_req, res) => {
  await releaseExpiredReservations();
  const estates = await prisma.estate.findMany({
    orderBy: { createdAt: 'desc' },
    include: { plots: { orderBy: { plotCode: 'asc' }, select: { id: true, plotCode: true, sizeSqm: true, priceKobo: true, status: true } } }
  });
  return res.json({ estates: estates.map(estate => ({
    ...estate, plots: estate.plots.map(plot => ({ ...plot, priceKobo: plot.priceKobo?.toString() ?? null }))
  })) });
}));

app.post('/api/staff/estates', authenticate, requireAdmin, asyncRoute(async (req, res) => {
  const parsed = estateCreateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid estate details', details: parsed.error.flatten() });
  try {
    const estate = await prisma.estate.create({ data: parsed.data });
    return res.status(201).json({ estate });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return res.status(409).json({ error: 'An estate with this slug already exists' });
    throw error;
  }
}));

app.post('/api/staff/estates/:estateId/plots', authenticate, requireAdmin, asyncRoute(async (req, res) => {
  const parsed = plotCreateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid plot details', details: parsed.error.flatten() });
  const estate = await prisma.estate.findUnique({ where: { id: req.params.estateId } });
  if (!estate) return res.status(404).json({ error: 'Estate not found' });
  try {
    const plot = await prisma.plot.create({ data: {
      estateId: estate.id, plotCode: parsed.data.plotCode, sizeSqm: parsed.data.sizeSqm,
      priceKobo: parsed.data.priceKobo === undefined ? null : BigInt(parsed.data.priceKobo)
    }, select: { id: true, estateId: true, plotCode: true, sizeSqm: true, priceKobo: true, status: true } });
    return res.status(201).json({ plot: { ...plot, priceKobo: plot.priceKobo?.toString() ?? null } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return res.status(409).json({ error: 'That plot code already exists in this estate' });
    throw error;
  }
}));

app.patch('/api/staff/plots/:plotId', authenticate, requireAdmin, asyncRoute(async (req, res) => {
  const parsed = plotUpdateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid plot update', details: parsed.error.flatten() });
  const current = await prisma.plot.findUnique({ where: { id: req.params.plotId } });
  if (!current) return res.status(404).json({ error: 'Plot not found' });
  if (parsed.data.status && parsed.data.status !== current.status) {
    const activeReservation = await prisma.reservation.findFirst({
      where: { plotId: current.id, status: ReservationStatus.ACTIVE, expiresAt: { gt: new Date() } },
      select: { id: true }
    });
    if (activeReservation) return res.status(409).json({ error: 'A plot with an active customer reservation cannot change status' });
  }
  const data: Prisma.PlotUpdateInput = {};
  if (parsed.data.sizeSqm !== undefined) data.sizeSqm = parsed.data.sizeSqm;
  if (parsed.data.priceKobo !== undefined) data.priceKobo = parsed.data.priceKobo === null ? null : BigInt(parsed.data.priceKobo);
  if (parsed.data.status !== undefined) data.status = parsed.data.status;
  const plot = await prisma.plot.update({ where: { id: current.id }, data, select: { id: true, estateId: true, plotCode: true, sizeSqm: true, priceKobo: true, status: true } });
  return res.json({ plot: { ...plot, priceKobo: plot.priceKobo?.toString() ?? null } });
}));

app.post('/api/staff/reservations/:reservationId/payment-plan', authenticate, requireAdmin, asyncRoute(async (req, res) => {
  const parsed = paymentPlanCreateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid payment plan details', details: parsed.error.flatten() });
  const reservation = await prisma.reservation.findUnique({
    where: { id: req.params.reservationId },
    include: { plot: true }
  });
  if (!reservation || reservation.status !== ReservationStatus.ACTIVE || reservation.expiresAt <= new Date()) {
    return res.status(409).json({ error: 'A current active plot reservation is required to create a payment plan' });
  }
  if (reservation.plot.status !== PlotStatus.RESERVED || reservation.plot.priceKobo === null) {
    return res.status(409).json({ error: 'The reserved plot must have an approved price before a plan can be created' });
  }
  const totalPriceKobo = reservation.plot.priceKobo;
  const depositDueKobo = BigInt(parsed.data.depositKobo);
  if (depositDueKobo > totalPriceKobo) return res.status(400).json({ error: 'Deposit cannot exceed the approved plot price' });
  if (parsed.data.installmentCount === 0 && depositDueKobo !== totalPriceKobo) {
    return res.status(400).json({ error: 'A plan without instalments must collect the full approved price as its deposit due' });
  }
  if (parsed.data.installmentCount > 0 && depositDueKobo === totalPriceKobo) {
    return res.status(400).json({ error: 'Instalments cannot be added when the full price is due as the deposit' });
  }
  const remaining = totalPriceKobo - depositDueKobo;
  const count = BigInt(parsed.data.installmentCount);
  const baseAmount = count > 0n ? remaining / count : 0n;
  const remainder = count > 0n ? remaining % count : 0n;
  const now = new Date();
  const installments = Array.from({ length: parsed.data.installmentCount }, (_, index) => ({
    sequenceNumber: index + 1,
    amountKobo: baseAmount + (BigInt(index) < remainder ? 1n : 0n),
    dueAt: new Date(now.getTime() + (parsed.data.intervalDays! * (index + 1) * 24 * 60 * 60 * 1000))
  }));
  try {
    const plan = await prisma.paymentPlan.create({
      data: {
        reservationId: reservation.id,
        customerId: reservation.customerId,
        totalPriceKobo,
        depositDueKobo,
        installmentCount: parsed.data.installmentCount,
        intervalDays: parsed.data.intervalDays ?? null,
        installments: { create: installments }
      },
      include: { installments: { orderBy: { sequenceNumber: 'asc' } } }
    });
    return res.status(201).json({ paymentPlan: {
      ...plan,
      totalPriceKobo: plan.totalPriceKobo.toString(),
      depositDueKobo: plan.depositDueKobo.toString(),
      installments: plan.installments.map(item => ({ ...item, amountKobo: item.amountKobo.toString() }))
    } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return res.status(409).json({ error: 'A payment plan already exists for this reservation' });
    }
    throw error;
  }
}));

app.get('/api/me/payment-plans', authenticate, asyncRoute(async (req, res) => {
  const plans = await prisma.paymentPlan.findMany({
    where: { customerId: req.user!.id },
    orderBy: { createdAt: 'desc' },
    include: {
      reservation: { select: { id: true, plot: { select: { plotCode: true, sizeSqm: true, estate: { select: { name: true } } } } } },
      installments: { orderBy: { sequenceNumber: 'asc' } },
      ledgerEntries: { orderBy: { createdAt: 'asc' } }
    }
  });
  return res.json({ paymentPlans: plans.map(plan => ({
    ...plan,
    totalPriceKobo: plan.totalPriceKobo.toString(),
    depositDueKobo: plan.depositDueKobo.toString(),
    installments: plan.installments.map(item => ({ ...item, amountKobo: item.amountKobo.toString() })),
    ledgerEntries: plan.ledgerEntries.map(entry => ({ ...entry, amountKobo: entry.amountKobo.toString() }))
  })) });
}));

app.get('/api/staff/enquiries', authenticate, requireStaff, asyncRoute(async (_req, res) => {
  const enquiries = await prisma.enquiry.findMany({ orderBy: { createdAt: 'desc' }, take: 100 });
  return res.json({ enquiries });
}));

app.post('/api/plots/:plotId/reservations', authenticate, requireActiveCustomer, asyncRoute(async (req, res) => {
  const plotId = req.params.plotId;
  const now = new Date();
  let result: { id: string; plotId: string; status: ReservationStatus; expiresAt: Date } | null = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      result = await prisma.$transaction(async tx => {
        const expired = await tx.reservation.findMany({ where: { status: ReservationStatus.ACTIVE, expiresAt: { lte: now } }, select: { id: true, plotId: true } });
        if (expired.length) {
          await tx.reservation.updateMany({ where: { id: { in: expired.map(r => r.id) } }, data: { status: ReservationStatus.EXPIRED } });
          await tx.plot.updateMany({ where: { id: { in: expired.map(r => r.plotId) }, status: PlotStatus.RESERVED }, data: { status: PlotStatus.AVAILABLE } });
        }
        const changed = await tx.plot.updateMany({ where: { id: plotId, status: PlotStatus.AVAILABLE, estate: { published: true } }, data: { status: PlotStatus.RESERVED } });
        if (changed.count !== 1) return null;
        return tx.reservation.create({ data: { plotId, customerId: req.user!.id, expiresAt: new Date(now.getTime() + 20 * 60 * 1000) }, select: { id: true, plotId: true, status: true, expiresAt: true } });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      break;
    } catch (error) {
      const serializationConflict = error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034';
      if (!serializationConflict) throw error;
      if (attempt === 2) return res.status(409).json({ error: 'This plot was reserved by another customer. Refresh the plot list.' });
      // Retry serialization aborts so the next attempt observes the winning hold.
    }
  }
  if (!result) return res.status(409).json({ error: 'This plot is not currently available. Refresh the plot list.' });
  return res.status(201).json({ reservation: result, message: 'Plot held for 20 minutes. No payment has been taken.' });
}));


const designProjectSchema = z.object({
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(2000).optional(),
  estateId: z.string().cuid().nullable().optional(),
  plotId: z.string().cuid().nullable().optional(),
  document: z.record(z.string(), z.unknown())
});
const constructionEstimateSchema = z.object({
  floorAreaSqm: z.number().positive().max(100000).refine(value => Math.abs(value * 100 - Math.round(value * 100)) < 0.000001, 'Floor area must be precise to two decimal places'),
  rateNairaPerSqm: z.number().int().min(0).max(1000000000),
  contingencyPercent: z.number().min(0).max(100).default(10),
  assumptions: z.record(z.string(), z.unknown()).default({})
});

async function validateDesignLocation(estateId?: string | null, plotId?: string | null) {
  if (plotId && !estateId) return false;
  if (estateId) {
    const estate = await prisma.estate.findFirst({ where: { id: estateId, published: true }, select: { id: true } });
    if (!estate) return false;
  }
  if (plotId) {
    const plot = await prisma.plot.findFirst({ where: { id: plotId, estateId: estateId!, status: { not: PlotStatus.WITHDRAWN } }, select: { id: true } });
    if (!plot) return false;
  }
  return true;
}

app.get('/api/me/design-projects', authenticate, asyncRoute(async (req, res) => {
  const projects = await prisma.designProject.findMany({
    where: { customerId: req.user!.id },
    orderBy: { updatedAt: 'desc' },
    take: 100,
    include: { _count: { select: { versions: true, estimates: true, assets: true } }, estate: { select: { name: true, location: true } }, plot: { select: { plotCode: true } } }
  });
  return res.json({ projects });
}));

app.post('/api/me/design-projects', authenticate, requireActiveCustomer, asyncRoute(async (req, res) => {
  const parsed = designProjectSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid design project', details: parsed.error.flatten() });
  if (Array.isArray(parsed.data.document.assetRefs) && parsed.data.document.assetRefs.length) return res.status(400).json({ error: 'Upload project assets first, then save a new version that references them.' });
  if (!(await validateDesignLocation(parsed.data.estateId, parsed.data.plotId))) {
    return res.status(400).json({ error: 'Choose a published estate and an available plot belonging to that estate.' });
  }
  const project = await prisma.$transaction(async tx => {
    const created = await tx.designProject.create({ data: {
      customerId: req.user!.id,
      title: parsed.data.title,
      description: parsed.data.description ?? '',
      estateId: parsed.data.estateId ?? null,
      plotId: parsed.data.plotId ?? null
    }});
    await tx.designVersion.create({ data: { projectId: created.id, versionNumber: 1, document: JSON.parse(JSON.stringify(parsed.data.document)) as Prisma.InputJsonValue } });
    return created;
  });
  return res.status(201).json({ project, versionNumber: 1 });
}));

app.get('/api/me/design-projects/:projectId', authenticate, asyncRoute(async (req, res) => {
  const project = await prisma.designProject.findFirst({
    where: { id: req.params.projectId, customerId: req.user!.id },
    include: {
      versions: { orderBy: { versionNumber: 'desc' }, take: 30 },
      assets: { orderBy: { createdAt: 'desc' }, select: { id: true, fileName: true, mimeType: true, byteSize: true, checksum: true, createdAt: true } },
      estimates: { orderBy: { createdAt: 'desc' }, take: 30 },
      estate: { select: { name: true, location: true } },
      plot: { select: { plotCode: true, sizeSqm: true } }
    }
  });
  if (!project) return res.status(404).json({ error: 'Design project not found' });
  return res.json({ project: { ...project, estimates: project.estimates.map(item => ({
    ...item, ratePerSqmKobo: item.ratePerSqmKobo.toString(), baseAmountKobo: item.baseAmountKobo.toString(), totalEstimateKobo: item.totalEstimateKobo.toString()
  })) } });
}));


const MAX_DESIGN_ASSET_BYTES = 15 * 1024 * 1024;
const designAssetUpload = express.raw({ type: ['model/gltf-binary', 'application/octet-stream'], limit: MAX_DESIGN_ASSET_BYTES });
function safeAssetFileName(value: string | undefined): string {
  const name = (value || 'scene.glb').replace(/[\\/\\\\\u0000-\u001f]/g, '-').trim().slice(0, 180);
  return name.toLowerCase().endsWith('.glb') ? name : name + '.glb';
}
app.get('/api/me/design-projects/:projectId/assets', authenticate, asyncRoute(async (req, res) => {
  const project = await prisma.designProject.findFirst({ where: { id: req.params.projectId, customerId: req.user!.id }, select: { id: true } });
  if (!project) return res.status(404).json({ error: 'Design project not found' });
  const assets = await prisma.designAsset.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'desc' }, select: { id: true, fileName: true, mimeType: true, byteSize: true, checksum: true, createdAt: true } });
  return res.json({ assets });
}));
app.post('/api/me/design-projects/:projectId/assets', authenticate, requireActiveCustomer, designAssetUpload, asyncRoute(async (req, res) => {
  const project = await prisma.designProject.findFirst({ where: { id: req.params.projectId, customerId: req.user!.id }, select: { id: true } });
  if (!project) return res.status(404).json({ error: 'Design project not found' });
  if (!Buffer.isBuffer(req.body) || req.body.length < 12) return res.status(400).json({ error: 'Upload a valid binary GLB file.' });
  if (req.body.length > MAX_DESIGN_ASSET_BYTES) return res.status(413).json({ error: 'GLB assets are limited to 15 MB each.' });
  if (req.body.subarray(0, 4).toString('ascii') !== 'glTF' || req.body.readUInt32LE(8) !== req.body.length) return res.status(415).json({ error: 'Upload a complete, valid binary .glb file.' });
  const usage = await prisma.designAsset.aggregate({ where: { projectId: project.id }, _count: { _all: true }, _sum: { byteSize: true } });
  if (usage._count._all >= 40 || (usage._sum.byteSize ?? 0) + req.body.length > 100 * 1024 * 1024) return res.status(413).json({ error: 'A customer project can store up to 40 GLB assets and 100 MB in total.' });
  const checksum = createHash('sha256').update(req.body).digest('hex');
  const existing = await prisma.designAsset.findFirst({ where: { projectId: project.id, checksum }, select: { id: true, fileName: true, mimeType: true, byteSize: true, checksum: true, createdAt: true } });
  if (existing) return res.status(200).json({ asset: existing, reused: true });
  const asset = await prisma.designAsset.create({ data: { projectId: project.id, fileName: safeAssetFileName(req.header('x-asset-filename') || undefined), mimeType: 'model/gltf-binary', byteSize: req.body.length, checksum, data: req.body }, select: { id: true, fileName: true, mimeType: true, byteSize: true, checksum: true, createdAt: true } });
  return res.status(201).json({ asset, reused: false });
}));
app.get('/api/me/design-projects/:projectId/assets/:assetId/content', authenticate, asyncRoute(async (req, res) => {
  const asset = await prisma.designAsset.findFirst({ where: { id: req.params.assetId, projectId: req.params.projectId, project: { customerId: req.user!.id } }, select: { fileName: true, mimeType: true, data: true } });
  if (!asset) return res.status(404).json({ error: 'Design asset not found' });
  if (!asset.data) return res.status(404).json({ error: 'Design asset content not found' });
  res.setHeader('Content-Type', asset.mimeType);
  res.setHeader('Content-Length', asset.data.length);
  res.setHeader('Content-Disposition', 'attachment; filename="' + safeAssetFileName(asset.fileName).replace(/"/g, '') + '"');
  return res.send(Buffer.from(asset.data));
}));
app.delete('/api/me/design-projects/:projectId/assets/:assetId', authenticate, requireActiveCustomer, asyncRoute(async (req, res) => {
  const deleted = await prisma.designAsset.deleteMany({ where: { id: req.params.assetId, projectId: req.params.projectId, project: { customerId: req.user!.id } } });
  if (!deleted.count) return res.status(404).json({ error: 'Design asset not found' });
  return res.json({ ok: true });
}));

app.put('/api/me/design-projects/:projectId', authenticate, requireActiveCustomer, asyncRoute(async (req, res) => {
  const parsed = designProjectSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid design project update', details: parsed.error.flatten() });
  if (!(await validateDesignLocation(parsed.data.estateId, parsed.data.plotId))) {
    return res.status(400).json({ error: 'Choose a published estate and an available plot belonging to that estate.' });
  }
  const saved = await withSerializableRetry(() => prisma.$transaction(async tx => {
    const existing = await tx.designProject.findFirst({ where: { id: req.params.projectId, customerId: req.user!.id }, select: { id: true } });
    if (!existing) return null;
    const assetRefs = Array.isArray(parsed.data.document.assetRefs) ? parsed.data.document.assetRefs : [];
    const assetIds = assetRefs.map((item: unknown) => item && typeof item === 'object' && 'id' in item && typeof item.id === 'string' ? item.id : '').filter(Boolean);
    if (assetIds.length !== assetRefs.length || new Set(assetIds).size !== assetIds.length) throw Object.assign(new Error('Design version contains invalid asset references'), { statusCode: 400 });
    const ownedAssets = assetIds.length ? await tx.designAsset.count({ where: { projectId: existing.id, id: { in: assetIds } } }) : 0;
    if (ownedAssets !== assetIds.length) throw Object.assign(new Error('A referenced 3D asset does not belong to this customer project'), { statusCode: 400 });
    const latest = await tx.designVersion.findFirst({ where: { projectId: existing.id }, orderBy: { versionNumber: 'desc' }, select: { versionNumber: true } });
    const project = await tx.designProject.update({ where: { id: existing.id }, data: {
      title: parsed.data.title,
      description: parsed.data.description ?? '',
      estateId: parsed.data.estateId ?? null,
      plotId: parsed.data.plotId ?? null
    }});
    const version = await tx.designVersion.create({ data: {
      projectId: project.id, versionNumber: (latest?.versionNumber ?? 0) + 1,
      document: parsed.data.document as Prisma.InputJsonValue
    }});
    return { project, versionNumber: version.versionNumber };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
  if (!saved) return res.status(404).json({ error: 'Design project not found' });
  return res.json(saved);
}));

app.post('/api/me/design-projects/:projectId/estimates', authenticate, requireActiveCustomer, asyncRoute(async (req, res) => {
  const parsed = constructionEstimateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid estimate assumptions', details: parsed.error.flatten() });
  const project = await prisma.designProject.findFirst({ where: { id: req.params.projectId, customerId: req.user!.id }, select: { id: true } });
  if (!project) return res.status(404).json({ error: 'Design project not found' });
  const ratePerSqmKobo = BigInt(parsed.data.rateNairaPerSqm) * 100n;
  const areaHundredths = BigInt(Math.round(parsed.data.floorAreaSqm * 100));
  const baseAmountKobo = (areaHundredths * ratePerSqmKobo + 50n) / 100n;
  const contingencyBasisPts = Math.round(parsed.data.contingencyPercent * 100);
  const contingencyKobo = (baseAmountKobo * BigInt(contingencyBasisPts) + 9999n) / 10000n;
  const totalEstimateKobo = baseAmountKobo + contingencyKobo;
  const estimate = await prisma.constructionEstimate.create({ data: {
    projectId: project.id,
    floorAreaSqm: parsed.data.floorAreaSqm,
    ratePerSqmKobo,
    baseAmountKobo,
    contingencyBasisPts,
    totalEstimateKobo,
    assumptions: JSON.parse(JSON.stringify(parsed.data.assumptions)) as Prisma.InputJsonValue
  }});
  return res.status(201).json({ estimate: {
    ...estimate,
    ratePerSqmKobo: estimate.ratePerSqmKobo.toString(),
    baseAmountKobo: estimate.baseAmountKobo.toString(),
    totalEstimateKobo: estimate.totalEstimateKobo.toString()
  }, notice: 'Indicative planning estimate only; not a contractor quotation or approved Boatswain price.' });
}));


const workerCreateSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254).optional().or(z.literal('')),
  phone: z.string().trim().min(7).max(24).optional().or(z.literal('')),
  workerType: z.enum(['EMPLOYEE', 'CONTRACTOR', 'DAILY_LABOURER']),
  department: z.enum(['CONSTRUCTION', 'FARM', 'LIVESTOCK', 'GREENERY', 'HOTELS', 'OFFICES', 'FEED_MILL', 'ARTISAN', 'OTHER']),
  jobTitle: z.string().trim().min(2).max(120),
  site: z.string().trim().min(2).max(160),
  supervisorName: z.string().trim().max(120).optional(),
  birthday: z.string().date().optional(),
  emailOptIn: z.boolean().default(false),
  whatsappOptIn: z.boolean().default(false)
});
const workerStatusSchema = z.object({ status: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED', 'OFFBOARDED']) });
const assignmentCreateSchema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(3000).optional(),
  site: z.string().trim().min(2).max(160),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime().optional()
}).superRefine((value, ctx) => {
  if (value.endsAt && new Date(value.endsAt) < new Date(value.startsAt)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['endsAt'], message: 'Assignment end must be after its start' });
});
const timesheetCreateSchema = z.object({
  assignmentId: z.string().optional(),
  workDate: z.string().date(),
  hours: z.number().positive().max(24),
  workSummary: z.string().trim().min(8).max(2000)
});
const timesheetReviewSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED']),
  reason: z.string().trim().min(8).max(1000)
});
const academyCourseCreateSchema = z.object({
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(100),
  title: z.string().trim().min(3).max(180),
  description: z.string().trim().min(20).max(5000),
  durationMonths: z.union([z.literal(2), z.literal(6)]),
  credentialLabel: z.string().trim().min(3).max(120).default('Certificate of completion'),
  accreditationNote: z.string().trim().min(8).max(500).default('Non-accredited course unless separately verified and approved.'),
  lessons: z.array(z.object({
    title: z.string().trim().min(3).max(180),
    summary: z.string().trim().max(500).optional(),
    content: z.string().trim().min(20).max(20000),
    resourceUrl: z.string().url().max(2000).optional(),
    sequence: z.number().int().positive()
  })).min(1).max(100)
}).superRefine((value, ctx) => {
  const sequences = value.lessons.map(lesson => lesson.sequence);
  if (new Set(sequences).size !== sequences.length) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['lessons'], message: 'Lesson sequence numbers must be unique' });
});
const academyPublishSchema = z.object({ status: z.enum(['PUBLISHED', 'ARCHIVED', 'DRAFT']) });

// Workforce directory: all reads are staff-only; worker creation, status changes,
// assignment creation and timesheet approval are administrator-controlled.
app.get('/api/staff/workers', authenticate, requirePeopleOps, asyncRoute(async (req, res) => {
  const department = typeof req.query.department === 'string' ? req.query.department : undefined;
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
  const where: Prisma.WorkerWhereInput = {
    ...(department && ['CONSTRUCTION','FARM','LIVESTOCK','GREENERY','HOTELS','OFFICES','FEED_MILL','ARTISAN','OTHER'].includes(department) ? { department: department as 'CONSTRUCTION' | 'FARM' | 'LIVESTOCK' | 'GREENERY' | 'HOTELS' | 'OFFICES' | 'FEED_MILL' | 'ARTISAN' | 'OTHER' } : {}),
    ...(status && ['ACTIVE','INACTIVE','SUSPENDED','OFFBOARDED'].includes(status) ? { status: status as 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' | 'OFFBOARDED' } : {}),
    ...(search ? { OR: [{ fullName: { contains: search, mode: 'insensitive' } }, { jobTitle: { contains: search, mode: 'insensitive' } }, { site: { contains: search, mode: 'insensitive' } }] } : {})
  };
  const workers = await prisma.worker.findMany({ where, orderBy: [{ department: 'asc' }, { fullName: 'asc' }], include: {
    _count: { select: { assignments: true, timesheets: true } },
    assignments: { where: { status: { in: ['PLANNED', 'ACTIVE'] } }, orderBy: { startsAt: 'asc' }, take: 5 }
  }});
  return res.json({ workers });
}));

app.post('/api/staff/workers', authenticate, requireAdmin, asyncRoute(async (req, res) => {
  const parsed = workerCreateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid worker details', details: parsed.error.flatten() });
  const data = parsed.data;
  const worker = await prisma.$transaction(async tx => {
    const created = await tx.worker.create({ data: {
      ...data, email: data.email || null, phone: data.phone || null,
      birthday: data.birthday ? new Date(data.birthday + 'T00:00:00.000Z') : null,
      createdById: req.user!.id
    }});
    await tx.workerAuditEvent.create({ data: {
      workerId: created.id, actorId: req.user!.id, action: 'WORKER_CREATED',
      details: { workerType: data.workerType, department: data.department, site: data.site } as Prisma.InputJsonValue
    }});
    return created;
  });
  return res.status(201).json({ worker });
}));

app.patch('/api/staff/workers/:workerId/status', authenticate, requireAdmin, asyncRoute(async (req, res) => {
  const parsed = workerStatusSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid worker status', details: parsed.error.flatten() });
  const worker = await prisma.$transaction(async tx => {
    const existing = await tx.worker.findUnique({ where: { id: req.params.workerId } });
    if (!existing) return null;
    const updated = await tx.worker.update({ where: { id: existing.id }, data: { status: parsed.data.status } });
    await tx.workerAuditEvent.create({ data: { workerId: existing.id, actorId: req.user!.id, action: 'WORKER_STATUS_CHANGED', details: { from: existing.status, to: updated.status } as Prisma.InputJsonValue } });
    return updated;
  });
  if (!worker) return res.status(404).json({ error: 'Worker not found' });
  return res.json({ worker });
}));

app.get('/api/staff/workers/:workerId/audit', authenticate, requirePeopleOps, asyncRoute(async (req, res) => {
  const worker = await prisma.worker.findUnique({ where: { id: req.params.workerId }, select: { id: true } });
  if (!worker) return res.status(404).json({ error: 'Worker not found' });
  const events = await prisma.workerAuditEvent.findMany({ where: { workerId: worker.id }, orderBy: { createdAt: 'desc' }, take: 100, include: { actor: { select: { fullName: true, role: true } } } });
  return res.json({ events });
}));

app.post('/api/staff/workers/:workerId/assignments', authenticate, requireAdmin, asyncRoute(async (req, res) => {
  const parsed = assignmentCreateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid assignment details', details: parsed.error.flatten() });
  const worker = await prisma.worker.findUnique({ where: { id: req.params.workerId } });
  if (!worker || worker.status !== 'ACTIVE') return res.status(404).json({ error: 'Active worker not found' });
  const assignment = await prisma.workAssignment.create({ data: {
    workerId: worker.id, title: parsed.data.title, description: parsed.data.description ?? '',
    site: parsed.data.site, startsAt: new Date(parsed.data.startsAt),
    endsAt: parsed.data.endsAt ? new Date(parsed.data.endsAt) : null,
    createdById: req.user!.id
  }});
  return res.status(201).json({ assignment });
}));

app.get('/api/staff/assignments', authenticate, requirePeopleOps, asyncRoute(async (req, res) => {
  const status = typeof req.query.status === 'string' && ['PLANNED','ACTIVE','COMPLETED','CANCELLED'].includes(req.query.status) ? req.query.status : undefined;
  const assignments = await prisma.workAssignment.findMany({
    where: status ? { status: status as 'PLANNED' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED' } : {},
    orderBy: { startsAt: 'asc' }, take: 250,
    include: { worker: { select: { id: true, fullName: true, department: true, jobTitle: true, status: true } } }
  });
  return res.json({ assignments });
}));

app.get('/api/staff/timesheets', authenticate, requirePeopleOps, asyncRoute(async (req, res) => {
  const status = typeof req.query.status === 'string' && ['SUBMITTED','APPROVED','REJECTED'].includes(req.query.status) ? req.query.status : undefined;
  const timesheets = await prisma.timesheet.findMany({
    where: status ? { status: status as 'SUBMITTED' | 'APPROVED' | 'REJECTED' } : {},
    orderBy: [{ workDate: 'desc' }, { createdAt: 'desc' }], take: 250,
    include: {
      worker: { select: { id: true, fullName: true, department: true, site: true } },
      assignment: { select: { id: true, title: true } },
      submittedBy: { select: { fullName: true } },
      reviewedBy: { select: { fullName: true } }
    }
  });
  return res.json({ timesheets });
}));

app.post('/api/staff/workers/:workerId/timesheets', authenticate, requirePeopleOps, asyncRoute(async (req, res) => {
  const parsed = timesheetCreateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid timesheet details', details: parsed.error.flatten() });
  const worker = await prisma.worker.findUnique({ where: { id: req.params.workerId } });
  if (!worker || worker.status !== 'ACTIVE') return res.status(404).json({ error: 'Active worker not found' });
  if (parsed.data.assignmentId) {
    const assignment = await prisma.workAssignment.findFirst({ where: { id: parsed.data.assignmentId, workerId: worker.id } });
    if (!assignment) return res.status(400).json({ error: 'Assignment does not belong to this worker' });
  }
  const timesheet = await prisma.timesheet.create({ data: {
    workerId: worker.id, assignmentId: parsed.data.assignmentId ?? null,
    workDate: new Date(parsed.data.workDate + 'T00:00:00.000Z'),
    hours: parsed.data.hours, workSummary: parsed.data.workSummary, submittedByCustomerId: req.user!.id
  }});
  return res.status(201).json({ timesheet });
}));

app.patch('/api/staff/timesheets/:timesheetId/review', authenticate, requireAdmin, asyncRoute(async (req, res) => {
  const parsed = timesheetReviewSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'A decision and review reason are required', details: parsed.error.flatten() });
  const timesheet = await prisma.$transaction(async tx => {
    const existing = await tx.timesheet.findUnique({ where: { id: req.params.timesheetId } });
    if (!existing || existing.status !== 'SUBMITTED') return null;
    if (existing.submittedByCustomerId === req.user!.id) throw Object.assign(new Error('A different administrator must review this timesheet'), { statusCode: 403 });
    const updated = await tx.timesheet.update({ where: { id: existing.id }, data: {
      status: parsed.data.status, reviewReason: parsed.data.reason,
      reviewedByCustomerId: req.user!.id, reviewedAt: new Date()
    }});
    await tx.workerAuditEvent.create({ data: { workerId: existing.workerId, actorId: req.user!.id, action: 'TIMESHEET_' + parsed.data.status, details: { timesheetId: existing.id, reason: parsed.data.reason } as Prisma.InputJsonValue } });
    return updated;
  });
  if (!timesheet) return res.status(404).json({ error: 'Pending timesheet not found' });
  return res.json({ timesheet });
}));

// Academy LMS: published catalog is public; enrolments and progress are private
// to the signed-in customer. Only administrators author and publish courses.
app.get('/api/academy/courses', asyncRoute(async (_req, res) => {
  const courses = await prisma.academyCourse.findMany({
    where: { status: 'PUBLISHED' }, orderBy: [{ durationMonths: 'asc' }, { title: 'asc' }],
    include: { lessons: { orderBy: { sequence: 'asc' }, select: { id: true, title: true, summary: true, sequence: true, resourceUrl: true } }, _count: { select: { enrollments: true } } }
  });
  return res.json({ courses });
}));

app.get('/api/academy/courses/:slug', asyncRoute(async (req, res) => {
  const course = await prisma.academyCourse.findFirst({ where: { slug: req.params.slug, status: 'PUBLISHED' }, include: { lessons: { orderBy: { sequence: 'asc' }, select: { id: true, title: true, summary: true, content: true, resourceUrl: true, sequence: true } } } });
  if (!course) return res.status(404).json({ error: 'Published course not found' });
  return res.json({ course });
}));

app.get('/api/staff/academy/courses', authenticate, requirePeopleOps, asyncRoute(async (_req, res) => {
  const courses = await prisma.academyCourse.findMany({ orderBy: { updatedAt: 'desc' }, include: { _count: { select: { lessons: true, enrollments: true } } } });
  return res.json({ courses });
}));

app.post('/api/staff/academy/courses', authenticate, requireAdmin, asyncRoute(async (req, res) => {
  const parsed = academyCourseCreateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid course details', details: parsed.error.flatten() });
  try {
    const course = await prisma.academyCourse.create({ data: {
      slug: parsed.data.slug, title: parsed.data.title, description: parsed.data.description,
      durationMonths: parsed.data.durationMonths, credentialLabel: parsed.data.credentialLabel,
      accreditationNote: parsed.data.accreditationNote,
      lessons: { create: parsed.data.lessons.map(lesson => ({ ...lesson, summary: lesson.summary ?? '' })) }
    }, include: { lessons: { orderBy: { sequence: 'asc' } } } });
    return res.status(201).json({ course });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return res.status(409).json({ error: 'Course slug already exists' });
    throw error;
  }
}));

app.patch('/api/staff/academy/courses/:courseId/status', authenticate, requireAdmin, asyncRoute(async (req, res) => {
  const parsed = academyPublishSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid course status', details: parsed.error.flatten() });
  const course = await prisma.academyCourse.findUnique({ where: { id: req.params.courseId }, include: { _count: { select: { lessons: true } } } });
  if (!course) return res.status(404).json({ error: 'Course not found' });
  if (parsed.data.status === 'PUBLISHED' && course._count.lessons === 0) return res.status(400).json({ error: 'Add at least one lesson before publishing' });
  const updated = await prisma.academyCourse.update({ where: { id: course.id }, data: {
    status: parsed.data.status, publishedAt: parsed.data.status === 'PUBLISHED' ? (course.publishedAt ?? new Date()) : null
  }});
  return res.json({ course: updated });
}));

app.get('/api/me/academy/enrollments', authenticate, asyncRoute(async (req, res) => {
  const enrollments = await prisma.academyEnrollment.findMany({
    where: { customerId: req.user!.id }, orderBy: { enrolledAt: 'desc' },
    include: { course: { include: { lessons: { orderBy: { sequence: 'asc' }, select: { id: true, title: true, summary: true, sequence: true } } } }, progress: true }
  });
  return res.json({ enrollments: enrollments.map(enrollment => ({
    ...enrollment, completedLessons: enrollment.progress.length,
    totalLessons: enrollment.course.lessons.length,
    progressPercent: enrollment.course.lessons.length ? Math.round(enrollment.progress.length / enrollment.course.lessons.length * 100) : 0
  })) });
}));

app.post('/api/me/academy/enrollments', authenticate, requireActiveCustomer, asyncRoute(async (req, res) => {
  const parsed = z.object({ courseId: z.string().min(1) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'A course ID is required' });
  const course = await prisma.academyCourse.findFirst({ where: { id: parsed.data.courseId, status: 'PUBLISHED' } });
  if (!course) return res.status(404).json({ error: 'Published course not found' });
  const enrollment = await prisma.academyEnrollment.upsert({
    where: { customerId_courseId: { customerId: req.user!.id, courseId: course.id } },
    create: { customerId: req.user!.id, courseId: course.id },
    update: { status: 'ACTIVE', completedAt: null },
    include: { course: { select: { id: true, title: true, durationMonths: true, credentialLabel: true, accreditationNote: true } } }
  });
  return res.status(200).json({ enrollment });
}));

app.post('/api/me/academy/enrollments/:enrollmentId/lessons/:lessonId/complete', authenticate, requireActiveCustomer, asyncRoute(async (req, res) => {
  const enrollment = await prisma.academyEnrollment.findFirst({ where: { id: req.params.enrollmentId, customerId: req.user!.id, status: { not: 'WITHDRAWN' } }, include: { course: { include: { lessons: { select: { id: true } } } } } });
  if (!enrollment) return res.status(404).json({ error: 'Course enrolment not found' });
  if (!enrollment.course.lessons.some(lesson => lesson.id === req.params.lessonId)) return res.status(404).json({ error: 'Lesson does not belong to this course' });
  await prisma.academyLessonProgress.upsert({
    where: { enrollmentId_lessonId: { enrollmentId: enrollment.id, lessonId: req.params.lessonId } },
    create: { enrollmentId: enrollment.id, lessonId: req.params.lessonId },
    update: { completedAt: new Date() }
  });
  const [completedLessons, totalLessons] = await Promise.all([
    prisma.academyLessonProgress.count({ where: { enrollmentId: enrollment.id } }),
    prisma.academyLesson.count({ where: { courseId: enrollment.courseId } })
  ]);
  const completed = totalLessons > 0 && completedLessons >= totalLessons;
  const updated = await prisma.academyEnrollment.update({ where: { id: enrollment.id }, data: {
    status: completed ? 'COMPLETED' : 'ACTIVE', completedAt: completed ? new Date() : null
  }});
  return res.json({ enrollment: updated, completedLessons, totalLessons, progressPercent: totalLessons ? Math.round(completedLessons / totalLessons * 100) : 0 });
}));

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('API request failed', error);
  const statusCode = error && typeof error === 'object' && 'statusCode' in error && typeof error.statusCode === 'number' ? error.statusCode : error && typeof error === 'object' && 'status' in error && typeof error.status === 'number' ? error.status : 500;
  const message = statusCode >= 400 && statusCode < 500 && error instanceof Error ? error.message : 'An unexpected server error occurred';
  return res.status(statusCode).json({ error: message });
});

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 4000);
  const server = app.listen(port, () => console.log(`Boatswain Property API listening on ${port}`));
  const shutdown = async () => { server.close(); await prisma.$disconnect(); };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
