'use strict';
const express = require('express');
const fs = require('fs');
const { rateLimit } = require('express-rate-limit');
const db = require('../db');
const schema = require('../../shared/form-schema');
const files = require('../lib/files');
const auth = require('../lib/auth');
const pdfForApplicationId = (id) => require('../lib/pdf').pdfForApplicationId(id);

const router = express.Router();
router.use(express.json({ limit: '50kb' }));
router.use(auth.csrfGuard);

// Hassas veri: tarayıcı ve ara sunucular önbelleğe almasın
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: 'Çok fazla hatalı giriş denemesi. Lütfen 15 dakika sonra tekrar deneyin.' }
});

const STATUS_VALUES = schema.statuses.map((s) => s.value);

/* ----------------------------------------------------------- oturum */
router.post('/login', loginLimiter, async (req, res) => {
  const { email, password } = req.body || {};
  const user = await auth.verifyLogin(email, password);
  if (!user) return res.status(401).json({ error: 'E-posta veya şifre hatalı.' });
  const { token, expires } = auth.createSession(user.id, req);
  auth.setSessionCookie(res, token, expires);
  db.prepare('UPDATE admin_users SET last_login_at = ? WHERE id = ?').run(new Date().toISOString(), user.id);
  res.json({ user: { id: user.id, name: user.name, email: user.email } });
});

router.post('/logout', (req, res) => {
  auth.destroySession(req, res);
  res.json({ ok: true });
});

router.get('/me', auth.requireAdmin, (req, res) => res.json({ user: req.user }));

/* ----------------------------------------------------------- liste */
router.get('/applications', auth.requireAdmin, (req, res) => {
  const q = String(req.query.q || '').trim();
  const status = String(req.query.status || '');
  const from = String(req.query.from || '');
  const to = String(req.query.to || '');
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const pageSize = Math.min(100, Math.max(5, parseInt(req.query.pageSize, 10) || 20));
  const sort = req.query.sort === 'oldest' ? 'ASC' : 'DESC';

  const where = [];
  const params = {};
  if (q) {
    where.push(`(full_name_search LIKE @like OR email LIKE @like OR application_no LIKE @likeNo ${q.replace(/\D/g, '').length >= 3 ? 'OR phone_digits LIKE @likeDigits' : ''})`);
    params.like = `%${q.toLocaleLowerCase('tr-TR').replace(/[%_]/g, '')}%`;
    params.likeNo = `%${q.toUpperCase().replace(/[%_]/g, '')}%`;
    if (q.replace(/\D/g, '').length >= 3) params.likeDigits = `%${q.replace(/\D/g, '')}%`;
  }
  if (STATUS_VALUES.includes(status)) { where.push('status = @status'); params.status = status; }
  const profession = String(req.query.profession || '');
  if (profession === 'none') where.push("(professions IS NULL OR professions = ',')");
  else if (schema.professions.some((p) => p.value === profession)) { where.push('professions LIKE @prof'); params.prof = `%,${profession},%`; }
  const employer = String(req.query.employer || '');
  if (employer === 'none') where.push('employer_id IS NULL');
  else if (employer === 'any') where.push('employer_id IS NOT NULL');
  else if (/^\d+$/.test(employer)) { where.push('employer_id = @emp'); params.emp = Number(employer); }
  // Tarihler İstanbul saatine göre gün başı / gün sonu
  if (/^\d{4}-\d{2}-\d{2}$/.test(from)) { where.push('created_at >= @from'); params.from = new Date(from + 'T00:00:00+03:00').toISOString(); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(to)) { where.push('created_at <= @to'); params.to = new Date(to + 'T23:59:59.999+03:00').toISOString(); }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';

  const total = db.prepare(`SELECT COUNT(*) c FROM applications ${whereSql}`).get(params).c;
  const rows = db.prepare(`
    SELECT a.id, a.application_no, a.status, a.full_name, a.phone, a.email, a.payment_model, a.created_at, a.updated_at,
      a.professions, a.employer_id, (SELECT e.name FROM employers e WHERE e.id = a.employer_id) AS employer_name,
      (SELECT COUNT(*) FROM application_files f WHERE f.application_id = a.id AND f.field_key = 'belgeler') AS doc_count,
      (SELECT COUNT(*) FROM application_notes n WHERE n.application_id = a.id) AS note_count
    FROM applications a ${whereSql}
    ORDER BY a.created_at ${sort}, a.id ${sort}
    LIMIT @limit OFFSET @offset`).all({ ...params, limit: pageSize, offset: (page - 1) * pageSize });

  rows.forEach((r) => { r.professions = String(r.professions || '').split(',').filter(Boolean); });
  res.json({ items: rows, total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)) });
});

