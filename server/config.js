'use strict';
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const ROOT = path.join(__dirname, '..');
const env = process.env;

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
  trustProxy: env.TRUST_PROXY ? Number(env.TRUST_PROXY) || env.TRUST_PROXY : 0,

  dbFile: path.resolve(ROOT, env.DB_FILE || 'data/berliner.db'),
  // Yüklenen belgeler: web kökünün DIŞINDA tutulur, yalnızca yetkili admin API'si ile okunur.
  storageDir: path.resolve(ROOT, env.STORAGE_DIR || 'storage'),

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
