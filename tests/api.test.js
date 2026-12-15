'use strict';
/* Uçtan uca API testi: geçici veritabanı ve depolama ile çalışır.  npm test */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'brl-test-'));
process.env.DB_FILE = path.join(tmp, 'test.db');
process.env.STORAGE_DIR = path.join(tmp, 'storage');
process.env.MIN_FILL_SECONDS = '0';

const app = require('../server/index');
const db = require('../server/db');
const { hashPassword } = require('../server/lib/auth');

let server, base;
before(async () => {
  db.prepare('INSERT INTO admin_users (name, email, password_hash) VALUES (?,?,?)').run('Test Admin', 'admin@test.com', hashPassword('TestSifre12345'));
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');

async function uploadFile(field, buf, name, type) {
  const fd = new FormData();
  fd.append('field', field);
  fd.append('file', new Blob([buf], { type }), name);
  const r = await fetch(base + '/api/uploads', { method: 'POST', body: fd });
  return { status: r.status, body: await r.json() };
}

function validData() {
  return {
    ad_soyad: 'Mehmet Yılmaz', dogum_tarihi: '1985-04-12', dogum_yeri: 'Ankara', medeni_hal: 'evli', cocuk_sayisi: '2',
    adres: 'Çankaya / Ankara', pasaport_gecerlilik: '2030-01-01', telefon: '0532 123 45 67', eposta: 'Mehmet@Ornek.com', adli_sicil: 'hayir',
    meslek: 'Tır şoförü', calisma_tercihi: 'uzun', ehliyet_siniflari: ['CE', 'diger'], ehliyet_diger: 'G', mesleki_belgeler: ['kod95'],
    surucu_tecrubesi: '5-10', diger_araclar: ['forklift'], diger_araclar_aciklama: 'GİZLİ OLMALI',
    arac_tipleri: ['tenteli', 'frigorifik'], neden_almanya: 'Daha iyi koşullar', akraba_var_mi: 'hayir', akraba_nerede: 'gizli',
    schengen: 'evet', vize_turu: 'şemada yok, atılmalı', yabancilar_dairesi: 'hayir', beklenen_maas: '3.200',
    ek_hizmetler: ['almanca_kursu', 'es_81a'], odeme_modeli: 'model2',
    kvkk_acik_riza: true, dogruluk_beyani: true, sozlesme_ornegi: true,
    __hack: 'atılmalı'
  };
}

let appId, appNo;

test('geçersiz dosya türü reddedilir', async () => {
  const r = await uploadFile('belgeler', Buffer.from('MZ\x90\x00 bu bir exe dosyasidir....'), 'virus.pdf', 'application/pdf');
  assert.strictEqual(r.status, 415);
});

test('JavaScript içeren PDF reddedilir', async () => {
  const r = await uploadFile('belgeler', Buffer.from('%PDF-1.4\n<< /S /JavaScript /JS (app.alert(1)) >>'), 'x.pdf', 'application/pdf');
  assert.strictEqual(r.status, 415);
});

test('kaldırılan imza alanına dosya yüklenemez', async () => {
  const r = await uploadFile('imza', PNG, 'imza.png', 'image/png');
  assert.strictEqual(r.status, 400);
});

test('eksik/hatalı alanlarla gönderim 422 döner', async () => {
  const r = await fetch(base + '/api/applications', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ idempotencyKey: 'aaaaaaaaaaaaaaaaaaaa1', startedAt: Date.now() - 60000, data: { ad_soyad: 'Ali', eposta: 'yanlis' }, files: {} })
  });
  assert.strictEqual(r.status, 422);
  const j = await r.json();
  for (const k of ['ad_soyad', 'eposta', 'telefon', 'adli_sicil', 'ehliyet_siniflari', 'surucu_tecrubesi', 'odeme_modeli', 'kvkk_acik_riza']) {
    assert.ok(j.fields[k], 'hata bekleniyordu: ' + k);
  }
});

