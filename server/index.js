'use strict';
const path = require('path');
const fs = require('fs');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const config = require('./config');
const db = require('./db');
const files = require('./lib/files');
const auth = require('./lib/auth');

const app = express();
app.disable('x-powered-by');
if (config.trustProxy) app.set('trust proxy', config.trustProxy);

const turnstile = config.turnstile.siteKey ? ['https://challenges.cloudflare.com'] : [];
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", ...turnstile],
      frameSrc: ["'self'", ...turnstile],
      connectSrc: ["'self'", ...turnstile],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'blob:'],
      fontSrc: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'self'"],
      upgradeInsecureRequests: config.isProd ? [] : null
    }
  },
  crossOriginEmbedderPolicy: false,
  hsts: config.isProd
}));
app.use(cookieParser());

/* ----------------------------------------------------------- API */
app.use('/api', require('./routes/public'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api', (req, res) => res.status(404).json({ error: 'Bulunamadı.' }));

/* ----------------------------------------------------------- statik sayfalar */
const pub = path.join(config.root, 'public');
// HTML her zaman güncel gelir; CSS/JS adreslerine içerik etiketi (?v=…) eklenir, böylece güncellemeden
// sonra kimse eski dosyalarla kalmaz. Etiketli dosyalar uzun süre önbelleğe alınabilir.
const { createHtmlRenderer } = require('./lib/html');
const html = createHtmlRenderer({
  root: config.root,
  cache: config.isProd,
  routes: { '/assets': 'public/assets', '/shared': 'shared', '/basvuru': 'public/basvuru', '/admin': 'public/admin', '/kvkk': 'public/kvkk' }
});
const hasVersion = (req) => req && /[?&]v=/.test(req.originalUrl);
function versionedStatic(dir) {
  const longLived = express.static(dir, { maxAge: config.isProd ? '365d' : 0, immutable: config.isProd, index: false });
  const shortLived = express.static(dir, { maxAge: 0, index: false });
  return (req, res, next) => (hasVersion(req) ? longLived : shortLived)(req, res, next);
}
const pageRoute = (dir) => [
  (req, res, next) => (req.path === '/' || req.path === '/index.html' ? html.send(path.join(pub, dir, 'index.html'))(req, res) : next()),
  versionedStatic(path.join(pub, dir))
];
app.use('/shared', versionedStatic(path.join(config.root, 'shared')));
app.use('/assets', versionedStatic(path.join(pub, 'assets')));

app.get('/', (req, res) => {
  // ?kaynak=instagram gibi parametreler yönlendirmede kaybolmasın
  const q = req.originalUrl.indexOf('?');
  res.redirect('/basvuru/' + (q === -1 ? '' : req.originalUrl.slice(q)));
});
app.use('/basvuru', ...pageRoute('basvuru'));
app.use('/kvkk', ...pageRoute('kvkk'));
// Admin arayüzü (HTML/JS) herkese açıktır ama içinde veri yoktur; bütün veriler yetkili API'den gelir.
app.use('/admin', (req, res, next) => { res.set('Cache-Control', 'no-store'); res.set('X-Robots-Tag', 'noindex, nofollow'); next(); },
  ...pageRoute('admin'));

app.use(html.send(path.join(pub, '404.html'), 404));

// Beklenmeyen hatalar: ayrıntıyı kullanıcıya gösterme
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  if (req.path.startsWith('/api')) return res.status(500).json({ error: 'Beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.' });
  res.status(500).send('Beklenmeyen bir hata oluştu.');
});

/* ----------------------------------------------------------- ortam değişkeninden admin */
// ADMIN_EMAIL + (ADMIN_PASSWORD veya ADMIN_PASSWORD_HASH) verilirse, açılışta bu hesap oluşturulur / güncellenir.
// Komut satırı olmayan ortamlar (Vercel, Render ücretsiz plan) için gereklidir.
function ensureEnvAdmin() {
  const email = String(process.env.ADMIN_EMAIL || '').trim();
  const plain = process.env.ADMIN_PASSWORD || '';
  const hashEnv = process.env.ADMIN_PASSWORD_HASH || '';
  if (!email || (!plain && !hashEnv)) return;
  if (plain && plain.length < 10) { console.warn('⚠  ADMIN_PASSWORD en az 10 karakter olmalı; ortam değişkeninden admin oluşturulmadı.'); return; }
  if (hashEnv && !/^\$2[aby]\$\d{2}\$/.test(hashEnv)) { console.warn('⚠  ADMIN_PASSWORD_HASH geçerli bir bcrypt özeti değil.'); return; }
  const name = String(process.env.ADMIN_NAME || 'Yönetici').trim();
  const bcrypt = require('bcryptjs');
  const existing = db.prepare('SELECT * FROM admin_users WHERE email = ?').get(email);
  if (existing) {
    const same = hashEnv ? existing.password_hash === hashEnv : bcrypt.compareSync(plain, existing.password_hash);
    if (!same) {
      db.prepare('UPDATE admin_users SET password_hash = ?, name = ?, is_active = 1 WHERE id = ?').run(hashEnv || auth.hashPassword(plain), name, existing.id);
      db.prepare('DELETE FROM admin_sessions WHERE user_id = ?').run(existing.id);
    } else if (!existing.is_active || existing.name !== name) {
      db.prepare('UPDATE admin_users SET is_active = 1, name = ? WHERE id = ?').run(name, existing.id);
    }
  } else {
    db.prepare('INSERT INTO admin_users (name, email, password_hash) VALUES (?,?,?)').run(name, email, hashEnv || auth.hashPassword(plain));
  }
}
try { ensureEnvAdmin(); } catch (e) { console.error('[admin]', e.message); }

/* ----------------------------------------------------------- bakım işleri */
function cleanup() {
  try {
    const cutoff = new Date(Date.now() - config.upload.tempTtlHours * 3600 * 1000).toISOString();
    const stale = db.prepare('SELECT token_hash, temp_path FROM upload_tokens WHERE used_at IS NULL AND created_at < ?').all(cutoff);
    for (const s of stale) files.safeUnlink(s.temp_path);
    db.prepare('DELETE FROM upload_tokens WHERE created_at < ?').run(cutoff);
    // Sahipsiz geçici dosyalar
    for (const name of fs.readdirSync(files.TEMP_DIR)) {
      const p = path.join(files.TEMP_DIR, name);
      const st = fs.statSync(p);
      if (Date.now() - st.mtimeMs > config.upload.tempTtlHours * 3600 * 1000 * 2) files.safeUnlink(p);
    }
    auth.purgeExpiredSessions();
  } catch (e) {
    console.error('[bakım]', e.message);
  }
}
cleanup();
if (!process.env.VERCEL) setInterval(cleanup, 60 * 60 * 1000).unref();
if (config.ephemeral) console.warn('⚠  Geçici disk: başvurular ve belgeler sunucu yeniden başladığında silinebilir. Başvuru sahibine PDF verilir.');

if (require.main === module) {
  app.listen(config.port, () => {
    console.log(`BERLINER başvuru sistemi çalışıyor → http://localhost:${config.port}/basvuru  (admin: /admin)`);
    const admins = db.prepare('SELECT COUNT(*) c FROM admin_users').get().c;
    if (!admins) console.log('⚠  Henüz admin kullanıcısı yok. Oluşturmak için:  npm run create-admin');
  });
}

module.exports = app;
