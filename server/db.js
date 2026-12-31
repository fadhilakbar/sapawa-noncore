import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(__dirname, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });

export const localDb = new DatabaseSync(path.join(dataDir, 'hub.sqlite'));

localDb.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'CS',
    password_hash TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );
  CREATE TABLE IF NOT EXISTS threads_meta (
    phone TEXT PRIMARY KEY,
    assigned_to TEXT,
    ticket_status TEXT NOT NULL DEFAULT 'OPEN',
    tag TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    last_read_id INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    phone TEXT NOT NULL,
    member_name TEXT,
    direction TEXT NOT NULL,
    kind TEXT NOT NULL,
    body TEXT NOT NULL,
    status TEXT NOT NULL,
    error_message TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );
  CREATE TABLE IF NOT EXISTS templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );
  CREATE TABLE IF NOT EXISTS wa_jid_cache (
    phone TEXT PRIMARY KEY,
    exists_wa INTEGER NOT NULL,
    checked_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );
  CREATE TABLE IF NOT EXISTS system_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    level TEXT NOT NULL,
    module TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );
  CREATE TABLE IF NOT EXISTS contacts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nama TEXT NOT NULL,
    phone TEXT NOT NULL,
    phone_normalized TEXT NOT NULL UNIQUE,
    notes TEXT NOT NULL DEFAULT '',
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );
  CREATE TABLE IF NOT EXISTS contact_groups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL DEFAULT '',
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );
  CREATE TABLE IF NOT EXISTS contact_group_members (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    group_id INTEGER NOT NULL,
    nama TEXT NOT NULL,
    phone TEXT NOT NULL,
    phone_normalized TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY(group_id) REFERENCES contact_groups(id) ON DELETE CASCADE
  );
`);

for (const col of [
  "ALTER TABLE threads_meta ADD COLUMN tag TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE threads_meta ADD COLUMN notes TEXT NOT NULL DEFAULT ''",
  'ALTER TABLE threads_meta ADD COLUMN last_read_id INTEGER NOT NULL DEFAULT 0'
]) {
  try { localDb.exec(col); } catch {}
}

export function normalizePhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export function isValidWaPhone(raw) {
  const norm = normalizePhone(raw);
  return /^628\d{7,13}$/.test(norm) || /^[1-9]\d{8,14}$/.test(norm);
}

const defaults = {
  institution_name: process.env.INSTITUTION_NAME || 'SapaWA Broadcast',
  antiban_min_delay_ms: '4000',
  antiban_max_delay_ms: '9000',
  antiban_daily_limit: '350',
  antiban_hourly_limit: '60',
  antiban_batch_size: '20',
  antiban_batch_pause_ms: '45000',
  antiban_start_hour: '7',
  antiban_end_hour: '21',
  antiban_typing_sim: 'true',
  antiban_check_jid: 'true'
};

export const DEFAULT_SETTINGS = defaults;

const insertDefault = localDb.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
for (const [k, v] of Object.entries(defaults)) {
  insertDefault.run(k, v);
}

const tplCount = localDb.prepare('SELECT COUNT(*) AS cnt FROM templates').get();
if (tplCount.cnt === 0) {
  const insTpl = localDb.prepare('INSERT INTO templates (name, category, body) VALUES (?, ?, ?)');
  insTpl.run('Pengumuman Umum', 'INFO', 'Yth. Bapak/Ibu {nama}, kami informasikan layanan kantor buka Senin-Jumat pukul 08.00-16.00. Hubungi kami jika membutuhkan bantuan.');
  insTpl.run('Promo / Penawaran', 'PROMO', '{Halo|Salam hangat} {nama}, jangan lewatkan penawaran terbaru kami bulan ini. Balas pesan ini untuk informasi lebih lanjut.');
  insTpl.run('Pengingat', 'INFO', 'Yth. {nama}, ini adalah pesan pengingat penting dari kami. Terima kasih atas perhatiannya.');
}

const userCount = localDb.prepare('SELECT COUNT(*) AS cnt FROM users').get();
if (userCount.cnt === 0) {
  const adminUser = (process.env.ADMIN_USERNAME || 'admin').trim();
  const adminPass = process.env.ADMIN_PASSWORD || 'admin123';
  const existingHash = localDb.prepare("SELECT value FROM settings WHERE key = 'admin_password_hash'").get()?.value;
  let pwdHash = existingHash;
  if (!pwdHash) {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(adminPass, salt, 64).toString('hex');
    pwdHash = `${salt}:${hash}`;
  }
  localDb.prepare('INSERT INTO users (username, full_name, role, password_hash, is_active) VALUES (?, ?, ?, ?, 1)')
    .run(adminUser, 'Administrator', 'ADMIN', pwdHash);
}

export function getSetting(key, fallback = '') {
  const row = localDb.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

export function setSetting(key, value) {
  localDb.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, String(value));
}

export function getAllSettings() {
  const rows = localDb.prepare('SELECT key, value FROM settings').all();
  const out = {};
  for (const r of rows) {
    if (r.key === 'admin_password_hash') continue;
    out[r.key] = r.value;
  }
  return out;
}

export function logSystem(level, moduleName, message) {
  try {
    const cleanMsg = String(message || '').slice(0, 600);
    localDb.prepare('INSERT INTO system_logs (level, module, message) VALUES (?, ?, ?)').run(level, moduleName, cleanMsg);
    localDb.prepare('DELETE FROM system_logs WHERE id <= (SELECT COALESCE(MAX(id), 0) - 1000 FROM system_logs)').run();
  } catch {
  }
}