router.get('/stats', auth.requireAdmin, (req, res) => {
  const rows = db.prepare('SELECT status, COUNT(*) c FROM applications GROUP BY status').all();
  const counts = Object.fromEntries(STATUS_VALUES.map((s) => [s, 0]));
  rows.forEach((r) => { counts[r.status] = r.c; });
  const today = new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' }) + 'T00:00:00+03:00').toISOString();
  const todayCount = db.prepare('SELECT COUNT(*) c FROM applications WHERE created_at >= ?').get(today).c;
  res.json({ counts, total: rows.reduce((a, r) => a + r.c, 0), today: todayCount });
});

/* ----------------------------------------------------------- detay */
function getApp(id) {
  return db.prepare('SELECT * FROM applications WHERE id = ?').get(Number(id));
}

router.get('/applications/:id', auth.requireAdmin, (req, res) => {
  const app = getApp(req.params.id);
  if (!app) return res.status(404).json({ error: 'Başvuru bulunamadı.' });
  const data = JSON.parse(app.data_json);
  const fileRows = db.prepare('SELECT id, field_key, original_name, mime, size, created_at FROM application_files WHERE application_id = ? ORDER BY id').all(app.id);
  const notes = db.prepare(`SELECT n.id, n.body, n.created_at, u.name AS author FROM application_notes n
                            LEFT JOIN admin_users u ON u.id = n.user_id WHERE n.application_id = ? ORDER BY n.created_at DESC, n.id DESC`).all(app.id);
  const history = db.prepare(`SELECT h.id, h.action, h.from_status, h.to_status, h.detail, h.created_at, u.name AS author FROM application_history h
                              LEFT JOIN admin_users u ON u.id = h.user_id WHERE h.application_id = ? ORDER BY h.created_at DESC, h.id DESC`).all(app.id);
  delete app.data_json;
  delete app.full_name_search;
  delete app.idempotency_key;
  app.professions = String(app.professions || '').split(',').filter(Boolean);
  const employer = app.employer_id ? db.prepare('SELECT id, name, city FROM employers WHERE id = ?').get(app.employer_id) : null;
  res.json({ application: app, data, files: fileRows, notes, history, employer });
});

router.patch('/applications/:id/status', auth.requireAdmin, (req, res) => {
  const app = getApp(req.params.id);
  if (!app) return res.status(404).json({ error: 'Başvuru bulunamadı.' });
  const status = String((req.body || {}).status || '');
  const note = String((req.body || {}).note || '').trim().slice(0, 2000);
  if (!STATUS_VALUES.includes(status)) return res.status(400).json({ error: 'Geçersiz durum.' });
  if (status === app.status) return res.status(400).json({ error: 'Başvuru zaten bu durumda.' });
  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare('UPDATE applications SET status = ?, updated_at = ? WHERE id = ?').run(status, now, app.id);
    db.prepare(`INSERT INTO application_history (application_id, user_id, action, from_status, to_status, detail, created_at)
                VALUES (?, ?, 'durum_degisti', ?, ?, ?, ?)`).run(app.id, req.user.id, app.status, status, note || null, now);
    if (note) db.prepare('INSERT INTO application_notes (application_id, user_id, body, created_at) VALUES (?,?,?,?)').run(app.id, req.user.id, note, now);
    // Yalnızca onaylı adaylar işverene atanabilir: onay kalkarsa atama da kalkar
    if (status !== 'onaylandi' && app.employer_id) unassignEmployer(app, req.user.id, now, 'Durum "' + schema.statusLabel(status) + '" yapıldığı için');
  })();
  res.json({ ok: true, status });
});

router.post('/applications/:id/notes', auth.requireAdmin, (req, res) => {
  const app = getApp(req.params.id);
  if (!app) return res.status(404).json({ error: 'Başvuru bulunamadı.' });
  const body = String((req.body || {}).body || '').trim();
  if (!body) return res.status(400).json({ error: 'Not boş olamaz.' });
  if (body.length > 2000) return res.status(400).json({ error: 'Not en fazla 2000 karakter olabilir.' });
  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare('INSERT INTO application_notes (application_id, user_id, body, created_at) VALUES (?,?,?,?)').run(app.id, req.user.id, body, now);
    db.prepare(`INSERT INTO application_history (application_id, user_id, action, detail, created_at) VALUES (?, ?, 'not_eklendi', ?, ?)`)
      .run(app.id, req.user.id, body.slice(0, 140), now);
    db.prepare('UPDATE applications SET updated_at = ? WHERE id = ?').run(now, app.id);
  })();
  res.status(201).json({ ok: true });
});

