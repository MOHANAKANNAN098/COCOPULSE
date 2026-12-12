import type {
  Capabilities,
  CoconutAnalysisResult,
  CountLog,
  DashboardData,
  DeviceEvent,
  Farmer,
  HarvestingSession,
  PaymentRecord,
  ReportData,
  User,
} from '../types/index.ts';
import { analyzeCoconutImageClientSide } from './visionCounter.ts';

const DB_STORAGE_KEY = 'cocopulse_db_v1';
const SESSION_STORAGE_KEY = 'cocopulse_active_broker_v1';

interface StoredUser extends User {
  password_hash: string;
  device_api_key_hash: string | null;
}

interface LocalDatabase {
  nextId: {
    users: number;
    farmers: number;
    sessions: number;
    payments: number;
    countLogs: number;
    deviceEvents: number;
  };
  users: StoredUser[];
  farmers: Farmer[];
  sessions: HarvestingSession[];
  payments: PaymentRecord[];
  countLogs: CountLog[];
  deviceEvents: DeviceEvent[];
}

interface ResetEntry {
  email: string;
  codeHash: string;
  expiresAt: number;
}

const resetStore = new Map<string, ResetEntry>();

function createEmptyDb(): LocalDatabase {
  return {
    nextId: {
      users: 1,
      farmers: 1,
      sessions: 1,
      payments: 1,
      countLogs: 1,
      deviceEvents: 1,
    },
    users: [],
    farmers: [],
    sessions: [],
    payments: [],
    countLogs: [],
    deviceEvents: [],
  };
}

function loadDb(): LocalDatabase {
  try {
    const raw = localStorage.getItem(DB_STORAGE_KEY);
    if (!raw) return createEmptyDb();
    const parsed = JSON.parse(raw) as Partial<LocalDatabase>;
    return {
      nextId: {
        users: parsed.nextId?.users ?? 1,
        farmers: parsed.nextId?.farmers ?? 1,
        sessions: parsed.nextId?.sessions ?? 1,
        payments: parsed.nextId?.payments ?? 1,
        countLogs: parsed.nextId?.countLogs ?? 1,
        deviceEvents: parsed.nextId?.deviceEvents ?? 1,
      },
      users: Array.isArray(parsed.users) ? parsed.users : [],
      farmers: Array.isArray(parsed.farmers) ? parsed.farmers : [],
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      payments: Array.isArray(parsed.payments) ? parsed.payments : [],
      countLogs: Array.isArray(parsed.countLogs) ? parsed.countLogs : [],
      deviceEvents: Array.isArray(parsed.deviceEvents) ? parsed.deviceEvents : [],
    };
  } catch {
    return createEmptyDb();
  }
}

function saveDb(db: LocalDatabase): void {
  localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(db));
}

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

function nowTimestamp(): string {
  return new Date().toISOString().replace('T', ' ').slice(0, 19);
}

function roundInr(value: number): number {
  return Math.round(value * 100) / 100;
}

function getIsoWeekKey(isoDate: string): string {
  const parts = isoDate.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(parts[0], (parts[1] || 1) - 1, parts[2] || 1));
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const dayOfYear = Math.floor((dt.getTime() - yearStart.getTime()) / 86400000);
  const week = String(Math.floor(dayOfYear / 7)).padStart(2, '0');
  return `${dt.getUTCFullYear()}-W${week}`;
}

function computePaymentStatus(totalAmount: number, paidAmount: number): 'Pending' | 'Partially Paid' | 'Paid' {
  const total = roundInr(totalAmount);
  const paid = roundInr(paidAmount);
  if (total === 0) return 'Paid';
  if (paid <= 0) return 'Pending';
  if (paid >= total) return 'Paid';
  return 'Partially Paid';
}

function randomHex(byteLen: number): string {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback deterministic hash if subtle crypto unavailable on non-HTTPS local origin
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

async function hashPassword(password: string): Promise<string> {
  const salt = randomHex(16);
  const hash = await sha256Hex(`${salt}:${password}:cocopulse-v1`);
  return `${salt}:${hash}`;
}

async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expected] = parts;
  const actual = await sha256Hex(`${salt}:${password}:cocopulse-v1`);
  return actual === expected;
}

function toPublicUser(u: StoredUser): User {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    business_name: u.business_name,
    mobile: u.mobile,
    currency: u.currency,
    default_rate: u.default_rate,
    language: u.language,
    theme: u.theme,
    device_api_key_prefix: u.device_api_key_prefix,
    created_at: u.created_at,
  };
}

function getActiveBrokerId(): number | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { uid?: number };
    return typeof parsed.uid === 'number' ? parsed.uid : null;
  } catch {
    return null;
  }
}

function setActiveBrokerId(uid: number | null): void {
  if (uid === null) {
    localStorage.removeItem(SESSION_STORAGE_KEY);
  } else {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ uid }));
  }
}

function requireUser(db: LocalDatabase): StoredUser {
  const uid = getActiveBrokerId();
  if (!uid) {
    throw createHttpError(401, 'Authentication required. Please sign in.');
  }
  const user = db.users.find((u) => u.id === uid);
  if (!user) {
    setActiveBrokerId(null);
    throw createHttpError(401, 'Account not found. Please sign in again.');
  }
  return user;
}

function createHttpError(status: number, message: string): Error & { status: number } {
  const err = new Error(message) as Error & { status: number };
  err.status = status;
  return err;
}

