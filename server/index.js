import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envFile);
}

import { DEFAULT_TEMPLATES, localDb, getSetting, setSetting, getAllSettings, logSystem, normalizePhone, isValidWaPhone } from './db.js';
import { authenticateUser, hashPassword, issueToken, verifyToken, requireAdmin, requireAuth, updateOwnPassword } from './auth.js';
import { buildExcelReport, buildPdfReport, buildContactsTemplateXlsx, parseContactsXlsx } from './export.js';
import { startWhatsApp, logoutWhatsApp, getWaStatus, enqueueMessage } from './wa.js';
import { attachWebSocket } from './ws.js';

const app = express();
const PORT = Number(process.env.PORT) || 3010;
const MAX_MEDIA_BASE64 = 20 * 1024 * 1024;
const ALLOWED_MIME_PREFIXES = ['image/'];
const ALLOWED_MIMES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/csv',
  'application/zip'
]);

app.use(express.json({ limit: '25mb' }));

function validateMedia(media) {
  if (!media?.base64) return null;
  const base64 = String(media.base64);
  if (base64.length > MAX_MEDIA_BASE64) {
    throw new Error('Ukuran lampiran melebihi batas 15 MB');
  }
  const mimetype = String(media.mimetype || 'application/octet-stream').toLowerCase();
  const isImage = ALLOWED_MIME_PREFIXES.some((p) => mimetype.startsWith(p));
  if (!isImage && !ALLOWED_MIMES.has(mimetype)) {
    throw new Error('Format lampiran tidak didukung (gunakan gambar, PDF, DOCX, XLSX, PPTX, TXT, CSV, ZIP)');
  }
  const fileName = path.basename(String(media.fileName || 'lampiran')).slice(0, 120) || 'lampiran';
  return { base64, mimetype, fileName };
}

function parsePage(q, defaultLimit = 25) {
  const limit = Math.min(Math.max(Number(q?.limit) || defaultLimit, 1), 200);
  const page = Math.max(Number(q?.page) || 1, 1);
  return { page, limit, offset: (page - 1) * limit };
}

function parseBulkEntries(bulkText) {
  const entries = [];
  for (const rawLine of String(bulkText || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const parts = line.split(/[,|\t;]+/).map((s) => s.trim()).filter(Boolean);
    if (parts.length >= 2) {
      const firstIsPhone = /^(\+?62|0|8)\d{7,}$/.test(parts[0].replace(/\D/g, ''));
      entries.push(firstIsPhone
        ? { nama: parts[1], phone: parts[0], notes: parts[2] || '' }
        : { nama: parts[0], phone: parts[1], notes: parts[2] || '' });
    } else {
      entries.push({ nama: parts[0], phone: parts[0], notes: '' });
    }
  }
  return entries;
}

app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body || {};
  const user = authenticateUser(username, password);
  if (!user) {
    return res.status(401).json({ error: 'Username atau password salah' });
  }
  res.json({ token: issueToken(user), user: { id: user.id, username: user.username, fullName: user.full_name, role: user.role } });
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, wa: getWaStatus().status });
});

app.use('/api', requireAuth);

app.get('/api/auth/me', (req, res) => {
  res.json({ id: req.user.id, username: req.user.sub, fullName: req.user.fullName, role: req.user.role });
});