test('honeypot dolu ise reddedilir', async () => {
  const r = await fetch(base + '/api/applications', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ website: 'spam', idempotencyKey: 'bbbbbbbbbbbbbbbbbbbb1', startedAt: Date.now() - 60000, data: validData() })
  });
  assert.strictEqual(r.status, 400);
});

test('geçerli başvuru kaydedilir, dosyalar bağlanır', async () => {
  const doc = await uploadFile('belgeler', PDF, 'pasaport.pdf', 'application/pdf');
  assert.strictEqual(doc.status, 201);
  const t0 = Date.now() - 50000;
  const audit = [
    { e: 'form_acildi', t: t0 }, { e: 'adim_tamamlandi', t: t0 + 1000, d: '1. Kişisel Bilgiler' },
    { e: 'onay_verildi', t: t0 + 2000, d: 'kvkk_acik_riza' }, { e: 'son_kontrol', t: t0 + 3000 },
    { e: 'sunucu_alindi', t: t0 + 4000 }, { e: 'uydurma_olay', t: t0 + 5000 }, { e: 'gonder_tiklandi', t: Date.now() + 999999999 }
  ];
  const payload = { audit, idempotencyKey: 'cccccccccccccccccccc1', startedAt: Date.now() - 60000, data: validData(), files: { belgeler: [doc.body.token] } };
  const r = await fetch(base + '/api/applications', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
  const j = await r.json();
  assert.strictEqual(r.status, 201, JSON.stringify(j));
  assert.match(j.applicationNo, /^BRL-\d{4}-00001$/);
  assert.ok(j.pdf, 'PDF dönmeli');
  const pdfBuf = Buffer.from(j.pdf, 'base64');
  assert.strictEqual(pdfBuf.toString('ascii', 0, 5), '%PDF-');
  require('fs').writeFileSync(require('path').join(require('os').tmpdir(), 'brl-test.pdf'), pdfBuf);
  appNo = j.applicationNo;

  const row = db.prepare('SELECT * FROM applications WHERE application_no = ?').get(appNo);
  appId = row.id;
  const data = JSON.parse(row.data_json);
  assert.strictEqual(data.__hack, undefined, 'şemada olmayan alan atılmalı');
  assert.deepStrictEqual(data._audit.client.map((a) => a.e), ['form_acildi', 'adim_tamamlandi', 'onay_verildi', 'son_kontrol'], 'yalnızca geçerli istemci olayları');
  assert.match(data._audit.server.documentHash, /^[a-f0-9]{64}$/);
  assert.strictEqual(data.akraba_nerede, '', 'gizli alan temizlenmeli');
  assert.strictEqual(data.diger_araclar_aciklama, '', 'gizli alan temizlenmeli');
  assert.strictEqual(data.beklenen_maas, '3200');
  assert.strictEqual(data.eposta, 'mehmet@ornek.com');
  assert.strictEqual(data._fiyatlar.servicesTotal, 2500);
  assert.strictEqual(data._fiyatlar.payment.total, 4000);
  assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM application_files WHERE application_id = ?').get(appId).c, 1);
  assert.strictEqual(data.vize_turu, undefined, 'kaldırılan C5 alanı atılmalı');

  // Aynı anahtarla tekrar gönderim → aynı numara, yeni kayıt yok
  const r2 = await fetch(base + '/api/applications', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
  const j2 = await r2.json();
  assert.strictEqual(j2.applicationNo, appNo);
  assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM applications').get().c, 1);

  // Kullanılmış dosya anahtarı tekrar kullanılamaz + aynı kişi 10 dk içinde
  const r3 = await fetch(base + '/api/applications', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...payload, idempotencyKey: 'dddddddddddddddddddd1' }) });
  assert.strictEqual(r3.status, 422);
});

test('admin API yetkisiz erişime kapalı', async () => {
  const r = await fetch(base + '/api/admin/applications');
  assert.strictEqual(r.status, 401);
  const f = await fetch(base + '/api/admin/files/1');
  assert.strictEqual(f.status, 401);
});