function generateNextFarmerCode(db: LocalDatabase, brokerId: number): string {
  let maxNum = 0;
  for (const f of db.farmers) {
    if (f.broker_id !== brokerId) continue;
    const m = /^FARM-(\d+)$/.exec(f.farmer_code);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `FARM-${String(maxNum + 1).padStart(4, '0')}`;
}

function generateSessionCode(db: LocalDatabase): string {
  const datePart = getTodayIso().replace(/-/g, '');
  const prefix = `HARV-${datePart}-`;
  let maxNum = 0;
  for (const s of db.sessions) {
    if (s.session_code.startsWith(prefix)) {
      const n = Number.parseInt(s.session_code.slice(prefix.length), 10);
      if (!Number.isNaN(n) && n > maxNum) maxNum = n;
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(4, '0')}`;
}

function generateReceiptNumber(db: LocalDatabase): string {
  const datePart = getTodayIso().replace(/-/g, '');
  const prefix = `RCPT-${datePart}-`;
  let maxNum = 0;
  for (const s of db.sessions) {
    if (s.receipt_number && s.receipt_number.startsWith(prefix)) {
      const n = Number.parseInt(s.receipt_number.slice(prefix.length), 10);
      if (!Number.isNaN(n) && n > maxNum) maxNum = n;
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(4, '0')}`;
}

function enrichSession(db: LocalDatabase, s: HarvestingSession): HarvestingSession {
  const f = db.farmers.find((x) => x.id === s.farmer_id);
  return {
    ...s,
    farmer_name: f?.farmer_name ?? s.farmer_name ?? 'Unknown Farmer',
    farmer_code: f?.farmer_code ?? s.farmer_code ?? '',
    mobile: f?.mobile ?? s.mobile ?? '',
    village: f?.village ?? s.village ?? '',
    district: f?.district ?? s.district ?? '',
    address: f?.address ?? s.address ?? '',
    farm_name: f?.farm_name ?? s.farm_name ?? '',
  };
}

function enrichFarmer(db: LocalDatabase, f: Farmer): Farmer {
  const completed = db.sessions.filter(
    (s) => s.farmer_id === f.id && s.broker_id === f.broker_id && s.session_status === 'Completed',
  );
  return {
    ...f,
    session_count: completed.length,
    total_coconuts: completed.reduce((sum, s) => sum + s.coconut_count, 0),
    total_amount: roundInr(completed.reduce((sum, s) => sum + s.total_amount, 0)),
    total_paid: roundInr(completed.reduce((sum, s) => sum + s.paid_amount, 0)),
    outstanding_amount: roundInr(completed.reduce((sum, s) => sum + s.outstanding_amount, 0)),
  };
}

export async function handleLocalApi(
  url: string,
  options: RequestInit = {},
): Promise<unknown> {
  const method = (options.method || 'GET').toUpperCase();
  const parsedUrl = new URL(url, 'http://local.cocopulse');
  const pathname = parsedUrl.pathname;
  const query = parsedUrl.searchParams;

  let body: Record<string, unknown> = {};
  if (typeof options.body === 'string' && options.body.trim()) {
    try {
      body = JSON.parse(options.body) as Record<string, unknown>;
    } catch {
      throw createHttpError(400, 'Invalid request payload.');
    }
  }

  const headers = new Headers(options.headers);
  const db = loadDb();

  // =========================================================================
  // AUTH ROUTES
  // =========================================================================

  if (pathname === '/api/auth/register' && method === 'POST') {
    const name = String(body.name ?? '').trim();
    const email = String(body.email ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');
    const businessName = String(body.businessName ?? '').trim();
    const mobile = String(body.mobile ?? '').trim();

    if (name.length < 2) throw createHttpError(400, 'Full name must be at least 2 characters.');
    if (!email.includes('@')) throw createHttpError(400, 'Enter a valid email address.');
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      throw createHttpError(400, 'Password must be at least 8 characters and include letters and numbers.');
    }
    if (db.users.some((u) => u.email === email)) {
      throw createHttpError(409, 'An account with this email already exists. Please sign in.');
    }

    const passwordHash = await hashPassword(password);
    const newUser: StoredUser = {
      id: db.nextId.users++,
      name,
      email,
      password_hash: passwordHash,
      business_name: businessName || `${name} Coconut Trading`,
      mobile,
      currency: 'INR',
      default_rate: 15,
      language: 'en',
      theme: 'light',
      device_api_key_hash: null,
      device_api_key_prefix: null,
      created_at: nowTimestamp(),
    };
    db.users.push(newUser);
    saveDb(db);
    setActiveBrokerId(newUser.id);

    return { user: toPublicUser(newUser), token: `local_${newUser.id}` };
  }

  if (pathname === '/api/auth/login' && method === 'POST') {
    const email = String(body.email ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');
    const found = db.users.find((u) => u.email === email);
    if (!found || !(await verifyPassword(password, found.password_hash))) {
      throw createHttpError(401, 'Invalid email or password.');
    }
    setActiveBrokerId(found.id);
    return { user: toPublicUser(found), token: `local_${found.id}` };
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    setActiveBrokerId(null);
    return { ok: true };
  }

  if (pathname === '/api/auth/me' && method === 'GET') {
    const user = requireUser(db);
    const capabilities: Capabilities = {
      geminiConfigured: true,
      customYoloConfigured: false,
    };
    return { user: toPublicUser(user), capabilities };
  }

  if (pathname === '/api/auth/forgot-password' && method === 'POST') {
    const email = String(body.email ?? '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      throw createHttpError(400, 'Enter a valid registered email address.');
    }
    const found = db.users.find((u) => u.email === email);
    if (!found) {
      return {
        message: 'If an account matches this email, a 6-digit recovery code has been generated.',
      };
    }
    const code = String(Math.floor(100000 + Math.random() * 900000));
    resetStore.set(email, {
      email,
      codeHash: await sha256Hex(code),
      expiresAt: Date.now() + 15 * 60 * 1000,
    });
    return {
      message: 'A 6-digit recovery code has been generated (valid for 15 minutes).',
      previewResetCode: code,
    };
  }

  if (pathname === '/api/auth/reset-password' && method === 'POST') {
    const email = String(body.email ?? '').trim().toLowerCase();
    const code = String(body.code ?? '').trim();
    const newPassword = String(body.newPassword ?? '');

    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      throw createHttpError(400, 'Password must be at least 8 characters and include letters and numbers.');
    }
    const rec = resetStore.get(email);
    if (!rec || Date.now() > rec.expiresAt || (await sha256Hex(code)) !== rec.codeHash) {
      throw createHttpError(400, 'Invalid or expired reset code.');
    }
    resetStore.delete(email);

    const user = db.users.find((u) => u.email === email);
    if (user) {
      user.password_hash = await hashPassword(newPassword);
      saveDb(db);
    }
    return { message: 'Password updated successfully. You may now sign in.' };
  }

  if (pathname === '/api/auth/profile' && method === 'PUT') {
    const user = requireUser(db);
    const name = String(body.name ?? '').trim();
    const businessName = String(body.business_name ?? '').trim();
    const defaultRate = Number(body.default_rate);
    if (name.length < 2 || businessName.length < 2 || !Number.isFinite(defaultRate) || defaultRate <= 0) {
      throw createHttpError(400, 'Enter valid broker profile settings and rate.');
    }
    user.name = name;
    user.business_name = businessName;
    user.mobile = String(body.mobile ?? '').trim();
    user.currency = 'INR';
    user.default_rate = roundInr(defaultRate);
    user.language = body.language === 'ta' ? 'ta' : 'en';
    user.theme = body.theme === 'dark' ? 'dark' : 'light';
    saveDb(db);
    return { user: toPublicUser(user) };
  }

  if (pathname === '/api/auth/password' && method === 'PUT') {
    const user = requireUser(db);
    const currentPassword = String(body.currentPassword ?? '');
    const newPassword = String(body.newPassword ?? '');
    if (!(await verifyPassword(currentPassword, user.password_hash))) {
      throw createHttpError(400, 'Current password is incorrect.');
    }
    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      throw createHttpError(400, 'New password must be at least 8 characters with letters and numbers.');
    }
    user.password_hash = await hashPassword(newPassword);
    saveDb(db);
    return { message: 'Password updated successfully.' };
  }

  // =========================================================================
  // IOT WEBHOOK (DEVICE API KEY AUTHENTICATED + IDEMPOTENT)
  // =========================================================================

  if (pathname === '/api/iot/count-event' && method === 'POST') {
    const deviceKey = headers.get('x-device-api-key') || '';
    if (!deviceKey.startsWith('cc_dev_')) {
      throw createHttpError(401, 'Missing or invalid X-Device-API-Key header.');
    }
    const keyHash = await sha256Hex(deviceKey.trim());
    const broker = db.users.find((u) => u.device_api_key_hash === keyHash);
    if (!broker) {
      throw createHttpError(401, 'Unauthorized device API key.');
    }

    const deviceId = String(body.device_id ?? '').trim();
    const eventId = String(body.event_id ?? '').trim();
    const detectedCount = Number(body.detected_count);
    const eventTimestamp = String(body.event_timestamp ?? new Date().toISOString());
    const deviceStatus = String(body.device_status ?? 'online');

    if (!deviceId || !eventId || !Number.isInteger(detectedCount) || detectedCount <= 0) {
      throw createHttpError(400, 'Invalid IoT payload.');
    }

    if (db.deviceEvents.some((e) => e.event_id === eventId)) {
      return {
        duplicate: true,
        message: `Event ${eventId} was already processed; skipped to prevent double counting.`,
      };
    }

    const sessionIdParam = body.session_id ? Number(body.session_id) : null;
    const sessionCodeParam = typeof body.session_code === 'string' ? body.session_code : null;

    let targetSession = db.sessions
      .slice()
      .reverse()
      .find((s) => {
        if (s.broker_id !== broker.id || s.session_status !== 'In Progress') return false;
        if (sessionIdParam) return s.id === sessionIdParam;
        if (sessionCodeParam) return s.session_code === sessionCodeParam;
        return true;
      });

    let updatedCount: number | null = null;
    const resolvedFarmerId = targetSession ? targetSession.farmer_id : body.farmer_id ? Number(body.farmer_id) : null;
    const resolvedSessionId = targetSession ? targetSession.id : null;

    db.deviceEvents.push({
      id: db.nextId.deviceEvents++,
      broker_id: broker.id,
      device_id: deviceId,
      event_id: eventId,
      farmer_id: resolvedFarmerId,
      session_id: resolvedSessionId,
      detected_count: detectedCount,
      event_timestamp: eventTimestamp,
      device_status: deviceStatus,
      created_at: nowTimestamp(),
    });

    if (targetSession) {
      updatedCount = targetSession.coconut_count + detectedCount;
      targetSession.coconut_count = updatedCount;
      targetSession.ai_estimated_count += detectedCount;
      targetSession.total_amount = roundInr(updatedCount * targetSession.rate_per_coconut);
      targetSession.outstanding_amount = targetSession.total_amount;

      db.countLogs.push({
        id: db.nextId.countLogs++,
        session_id: targetSession.id,
        detection_source: 'iot_device',
        detected_count: detectedCount,
        confirmed_count: updatedCount,
        confidence: 'edge_sensor',
        correction_reason: `Device ${deviceId} event ${eventId}`,
        created_at: nowTimestamp(),
      });
    }

    saveDb(db);
    return {
      ok: true,
      duplicate: false,
      event_id: eventId,
      appliedToSessionId: resolvedSessionId,
      updatedCount,
    };
  }

  // All remaining routes require authenticated broker
  const user = requireUser(db);
  const brokerId = user.id;

  // =========================================================================
  // DASHBOARD ANALYTICS
  // =========================================================================

  if (pathname === '/api/dashboard' && method === 'GET') {
    const includeDemo = query.get('includeDemo') !== 'false';
    const today = getTodayIso();
    const monthStart = `${today.slice(0, 7)}-01`;

    const allBrokerFarmers = db.farmers.filter((f) => f.broker_id === brokerId);
    const hasDemoData = allBrokerFarmers.some((f) => f.is_demo === 1);
    const farmers = includeDemo ? allBrokerFarmers : allBrokerFarmers.filter((f) => f.is_demo === 0);

    const brokerSessions = db.sessions.filter(
      (s) => s.broker_id === brokerId && (includeDemo || s.is_demo === 0),
    );
    const completed = brokerSessions.filter((s) => s.session_status === 'Completed');

    const coconutsToday = completed
      .filter((s) => s.collection_date === today)
      .reduce((acc, s) => acc + s.coconut_count, 0);
    const coconutsThisMonth = completed
      .filter((s) => s.collection_date >= monthStart)
      .reduce((acc, s) => acc + s.coconut_count, 0);
    const totalCoconutsAllTime = completed.reduce((acc, s) => acc + s.coconut_count, 0);
    const totalPaymentAmount = roundInr(completed.reduce((acc, s) => acc + s.total_amount, 0));
    const totalPaidAmount = roundInr(completed.reduce((acc, s) => acc + s.paid_amount, 0));
    const pendingPayments = roundInr(completed.reduce((acc, s) => acc + s.outstanding_amount, 0));

    const activeRaw = db.sessions
      .slice()
      .reverse()
      .find((s) => s.broker_id === brokerId && s.session_status === 'In Progress');

    const dailyMap = new Map<string, { coconuts: number; value: number }>();
    for (const s of completed) {
      const cur = dailyMap.get(s.collection_date) ?? { coconuts: 0, value: 0 };
      cur.coconuts += s.coconut_count;
      cur.value = roundInr(cur.value + s.total_amount);
      dailyMap.set(s.collection_date, cur);
    }

    const dailySeries = [];
    for (let i = -13; i <= 0; i++) {
      const iso = getDateOffsetIso(i);
      const found = dailyMap.get(iso);
      dailySeries.push({
        date: iso,
        label: iso.slice(5),
        coconuts: found?.coconuts ?? 0,
        value: found?.value ?? 0,
      });
    }

    const weeklyMap = new Map<string, { coconuts: number; value: number }>();
    const weekStart = getDateOffsetIso(-56);
    for (const s of completed) {
      if (s.collection_date < weekStart) continue;
      const wk = getIsoWeekKey(s.collection_date);
      const cur = weeklyMap.get(wk) ?? { coconuts: 0, value: 0 };
      cur.coconuts += s.coconut_count;
      cur.value = roundInr(cur.value + s.total_amount);
      weeklyMap.set(wk, cur);
    }
    const weeklySeries = Array.from(weeklyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([label, v]) => ({ label, coconuts: v.coconuts, value: v.value }));

    const monthlyMap = new Map<string, { coconuts: number; value: number }>();
    for (const s of completed) {
      const mk = s.collection_date.slice(0, 7);
      const cur = monthlyMap.get(mk) ?? { coconuts: 0, value: 0 };
      cur.coconuts += s.coconut_count;
      cur.value = roundInr(cur.value + s.total_amount);
      monthlyMap.set(mk, cur);
    }
    const monthlySeries = Array.from(monthlyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-12)
      .map(([label, v]) => ({ label, coconuts: v.coconuts, value: v.value }));

    const topFarmers = farmers
      .map((f) => {
        const enriched = enrichFarmer(db, f);
        return {
          id: f.id,
          farmer_code: f.farmer_code,
          farmer_name: f.farmer_name,
          village: f.village,
          is_demo: f.is_demo,
          sessions_count: enriched.session_count ?? 0,
          total_coconuts: enriched.total_coconuts ?? 0,
          total_amount: enriched.total_amount ?? 0,
          outstanding_amount: enriched.outstanding_amount ?? 0,
        };
      })
      .sort((a, b) => b.total_coconuts - a.total_coconuts || a.id - b.id)
      .slice(0, 6);

    const recentSessions = brokerSessions
      .slice()
      .sort((a, b) => b.collection_date.localeCompare(a.collection_date) || b.id - a.id)
      .slice(0, 8)
      .map((s) => enrichSession(db, s));

    const dashboard: DashboardData = {
      hasDemoData,
      summary: {
        totalFarmers: farmers.length,
        demoFarmers: farmers.filter((f) => f.is_demo === 1).length,
        coconutsToday,
        coconutsThisMonth,
        totalCoconutsAllTime,
        totalPaymentAmount,
        totalPaidAmount,
        pendingPayments,
        completedSessions: completed.length,
      },
      activeSession: activeRaw ? enrichSession(db, activeRaw) : null,
      charts: {
        daily: dailySeries,
        weekly: weeklySeries,
        monthly: monthlySeries,
      },
      topFarmers,
      recentSessions,
    };

    return dashboard;
  }

  // =========================================================================
  // FARMER MANAGEMENT
  // =========================================================================

  if (pathname === '/api/farmers' && method === 'GET') {
    const q = (query.get('q') || '').trim().toLowerCase();
    const district = (query.get('district') || '').trim();
    const balance = (query.get('balance') || 'all').trim();

    let list = db.farmers
      .filter((f) => f.broker_id === brokerId)
      .sort((a, b) => b.id - a.id)
      .map((f) => enrichFarmer(db, f));

    if (q) {
      list = list.filter((f) =>
        `${f.farmer_code} ${f.farmer_name} ${f.mobile} ${f.village} ${f.district} ${f.farm_name}`
          .toLowerCase()
          .includes(q),
      );
    }
    if (district && district !== 'all') {
      list = list.filter((f) => f.district.toLowerCase() === district.toLowerCase());
    }
    if (balance === 'pending') {
      list = list.filter((f) => (f.outstanding_amount ?? 0) > 0);
    } else if (balance === 'settled') {
      list = list.filter((f) => (f.outstanding_amount ?? 0) <= 0);
    }

    return { farmers: list };
  }

  if (pathname === '/api/farmers' && method === 'POST') {
    const farmerName = String(body.farmer_name ?? '').trim();
    const mobile = String(body.mobile ?? '').trim();
    const village = String(body.village ?? '').trim();
    const district = String(body.district ?? '').trim();
    const rate = Number(body.rate_per_coconut);

    if (farmerName.length < 2) throw createHttpError(400, 'Farmer name is required.');
    if (!/^[0-9+\-\s]{8,16}$/.test(mobile)) throw createHttpError(400, 'Enter a valid mobile number.');
    if (village.length < 2 || district.length < 2) throw createHttpError(400, 'Village and district are required.');
    if (!Number.isFinite(rate) || rate <= 0) throw createHttpError(400, 'Rate must be greater than ₹0.');

    const farmer: Farmer = {
      id: db.nextId.farmers++,
      broker_id: brokerId,
      farmer_code: generateNextFarmerCode(db, brokerId),
      farmer_name: farmerName,
      mobile,
      village,
      district,
      address: String(body.address ?? '').trim(),
      farm_name: String(body.farm_name ?? '').trim(),
      rate_per_coconut: roundInr(rate),
      notes: String(body.notes ?? '').trim(),
      is_demo: 0,
      registration_date:
        typeof body.registration_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.registration_date)
          ? body.registration_date
          : getTodayIso(),
      created_at: nowTimestamp(),
      updated_at: nowTimestamp(),
    };
    db.farmers.push(farmer);
    saveDb(db);
    return { farmer };
  }

  const farmerIdMatch = /^\/api\/farmers\/(\d+)$/.exec(pathname);
  if (farmerIdMatch) {
    const farmerId = Number(farmerIdMatch[1]);
    const farmer = db.farmers.find((f) => f.id === farmerId && f.broker_id === brokerId);
    if (!farmer) throw createHttpError(404, 'Farmer not found.');

    if (method === 'GET') {
      const sessions = db.sessions
        .filter((s) => s.farmer_id === farmerId && s.broker_id === brokerId)
        .sort((a, b) => b.collection_date.localeCompare(a.collection_date) || b.id - a.id);
      const payments = db.payments
        .filter((p) => p.farmer_id === farmerId && p.broker_id === brokerId)
        .sort((a, b) => b.payment_date.localeCompare(a.payment_date) || b.id - a.id)
        .map((p) => ({
          ...p,
          session_code: db.sessions.find((s) => s.id === p.session_id)?.session_code ?? '',
        }));
      return { farmer: enrichFarmer(db, farmer), sessions, payments };
    }

    if (method === 'PUT') {
      const farmerName = String(body.farmer_name ?? '').trim();
      const mobile = String(body.mobile ?? '').trim();
      const village = String(body.village ?? '').trim();
      const district = String(body.district ?? '').trim();
      const rate = Number(body.rate_per_coconut);
      if (farmerName.length < 2 || !/^[0-9+\-\s]{8,16}$/.test(mobile) || !Number.isFinite(rate) || rate <= 0) {
        throw createHttpError(400, 'Enter valid farmer details.');
      }
      // Business Rule #6: Updating farmer rate NEVER modifies historical harvesting_sessions!
      farmer.farmer_name = farmerName;
      farmer.mobile = mobile;
      farmer.village = village;
      farmer.district = district;
      farmer.address = String(body.address ?? '').trim();
      farmer.farm_name = String(body.farm_name ?? '').trim();
      farmer.rate_per_coconut = roundInr(rate);
      farmer.notes = String(body.notes ?? '').trim();
      if (typeof body.registration_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.registration_date)) {
        farmer.registration_date = body.registration_date;
      }
      farmer.updated_at = nowTimestamp();
      saveDb(db);
      return { farmer };
    }

    if (method === 'DELETE') {
      const sessionIds = new Set(
        db.sessions.filter((s) => s.farmer_id === farmerId && s.broker_id === brokerId).map((s) => s.id),
      );
      db.farmers = db.farmers.filter((f) => !(f.id === farmerId && f.broker_id === brokerId));
      db.sessions = db.sessions.filter((s) => !sessionIds.has(s.id));
      db.payments = db.payments.filter((p) => !sessionIds.has(p.session_id));
      db.countLogs = db.countLogs.filter((c) => !sessionIds.has(c.session_id));
      saveDb(db);
      return { ok: true };
    }
  }

  // =========================================================================
  // HARVESTING SESSIONS
  // =========================================================================

  if (pathname === '/api/sessions' && method === 'GET') {
    const range = query.get('range') || 'all';
    const from = query.get('from') || '';
    const to = query.get('to') || '';
    const farmerIdFilter = query.get('farmerId') ? Number(query.get('farmerId')) : null;
    const paymentStatus = query.get('paymentStatus') || 'all';
    const sessionStatus = query.get('sessionStatus') || 'all';
    const q = (query.get('q') || '').trim().toLowerCase();

    const today = getTodayIso();
    let list = db.sessions.filter((s) => s.broker_id === brokerId);

    if (range === 'today') list = list.filter((s) => s.collection_date === today);
    else if (range === 'yesterday') list = list.filter((s) => s.collection_date === getDateOffsetIso(-1));
    else if (range === 'week') list = list.filter((s) => s.collection_date >= getDateOffsetIso(-6));
    else if (range === 'month') list = list.filter((s) => s.collection_date >= `${today.slice(0, 7)}-01`);
    else if (range === 'custom') {
      if (from) list = list.filter((s) => s.collection_date >= from);
      if (to) list = list.filter((s) => s.collection_date <= to);
    }

    if (farmerIdFilter) list = list.filter((s) => s.farmer_id === farmerIdFilter);
    if (paymentStatus !== 'all') list = list.filter((s) => s.payment_status === paymentStatus);
    if (sessionStatus !== 'all') list = list.filter((s) => s.session_status === sessionStatus);

    let enriched = list
      .sort((a, b) => b.collection_date.localeCompare(a.collection_date) || b.id - a.id)
      .map((s) => enrichSession(db, s));

    if (q) {
      enriched = enriched.filter((s) =>
        `${s.session_code} ${s.receipt_number ?? ''} ${s.farmer_name ?? ''} ${s.farmer_code ?? ''} ${s.mobile ?? ''} ${s.village ?? ''}`
          .toLowerCase()
          .includes(q),
      );
    }

    return { sessions: enriched };
  }

  if (pathname === '/api/sessions' && method === 'POST') {
    const farmerId = Number(body.farmer_id);
    const farmer = db.farmers.find((f) => f.id === farmerId && f.broker_id === brokerId);
    if (!farmer) throw createHttpError(404, 'Selected farmer not found in your account.');

    const existingActive = db.sessions.find(
      (s) => s.broker_id === brokerId && s.session_status === 'In Progress',
    );
    if (existingActive) {
      const f = db.farmers.find((x) => x.id === existingActive.farmer_id);
      throw createHttpError(
        409,
        `An active session (${existingActive.session_code}) is already running for ${f?.farmer_name ?? 'a farmer'}. Complete or cancel it first.`,
      );
    }

    const dateIso =
      typeof body.collection_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.collection_date)
        ? body.collection_date
        : getTodayIso();

    const session: HarvestingSession = {
      id: db.nextId.sessions++,
      broker_id: brokerId,
      farmer_id: farmer.id,
      session_code: generateSessionCode(db),
      receipt_number: null,
      collection_date: dateIso,
      coconut_count: 0,
      ai_estimated_count: 0,
      manually_corrected: 0,
      rate_per_coconut: roundInr(farmer.rate_per_coconut),
      total_amount: 0,
      paid_amount: 0,
      outstanding_amount: 0,
      payment_status: 'Pending',
      session_status: 'In Progress',
      is_demo: body.is_demo || farmer.is_demo === 1 ? 1 : 0,
      created_at: nowTimestamp(),
      completed_at: null,
    };

    db.sessions.push(session);
    saveDb(db);
    return { session: enrichSession(db, session) };
  }

  const sessionDetailMatch = /^\/api\/sessions\/(\d+)$/.exec(pathname);
  if (sessionDetailMatch && method === 'GET') {
    const sessionId = Number(sessionDetailMatch[1]);
    const session = db.sessions.find((s) => s.id === sessionId && s.broker_id === brokerId);
    if (!session) throw createHttpError(404, 'Harvesting session not found.');
    const countLogs = db.countLogs
      .filter((c) => c.session_id === sessionId)
      .sort((a, b) => b.id - a.id);
    const payments = db.payments
      .filter((p) => p.session_id === sessionId && p.broker_id === brokerId)
      .sort((a, b) => b.payment_date.localeCompare(a.payment_date) || b.id - a.id);
    return { session: enrichSession(db, session), countLogs, payments };
  }

  const sessionCountMatch = /^\/api\/sessions\/(\d+)\/count$/.exec(pathname);
  if (sessionCountMatch && method === 'PATCH') {
    const sessionId = Number(sessionCountMatch[1]);
    const session = db.sessions.find((s) => s.id === sessionId && s.broker_id === brokerId);
    if (!session) throw createHttpError(404, 'Harvesting session not found.');
    if (session.session_status !== 'In Progress') {
      throw createHttpError(409, 'Completed or cancelled sessions cannot be overwritten.');
    }

    const nextCount = Math.max(0, Math.round(Number(body.coconut_count) || 0));
    const aiEst =
      body.ai_estimated_count !== undefined
        ? Math.max(0, Math.round(Number(body.ai_estimated_count) || 0))
        : session.ai_estimated_count;
    const manuallyCorrected =
      body.manually_corrected !== undefined
        ? body.manually_corrected
          ? 1
          : 0
        : session.manually_corrected;

    session.coconut_count = nextCount;
    session.ai_estimated_count = aiEst;
    session.manually_corrected = manuallyCorrected;
    session.total_amount = roundInr(nextCount * session.rate_per_coconut);
    session.outstanding_amount = session.total_amount;

    db.countLogs.push({
      id: db.nextId.countLogs++,
      session_id: sessionId,
      detection_source: (body.detection_source as CountLog['detection_source']) || 'manual',
      detected_count: aiEst || nextCount,
      confirmed_count: nextCount,
      confidence: String(body.confidence ?? ''),
      correction_reason: String(body.correction_reason ?? ''),
      created_at: nowTimestamp(),
    });

    saveDb(db);
    return { session: enrichSession(db, session) };
  }

  const sessionCompleteMatch = /^\/api\/sessions\/(\d+)\/complete$/.exec(pathname);
  if (sessionCompleteMatch && method === 'POST') {
    const sessionId = Number(sessionCompleteMatch[1]);
    const session = db.sessions.find((s) => s.id === sessionId && s.broker_id === brokerId);
    if (!session) throw createHttpError(404, 'Harvesting session not found.');
    if (session.session_status === 'Completed') {
      throw createHttpError(409, 'This session has already been completed and permanently saved.');
    }
    if (session.session_status === 'Cancelled') {
      throw createHttpError(409, 'This session was cancelled and cannot be completed.');
    }

    const confirmedCount = Math.round(Number(body.confirmed_count) || 0);
    if (confirmedCount < 1) {
      throw createHttpError(400, 'Confirmed coconut count must be at least 1.');
    }

    const aiEst =
      body.ai_estimated_count !== undefined
        ? Math.max(0, Math.round(Number(body.ai_estimated_count) || 0))
        : session.ai_estimated_count;
    const totalAmount = roundInr(confirmedCount * session.rate_per_coconut);
    const outstandingAmount = roundInr(Math.max(0, totalAmount - session.paid_amount));

    session.coconut_count = confirmedCount;
    session.ai_estimated_count = aiEst;
    session.manually_corrected =
      body.manually_corrected || (aiEst > 0 && aiEst !== confirmedCount) ? 1 : 0;
    session.total_amount = totalAmount;
    session.outstanding_amount = outstandingAmount;
    session.payment_status = computePaymentStatus(totalAmount, session.paid_amount);
    session.session_status = 'Completed';
    session.receipt_number = generateReceiptNumber(db);
    session.completed_at = nowTimestamp();

    db.countLogs.push({
      id: db.nextId.countLogs++,
      session_id: sessionId,
      detection_source: (body.detection_source as CountLog['detection_source']) || 'manual',
      detected_count: aiEst || confirmedCount,
      confirmed_count: confirmedCount,
      confidence: '',
      correction_reason: String(body.correction_reason ?? 'Session completed and confirmed'),
      created_at: nowTimestamp(),
    });

    saveDb(db);
    return { session: enrichSession(db, session) };
  }

  const sessionCancelMatch = /^\/api\/sessions\/(\d+)\/cancel$/.exec(pathname);
  if (sessionCancelMatch && method === 'POST') {
    const sessionId = Number(sessionCancelMatch[1]);
    const session = db.sessions.find((s) => s.id === sessionId && s.broker_id === brokerId);
    if (!session) throw createHttpError(404, 'Session not found.');
    if (session.session_status !== 'In Progress') {
      throw createHttpError(409, 'Only an active (In Progress) session can be cancelled.');
    }
    session.session_status = 'Cancelled';
    saveDb(db);
    return { ok: true };
  }

  const sessionCorrectMatch = /^\/api\/sessions\/(\d+)\/correct$/.exec(pathname);
  if (sessionCorrectMatch && method === 'POST') {
    const sessionId = Number(sessionCorrectMatch[1]);
    const session = db.sessions.find((s) => s.id === sessionId && s.broker_id === brokerId);
    if (!session) throw createHttpError(404, 'Session not found.');
    if (session.session_status !== 'Completed') {
      throw createHttpError(409, 'Only completed sessions require an audit correction.');
    }

    const newCount = Math.round(Number(body.new_count) || 0);
    const reason = String(body.reason ?? '').trim();
    if (newCount < 1) throw createHttpError(400, 'Corrected quantity must be at least 1.');
    if (reason.length < 5) throw createHttpError(400, 'Please enter a brief audit reason (min 5 characters).');

    const prevCount = session.coconut_count;
    const newTotal = roundInr(newCount * session.rate_per_coconut);
    const newOutstanding = roundInr(Math.max(0, newTotal - session.paid_amount));

    session.coconut_count = newCount;
    session.manually_corrected = 1;
    session.total_amount = newTotal;
    session.outstanding_amount = newOutstanding;
    session.payment_status = computePaymentStatus(newTotal, session.paid_amount);

    db.countLogs.push({
      id: db.nextId.countLogs++,
      session_id: sessionId,
      detection_source: 'post_completion_correction',
      detected_count: prevCount,
      confirmed_count: newCount,
      confidence: '',
      correction_reason: reason,
      created_at: nowTimestamp(),
    });

    saveDb(db);
    return { session: enrichSession(db, session) };
  }

  // =========================================================================
  // PAYMENTS
  // =========================================================================

  if (pathname === '/api/payments' && method === 'GET') {
    const list = db.payments
      .filter((p) => p.broker_id === brokerId)
      .sort((a, b) => b.payment_date.localeCompare(a.payment_date) || b.id - a.id)
      .map((p) => {
        const s = db.sessions.find((x) => x.id === p.session_id);
        const f = db.farmers.find((x) => x.id === p.farmer_id);
        return {
          ...p,
          session_code: s?.session_code ?? '',
          receipt_number: s?.receipt_number ?? null,
          farmer_name: f?.farmer_name ?? '',
          farmer_code: f?.farmer_code ?? '',
          mobile: f?.mobile ?? '',
        };
      });
    return { payments: list };
  }

  if (pathname === '/api/payments' && method === 'POST') {
    const sessionId = Number(body.session_id);
    const amount = roundInr(Number(body.amount));
    const paymentMethod = body.payment_method as PaymentRecord['payment_method'];
    const isAdjustment = Boolean(body.is_adjustment);
    const notes = String(body.notes ?? '').trim();

    if (!Number.isFinite(amount) || amount <= 0) {
      throw createHttpError(400, 'Payment amount must be greater than ₹0.');
    }

    const session = db.sessions.find((s) => s.id === sessionId && s.broker_id === brokerId);
    if (!session) throw createHttpError(404, 'Harvesting session not found.');
    if (session.session_status !== 'Completed') {
      throw createHttpError(409, 'Payments can only be recorded for completed harvesting sessions.');
    }

    if (amount > session.outstanding_amount + 0.001 && !isAdjustment) {
      throw createHttpError(
        400,
        `Payment exceeds the outstanding balance of ₹${session.outstanding_amount}. Enable Authorized Adjustment with a note to record an over-adjustment.`,
      );
    }
    if (isAdjustment && notes.length < 4) {
      throw createHttpError(400, 'Please include an authorization note for payment adjustments exceeding balance.');
    }

    const payment: PaymentRecord = {
      id: db.nextId.payments++,
      broker_id: brokerId,
      farmer_id: session.farmer_id,
      session_id: session.id,
      amount,
      payment_method: paymentMethod || 'Cash',
      payment_date:
        typeof body.payment_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.payment_date)
          ? body.payment_date
          : getTodayIso(),
      reference_number: String(body.reference_number ?? '').trim(),
      notes,
      is_adjustment: isAdjustment ? 1 : 0,
      created_at: nowTimestamp(),
    };
    db.payments.push(payment);

    const newPaid = roundInr(session.paid_amount + amount);
    const newOutstanding = roundInr(Math.max(0, session.total_amount - newPaid));
    session.paid_amount = newPaid;
    session.outstanding_amount = newOutstanding;
    session.payment_status = computePaymentStatus(session.total_amount, newPaid);

    saveDb(db);
    return { payment, session: enrichSession(db, session) };
  }

  // =========================================================================
  // CLIENT-SIDE AI / COMPUTER VISION COCONUT COUNTING
  // =========================================================================

  if (pathname === '/api/ai/count-coconuts' && method === 'POST') {
    const imageBase64 = String(body.imageBase64 ?? '');
    if (imageBase64.length < 50) {
      throw createHttpError(400, 'Valid image is required.');
    }
    const result: CoconutAnalysisResult = await analyzeCoconutImageClientSide(imageBase64);
    return result;
  }

  // =========================================================================
  // REPORTS & ANALYTICS
  // =========================================================================

  if (pathname === '/api/reports' && method === 'GET') {
    const from = query.get('from') || '';
    const to = query.get('to') || '';
    const includeDemo = query.get('includeDemo') !== 'false';

    const completed = db.sessions.filter((s) => {
      if (s.broker_id !== brokerId || s.session_status !== 'Completed') return false;
      if (!includeDemo && s.is_demo === 1) return false;
      if (from && s.collection_date < from) return false;
      if (to && s.collection_date > to) return false;
      return true;
    });

    const aggregateBy = (keyFn: (s: HarvestingSession) => string) => {
      const map = new Map<string, { period: string; sessions: number; coconuts: number; value: number; paid: number }>();
      for (const s of completed) {
        const k = keyFn(s);
        const cur = map.get(k) ?? { period: k, sessions: 0, coconuts: 0, value: 0, paid: 0 };
        cur.sessions += 1;
        cur.coconuts += s.coconut_count;
        cur.value = roundInr(cur.value + s.total_amount);
        cur.paid = roundInr(cur.paid + s.paid_amount);
        map.set(k, cur);
      }
      return Array.from(map.values()).sort((a, b) => a.period.localeCompare(b.period));
    };

    const farmerMap = new Map<number, ReportData['farmerReport'][number]>();
    for (const s of completed) {
      const f = db.farmers.find((x) => x.id === s.farmer_id);
      if (!f) continue;
      const cur = farmerMap.get(f.id) ?? {
        id: f.id,
        farmer_code: f.farmer_code,
        farmer_name: f.farmer_name,
        mobile: f.mobile,
        village: f.village,
        district: f.district,
        current_rate: f.rate_per_coconut,
        is_demo: f.is_demo,
        sessions: 0,
        total_coconuts: 0,
        total_value: 0,
        total_paid: 0,
        outstanding_balance: 0,
      };
      cur.sessions += 1;
      cur.total_coconuts += s.coconut_count;
      cur.total_value = roundInr(cur.total_value + s.total_amount);
      cur.total_paid = roundInr(cur.total_paid + s.paid_amount);
      cur.outstanding_balance = roundInr(cur.outstanding_balance + s.outstanding_amount);
      farmerMap.set(f.id, cur);
    }

    const report: ReportData = {
      totals: {
        totalSessions: completed.length,
        totalCoconuts: completed.reduce((acc, s) => acc + s.coconut_count, 0),
        totalCollectionValue: roundInr(completed.reduce((acc, s) => acc + s.total_amount, 0)),
        totalReceived: roundInr(completed.reduce((acc, s) => acc + s.paid_amount, 0)),
        totalOutstanding: roundInr(completed.reduce((acc, s) => acc + s.outstanding_amount, 0)),
      },
      daily: aggregateBy((s) => s.collection_date),
      weekly: aggregateBy((s) => getIsoWeekKey(s.collection_date)),
      monthly: aggregateBy((s) => s.collection_date.slice(0, 7)),
      farmerReport: Array.from(farmerMap.values()).sort((a, b) => b.total_coconuts - a.total_coconuts),
    };

    return report;
  }

  // =========================================================================
  // DEMO MODE SEED & CLEAR
  // =========================================================================

  if (pathname === '/api/demo/seed' && method === 'POST') {
    const already = db.farmers.some((f) => f.broker_id === brokerId && f.is_demo === 1);
    if (already) {
      return { message: 'Sample demo data is already loaded.', seeded: false };
    }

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

    const insertedIds: number[] = [];
    for (const sf of sampleFarmers) {
      const f: Farmer = {
        id: db.nextId.farmers++,
        broker_id: brokerId,
        farmer_code: generateNextFarmerCode(db, brokerId),
        farmer_name: sf.name,
        mobile: sf.mobile,
        village: sf.village,
        district: sf.district,
        address: sf.address,
        farm_name: sf.farm_name,
        rate_per_coconut: sf.rate,
        notes: sf.notes,
        is_demo: 1,
        registration_date: getDateOffsetIso(-20),
        created_at: nowTimestamp(),
        updated_at: nowTimestamp(),
      };
      db.farmers.push(f);
      insertedIds.push(f.id);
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
      const fId = insertedIds[ss.farmerIdx];
      const dateIso = getDateOffsetIso(-ss.daysAgo);
      const total = roundInr(ss.count * ss.rate);
      const outstanding = roundInr(Math.max(0, total - ss.paid));
      const sess: HarvestingSession = {
        id: db.nextId.sessions++,
        broker_id: brokerId,
        farmer_id: fId,
        session_code: generateSessionCode(db),
        receipt_number: generateReceiptNumber(db),
        collection_date: dateIso,
        coconut_count: ss.count,
        ai_estimated_count: ss.count,
        manually_corrected: 0,
        rate_per_coconut: ss.rate,
        total_amount: total,
        paid_amount: ss.paid,
        outstanding_amount: outstanding,
        payment_status: computePaymentStatus(total, ss.paid),
        session_status: 'Completed',
        is_demo: 1,
        created_at: nowTimestamp(),
        completed_at: nowTimestamp(),
      };
      db.sessions.push(sess);

      db.countLogs.push({
        id: db.nextId.countLogs++,
        session_id: sess.id,
        detection_source: 'demo_counter',
        detected_count: ss.count,
        confirmed_count: ss.count,
        confidence: 'demo',
        correction_reason: 'Sample demo harvest record',
        created_at: nowTimestamp(),
      });

      if (ss.paid > 0) {
        db.payments.push({
          id: db.nextId.payments++,
          broker_id: brokerId,
          farmer_id: fId,
          session_id: sess.id,
          amount: ss.paid,
          payment_method: ss.method,
          payment_date: dateIso,
          reference_number: `DEMO-REF-${sess.id}`,
          notes: 'Sample demo payment',
          is_adjustment: 0,
          created_at: nowTimestamp(),
        });
      }
    }

    saveDb(db);
    return { message: 'Sample demo farmers and harvest sessions loaded.', seeded: true };
  }

  if (pathname === '/api/demo/clear' && method === 'DELETE') {
    const demoSessionIds = new Set(
      db.sessions.filter((s) => s.broker_id === brokerId && s.is_demo === 1).map((s) => s.id),
    );
    db.sessions = db.sessions.filter((s) => !demoSessionIds.has(s.id));
    db.payments = db.payments.filter((p) => !demoSessionIds.has(p.session_id));
    db.countLogs = db.countLogs.filter((c) => !demoSessionIds.has(c.session_id));
    db.farmers = db.farmers.filter((f) => !(f.broker_id === brokerId && f.is_demo === 1));
    saveDb(db);
    return { message: 'All sample demo records have been removed.' };
  }

  // =========================================================================
  // SETTINGS, DEVICE KEY & EXPORT
  // =========================================================================

  if (pathname === '/api/settings/device-key' && method === 'POST') {
    const rawKey = `cc_dev_${randomHex(24)}`;
    user.device_api_key_hash = await sha256Hex(rawKey);
    user.device_api_key_prefix = rawKey.slice(0, 14);
    saveDb(db);
    return {
      apiKey: rawKey,
      prefix: user.device_api_key_prefix,
      message: 'Store this device API key securely on your Raspberry Pi / edge controller.',
    };
  }

  if (pathname === '/api/iot/events' && method === 'GET') {
    const events = db.deviceEvents
      .filter((e) => e.broker_id === brokerId)
      .sort((a, b) => b.id - a.id)
      .slice(0, 25)
      .map((e) => {
        const f = e.farmer_id ? db.farmers.find((x) => x.id === e.farmer_id) : null;
        const s = e.session_id ? db.sessions.find((x) => x.id === e.session_id) : null;
        return {
          ...e,
          farmer_name: f?.farmer_name ?? null,
          farmer_code: f?.farmer_code ?? null,
          session_code: s?.session_code ?? null,
        };
      });
    return { events };
  }

  if (pathname === '/api/settings/export' && method === 'GET') {
    return {
      exportedAt: new Date().toISOString(),
      broker: toPublicUser(user),
      farmers: db.farmers.filter((f) => f.broker_id === brokerId),
      harvesting_sessions: db.sessions.filter((s) => s.broker_id === brokerId),
      payments: db.payments.filter((p) => p.broker_id === brokerId),
    };
  }

  throw createHttpError(404, `Endpoint not found: ${pathname}`);
}
