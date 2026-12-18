'use strict';
const express = require('express');
const crypto = require('crypto');
const multer = require('multer');
const { rateLimit } = require('express-rate-limit');
const db = require('../db');
const config = require('../config');
const schema = require('../../shared/form-schema');
const files = require('../lib/files');
const { validateSubmission, priceSnapshot, sanitizeAudit } = require('../lib/validate');
// PDF modülü yalnızca gerektiğinde yüklenir: bir sorun çıkarsa site çalışmaya devam eder
const pdfForApplicationId = (id) => require('../lib/pdf').pdfForApplicationId(id);

const router = express.Router();
const hashToken = (t) => crypto.createHash('sha256').update(t).digest('hex');

const submitLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, limit: Number(process.env.SUBMIT_RATE_LIMIT) || 10, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: 'Çok fazla başvuru denemesi yapıldı. Lütfen bir süre sonra tekrar deneyin.' }
});
const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, limit: 60, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: 'Çok fazla dosya yükleme denemesi yapıldı. Lütfen bir süre sonra tekrar deneyin.' }
});

/* ----------------------------------------------------------- yapılandırma */
const LEGACY_OPTIONAL = ['ehliyet_verilis_tarihi'];

/* ----------------------------------------------------------- kaynak takibi */
function cleanAttribution(a, req) {
  a = a && typeof a === 'object' ? a : {};
  const host = String(a.referrer || '').toLowerCase().replace(/[^a-z0-9.-]/g, '').slice(0, 100) || null;
  const source = schema.normalizeSource(a.source) || schema.sourceFromReferrer(host, req.get('user-agent'));
  const campaign = schema.slug(a.campaign, 60) || null;
  return { source, campaign, host };
}
const visitLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });
// Formun açılması sayılır (kişisel veri yok: yalnızca gün + kaynak + kampanya sayacı)
router.post('/visit', visitLimiter, express.json({ limit: '2kb', type: ['application/json', 'text/plain'] }), (req, res) => {
  const { source, campaign } = cleanAttribution(req.body, req);
  const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  db.prepare(`INSERT INTO source_visits (day, source, campaign, count) VALUES (?, ?, ?, 1)
              ON CONFLICT(day, source, campaign) DO UPDATE SET count = count + 1`).run(day, source, campaign || '');
  res.status(204).end();
});

router.get('/config', (req, res) => {
  res.json({
    homeUrl: config.homeUrl,
    turnstileSiteKey: config.turnstile.siteKey || null,
    acceptingApplications: config.acceptingApplications,
    maxUploadBytes: config.upload.maxBytes
  });
});

/* ----------------------------------------------------------- dosya yükleme */
// Dosyalar doğrudan geçici klasöre yazılır (videolar büyük olabilir); tür ve boyut alan bazında kontrol edilir.
const upload = multer({
  storage: multer.diskStorage({
    destination: files.TEMP_DIR,
    filename: (req, file, cb) => cb(null, crypto.randomUUID() + '.bin')
  }),
  limits: { fileSize: schema.upload.videoMaxBytes, files: 1, fields: 5 }
});

const FILE_FIELD_DEFS = schema.allFields().filter((f) => f.type === 'files');
const FILE_FIELDS = FILE_FIELD_DEFS.map((f) => f.key);

const CLOSED_MSG = 'Online başvuru sistemi şu anda kurulum aşamasındadır. Başvurunuz için lütfen proje@berliner.com.tr adresine yazın veya +90 312 418 70 70 numaralı telefonu arayın.';
function requireOpen(req, res, next) {
  if (!config.acceptingApplications) return res.status(503).json({ error: CLOSED_MSG });
  next();
}