test('admin: giriş, liste, detay, durum, not, belge', async () => {
  const bad = await fetch(base + '/api/admin/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'fetch' }, body: JSON.stringify({ email: 'admin@test.com', password: 'yanlis' }) });
  assert.strictEqual(bad.status, 401);
  const noHeader = await fetch(base + '/api/admin/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'admin@test.com', password: 'TestSifre12345' }) });
  assert.strictEqual(noHeader.status, 403, 'CSRF başlığı olmadan reddedilmeli');

  const login = await fetch(base + '/api/admin/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'fetch' }, body: JSON.stringify({ email: 'admin@test.com', password: 'TestSifre12345' }) });
  assert.strictEqual(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const H = { cookie, 'x-requested-with': 'fetch', 'content-type': 'application/json' };

  const list = await (await fetch(base + '/api/admin/applications?q=yılmaz', { headers: H })).json();
  assert.strictEqual(list.total, 1);
  const byPhone = await (await fetch(base + '/api/admin/applications?q=532123', { headers: H })).json();
  assert.strictEqual(byPhone.total, 1);
  const byStatus = await (await fetch(base + '/api/admin/applications?status=onaylandi', { headers: H })).json();
  assert.strictEqual(byStatus.total, 0);
  const byDate = await (await fetch(base + '/api/admin/applications?from=2000-01-01&to=2000-12-31', { headers: H })).json();
  assert.strictEqual(byDate.total, 0);

  const st = await fetch(base + `/api/admin/applications/${appId}/status`, { method: 'PATCH', headers: H, body: JSON.stringify({ status: 'inceleniyor', note: 'Belgeler kontrol ediliyor' }) });
  assert.strictEqual(st.status, 200);
  const n = await fetch(base + `/api/admin/applications/${appId}/notes`, { method: 'POST', headers: H, body: JSON.stringify({ body: 'Telefonla arandı' }) });
  assert.strictEqual(n.status, 201);

  const det = await (await fetch(base + `/api/admin/applications/${appId}`, { headers: H })).json();
  assert.strictEqual(det.application.status, 'inceleniyor');
  assert.strictEqual(det.notes.length, 2);
  assert.ok(det.history.find((h) => h.action === 'durum_degisti' && h.to_status === 'inceleniyor'));
  assert.strictEqual(det.files.length, 1);

  const file = await fetch(base + `/api/admin/files/${det.files[0].id}?download=1`, { headers: H });
  assert.strictEqual(file.status, 200);
  assert.match(file.headers.get('content-disposition'), /attachment/);
  assert.strictEqual(Buffer.from(await file.arrayBuffer()).toString('ascii', 0, 5), '%PDF-');

  const pdf = await fetch(base + `/api/admin/applications/${appId}/pdf`, { headers: H });
  assert.strictEqual(pdf.status, 200);
  assert.strictEqual(pdf.headers.get('content-type'), 'application/pdf');
  assert.strictEqual(Buffer.from(await pdf.arrayBuffer()).toString('ascii', 0, 5), '%PDF-');
  const noAuthPdf = await fetch(base + `/api/admin/applications/${appId}/pdf`);
  assert.strictEqual(noAuthPdf.status, 401);

  const stats = await (await fetch(base + '/api/admin/stats', { headers: H })).json();
  assert.strictEqual(stats.counts.inceleniyor, 1);

  const out = await fetch(base + '/api/admin/logout', { method: 'POST', headers: H });
  assert.strictEqual(out.status, 200);
  const after = await fetch(base + '/api/admin/applications', { headers: H });
  assert.strictEqual(after.status, 401);
});

test('tahmini meslek ve işveren ataması', async () => {
  const login = await fetch(base + '/api/admin/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'fetch' }, body: JSON.stringify({ email: 'admin@test.com', password: 'TestSifre12345' }) });
  const H = { cookie: login.headers.get('set-cookie').split(';')[0], 'x-requested-with': 'fetch', 'content-type': 'application/json' };
  const get = async (u) => (await fetch(base + u, { headers: H })).json();
  const send = (m, u, b) => fetch(base + u, { method: m, headers: H, body: b === undefined ? undefined : JSON.stringify(b) });

  // CE + Diğer ehliyet → yalnızca TIR şoförü
  assert.strictEqual(db.prepare('SELECT professions FROM applications WHERE id = ?').get(appId).professions, ',tir,');
  assert.strictEqual((await get('/api/admin/applications?profession=tir')).total, 1);
  assert.strictEqual((await get('/api/admin/applications?profession=otobus')).total, 0);
  const listed = (await get('/api/admin/applications')).items[0];
  assert.deepStrictEqual(listed.professions, ['tir']);

  // İşveren oluştur
  assert.strictEqual((await send('POST', '/api/admin/employers', { name: '' })).status, 400);
  const cr = await send('POST', '/api/admin/employers', { name: 'Müller Logistik GmbH', city: 'Köln', email: 'hr@mueller.de', positions: 'CE şoför' });
  assert.strictEqual(cr.status, 201);
  const empId = (await cr.json()).id;

  // Onaylanmamış aday atanamaz
  const st = db.prepare('SELECT status FROM applications WHERE id = ?').get(appId).status;
  assert.notStrictEqual(st, 'onaylandi');
  assert.strictEqual((await send('PUT', `/api/admin/applications/${appId}/employer`, { employer_id: empId })).status, 400);

  // Onayla → ata
  assert.strictEqual((await send('PATCH', `/api/admin/applications/${appId}/status`, { status: 'onaylandi' })).status, 200);
  assert.strictEqual((await get('/api/admin/employers')).unassignedApproved, 1);
  assert.strictEqual((await send('PUT', `/api/admin/applications/${appId}/employer`, { employer_id: empId })).status, 200);
  assert.strictEqual((await get(`/api/admin/applications?employer=${empId}`)).total, 1);
  assert.strictEqual((await get('/api/admin/applications?employer=none')).total, 0);
  const ed = await get(`/api/admin/employers/${empId}`);
  assert.strictEqual(ed.candidates.length, 1);
  assert.strictEqual((await get('/api/admin/employers')).items[0].candidate_count, 1);
  const det = await get(`/api/admin/applications/${appId}`);
  assert.strictEqual(det.employer.name, 'Müller Logistik GmbH');
  assert.ok(det.history.find((h) => h.action === 'isverene_atandi'));

  // Onay kalkınca atama da kalkar
  assert.strictEqual((await send('PATCH', `/api/admin/applications/${appId}/status`, { status: 'eksik_bilgi' })).status, 200);
  assert.strictEqual(db.prepare('SELECT employer_id FROM applications WHERE id = ?').get(appId).employer_id, null);
  assert.ok((await get(`/api/admin/applications/${appId}`)).history.find((h) => h.action === 'isveren_kaldirildi'));

  // Silme: atanmış adayların ataması kaldırılır
  await send('PATCH', `/api/admin/applications/${appId}/status`, { status: 'onaylandi' });
  await send('PUT', `/api/admin/applications/${appId}/employer`, { employer_id: empId });
  const del = await send('DELETE', `/api/admin/employers/${empId}`);
  assert.strictEqual((await del.json()).unassigned, 1);
  assert.strictEqual(db.prepare('SELECT employer_id FROM applications WHERE id = ?').get(appId).employer_id, null);
  assert.strictEqual((await fetch(base + '/api/admin/employers')).status, 401);
});

test('yüklenen dosyalar public URL ile erişilemez', async () => {
  const row = db.prepare('SELECT stored_path FROM application_files LIMIT 1').get();
  for (const p of ['/storage/' + row.stored_path, '/' + row.stored_path, '/assets/../storage/' + row.stored_path]) {
    const r = await fetch(base + p);
    assert.notStrictEqual(r.status, 200, p);
  }
});
