import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AccountStatus,
  AdminDashboardData,
  AlertRecord,
  AuditLogRecord,
  BrokerRecord,
  CountLog,
  DashboardData,
  DeviceEvent,
  Farm,
  Farmer,
  HarvestingSession,
  HarvestRecordItem,
  MediaFileRecord,
  PaymentRecord,
  ReportData,
  User,
  UserRole,
} from '../src/types/index.ts';
import { bucketForCategory, getServerConfig } from './config.ts';

const DATA_DIR = process.env.VERCEL
  ? path.join('/tmp', 'cocopulse-data')
  : path.resolve(process.cwd(), 'data');
const STORE_FILE = path.join(DATA_DIR, 'cocopulse-server-store.json');
const STORAGE_ROOT = path.join(DATA_DIR, 'storage');

const TOKEN_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface StoredUser extends User {
  password_hash: string;
  device_api_key_hash: string | null;
  reset_code: string | null;
  reset_code_expires: string | null;
  broker_code: string;
}

interface StoredReceipt {
  id: string;
  receipt_number: string;
  broker_id: string;
  farmer_id: string;
  session_id: string;
  total_amount: number;
  paid_amount: number;
  outstanding_amount: number;
  pdf_storage_bucket: string;
  pdf_storage_path: string | null;
  generated_at: string;
}

interface PlatformSettings {
  project_name: string;
  default_coconut_rate: number;
  currency: string;
  alerts_enabled: boolean;
  updated_at: string;
}

interface LocalServerDB {
  users: StoredUser[];
  farmers: Farmer[];
  farms: Farm[];
  sessions: HarvestingSession[];
  harvestRecords: HarvestRecordItem[];
  countLogs: CountLog[];
  payments: (PaymentRecord & { idempotency_key?: string | null })[];
  receipts: StoredReceipt[];
  mediaFiles: MediaFileRecord[];
  alerts: AlertRecord[];
  auditLogs: AuditLogRecord[];
  deviceEvents: DeviceEvent[];
  platformSettings: PlatformSettings;
  reportsExportedCount: number;
}

function emptyDb(): LocalServerDB {
  return {
    users: [],
    farmers: [],
    farms: [],
    sessions: [],
    harvestRecords: [],
    countLogs: [],
    payments: [],
    receipts: [],
    mediaFiles: [],
    alerts: [],
    auditLogs: [],
    deviceEvents: [],
    platformSettings: {
      project_name: 'COCOPULSE',
      default_coconut_rate: 15,
      currency: 'INR',
      alerts_enabled: true,
      updated_at: new Date().toISOString(),
    },
    reportsExportedCount: 0,
  };
}

let cachedDb: LocalServerDB | null = null;

function ensureDirs(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(STORAGE_ROOT, { recursive: true });
}

function loadDb(): LocalServerDB {
  if (cachedDb) return cachedDb;
  ensureDirs();
  if (fs.existsSync(STORE_FILE)) {
    try {
      const raw = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8')) as Partial<LocalServerDB>;
      cachedDb = { ...emptyDb(), ...raw };
      return cachedDb;
    } catch {
      cachedDb = emptyDb();
      return cachedDb;
    }
  }
  cachedDb = emptyDb();
  saveDb(cachedDb);
  return cachedDb;
}

function saveDb(db: LocalServerDB): void {
  ensureDirs();
  cachedDb = db;
  const tmp = `${STORE_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmp, STORE_FILE);
}

export function resetFallbackStoreForTests(): void {
  cachedDb = emptyDb();
  saveDb(cachedDb);
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function nowIso(): string {
  return new Date().toISOString();
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function signSessionToken(userId: string, role: UserRole): string {
  const payload = Buffer.from(
    JSON.stringify({ sub: userId, role, exp: Date.now() + 7 * 24 * 3600 * 1000 }),
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string): { sub: string; role: UserRole } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: string;
      role?: UserRole;
      exp?: number;
    };
    if (!parsed.sub || !parsed.exp || parsed.exp < Date.now()) return null;
    return { sub: parsed.sub, role: parsed.role === 'super_admin' ? 'super_admin' : 'broker' };
  } catch {
    return null;
  }
}

export function signMediaDownloadToken(mediaId: string, userId: string): string {
  const payload = Buffer.from(
    JSON.stringify({ mid: mediaId, uid: userId, exp: Date.now() + 5 * 60 * 1000 }),
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(`media:${payload}`).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyMediaDownloadToken(token: string): { mid: string; uid: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(`media:${payload}`)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      mid?: string;
      uid?: string;
      exp?: number;
    };
    if (!parsed.mid || !parsed.uid || !parsed.exp || parsed.exp < Date.now()) return null;
    return { mid: parsed.mid, uid: parsed.uid };
  } catch {
    return null;
  }
}

function sanitizeUser(u: StoredUser): User {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    account_status: u.account_status,
    business_name: u.business_name,
    mobile: u.mobile,
    address: u.address || '',
    currency: u.currency,
    default_rate: u.default_rate,
    language: u.language,
    theme: u.theme,
    device_api_key_prefix: u.device_api_key_prefix,
    created_at: u.created_at,
  };
}

function sha256Hex(val: string): string {
  return crypto.createHash('sha256').update(val).digest('hex');
}

function addAudit(
  db: LocalServerDB,
  user: Pick<User, 'id' | 'role'> | null,
  brokerId: string | null,
  action: string,
  entityType: string,
  entityId: string,
  description: string,
  metadata: Record<string, unknown> = {},
): void {
  db.auditLogs.unshift({
    id: crypto.randomUUID(),
    user_id: user?.id || null,
    user_role: user?.role || 'system',
    broker_id: brokerId,
    action,
    entity_type: entityType,
    entity_id: entityId,
    description,
    metadata,
    created_at: nowIso(),
  });
  if (db.auditLogs.length > 2000) db.auditLogs.length = 2000;
}

function addAlert(
  db: LocalServerDB,
  alert: Omit<AlertRecord, 'id' | 'status' | 'resolved_by' | 'resolved_at' | 'created_at'>,
): AlertRecord {
  const row: AlertRecord = {
    id: crypto.randomUUID(),
    ...alert,
    status: 'open',
    resolved_by: null,
    resolved_at: null,
    created_at: nowIso(),
  };
  db.alerts.unshift(row);
  return row;
}

function computeDateRange(range: string, customFrom?: string, customTo?: string): { from: string; to: string } {
  const now = new Date();
  const to = customTo || now.toISOString().slice(0, 10);
  const d = new Date(now);
  switch (range) {
    case 'today':
      return { from: to, to };
    case 'yesterday': {
      d.setDate(d.getDate() - 1);
      const y = d.toISOString().slice(0, 10);
      return { from: y, to: y };
    }
    case 'last_7_days':
      d.setDate(d.getDate() - 6);
      return { from: d.toISOString().slice(0, 10), to };
    case 'last_30_days':
      d.setDate(d.getDate() - 29);
      return { from: d.toISOString().slice(0, 10), to };
    case 'this_month':
      return { from: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`, to };
    case 'this_year':
      return { from: `${now.getFullYear()}-01-01`, to };
    case 'custom':
      return { from: customFrom || '2020-01-01', to };
    default:
      return { from: '2020-01-01', to };
  }
}

function enrichSession(db: LocalServerDB, s: HarvestingSession): HarvestingSession {
  const farmer = db.farmers.find((f) => f.id === s.farmer_id);
  const farm = s.farm_id ? db.farms.find((fm) => fm.id === s.farm_id) : null;
  const broker = db.users.find((u) => u.id === s.broker_id);
  return {
    ...s,
    broker_name: broker?.name || 'Broker',
    farmer_name: farmer?.farmer_name || s.farmer_name || 'Unknown Farmer',
    farmer_code: farmer?.farmer_code || s.farmer_code || '',
    mobile: farmer?.mobile || '',
    village: farmer?.village || '',
    district: farmer?.district || '',
    address: farmer?.address || '',
    farm_name: farm?.farm_name || farmer?.farm_name || '',
    farm_code: farm?.farm_code || '',
  };
}

function enrichFarmer(db: LocalServerDB, f: Farmer): Farmer {
  const broker = db.users.find((u) => u.id === f.broker_id);
  const fFarms = db.farms.filter((fm) => fm.farmer_id === f.id);
  const completed = db.sessions.filter(
    (s) => s.farmer_id === f.id && s.session_status === 'Completed',
  );
  return {
    ...f,
    broker_name: broker?.name || 'Broker',
    farm_count: fFarms.length,
    session_count: completed.length,
    total_coconuts: completed.reduce((sum, s) => sum + s.coconut_count, 0),
    total_amount: round2(completed.reduce((sum, s) => sum + s.total_amount, 0)),
    total_paid: round2(completed.reduce((sum, s) => sum + s.paid_amount, 0)),
    outstanding_amount: round2(completed.reduce((sum, s) => sum + s.outstanding_amount, 0)),
  };
}

function enrichFarm(db: LocalServerDB, fm: Farm): Farm {
  const farmer = db.farmers.find((f) => f.id === fm.farmer_id);
  const broker = db.users.find((u) => u.id === fm.broker_id);
  const completed = db.sessions.filter(
    (s) => s.farm_id === fm.id && s.session_status === 'Completed',
  );
  return {
    ...fm,
    farmer_name: farmer?.farmer_name || 'Unknown',
    farmer_code: farmer?.farmer_code || '',
    broker_name: broker?.name || 'Broker',
    total_sessions: completed.length,
    total_coconuts: completed.reduce((sum, s) => sum + s.coconut_count, 0),
  };
}

function enrichMedia(db: LocalServerDB, m: MediaFileRecord, viewerUserId: string): MediaFileRecord {
  const broker = db.users.find((u) => u.id === m.broker_id);
  const uploader = db.users.find((u) => u.id === m.uploaded_by);
  const farmer = m.farmer_id ? db.farmers.find((f) => f.id === m.farmer_id) : null;
  const farm = m.farm_id ? db.farms.find((fm) => fm.id === m.farm_id) : null;
  const session = m.session_id ? db.sessions.find((s) => s.id === m.session_id) : null;
  const token = signMediaDownloadToken(m.id, viewerUserId);
  return {
    ...m,
    broker_name: broker?.name || 'Broker',
    uploaded_by_name: uploader?.name || 'User',
    farmer_name: farmer?.farmer_name,
    farmer_code: farmer?.farmer_code,
    farm_name: farm?.farm_name,
    session_code: session?.session_code,
    signed_url: `/api/media/${encodeURIComponent(m.id)}/file?token=${encodeURIComponent(token)}`,
  };
}

export class StoreError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export const fallbackStore = {
  needsAdminBootstrap(): boolean {
    const db = loadDb();
    return !db.users.some((u) => u.role === 'super_admin');
  },

  getUserById(id: string): User | null {
    const db = loadDb();
    const u = db.users.find((x) => x.id === id);
    return u ? sanitizeUser(u) : null;
  },