router.post('/uploads', requireOpen, uploadLimiter, (req, res) => {
  upload.single('file')(req, res, async (err) => {
    const tmp = req.file && req.file.path;
    const fail = (code, msg) => { if (tmp) files.safeUnlink(tmp); return res.status(code).json({ error: msg }); };
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') return fail(413, 'Dosya çok büyük (en fazla 100 MB).');
      return fail(400, 'Dosya yüklenemedi.');
    }
    const field = String(req.body.field || '');
    const def = FILE_FIELD_DEFS.find((f) => f.key === field);
    if (!def) return fail(400, 'Geçersiz alan.');
    if (!req.file || !req.file.size) return fail(400, 'Dosya seçilmedi.');

    const isVideoField = def.kind === 'video';
    const maxBytes = isVideoField ? schema.upload.videoMaxBytes : config.upload.maxBytes;
    if (req.file.size > maxBytes) return fail(413, `Dosya ${Math.round(maxBytes / 1048576)} MB sınırını aşıyor.`);

    const kind = files.sniff(files.readHead(tmp, 64));
    if (isVideoField) {
      if (!kind || !kind.video) return fail(415, 'Bu dosya bir video olarak tanınmadı. MP4, MOV, WEBM veya 3GP yükleyin.');
    } else {
      if (!kind || kind.video) return fail(415, 'Bu dosya türü desteklenmiyor. JPG, PNG, WEBP, HEIC veya PDF yükleyin.');
      if (kind.mime === 'application/pdf' && files.pdfLooksDangerous(require('fs').readFileSync(tmp))) {
        return fail(415, 'Bu PDF güvenlik kontrolünden geçemedi. Lütfen belgeyi yeniden kaydedip ya da fotoğrafını çekip yükleyin.');
      }
    }

    try {
      const token = crypto.randomBytes(24).toString('base64url');
      const originalName = files.safeOriginalName(req.file.originalname);
      const sha = await files.sha256File(tmp);
      db.prepare(`INSERT INTO upload_tokens (token_hash, field_key, original_name, mime, ext, size, sha256, temp_path, ip)
                  VALUES (?,?,?,?,?,?,?,?,?)`)
        .run(hashToken(token), field, originalName, kind.mime, kind.ext, req.file.size, sha, tmp, req.ip);
      res.status(201).json({ token, name: originalName, size: req.file.size, mime: kind.mime });
    } catch (e) {
      console.error('[upload]', e);
      fail(500, 'Dosya kaydedilemedi. Lütfen tekrar deneyin.');
    }
  });
});

/* ----------------------------------------------------------- başvuru gönderimi */
async function verifyTurnstile(token, ip) {
  if (!config.turnstile.secret) return true;
  if (!token) return false;
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret: config.turnstile.secret, response: token, remoteip: ip || '' })
    });
    const j = await r.json();
    return !!j.success;
  } catch (_) {
    return false;
  }
}

function nextApplicationNo() {
  const year = new Date().getFullYear();
  const row = db.prepare('SELECT last FROM application_counters WHERE year = ?').get(year);
  const next = (row ? row.last : 0) + 1;
  if (row) db.prepare('UPDATE application_counters SET last = ? WHERE year = ?').run(next, year);
  else db.prepare('INSERT INTO application_counters (year, last) VALUES (?, ?)').run(year, next);
  return `BRL-${year}-${String(next).padStart(5, '0')}`;
}

const tempTtlMs = config.upload.tempTtlHours * 3600 * 1000;