/* ----------------------------------------------------------- işverenler */
const EMP_FIELDS = { name: 160, city: 120, contact_name: 120, phone: 40, email: 160, positions: 500, notes: 2000 };
function cleanEmployer(body) {
  const out = {};
  for (const [k, max] of Object.entries(EMP_FIELDS)) out[k] = String((body || {})[k] || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
  return out;
}
function employerError(e) {
  if (!e.name || e.name.length < 2) return 'İşveren / firma adı zorunludur.';
  if (e.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.email)) return 'Geçerli bir e-posta adresi girin.';
  return null;
}
function getEmployer(id) { return db.prepare('SELECT * FROM employers WHERE id = ?').get(Number(id)); }
function unassignEmployer(app, userId, now, reason) {
  const emp = getEmployer(app.employer_id);
  db.prepare('UPDATE applications SET employer_id = NULL, employer_assigned_at = NULL, updated_at = ? WHERE id = ?').run(now, app.id);
  db.prepare(`INSERT INTO application_history (application_id, user_id, action, detail, created_at) VALUES (?, ?, 'isveren_kaldirildi', ?, ?)`)
    .run(app.id, userId, (emp ? emp.name : 'İşveren') + (reason ? ' – ' + reason : ''), now);
}

router.get('/employers', auth.requireAdmin, (req, res) => {
  const rows = db.prepare(`
    SELECT e.*, (SELECT COUNT(*) FROM applications a WHERE a.employer_id = e.id) AS candidate_count
    FROM employers e ORDER BY e.name COLLATE NOCASE`).all();
  const waiting = db.prepare("SELECT COUNT(*) c FROM applications WHERE status = 'onaylandi' AND employer_id IS NULL").get().c;
  res.json({ items: rows, unassignedApproved: waiting });
});

router.post('/employers', auth.requireAdmin, (req, res) => {
  const e = cleanEmployer(req.body);
  const err = employerError(e);
  if (err) return res.status(400).json({ error: err });
  const info = db.prepare(`INSERT INTO employers (name, city, contact_name, phone, email, positions, notes) VALUES (@name, @city, @contact_name, @phone, @email, @positions, @notes)`).run(e);
  res.status(201).json({ ok: true, id: Number(info.lastInsertRowid) });
});

router.get('/employers/:id', auth.requireAdmin, (req, res) => {
  const emp = getEmployer(req.params.id);
  if (!emp) return res.status(404).json({ error: 'İşveren bulunamadı.' });
  const candidates = db.prepare(`SELECT id, application_no, full_name, phone, email, status, professions, employer_assigned_at
                                 FROM applications WHERE employer_id = ? ORDER BY employer_assigned_at DESC`).all(emp.id);
  candidates.forEach((r) => { r.professions = String(r.professions || '').split(',').filter(Boolean); });
  const available = db.prepare(`SELECT id, application_no, full_name, professions FROM applications
                                WHERE status = 'onaylandi' AND employer_id IS NULL ORDER BY full_name COLLATE NOCASE`).all();
  available.forEach((r) => { r.professions = String(r.professions || '').split(',').filter(Boolean); });
  res.json({ employer: emp, candidates, available });
});

router.patch('/employers/:id', auth.requireAdmin, (req, res) => {
  const emp = getEmployer(req.params.id);
  if (!emp) return res.status(404).json({ error: 'İşveren bulunamadı.' });
  const e = cleanEmployer(req.body);
  const err = employerError(e);
  if (err) return res.status(400).json({ error: err });
  db.prepare(`UPDATE employers SET name=@name, city=@city, contact_name=@contact_name, phone=@phone, email=@email, positions=@positions, notes=@notes, updated_at=@now WHERE id=@id`)
    .run({ ...e, now: new Date().toISOString(), id: emp.id });
  res.json({ ok: true });
});

router.delete('/employers/:id', auth.requireAdmin, (req, res) => {
  const emp = getEmployer(req.params.id);
  if (!emp) return res.status(404).json({ error: 'İşveren bulunamadı.' });
  const now = new Date().toISOString();
  const apps = db.prepare('SELECT * FROM applications WHERE employer_id = ?').all(emp.id);
  db.transaction(() => {
    for (const a of apps) unassignEmployer(a, req.user.id, now, 'işveren kaydı silindi');
    db.prepare('DELETE FROM employers WHERE id = ?').run(emp.id);
  })();
  res.json({ ok: true, unassigned: apps.length });
});

