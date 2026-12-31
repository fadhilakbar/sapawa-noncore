import { makeWASocket, useMultiFileAuthState, fetchLatestBaileysVersion } from 'baileys';
import pino from 'pino';
import qrcode from 'qrcode';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { localDb, getSetting, logSystem, normalizePhone } from './db.js';
import { broadcastWs } from './ws.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const authDir = process.env.SAPAWA_DATA_DIR
  ? path.join(process.env.SAPAWA_DATA_DIR, 'auth_session')
  : path.join(__dirname, '..', 'auth_session');
fs.mkdirSync(authDir, { recursive: true });

let sock = null;
let connectionStatus = 'DISCONNECTED';
let latestQrDataUrl = null;
let connectedUser = null;
let lastError = null;
let isStarting = false;
let circuitPausedUntil = 0;
let batchCounter = 0;
const sendQueue = [];
let queueRunning = false;

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function toJid(rawPhone) {
  const raw = String(rawPhone || '').trim();
  if (raw.includes('@')) return raw;
  const norm = normalizePhone(raw);
  if (!norm) return null;
  const mapped = localDb.prepare('SELECT jid FROM wa_jids WHERE phone = ?').get(norm);
  if (mapped?.jid) return mapped.jid;
  return `${norm}@s.whatsapp.net`;
}

function saveJidMapping(phone, jid) {
  const norm = normalizePhone(phone);
  if (!norm || !jid) return;
  localDb.prepare(
    "INSERT INTO wa_jids (phone, jid, updated_at) VALUES (?, ?, datetime('now', 'localtime')) ON CONFLICT(phone) DO UPDATE SET jid = excluded.jid, updated_at = excluded.updated_at"
  ).run(norm, jid);
}

