'use strict';
/*
 * Başvuru PDF'i: formdaki tüm bilgiler, dijital imza ve işlem kaydı (audit trail).
 * Hem başvuru sahibine (gönderimden hemen sonra) hem de admin paneline aynı belge verilir.
 */
const path = require('path');
const fs = require('fs');
const PDFDocument = require('pdfkit');
const schema = require('../../shared/form-schema');

const FONT_DIR = path.join(__dirname, '..', 'fonts');
const ASSETS = path.join(__dirname, '..', '..', 'public', 'assets');
const C = { ink: '#17191f', red: '#d7141a', yellow: '#f5bf00', muted: '#646a78', line: '#e4e6ec', soft: '#f6f7f9', green: '#12a150' };
const M = 40;            // kenar boşluğu
const PAGE_W = 595.28;   // A4
const PAGE_H = 841.89;
const CONTENT_W = PAGE_W - M * 2;
const FOOT = 34;

const TZ = 'Europe/Istanbul';
function fmtDateTime(v) {
  if (!v) return '';
  const d = new Date(v);
  if (isNaN(d)) return String(v);
  const date = d.toLocaleDateString('tr-TR', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' });
  const time = d.toLocaleTimeString('tr-TR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return `${date} ${time}`;
}
const euro = (n) => Number(n).toLocaleString('tr-TR') + ' €';

function consentLabel(f) {
  if (f.key === 'kvkk_acik_riza') return 'KVKK açık rıza beyanı';
  if (f.key === 'dogruluk_beyani') return 'Doğruluk beyanı';
  if (f.key === 'sozlesme_ornegi') return 'Sözleşme örneği talebi';
  return f.label;
}

function valueText(f, data) {
  const v = data[f.key];
  const empty = v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
  switch (f.type) {
    case 'radio': return empty ? '' : schema.optionLabel(f, v);
    case 'checkbox': return empty ? '' : v.map((x) => schema.optionLabel(f, x)).join(', ');
    case 'date': return empty ? '' : schema.formatDateTR(v);
    case 'number': return empty ? '' : Number(v).toLocaleString('tr-TR') + ' €';
    case 'consent': return v === true ? 'Onaylandı' : 'Onaylanmadı';
    default: return empty ? '' : String(v);
  }
}

/**
 * @param {object} p
 * @param {object} p.app      applications satırı (application_no, created_at, full_name, ip, user_agent ...)
 * @param {object} p.data     form verisi (_fiyatlar, _audit dahil)
 * @param {string|null} p.signaturePath  imza görselinin tam yolu
 * @param {Array} p.documents yüklenen belgeler [{original_name, size, mime}]
 * @returns {Promise<Buffer>}
 */
function buildApplicationPdf({ app, data, signaturePath, documents }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4', margins: { top: M, bottom: M + FOOT, left: M, right: M }, bufferPages: true,
      info: {
        Title: `Ön Başvuru Formu – ${app.application_no}`,
        Author: 'BERLINER Tercüme & Danışmanlık',
        Subject: 'Lojistik Meslekleri Projesi – Ön Başvuru',
        Creator: 'BERLINER Online Başvuru Sistemi'
      }
    });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.registerFont('R', path.join(FONT_DIR, 'Poppins-Regular.ttf'));
    doc.registerFont('M', path.join(FONT_DIR, 'Poppins-Medium.ttf'));
    doc.registerFont('B', path.join(FONT_DIR, 'Poppins-Bold.ttf'));

    const audit = (data._audit && Array.isArray(data._audit.client)) ? data._audit.client : [];
    const server = (data._audit && data._audit.server) || {};
    const bottomLimit = () => PAGE_H - M - FOOT;
    const ensure = (h) => { if (doc.y + h > bottomLimit()) doc.addPage(); };

    /* ---------------- üst bilgi ---------------- */
    doc.rect(0, 0, PAGE_W, 118).fill(C.ink);
    doc.rect(0, 118, PAGE_W * 0.72, 6).fill(C.red);
    doc.rect(PAGE_W * 0.72, 118, PAGE_W * 0.28, 6).fill(C.yellow);
    doc.roundedRect(M, 26, 150, 46, 23).fill('#ffffff');
    const logo = path.join(ASSETS, 'logo-wordmark.png');
    if (fs.existsSync(logo)) doc.image(logo, M + 12, 31, { height: 36 });
    doc.fillColor('#ffffff').font('B').fontSize(19).text('Ön Başvuru Formu', M, 74, { width: 330 });
    doc.fillColor('#c9ccd4').font('R').fontSize(8.5).text('BAŞVURU NO', 360, 30, { width: 195, align: 'right' });
    doc.fillColor(C.yellow).font('B').fontSize(17).text(app.application_no, 360, 41, { width: 195, align: 'right' });
    doc.fillColor('#c9ccd4').font('R').fontSize(8.5).text('Başvuru tarihi', 360, 70, { width: 195, align: 'right' });
    doc.fillColor('#ffffff').font('M').fontSize(10).text(fmtDateTime(app.created_at), 360, 81, { width: 195, align: 'right' });
    doc.fillColor('#c9ccd4').font('R').fontSize(8.5).text('Lojistik Meslekleri Projesi • Ağır Vasıta Şoförlüğü', M, 99, { width: 330 });
    doc.y = 140;

    /* ---------------- özet kutusu ---------------- */
    const boxY = doc.y;
    doc.roundedRect(M, boxY, CONTENT_W, 58, 10).fill(C.soft);
    const cols = [['Ad Soyad', data.ad_soyad], ['Telefon', data.telefon], ['E-posta', data.eposta]];
    cols.forEach(([k, v], i) => {
      const x = M + 16 + i * (CONTENT_W - 32) / 3;
      doc.fillColor(C.muted).font('R').fontSize(8).text(k, x, boxY + 12, { width: (CONTENT_W - 32) / 3 - 8 });
      doc.fillColor(C.ink).font('M').fontSize(10.5).text(v || '—', x, boxY + 25, { width: (CONTENT_W - 32) / 3 - 8, ellipsis: true, lineBreak: false });
    });
    doc.y = boxY + 72;

    /* ---------------- bölümler ---------------- */
    function sectionHead(no, title) {
      ensure(60);
      const y = doc.y + 6;
      doc.circle(M + 10, y + 9, 10).fill(C.red);
      doc.fillColor('#ffffff').font('B').fontSize(9).text(String(no), M, y + 3.5, { width: 20, align: 'center' });
      doc.fillColor(C.ink).font('B').fontSize(13).text(title, M + 28, y + 1);
      doc.moveTo(M, y + 26).lineTo(M + CONTENT_W, y + 26).lineWidth(0.8).strokeColor(C.line).stroke();
      doc.y = y + 32;
    }
    const LABEL_W = 190;
    function row(code, label, value, opts = {}) {
      const vw = CONTENT_W - LABEL_W - 10;
      doc.font('M').fontSize(9.5);
      const vh = doc.heightOfString(value || '—', { width: vw });
      doc.font('R').fontSize(9);
      const lh = doc.heightOfString(label, { width: LABEL_W - (code ? 30 : 0) });
      const h = Math.max(vh, lh) + 10;
      ensure(h);
      const y = doc.y;
      if (code) {
        doc.roundedRect(M, y + 4, 24, 12, 3).fill('#eceef3');
        doc.fillColor('#5c6270').font('B').fontSize(7).text(code, M, y + 6.2, { width: 24, align: 'center' });
      }
      doc.fillColor(C.muted).font('R').fontSize(9).text(label, M + (code ? 30 : 0), y + 4, { width: LABEL_W - (code ? 30 : 0) });
      doc.fillColor(value ? (opts.color || C.ink) : '#b3b7c0').font(value ? 'M' : 'R').fontSize(9.5).text(value || '—', M + LABEL_W + 10, y + 3.5, { width: vw });
      doc.moveTo(M, y + h).lineTo(M + CONTENT_W, y + h).lineWidth(0.5).strokeColor('#f0f1f4').stroke();
      doc.y = y + h;
    }

    const auditFind = (e, d) => {
      for (let i = audit.length - 1; i >= 0; i--) if (audit[i].e === e && (d === undefined || audit[i].d === d)) return audit[i];
      return null;
    };

    schema.steps.forEach((s, i) => {
      sectionHead(i + 1, s.title);
      s.fields.forEach((f) => {
        if (f.showIf && !schema.isVisible(f, data)) return;
        if (f.type === 'signature') return;
        if (f.type === 'files') {
          const names = (documents || []).map((d) => d.original_name);
          row('', f.label.replace(' (isteğe bağlı)', ''), names.length ? names.join('\n') : 'Belge eklenmedi');
          return;
        }
        if (f.type === 'services') {
          const snap = (data._fiyatlar && data._fiyatlar.services) || [];
          const txt = snap.length ? snap.map((x) => `${x.label} — ${euro(x.price)}`).join('\n') + `\nToplam: ${euro(data._fiyatlar.servicesTotal)}` : 'Seçilmedi';
          row('', 'Seçilen opsiyonel hizmetler', txt);
          return;
        }
        if (f.type === 'payment') {
          const p = data._fiyatlar && data._fiyatlar.payment;
          if (!p) { row('', 'Ödeme modeli', ''); return; }
          row('', 'Seçilen model', `${p.label} – ${p.sub}`);
          row('', '1. Sözleşme imzalanınca', p.amounts[0] ? euro(p.amounts[0]) : '—');
          row('', '2. Vize ön onayı çıkınca', p.amounts[1] ? euro(p.amounts[1]) : '—');
          row('', '3. Vize çıkınca', p.amounts[2] ? euro(p.amounts[2]) : '—');
          row('', 'Türkiye’de toplam', euro(p.turkey));
          row('', '4. Almanya’da (ilk maaştan itibaren)', p.amounts[3] ? `${euro(p.amounts[3])} (${p.germanyNote})` : 'Ödeme yok');
          row('', 'Genel toplam', euro(p.total), { color: C.red });
          ensure(40);
          doc.moveDown(0.3);
          doc.fillColor(C.muted).font('R').fontSize(7.8).text(f.notes.map((n) => '• ' + n).join('\n'), M, doc.y, { width: CONTENT_W });
          doc.moveDown(0.4);
          return;
        }
        if (f.type === 'consent') {
          ensure(70);
          const ok = data[f.key] === true;
          const ev = ok ? auditFind('onay_verildi', f.key) : null;
          const y = doc.y + 4;
          doc.font('R').fontSize(8.4);
          const th = doc.heightOfString(f.label, { width: CONTENT_W - 44 });
          const h = th + (ok ? 46 : 36);
          ensure(h + 6);
          doc.roundedRect(M, y, CONTENT_W, h, 8).fill(f.tone === 'highlight' ? '#fdf1f1' : C.soft);
          doc.roundedRect(M + 12, y + 12, 14, 14, 3).lineWidth(1.2).fillAndStroke(ok ? C.red : '#ffffff', C.red);
          if (ok) doc.moveTo(M + 15.5, y + 19.2).lineTo(M + 18.5, y + 22.2).lineTo(M + 23, y + 15.8).lineWidth(1.6).strokeColor('#ffffff').stroke();
          doc.fillColor(C.ink).font('B').fontSize(9).text(consentLabel(f) + (ok ? '' : ' — onaylanmadı'), M + 36, y + 10, { width: CONTENT_W - 48 });
          doc.fillColor('#333844').font('R').fontSize(8.4).text(f.label, M + 36, y + 23, { width: CONTENT_W - 48, align: 'justify' });
          if (ev) doc.fillColor(C.green).font('M').fontSize(7.8).text(`Onay zamanı: ${fmtDateTime(ev.t)}`, M + 36, y + h - 14, { width: CONTENT_W - 48 });
          doc.y = y + h + 6;
          return;
        }
        row(f.code, f.label, valueText(f, data), (f.key === 'adli_sicil' || f.key === 'yabancilar_dairesi') && data[f.key] === 'evet' ? { color: C.red } : {});
      });
    });

    /* ---------------- imza bloğu ---------------- */
    ensure(150);
    doc.moveDown(0.6);
    const sy = doc.y;
    doc.roundedRect(M, sy, CONTENT_W, 128, 12).lineWidth(1).strokeColor(C.line).stroke();
    doc.fillColor(C.muted).font('R').fontSize(8).text('ADI SOYADI', M + 16, sy + 14);
    doc.fillColor(C.ink).font('B').fontSize(11.5).text(data.imza_ad_soyad || data.ad_soyad || '', M + 16, sy + 25, { width: 170 });
    doc.fillColor(C.muted).font('R').fontSize(8).text('TARİH', M + 16, sy + 58);
    doc.fillColor(C.ink).font('M').fontSize(10.5).text(schema.formatDateTR(data.imza_tarihi), M + 16, sy + 69);
    const sigEv = auditFind('imza_atildi');
    doc.fillColor(C.muted).font('R').fontSize(8).text('İMZA', M + 200, sy + 14);
    if (signaturePath && fs.existsSync(signaturePath)) {
      try { doc.image(signaturePath, M + 200, sy + 26, { fit: [CONTENT_W - 216, 66], align: 'left', valign: 'center' }); } catch (_) { /* desteklenmeyen görsel */ }
    }
    doc.moveTo(M + 200, sy + 96).lineTo(M + CONTENT_W - 16, sy + 96).lineWidth(0.6).strokeColor('#c9ccd4').stroke();
    doc.fillColor(C.green).font('M').fontSize(7.8).text(
      `Dijital olarak imzalanmıştır${sigEv ? ' • ' + fmtDateTime(sigEv.t) : ''}${sigEv && sigEv.d ? ' • ' + (sigEv.d === 'type' ? 'yazılarak' : 'elle çizilerek') : ''}`,
      M + 200, sy + 102, { width: CONTENT_W - 216 });
    doc.y = sy + 140;

    /* ---------------- işlem kaydı ---------------- */
    doc.addPage();
    doc.fillColor(C.ink).font('B').fontSize(16).text('İşlem Kaydı', M, M);
    doc.fillColor(C.muted).font('R').fontSize(9).text('Bu başvurunun oluşturulması, onaylanması ve imzalanmasına ilişkin zaman damgalı kayıtlar.', M, doc.y + 2, { width: CONTENT_W });
    doc.moveDown(0.8);

    const metaY = doc.y;
    doc.roundedRect(M, metaY, CONTENT_W, 112, 10).fill(C.soft);
    const meta = [
      ['Belge / başvuru no', app.application_no],
      ['Başvuru sahibi', `${data.ad_soyad || ''} • ${data.eposta || ''}`],
      ['Sunucu kayıt zamanı', fmtDateTime(server.receivedAt || app.created_at) + ' (Türkiye saati)'],
      ['IP adresi', server.ip || app.ip || '—'],
      ['Tarayıcı / cihaz', (server.userAgent || app.user_agent || '—').slice(0, 140)],
      ['Belge özeti (SHA-256)', server.documentHash || '—']
    ];
    let my = metaY + 10;
    meta.forEach(([k, v]) => {
      doc.fillColor(C.muted).font('R').fontSize(8).text(k, M + 14, my, { width: 120 });
      doc.fillColor(C.ink).font(k.startsWith('Belge özeti') ? 'R' : 'M').fontSize(k.startsWith('Belge özeti') || k.startsWith('Tarayıcı') ? 7.2 : 8.6).text(v, M + 140, my, { width: CONTENT_W - 154, lineBreak: true, height: 16, ellipsis: true });
      my += 16;
    });
    doc.y = metaY + 126;

    // olay tablosu
    const cw = [120, 255, CONTENT_W - 375];
    const th = (y) => {
      doc.rect(M, y, CONTENT_W, 20).fill(C.ink);
      doc.fillColor('#ffffff').font('B').fontSize(8);
      doc.text('ZAMAN (TR)', M + 8, y + 6, { width: cw[0] });
      doc.text('İŞLEM', M + 8 + cw[0], y + 6, { width: cw[1] });
      doc.text('KAYNAK', M + 8 + cw[0] + cw[1], y + 6, { width: cw[2] - 16 });
      return y + 20;
    };
    let ty = th(doc.y);
    const events = audit.map((a) => ({ t: a.t, e: a.e, d: a.d, src: 'Başvuru sahibinin cihazı' }));
    if (server.receivedAt) events.push({ t: server.receivedAt, e: 'sunucu_alindi', d: '', src: 'BERLINER sunucusu' });
    events.push({ t: server.pdfAt || app.created_at, e: 'pdf_olusturuldu', d: '', src: 'BERLINER sunucusu' });
    events.sort((a, b) => new Date(a.t) - new Date(b.t));

    const consentNames = { kvkk_acik_riza: 'KVKK açık rıza beyanı', dogruluk_beyani: 'Doğruluk beyanı', sozlesme_ornegi: 'Sözleşme örneği talebi' };
    events.forEach((ev, i) => {
      let what = schema.auditEvents[ev.e] || ev.e;
      if (ev.d) {
        if (ev.e === 'onay_verildi' || ev.e === 'onay_geri_alindi') what += ': ' + (consentNames[ev.d] || ev.d);
        else if (ev.e === 'imza_atildi') what += ev.d === 'type' ? ' (ad yazılarak)' : ' (elle çizilerek)';
        else what += ': ' + ev.d;
      }
      doc.font('R').fontSize(8.2);
      const h = Math.max(doc.heightOfString(what, { width: cw[1] - 8 }), 10) + 9;
      if (ty + h > bottomLimit()) { doc.addPage(); ty = th(M); }
      if (i % 2) doc.rect(M, ty, CONTENT_W, h).fill('#fafbfc');
      doc.fillColor(C.ink).font('M').fontSize(8.2).text(fmtDateTime(ev.t), M + 8, ty + 5, { width: cw[0] });
      doc.fillColor(C.ink).font('R').fontSize(8.2).text(what, M + 8 + cw[0], ty + 5, { width: cw[1] - 8 });
      doc.fillColor(C.muted).font('R').fontSize(7.6).text(ev.src, M + 8 + cw[0] + cw[1], ty + 5.5, { width: cw[2] - 16 });
      ty += h;
    });
    doc.y = ty + 14;
    ensure(60);
    doc.fillColor(C.muted).font('R').fontSize(7.6).text(
      'Cihaz kaynaklı zamanlar başvuru sahibinin cihaz saatine göre kaydedilmiştir; sunucu kayıt zamanı esastır. ' +
      'Belge özeti (SHA-256), başvuru verilerinin ve imza görselinin gönderim anındaki parmak izidir; sonradan yapılan herhangi bir değişiklik bu değeri değiştirir. ' +
      'Bu belge 6698 sayılı KVKK kapsamında kişisel veri içerir.',
      M, doc.y, { width: CONTENT_W, align: 'justify' });

    /* ---------------- alt bilgi + sayfa numarası ---------------- */
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      const prevBottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0; // alt bilgi kenar boşluğuna yazılır; yeni sayfa açılmasın
      const fy = PAGE_H - M - 6;
      doc.moveTo(M, fy - 6).lineTo(M + CONTENT_W, fy - 6).lineWidth(0.5).strokeColor(C.line).stroke();
      doc.fillColor(C.muted).font('R').fontSize(7.5);
      doc.text(`BERLINER Tercüme & Danışmanlık • proje@berliner.com.tr • +90 312 418 70 70 • ${app.application_no}`, M, fy, { width: CONTENT_W - 80, lineBreak: false });
      doc.text(`Sayfa ${i - range.start + 1} / ${range.count}`, M + CONTENT_W - 80, fy, { width: 80, align: 'right', lineBreak: false });
      doc.page.margins.bottom = prevBottom;
    }
    doc.end();
  });
}

/** Veritabanındaki bir başvurunun PDF'ini üretir. */
function pdfForApplicationId(id) {
  const db = require('../db');
  const files = require('./files');
  const app = db.prepare('SELECT * FROM applications WHERE id = ?').get(Number(id));
  if (!app) throw new Error('Başvuru bulunamadı');
  const data = JSON.parse(app.data_json);
  const rows = db.prepare('SELECT * FROM application_files WHERE application_id = ? ORDER BY id').all(app.id);
  const sig = rows.find((r) => r.field_key === 'imza');
  let signaturePath = null;
  if (sig && /^image\/(png|jpeg)$/.test(sig.mime)) { try { signaturePath = files.resolveStored(sig.stored_path); } catch (_) { /* */ } }
  return buildApplicationPdf({ app, data, signaturePath, documents: rows.filter((r) => r.field_key === 'belgeler') });
}

module.exports = { buildApplicationPdf, pdfForApplicationId };