// Adayı işverene ata / atamayı kaldır  (body: { employer_id: number | null })
router.put('/applications/:id/employer', auth.requireAdmin, (req, res) => {
  const app = getApp(req.params.id);
  if (!app) return res.status(404).json({ error: 'Başvuru bulunamadı.' });
  const raw = (req.body || {}).employer_id;
  const now = new Date().toISOString();
  if (raw === null || raw === '' || raw === undefined) {
    if (!app.employer_id) return res.status(400).json({ error: 'Aday zaten bir işverene atanmamış.' });
    db.transaction(() => unassignEmployer(app, req.user.id, now, ''))();
    return res.json({ ok: true, employer: null });
  }
  if (app.status !== 'onaylandi') return res.status(400).json({ error: 'Yalnızca durumu "Onaylandı" olan adaylar işverene atanabilir.' });
  const emp = getEmployer(raw);
  if (!emp) return res.status(404).json({ error: 'İşveren bulunamadı.' });
  if (app.employer_id === emp.id) return res.status(400).json({ error: 'Aday zaten bu işverene atanmış.' });
  db.transaction(() => {
    if (app.employer_id) unassignEmployer(app, req.user.id, now, 'başka işverene aktarıldı');
    db.prepare('UPDATE applications SET employer_id = ?, employer_assigned_at = ?, updated_at = ? WHERE id = ?').run(emp.id, now, now, app.id);
    db.prepare(`INSERT INTO application_history (application_id, user_id, action, detail, created_at) VALUES (?, ?, 'isverene_atandi', ?, ?)`)
      .run(app.id, req.user.id, emp.name + (emp.city ? ' (' + emp.city + ')' : ''), now);
  })();
  res.json({ ok: true, employer: { id: emp.id, name: emp.name } });
});

/* ----------------------------------------------------------- başvuru PDF'i */
router.get('/applications/:id/pdf', auth.requireAdmin, async (req, res) => {
  const app = getApp(req.params.id);
  if (!app) return res.status(404).json({ error: 'Başvuru bulunamadı.' });
  try {
    const buf = await pdfForApplicationId(app.id);
    db.prepare(`INSERT INTO application_history (application_id, user_id, action, detail) VALUES (?, ?, 'pdf_indirildi', ?)`)
      .run(app.id, req.user.id, app.application_no + '.pdf');
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Length': buf.length,
      'Content-Disposition': `${req.query.inline === '1' ? 'inline' : 'attachment'}; filename="${app.application_no}.pdf"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff'
    });
    res.end(buf);
  } catch (e) {
    console.error('[pdf]', e);
    res.status(500).json({ error: 'PDF oluşturulamadı.' });
  }
});

/* ----------------------------------------------------------- belgeler */
router.get('/files/:id', auth.requireAdmin, (req, res) => {
  const f = db.prepare('SELECT * FROM application_files WHERE id = ?').get(Number(req.params.id));
  if (!f) return res.status(404).json({ error: 'Dosya bulunamadı.' });
  let full;
  try { full = files.resolveStored(f.stored_path); } catch (_) { return res.status(404).json({ error: 'Dosya bulunamadı.' }); }
  if (!fs.existsSync(full)) return res.status(404).json({ error: 'Dosya depolamada bulunamadı.' });

  const download = req.query.download === '1';
  const encoded = encodeURIComponent(f.original_name);
  const ascii = f.original_name.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '');
  res.set({
    'Content-Type': f.mime,
    'Content-Length': f.size,
    'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${ascii}"; filename*=UTF-8''${encoded}`,
    'X-Content-Type-Options': 'nosniff',
    // Chrome, sandbox içindeki PDF'leri göstermez; JavaScript içeren PDF'ler zaten yüklemede reddedilir.
    'Content-Security-Policy': f.mime === 'application/pdf'
      ? "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; object-src 'self'"
      : "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
    'Cache-Control': 'private, no-store'
  });

  // Erişim kaydı (KVKK: kişisel verilere kimin eriştiği). Listedeki küçük önizlemeler kaydedilmez.
  if (req.query.thumb !== '1') db.prepare(`INSERT INTO application_history (application_id, user_id, action, detail) VALUES (?, ?, ?, ?)`)
    .run(f.application_id, req.user.id, download ? 'belge_indirildi' : 'belge_goruntulendi', f.original_name);

  fs.createReadStream(full).pipe(res);
});

module.exports = router;