function logMessage(phone, memberName, direction, kind, body, status, errorMessage = null) {
  localDb.prepare(
    'INSERT INTO messages (phone, member_name, direction, kind, body, status, error_message) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(normalizePhone(phone) || phone, memberName || null, direction, kind, body, status, errorMessage);
}

function applySpintax(text) {
  return String(text || '').replace(/\{([^{}|]+\|[^{}]+)\}/g, (_m, group) => {
    const opts = group.split('|');
    return opts[Math.floor(Math.random() * opts.length)];
  });
}

async function resolveSendJid(phone, jid) {
  if (jid.endsWith('@lid')) return jid;
  if (getSetting('antiban_check_jid', 'true') !== 'true') return jid;
  const cached = localDb.prepare(
    "SELECT exists_wa FROM wa_jid_cache WHERE phone = ? AND datetime(checked_at) > datetime('now', 'localtime', '-7 days')"
  ).get(phone);
  if (cached?.exists_wa === 1) return jid;
  const res = await sock.onWhatsApp(jid);
  const exists = Array.isArray(res) && res[0]?.exists ? 1 : 0;
  localDb.prepare(
    "INSERT INTO wa_jid_cache (phone, exists_wa, checked_at) VALUES (?, ?, datetime('now', 'localtime')) ON CONFLICT(phone) DO UPDATE SET exists_wa = excluded.exists_wa, checked_at = excluded.checked_at"
  ).run(phone, exists);
  if (exists === 1) return jid;
  if (phone.length >= 13) {
    const hasIncoming = localDb.prepare("SELECT 1 FROM messages WHERE phone = ? AND direction = 'IN' LIMIT 1").get(phone);
    if (hasIncoming) {
      const lidJid = `${phone}@lid`;
      saveJidMapping(phone, lidJid);
      return lidJid;
    }
  }
  return null;
}

async function processQueue() {
  if (queueRunning) return;
  queueRunning = true;
  while (sendQueue.length > 0) {
    if (Date.now() < circuitPausedUntil) {
      await sleep(10000);
      continue;
    }
    const job = sendQueue.shift();
    let norm = '';
    try {
      if (!sock || connectionStatus !== 'CONNECTED') {
        throw new Error('WhatsApp tidak terhubung');
      }

      norm = normalizePhone(job.phone);
      const rawJid = toJid(job.phone);
      if (!rawJid) throw new Error('Nomor HP tidak valid');

      if (job.kind !== 'MANUAL') {
        const startH = Number(getSetting('antiban_start_hour', '7'));
        const endH = Number(getSetting('antiban_end_hour', '21'));
        const curH = new Date().getHours();
        if (curH < startH || curH >= endH) {
          sendQueue.unshift(job);
          await sleep(60000);
          continue;
        }
      }

      const dailyLimit = Number(getSetting('antiban_daily_limit', '350')) || 350;
      const todayCount = localDb.prepare(
        "SELECT COUNT(*) AS cnt FROM messages WHERE direction = 'OUT' AND status = 'SENT' AND date(created_at) = date('now', 'localtime')"
      ).get().cnt;
      if (todayCount >= dailyLimit) {
        throw new Error(`Batas harian tercapai (${dailyLimit})`);
      }

      const hourlyLimit = Number(getSetting('antiban_hourly_limit', '60')) || 60;
      const hourCount = localDb.prepare(
        "SELECT COUNT(*) AS cnt FROM messages WHERE direction = 'OUT' AND status = 'SENT' AND datetime(created_at) >= datetime('now', 'localtime', '-1 hour')"
      ).get().cnt;
      if (hourCount >= hourlyLimit && job.kind !== 'MANUAL') {
        sendQueue.unshift(job);
        await sleep(60000);
        continue;
      }

      const jid = await resolveSendJid(norm, rawJid);
      if (!jid) {
        throw new Error('Nomor tidak terdaftar di WhatsApp');
      }

      const finalBody = applySpintax(job.text);

      if (getSetting('antiban_typing_sim', 'true') === 'true') {
        await sock.sendPresenceUpdate('composing', jid).catch(() => {});
        const typingMs = Math.min(3200, Math.max(1000, finalBody.length * 18));
        await sleep(typingMs);
        await sock.sendPresenceUpdate('paused', jid).catch(() => {});
      }

      if (job.media?.base64) {
        const buf = Buffer.from(job.media.base64, 'base64');
        const mime = job.media.mimetype || 'application/octet-stream';
        const safeName = path.basename(String(job.media.fileName || 'lampiran'));
        const payload = mime.startsWith('image/')
          ? { image: buf, mimetype: mime, ...(finalBody ? { caption: finalBody } : {}) }
          : { document: buf, mimetype: mime, fileName: safeName, ...(finalBody ? { caption: finalBody } : {}) };
        await sock.sendMessage(jid, payload);
        logMessage(norm, job.memberName, 'OUT', job.kind, `[Lampiran: ${safeName}]${finalBody ? ' ' + finalBody : ''}`, 'SENT');
      } else {
        await sock.sendMessage(jid, { text: finalBody });
        logMessage(norm, job.memberName, 'OUT', job.kind, finalBody, 'SENT');
      }
      batchCounter++;
      broadcastWs('QUEUE_UPDATE', { phone: norm, status: 'SENT', kind: job.kind });
      job.resolve({ ok: true });
    } catch (err) {
      const msg = String(err?.message || '');
      if (/429|rate|ban|blocked|forbidden/i.test(msg)) {
        circuitPausedUntil = Date.now() + 15 * 60_000;
        lastError = `Circuit breaker aktif 15 menit: ${msg}`;
        logSystem('WARN', 'WA_QUEUE', lastError);
      } else {
        logSystem('ERROR', 'WA_QUEUE', `${norm || job.phone}: ${msg}`);
      }
      const logBody = job.media?.fileName
        ? `[Lampiran: ${path.basename(String(job.media.fileName))}]${job.text ? ' ' + job.text : ''}`
        : job.text;
      logMessage(job.phone, job.memberName, 'OUT', job.kind, logBody, 'FAILED', msg);
      broadcastWs('QUEUE_UPDATE', { phone: normalizePhone(job.phone) || job.phone, status: 'FAILED', kind: job.kind });
      job.reject(err);
    }

    if (sendQueue.length > 0) {
      const batchSize = Number(getSetting('antiban_batch_size', '20')) || 20;
      const batchPause = Number(getSetting('antiban_batch_pause_ms', '45000')) || 45000;
      if (batchSize > 0 && batchCounter > 0 && batchCounter % batchSize === 0) {
        await sleep(batchPause + Math.floor(Math.random() * 15000));
      } else {
        const minD = Number(getSetting('antiban_min_delay_ms', '4000')) || 4000;
        const maxD = Number(getSetting('antiban_max_delay_ms', '9000')) || 9000;
        const delay = Math.floor(minD + Math.random() * Math.max(0, maxD - minD));
        await sleep(delay);
      }
    }
  }
  queueRunning = false;
}

export function enqueueMessage(phone, text, memberName = null, kind = 'MANUAL', media = null) {
  return new Promise((resolve, reject) => {
    sendQueue.push({ phone, text, memberName, kind, media, resolve, reject });
    processQueue();
  });
}

export function getWaStatus() {
  return {
    status: connectionStatus,
    qrDataUrl: latestQrDataUrl,
    user: connectedUser,
    error: lastError,
    queueLength: sendQueue.length
  };
}

export async function startWhatsApp() {
  if (isStarting) return;
  isStarting = true;
  connectionStatus = 'CONNECTING';
  latestQrDataUrl = null;
  lastError = null;

  try {
    const { state, saveCreds } = await useMultiFileAuthState(authDir);
    let version;
    try {
      const res = await Promise.race([
        fetchLatestBaileysVersion(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout ambil versi WhatsApp (cek internet keluar server)')), 5000))
      ]);
      version = res?.version;
    } catch (err) {
      lastError = err.message;
    }
    sock = makeWASocket({
      ...(version ? { version } : {}),
      auth: state,
      logger: pino({ level: 'silent' }),
      printQRInTerminal: false,
      connectTimeoutMs: 15000,
      browser: ['SapaWA', 'Chrome', '1.0.0']
    });

    setTimeout(() => {
      if (connectionStatus === 'CONNECTING') {
        connectionStatus = 'DISCONNECTED';
        lastError = lastError || 'Gagal terhubung ke server WhatsApp (tidak ada akses internet keluar / DNS).';
      }
    }, 16000);

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;
      if (qr) {
        connectionStatus = 'QR';
        latestQrDataUrl = await qrcode.toDataURL(qr, { margin: 2, width: 280 });
        logSystem('INFO', 'WA_AUTH', 'QR pairing dibuat, menunggu scan');
        broadcastWs('WA_STATUS', getWaStatus());
      }
      if (connection === 'open') {
        connectionStatus = 'CONNECTED';
        latestQrDataUrl = null;
        lastError = null;
        connectedUser = sock.user ? { id: sock.user.id, name: sock.user.name || 'WhatsApp Bot' } : null;
        logSystem('INFO', 'WA_AUTH', `Terhubung sebagai ${connectedUser?.id || 'WhatsApp'}`);
        broadcastWs('WA_STATUS', getWaStatus());
      }
      if (connection === 'close') {
        const code = lastDisconnect?.error?.output?.statusCode;
        connectionStatus = 'DISCONNECTED';
        connectedUser = null;
        lastError = lastDisconnect?.error?.message || null;
        logSystem('WARN', 'WA_AUTH', `Koneksi terputus (code=${code || '-'}): ${lastError || 'closed'}`);
        broadcastWs('WA_STATUS', getWaStatus());
        if (code === 401) {
          fs.rmSync(authDir, { recursive: true, force: true });
          fs.mkdirSync(authDir, { recursive: true });
        } else {
          setTimeout(() => { startWhatsApp().catch(() => {}); }, 5000);
        }
      }
    });

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify') return;
      for (const msg of messages) {
        if (!msg.message || msg.key.fromMe) continue;
        const rawJid = msg.key.remoteJid || '';
        if (rawJid.endsWith('@g.us') || rawJid === 'status@broadcast') continue;

        const altJid = msg.key.remoteJidAlt || '';
        const targetJid = rawJid.endsWith('@lid') && altJid.endsWith('@s.whatsapp.net') ? altJid : rawJid;
        const phone = targetJid.split('@')[0];
        saveJidMapping(phone, targetJid);
        const text = (
          msg.message.conversation ||
          msg.message.extendedTextMessage?.text ||
          msg.message.imageMessage?.caption ||
          msg.message.documentMessage?.caption ||
          ''
        ).trim();
        if (!text) continue;

        const senderName = msg.pushName || phone;
        logMessage(phone, senderName, 'IN', 'INCOMING', text, 'RECEIVED');
        broadcastWs('NEW_MESSAGE', { phone: normalizePhone(phone) || phone, memberName: senderName, body: text });
      }
    });
  } finally {
    isStarting = false;
  }
}

export async function logoutWhatsApp() {
  try {
    if (sock) await sock.logout();
  } catch {
  }
  sock = null;
  connectionStatus = 'DISCONNECTED';
  latestQrDataUrl = null;
  connectedUser = null;
  fs.rmSync(authDir, { recursive: true, force: true });
  fs.mkdirSync(authDir, { recursive: true });
}
