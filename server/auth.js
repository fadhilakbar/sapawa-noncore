import crypto from 'node:crypto';
import { localDb } from './db.js';

const secret = (process.env.APP_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');

function sign(payloadB64) {
  return crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPasswordHash(password, stored) {
  const [salt, hash] = String(stored || '').split(':');
  if (!salt || !hash) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hash, 'hex');
  return derived.length === storedBuf.length && crypto.timingSafeEqual(derived, storedBuf);
}

export function issueToken(user) {
  const payload = Buffer.from(JSON.stringify({
    id: user.id,
    sub: user.username,
    fullName: user.full_name,
    role: user.role,
    exp: Date.now() + 86400_000 * 7
  })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

export function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  const expected = sign(payloadB64);
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const data = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!data.exp || data.exp < Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}

export function authenticateUser(username, password) {
  if (typeof username !== 'string' || typeof password !== 'string') return null;
  const row = localDb.prepare('SELECT id, username, full_name, role, password_hash, is_active FROM users WHERE username = ?').get(username.trim());
  if (!row || row.is_active !== 1) return null;
  if (!verifyPasswordHash(password, row.password_hash)) return null;
  return { id: row.id, username: row.username, full_name: row.full_name, role: row.role };
}

export function updateOwnPassword(userId, currentPassword, newPassword) {
  const row = localDb.prepare('SELECT id, password_hash FROM users WHERE id = ?').get(userId);
  if (!row || !verifyPasswordHash(currentPassword, row.password_hash)) {
    throw new Error('Password saat ini salah');
  }
  if (typeof newPassword !== 'string' || newPassword.length < 8) {
    throw new Error('Password baru minimal 8 karakter');
  }
  localDb.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), userId);
}

export function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const user = verifyToken(token);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });
  req.user = user;
  next();
}

export function requireAdmin(req, res, next) {
  if (req.user?.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Hanya Admin yang diizinkan' });
  }
  next();
}