  registerUser(input: {
    name: string;
    email: string;
    password: string;
    businessName?: string;
    mobile?: string;
    bootstrapAdmin?: boolean;
  }): { user: User; token: string } {
    const db = loadDb();
    const email = input.email.trim().toLowerCase();
    if (db.users.some((u) => u.email === email)) {
      throw new StoreError('An account with this email already exists.', 409);
    }

    // Regular registration strictly creates a broker account; admin access is provisioned separately
    const role: UserRole = 'broker';

    const id = crypto.randomUUID();
    const brokerCode = `BRK-${String(db.users.length + 1).padStart(4, '0')}`;
    const newUser: StoredUser = {
      id,
      broker_code: brokerCode,
      name: input.name.trim(),
      email,
      role,
      account_status: 'active',
      business_name: input.businessName?.trim() || `${input.name.trim()} Coconut Traders`,
      mobile: input.mobile?.trim() || '',
      address: '',
      currency: db.platformSettings.currency || 'INR',
      default_rate: db.platformSettings.default_coconut_rate || 15,
      language: 'en',
      theme: 'light',
      device_api_key_prefix: null,
      device_api_key_hash: null,
      password_hash: hashPassword(input.password),
      reset_code: null,
      reset_code_expires: null,
      created_at: nowIso(),
    };

    db.users.push(newUser);
    addAudit(
      db,
      { id: newUser.id, role: newUser.role },
      newUser.id,
      'broker_register',
      'user',
      newUser.id,
      `Broker account created for ${newUser.name} (${newUser.email}).`,
    );
    saveDb(db);

    const token = signSessionToken(newUser.id, newUser.role);
    return { user: sanitizeUser(newUser), token };
  },

  setupFirstAdmin(emailRaw: string, password: string): { user: User; token: string } {
    const db = loadDb();
    if (db.users.some((u) => u.role === 'super_admin')) {
      throw new StoreError('Super Admin account is already configured. Please sign in.', 403);
    }
    const email = emailRaw.trim().toLowerCase();
    const existing = db.users.find((u) => u.email === email);
    if (existing) {
      throw new StoreError('An account with this email already exists.', 409);
    }
    const id = crypto.randomUUID();
    const adminUser: StoredUser = {
      id,
      broker_code: `ADM-${String(db.users.length + 1).padStart(4, '0')}`,
      name: 'COCOPULSE Super Admin',
      email,
      role: 'super_admin',
      account_status: 'active',
      business_name: 'COCOPULSE HQ',
      mobile: '',
      address: '',
      currency: db.platformSettings.currency || 'INR',
      default_rate: db.platformSettings.default_coconut_rate || 15,
      language: 'en',
      theme: 'light',
      device_api_key_prefix: null,
      device_api_key_hash: null,
      password_hash: hashPassword(password),
      reset_code: null,
      reset_code_expires: null,
      created_at: nowIso(),
    };
    db.users.push(adminUser);
    addAudit(
      db,
      { id: adminUser.id, role: 'super_admin' },
      adminUser.id,
      'super_admin_setup',
      'user',
      adminUser.id,
      `Initialized Super Admin account (${adminUser.email}).`,
    );
    saveDb(db);
    return { user: sanitizeUser(adminUser), token: signSessionToken(adminUser.id, 'super_admin') };
  },

  loginEnvSuperAdmin(emailRaw: string, password: string): { user: User; token: string } {
    const db = loadDb();
    const email = emailRaw.trim().toLowerCase();
    let u = db.users.find((x) => x.email === email);
    if (!u) {
      u = {
        id: crypto.randomUUID(),
        broker_code: `ADM-${String(db.users.length + 1).padStart(4, '0')}`,
        name: 'COCOPULSE Super Admin',
        email,
        role: 'super_admin',
        account_status: 'active',
        business_name: 'COCOPULSE HQ',
        mobile: '',
        address: '',
        currency: db.platformSettings.currency || 'INR',
        default_rate: db.platformSettings.default_coconut_rate || 15,
        language: 'en',
        theme: 'light',
        device_api_key_prefix: null,
        device_api_key_hash: null,
        password_hash: hashPassword(password),
        reset_code: null,
        reset_code_expires: null,
        created_at: nowIso(),
      };
      db.users.push(u);
    } else {
      u.role = 'super_admin';
      u.account_status = 'active';
      u.password_hash = hashPassword(password);
    }
    addAudit(db, { id: u.id, role: 'super_admin' }, u.id, 'admin_login', 'user', u.id, `${u.name} signed in to Admin Panel.`);
    saveDb(db);
    return { user: sanitizeUser(u), token: signSessionToken(u.id, 'super_admin') };
  },

  loginUser(emailRaw: string, password: string): { user: User; token: string } {
    const db = loadDb();
    const email = emailRaw.trim().toLowerCase();
    const u = db.users.find((x) => x.email === email);
    if (!u || !verifyPassword(password, u.password_hash)) {
      throw new StoreError('Invalid email or password.', 401);
    }
    if (u.account_status !== 'active') {
      throw new StoreError('This account is suspended. Please contact the Super Admin.', 403);
    }
    addAudit(db, { id: u.id, role: u.role }, u.id, 'login', 'user', u.id, `${u.name} signed in.`);
    saveDb(db);
    return { user: sanitizeUser(u), token: signSessionToken(u.id, u.role) };
  },

  logoutUser(user: User): void {
    const db = loadDb();
    addAudit(db, user, user.id, 'logout', 'user', user.id, `${user.name} signed out.`);
    saveDb(db);
  },

  forgotPassword(emailRaw: string): { message: string; previewResetCode?: string } {
    const db = loadDb();
    const email = emailRaw.trim().toLowerCase();
    const u = db.users.find((x) => x.email === email);
    if (!u) {
      return { message: 'If an account matches this email, a 6-digit recovery code has been generated.' };
    }
    const code = String(crypto.randomInt(100000, 999999));
    u.reset_code = code;
    u.reset_code_expires = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    saveDb(db);
    return {
      message: '6-digit recovery code generated (valid 15 minutes).',
      previewResetCode: code,
    };
  },

  resetPassword(emailRaw: string, code: string, newPassword: string): { message: string } {
    const db = loadDb();
    const email = emailRaw.trim().toLowerCase();
    const u = db.users.find((x) => x.email === email);
    if (!u || !u.reset_code || u.reset_code !== code.trim()) {
      throw new StoreError('Invalid recovery code.', 400);
    }
    if (u.reset_code_expires && Date.now() > Date.parse(u.reset_code_expires)) {
      throw new StoreError('Recovery code has expired.', 400);
    }
    u.password_hash = hashPassword(newPassword);
    u.reset_code = null;
    u.reset_code_expires = null;
    addAudit(db, { id: u.id, role: u.role }, u.id, 'password_reset', 'user', u.id, 'Password reset completed.');
    saveDb(db);
    return { message: 'Password updated successfully. You may now sign in.' };
  },

  updateProfile(
    user: User,
    patch: {
      name: string;
      business_name: string;
      mobile: string;
      default_rate: number;
      language: 'en' | 'ta';
      theme: 'light' | 'dark';
    },
  ): User {
    const db = loadDb();
    const u = db.users.find((x) => x.id === user.id);
    if (!u) throw new StoreError('User not found.', 404);
    u.name = patch.name.trim();
    u.business_name = patch.business_name.trim();
    u.mobile = patch.mobile.trim();
    u.default_rate = round2(patch.default_rate);
    u.language = patch.language;
    u.theme = patch.theme;
    addAudit(db, user, user.id, 'profile_update', 'user', user.id, 'Updated broker profile preferences.');
    saveDb(db);
    return sanitizeUser(u);
  },

  updatePassword(user: User, currentPassword: string, newPassword: string): void {
    const db = loadDb();
    const u = db.users.find((x) => x.id === user.id);
    if (!u) throw new StoreError('User not found.', 404);
    if (!verifyPassword(currentPassword, u.password_hash)) {
      throw new StoreError('Current password is incorrect.', 400);
    }
    u.password_hash = hashPassword(newPassword);
    addAudit(db, user, user.id, 'password_change', 'user', user.id, 'Changed account password.');
    saveDb(db);
  },

