'use strict';
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('../db');
const config = require('../config');

let DUMMY_HASH = null;
const hashToken = (t) => crypto.createHash('sha256').update(t).digest('hex');

function createSession(userId, req) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + config.session.ttlHours * 3600 * 1000).toISOString();
  db.prepare('INSERT INTO admin_sessions (token_hash, user_id, expires_at, ip, user_agent) VALUES (?,?,?,?,?)')
    .run(hashToken(token), userId, expires, req.ip, String(req.get('user-agent') || '').slice(0, 300));
  return { token, expires };
}

function setSessionCookie(res, token, expires) {
  res.cookie(config.session.cookieName, token, {
    httpOnly: true,
    secure: config.isProd,
    sameSite: 'strict',
    path: '/',
    expires: new Date(expires)
  });
}

function destroySession(req, res) {
  const t = req.cookies && req.cookies[config.session.cookieName];
  if (t) db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(hashToken(t));
  res.clearCookie(config.session.cookieName, { path: '/' });
}

function loadUser(req) {
  const t = req.cookies && req.cookies[config.session.cookieName];
  if (!t) return null;
  const row = db.prepare(`
    SELECT u.id, u.name, u.email, s.expires_at
    FROM admin_sessions s JOIN admin_users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND u.is_active = 1
  `).get(hashToken(t));
  if (!row) return null;
  if (row.expires_at < new Date().toISOString()) {
    db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(hashToken(t));
    return null;
  }
  return { id: row.id, name: row.name, email: row.email };
}

/** Admin API'leri için yetki kontrolü. */
function requireAdmin(req, res, next) {
  const user = loadUser(req);
  if (!user) return res.status(401).json({ error: 'Oturumunuz sona erdi. Lütfen tekrar giriş yapın.' });
  req.user = user;
  next();
}

/**
 * Durum değiştiren isteklerde CSRF koruması:
 * SameSite=strict çereze ek olarak özel başlık ve Origin kontrolü.
 */
function csrfGuard(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('x-requested-with') !== 'fetch') return res.status(403).json({ error: 'Geçersiz istek.' });
  const origin = req.get('origin');
  if (origin) {
    const host = req.get('host');
    let ok = false;
    try { ok = new URL(origin).host === host || (config.publicUrl && origin === new URL(config.publicUrl).origin); } catch (_) { ok = false; }
    if (!ok) return res.status(403).json({ error: 'Geçersiz istek kaynağı.' });
  }
  next();
}

async function verifyLogin(email, password) {
  const user = db.prepare('SELECT * FROM admin_users WHERE email = ? AND is_active = 1').get(String(email || '').trim());
  // Kullanıcı yoksa da hash karşılaştırması yap (zamanlama saldırısına karşı)
  if (!DUMMY_HASH) DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 12);
  const hash = user ? user.password_hash : DUMMY_HASH;
  const ok = await bcrypt.compare(String(password || ''), hash);
  return ok && user ? user : null;
}

function hashPassword(pw) {
  return bcrypt.hashSync(pw, 12);
}

function purgeExpiredSessions() {
  db.prepare('DELETE FROM admin_sessions WHERE expires_at < ?').run(new Date().toISOString());
}

module.exports = { createSession, setSessionCookie, destroySession, loadUser, requireAdmin, csrfGuard, verifyLogin, hashPassword, purgeExpiredSessions };