router.post('/applications', requireOpen, submitLimiter, express.json({ limit: '200kb' }), async (req, res) => {
  const body = req.body || {};

  // Bot koruması 1: honeypot (insanlar bu alanı görmez)
  if (body.website) return res.status(400).json({ error: 'Başvurunuz alınamadı.' });

  // Tekrarlanan gönderim koruması: istemci her taslak için tek bir anahtar üretir
  const idem = String(body.idempotencyKey || '');
  if (!/^[A-Za-z0-9-]{16,64}$/.test(idem)) return res.status(400).json({ error: 'Geçersiz istek. Lütfen sayfayı yenileyip tekrar deneyin.' });
  const existing = db.prepare('SELECT id, application_no, created_at FROM applications WHERE idempotency_key = ?').get(idem);
  if (existing) {
    let pdf = null;
    try { pdf = (await pdfForApplicationId(existing.id)).toString('base64'); } catch (_) { /* */ }
    return res.status(200).json({ ok: true, applicationNo: existing.application_no, createdAt: existing.created_at, duplicate: true, pdf });
  }

  // Bot koruması 2: formun makul olmayan kısa sürede doldurulması
  const startedAt = Number(body.startedAt || 0);
  if (!startedAt || Date.now() - startedAt < config.minFillSeconds * 1000) {
    return res.status(400).json({ error: 'Form çok hızlı gönderildi. Lütfen bilgilerinizi kontrol edip tekrar deneyin.' });
  }

  // Bot koruması 3: Cloudflare Turnstile (yapılandırıldıysa)
  if (!(await verifyTurnstile(body.turnstileToken, req.ip))) {
    return res.status(400).json({ error: 'Güvenlik doğrulaması başarısız oldu. Lütfen doğrulamayı tamamlayıp tekrar deneyin.' });
  }

  // Güncellemeden önce açılmış (eski) form sayfalarından gelen gönderimler reddedilmesin:
  // eski formda olmayan yeni zorunlu alanlar bu istemciler için isteğe bağlı sayılır.
  const legacyClient = body.clientVersion == null && !('attribution' in body);
  const { data, errors } = validateSubmission(body.data, { optional: legacyClient ? LEGACY_OPTIONAL : [] });

  // Dosya alanları
  const fileInput = body.files && typeof body.files === 'object' ? body.files : {};
  const tokensByField = {};
  for (const f of FILE_FIELD_DEFS) {
    // Görünmeyen (koşulu sağlanmayan) dosya alanları yok sayılır
    const list = schema.isVisible(f, data) && Array.isArray(fileInput[f.key]) ? fileInput[f.key].map(String).slice(0, 20) : [];
    if (list.length > (f.maxFiles || 5)) errors[f.key] = `En fazla ${f.maxFiles} dosya yükleyebilirsiniz.`;
    tokensByField[f.key] = list;
  }

  const lookup = db.prepare('SELECT * FROM upload_tokens WHERE token_hash = ?');
  const resolveToken = (t, field) => {
    const row = lookup.get(hashToken(t));
    if (!row || row.used_at || row.field_key !== field) return null;
    if (Date.now() - new Date(row.created_at + (row.created_at.endsWith('Z') ? '' : 'Z')).getTime() > tempTtlMs) return null;
    return row;
  };
  const docRows = [];
  for (const [key, list] of Object.entries(tokensByField)) {
    for (const t of list) {
      const row = resolveToken(t, key);
      if (!row) { errors[key] = 'Yüklediğiniz dosyalardan birinin süresi dolmuş. Lütfen yeniden yükleyin.'; break; }
      docRows.push(row);
    }
  }

  if (Object.keys(errors).length) {
    return res.status(422).json({ error: 'Lütfen işaretli alanları kontrol edin.', fields: errors });
  }

  // Kısa sürede aynı kişiden ikinci başvuru (farklı taslak) – çift kayıt önleme
  const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const phoneDigits = data.telefon.replace(/\D/g, '');
  const recent = db.prepare('SELECT 1 FROM applications WHERE (email = ? OR phone_digits = ?) AND created_at > ?').get(data.eposta, phoneDigits, tenMinAgo);
  if (recent) {
    return res.status(409).json({ error: 'Bu e-posta veya telefonla birkaç dakika önce bir başvuru alındı. Aynı başvuruyu tekrar göndermenize gerek yok; e-postanızı kontrol edin veya bizimle iletişime geçin.' });
  }

  const snapshot = priceSnapshot(data);
  const nowIso = new Date().toISOString();
  const moved = [];

  // İşlem kaydı: cihazdaki olaylar + sunucunun kendi zaman damgası ve belge özeti
  const clientAudit = sanitizeAudit(body.audit);
  const attribution = cleanAttribution(body.attribution, req);
  const documentHash = crypto.createHash('sha256').update(JSON.stringify({
    data, prices: snapshot, documents: docRows.map((r) => r.sha256)
  })).digest('hex');
  const serverAudit = { receivedAt: nowIso, ip: req.ip, userAgent: String(req.get('user-agent') || '').slice(0, 300), documentHash, pdfAt: nowIso };

  try {
    const result = db.transaction(() => {
      const applicationNo = nextApplicationNo();
      const payload = { ...data, _fiyatlar: snapshot, _audit: { client: clientAudit, server: serverAudit } };
      const info = db.prepare(`
        INSERT INTO applications (application_no, full_name, full_name_search, phone, phone_digits, email, birth_date, payment_model,
          data_json, schema_version, idempotency_key, kvkk_consent_at, kvkk_version, ip, user_agent, created_at, updated_at, professions, experience_flag,
          source, campaign, referrer_host)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        applicationNo, data.ad_soyad, data.ad_soyad.toLocaleLowerCase('tr-TR'), data.telefon, phoneDigits, data.eposta,
        data.dogum_tarihi || null, data.odeme_modeli || null, JSON.stringify(payload), schema.version, idem,
        nowIso, schema.kvkkVersion, req.ip, String(req.get('user-agent') || '').slice(0, 300), nowIso, nowIso,
        db.professionsToColumn(schema.estimateProfessions(data.ehliyet_siniflari)),
        schema.experienceCheck(data).needsProof ? 'kanit_gerekli' : null,
        attribution.source, attribution.campaign, attribution.host
      );
      const appId = info.lastInsertRowid;

      const insFile = db.prepare(`INSERT INTO application_files (application_id, field_key, original_name, stored_path, mime, size, sha256)
                                  VALUES (?,?,?,?,?,?,?)`);
      const markUsed = db.prepare('UPDATE upload_tokens SET used_at = ? WHERE token_hash = ?');
      for (const row of docRows) {
        const rel = files.moveToApplication(row.temp_path, appId, row.ext);
        moved.push({ rel, temp: row.temp_path });
        insFile.run(appId, row.field_key, row.original_name, rel, row.mime, row.size, row.sha256);
        markUsed.run(nowIso, row.token_hash);
      }

      db.prepare(`INSERT INTO application_history (application_id, action, to_status, detail) VALUES (?, 'olusturuldu', 'yeni', ?)`)
        .run(appId, `Online başvuru alındı (${docRows.length} belge)`);

      return { applicationNo, createdAt: nowIso, appId };
    })();

    // PDF: başvuru kaydedildikten sonra üretilir; üretilemezse başvuru yine geçerlidir
    let pdf = null;
    try { pdf = (await pdfForApplicationId(result.appId)).toString('base64'); } catch (pe) { console.error('[pdf]', pe); }
    return res.status(201).json({ ok: true, applicationNo: result.applicationNo, createdAt: result.createdAt, pdf });
  } catch (e) {
    // İşlem geri alındı: taşınan dosyaları geri koy, kullanıcıya açıklayıcı hata ver
    const fs = require('fs');
    for (const m of moved) { try { fs.renameSync(files.resolveStored(m.rel), m.temp); } catch (_) { /* */ } }
    console.error('[başvuru] kayıt hatası:', e);
    if (String(e.message).includes('idempotency_key')) {
      const ex = db.prepare('SELECT application_no, created_at FROM applications WHERE idempotency_key = ?').get(idem);
      if (ex) return res.status(200).json({ ok: true, applicationNo: ex.application_no, createdAt: ex.created_at, duplicate: true });
    }
    return res.status(500).json({ error: 'Başvurunuz kaydedilirken bir sorun oluştu. Bilgileriniz bu cihazda saklandı; lütfen birkaç dakika sonra tekrar deneyin.' });
  }
});

module.exports = router;
