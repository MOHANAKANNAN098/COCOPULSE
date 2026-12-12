import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import { analyzeCoconutImage, isCustomYoloConfigured } from './server/ai.ts';
import {
  clearSessionCookie,
  createPasswordResetCode,
  hashApiKey,
  hashPassword,
  loadUserById,
  requireAuth,
  setSessionCookie,
  signSessionToken,
  verifyAndConsumeResetCode,
  verifyPassword,
  type AuthRequest,
} from './server/auth.ts';
import {
  computePaymentStatus,
  db,
  generateNextFarmerCode,
  generateReceiptNumber,
  generateSessionCode,
  runTransaction,
} from './server/db.ts';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDateOffsetIso(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function roundInr(value: number): number {
  return Math.round(value * 100) / 100;
}

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Full name must be at least 2 characters').max(100),
  email: z.string().trim().email('Enter a valid email address').max(150),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128)
    .regex(/[A-Za-z]/, 'Password must include at least one letter')
    .regex(/[0-9]/, 'Password must include at least one number'),
  businessName: z.string().trim().min(2).max(120).optional(),
  mobile: z.string().trim().max(20).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

const farmerSchema = z.object({
  farmer_name: z.string().trim().min(2, 'Farmer name is required').max(120),
  mobile: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s]{8,16}$/, 'Enter a valid mobile number'),
  village: z.string().trim().min(2, 'Village is required').max(100),
  district: z.string().trim().min(2, 'District is required').max(100),
  address: z.string().trim().max(300).optional().default(''),
  farm_name: z.string().trim().max(120).optional().default(''),
  rate_per_coconut: z.coerce.number().positive('Rate must be greater than 0').max(10000),
  registration_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  notes: z.string().trim().max(500).optional().default(''),
});

const startSessionSchema = z.object({
  farmer_id: z.coerce.number().int().positive(),
  collection_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  is_demo: z.boolean().optional().default(false),
});

const updateCountSchema = z.object({
  coconut_count: z.coerce.number().int().min(0).max(1000000),
  ai_estimated_count: z.coerce.number().int().min(0).max(1000000).optional(),
  manually_corrected: z.boolean().optional(),
  detection_source: z
    .enum(['gemini_vision', 'camera_capture', 'manual', 'demo_counter', 'iot_device', 'custom_yolo'])
    .default('manual'),
  confidence: z.string().max(60).optional().default(''),
  correction_reason: z.string().max(300).optional().default(''),
});

const completeSessionSchema = z.object({
  confirmed_count: z.coerce.number().int().min(1, 'Confirmed coconut count must be at least 1').max(1000000),
  ai_estimated_count: z.coerce.number().int().min(0).max(1000000).optional(),
  manually_corrected: z.boolean().optional().default(false),
  detection_source: z
    .enum(['gemini_vision', 'camera_capture', 'manual', 'demo_counter', 'iot_device', 'custom_yolo'])
    .default('manual'),
  correction_reason: z.string().trim().max(300).optional().default(''),
});

const correctCompletedSchema = z.object({
  new_count: z.coerce.number().int().min(1).max(1000000),
  reason: z.string().trim().min(5, 'Please enter a brief audit reason (min 5 characters)').max(300),
});

const paymentSchema = z.object({
  session_id: z.coerce.number().int().positive(),
  amount: z.coerce.number().positive('Payment amount must be greater than 0').max(100000000),
  payment_method: z.enum(['Cash', 'UPI', 'Bank Transfer', 'Other']),
  payment_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  reference_number: z.string().trim().max(100).optional().default(''),
  notes: z.string().trim().max(300).optional().default(''),
  is_adjustment: z.boolean().optional().default(false),
});

const aiCountSchema = z.object({
  imageBase64: z.string().min(50, 'Image data is required'),
  mimeType: z.string().default('image/jpeg'),
});