  // ---------------- BROKER DASHBOARD ----------------
  getBrokerDashboard(brokerId: string, includeDemo: boolean): DashboardData {
    const db = loadDb();
    const myFarmersAll = db.farmers.filter((f) => f.broker_id === brokerId);
    const mySessionsAll = db.sessions.filter((s) => s.broker_id === brokerId);
    const hasDemoData = myFarmersAll.some((f) => f.is_demo === 1) || mySessionsAll.some((s) => s.is_demo === 1);

    const farmers = includeDemo ? myFarmersAll : myFarmersAll.filter((f) => f.is_demo === 0);
    const farms = db.farms.filter((fm) => fm.broker_id === brokerId);
    const sessions = (includeDemo ? mySessionsAll : mySessionsAll.filter((s) => s.is_demo === 0)).map((s) =>
      enrichSession(db, s),
    );
    const completed = sessions.filter((s) => s.session_status === 'Completed');
    const today = todayStr();
    const monthPrefix = today.slice(0, 7);

    const activeRaw = mySessionsAll.find((s) => s.session_status === 'In Progress') || null;

    // Daily last 7 days
    const daily: Array<{ date: string; label: string; coconuts: number; value: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const dt = new Date();
      dt.setDate(dt.getDate() - i);
      const iso = dt.toISOString().slice(0, 10);
      const daySess = completed.filter((s) => s.collection_date === iso);
      daily.push({
        date: iso,
        label: dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
        coconuts: daySess.reduce((a, b) => a + b.coconut_count, 0),
        value: round2(daySess.reduce((a, b) => a + b.total_amount, 0)),
      });
    }

    // Weekly last 4 weeks
    const weekly: Array<{ label: string; coconuts: number; value: number }> = [];
    for (let w = 3; w >= 0; w--) {
      const end = new Date();
      end.setDate(end.getDate() - w * 7);
      const start = new Date(end);
      start.setDate(start.getDate() - 6);
      const startIso = start.toISOString().slice(0, 10);
      const endIso = end.toISOString().slice(0, 10);
      const wSess = completed.filter(
        (s) => s.collection_date >= startIso && s.collection_date <= endIso,
      );
      weekly.push({
        label: `${start.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}`,
        coconuts: wSess.reduce((a, b) => a + b.coconut_count, 0),
        value: round2(wSess.reduce((a, b) => a + b.total_amount, 0)),
      });
    }

    // Monthly last 6 months
    const monthly: Array<{ label: string; coconuts: number; value: number }> = [];
    for (let m = 5; m >= 0; m--) {
      const dt = new Date();
      dt.setDate(1);
      dt.setMonth(dt.getMonth() - m);
      const prefix = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const mSess = completed.filter((s) => s.collection_date.startsWith(prefix));
      monthly.push({
        label: dt.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }),
        coconuts: mSess.reduce((a, b) => a + b.coconut_count, 0),
        value: round2(mSess.reduce((a, b) => a + b.total_amount, 0)),
      });
    }

    const topFarmers = farmers
      .map((f) => {
        const ef = enrichFarmer(db, f);
        return {
          id: f.id,
          farmer_code: f.farmer_code,
          farmer_name: f.farmer_name,
          village: f.village,
          is_demo: f.is_demo,
          sessions_count: ef.session_count || 0,
          total_coconuts: ef.total_coconuts || 0,
          total_amount: ef.total_amount || 0,
          outstanding_amount: ef.outstanding_amount || 0,
        };
      })
      .sort((a, b) => b.total_coconuts - a.total_coconuts)
      .slice(0, 6);

    return {
      hasDemoData,
      summary: {
        totalFarmers: farmers.length,
        totalFarms: farms.length,
        demoFarmers: myFarmersAll.filter((f) => f.is_demo === 1).length,
        coconutsToday: completed
          .filter((s) => s.collection_date === today)
          .reduce((a, b) => a + b.coconut_count, 0),
        coconutsThisMonth: completed
          .filter((s) => s.collection_date.startsWith(monthPrefix))
          .reduce((a, b) => a + b.coconut_count, 0),
        totalCoconutsAllTime: completed.reduce((a, b) => a + b.coconut_count, 0),
        totalPaymentAmount: round2(completed.reduce((a, b) => a + b.total_amount, 0)),
        totalPaidAmount: round2(completed.reduce((a, b) => a + b.paid_amount, 0)),
        pendingPayments: round2(completed.reduce((a, b) => a + b.outstanding_amount, 0)),
        completedSessions: completed.length,
      },
      activeSession: activeRaw ? enrichSession(db, activeRaw) : null,
      charts: { daily, weekly, monthly },
      topFarmers,
      recentSessions: [...sessions]
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 8),
    };
  },

  // ---------------- FARMERS ----------------
  listFarmers(user: User, query: { search?: string; village?: string; brokerId?: string }): Farmer[] {
    const db = loadDb();
    let list =
      user.role === 'super_admin'
        ? query.brokerId
          ? db.farmers.filter((f) => f.broker_id === query.brokerId)
          : [...db.farmers]
        : db.farmers.filter((f) => f.broker_id === user.id);

    if (query.village) {
      const v = query.village.toLowerCase();
      list = list.filter((f) => f.village.toLowerCase().includes(v));
    }
    if (query.search) {
      const q = query.search.toLowerCase();
      list = list.filter(
        (f) =>
          f.farmer_name.toLowerCase().includes(q) ||
          f.farmer_code.toLowerCase().includes(q) ||
          f.mobile.toLowerCase().includes(q) ||
          f.village.toLowerCase().includes(q) ||
          f.district.toLowerCase().includes(q),
      );
    }
    return list
      .map((f) => enrichFarmer(db, f))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  },

  createFarmer(
    user: User,
    input: {
      farmer_name: string;
      mobile: string;
      village: string;
      district: string;
      state?: string;
      pin_code?: string;
      address?: string;
      farm_name?: string;
      gps_latitude?: number | null;
      gps_longitude?: number | null;
      rate_per_coconut: number;
      notes?: string;
    },
  ): Farmer {
    const db = loadDb();
    const myCount = db.farmers.filter((f) => f.broker_id === user.id).length;
    const farmerCode = `FARM-${String(myCount + 1).padStart(4, '0')}`;
    const now = nowIso();
    const farmer: Farmer = {
      id: crypto.randomUUID(),
      broker_id: user.id,
      farmer_code: farmerCode,
      farmer_name: input.farmer_name.trim(),
      mobile: input.mobile.trim(),
      village: input.village.trim(),
      district: input.district.trim(),
      state: input.state?.trim() || 'Tamil Nadu',
      pin_code: input.pin_code?.trim() || '',
      address: input.address?.trim() || '',
      farm_name: input.farm_name?.trim() || '',
      profile_photo_path: null,
      rate_per_coconut: round2(input.rate_per_coconut),
      notes: input.notes?.trim() || '',
      status: 'active',
      is_demo: 0,
      registration_date: todayStr(),
      created_at: now,
      updated_at: now,
    };
    db.farmers.push(farmer);

    // If a primary farm name was supplied during farmer creation, automatically create linked farm record too!
    if (farmer.farm_name) {
      const farmCount = db.farms.filter((fm) => fm.broker_id === user.id).length;
      const farm: Farm = {
        id: crypto.randomUUID(),
        broker_id: user.id,
        farmer_id: farmer.id,
        farm_code: `GROVE-${String(farmCount + 1).padStart(4, '0')}`,
        farm_name: farmer.farm_name,
        gps_latitude: input.gps_latitude ?? null,
        gps_longitude: input.gps_longitude ?? null,
        address: farmer.address,
        village: farmer.village,
        district: farmer.district,
        farm_photo_path: null,
        status: 'active',
        registration_date: todayStr(),
        created_at: now,
        updated_at: now,
      };
      db.farms.push(farm);
    }

    addAudit(
      db,
      user,
      user.id,
      'farmer_create',
      'farmer',
      farmer.id,
      `Registered farmer ${farmer.farmer_name} (${farmer.farmer_code}) at ₹${farmer.rate_per_coconut}/nut.`,
    );
    saveDb(db);
    return enrichFarmer(db, farmer);
  },

  getFarmerDetail(user: User, farmerId: string) {
    const db = loadDb();
    const farmer = db.farmers.find((f) => f.id === farmerId);
    if (!farmer) throw new StoreError('Farmer not found.', 404);
    if (user.role !== 'super_admin' && farmer.broker_id !== user.id) {
      throw new StoreError('Access denied to this farmer record.', 403);
    }
    const farms = db.farms
      .filter((fm) => fm.farmer_id === farmer.id)
      .map((fm) => enrichFarm(db, fm));
    const sessions = db.sessions
      .filter((s) => s.farmer_id === farmer.id)
      .map((s) => enrichSession(db, s))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    const payments = db.payments
      .filter((p) => p.farmer_id === farmer.id)
      .map((p) => {
        const s = db.sessions.find((x) => x.id === p.session_id);
        return {
          ...p,
          farmer_name: farmer.farmer_name,
          farmer_code: farmer.farmer_code,
          session_code: s?.session_code,
          receipt_number: s?.receipt_number,
        };
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    const media = db.mediaFiles
      .filter((m) => m.farmer_id === farmer.id)
      .map((m) => enrichMedia(db, m, user.id));
    return { farmer: enrichFarmer(db, farmer), farms, sessions, payments, media };
  },

  updateFarmer(
    user: User,
    farmerId: string,
    patch: Partial<{
      farmer_name: string;
      mobile: string;
      village: string;
      district: string;
      state: string;
      pin_code: string;
      address: string;
      farm_name: string;
      rate_per_coconut: number;
      notes: string;
      status: 'active' | 'archived';
    }>,
  ): Farmer {
    const db = loadDb();
    const farmer = db.farmers.find((f) => f.id === farmerId);
    if (!farmer) throw new StoreError('Farmer not found.', 404);
    if (user.role !== 'super_admin' && farmer.broker_id !== user.id) {
      throw new StoreError('Forbidden.', 403);
    }
    if (patch.farmer_name !== undefined) farmer.farmer_name = patch.farmer_name.trim();
    if (patch.mobile !== undefined) farmer.mobile = patch.mobile.trim();
    if (patch.village !== undefined) farmer.village = patch.village.trim();
    if (patch.district !== undefined) farmer.district = patch.district.trim();
    if (patch.state !== undefined) farmer.state = patch.state.trim();
    if (patch.pin_code !== undefined) farmer.pin_code = patch.pin_code.trim();
    if (patch.address !== undefined) farmer.address = patch.address.trim();
    if (patch.farm_name !== undefined) farmer.farm_name = patch.farm_name.trim();
    if (patch.rate_per_coconut !== undefined && patch.rate_per_coconut > 0) {
      // Historical session rates remain untouched!
      farmer.rate_per_coconut = round2(patch.rate_per_coconut);
    }
    if (patch.notes !== undefined) farmer.notes = patch.notes.trim();
    if (patch.status !== undefined) farmer.status = patch.status;
    farmer.updated_at = nowIso();
    addAudit(
      db,
      user,
      farmer.broker_id,
      'farmer_update',
      'farmer',
      farmer.id,
      `Updated farmer ${farmer.farmer_name} (${farmer.farmer_code}).`,
    );
    saveDb(db);
    return enrichFarmer(db, farmer);
  },

  deleteFarmer(user: User, farmerId: string): void {
    const db = loadDb();
    const farmer = db.farmers.find((f) => f.id === farmerId);
    if (!farmer) throw new StoreError('Farmer not found.', 404);
    if (user.role !== 'super_admin' && farmer.broker_id !== user.id) {
      throw new StoreError('Forbidden.', 403);
    }
    const hasHistory = db.sessions.some((s) => s.farmer_id === farmer.id);
    if (hasHistory) {
      throw new StoreError(
        'Cannot delete a farmer with harvesting history. Historical records must be preserved.',
        409,
      );
    }
    db.farms = db.farms.filter((fm) => fm.farmer_id !== farmer.id);
    db.farmers = db.farmers.filter((f) => f.id !== farmer.id);
    addAudit(
      db,
      user,
      farmer.broker_id,
      'farmer_delete',
      'farmer',
      farmer.id,
      `Removed farmer ${farmer.farmer_name} (${farmer.farmer_code}) with no harvest history.`,
    );
    saveDb(db);
  },

  // ---------------- FARMS ----------------
  listFarms(user: User, query: { farmerId?: string; brokerId?: string; search?: string }): Farm[] {
    const db = loadDb();
    let list =
      user.role === 'super_admin'
        ? [...db.farms]
        : db.farms.filter((fm) => fm.broker_id === user.id);

    if (query.brokerId && user.role === 'super_admin') {
      list = list.filter((fm) => fm.broker_id === query.brokerId);
    }
    if (query.farmerId) {
      list = list.filter((fm) => fm.farmer_id === query.farmerId);
    }
    const enriched = list.map((fm) => enrichFarm(db, fm));
    if (query.search) {
      const q = query.search.toLowerCase();
      return enriched.filter(
        (fm) =>
          fm.farm_name.toLowerCase().includes(q) ||
          fm.farm_code.toLowerCase().includes(q) ||
          (fm.farmer_name || '').toLowerCase().includes(q) ||
          fm.village.toLowerCase().includes(q) ||
          fm.district.toLowerCase().includes(q),
      );
    }
    return enriched.sort((a, b) => b.created_at.localeCompare(a.created_at));
  },

  createFarm(
    user: User,
    input: {
      farmer_id: string;
      farm_name: string;
      gps_latitude?: number | null;
      gps_longitude?: number | null;
      address?: string;
      village?: string;
      district?: string;
    },
  ): Farm {
    const db = loadDb();
    const farmer = db.farmers.find((f) => f.id === input.farmer_id);
    if (!farmer) throw new StoreError('Farmer not found.', 404);
    if (user.role !== 'super_admin' && farmer.broker_id !== user.id) {
      throw new StoreError('Cannot create a farm for another broker’s farmer.', 403);
    }
    const farmCount = db.farms.filter((fm) => fm.broker_id === farmer.broker_id).length;
    const now = nowIso();
    const farm: Farm = {
      id: crypto.randomUUID(),
      broker_id: farmer.broker_id,
      farmer_id: farmer.id,
      farm_code: `GROVE-${String(farmCount + 1).padStart(4, '0')}`,
      farm_name: input.farm_name.trim(),
      gps_latitude: input.gps_latitude ?? null,
      gps_longitude: input.gps_longitude ?? null,
      address: input.address?.trim() || farmer.address,
      village: input.village?.trim() || farmer.village,
      district: input.district?.trim() || farmer.district,
      farm_photo_path: null,
      status: 'active',
      registration_date: todayStr(),
      created_at: now,
      updated_at: now,
    };
    db.farms.push(farm);
    addAudit(
      db,
      user,
      farmer.broker_id,
      'farm_create',
      'farm',
      farm.id,
      `Created farm ${farm.farm_name} (${farm.farm_code}) for farmer ${farmer.farmer_name}.`,
    );
    saveDb(db);
    return enrichFarm(db, farm);
  },

  // ---------------- HARVESTING SESSIONS ----------------
  getActiveSession(brokerId: string): HarvestingSession | null {
    const db = loadDb();
    const active = db.sessions.find(
      (s) => s.broker_id === brokerId && s.session_status === 'In Progress',
    );
    return active ? enrichSession(db, active) : null;
  },

  listSessions(
    user: User,
    filters: {
      farmerId?: string;
      brokerId?: string;
      status?: string;
      paymentStatus?: string;
      from?: string;
      to?: string;
    },
  ): HarvestingSession[] {
    const db = loadDb();
    let list =
      user.role === 'super_admin'
        ? [...db.sessions]
        : db.sessions.filter((s) => s.broker_id === user.id);

    if (filters.brokerId && user.role === 'super_admin') {
      list = list.filter((s) => s.broker_id === filters.brokerId);
    }
    if (filters.farmerId) list = list.filter((s) => s.farmer_id === filters.farmerId);
    if (filters.status) list = list.filter((s) => s.session_status === filters.status);
    if (filters.paymentStatus) list = list.filter((s) => s.payment_status === filters.paymentStatus);
    if (filters.from) list = list.filter((s) => s.collection_date >= filters.from!);
    if (filters.to) list = list.filter((s) => s.collection_date <= filters.to!);

    return list
      .map((s) => enrichSession(db, s))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  },

  startSession(
    user: User,
    input: { farmer_id: string; farm_id?: string | null; collection_date?: string },
  ): HarvestingSession {
    const db = loadDb();
    const existing = db.sessions.find(
      (s) => s.broker_id === user.id && s.session_status === 'In Progress',
    );
    if (existing) {
      throw new StoreError(
        `Finish or cancel active session ${existing.session_code} before starting another.`,
        409,
      );
    }
    const farmer = db.farmers.find((f) => f.id === input.farmer_id && f.broker_id === user.id);
    if (!farmer) throw new StoreError('Farmer not found in your workspace.', 404);

    let verifiedFarmId: string | null = null;
    if (input.farm_id) {
      const farm = db.farms.find(
        (fm) => fm.id === input.farm_id && fm.farmer_id === farmer.id && fm.broker_id === user.id,
      );
      if (!farm) throw new StoreError('Selected farm does not belong to this farmer.', 400);
      verifiedFarmId = farm.id;
    } else {
      const defaultFarm = db.farms.find((fm) => fm.farmer_id === farmer.id && fm.broker_id === user.id);
      if (defaultFarm) verifiedFarmId = defaultFarm.id;
    }

    const now = nowIso();
    const sessionCode = `SES-${todayStr().replace(/-/g, '')}-${String(db.sessions.length + 1).padStart(4, '0')}`;
    const session: HarvestingSession = {
      id: crypto.randomUUID(),
      broker_id: user.id,
      farmer_id: farmer.id,
      farm_id: verifiedFarmId,
      session_code: sessionCode,
      receipt_number: null,
      collection_date: input.collection_date || todayStr(),
      start_time: now,
      end_time: null,
      coconut_count: 0,
      ai_estimated_count: 0,
      confirmed_count: 0,
      manually_corrected: 0,
      rate_per_coconut: farmer.rate_per_coconut,
      total_amount: 0,
      paid_amount: 0,
      outstanding_amount: 0,
      payment_status: 'Pending',
      session_status: 'In Progress',
      is_demo: farmer.is_demo,
      created_at: now,
      completed_at: null,
    };
    db.sessions.push(session);
    addAudit(
      db,
      user,
      user.id,
      'session_start',
      'harvesting_session',
      session.id,
      `Started harvest session ${session.session_code} for ${farmer.farmer_name} @ ₹${farmer.rate_per_coconut}/nut.`,
    );
    saveDb(db);
    return enrichSession(db, session);
  },

  addCountLog(
    user: User,
    sessionId: string,
    input: {
      detection_source: CountLog['detection_source'];
      detected_count: number;
      confirmed_count: number;
      confidence?: string;
      correction_reason?: string;
      replace_total?: boolean;
    },
  ): { session: HarvestingSession; log: CountLog } {
    const db = loadDb();
    const s = db.sessions.find((x) => x.id === sessionId);
    if (!s) throw new StoreError('Session not found.', 404);
    if (s.broker_id !== user.id) throw new StoreError('Forbidden.', 403);
    if (s.session_status !== 'In Progress') {
      throw new StoreError('Cannot add counts to a closed session.', 400);
    }

    const prevCount = s.coconut_count;
    const nextCount = input.replace_total
      ? Math.max(0, Math.round(input.confirmed_count))
      : Math.max(0, s.coconut_count + Math.round(input.confirmed_count));

    s.coconut_count = nextCount;
    s.confirmed_count = nextCount;
    if (
      input.detection_source === 'gemini_vision' ||
      input.detection_source === 'browser_vision' ||
      input.detection_source === 'camera_capture' ||
      input.detection_source === 'custom_yolo'
    ) {
      s.ai_estimated_count += Math.max(0, Math.round(input.detected_count));
      if (Math.abs(input.detected_count - input.confirmed_count) > 0) {
        s.manually_corrected = 1;
      }
      if (Math.abs(input.detected_count - input.confirmed_count) >= 15) {
        addAlert(db, {
          broker_id: s.broker_id,
          alert_type: 'count_mismatch',
          title: `Large AI vs Manual Count Mismatch (${s.session_code})`,
          description: `AI estimated ${input.detected_count}, broker confirmed ${input.confirmed_count}.`,
          severity: 'medium',
          farmer_id: s.farmer_id,
          farm_id: s.farm_id || null,
          session_id: s.id,
        });
      }
    } else if (input.detection_source === 'manual') {
      s.manually_corrected = 1;
    }

    s.total_amount = round2(s.coconut_count * s.rate_per_coconut);
    s.outstanding_amount = round2(Math.max(s.total_amount - s.paid_amount, 0));

    const log: CountLog = {
      id: crypto.randomUUID(),
      session_id: s.id,
      detection_source: input.detection_source,
      previous_count: prevCount,
      detected_count: Math.round(input.detected_count),
      confirmed_count: Math.round(input.confirmed_count),
      confidence: input.confidence || '',
      correction_reason: input.correction_reason || '',
      updated_by: user.id,
      created_at: nowIso(),
    };
    db.countLogs.push(log);

    db.harvestRecords.unshift({
      id: crypto.randomUUID(),
      session_id: s.id,
      broker_id: s.broker_id,
      farmer_id: s.farmer_id,
      farm_id: s.farm_id || null,
      coconut_count: Math.max(0, Math.round(input.confirmed_count)),
      counting_method: input.detection_source,
      verification_status:
        input.detected_count !== input.confirmed_count ? 'corrected' : 'verified',
      recorded_at: nowIso(),
    });

    saveDb(db);
    return { session: enrichSession(db, s), log };
  },

  completeSession(
    user: User,
    sessionId: string,
    input: { final_count?: number; correction_reason?: string },
  ): HarvestingSession {
    const db = loadDb();
    const s = db.sessions.find((x) => x.id === sessionId);
    if (!s) throw new StoreError('Session not found.', 404);
    if (s.broker_id !== user.id) throw new StoreError('Forbidden.', 403);
    if (s.session_status !== 'In Progress') {
      throw new StoreError('Session is already closed.', 400);
    }

    const finalCount =
      typeof input.final_count === 'number' ? Math.max(0, Math.round(input.final_count)) : s.coconut_count;
    if (finalCount <= 0) {
      throw new StoreError('Cannot complete a harvest session with 0 coconuts.', 400);
    }

    if (finalCount !== s.coconut_count) {
      const prev = s.coconut_count;
      s.manually_corrected = 1;
      db.countLogs.push({
        id: crypto.randomUUID(),
        session_id: s.id,
        detection_source: 'manual',
        previous_count: prev,
        detected_count: prev,
        confirmed_count: finalCount,
        confidence: 'final_confirmation',
        correction_reason: input.correction_reason || 'Final count confirmation',
        updated_by: user.id,
        created_at: nowIso(),
      });
    }

    const now = nowIso();
    s.coconut_count = finalCount;
    s.confirmed_count = finalCount;
    s.total_amount = round2(finalCount * s.rate_per_coconut);
    s.outstanding_amount = round2(Math.max(s.total_amount - s.paid_amount, 0));
    s.payment_status =
      s.paid_amount >= s.total_amount
        ? 'Paid'
        : s.paid_amount > 0
          ? 'Partially Paid'
          : 'Pending';
    s.session_status = 'Completed';
    s.end_time = now;
    s.completed_at = now;
    s.receipt_number = `RCP-${todayStr().replace(/-/g, '')}-${String(db.receipts.length + 1).padStart(4, '0')}`;

    const hasHarvestRecord = db.harvestRecords.some((r) => r.session_id === s.id);
    if (!hasHarvestRecord || finalCount !== s.coconut_count) {
      const lastLog = db.countLogs.filter((l) => l.session_id === s.id).slice(-1)[0];
      db.harvestRecords.push({
        id: crypto.randomUUID(),
        session_id: s.id,
        broker_id: s.broker_id,
        farmer_id: s.farmer_id,
        farm_id: s.farm_id || null,
        coconut_count: finalCount,
        counting_method: s.manually_corrected ? 'manual' : lastLog?.detection_source || 'manual',
        verification_status: s.manually_corrected ? 'corrected' : 'verified',
        recorded_at: now,
      });
    }

    db.receipts.push({
      id: crypto.randomUUID(),
      receipt_number: s.receipt_number,
      broker_id: s.broker_id,
      farmer_id: s.farmer_id,
      session_id: s.id,
      total_amount: s.total_amount,
      paid_amount: s.paid_amount,
      outstanding_amount: s.outstanding_amount,
      pdf_storage_bucket: 'receipts',
      pdf_storage_path: null,
      generated_at: now,
    });

    addAudit(
      db,
      user,
      s.broker_id,
      'session_complete',
      'harvesting_session',
      s.id,
      `Completed session ${s.session_code}: ${finalCount} coconuts × ₹${s.rate_per_coconut} = ₹${s.total_amount}. Receipt ${s.receipt_number}.`,
    );
    saveDb(db);
    return enrichSession(db, s);
  },

  cancelSession(user: User, sessionId: string): void {
    const db = loadDb();
    const s = db.sessions.find((x) => x.id === sessionId);
    if (!s) throw new StoreError('Session not found.', 404);
    if (s.broker_id !== user.id && user.role !== 'super_admin') throw new StoreError('Forbidden.', 403);
    if (s.session_status !== 'In Progress') {
      throw new StoreError('Only In Progress sessions can be cancelled.', 400);
    }
    s.session_status = 'Cancelled';
    s.end_time = nowIso();
    addAudit(db, user, s.broker_id, 'session_cancel', 'harvesting_session', s.id, `Cancelled session ${s.session_code}.`);
    saveDb(db);
  },

  correctSessionCount(user: User, sessionId: string, newCount: number, reason: string): HarvestingSession {
    const db = loadDb();
    const s = db.sessions.find((x) => x.id === sessionId);
    if (!s) throw new StoreError('Session not found.', 404);
    if (user.role !== 'super_admin' && s.broker_id !== user.id) throw new StoreError('Forbidden.', 403);
    if (s.session_status !== 'Completed') {
      throw new StoreError('Post-completion correction applies only to completed sessions.', 400);
    }
    const prev = s.coconut_count;
    const next = Math.max(1, Math.round(newCount));
    s.coconut_count = next;
    s.confirmed_count = next;
    s.manually_corrected = 1;
    s.total_amount = round2(next * s.rate_per_coconut);
    s.outstanding_amount = round2(Math.max(s.total_amount - s.paid_amount, 0));
    s.payment_status =
      s.paid_amount >= s.total_amount
        ? 'Paid'
        : s.paid_amount > 0
          ? 'Partially Paid'
          : 'Pending';

    db.countLogs.push({
      id: crypto.randomUUID(),
      session_id: s.id,
      detection_source: 'post_completion_correction',
      previous_count: prev,
      detected_count: prev,
      confirmed_count: next,
      confidence: 'authorized_edit',
      correction_reason: reason.trim(),
      updated_by: user.id,
      created_at: nowIso(),
    });

    if (Math.abs(next - prev) >= 20) {
      addAlert(db, {
        broker_id: s.broker_id,
        alert_type: 'unusual_correction',
        title: `Post-Completion Count Adjusted (${s.session_code})`,
        description: `Count changed from ${prev} to ${next}. Reason: ${reason.trim()}`,
        severity: 'high',
        farmer_id: s.farmer_id,
        farm_id: s.farm_id || null,
        session_id: s.id,
      });
    }

    const rcp = db.receipts.find((r) => r.session_id === s.id);
    if (rcp) {
      rcp.total_amount = s.total_amount;
      rcp.outstanding_amount = s.outstanding_amount;
    }

    addAudit(
      db,
      user,
      s.broker_id,
      'session_count_correction',
      'harvesting_session',
      s.id,
      `Corrected ${s.session_code} count from ${prev} to ${next} (${reason.trim()}).`,
    );
    saveDb(db);
    return enrichSession(db, s);
  },

  getSessionDetail(user: User, sessionId: string) {
    const db = loadDb();
    const s = db.sessions.find((x) => x.id === sessionId);
    if (!s) throw new StoreError('Session not found.', 404);
    if (user.role !== 'super_admin' && s.broker_id !== user.id) {
      throw new StoreError('Forbidden.', 403);
    }
    const enriched = enrichSession(db, s);
    const logs = db.countLogs
      .filter((l) => l.session_id === s.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    const payments = db.payments
      .filter((p) => p.session_id === s.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    const media = db.mediaFiles
      .filter((m) => m.session_id === s.id)
      .map((m) => enrichMedia(db, m, user.id));
    const audits = db.auditLogs.filter((a) => a.entity_id === s.id);
    return { session: enriched, logs, payments, media, audits };
  },

  // ---------------- PAYMENTS ----------------
  listPayments(
    user: User,
    filters: { brokerId?: string; farmerId?: string; status?: string; from?: string; to?: string },
  ) {
    const db = loadDb();
    let sessions =
      user.role === 'super_admin'
        ? db.sessions.filter((s) => s.session_status === 'Completed')
        : db.sessions.filter((s) => s.broker_id === user.id && s.session_status === 'Completed');

    let payments =
      user.role === 'super_admin'
        ? [...db.payments]
        : db.payments.filter((p) => p.broker_id === user.id);

    if (filters.brokerId && user.role === 'super_admin') {
      sessions = sessions.filter((s) => s.broker_id === filters.brokerId);
      payments = payments.filter((p) => p.broker_id === filters.brokerId);
    }
    if (filters.farmerId) {
      sessions = sessions.filter((s) => s.farmer_id === filters.farmerId);
      payments = payments.filter((p) => p.farmer_id === filters.farmerId);
    }
    if (filters.status) {
      sessions = sessions.filter((s) => s.payment_status === filters.status);
    }
    if (filters.from) {
      payments = payments.filter((p) => p.payment_date >= filters.from!);
    }
    if (filters.to) {
      payments = payments.filter((p) => p.payment_date <= filters.to!);
    }

    const enrichedPayments = payments
      .map((p) => {
        const s = db.sessions.find((x) => x.id === p.session_id);
        const f = db.farmers.find((x) => x.id === p.farmer_id);
        const b = db.users.find((x) => x.id === p.broker_id);
        return {
          ...p,
          broker_name: b?.name || 'Broker',
          farmer_name: f?.farmer_name || 'Unknown',
          farmer_code: f?.farmer_code || '',
          mobile: f?.mobile || '',
          session_code: s?.session_code || '',
          receipt_number: s?.receipt_number || null,
          total_amount: s?.total_amount ?? p.total_amount ?? 0,
          payment_status: s?.payment_status ?? p.payment_status ?? 'Paid',
        };
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

    return {
      sessions: sessions
        .map((s) => enrichSession(db, s))
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
      payments: enrichedPayments,
    };
  },

  recordPayment(
    user: User,
    input: {
      session_id: string;
      amount: number;
      payment_method: PaymentRecord['payment_method'];
      payment_date?: string;
      reference_number?: string;
      notes?: string;
      allow_adjustment?: boolean;
      idempotency_key?: string;
    },
  ): { payment: PaymentRecord; session: HarvestingSession } {
    const db = loadDb();
    const s = db.sessions.find((x) => x.id === input.session_id);
    if (!s) throw new StoreError('Harvesting session not found.', 404);
    if (user.role !== 'super_admin' && s.broker_id !== user.id) {
      throw new StoreError('Forbidden.', 403);
    }
    if (s.session_status !== 'Completed') {
      throw new StoreError('Payments can only be recorded for completed sessions.', 400);
    }
    const amount = round2(input.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new StoreError('Payment amount must be greater than ₹0.', 400);
    }

    // Duplicate-submission protection
    if (input.idempotency_key && db.payments.some((p) => p.idempotency_key === input.idempotency_key)) {
      addAlert(db, {
        broker_id: s.broker_id,
        alert_type: 'duplicate_payment',
        title: `Duplicate Payment Blocked (${s.session_code})`,
        description: `Blocked duplicate payment submission of ₹${amount} on session ${s.session_code}.`,
        severity: 'medium',
        farmer_id: s.farmer_id,
        farm_id: s.farm_id || null,
        session_id: s.id,
      });
      saveDb(db);
      throw new StoreError('Duplicate payment submission blocked.', 409);
    }

    // Also guard identical rapid double-click within 5 seconds
    const recentDup = db.payments.find(
      (p) =>
        p.session_id === s.id &&
        p.amount === amount &&
        p.payment_method === input.payment_method &&
        Date.now() - Date.parse(p.created_at) < 5000,
    );
    if (recentDup) {
      throw new StoreError('Identical payment was just recorded moments ago. Duplicate prevented.', 409);
    }

    if (!input.allow_adjustment && amount > s.outstanding_amount + 0.01) {
      throw new StoreError(
        `Amount exceeds outstanding balance of ₹${s.outstanding_amount}. Enable adjustment to record overpayment.`,
        400,
      );
    }

    const newPaid = round2(s.paid_amount + amount);
    const newOutstanding = round2(Math.max(s.total_amount - newPaid, 0));
    const newStatus: HarvestingSession['payment_status'] =
      newPaid >= s.total_amount - 0.01 ? 'Paid' : newPaid > 0 ? 'Partially Paid' : 'Pending';

    const payment: PaymentRecord & { idempotency_key?: string | null } = {
      id: crypto.randomUUID(),
      broker_id: s.broker_id,
      farmer_id: s.farmer_id,
      farm_id: s.farm_id || null,
      session_id: s.id,
      total_amount: s.total_amount,
      amount,
      outstanding_after: newOutstanding,
      payment_method: input.payment_method,
      payment_date: input.payment_date || todayStr(),
      reference_number: (input.reference_number || '').trim(),
      notes: (input.notes || '').trim(),
      payment_status: newStatus,
      is_adjustment: input.allow_adjustment ? 1 : 0,
      idempotency_key: input.idempotency_key || null,
      created_at: nowIso(),
    };

    s.paid_amount = newPaid;
    s.outstanding_amount = newOutstanding;
    s.payment_status = newStatus;

    const rcp = db.receipts.find((r) => r.session_id === s.id);
    if (rcp) {
      rcp.paid_amount = newPaid;
      rcp.outstanding_amount = newOutstanding;
    }

    db.payments.push(payment);
    addAudit(
      db,
      user,
      s.broker_id,
      'payment_record',
      'payment',
      payment.id,
      `Recorded ₹${amount} (${payment.payment_method}) for ${s.session_code}. Remaining balance: ₹${newOutstanding}.`,
    );
    saveDb(db);
    return { payment, session: enrichSession(db, s) };
  },

  // ---------------- MEDIA FILES & STORAGE ----------------
  uploadMedia(
    user: User,
    input: {
      file_name: string;
      file_type: string;
      category: MediaFileRecord['category'];
      base64_data: string;
      farmer_id?: string | null;
      farm_id?: string | null;
      session_id?: string | null;
    },
  ): MediaFileRecord {
    const db = loadDb();
    const allowedTypes = [
      'image/jpeg',
      'image/png',
      'image/webp',
      'application/pdf',
      'text/csv',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ];
    if (!allowedTypes.includes(input.file_type)) {
      throw new StoreError(`Unsupported file type: ${input.file_type}`, 400);
    }

    const cleanB64 = input.base64_data.includes(',')
      ? input.base64_data.split(',')[1]
      : input.base64_data;
    const buffer = Buffer.from(cleanB64, 'base64');
    if (buffer.length === 0 || buffer.length > 15 * 1024 * 1024) {
      throw new StoreError('File must be between 1 byte and 15 MB.', 400);
    }

    // Verify ownership of linked records
    let brokerId = user.id;
    if (input.farmer_id) {
      const f = db.farmers.find((x) => x.id === input.farmer_id);
      if (!f) throw new StoreError('Linked farmer not found.', 404);
      if (user.role !== 'super_admin' && f.broker_id !== user.id) throw new StoreError('Forbidden.', 403);
      brokerId = f.broker_id;
    }
    if (input.farm_id) {
      const fm = db.farms.find((x) => x.id === input.farm_id);
      if (!fm) throw new StoreError('Linked farm not found.', 404);
      if (user.role !== 'super_admin' && fm.broker_id !== user.id) throw new StoreError('Forbidden.', 403);
      brokerId = fm.broker_id;
    }
    if (input.session_id) {
      const s = db.sessions.find((x) => x.id === input.session_id);
      if (!s) throw new StoreError('Linked session not found.', 404);
      if (user.role !== 'super_admin' && s.broker_id !== user.id) throw new StoreError('Forbidden.', 403);
      brokerId = s.broker_id;
    }

    const bucket = bucketForCategory(input.category);
    const safeName = path
      .basename(input.file_name || 'upload.bin')
      .replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `${brokerId}/${Date.now()}_${crypto.randomBytes(4).toString('hex')}_${safeName}`;
    const fullDiskPath = path.resolve(STORAGE_ROOT, bucket, storagePath);

    // Path traversal confinement guard
    const expectedBase = path.resolve(STORAGE_ROOT, bucket);
    if (!fullDiskPath.startsWith(expectedBase + path.sep)) {
      throw new StoreError('Invalid storage path.', 400);
    }
    fs.mkdirSync(path.dirname(fullDiskPath), { recursive: true });
    fs.writeFileSync(fullDiskPath, buffer);

    const record: MediaFileRecord = {
      id: crypto.randomUUID(),
      broker_id: brokerId,
      farmer_id: input.farmer_id || null,
      farm_id: input.farm_id || null,
      session_id: input.session_id || null,
      file_name: safeName,
      file_type: input.file_type,
      category: input.category,
      storage_bucket: bucket,
      storage_path: storagePath,
      uploaded_by: user.id,
      file_size: buffer.length,
      created_at: nowIso(),
    };
    db.mediaFiles.unshift(record);

    // Update linked farmer/farm/receipt reference paths
    if (input.category === 'farmer_photo' && input.farmer_id) {
      const f = db.farmers.find((x) => x.id === input.farmer_id);
      if (f) f.profile_photo_path = storagePath;
    }
    if (input.category === 'farm_photo' && input.farm_id) {
      const fm = db.farms.find((x) => x.id === input.farm_id);
      if (fm) {
        fm.farm_photo_path = storagePath;
        fm.farm_photo_media_id = record.id;
      }
    }
    if (input.category === 'receipt' && input.session_id) {
      const rcp = db.receipts.find((r) => r.session_id === input.session_id);
      if (rcp) rcp.pdf_storage_path = storagePath;
    }

    addAudit(
      db,
      user,
      brokerId,
      'media_upload',
      'media_file',
      record.id,
      `Uploaded ${safeName} (${bucket})`,
      { category: input.category, size: buffer.length },
    );
    saveDb(db);
    return enrichMedia(db, record, user.id);
  },

  listMedia(
    user: User,
    filters: { category?: string; brokerId?: string; search?: string },
  ): MediaFileRecord[] {
    const db = loadDb();
    let list =
      user.role === 'super_admin'
        ? [...db.mediaFiles]
        : db.mediaFiles.filter((m) => m.broker_id === user.id);

    if (filters.brokerId && user.role === 'super_admin') {
      list = list.filter((m) => m.broker_id === filters.brokerId);
    }
    if (filters.category && filters.category !== 'all') {
      list = list.filter((m) => m.category === filters.category);
    }
    const enriched = list.map((m) => enrichMedia(db, m, user.id));
    if (filters.search) {
      const q = filters.search.toLowerCase();
      return enriched.filter(
        (m) =>
          m.file_name.toLowerCase().includes(q) ||
          (m.farmer_name || '').toLowerCase().includes(q) ||
          (m.farm_name || '').toLowerCase().includes(q) ||
          (m.session_code || '').toLowerCase().includes(q) ||
          (m.broker_name || '').toLowerCase().includes(q),
      );
    }
    return enriched;
  },

  readMediaBinaryByToken(mediaId: string, token: string): { buffer: Buffer; mimeType: string; fileName: string } {
    const verified = verifyMediaDownloadToken(token);
    if (!verified || verified.mid !== mediaId) {
      throw new StoreError('Invalid or expired signed media URL.', 401);
    }
    const db = loadDb();
    const viewer = db.users.find((u) => u.id === verified.uid);
    const media = db.mediaFiles.find((m) => m.id === mediaId);
    if (!viewer || !media) throw new StoreError('Media file not found.', 404);
    if (viewer.role !== 'super_admin' && media.broker_id !== viewer.id) {
      throw new StoreError('Forbidden.', 403);
    }

    const expectedBase = path.resolve(STORAGE_ROOT, media.storage_bucket);
    const fullDiskPath = path.resolve(expectedBase, media.storage_path);
    if (!fullDiskPath.startsWith(expectedBase + path.sep) || !fs.existsSync(fullDiskPath)) {
      throw new StoreError('File bytes missing in storage.', 404);
    }
    return {
      buffer: fs.readFileSync(fullDiskPath),
      mimeType: media.file_type,
      fileName: media.file_name,
    };
  },

  deleteMedia(user: User, mediaId: string): void {
    const db = loadDb();
    const media = db.mediaFiles.find((m) => m.id === mediaId);
    if (!media) throw new StoreError('Media record not found.', 404);
    if (user.role !== 'super_admin' && media.broker_id !== user.id) {
      throw new StoreError('Forbidden.', 403);
    }
    const expectedBase = path.resolve(STORAGE_ROOT, media.storage_bucket);
    const fullDiskPath = path.resolve(expectedBase, media.storage_path);
    if (fullDiskPath.startsWith(expectedBase + path.sep) && fs.existsSync(fullDiskPath)) {
      fs.unlinkSync(fullDiskPath);
    }
    db.mediaFiles = db.mediaFiles.filter((m) => m.id !== mediaId);
    addAudit(
      db,
      user,
      media.broker_id,
      'media_delete',
      'media_file',
      mediaId,
      `Deleted file ${media.file_name} from ${media.storage_bucket}.`,
    );
    saveDb(db);
  },

  // ---------------- REPORTS ----------------
  getReports(
    user: User,
    filters: { from?: string; to?: string; brokerId?: string; includeDemo?: boolean },
  ): ReportData {
    const db = loadDb();
    let sessions =
      user.role === 'super_admin'
        ? db.sessions.filter((s) => s.session_status === 'Completed')
        : db.sessions.filter((s) => s.broker_id === user.id && s.session_status === 'Completed');

    if (filters.brokerId && user.role === 'super_admin') {
      sessions = sessions.filter((s) => s.broker_id === filters.brokerId);
    }
    if (filters.includeDemo === false) {
      sessions = sessions.filter((s) => s.is_demo === 0);
    }
    if (filters.from) sessions = sessions.filter((s) => s.collection_date >= filters.from!);
    if (filters.to) sessions = sessions.filter((s) => s.collection_date <= filters.to!);

    const dailyMap = new Map<string, { sessions: number; coconuts: number; value: number; paid: number }>();
    const monthlyMap = new Map<string, { sessions: number; coconuts: number; value: number; paid: number }>();

    for (const s of sessions) {
      const d = dailyMap.get(s.collection_date) || { sessions: 0, coconuts: 0, value: 0, paid: 0 };
      d.sessions += 1;
      d.coconuts += s.coconut_count;
      d.value = round2(d.value + s.total_amount);
      d.paid = round2(d.paid + s.paid_amount);
      dailyMap.set(s.collection_date, d);

      const mKey = s.collection_date.slice(0, 7);
      const m = monthlyMap.get(mKey) || { sessions: 0, coconuts: 0, value: 0, paid: 0 };
      m.sessions += 1;
      m.coconuts += s.coconut_count;
      m.value = round2(m.value + s.total_amount);
      m.paid = round2(m.paid + s.paid_amount);
      monthlyMap.set(mKey, m);
    }

    const daily = Array.from(dailyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([period, v]) => ({ period, ...v }));
    const monthly = Array.from(monthlyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([period, v]) => ({ period, ...v }));

    const farmers =
      user.role === 'super_admin'
        ? filters.brokerId
          ? db.farmers.filter((f) => f.broker_id === filters.brokerId)
          : db.farmers
        : db.farmers.filter((f) => f.broker_id === user.id);

    const farmerReport = farmers
      .filter((f) => (filters.includeDemo === false ? f.is_demo === 0 : true))
      .map((f) => {
        const fsess = sessions.filter((s) => s.farmer_id === f.id);
        const broker = db.users.find((u) => u.id === f.broker_id);
        return {
          id: f.id,
          farmer_code: f.farmer_code,
          farmer_name: f.farmer_name,
          broker_name: broker?.name || 'Broker',
          mobile: f.mobile,
          village: f.village,
          district: f.district,
          current_rate: f.rate_per_coconut,
          is_demo: f.is_demo,
          sessions: fsess.length,
          total_coconuts: fsess.reduce((a, b) => a + b.coconut_count, 0),
          total_value: round2(fsess.reduce((a, b) => a + b.total_amount, 0)),
          total_paid: round2(fsess.reduce((a, b) => a + b.paid_amount, 0)),
          outstanding_balance: round2(fsess.reduce((a, b) => a + b.outstanding_amount, 0)),
        };
      })
      .sort((a, b) => b.total_coconuts - a.total_coconuts);

    return {
      totals: {
        totalSessions: sessions.length,
        totalCoconuts: sessions.reduce((a, b) => a + b.coconut_count, 0),
        totalCollectionValue: round2(sessions.reduce((a, b) => a + b.total_amount, 0)),
        totalReceived: round2(sessions.reduce((a, b) => a + b.paid_amount, 0)),
        totalOutstanding: round2(sessions.reduce((a, b) => a + b.outstanding_amount, 0)),
      },
      daily,
      weekly: daily,
      monthly,
      farmerReport,
    };
  },

  // ---------------- IOT & DEMO & EXPORT ----------------
  generateDeviceKey(user: User): { apiKey: string; prefix: string } {
    const db = loadDb();
    const u = db.users.find((x) => x.id === user.id);
    if (!u) throw new StoreError('User not found.', 404);
    const apiKey = `cp_live_${crypto.randomBytes(20).toString('hex')}`;
    const prefix = apiKey.slice(0, 14);
    u.device_api_key_hash = sha256Hex(apiKey);
    u.device_api_key_prefix = prefix;
    addAudit(db, user, user.id, 'device_key_rotate', 'user', user.id, 'Generated new IoT Smart Basket API key.');
    saveDb(db);
    return { apiKey, prefix };
  },

  ingestIotEvent(
    apiKey: string,
    payload: {
      device_id: string;
      event_id: string;
      detected_count: number;
      event_timestamp?: string;
      device_status?: string;
    },
  ) {
    const db = loadDb();
    const hash = sha256Hex(apiKey);
    const broker = db.users.find((u) => u.device_api_key_hash === hash);
    if (!broker) throw new StoreError('Invalid Device API Key.', 401);

    const existing = db.deviceEvents.find((e) => e.event_id === payload.event_id);
    if (existing) {
      return { ok: true, duplicate: true, appliedToSessionId: existing.session_id, updatedCount: null };
    }

    const active = db.sessions.find(
      (s) => s.broker_id === broker.id && s.session_status === 'In Progress',
    );
    let updatedCount: number | null = null;
    if (active) {
      active.coconut_count += Math.max(0, Math.round(payload.detected_count));
      active.confirmed_count = active.coconut_count;
      active.total_amount = round2(active.coconut_count * active.rate_per_coconut);
      active.outstanding_amount = round2(Math.max(active.total_amount - active.paid_amount, 0));
      updatedCount = active.coconut_count;
      db.countLogs.push({
        id: crypto.randomUUID(),
        session_id: active.id,
        detection_source: 'iot_device',
        detected_count: Math.round(payload.detected_count),
        confirmed_count: Math.round(payload.detected_count),
        confidence: 'iot_edge',
        correction_reason: `Device ${payload.device_id}`,
        created_at: nowIso(),
      });
    }

    db.deviceEvents.unshift({
      id: crypto.randomUUID(),
      broker_id: broker.id,
      device_id: payload.device_id,
      event_id: payload.event_id,
      farmer_id: active?.farmer_id || null,
      session_id: active?.id || null,
      detected_count: Math.round(payload.detected_count),
      event_timestamp: payload.event_timestamp || nowIso(),
      device_status: payload.device_status || 'online',
      created_at: nowIso(),
      session_code: active?.session_code || null,
    });
    saveDb(db);
    return { ok: true, duplicate: false, appliedToSessionId: active?.id || null, updatedCount };
  },

  listDeviceEvents(brokerId: string): DeviceEvent[] {
    const db = loadDb();
    return db.deviceEvents.filter((e) => e.broker_id === brokerId).slice(0, 50);
  },

  exportBrokerBackup(user: User) {
    const db = loadDb();
    db.reportsExportedCount += 1;
    addAudit(db, user, user.id, 'data_export', 'backup', user.id, 'Exported full JSON workspace backup.');
    saveDb(db);
    return {
      exported_at: nowIso(),
      broker: user,
      farmers: db.farmers.filter((f) => f.broker_id === user.id),
      farms: db.farms.filter((fm) => fm.broker_id === user.id),
      sessions: db.sessions.filter((s) => s.broker_id === user.id),
      payments: db.payments.filter((p) => p.broker_id === user.id),
    };
  },

  seedDemoData(user: User): { message: string } {
    const db = loadDb();
    if (db.farmers.some((f) => f.broker_id === user.id && f.is_demo === 1)) {
      return { message: 'Sample demo data is already loaded in your workspace.' };
    }
    const now = nowIso();
    const today = todayStr();
    const d1 = new Date();
    d1.setDate(d1.getDate() - 2);
    const twoDaysAgo = d1.toISOString().slice(0, 10);

    const demoSpecs = [
      { name: 'Muruganandam K (Sample)', mobile: '9842211001', village: 'Pollachi', district: 'Coimbatore', farm: 'Green Palm Grove', lat: 10.6581, lng: 77.0087, rate: 15, count: 120, paid: 1800, date: today },
      { name: 'Selvakumar R (Sample)', mobile: '9842211002', village: 'Anaimalai', district: 'Coimbatore', farm: 'Riverbend Coconut Estate', lat: 10.5832, lng: 76.9351, rate: 16, count: 150, paid: 1000, date: twoDaysAgo },
      { name: 'Lakshmi Narayanan (Sample)', mobile: '9842211003', village: 'Udumalpet', district: 'Tiruppur', farm: 'Sunrise Coconut Farm', lat: 10.5881, lng: 77.2478, rate: 17, count: 95, paid: 0, date: today },
    ];

    for (const spec of demoSpecs) {
      const myCount = db.farmers.filter((f) => f.broker_id === user.id).length;
      const farmer: Farmer = {
        id: crypto.randomUUID(),
        broker_id: user.id,
        farmer_code: `FARM-${String(myCount + 1).padStart(4, '0')}`,
        farmer_name: spec.name,
        mobile: spec.mobile,
        village: spec.village,
        district: spec.district,
        state: 'Tamil Nadu',
        pin_code: '642001',
        address: `${spec.village} Main Road`,
        farm_name: spec.farm,
        profile_photo_path: null,
        rate_per_coconut: spec.rate,
        notes: 'Sample demo farmer record',
        status: 'active',
        is_demo: 1,
        registration_date: spec.date,
        created_at: now,
        updated_at: now,
      };
      db.farmers.push(farmer);

      const farm: Farm = {
        id: crypto.randomUUID(),
        broker_id: user.id,
        farmer_id: farmer.id,
        farm_code: `GROVE-${String(db.farms.length + 1).padStart(4, '0')}`,
        farm_name: spec.farm,
        gps_latitude: spec.lat,
        gps_longitude: spec.lng,
        address: farmer.address,
        village: spec.village,
        district: spec.district,
        farm_photo_path: null,
        status: 'active',
        registration_date: spec.date,
        created_at: now,
        updated_at: now,
      };
      db.farms.push(farm);

      const total = round2(spec.count * spec.rate);
      const out = round2(total - spec.paid);
      const status: HarvestingSession['payment_status'] =
        spec.paid >= total ? 'Paid' : spec.paid > 0 ? 'Partially Paid' : 'Pending';
      const session: HarvestingSession = {
        id: crypto.randomUUID(),
        broker_id: user.id,
        farmer_id: farmer.id,
        farm_id: farm.id,
        session_code: `SES-DEMO-${String(db.sessions.length + 1).padStart(4, '0')}`,
        receipt_number: `RCP-DEMO-${String(db.receipts.length + 1).padStart(4, '0')}`,
        collection_date: spec.date,
        start_time: now,
        end_time: now,
        coconut_count: spec.count,
        ai_estimated_count: spec.count,
        confirmed_count: spec.count,
        manually_corrected: 0,
        rate_per_coconut: spec.rate,
        total_amount: total,
        paid_amount: spec.paid,
        outstanding_amount: out,
        payment_status: status,
        session_status: 'Completed',
        is_demo: 1,
        created_at: now,
        completed_at: now,
      };
      db.sessions.push(session);
      db.harvestRecords.unshift({
        id: crypto.randomUUID(),
        session_id: session.id,
        broker_id: user.id,
        farmer_id: farmer.id,
        farm_id: farm.id,
        coconut_count: spec.count,
        counting_method: 'gemini_vision',
        verification_status: 'verified',
        recorded_at: now,
      });
      db.receipts.push({
        id: crypto.randomUUID(),
        receipt_number: session.receipt_number!,
        broker_id: user.id,
        farmer_id: farmer.id,
        session_id: session.id,
        total_amount: total,
        paid_amount: spec.paid,
        outstanding_amount: out,
        pdf_storage_bucket: 'receipts',
        pdf_storage_path: null,
        generated_at: now,
      });
      if (spec.paid > 0) {
        db.payments.push({
          id: crypto.randomUUID(),
          broker_id: user.id,
          farmer_id: farmer.id,
          farm_id: farm.id,
          session_id: session.id,
          total_amount: total,
          amount: spec.paid,
          outstanding_after: out,
          payment_method: 'UPI',
          payment_date: spec.date,
          reference_number: `DEMO-UPI-${spec.count}`,
          notes: 'Sample demo payout',
          payment_status: status,
          is_adjustment: 0,
          created_at: now,
        });
      }
    }
    addAudit(db, user, user.id, 'demo_seed', 'workspace', user.id, 'Loaded sample demo farmers, farms, sessions, and payments.');
    saveDb(db);
    return { message: 'Loaded 3 sample demo farmers, farms, and completed harvest sessions.' };
  },

  clearDemoData(user: User): { message: string } {
    const db = loadDb();
    const demoFarmerIds = new Set(
      db.farmers.filter((f) => f.broker_id === user.id && f.is_demo === 1).map((f) => f.id),
    );
    const demoSessionIds = new Set(
      db.sessions.filter((s) => s.broker_id === user.id && s.is_demo === 1).map((s) => s.id),
    );
    db.payments = db.payments.filter((p) => !demoSessionIds.has(p.session_id));
    db.countLogs = db.countLogs.filter((l) => !demoSessionIds.has(l.session_id));
    db.harvestRecords = db.harvestRecords.filter((r) => !demoSessionIds.has(r.session_id));
    db.receipts = db.receipts.filter((r) => !demoSessionIds.has(r.session_id));
    db.sessions = db.sessions.filter((s) => !demoSessionIds.has(s.id));
    db.farms = db.farms.filter((fm) => !demoFarmerIds.has(fm.farmer_id));
    db.farmers = db.farmers.filter((f) => !demoFarmerIds.has(f.id));
    addAudit(db, user, user.id, 'demo_clear', 'workspace', user.id, 'Removed all sample demo records.');
    saveDb(db);
    return { message: 'All sample demo records have been removed.' };
  },

  // =========================================================================
  // CENTRALIZED SUPER ADMIN OPERATIONS (ALL BROKERS & PLATFORM VISIBILITY)
  // =========================================================================
  getAdminDashboard(range = 'all', customFrom?: string, customTo?: string): AdminDashboardData {
    const db = loadDb();
    const { from, to } = computeDateRange(range, customFrom, customTo);
    const completedAll = db.sessions
      .filter(
        (s) =>
          s.session_status === 'Completed' &&
          s.collection_date >= from &&
          s.collection_date <= to,
      )
      .map((s) => enrichSession(db, s));

    const brokers = db.users.filter((u) => u.role === 'broker' || u.role === 'super_admin');
    const paymentsInRange = db.payments.filter(
      (p) => p.payment_date >= from && p.payment_date <= to,
    );

    const totalHarvestValue = round2(completedAll.reduce((a, b) => a + b.total_amount, 0));
    const totalAmountPaid = round2(completedAll.reduce((a, b) => a + b.paid_amount, 0));
    const pendingPayments = round2(completedAll.reduce((a, b) => a + b.outstanding_amount, 0));

    // Charts
    const dailyMap = new Map<string, { coconuts: number; value: number }>();
    const monthlyMap = new Map<string, { coconuts: number; value: number }>();
    const brokerMap = new Map<string, { coconuts: number; value: number }>();
    const farmerMap = new Map<string, { coconuts: number; value: number }>();
    const farmMap = new Map<string, { coconuts: number; value: number }>();

    for (const s of completedAll) {
      const d = dailyMap.get(s.collection_date) || { coconuts: 0, value: 0 };
      d.coconuts += s.coconut_count;
      d.value = round2(d.value + s.total_amount);
      dailyMap.set(s.collection_date, d);

      const mKey = s.collection_date.slice(0, 7);
      const m = monthlyMap.get(mKey) || { coconuts: 0, value: 0 };
      m.coconuts += s.coconut_count;
      m.value = round2(m.value + s.total_amount);
      monthlyMap.set(mKey, m);

      const bName = s.broker_name || 'Broker';
      const bm = brokerMap.get(bName) || { coconuts: 0, value: 0 };
      bm.coconuts += s.coconut_count;
      bm.value = round2(bm.value + s.total_amount);
      brokerMap.set(bName, bm);

      const fName = s.farmer_name || 'Farmer';
      const fm = farmerMap.get(fName) || { coconuts: 0, value: 0 };
      fm.coconuts += s.coconut_count;
      fm.value = round2(fm.value + s.total_amount);
      farmerMap.set(fName, fm);

      const gName = s.farm_name || 'Unassigned Farm';
      const gm = farmMap.get(gName) || { coconuts: 0, value: 0 };
      gm.coconuts += s.coconut_count;
      gm.value = round2(gm.value + s.total_amount);
      farmMap.set(gName, gm);
    }

    const recentActivity = db.auditLogs.slice(0, 12).map((a) => {
      const u = a.user_id ? db.users.find((x) => x.id === a.user_id) : null;
      return { ...a, user_name: u?.name || 'System', user_email: u?.email || '' };
    });

    return {
      range,
      from,
      to,
      stats: {
        totalBrokers: brokers.filter((u) => u.role === 'broker').length,
        activeBrokers: brokers.filter((u) => u.role === 'broker' && u.account_status === 'active').length,
        totalFarmers: db.farmers.length,
        totalFarms: db.farms.length,
        totalSessions: completedAll.length,
        totalCoconuts: completedAll.reduce((a, b) => a + b.coconut_count, 0),
        totalHarvestValue,
        totalPaymentsCount: paymentsInRange.length,
        totalAmountPaid,
        pendingPayments,
        totalUploadedMedia: db.mediaFiles.length,
        totalReceipts: db.receipts.length,
        totalReportsExported: db.reportsExportedCount,
        activeAlerts: db.alerts.filter((a) => a.status !== 'resolved').length,
      },
      charts: {
        daily: Array.from(dailyMap.entries())
          .sort(([a], [b]) => a.localeCompare(b))
          .slice(-14)
          .map(([label, v]) => ({ label, ...v })),
        monthly: Array.from(monthlyMap.entries())
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([label, v]) => ({ label, ...v })),
        byBroker: Array.from(brokerMap.entries())
          .map(([name, v]) => ({ name, ...v }))
          .sort((a, b) => b.coconuts - a.coconuts)
          .slice(0, 8),
        byFarmer: Array.from(farmerMap.entries())
          .map(([name, v]) => ({ name, ...v }))
          .sort((a, b) => b.coconuts - a.coconuts)
          .slice(0, 8),
        byFarm: Array.from(farmMap.entries())
          .map(([name, v]) => ({ name, ...v }))
          .sort((a, b) => b.coconuts - a.coconuts)
          .slice(0, 8),
        paymentSplit: [
          { name: 'Paid', value: totalAmountPaid },
          { name: 'Pending', value: pendingPayments },
        ],
      },
      recentActivity,
      recentSessions: [...completedAll]
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 10),
    };
  },

  listBrokers(): BrokerRecord[] {
    const db = loadDb();
    return db.users
      .map((u) => {
        const bFarmers = db.farmers.filter((f) => f.broker_id === u.id);
        const bFarms = db.farms.filter((fm) => fm.broker_id === u.id);
        const bCompleted = db.sessions.filter(
          (s) => s.broker_id === u.id && s.session_status === 'Completed',
        );
        return {
          id: u.id,
          user_id: u.id,
          broker_code: u.broker_code,
          broker_name: u.name,
          business_name: u.business_name,
          email: u.email,
          phone: u.mobile,
          address: u.address || '',
          role: u.role,
          account_status: u.account_status,
          registration_date: u.created_at.slice(0, 10),
          created_at: u.created_at,
          total_farmers: bFarmers.length,
          total_farms: bFarms.length,
          total_sessions: bCompleted.length,
          total_coconuts: bCompleted.reduce((a, b) => a + b.coconut_count, 0),
          total_harvest_value: round2(bCompleted.reduce((a, b) => a + b.total_amount, 0)),
          total_paid: round2(bCompleted.reduce((a, b) => a + b.paid_amount, 0)),
          total_outstanding: round2(bCompleted.reduce((a, b) => a + b.outstanding_amount, 0)),
        };
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  },

  updateBrokerOrUserByAdmin(
    admin: User,
    targetUserId: string,
    patch: Partial<{
      name: string;
      business_name: string;
      mobile: string;
      address: string;
      account_status: AccountStatus;
      role: UserRole;
    }>,
  ): User {
    const db = loadDb();
    const target = db.users.find((u) => u.id === targetUserId);
    if (!target) throw new StoreError('User not found.', 404);
    if (target.id === admin.id && patch.account_status === 'suspended') {
      throw new StoreError('Super Admin cannot suspend their own account.', 400);
    }
    if (patch.name !== undefined) target.name = patch.name.trim();
    if (patch.business_name !== undefined) target.business_name = patch.business_name.trim();
    if (patch.mobile !== undefined) target.mobile = patch.mobile.trim();
    if (patch.address !== undefined) target.address = patch.address.trim();
    if (patch.account_status !== undefined) target.account_status = patch.account_status;
    if (patch.role !== undefined) target.role = patch.role;

    addAudit(
      db,
      admin,
      target.id,
      'admin_user_update',
      'user',
      target.id,
      `Admin updated ${target.email} (status=${target.account_status}, role=${target.role}).`,
    );
    saveDb(db);
    return sanitizeUser(target);
  },

  createBrokerByAdmin(
    admin: User,
    input: { name: string; email: string; password: string; business_name?: string; mobile?: string },
  ): User {
    const res = this.registerUser({
      name: input.name,
      email: input.email,
      password: input.password,
      businessName: input.business_name,
      mobile: input.mobile,
      bootstrapAdmin: false,
    });
    const db = loadDb();
    addAudit(
      db,
      admin,
      res.user.id,
      'admin_create_broker',
      'broker',
      res.user.id,
      `Super Admin created broker account ${res.user.name} (${res.user.email}).`,
    );
    saveDb(db);
    return res.user;
  },

  listHarvestRecords(filters: {
    search?: string;
    brokerId?: string;
    method?: string;
    page?: number;
    pageSize?: number;
  }) {
    const db = loadDb();
    let list = db.harvestRecords.map((r) => {
      const s = db.sessions.find((x) => x.id === r.session_id);
      const f = db.farmers.find((x) => x.id === r.farmer_id);
      const fm = r.farm_id ? db.farms.find((x) => x.id === r.farm_id) : null;
      const b = db.users.find((x) => x.id === r.broker_id);
      return {
        ...r,
        session_code: s?.session_code || '',
        farmer_name: f?.farmer_name || 'Unknown',
        farmer_code: f?.farmer_code || '',
        farm_name: fm?.farm_name || f?.farm_name || '',
        broker_name: b?.name || 'Broker',
      };
    });
    if (filters.brokerId) list = list.filter((r) => r.broker_id === filters.brokerId);
    if (filters.method) list = list.filter((r) => r.counting_method === filters.method);
    if (filters.search) {
      const q = filters.search.toLowerCase();
      list = list.filter(
        (r) =>
          (r.farmer_name || '').toLowerCase().includes(q) ||
          (r.session_code || '').toLowerCase().includes(q) ||
          (r.broker_name || '').toLowerCase().includes(q) ||
          (r.farm_name || '').toLowerCase().includes(q),
      );
    }
    const total = list.length;
    const page = Math.max(1, filters.page || 1);
    const pageSize = Math.min(100, Math.max(5, filters.pageSize || 20));
    const items = list.slice((page - 1) * pageSize, page * pageSize);
    return { items, total, page, pageSize };
  },

  listAlerts(filters: { status?: string; severity?: string }): AlertRecord[] {
    const db = loadDb();
    let list = db.alerts.map((a) => {
      const b = a.broker_id ? db.users.find((x) => x.id === a.broker_id) : null;
      const f = a.farmer_id ? db.farmers.find((x) => x.id === a.farmer_id) : null;
      const s = a.session_id ? db.sessions.find((x) => x.id === a.session_id) : null;
      return {
        ...a,
        broker_name: b?.name || 'Platform',
        farmer_name: f?.farmer_name,
        session_code: s?.session_code,
      };
    });
    if (filters.status && filters.status !== 'all') list = list.filter((a) => a.status === filters.status);
    if (filters.severity && filters.severity !== 'all') list = list.filter((a) => a.severity === filters.severity);
    return list;
  },

  updateAlertStatus(admin: User, alertId: string, status: 'acknowledged' | 'resolved'): AlertRecord {
    const db = loadDb();
    const alert = db.alerts.find((a) => a.id === alertId);
    if (!alert) throw new StoreError('Alert not found.', 404);
    alert.status = status;
    if (status === 'resolved') {
      alert.resolved_by = admin.id;
      alert.resolved_at = nowIso();
    }
    addAudit(
      db,
      admin,
      alert.broker_id,
      'alert_update',
      'alert',
      alert.id,
      `Admin marked alert "${alert.title}" as ${status}.`,
    );
    saveDb(db);
    return alert;
  },

  createAlert(
    brokerId: string | null,
    alert: Omit<AlertRecord, 'id' | 'broker_id' | 'status' | 'resolved_by' | 'resolved_at' | 'created_at'>,
  ): AlertRecord {
    const db = loadDb();
    const row = addAlert(db, { ...alert, broker_id: brokerId });
    saveDb(db);
    return row;
  },

  listAuditLogs(filters: { search?: string; brokerId?: string; page?: number; pageSize?: number }) {
    const db = loadDb();
    let list = db.auditLogs.map((a) => {
      const u = a.user_id ? db.users.find((x) => x.id === a.user_id) : null;
      const b = a.broker_id ? db.users.find((x) => x.id === a.broker_id) : null;
      return {
        ...a,
        user_name: u?.name || 'System',
        user_email: u?.email || '',
        broker_name: b?.name || '',
      };
    });
    if (filters.brokerId) list = list.filter((a) => a.broker_id === filters.brokerId);
    if (filters.search) {
      const q = filters.search.toLowerCase();
      list = list.filter(
        (a) =>
          a.action.toLowerCase().includes(q) ||
          a.description.toLowerCase().includes(q) ||
          (a.user_name || '').toLowerCase().includes(q) ||
          a.entity_type.toLowerCase().includes(q),
      );
    }
    const total = list.length;
    const page = Math.max(1, filters.page || 1);
    const pageSize = Math.min(100, Math.max(10, filters.pageSize || 25));
    return { items: list.slice((page - 1) * pageSize, page * pageSize), total, page, pageSize };
  },

  getPlatformSettings(): PlatformSettings {
    return loadDb().platformSettings;
  },

  updatePlatformSettings(admin: User, patch: Partial<PlatformSettings>): PlatformSettings {
    const db = loadDb();
    db.platformSettings = {
      ...db.platformSettings,
      ...patch,
      updated_at: nowIso(),
    };
    addAudit(db, admin, null, 'admin_settings_update', 'platform_settings', '1', 'Updated platform settings.');
    saveDb(db);
    return db.platformSettings;
  },
};
