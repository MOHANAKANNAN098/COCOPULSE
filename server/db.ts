import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'cococount.sqlite');
export const db = new DatabaseSync(dbPath);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    business_name TEXT NOT NULL DEFAULT 'COCOPULSE Trading Co.',
    mobile TEXT NOT NULL DEFAULT '',
    currency TEXT NOT NULL DEFAULT 'INR',
    default_rate REAL NOT NULL DEFAULT 15,
    language TEXT NOT NULL DEFAULT 'en',
    theme TEXT NOT NULL DEFAULT 'light',
    device_api_key_hash TEXT,
    device_api_key_prefix TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS farmers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    broker_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    farmer_code TEXT NOT NULL,
    farmer_name TEXT NOT NULL,
    mobile TEXT NOT NULL,
    village TEXT NOT NULL,
    district TEXT NOT NULL,
    address TEXT NOT NULL DEFAULT '',
    farm_name TEXT NOT NULL DEFAULT '',
    rate_per_coconut REAL NOT NULL CHECK (rate_per_coconut > 0),
    notes TEXT NOT NULL DEFAULT '',
    is_demo INTEGER NOT NULL DEFAULT 0,
    registration_date TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (broker_id, farmer_code)
  );

  CREATE TABLE IF NOT EXISTS harvesting_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    broker_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    farmer_id INTEGER NOT NULL REFERENCES farmers(id) ON DELETE CASCADE,
    session_code TEXT NOT NULL UNIQUE,
    receipt_number TEXT UNIQUE,
    collection_date TEXT NOT NULL,
    coconut_count INTEGER NOT NULL DEFAULT 0 CHECK (coconut_count >= 0),
    ai_estimated_count INTEGER NOT NULL DEFAULT 0 CHECK (ai_estimated_count >= 0),
    manually_corrected INTEGER NOT NULL DEFAULT 0,
    rate_per_coconut REAL NOT NULL CHECK (rate_per_coconut > 0),
    total_amount REAL NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
    paid_amount REAL NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
    outstanding_amount REAL NOT NULL DEFAULT 0,
    payment_status TEXT NOT NULL DEFAULT 'Pending' CHECK (payment_status IN ('Pending', 'Partially Paid', 'Paid')),
    session_status TEXT NOT NULL DEFAULT 'In Progress' CHECK (session_status IN ('In Progress', 'Completed', 'Cancelled')),
    is_demo INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    completed_at TEXT
  );

  CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    broker_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    farmer_id INTEGER NOT NULL REFERENCES farmers(id) ON DELETE CASCADE,
    session_id INTEGER NOT NULL REFERENCES harvesting_sessions(id) ON DELETE CASCADE,
    amount REAL NOT NULL CHECK (amount > 0),
    payment_method TEXT NOT NULL CHECK (payment_method IN ('Cash', 'UPI', 'Bank Transfer', 'Other')),
    payment_date TEXT NOT NULL,
    reference_number TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    is_adjustment INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS count_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL REFERENCES harvesting_sessions(id) ON DELETE CASCADE,
    detection_source TEXT NOT NULL CHECK (
      detection_source IN (
        'gemini_vision',
        'camera_capture',
        'manual',
        'demo_counter',
        'iot_device',
        'custom_yolo',
        'post_completion_correction'
      )
    ),
    detected_count INTEGER NOT NULL DEFAULT 0,
    confirmed_count INTEGER NOT NULL DEFAULT 0,
    confidence TEXT NOT NULL DEFAULT '',
    correction_reason TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS device_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    broker_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_id TEXT NOT NULL,
    event_id TEXT NOT NULL UNIQUE,
    farmer_id INTEGER REFERENCES farmers(id) ON DELETE SET NULL,
    session_id INTEGER REFERENCES harvesting_sessions(id) ON DELETE SET NULL,
    detected_count INTEGER NOT NULL CHECK (detected_count >= 0),
    event_timestamp TEXT NOT NULL,
    device_status TEXT NOT NULL DEFAULT 'online',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_farmers_broker ON farmers(broker_id);
  CREATE INDEX IF NOT EXISTS idx_sessions_broker_date ON harvesting_sessions(broker_id, collection_date);
  CREATE INDEX IF NOT EXISTS idx_sessions_farmer ON harvesting_sessions(farmer_id);
  CREATE INDEX IF NOT EXISTS idx_payments_session ON payments(session_id);
  CREATE INDEX IF NOT EXISTS idx_payments_broker ON payments(broker_id);
  CREATE INDEX IF NOT EXISTS idx_count_logs_session ON count_logs(session_id);
  CREATE INDEX IF NOT EXISTS idx_device_events_broker ON device_events(broker_id);
`);

export function generateNextFarmerCode(brokerId: number): string {
  const rows = db
    .prepare('SELECT farmer_code FROM farmers WHERE broker_id = ?')
    .all(brokerId) as { farmer_code: string }[];
  let maxNum = 0;
  for (const row of rows) {
    const match = /^FARM-(\d+)$/.exec(row.farmer_code);
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `FARM-${String(maxNum + 1).padStart(4, '0')}`;
}

export function generateSessionCode(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const datePart = `${y}${m}${d}`;
  const prefix = `HARV-${datePart}-`;
  const rows = db
    .prepare('SELECT session_code FROM harvesting_sessions WHERE session_code LIKE ?')
    .all(`${prefix}%`) as { session_code: string }[];
  let maxNum = 0;
  for (const row of rows) {
    const suffix = row.session_code.slice(prefix.length);
    const n = Number.parseInt(suffix, 10);
    if (!Number.isNaN(n) && n > maxNum) maxNum = n;
  }
  return `${prefix}${String(maxNum + 1).padStart(4, '0')}`;
}

export function generateReceiptNumber(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const datePart = `${y}${m}${d}`;
  const prefix = `RCPT-${datePart}-`;
  const rows = db
    .prepare('SELECT receipt_number FROM harvesting_sessions WHERE receipt_number LIKE ?')
    .all(`${prefix}%`) as { receipt_number: string }[];
  let maxNum = 0;
  for (const row of rows) {
    const suffix = row.receipt_number.slice(prefix.length);
    const n = Number.parseInt(suffix, 10);
    if (!Number.isNaN(n) && n > maxNum) maxNum = n;
  }
  return `${prefix}${String(maxNum + 1).padStart(4, '0')}`;
}

export function computePaymentStatus(totalAmount: number, paidAmount: number): 'Pending' | 'Partially Paid' | 'Paid' {
  const total = Math.round(totalAmount * 100) / 100;
  const paid = Math.round(paidAmount * 100) / 100;
  if (total === 0) return 'Paid';
  if (paid <= 0) return 'Pending';
  if (paid >= total) return 'Paid';
  return 'Partially Paid';
}

export function runTransaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback errors if transaction already aborted
    }
    throw error;
  }
}