const iotEventSchema = z.object({
  device_id: z.string().trim().min(2).max(80),
  event_id: z.string().trim().min(4).max(120),
  farmer_id: z.coerce.number().int().positive().optional(),
  session_id: z.coerce.number().int().positive().optional(),
  session_code: z.string().trim().optional(),
  detected_count: z.coerce.number().int().min(1).max(10000),
  event_timestamp: z.string().trim().min(10).max(60),
  device_status: z.string().trim().max(40).default('online'),
});

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));

  // =========================================================================
  // AUTH ROUTES
  // =========================================================================

  app.post('/api/auth/register', (req: Request, res: Response) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data' });
      return;
    }

    const { name, email, password, businessName, mobile } = parsed.data;
    const normalizedEmail = email.toLowerCase();

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
      return;
    }

    const passwordHash = hashPassword(password);
    const result = db
      .prepare(
        `INSERT INTO users (name, email, password_hash, business_name, mobile)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(name, normalizedEmail, passwordHash, businessName || `${name} Coconut Trading`, mobile || '');

    const userId = Number(result.lastInsertRowid);
    const user = loadUserById(userId)!;
    const token = signSessionToken(user.id, user.email);
    setSessionCookie(res, token);
    res.status(201).json({ user, token });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid email and password.' });
      return;
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    const row = db
      .prepare('SELECT id, email, password_hash FROM users WHERE email = ?')
      .get(normalizedEmail) as { id: number; email: string; password_hash: string } | undefined;

    if (!row || !verifyPassword(parsed.data.password, row.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const user = loadUserById(row.id)!;
    const token = signSessionToken(user.id, user.email);
    setSessionCookie(res, token);
    res.json({ user, token });
  });

  app.post('/api/auth/logout', (_req: Request, res: Response) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthRequest, res: Response) => {
    res.json({
      user: req.user,
      capabilities: {
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
        customYoloConfigured: isCustomYoloConfigured(),
      },
    });
  });

  app.post('/api/auth/forgot-password', (req: Request, res: Response) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!email || !email.includes('@')) {
      res.status(400).json({ error: 'Enter a valid registered email address.' });
      return;
    }

    const row = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (!row) {
      res.json({
        message: 'If an account matches this email, a 6-digit recovery code has been generated.',
      });
      return;
    }

    const code = createPasswordResetCode(email);
    res.json({
      message: 'A 6-digit recovery code has been generated (valid for 15 minutes).',
      previewResetCode: code,
    });
  });

  app.post('/api/auth/reset-password', (req: Request, res: Response) => {
    const schema = z.object({
      email: z.string().trim().email(),
      code: z.string().trim().length(6),
      newPassword: z
        .string()
        .min(8, 'Password must be at least 8 characters')
        .regex(/[A-Za-z]/, 'Password must include a letter')
        .regex(/[0-9]/, 'Password must include a number'),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reset fields' });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    if (!verifyAndConsumeResetCode(email, parsed.data.code)) {
      res.status(400).json({ error: 'Invalid or expired reset code.' });
      return;
    }

    const passwordHash = hashPassword(parsed.data.newPassword);
    db.prepare('UPDATE users SET password_hash = ? WHERE email = ?').run(passwordHash, email);
    res.json({ message: 'Password updated successfully. You may now sign in.' });
  });

  app.put('/api/auth/profile', requireAuth, (req: AuthRequest, res: Response) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(100),
      business_name: z.string().trim().min(2).max(120),
      mobile: z.string().trim().max(20).default(''),
      currency: z.enum(['INR']).default('INR'),
      default_rate: z.coerce.number().positive().max(10000),
      language: z.enum(['en', 'ta']).default('en'),
      theme: z.enum(['light', 'dark']).default('light'),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile settings' });
      return;
    }

    const d = parsed.data;
    db.prepare(
      `UPDATE users
       SET name = ?, business_name = ?, mobile = ?, currency = ?, default_rate = ?, language = ?, theme = ?
       WHERE id = ?`,
    ).run(d.name, d.business_name, d.mobile, d.currency, d.default_rate, d.language, d.theme, req.user!.id);

    const updated = loadUserById(req.user!.id);
    res.json({ user: updated });
  });

  app.put('/api/auth/password', requireAuth, (req: AuthRequest, res: Response) => {
    const schema = z.object({
      currentPassword: z.string().min(1),
      newPassword: z
        .string()
        .min(8, 'New password must be at least 8 characters')
        .regex(/[A-Za-z]/, 'Must include at least one letter')
        .regex(/[0-9]/, 'Must include at least one number'),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password input' });
      return;
    }

    const row = db
      .prepare('SELECT password_hash FROM users WHERE id = ?')
      .get(req.user!.id) as { password_hash: string } | undefined;

    if (!row || !verifyPassword(parsed.data.currentPassword, row.password_hash)) {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }

    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
      hashPassword(parsed.data.newPassword),
      req.user!.id,
    );
    res.json({ message: 'Password updated successfully.' });
  });

  // =========================================================================
  // DASHBOARD ANALYTICS (100% REAL DATABASE AGGREGATIONS)
  // =========================================================================

  app.get('/api/dashboard', requireAuth, (req: AuthRequest, res: Response) => {
    const brokerId = req.user!.id;
    const includeDemo = req.query.includeDemo !== 'false';
    const demoClause = includeDemo ? '' : 'AND is_demo = 0';
    const today = getTodayIso();
    const monthStart = `${today.slice(0, 7)}-01`;

    const farmerCountRow = db
      .prepare(`SELECT COUNT(*) AS count, SUM(CASE WHEN is_demo = 1 THEN 1 ELSE 0 END) AS demoCount FROM farmers WHERE broker_id = ? ${demoClause}`)
      .get(brokerId) as { count: number; demoCount: number | null };

    const allDemoRow = db
      .prepare('SELECT COUNT(*) AS count FROM farmers WHERE broker_id = ? AND is_demo = 1')
      .get(brokerId) as { count: number };

    const todayRow = db
      .prepare(
        `SELECT COALESCE(SUM(coconut_count), 0) AS count
         FROM harvesting_sessions
         WHERE broker_id = ? AND session_status = 'Completed' AND collection_date = ? ${demoClause}`,
      )
      .get(brokerId, today) as { count: number };

    const monthRow = db
      .prepare(
        `SELECT COALESCE(SUM(coconut_count), 0) AS count
         FROM harvesting_sessions
         WHERE broker_id = ? AND session_status = 'Completed' AND collection_date >= ? ${demoClause}`,
      )
      .get(brokerId, monthStart) as { count: number };

    const totalsRow = db
      .prepare(
        `SELECT
           COUNT(*) AS completed_sessions,
           COALESCE(SUM(coconut_count), 0) AS total_coconuts,
           COALESCE(SUM(total_amount), 0) AS total_payment,
           COALESCE(SUM(paid_amount), 0) AS total_paid,
           COALESCE(SUM(outstanding_amount), 0) AS pending_payments
         FROM harvesting_sessions
         WHERE broker_id = ? AND session_status = 'Completed' ${demoClause}`,
      )
      .get(brokerId) as {
      completed_sessions: number;
      total_coconuts: number;
      total_payment: number;
      total_paid: number;
      pending_payments: number;
    };

    const activeSession = db
      .prepare(
        `SELECT s.*, f.farmer_name, f.farmer_code, f.mobile, f.village, f.district
         FROM harvesting_sessions s
         INNER JOIN farmers f ON f.id = s.farmer_id
         WHERE s.broker_id = ? AND s.session_status = 'In Progress'
         ORDER BY s.id DESC LIMIT 1`,
      )
      .get(brokerId);

    // Daily collection over last 14 days
    const dailyStart = getDateOffsetIso(-13);
    const dailyRows = db
      .prepare(
        `SELECT collection_date AS label,
                COALESCE(SUM(coconut_count), 0) AS coconuts,
                COALESCE(SUM(total_amount), 0) AS value
         FROM harvesting_sessions
         WHERE broker_id = ? AND session_status = 'Completed' AND collection_date >= ? ${demoClause}
         GROUP BY collection_date
         ORDER BY collection_date ASC`,
      )
      .all(brokerId, dailyStart) as Array<{ label: string; coconuts: number; value: number }>;

    const dailyMap = new Map(dailyRows.map((r) => [r.label, r]));
    const dailySeries = [];
    for (let i = -13; i <= 0; i++) {
      const iso = getDateOffsetIso(i);
      const found = dailyMap.get(iso);
      dailySeries.push({
        date: iso,
        label: iso.slice(5),
        coconuts: found ? Number(found.coconuts) : 0,
        value: found ? roundInr(Number(found.value)) : 0,
      });
    }

    // Weekly collection (last 8 weeks)
    const weeklyRows = db
      .prepare(
        `SELECT strftime('%Y-W%W', collection_date) AS week_key,
                MIN(collection_date) AS label,
                COALESCE(SUM(coconut_count), 0) AS coconuts,
                COALESCE(SUM(total_amount), 0) AS value
         FROM harvesting_sessions
         WHERE broker_id = ? AND session_status = 'Completed' AND collection_date >= ? ${demoClause}
         GROUP BY week_key
         ORDER BY week_key ASC`,
      )
      .all(brokerId, getDateOffsetIso(-56)) as Array<{
      week_key: string;
      label: string;
      coconuts: number;
      value: number;
    }>;

    // Monthly collection (last 6 months)
    const monthlyRows = db
      .prepare(
        `SELECT substr(collection_date, 1, 7) AS label,
                COALESCE(SUM(coconut_count), 0) AS coconuts,
                COALESCE(SUM(total_amount), 0) AS value
         FROM harvesting_sessions
         WHERE broker_id = ? AND session_status = 'Completed' ${demoClause}
         GROUP BY substr(collection_date, 1, 7)
         ORDER BY label ASC
         LIMIT 12`,
      )
      .all(brokerId) as Array<{ label: string; coconuts: number; value: number }>;

    // Top farmer performance
    const topFarmers = db
      .prepare(
        `SELECT f.id, f.farmer_code, f.farmer_name, f.village, f.is_demo,
                COUNT(s.id) AS sessions_count,
                COALESCE(SUM(s.coconut_count), 0) AS total_coconuts,
                COALESCE(SUM(s.total_amount), 0) AS total_amount,
                COALESCE(SUM(s.outstanding_amount), 0) AS outstanding_amount
         FROM farmers f
         LEFT JOIN harvesting_sessions s
           ON s.farmer_id = f.id AND s.session_status = 'Completed'
         WHERE f.broker_id = ? ${includeDemo ? '' : 'AND f.is_demo = 0'}
         GROUP BY f.id
         ORDER BY total_coconuts DESC, f.id ASC
         LIMIT 6`,
      )
      .all(brokerId);

    // Recent harvesting activity
    const recentSessions = db
      .prepare(
        `SELECT s.*, f.farmer_name, f.farmer_code, f.mobile, f.village, f.district
         FROM harvesting_sessions s
         INNER JOIN farmers f ON f.id = s.farmer_id
         WHERE s.broker_id = ? ${includeDemo ? '' : 'AND s.is_demo = 0'}
         ORDER BY s.collection_date DESC, s.id DESC
         LIMIT 8`,
      )
      .all(brokerId);

    res.json({
      hasDemoData: Number(allDemoRow.count) > 0,
      summary: {
        totalFarmers: Number(farmerCountRow.count),
        demoFarmers: Number(farmerCountRow.demoCount ?? 0),
        coconutsToday: Number(todayRow.count),
        coconutsThisMonth: Number(monthRow.count),
        totalCoconutsAllTime: Number(totalsRow.total_coconuts),
        totalPaymentAmount: roundInr(Number(totalsRow.total_payment)),
        totalPaidAmount: roundInr(Number(totalsRow.total_paid)),
        pendingPayments: roundInr(Number(totalsRow.pending_payments)),
        completedSessions: Number(totalsRow.completed_sessions),
      },
      activeSession: activeSession ?? null,
      charts: {
        daily: dailySeries,
        weekly: weeklyRows.map((r) => ({
          label: r.week_key,
          coconuts: Number(r.coconuts),
          value: roundInr(Number(r.value)),
        })),
        monthly: monthlyRows.map((r) => ({
          label: r.label,
          coconuts: Number(r.coconuts),
          value: roundInr(Number(r.value)),
        })),
      },
      topFarmers,
      recentSessions,
    });
  });

  // =========================================================================
  // FARMER MANAGEMENT
  // =========================================================================

  app.get('/api/farmers', requireAuth, (req: AuthRequest, res: Response) => {
    const brokerId = req.user!.id;
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const district = typeof req.query.district === 'string' ? req.query.district.trim() : '';
    const balanceFilter = typeof req.query.balance === 'string' ? req.query.balance.trim() : 'all';

    let rows = db
      .prepare(
        `SELECT f.*,
                COUNT(CASE WHEN s.session_status = 'Completed' THEN 1 END) AS session_count,
                COALESCE(SUM(CASE WHEN s.session_status = 'Completed' THEN s.coconut_count ELSE 0 END), 0) AS total_coconuts,
                COALESCE(SUM(CASE WHEN s.session_status = 'Completed' THEN s.total_amount ELSE 0 END), 0) AS total_amount,
                COALESCE(SUM(CASE WHEN s.session_status = 'Completed' THEN s.paid_amount ELSE 0 END), 0) AS total_paid,
                COALESCE(SUM(CASE WHEN s.session_status = 'Completed' THEN s.outstanding_amount ELSE 0 END), 0) AS outstanding_amount
         FROM farmers f
         LEFT JOIN harvesting_sessions s ON s.farmer_id = f.id
         WHERE f.broker_id = ?
         GROUP BY f.id
         ORDER BY f.id DESC`,
      )
      .all(brokerId) as Array<Record<string, unknown>>;

    if (q) {
      rows = rows.filter((r) => {
        const hay = `${r.farmer_code} ${r.farmer_name} ${r.mobile} ${r.village} ${r.district} ${r.farm_name}`.toLowerCase();
        return hay.includes(q);
      });
    }

    if (district && district !== 'all') {
      rows = rows.filter((r) => String(r.district).toLowerCase() === district.toLowerCase());
    }

    if (balanceFilter === 'pending') {
      rows = rows.filter((r) => Number(r.outstanding_amount) > 0);
    } else if (balanceFilter === 'settled') {
      rows = rows.filter((r) => Number(r.outstanding_amount) <= 0);
    }

    res.json({ farmers: rows });
  });

  app.get('/api/farmers/:id', requireAuth, (req: AuthRequest, res: Response) => {
    const brokerId = req.user!.id;
    const farmerId = Number(req.params.id);
    if (!Number.isInteger(farmerId) || farmerId <= 0) {
      res.status(400).json({ error: 'Invalid farmer ID' });
      return;
    }

    const farmer = db
      .prepare(
        `SELECT f.*,
                COUNT(CASE WHEN s.session_status = 'Completed' THEN 1 END) AS session_count,
                COALESCE(SUM(CASE WHEN s.session_status = 'Completed' THEN s.coconut_count ELSE 0 END), 0) AS total_coconuts,
                COALESCE(SUM(CASE WHEN s.session_status = 'Completed' THEN s.total_amount ELSE 0 END), 0) AS total_amount,
                COALESCE(SUM(CASE WHEN s.session_status = 'Completed' THEN s.paid_amount ELSE 0 END), 0) AS total_paid,
                COALESCE(SUM(CASE WHEN s.session_status = 'Completed' THEN s.outstanding_amount ELSE 0 END), 0) AS outstanding_amount
         FROM farmers f
         LEFT JOIN harvesting_sessions s ON s.farmer_id = f.id
         WHERE f.id = ? AND f.broker_id = ?
         GROUP BY f.id`,
      )
      .get(farmerId, brokerId);

    if (!farmer) {
      res.status(404).json({ error: 'Farmer not found' });
      return;
    }

    const sessions = db
      .prepare(
        `SELECT * FROM harvesting_sessions
         WHERE farmer_id = ? AND broker_id = ?
         ORDER BY collection_date DESC, id DESC`,
      )
      .all(farmerId, brokerId);

    const payments = db
      .prepare(
        `SELECT p.*, s.session_code
         FROM payments p
         INNER JOIN harvesting_sessions s ON s.id = p.session_id
         WHERE p.farmer_id = ? AND p.broker_id = ?
         ORDER BY p.payment_date DESC, p.id DESC`,
      )
      .all(farmerId, brokerId);

    res.json({ farmer, sessions, payments });
  });

  app.post('/api/farmers', requireAuth, (req: AuthRequest, res: Response) => {
    const parsed = farmerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid farmer details' });
      return;
    }

    const brokerId = req.user!.id;
    const d = parsed.data;
    const regDate = d.registration_date || getTodayIso();

    const created = runTransaction(() => {
      const farmerCode = generateNextFarmerCode(brokerId);
      const result = db
        .prepare(
          `INSERT INTO farmers
           (broker_id, farmer_code, farmer_name, mobile, village, district, address, farm_name, rate_per_coconut, notes, registration_date)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          brokerId,
          farmerCode,
          d.farmer_name,
          d.mobile,
          d.village,
          d.district,
          d.address,
          d.farm_name,
          roundInr(d.rate_per_coconut),
          d.notes,
          regDate,
        );
      return db.prepare('SELECT * FROM farmers WHERE id = ?').get(Number(result.lastInsertRowid));
    });

    res.status(201).json({ farmer: created });
  });

  app.put('/api/farmers/:id', requireAuth, (req: AuthRequest, res: Response) => {
    const brokerId = req.user!.id;
    const farmerId = Number(req.params.id);
    if (!Number.isInteger(farmerId) || farmerId <= 0) {
      res.status(400).json({ error: 'Invalid farmer ID' });
      return;
    }

    const existing = db
      .prepare('SELECT id FROM farmers WHERE id = ? AND broker_id = ?')
      .get(farmerId, brokerId);
    if (!existing) {
      res.status(404).json({ error: 'Farmer not found' });
      return;
    }

    const parsed = farmerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid farmer update' });
      return;
    }

    const d = parsed.data;
    // Business Rule #6: Updating farmer's rate_per_coconut NEVER modifies historical harvesting_sessions!
    db.prepare(
      `UPDATE farmers
       SET farmer_name = ?, mobile = ?, village = ?, district = ?, address = ?, farm_name = ?,
           rate_per_coconut = ?, notes = ?, registration_date = COALESCE(?, registration_date),
           updated_at = datetime('now')
       WHERE id = ? AND broker_id = ?`,
    ).run(
      d.farmer_name,
      d.mobile,
      d.village,
      d.district,
      d.address,
      d.farm_name,
      roundInr(d.rate_per_coconut),
      d.notes,
      d.registration_date ?? null,
      farmerId,
      brokerId,
    );

    const updated = db.prepare('SELECT * FROM farmers WHERE id = ?').get(farmerId);
    res.json({ farmer: updated });
  });

  app.delete('/api/farmers/:id', requireAuth, (req: AuthRequest, res: Response) => {
    const brokerId = req.user!.id;
    const farmerId = Number(req.params.id);
    if (!Number.isInteger(farmerId) || farmerId <= 0) {
      res.status(400).json({ error: 'Invalid farmer ID' });
      return;
    }

    const existing = db
      .prepare('SELECT id FROM farmers WHERE id = ? AND broker_id = ?')
      .get(farmerId, brokerId);
    if (!existing) {
      res.status(404).json({ error: 'Farmer not found' });
      return;
    }

    db.prepare('DELETE FROM farmers WHERE id = ? AND broker_id = ?').run(farmerId, brokerId);
    res.json({ ok: true });
  });

  // =========================================================================
  // HARVESTING SESSIONS & COUNT LOGS
  // =========================================================================

  app.get('/api/sessions', requireAuth, (req: AuthRequest, res: Response) => {
    const brokerId = req.user!.id;
    const range = typeof req.query.range === 'string' ? req.query.range : 'all';
    const from = typeof req.query.from === 'string' ? req.query.from : '';
    const to = typeof req.query.to === 'string' ? req.query.to : '';
    const farmerId = req.query.farmerId ? Number(req.query.farmerId) : null;
    const paymentStatus = typeof req.query.paymentStatus === 'string' ? req.query.paymentStatus : 'all';
    const sessionStatus = typeof req.query.sessionStatus === 'string' ? req.query.sessionStatus : 'all';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    const conditions: string[] = ['s.broker_id = ?'];
    const params: Array<string | number> = [brokerId];

    const today = getTodayIso();
    if (range === 'today') {
      conditions.push('s.collection_date = ?');
      params.push(today);
    } else if (range === 'yesterday') {
      conditions.push('s.collection_date = ?');
      params.push(getDateOffsetIso(-1));
    } else if (range === 'week') {
      conditions.push('s.collection_date >= ?');
      params.push(getDateOffsetIso(-6));
    } else if (range === 'month') {
      conditions.push('s.collection_date >= ?');
      params.push(`${today.slice(0, 7)}-01`);
    } else if (range === 'custom') {
      if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) {
        conditions.push('s.collection_date >= ?');
        params.push(from);
      }
      if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
        conditions.push('s.collection_date <= ?');
        params.push(to);
      }
    }

    if (farmerId && Number.isInteger(farmerId) && farmerId > 0) {
      conditions.push('s.farmer_id = ?');
      params.push(farmerId);
    }

    if (paymentStatus && paymentStatus !== 'all') {
      conditions.push('s.payment_status = ?');
      params.push(paymentStatus);
    }

    if (sessionStatus && sessionStatus !== 'all') {
      conditions.push('s.session_status = ?');
      params.push(sessionStatus);
    }

    let rows = db
      .prepare(
        `SELECT s.*, f.farmer_name, f.farmer_code, f.mobile, f.village, f.district, f.farm_name
         FROM harvesting_sessions s
         INNER JOIN farmers f ON f.id = s.farmer_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY s.collection_date DESC, s.id DESC`,
      )
      .all(...params) as Array<Record<string, unknown>>;

    if (q) {
      rows = rows.filter((r) => {
        const hay = `${r.session_code} ${r.receipt_number ?? ''} ${r.farmer_name} ${r.farmer_code} ${r.mobile} ${r.village}`.toLowerCase();
        return hay.includes(q);
      });
    }

    res.json({ sessions: rows });
  });

  app.get('/api/sessions/:id', requireAuth, (req: AuthRequest, res: Response) => {
    const brokerId = req.user!.id;
    const sessionId = Number(req.params.id);
    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      res.status(400).json({ error: 'Invalid session ID' });
      return;
    }

    const session = db
      .prepare(
        `SELECT s.*, f.farmer_name, f.farmer_code, f.mobile, f.village, f.district, f.address, f.farm_name
         FROM harvesting_sessions s
         INNER JOIN farmers f ON f.id = s.farmer_id
         WHERE s.id = ? AND s.broker_id = ?`,
      )
      .get(sessionId, brokerId);

    if (!session) {
      res.status(404).json({ error: 'Harvesting session not found' });
      return;
    }

    const countLogs = db
      .prepare('SELECT * FROM count_logs WHERE session_id = ? ORDER BY id DESC')
      .all(sessionId);

    const payments = db
      .prepare('SELECT * FROM payments WHERE session_id = ? AND broker_id = ? ORDER BY payment_date DESC, id DESC')
      .all(sessionId, brokerId);

    res.json({ session, countLogs, payments });
  });

  app.post('/api/sessions', requireAuth, (req: AuthRequest, res: Response) => {
    const parsed = startSessionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please select a valid farmer before starting collection.' });
      return;
    }

    const brokerId = req.user!.id;
    const { farmer_id, collection_date, is_demo } = parsed.data;

    const farmer = db
      .prepare('SELECT id, farmer_code, farmer_name, rate_per_coconut, is_demo FROM farmers WHERE id = ? AND broker_id = ?')
      .get(farmer_id, brokerId) as
      | { id: number; farmer_code: string; farmer_name: string; rate_per_coconut: number; is_demo: number }
      | undefined;

    if (!farmer) {
      res.status(404).json({ error: 'Selected farmer not found in your account.' });
      return;
    }

    // Check if broker already has an unfinished session so counts never get mixed!
    const existingActive = db
      .prepare(
        `SELECT s.id, s.session_code, f.farmer_name
         FROM harvesting_sessions s
         INNER JOIN farmers f ON f.id = s.farmer_id
         WHERE s.broker_id = ? AND s.session_status = 'In Progress'
         LIMIT 1`,
      )
      .get(brokerId) as { id: number; session_code: string; farmer_name: string } | undefined;

    if (existingActive) {
      res.status(409).json({
        error: `An active session (${existingActive.session_code}) is already running for ${existingActive.farmer_name}. Complete or cancel it before starting a new farmer's harvest.`,
        activeSessionId: existingActive.id,
      });
      return;
    }

    const created = runTransaction(() => {
      const sessionCode = generateSessionCode();
      const dateIso = collection_date || getTodayIso();
      const demoFlag = is_demo || farmer.is_demo === 1 ? 1 : 0;

      const result = db
        .prepare(
          `INSERT INTO harvesting_sessions
           (broker_id, farmer_id, session_code, collection_date, coconut_count, ai_estimated_count, manually_corrected,
            rate_per_coconut, total_amount, paid_amount, outstanding_amount, payment_status, session_status, is_demo)
           VALUES (?, ?, ?, ?, 0, 0, 0, ?, 0, 0, 0, 'Pending', 'In Progress', ?)`,
        )
        .run(brokerId, farmer.id, sessionCode, dateIso, roundInr(farmer.rate_per_coconut), demoFlag);

      return db
        .prepare(
          `SELECT s.*, f.farmer_name, f.farmer_code, f.mobile, f.village, f.district
           FROM harvesting_sessions s
           INNER JOIN farmers f ON f.id = s.farmer_id
           WHERE s.id = ?`,
        )
        .get(Number(result.lastInsertRowid));
    });

    res.status(201).json({ session: created });
  });

  app.patch('/api/sessions/:id/count', requireAuth, (req: AuthRequest, res: Response) => {
    const brokerId = req.user!.id;
    const sessionId = Number(req.params.id);
    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      res.status(400).json({ error: 'Invalid session ID' });
      return;
    }

    const parsed = updateCountSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid count update' });
      return;
    }

    const session = db
      .prepare('SELECT * FROM harvesting_sessions WHERE id = ? AND broker_id = ?')
      .get(sessionId, brokerId) as
      | {
          id: number;
          session_status: string;
          rate_per_coconut: number;
          ai_estimated_count: number;
          manually_corrected: number;
        }
      | undefined;

    if (!session) {
      res.status(404).json({ error: 'Harvesting session not found' });
      return;
    }
    if (session.session_status !== 'In Progress') {
      res.status(409).json({
        error: 'Completed or cancelled sessions cannot be overwritten. Use Authorized Correction with an audit reason instead.',
      });
      return;
    }

    const d = parsed.data;
    const totalAmount = roundInr(d.coconut_count * session.rate_per_coconut);
    const nextAiEstimate = d.ai_estimated_count !== undefined ? d.ai_estimated_count : session.ai_estimated_count;
    const nextManuallyCorrected =
      d.manually_corrected !== undefined ? (d.manually_corrected ? 1 : 0) : session.manually_corrected;

    const updated = runTransaction(() => {
      db.prepare(
        `UPDATE harvesting_sessions
         SET coconut_count = ?, ai_estimated_count = ?, manually_corrected = ?,
             total_amount = ?, outstanding_amount = ?
         WHERE id = ? AND broker_id = ?`,
      ).run(d.coconut_count, nextAiEstimate, nextManuallyCorrected, totalAmount, totalAmount, sessionId, brokerId);

      db.prepare(
        `INSERT INTO count_logs (session_id, detection_source, detected_count, confirmed_count, confidence, correction_reason)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(
        sessionId,
        d.detection_source,
        d.ai_estimated_count ?? d.coconut_count,
        d.coconut_count,
        d.confidence,
        d.correction_reason,
      );

      return db
        .prepare(
          `SELECT s.*, f.farmer_name, f.farmer_code, f.mobile, f.village, f.district
           FROM harvesting_sessions s
           INNER JOIN farmers f ON f.id = s.farmer_id
           WHERE s.id = ?`,
        )
        .get(sessionId);
    });

    res.json({ session: updated });
  });

  app.post('/api/sessions/:id/complete', requireAuth, (req: AuthRequest, res: Response) => {
    const brokerId = req.user!.id;
    const sessionId = Number(req.params.id);
    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      res.status(400).json({ error: 'Invalid session ID' });
      return;
    }

    const parsed = completeSessionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid completion data' });
      return;
    }

    const d = parsed.data;

    try {
      const completed = runTransaction(() => {
        const session = db
          .prepare('SELECT * FROM harvesting_sessions WHERE id = ? AND broker_id = ?')
          .get(sessionId, brokerId) as
          | {
              id: number;
              session_status: string;
              rate_per_coconut: number;
              ai_estimated_count: number;
              paid_amount: number;
            }
          | undefined;

        if (!session) {
          throw new Error('NOT_FOUND');
        }
        if (session.session_status === 'Completed') {
          throw new Error('ALREADY_COMPLETED');
        }
        if (session.session_status === 'Cancelled') {
          throw new Error('CANCELLED');
        }

        const totalAmount = roundInr(d.confirmed_count * session.rate_per_coconut);
        const outstandingAmount = roundInr(Math.max(0, totalAmount - session.paid_amount));
        const paymentStatus = computePaymentStatus(totalAmount, session.paid_amount);
        const receiptNumber = generateReceiptNumber();
        const aiEst = d.ai_estimated_count !== undefined ? d.ai_estimated_count : session.ai_estimated_count;
        const manuallyCorrected = d.manually_corrected || (aiEst > 0 && aiEst !== d.confirmed_count) ? 1 : 0;

        db.prepare(
          `UPDATE harvesting_sessions
           SET coconut_count = ?, ai_estimated_count = ?, manually_corrected = ?,
               total_amount = ?, outstanding_amount = ?, payment_status = ?,
               session_status = 'Completed', receipt_number = ?, completed_at = datetime('now')
           WHERE id = ? AND broker_id = ? AND session_status = 'In Progress'`,
        ).run(
          d.confirmed_count,
          aiEst,
          manuallyCorrected,
          totalAmount,
          outstandingAmount,
          paymentStatus,
          receiptNumber,
          sessionId,
          brokerId,
        );

        db.prepare(
          `INSERT INTO count_logs (session_id, detection_source, detected_count, confirmed_count, confidence, correction_reason)
           VALUES (?, ?, ?, ?, '', ?)`,
        ).run(sessionId, d.detection_source, aiEst || d.confirmed_count, d.confirmed_count, d.correction_reason || 'Session completed and confirmed');

        return db
          .prepare(
            `SELECT s.*, f.farmer_name, f.farmer_code, f.mobile, f.village, f.district, f.address, f.farm_name
             FROM harvesting_sessions s
             INNER JOIN farmers f ON f.id = s.farmer_id
             WHERE s.id = ?`,
          )
          .get(sessionId);
      });

      res.json({ session: completed });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'NOT_FOUND') {
        res.status(404).json({ error: 'Harvesting session not found.' });
        return;
      }
      if (msg === 'ALREADY_COMPLETED') {
        res.status(409).json({ error: 'This session has already been completed and permanently saved.' });
        return;
      }
      if (msg === 'CANCELLED') {
        res.status(409).json({ error: 'This session was cancelled and cannot be completed.' });
        return;
      }
      console.error('Complete session error:', err);
      res.status(500).json({ error: 'Failed to complete harvesting session.' });
    }
  });

  app.post('/api/sessions/:id/cancel', requireAuth, (req: AuthRequest, res: Response) => {
    const brokerId = req.user!.id;
    const sessionId = Number(req.params.id);
    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      res.status(400).json({ error: 'Invalid session ID' });
      return;
    }

    const session = db
      .prepare('SELECT id, session_status FROM harvesting_sessions WHERE id = ? AND broker_id = ?')
      .get(sessionId, brokerId) as { id: number; session_status: string } | undefined;

    if (!session) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }
    if (session.session_status !== 'In Progress') {
      res.status(409).json({ error: 'Only an active (In Progress) session can be cancelled.' });
      return;
    }

    db.prepare(`UPDATE harvesting_sessions SET session_status = 'Cancelled' WHERE id = ? AND broker_id = ?`).run(
      sessionId,
      brokerId,
    );
    res.json({ ok: true });
  });

  app.post('/api/sessions/:id/correct', requireAuth, (req: AuthRequest, res: Response) => {
    const brokerId = req.user!.id;
    const sessionId = Number(req.params.id);
    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      res.status(400).json({ error: 'Invalid session ID' });
      return;
    }

    const parsed = correctCompletedSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid correction payload' });
      return;
    }

    const { new_count, reason } = parsed.data;

    try {
      const updated = runTransaction(() => {
        const session = db
          .prepare('SELECT * FROM harvesting_sessions WHERE id = ? AND broker_id = ?')
          .get(sessionId, brokerId) as
          | {
              id: number;
              session_status: string;
              coconut_count: number;
              rate_per_coconut: number;
              paid_amount: number;
            }
          | undefined;

        if (!session) throw new Error('NOT_FOUND');
        if (session.session_status !== 'Completed') throw new Error('NOT_COMPLETED');

        const newTotal = roundInr(new_count * session.rate_per_coconut);
        const newOutstanding = roundInr(Math.max(0, newTotal - session.paid_amount));
        const newStatus = computePaymentStatus(newTotal, session.paid_amount);

        db.prepare(
          `UPDATE harvesting_sessions
           SET coconut_count = ?, manually_corrected = 1, total_amount = ?,
               outstanding_amount = ?, payment_status = ?
           WHERE id = ? AND broker_id = ?`,
        ).run(new_count, newTotal, newOutstanding, newStatus, sessionId, brokerId);

        db.prepare(
          `INSERT INTO count_logs (session_id, detection_source, detected_count, confirmed_count, confidence, correction_reason)
           VALUES (?, 'post_completion_correction', ?, ?, '', ?)`,
        ).run(sessionId, session.coconut_count, new_count, reason);

        return db
          .prepare(
            `SELECT s.*, f.farmer_name, f.farmer_code, f.mobile, f.village, f.district
             FROM harvesting_sessions s
             INNER JOIN farmers f ON f.id = s.farmer_id
             WHERE s.id = ?`,
          )
          .get(sessionId);
      });

      res.json({ session: updated });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'NOT_FOUND') {
        res.status(404).json({ error: 'Session not found.' });
        return;
      }
      if (msg === 'NOT_COMPLETED') {
        res.status(409).json({ error: 'Only completed sessions require an audit correction.' });
        return;
      }
      res.status(500).json({ error: 'Failed to apply authorized correction.' });
    }
  });

  // =========================================================================
  // PAYMENTS MANAGEMENT
  // =========================================================================

  app.get('/api/payments', requireAuth, (req: AuthRequest, res: Response) => {
    const brokerId = req.user!.id;
    const rows = db
      .prepare(
        `SELECT p.*, s.session_code, s.receipt_number, s.total_amount AS session_total,
                s.outstanding_amount AS session_outstanding, s.payment_status AS session_payment_status,
                f.farmer_name, f.farmer_code, f.mobile
         FROM payments p
         INNER JOIN harvesting_sessions s ON s.id = p.session_id
         INNER JOIN farmers f ON f.id = p.farmer_id
         WHERE p.broker_id = ?
         ORDER BY p.payment_date DESC, p.id DESC`,
      )
      .all(brokerId);

    res.json({ payments: rows });
  });

  app.post('/api/payments', requireAuth, (req: AuthRequest, res: Response) => {
    const parsed = paymentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid payment details' });
      return;
    }

    const brokerId = req.user!.id;
    const d = parsed.data;

    try {
      const result = runTransaction(() => {
        const session = db
          .prepare('SELECT * FROM harvesting_sessions WHERE id = ? AND broker_id = ?')
          .get(d.session_id, brokerId) as
          | {
              id: number;
              farmer_id: number;
              session_status: string;
              total_amount: number;
              paid_amount: number;
              outstanding_amount: number;
            }
          | undefined;

        if (!session) throw new Error('SESSION_NOT_FOUND');
        if (session.session_status !== 'Completed') throw new Error('SESSION_NOT_COMPLETED');

        const amount = roundInr(d.amount);
        const outstanding = roundInr(session.outstanding_amount);

        if (amount > outstanding + 0.001 && !d.is_adjustment) {
          throw new Error(`OVERPAYMENT:${outstanding}`);
        }
        if (d.is_adjustment && d.notes.trim().length < 4) {
          throw new Error('ADJUSTMENT_NOTE_REQUIRED');
        }

        const payDate = d.payment_date || getTodayIso();
        const insertRes = db
          .prepare(
            `INSERT INTO payments
             (broker_id, farmer_id, session_id, amount, payment_method, payment_date, reference_number, notes, is_adjustment)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            brokerId,
            session.farmer_id,
            session.id,
            amount,
            d.payment_method,
            payDate,
            d.reference_number,
            d.notes,
            d.is_adjustment ? 1 : 0,
          );

        const newPaid = roundInr(session.paid_amount + amount);
        const newOutstanding = roundInr(Math.max(0, session.total_amount - newPaid));
        const newStatus = computePaymentStatus(session.total_amount, newPaid);

        db.prepare(
          `UPDATE harvesting_sessions
           SET paid_amount = ?, outstanding_amount = ?, payment_status = ?
           WHERE id = ? AND broker_id = ?`,
        ).run(newPaid, newOutstanding, newStatus, session.id, brokerId);

        const payment = db.prepare('SELECT * FROM payments WHERE id = ?').get(Number(insertRes.lastInsertRowid));
        const updatedSession = db
          .prepare(
            `SELECT s.*, f.farmer_name, f.farmer_code, f.mobile, f.village, f.district
             FROM harvesting_sessions s
             INNER JOIN farmers f ON f.id = s.farmer_id
             WHERE s.id = ?`,
          )
          .get(session.id);

        return { payment, session: updatedSession };
      });

      res.status(201).json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'SESSION_NOT_FOUND') {
        res.status(404).json({ error: 'Harvesting session not found.' });
        return;
      }
      if (msg === 'SESSION_NOT_COMPLETED') {
        res.status(409).json({ error: 'Payments can only be recorded for completed harvesting sessions.' });
        return;
      }
      if (msg.startsWith('OVERPAYMENT:')) {
        const bal = msg.split(':')[1];
        res.status(400).json({
          error: `Payment exceeds the outstanding balance of ₹${bal}. Enable Authorized Adjustment with a note to record an over-adjustment.`,
        });
        return;
      }
      if (msg === 'ADJUSTMENT_NOTE_REQUIRED') {
        res.status(400).json({ error: 'Please include an authorization note for payment adjustments exceeding balance.' });
        return;
      }
      console.error('Payment error:', err);
      res.status(500).json({ error: 'Failed to record payment.' });
    }
  });

  // =========================================================================
  // AI COCONUT COUNTING (SERVER-SIDE GEMINI VISION)
  // =========================================================================

  app.post('/api/ai/count-coconuts', requireAuth, async (req: AuthRequest, res: Response) => {
    const parsed = aiCountSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Valid image required' });
      return;
    }

    try {
      const result = await analyzeCoconutImage(parsed.data.imageBase64, parsed.data.mimeType);
      res.json(result);
    } catch (error) {
      console.error('AI coconut counting failed:', error);
      const message =
        error instanceof Error ? error.message : 'AI image analysis failed. Please verify the image and try again.';
      res.status(502).json({ error: message });
    }
  });

  // =========================================================================
  // REPORTS & ANALYTICS
  // =========================================================================

  app.get('/api/reports', requireAuth, (req: AuthRequest, res: Response) => {
    const brokerId = req.user!.id;
    const from = typeof req.query.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.from) ? req.query.from : '';
    const to = typeof req.query.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.to) ? req.query.to : '';
    const includeDemo = req.query.includeDemo !== 'false';

    const conds = [`s.broker_id = ?`, `s.session_status = 'Completed'`];
    const params: Array<string | number> = [brokerId];
    if (!includeDemo) conds.push('s.is_demo = 0');
    if (from) {
      conds.push('s.collection_date >= ?');
      params.push(from);
    }
    if (to) {
      conds.push('s.collection_date <= ?');
      params.push(to);
    }

    const where = conds.join(' AND ');

    const totals = db
      .prepare(
        `SELECT
           COUNT(*) AS total_sessions,
           COALESCE(SUM(s.coconut_count), 0) AS total_coconuts,
           COALESCE(SUM(s.total_amount), 0) AS total_collection_value,
           COALESCE(SUM(s.paid_amount), 0) AS total_received,
           COALESCE(SUM(s.outstanding_amount), 0) AS total_outstanding
         FROM harvesting_sessions s
         WHERE ${where}`,
      )
      .get(...params) as {
      total_sessions: number;
      total_coconuts: number;
      total_collection_value: number;
      total_received: number;
      total_outstanding: number;
    };

    const daily = db
      .prepare(
        `SELECT s.collection_date AS period,
                COUNT(*) AS sessions,
                COALESCE(SUM(s.coconut_count), 0) AS coconuts,
                COALESCE(SUM(s.total_amount), 0) AS value,
                COALESCE(SUM(s.paid_amount), 0) AS paid
         FROM harvesting_sessions s
         WHERE ${where}
         GROUP BY s.collection_date
         ORDER BY s.collection_date ASC`,
      )
      .all(...params);

    const weekly = db
      .prepare(
        `SELECT strftime('%Y-W%W', s.collection_date) AS period,
                COUNT(*) AS sessions,
                COALESCE(SUM(s.coconut_count), 0) AS coconuts,
                COALESCE(SUM(s.total_amount), 0) AS value,
                COALESCE(SUM(s.paid_amount), 0) AS paid
         FROM harvesting_sessions s
         WHERE ${where}
         GROUP BY period
         ORDER BY period ASC`,
      )
      .all(...params);

    const monthly = db
      .prepare(
        `SELECT substr(s.collection_date, 1, 7) AS period,
                COUNT(*) AS sessions,
                COALESCE(SUM(s.coconut_count), 0) AS coconuts,
                COALESCE(SUM(s.total_amount), 0) AS value,
                COALESCE(SUM(s.paid_amount), 0) AS paid
         FROM harvesting_sessions s
         WHERE ${where}
         GROUP BY period
         ORDER BY period ASC`,
      )
      .all(...params);

    const farmerReport = db
      .prepare(
        `SELECT f.id, f.farmer_code, f.farmer_name, f.mobile, f.village, f.district, f.rate_per_coconut AS current_rate, f.is_demo,
                COUNT(s.id) AS sessions,
                COALESCE(SUM(s.coconut_count), 0) AS total_coconuts,
                COALESCE(SUM(s.total_amount), 0) AS total_value,
                COALESCE(SUM(s.paid_amount), 0) AS total_paid,
                COALESCE(SUM(s.outstanding_amount), 0) AS outstanding_balance
         FROM farmers f
         INNER JOIN harvesting_sessions s ON s.farmer_id = f.id
         WHERE ${where}
         GROUP BY f.id
         ORDER BY total_coconuts DESC`,
      )
      .all(...params);

    res.json({
      totals: {
        totalSessions: Number(totals.total_sessions),
        totalCoconuts: Number(totals.total_coconuts),
        totalCollectionValue: roundInr(Number(totals.total_collection_value)),
        totalReceived: roundInr(Number(totals.total_received)),
        totalOutstanding: roundInr(Number(totals.total_outstanding)),
      },
      daily,
      weekly,
      monthly,
      farmerReport,
    });
  });

  // =========================================================================
  // DEMO MODE (EXPLICITLY LABELED SAMPLE DATA)
  // =========================================================================

  app.post('/api/demo/seed', requireAuth, (req: AuthRequest, res: Response) => {
    const brokerId = req.user!.id;

    const existingDemo = db
      .prepare('SELECT COUNT(*) AS cnt FROM farmers WHERE broker_id = ? AND is_demo = 1')
      .get(brokerId) as { cnt: number };

    if (Number(existingDemo.cnt) > 0) {
      res.json({ message: 'Sample demo data is already loaded.', seeded: false });
      return;
    }

    runTransaction(() => {
      const sampleFarmers = [
        {
          name: 'Farmer A — Muthuvel K.',
          mobile: '9842211001',
          village: 'Anaimalai',
          district: 'Coimbatore',
          address: '14 Palm Grove Road, Anaimalai, Pollachi',
          farm_name: 'Sri Murugan Coconut Estate',
          rate: 15,
          notes: 'SAMPLE DEMO RECORD — Tall green & mature hybrid variety',
        },
        {
          name: 'Farmer B — Karthikeyan R.',
          mobile: '9842211002',
          village: 'Kinathukadavu',
          district: 'Coimbatore',
          address: '28 East Canal Street, Kinathukadavu',
          farm_name: 'Kaveri Palm Groves',
          rate: 16,
          notes: 'SAMPLE DEMO RECORD — Semi-husked mature nuts',
        },
        {
          name: 'Farmer C — Selvam P.',
          mobile: '9842211003',
          village: 'Udumalpet',
          district: 'Tiruppur',
          address: '7 West Thottam, Udumalpet',
          farm_name: 'Green Valley Farms',
          rate: 14.5,
          notes: 'SAMPLE DEMO RECORD — Bi-monthly bulk harvest',
        },
      ];

      const insertedFarmerIds: number[] = [];
      for (const sf of sampleFarmers) {
        const code = generateNextFarmerCode(brokerId);
        const r = db
          .prepare(
            `INSERT INTO farmers
             (broker_id, farmer_code, farmer_name, mobile, village, district, address, farm_name, rate_per_coconut, notes, is_demo, registration_date)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
          )
          .run(
            brokerId,
            code,
            sf.name,
            sf.mobile,
            sf.village,
            sf.district,
            sf.address,
            sf.farm_name,
            sf.rate,
            sf.notes,
            getDateOffsetIso(-20),
          );
        insertedFarmerIds.push(Number(r.lastInsertRowid));
      }

      const sampleSessions = [
        { farmerIdx: 0, daysAgo: 0, count: 100, rate: 15, paid: 1500, method: 'UPI' as const },
        { farmerIdx: 1, daysAgo: 0, count: 150, rate: 16, paid: 1200, method: 'Cash' as const },
        { farmerIdx: 2, daysAgo: 1, count: 220, rate: 14.5, paid: 0, method: 'Bank Transfer' as const },
        { farmerIdx: 0, daysAgo: 3, count: 180, rate: 15, paid: 2700, method: 'Bank Transfer' as const },
        { farmerIdx: 1, daysAgo: 6, count: 140, rate: 16, paid: 2240, method: 'UPI' as const },
        { farmerIdx: 2, daysAgo: 10, count: 195, rate: 14.5, paid: 1500, method: 'Cash' as const },
      ];

      for (const ss of sampleSessions) {
        const fId = insertedFarmerIds[ss.farmerIdx];
        const dateIso = getDateOffsetIso(-ss.daysAgo);
        const total = roundInr(ss.count * ss.rate);
        const outstanding = roundInr(Math.max(0, total - ss.paid));
        const pStatus = computePaymentStatus(total, ss.paid);
        const sCode = generateSessionCode();
        const rcpt = generateReceiptNumber();

        const sRes = db
          .prepare(
            `INSERT INTO harvesting_sessions
             (broker_id, farmer_id, session_code, receipt_number, collection_date, coconut_count, ai_estimated_count,
              manually_corrected, rate_per_coconut, total_amount, paid_amount, outstanding_amount,
              payment_status, session_status, is_demo, completed_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, 'Completed', 1, datetime('now'))`,
          )
          .run(brokerId, fId, sCode, rcpt, dateIso, ss.count, ss.count, ss.rate, total, ss.paid, outstanding, pStatus);

        const sessId = Number(sRes.lastInsertRowid);
        db.prepare(
          `INSERT INTO count_logs (session_id, detection_source, detected_count, confirmed_count, confidence, correction_reason)
           VALUES (?, 'demo_counter', ?, ?, 'demo', 'Sample demo harvest record')`,
        ).run(sessId, ss.count, ss.count);

        if (ss.paid > 0) {
          db.prepare(
            `INSERT INTO payments (broker_id, farmer_id, session_id, amount, payment_method, payment_date, reference_number, notes)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'Sample demo payment')`,
          ).run(brokerId, fId, sessId, ss.paid, ss.method, dateIso, `DEMO-REF-${sessId}`);
        }
      }
    });

    res.status(201).json({ message: 'Sample demo farmers and harvest sessions loaded.', seeded: true });
  });

  app.delete('/api/demo/clear', requireAuth, (req: AuthRequest, res: Response) => {
    const brokerId = req.user!.id;
    runTransaction(() => {
      db.prepare('DELETE FROM harvesting_sessions WHERE broker_id = ? AND is_demo = 1').run(brokerId);
      db.prepare('DELETE FROM farmers WHERE broker_id = ? AND is_demo = 1').run(brokerId);
    });
    res.json({ message: 'All sample demo records have been removed.' });
  });

  // =========================================================================
  // SETTINGS, DATA EXPORT & IOT SMART BASKET HARDWARE API
  // =========================================================================

  app.post('/api/settings/device-key', requireAuth, (req: AuthRequest, res: Response) => {
    const rawKey = `cc_dev_${crypto.randomBytes(24).toString('hex')}`;
    const keyHash = hashApiKey(rawKey);
    const prefix = rawKey.slice(0, 14);
    db.prepare('UPDATE users SET device_api_key_hash = ?, device_api_key_prefix = ? WHERE id = ?').run(
      keyHash,
      prefix,
      req.user!.id,
    );
    res.json({
      apiKey: rawKey,
      prefix,
      message: 'Store this device API key securely on your Raspberry Pi / edge controller. It will only be shown once.',
    });
  });

  app.get('/api/iot/events', requireAuth, (req: AuthRequest, res: Response) => {
    const events = db
      .prepare(
        `SELECT e.*, f.farmer_name, f.farmer_code, s.session_code
         FROM device_events e
         LEFT JOIN farmers f ON f.id = e.farmer_id
         LEFT JOIN harvesting_sessions s ON s.id = e.session_id
         WHERE e.broker_id = ?
         ORDER BY e.id DESC
         LIMIT 25`,
      )
      .all(req.user!.id);
    res.json({ events });
  });

  // Hardware Smart Counting Basket Webhook Endpoint (Device API Key Authenticated + Idempotent)
  app.post('/api/iot/count-event', (req: Request, res: Response) => {
    const deviceKey = req.headers['x-device-api-key'];
    if (typeof deviceKey !== 'string' || !deviceKey.startsWith('cc_dev_')) {
      res.status(401).json({ error: 'Missing or invalid X-Device-API-Key header.' });
      return;
    }

    const keyHash = hashApiKey(deviceKey.trim());
    const broker = db
      .prepare('SELECT id FROM users WHERE device_api_key_hash = ?')
      .get(keyHash) as { id: number } | undefined;

    if (!broker) {
      res.status(401).json({ error: 'Unauthorized device API key.' });
      return;
    }

    const parsed = iotEventSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid IoT payload' });
      return;
    }

    const d = parsed.data;

    // Duplicate event prevention (idempotency check)
    const duplicate = db.prepare('SELECT id FROM device_events WHERE event_id = ?').get(d.event_id);
    if (duplicate) {
      res.status(200).json({
        duplicate: true,
        message: `Event ${d.event_id} was already processed; skipped to prevent double counting.`,
      });
      return;
    }

    let targetSession:
      | { id: number; farmer_id: number; coconut_count: number; rate_per_coconut: number }
      | undefined;

    if (d.session_id) {
      targetSession = db
        .prepare(
          `SELECT id, farmer_id, coconut_count, rate_per_coconut
           FROM harvesting_sessions
           WHERE id = ? AND broker_id = ? AND session_status = 'In Progress'`,
        )
        .get(d.session_id, broker.id) as
        | { id: number; farmer_id: number; coconut_count: number; rate_per_coconut: number }
        | undefined;
    } else if (d.session_code) {
      targetSession = db
        .prepare(
          `SELECT id, farmer_id, coconut_count, rate_per_coconut
           FROM harvesting_sessions
           WHERE session_code = ? AND broker_id = ? AND session_status = 'In Progress'`,
        )
        .get(d.session_code, broker.id) as
        | { id: number; farmer_id: number; coconut_count: number; rate_per_coconut: number }
        | undefined;
    } else {
      targetSession = db
        .prepare(
          `SELECT id, farmer_id, coconut_count, rate_per_coconut
           FROM harvesting_sessions
           WHERE broker_id = ? AND session_status = 'In Progress'
           ORDER BY id DESC LIMIT 1`,
        )
        .get(broker.id) as
        | { id: number; farmer_id: number; coconut_count: number; rate_per_coconut: number }
        | undefined;
    }

    const responsePayload = runTransaction(() => {
      let newCount: number | null = null;
      const resolvedFarmerId = targetSession ? targetSession.farmer_id : d.farmer_id ?? null;
      const resolvedSessionId = targetSession ? targetSession.id : null;

      db.prepare(
        `INSERT INTO device_events (broker_id, device_id, event_id, farmer_id, session_id, detected_count, event_timestamp, device_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        broker.id,
        d.device_id,
        d.event_id,
        resolvedFarmerId,
        resolvedSessionId,
        d.detected_count,
        d.event_timestamp,
        d.device_status,
      );

      if (targetSession) {
        newCount = targetSession.coconut_count + d.detected_count;
        const newTotal = roundInr(newCount * targetSession.rate_per_coconut);
        db.prepare(
          `UPDATE harvesting_sessions
           SET coconut_count = ?, ai_estimated_count = ai_estimated_count + ?, total_amount = ?, outstanding_amount = ?
           WHERE id = ?`,
        ).run(newCount, d.detected_count, newTotal, newTotal, targetSession.id);

        db.prepare(
          `INSERT INTO count_logs (session_id, detection_source, detected_count, confirmed_count, confidence, correction_reason)
           VALUES (?, 'iot_device', ?, ?, 'edge_sensor', ?)`,
        ).run(targetSession.id, d.detected_count, newCount, `Device ${d.device_id} event ${d.event_id}`);
      }

      return {
        ok: true,
        duplicate: false,
        event_id: d.event_id,
        appliedToSessionId: resolvedSessionId,
        updatedCount: newCount,
      };
    });

    res.status(201).json(responsePayload);
  });

  app.get('/api/settings/export', requireAuth, (req: AuthRequest, res: Response) => {
    const brokerId = req.user!.id;
    const farmers = db.prepare('SELECT * FROM farmers WHERE broker_id = ? ORDER BY id ASC').all(brokerId);
    const sessions = db
      .prepare('SELECT * FROM harvesting_sessions WHERE broker_id = ? ORDER BY id ASC')
      .all(brokerId);
    const payments = db.prepare('SELECT * FROM payments WHERE broker_id = ? ORDER BY id ASC').all(brokerId);
    res.json({
      exportedAt: new Date().toISOString(),
      broker: req.user,
      farmers,
      harvesting_sessions: sessions,
      payments,
    });
  });

  // =========================================================================
  // VITE DEV MIDDLEWARE / PRODUCTION STATIC HOSTING
  // =========================================================================

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`COCOPULSE server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start COCOPULSE server:', err);
  process.exit(1);
});
