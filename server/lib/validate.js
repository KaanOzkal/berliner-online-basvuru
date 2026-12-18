'use strict';
const schema = require('../../shared/form-schema');

const FILE_TYPES = ['files', 'signature', 'notice']; // veri tutmayan / ayrı işlenen alanlar

function cleanString(v, max) {
  if (v === undefined || v === null) return '';
  // Kontrol karakterlerini temizle (satır sonları hariç)
  return String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max || 5000);
}

/**
 * İstemciden gelen veriyi şemaya göre temizler ve doğrular.
 * Şemada olmayan anahtarlar atılır; gizli (koşulu sağlanmayan) alanların değerleri silinir.
 * @returns {{ data: object, errors: Object<string,string> }}
 */
function validateSubmission(input, opts) {
  const optional = (opts && opts.optional) || [];
  const raw = input && typeof input === 'object' ? input : {};
  const data = {};
  const errors = {};

  // 1) Tür dönüşümü / temizlik
  for (const f of schema.allFields()) {
    if (FILE_TYPES.includes(f.type)) continue;
    const v = raw[f.key];
    switch (f.type) {
      case 'checkbox':
      case 'services':
        data[f.key] = Array.isArray(v) ? [...new Set(v.map((x) => String(x)))].slice(0, 50) : [];
        break;
      case 'consent':
        data[f.key] = v === true;
        break;
      case 'number': {
        const s = cleanString(v, 20);
        data[f.key] = s;
        break;
      }
      case 'tel':
        data[f.key] = cleanString(v, 30);
        break;
      case 'email':
        data[f.key] = cleanString(v, 200).toLowerCase();
        break;
      default:
        data[f.key] = cleanString(v, f.max ? f.max + 50 : 5000);
    }
  }

  // 2) Görünürlük + doğrulama
  for (const f of schema.allFields()) {
    if (FILE_TYPES.includes(f.type)) continue;
    if (!schema.isVisible(f, data)) {
      data[f.key] = Array.isArray(data[f.key]) ? [] : '';
      continue;
    }
    const empty = Array.isArray(data[f.key]) ? !data[f.key].length : data[f.key] === '' || data[f.key] === false;
    if (empty && optional.includes(f.key)) continue;
    const err = schema.validateField(f, data[f.key], data);
    if (err) errors[f.key] = err;
  }

  // Sayısal alanı normalize et
  if (data.beklenen_maas) {
    const n = Number(String(data.beklenen_maas).replace(/\./g, '').replace(',', '.'));
    if (isFinite(n)) data.beklenen_maas = String(Math.round(n));
  }

  return { data, errors };
}

/** Seçilen ek hizmetleri ve ödeme modelini gönderim anındaki fiyatlarla anlık görüntü olarak saklar. */
function priceSnapshot(data) {
  const svcField = schema.field('ek_hizmetler');
  const payField = schema.field('odeme_modeli');
  const services = (data.ek_hizmetler || []).map((v) => {
    const o = svcField.options.find((x) => x.value === v);
    return o ? { value: o.value, label: o.label, price: o.price } : null;
  }).filter(Boolean);
  const pm = payField.options.find((x) => x.value === data.odeme_modeli);
  return {
    services,
    servicesTotal: services.reduce((a, s) => a + s.price, 0),
    payment: pm ? { value: pm.value, label: pm.label, sub: pm.sub, amounts: pm.amounts, turkey: pm.turkey, total: pm.total, germanyNote: pm.germanyNote } : null,
    currency: 'EUR'
  };
}

/** İstemciden gelen işlem kaydını temizler: yalnızca bilinen olaylar, makul zamanlar, sınırlı boyut. */
function sanitizeAudit(input) {
  if (!Array.isArray(input)) return [];
  const allowed = Object.keys(schema.auditEvents);
  const now = Date.now();
  const out = [];
  for (const it of input.slice(-300)) {
    if (!it || typeof it !== 'object') continue;
    const e = String(it.e || '');
    const t = Number(it.t);
    if (!allowed.includes(e) || e === 'sunucu_alindi' || e === 'pdf_olusturuldu') continue;
    if (!isFinite(t) || t < now - 60 * 24 * 3600 * 1000 || t > now + 10 * 60 * 1000) continue;
    out.push({ e, t: new Date(t).toISOString(), d: cleanString(it.d, 120) });
  }
  return out;
}

module.exports = { validateSubmission, priceSnapshot, cleanString, sanitizeAudit };
