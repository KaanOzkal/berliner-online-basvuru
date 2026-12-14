'use strict';
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const ROOT = path.join(__dirname, '..');
const env = process.env;

// Vercel gibi sunucusuz ortamlarda disk geçicidir: yazılan her şey kısa sürede silinir.
// Bu ortamlarda yalnızca /tmp yazılabilir ve başvuru alımı, kalıcı depolama bağlanana kadar kapalı tutulur.
const EPHEMERAL = !!(env.VERCEL || env.AWS_LAMBDA_FUNCTION_NAME) && env.ALLOW_EPHEMERAL_STORAGE !== '1';
const TMP_BASE = (env.VERCEL || env.AWS_LAMBDA_FUNCTION_NAME) ? '/tmp/berliner' : null;

const config = {
  root: ROOT,
  env: env.NODE_ENV || 'development',
  isProd: (env.NODE_ENV || 'development') === 'production',
  port: Number(env.PORT || 3000),
  // Uygulamanın dışarıdan erişilen adresi (ör. https://basvuru.berliner.com.tr). Origin kontrolü için kullanılır.
  publicUrl: (env.PUBLIC_URL || '').replace(/\/$/, ''),
  // Başarı ekranındaki "Ana sayfaya dön" butonu
  homeUrl: env.HOME_URL || 'https://www.berliner.com.tr',
  // Reverse proxy (nginx, Cloudflare vb.) arkasında çalışıyorsa 1 yapın
  trustProxy: env.TRUST_PROXY ? Number(env.TRUST_PROXY) || env.TRUST_PROXY : (env.VERCEL ? 1 : 0),

  dbFile: path.resolve(ROOT, env.DB_FILE || (TMP_BASE ? TMP_BASE + '/berliner.db' : 'data/berliner.db')),
  // Yüklenen belgeler: web kökünün DIŞINDA tutulur, yalnızca yetkili admin API'si ile okunur.
  storageDir: path.resolve(ROOT, env.STORAGE_DIR || (TMP_BASE ? TMP_BASE + '/storage' : 'storage')),

  // false ise form açılır ama gönderim kabul edilmez (kalıcı depolama yokken veri kaybını önler)
  acceptingApplications: env.APPLICATIONS_OPEN !== '0',
  ephemeral: EPHEMERAL,

  session: {
    cookieName: 'brl_admin',
    ttlHours: Number(env.SESSION_TTL_HOURS || 12)
  },

  upload: {
    maxBytes: 10 * 1024 * 1024,
    maxFilesPerApplication: 5,
    tempTtlHours: 24
  },

  // Spam koruması: Cloudflare Turnstile (isteğe bağlı). Anahtarlar verilmezse honeypot + süre + hız sınırı kullanılır.
  turnstile: {
    siteKey: env.TURNSTILE_SITE_KEY || '',
    secret: env.TURNSTILE_SECRET || ''
  },
  minFillSeconds: Number(env.MIN_FILL_SECONDS || 20)
};

module.exports = config;
