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
const staticOpts = { maxAge: config.isProd ? '7d' : 0, index: 'index.html', extensions: ['html'] };
app.use('/shared', express.static(path.join(config.root, 'shared'), { maxAge: config.isProd ? '1h' : 0 }));
app.use('/assets', express.static(path.join(pub, 'assets'), { maxAge: config.isProd ? '30d' : 0, immutable: config.isProd }));

app.get('/', (req, res) => res.redirect('/basvuru'));
app.use('/basvuru', express.static(path.join(pub, 'basvuru'), staticOpts));
app.use('/kvkk', express.static(path.join(pub, 'kvkk'), staticOpts));
// Admin arayüzü (HTML/JS) herkese açıktır ama içinde veri yoktur; bütün veriler yetkili API'den gelir.
app.use('/admin', (req, res, next) => { res.set('Cache-Control', 'no-store'); res.set('X-Robots-Tag', 'noindex, nofollow'); next(); },
  express.static(path.join(pub, 'admin'), { ...staticOpts, maxAge: 0 }));

app.use((req, res) => res.status(404).sendFile(path.join(pub, '404.html')));

// Beklenmeyen hatalar: ayrıntıyı kullanıcıya gösterme
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  if (req.path.startsWith('/api')) return res.status(500).json({ error: 'Beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.' });
  res.status(500).send('Beklenmeyen bir hata oluştu.');
});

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
if (!config.acceptingApplications) console.warn('⚠  Kalıcı depolama yok: başvuru alımı KAPALI (form görüntülenir, gönderim reddedilir).');

if (require.main === module) {
  app.listen(config.port, () => {
    console.log(`BERLINER başvuru sistemi çalışıyor → http://localhost:${config.port}/basvuru  (admin: /admin)`);
    const admins = db.prepare('SELECT COUNT(*) c FROM admin_users').get().c;
    if (!admins) console.log('⚠  Henüz admin kullanıcısı yok. Oluşturmak için:  npm run create-admin');
  });
}

module.exports = app;