app.post('/api/auth/change-password', (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  try {
    updateOwnPassword(req.user.id, currentPassword, newPassword);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/overview', (_req, res) => {
  const sentToday = localDb.prepare(
    "SELECT COUNT(*) AS cnt FROM messages WHERE direction = 'OUT' AND status = 'SENT' AND date(created_at) = date('now', 'localtime')"
  ).get().cnt;
  const failedToday = localDb.prepare(
    "SELECT COUNT(*) AS cnt FROM messages WHERE direction = 'OUT' AND status = 'FAILED' AND date(created_at) = date('now', 'localtime')"
  ).get().cnt;
  const inboxToday = localDb.prepare(
    "SELECT COUNT(*) AS cnt FROM messages WHERE direction = 'IN' AND date(created_at) = date('now', 'localtime')"
  ).get().cnt;
  const contactsCount = localDb.prepare('SELECT COUNT(*) AS cnt FROM contacts WHERE is_active = 1').get().cnt;
  const groupsCount = localDb.prepare('SELECT COUNT(*) AS cnt FROM contact_groups WHERE is_active = 1').get().cnt;

  res.json({
    wa: getWaStatus(),
    stats: { sentToday, failedToday, inboxToday, contactsCount, groupsCount },
    institutionName: getSetting('institution_name', 'SapaWA Broadcast')
  });
});

app.post('/api/wa/connect', requireAdmin, async (_req, res) => {
  await startWhatsApp();
  res.json(getWaStatus());
});

app.post('/api/wa/logout', requireAdmin, async (_req, res) => {
  await logoutWhatsApp();
  res.json(getWaStatus());
});

app.post('/api/wa/send', async (req, res) => {
  const { phone, message, memberName, media } = req.body || {};
  if (!phone || (!message && !media?.base64)) {
    return res.status(400).json({ error: 'Nomor dan pesan atau lampiran wajib diisi' });
  }
  try {
    const cleanMedia = validateMedia(media);
    await enqueueMessage(phone, String(message || ''), memberName || null, 'MANUAL', cleanMedia);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/inbox/threads', (_req, res) => {
  const rows = localDb.prepare(`
    SELECT m.phone,
           COALESCE(
             (SELECT c.nama FROM contacts c WHERE c.phone_normalized = m.phone LIMIT 1),
             MAX(CASE WHEN m.member_name IS NOT NULL AND m.member_name <> '' THEN m.member_name END),
             m.phone
           ) AS member_name,
           MAX(m.created_at) AS last_at,
           (SELECT body FROM messages m2 WHERE m2.phone = m.phone ORDER BY m2.id DESC LIMIT 1) AS last_body,
           COUNT(*) AS total_messages,
           tm.assigned_to,
           COALESCE(tm.ticket_status, 'OPEN') AS ticket_status,
           COALESCE(tm.tag, '') AS tag,
           COALESCE(tm.notes, '') AS notes,
           (SELECT COUNT(*) FROM messages m3 WHERE m3.phone = m.phone AND m3.direction = 'IN' AND m3.id > COALESCE(tm.last_read_id, 0)) AS unread_count
    FROM messages m
    LEFT JOIN threads_meta tm ON tm.phone = m.phone
    GROUP BY m.phone
    ORDER BY MAX(m.id) DESC
    LIMIT 100
  `).all();
  res.json(rows);
});

app.post('/api/inbox/threads/:phone/read', (req, res) => {
  const phone = req.params.phone;
  const maxId = localDb.prepare('SELECT COALESCE(MAX(id), 0) AS max_id FROM messages WHERE phone = ?').get(phone).max_id;
  localDb.prepare(`
    INSERT INTO threads_meta (phone, last_read_id, updated_at)
    VALUES (?, ?, datetime('now', 'localtime'))
    ON CONFLICT(phone) DO UPDATE SET last_read_id = MAX(threads_meta.last_read_id, excluded.last_read_id)
  `).run(phone, maxId);
  res.json({ ok: true });
});

app.patch('/api/inbox/threads/:phone/meta', (req, res) => {
  const phone = req.params.phone;
  const existing = localDb.prepare('SELECT * FROM threads_meta WHERE phone = ?').get(phone);
  const tag = req.body?.tag !== undefined ? String(req.body.tag).trim() : (existing?.tag || '');
  const notes = req.body?.notes !== undefined ? String(req.body.notes) : (existing?.notes || '');
  localDb.prepare(`
    INSERT INTO threads_meta (phone, tag, notes, updated_at)
    VALUES (?, ?, ?, datetime('now', 'localtime'))
    ON CONFLICT(phone) DO UPDATE SET tag = excluded.tag, notes = excluded.notes, updated_at = excluded.updated_at
  `).run(phone, tag, notes);
  res.json({ ok: true, tag, notes });
});

app.post('/api/inbox/threads/:phone/claim', (req, res) => {
  const phone = req.params.phone;
  localDb.prepare(`
    INSERT INTO threads_meta (phone, assigned_to, ticket_status, updated_at)
    VALUES (?, ?, 'CLAIMED', datetime('now', 'localtime'))
    ON CONFLICT(phone) DO UPDATE SET assigned_to = excluded.assigned_to, ticket_status = 'CLAIMED', updated_at = excluded.updated_at
  `).run(phone, req.user.sub);
  res.json({ ok: true, assigned_to: req.user.sub, ticket_status: 'CLAIMED' });
});

app.post('/api/inbox/threads/:phone/resolve', (req, res) => {
  const phone = req.params.phone;
  localDb.prepare(`
    INSERT INTO threads_meta (phone, assigned_to, ticket_status, updated_at)
    VALUES (?, ?, 'RESOLVED', datetime('now', 'localtime'))
    ON CONFLICT(phone) DO UPDATE SET ticket_status = 'RESOLVED', updated_at = excluded.updated_at
  `).run(phone, req.user.sub);
  res.json({ ok: true, ticket_status: 'RESOLVED' });
});

app.post('/api/inbox/threads/:phone/reopen', (req, res) => {
  const phone = req.params.phone;
  localDb.prepare(`
    INSERT INTO threads_meta (phone, assigned_to, ticket_status, updated_at)
    VALUES (?, NULL, 'OPEN', datetime('now', 'localtime'))
    ON CONFLICT(phone) DO UPDATE SET assigned_to = NULL, ticket_status = 'OPEN', updated_at = excluded.updated_at
  `).run(phone);
  res.json({ ok: true, assigned_to: null, ticket_status: 'OPEN' });
});

app.get('/api/inbox/threads/:phone', (req, res) => {
  const rows = localDb.prepare(
    'SELECT id, phone, member_name, direction, kind, body, status, error_message, created_at FROM messages WHERE phone = ? ORDER BY id ASC LIMIT 200'
  ).all(req.params.phone);
  res.json(rows);
});

app.get('/api/reports', (req, res) => {
  const endDate = String(req.query.endDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const startDefault = new Date(Date.now() - 29 * 86400_000).toISOString().slice(0, 10);
  const startDate = String(req.query.startDate || startDefault).slice(0, 10);

  const summary = localDb.prepare(`
    SELECT
      SUM(CASE WHEN direction = 'OUT' AND status = 'SENT' THEN 1 ELSE 0 END) AS total_sent,
      SUM(CASE WHEN direction = 'OUT' AND status = 'FAILED' THEN 1 ELSE 0 END) AS total_failed,
      SUM(CASE WHEN direction = 'IN' THEN 1 ELSE 0 END) AS total_in,
      SUM(CASE WHEN kind = 'BLAST' AND status = 'SENT' THEN 1 ELSE 0 END) AS total_blast,
      SUM(CASE WHEN kind = 'MANUAL' AND status = 'SENT' THEN 1 ELSE 0 END) AS total_manual
    FROM messages
    WHERE date(created_at) BETWEEN ? AND ?
  `).get(startDate, endDate);

  const daily = localDb.prepare(`
    SELECT date(created_at) AS tgl,
      SUM(CASE WHEN direction = 'OUT' AND status = 'SENT' THEN 1 ELSE 0 END) AS sent,
      SUM(CASE WHEN direction = 'OUT' AND status = 'FAILED' THEN 1 ELSE 0 END) AS failed,
      SUM(CASE WHEN direction = 'IN' THEN 1 ELSE 0 END) AS incoming
    FROM messages
    WHERE date(created_at) BETWEEN ? AND ?
    GROUP BY date(created_at)
    ORDER BY tgl ASC
  `).all(startDate, endDate);

  const byKind = localDb.prepare(`
    SELECT kind,
      SUM(CASE WHEN status = 'SENT' OR status = 'RECEIVED' THEN 1 ELSE 0 END) AS ok_count,
      SUM(CASE WHEN status = 'FAILED' THEN 1 ELSE 0 END) AS fail_count
    FROM messages
    WHERE date(created_at) BETWEEN ? AND ?
    GROUP BY kind
    ORDER BY (ok_count + fail_count) DESC
  `).all(startDate, endDate);

  res.json({ startDate, endDate, summary, daily, byKind });
});

app.get('/api/reports/export', async (req, res) => {
  const endDate = String(req.query.endDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const startDefault = new Date(Date.now() - 29 * 86400_000).toISOString().slice(0, 10);
  const startDate = String(req.query.startDate || startDefault).slice(0, 10);
  const format = String(req.query.format || 'xlsx').toLowerCase();
  const institution = getSetting('institution_name', 'SapaWA Broadcast');

  const summary = localDb.prepare(`
    SELECT
      SUM(CASE WHEN direction = 'OUT' AND status = 'SENT' THEN 1 ELSE 0 END) AS total_sent,
      SUM(CASE WHEN direction = 'OUT' AND status = 'FAILED' THEN 1 ELSE 0 END) AS total_failed,
      SUM(CASE WHEN direction = 'IN' THEN 1 ELSE 0 END) AS total_in,
      SUM(CASE WHEN kind = 'BLAST' AND status = 'SENT' THEN 1 ELSE 0 END) AS total_blast,
      SUM(CASE WHEN kind = 'MANUAL' AND status = 'SENT' THEN 1 ELSE 0 END) AS total_manual
    FROM messages
    WHERE date(created_at) BETWEEN ? AND ?
  `).get(startDate, endDate);

  const byKind = localDb.prepare(`
    SELECT kind,
      SUM(CASE WHEN status = 'SENT' OR status = 'RECEIVED' THEN 1 ELSE 0 END) AS ok_count,
      SUM(CASE WHEN status = 'FAILED' THEN 1 ELSE 0 END) AS fail_count
    FROM messages
    WHERE date(created_at) BETWEEN ? AND ?
    GROUP BY kind
    ORDER BY (ok_count + fail_count) DESC
  `).all(startDate, endDate);

  const rows = localDb.prepare(`
    SELECT id, created_at, phone, COALESCE(member_name, '') AS member_name, direction, kind, status, COALESCE(error_message, '') AS error_message, body
    FROM messages
    WHERE date(created_at) BETWEEN ? AND ?
    ORDER BY id DESC
    LIMIT 5000
  `).all(startDate, endDate);

  try {
    if (format === 'pdf') {
      const pdfBuf = await buildPdfReport({ institution, startDate, endDate, summary, rows });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="sapawa-report-${startDate}-sd-${endDate}.pdf"`);
      return res.send(pdfBuf);
    }
    const xlsxBuf = await buildExcelReport({ institution, startDate, endDate, summary, rows, byKind });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="sapawa-report-${startDate}-sd-${endDate}.xlsx"`);
    return res.send(xlsxBuf);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/logs', (req, res) => {
  const tab = String(req.query.tab || 'messages');
  const search = String(req.query.search || '').trim();
  const { page, limit, offset } = parsePage(req.query, 25);

  if (tab === 'system') {
    if (req.user?.role !== 'ADMIN') return res.json({ rows: [], total: 0, page, limit, totalPages: 1 });
    const level = String(req.query.level || 'ALL');
    const where = [];
    const params = [];
    if (level !== 'ALL') {
      where.push('level = ?');
      params.push(level);
    }
    if (search) {
      const like = `%${search}%`;
      where.push('(module LIKE ? OR message LIKE ?)');
      params.push(like, like);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = localDb.prepare(`SELECT COUNT(*) AS cnt FROM system_logs ${whereSql}`).get(...params).cnt;
    const rows = localDb.prepare(`SELECT * FROM system_logs ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`).all(...params, limit, offset);
    return res.json({ rows, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) });
  }

  const kind = String(req.query.kind || 'ALL');
  const where = [];
  const params = [];
  if (kind !== 'ALL') {
    where.push('kind = ?');
    params.push(kind);
  }
  if (search) {
    const like = `%${search}%`;
    where.push('(phone LIKE ? OR member_name LIKE ? OR body LIKE ?)');
    params.push(like, like, like);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = localDb.prepare(`SELECT COUNT(*) AS cnt FROM messages ${whereSql}`).get(...params).cnt;
  const rows = localDb.prepare(`SELECT * FROM messages ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`).all(...params, limit, offset);
  res.json({ rows, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) });
});

app.delete('/api/system-logs', requireAdmin, (_req, res) => {
  localDb.prepare('DELETE FROM system_logs').run();
  res.json({ ok: true });
});

app.get('/api/templates', (_req, res) => {
  res.json(localDb.prepare('SELECT * FROM templates ORDER BY id DESC').all());
});

app.post('/api/templates', (req, res) => {
  const { name, category, body } = req.body || {};
  if (!name || !body) return res.status(400).json({ error: 'Nama dan isi template wajib diisi' });
  const info = localDb.prepare('INSERT INTO templates (name, category, body) VALUES (?, ?, ?)').run(
    String(name).trim(),
    String(category || 'UMUM').trim().toUpperCase(),
    String(body).trim()
  );
  res.json({ id: info.lastInsertRowid });
});

app.delete('/api/templates/:id', (req, res) => {
  localDb.prepare('DELETE FROM templates WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

app.post('/api/templates/reset', (_req, res) => {
  localDb.prepare('DELETE FROM templates').run();
  const ins = localDb.prepare('INSERT INTO templates (name, category, body) VALUES (?, ?, ?)');
  for (const t of DEFAULT_TEMPLATES) {
    ins.run(t.name, t.category, t.body);
  }
  res.json(localDb.prepare('SELECT * FROM templates ORDER BY id ASC').all());
});

app.get('/api/templates-xlsx/contacts', async (_req, res) => {
  const buf = await buildContactsTemplateXlsx();
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="template-kontak.xlsx"');
  res.send(buf);
});

app.get('/api/contacts', (req, res) => {
  const search = String(req.query.search || '').trim();
  const activeOnly = req.query.activeOnly === 'true';
  const { page, limit, offset } = parsePage(req.query, 25);
  const where = [];
  const params = [];
  if (activeOnly) where.push('is_active = 1');
  if (search) {
    const like = `%${search}%`;
    where.push('(nama LIKE ? OR phone_normalized LIKE ? OR notes LIKE ?)');
    params.push(like, like, like);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = localDb.prepare(`SELECT COUNT(*) AS cnt FROM contacts ${whereSql}`).get(...params).cnt;
  const rows = localDb.prepare(`SELECT * FROM contacts ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`).all(...params, limit, offset);
  res.json({ rows, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) });
});

app.post('/api/contacts', (req, res) => {
  const entries = [];
  if (Array.isArray(req.body?.items)) {
    for (const it of req.body.items) {
      if (it?.phone) entries.push({ nama: String(it.nama || it.phone).trim(), phone: String(it.phone).trim(), notes: String(it.notes || '').trim() });
    }
  } else if (typeof req.body?.bulkText === 'string' && req.body.bulkText.trim()) {
    entries.push(...parseBulkEntries(req.body.bulkText));
  } else if (req.body?.phone) {
    entries.push({ nama: String(req.body.nama || req.body.phone).trim(), phone: String(req.body.phone).trim(), notes: String(req.body.notes || '').trim() });
  }

  let added = 0;
  let invalid = 0;
  let duplicate = 0;
  const checkStmt = localDb.prepare('SELECT id FROM contacts WHERE phone_normalized = ?');
  const insertStmt = localDb.prepare('INSERT INTO contacts (nama, phone, phone_normalized, notes, is_active) VALUES (?, ?, ?, ?, 1)');

  for (const item of entries) {
    const norm = normalizePhone(item.phone);
    if (!isValidWaPhone(norm)) {
      invalid += 1;
      continue;
    }
    if (checkStmt.get(norm)) {
      duplicate += 1;
      continue;
    }
    insertStmt.run(item.nama || norm, item.phone, norm, item.notes || '');
    added += 1;
  }
  if (added === 0 && invalid > 0 && duplicate === 0) {
    return res.status(400).json({ error: 'Nomor HP tidak valid (gunakan format 08... / 628...)' });
  }
  res.json({ added, duplicate, invalid });
});

app.post('/api/contacts/import-xlsx', async (req, res) => {
  const base64 = String(req.body?.fileBase64 || '');
  if (!base64) return res.status(400).json({ error: 'File Excel kosong' });
  try {
    const rows = await parseContactsXlsx(Buffer.from(base64, 'base64'));
    let added = 0;
    let duplicate = 0;
    let invalid = 0;
    const checkStmt = localDb.prepare('SELECT id FROM contacts WHERE phone_normalized = ?');
    const insertStmt = localDb.prepare('INSERT INTO contacts (nama, phone, phone_normalized, notes, is_active) VALUES (?, ?, ?, ?, 1)');
    for (const item of rows) {
      const norm = normalizePhone(item.phone);
      if (!isValidWaPhone(norm)) {
        invalid += 1;
        continue;
      }
      if (checkStmt.get(norm)) {
        duplicate += 1;
        continue;
      }
      insertStmt.run(item.nama || norm, item.phone, norm, item.notes || '');
      added += 1;
    }
    res.json({ added, duplicate, invalid });
  } catch (err) {
    res.status(400).json({ error: 'Gagal membaca file Excel: ' + err.message });
  }
});

app.patch('/api/contacts/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = localDb.prepare('SELECT * FROM contacts WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Kontak tidak ditemukan' });
  const nama = req.body?.nama !== undefined ? String(req.body.nama).trim() : existing.nama;
  const rawPhone = req.body?.phone !== undefined ? String(req.body.phone).trim() : existing.phone;
  const norm = normalizePhone(rawPhone);
  if (!isValidWaPhone(norm)) return res.status(400).json({ error: 'Nomor HP tidak valid' });
  const notes = req.body?.notes !== undefined ? String(req.body.notes).trim() : existing.notes;
  const isActive = req.body?.is_active !== undefined ? (req.body.is_active ? 1 : 0) : existing.is_active;
  try {
    localDb.prepare('UPDATE contacts SET nama = ?, phone = ?, phone_normalized = ?, notes = ?, is_active = ? WHERE id = ?')
      .run(nama || norm, rawPhone, norm, notes, isActive, id);
    res.json({ ok: true });
  } catch {
    res.status(400).json({ error: 'Nomor HP sudah terdaftar di kontak lain' });
  }
});

app.delete('/api/contacts/:id', (req, res) => {
  localDb.prepare('DELETE FROM contacts WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

app.get('/api/contact-groups', (_req, res) => {
  const groups = localDb.prepare(`
    SELECT g.*,
      (SELECT COUNT(*) FROM contact_group_members m WHERE m.group_id = g.id) AS total_count,
      (SELECT COUNT(*) FROM contact_group_members m WHERE m.group_id = g.id AND m.is_active = 1) AS active_count
    FROM contact_groups g
    ORDER BY g.id DESC
  `).all();
  res.json({ groups });
});

app.post('/api/contact-groups', (req, res) => {
  const name = String(req.body?.name || '').trim();
  const description = String(req.body?.description || '').trim();
  const isActive = req.body?.is_active === false ? 0 : 1;
  if (!name) return res.status(400).json({ error: 'Nama grup wajib diisi' });
  try {
    const info = localDb.prepare('INSERT INTO contact_groups (name, description, is_active) VALUES (?, ?, ?)').run(name, description, isActive);
    res.json({ id: info.lastInsertRowid });
  } catch {
    res.status(400).json({ error: 'Nama grup sudah ada' });
  }
});

app.patch('/api/contact-groups/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = localDb.prepare('SELECT * FROM contact_groups WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Grup tidak ditemukan' });
  const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name;
  const description = req.body?.description !== undefined ? String(req.body.description).trim() : existing.description;
  const isActive = req.body?.is_active !== undefined ? (req.body.is_active ? 1 : 0) : existing.is_active;
  localDb.prepare('UPDATE contact_groups SET name = ?, description = ?, is_active = ? WHERE id = ?').run(name || existing.name, description, isActive, id);
  res.json({ ok: true });
});

app.delete('/api/contact-groups/:id', (req, res) => {
  const id = Number(req.params.id);
  localDb.prepare('DELETE FROM contact_group_members WHERE group_id = ?').run(id);
  localDb.prepare('DELETE FROM contact_groups WHERE id = ?').run(id);
  res.json({ ok: true });
});

app.get('/api/contact-groups/:id/members', (req, res) => {
  const id = Number(req.params.id);
  const search = String(req.query.search || '').trim();
  const activeOnly = req.query.activeOnly === 'true';
  const { page, limit, offset } = parsePage(req.query, 25);
  const where = ['group_id = ?'];
  const params = [id];
  if (activeOnly) where.push('is_active = 1');
  if (search) {
    const like = `%${search}%`;
    where.push('(nama LIKE ? OR phone_normalized LIKE ?)');
    params.push(like, like);
  }
  const whereSql = where.join(' AND ');
  const total = localDb.prepare(`SELECT COUNT(*) AS cnt FROM contact_group_members WHERE ${whereSql}`).get(...params).cnt;
  const rows = localDb.prepare(`SELECT * FROM contact_group_members WHERE ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`).all(...params, limit, offset);
  res.json({ rows, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) });
});

app.post('/api/contact-groups/:id/import-xlsx', async (req, res) => {
  const groupId = Number(req.params.id);
  const group = localDb.prepare('SELECT id FROM contact_groups WHERE id = ?').get(groupId);
  if (!group) return res.status(404).json({ error: 'Grup tidak ditemukan' });
  const base64 = String(req.body?.fileBase64 || '');
  if (!base64) return res.status(400).json({ error: 'File Excel kosong' });
  try {
    const rows = await parseContactsXlsx(Buffer.from(base64, 'base64'));
    let added = 0;
    let duplicate = 0;
    let invalid = 0;
    const checkStmt = localDb.prepare('SELECT id FROM contact_group_members WHERE group_id = ? AND phone_normalized = ?');
    const insertStmt = localDb.prepare('INSERT INTO contact_group_members (group_id, nama, phone, phone_normalized, is_active) VALUES (?, ?, ?, ?, 1)');
    const upsertContact = localDb.prepare('INSERT OR IGNORE INTO contacts (nama, phone, phone_normalized, notes, is_active) VALUES (?, ?, ?, ?, 1)');
    for (const item of rows) {
      const norm = normalizePhone(item.phone);
      if (!isValidWaPhone(norm)) {
        invalid += 1;
        continue;
      }
      if (checkStmt.get(groupId, norm)) {
        duplicate += 1;
        continue;
      }
      insertStmt.run(groupId, item.nama || norm, item.phone, norm);
      upsertContact.run(item.nama || norm, item.phone, norm, item.notes || '');
      added += 1;
    }
    res.json({ added, duplicate, invalid });
  } catch (err) {
    res.status(400).json({ error: 'Gagal membaca file Excel: ' + err.message });
  }
});

app.post('/api/contact-groups/:id/members', (req, res) => {
  const groupId = Number(req.params.id);
  const group = localDb.prepare('SELECT id FROM contact_groups WHERE id = ?').get(groupId);
  if (!group) return res.status(404).json({ error: 'Grup tidak ditemukan' });

  const entries = [];
  if (Array.isArray(req.body?.items)) {
    for (const it of req.body.items) {
      if (it?.phone) entries.push({ nama: String(it.nama || it.phone).trim(), phone: String(it.phone).trim() });
    }
  } else if (typeof req.body?.bulkText === 'string' && req.body.bulkText.trim()) {
    entries.push(...parseBulkEntries(req.body.bulkText));
  } else if (req.body?.phone) {
    entries.push({ nama: String(req.body.nama || req.body.phone).trim(), phone: String(req.body.phone).trim() });
  }

  let added = 0;
  let duplicate = 0;
  let invalid = 0;
  const checkStmt = localDb.prepare('SELECT id FROM contact_group_members WHERE group_id = ? AND phone_normalized = ?');
  const insertStmt = localDb.prepare('INSERT INTO contact_group_members (group_id, nama, phone, phone_normalized, is_active) VALUES (?, ?, ?, ?, 1)');
  const upsertContact = localDb.prepare('INSERT OR IGNORE INTO contacts (nama, phone, phone_normalized, notes, is_active) VALUES (?, ?, ?, ?, 1)');

  for (const item of entries) {
    const norm = normalizePhone(item.phone);
    if (!isValidWaPhone(norm)) {
      invalid += 1;
      continue;
    }
    if (checkStmt.get(groupId, norm)) {
      duplicate += 1;
      continue;
    }
    insertStmt.run(groupId, item.nama || norm, item.phone, norm);
    if (req.body?.saveToContacts !== false) {
      upsertContact.run(item.nama || norm, item.phone, norm, '');
    }
    added += 1;
  }
  res.json({ added, duplicate, invalid });
});

app.patch('/api/contact-groups/:id/members/:memberId', (req, res) => {
  const isActive = req.body?.is_active ? 1 : 0;
  localDb.prepare('UPDATE contact_group_members SET is_active = ? WHERE id = ? AND group_id = ?').run(
    isActive,
    Number(req.params.memberId),
    Number(req.params.id)
  );
  res.json({ ok: true });
});

app.delete('/api/contact-groups/:id/members/:memberId', (req, res) => {
  localDb.prepare('DELETE FROM contact_group_members WHERE id = ? AND group_id = ?').run(
    Number(req.params.memberId),
    Number(req.params.id)
  );
  res.json({ ok: true });
});

app.post('/api/blast', (req, res) => {
  const { recipients, message, media } = req.body || {};
  if (!Array.isArray(recipients) || recipients.length === 0) {
    return res.status(400).json({ error: 'Penerima wajib dipilih' });
  }
  if (!String(message || '').trim() && !media?.base64) {
    return res.status(400).json({ error: 'Isi pesan atau lampiran wajib diisi' });
  }
  let cleanMedia = null;
  try {
    cleanMedia = validateMedia(media);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
  let queued = 0;
  const seen = new Set();
  for (const r of recipients) {
    const norm = normalizePhone(r?.phone);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    const text = String(message || '')
      .replaceAll('{nama}', r.nama || 'Pelanggan');
    enqueueMessage(norm, text, r.nama || null, 'BLAST', cleanMedia).catch(() => {});
    queued++;
  }
  res.json({ queued });
});

app.get('/api/users', requireAdmin, (_req, res) => {
  const rows = localDb.prepare('SELECT id, username, full_name, role, is_active, created_at FROM users ORDER BY id ASC').all();
  res.json(rows);
});

app.post('/api/users', requireAdmin, (req, res) => {
  const { username, full_name, role, password } = req.body || {};
  const cleanUser = String(username || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(cleanUser)) {
    return res.status(400).json({ error: 'Username 3-32 karakter (huruf kecil, angka, titik, underscore, strip)' });
  }
  if (!full_name || String(full_name).trim().length < 2) {
    return res.status(400).json({ error: 'Nama lengkap wajib diisi' });
  }
  if (!password || String(password).length < 8) {
    return res.status(400).json({ error: 'Password minimal 8 karakter' });
  }
  const cleanRole = role === 'ADMIN' ? 'ADMIN' : 'CS';
  try {
    const info = localDb.prepare('INSERT INTO users (username, full_name, role, password_hash, is_active) VALUES (?, ?, ?, ?, 1)')
      .run(cleanUser, String(full_name).trim(), cleanRole, hashPassword(String(password)));
    res.json({ id: info.lastInsertRowid });
  } catch {
    res.status(400).json({ error: 'Username sudah dipakai' });
  }
});

app.put('/api/users/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const { full_name, role, is_active, newPassword } = req.body || {};
  const existing = localDb.prepare('SELECT id FROM users WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'User tidak ditemukan' });
  if (full_name) localDb.prepare('UPDATE users SET full_name = ? WHERE id = ?').run(String(full_name).trim(), id);
  if (role === 'ADMIN' || role === 'CS') localDb.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, id);
  if (is_active !== undefined) localDb.prepare('UPDATE users SET is_active = ? WHERE id = ?').run(is_active ? 1 : 0, id);
  if (newPassword) {
    if (String(newPassword).length < 8) return res.status(400).json({ error: 'Password baru minimal 8 karakter' });
    localDb.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(String(newPassword)), id);
  }
  res.json({ ok: true });
});

app.delete('/api/users/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id) return res.status(400).json({ error: 'Tidak dapat menghapus akun sendiri' });
  localDb.prepare('DELETE FROM users WHERE id = ?').run(id);
  res.json({ ok: true });
});

app.get('/api/settings', requireAdmin, (_req, res) => {
  res.json(getAllSettings());
});

app.put('/api/settings', requireAdmin, (req, res) => {
  const allowed = [
    'institution_name', 'antiban_min_delay_ms', 'antiban_max_delay_ms',
    'antiban_daily_limit', 'antiban_hourly_limit', 'antiban_batch_size',
    'antiban_batch_pause_ms', 'antiban_start_hour', 'antiban_end_hour',
    'antiban_typing_sim', 'antiban_check_jid'
  ];
  const body = req.body || {};
  for (const k of allowed) {
    if (body[k] === undefined) continue;
    setSetting(k, body[k]);
  }
  res.json(getAllSettings());
});

const webDist = path.join(__dirname, '..', 'web', 'dist');
if (fs.existsSync(webDist)) {
  app.use(express.static(webDist));
  app.get('*', (_req, res) => res.sendFile(path.join(webDist, 'index.html')));
}

const server = http.createServer(app);
attachWebSocket(server, verifyToken);

server.listen(PORT, () => {
  console.log(`SapaWA listening on :${PORT}`);
  logSystem('INFO', 'SERVER', `SapaWA berjalan di port ${PORT}`);
  if (fs.existsSync(path.join(__dirname, '..', 'auth_session', 'creds.json'))) {
    startWhatsApp().catch((e) => logSystem('ERROR', 'WA_AUTH', e.message));
  }
});
