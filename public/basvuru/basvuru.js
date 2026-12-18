/* ===================================================================
   BERLINER – Online Ön Başvuru Formu (istemci)
   Form alanları shared/form-schema.js dosyasından üretilir.
   =================================================================== */
(function () {
  'use strict';

  var S = window.FORM_SCHEMA;
  var I = window.Icons;
  var DRAFT_KEY = 'brl_basvuru_taslak_v1';
  var DRAFT_FILE_TTL_MS = 20 * 3600 * 1000; // sunucudaki geçici dosyalar 24 saat saklanır
  var STEPS = S.steps;
  var REVIEW = STEPS.length;          // son kontrol ekranının sırası
  var TOTAL = STEPS.length + 1;
  var MAX_BYTES = S.upload.maxBytes;
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var state = {
    data: {},
    files: {},
    step: 0,
    maxStep: 0,
    idem: uid(),
    startedAt: Date.now(),
    touched: {},
    serverErrors: {},
    submitting: false,
    audit: []
  };
  var pdfData = null;

  /* İşlem kaydı (audit trail): adım, onay, belge ve gönderim zamanları */
  function logAudit(e, d) {
    state.audit.push({ e: e, t: Date.now(), d: d || '' });
    if (state.audit.length > 300) state.audit = state.audit.slice(-300);
    saveDraft();
  }
  var cfg = { homeUrl: 'https://www.berliner.com.tr', turnstileSiteKey: null };
  var turnstileToken = null;

  /* ------------------------------------------------------------ yardımcılar */
  function $(sel, ctx) { return (ctx || document).querySelector(sel); }
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function h(html) { var t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; }
  function euro(n) { return Number(n).toLocaleString('tr-TR') + ' €'; }
  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
  }
  function todayIso() { var d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); }
  function fmtBytes(b) { return b < 1024 * 1024 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / 1024 / 1024).toFixed(1).replace('.', ',') + ' MB'; }
  function debounce(fn, ms) { var t; return function () { var a = arguments, s = this; clearTimeout(t); t = setTimeout(function () { fn.apply(s, a); }, ms); }; }
  function icons(ctx) {
    $$('[data-icon]', ctx).forEach(function (n) {
      var s = h(I.svg(n.getAttribute('data-icon'), n.getAttribute('data-cls') || ''));
      n.replaceWith(s);
    });
  }
  function isEmpty(v) { return v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length); }

  function toast(msg, type) {
    var t = h('<div class="toast ' + (type ? 't-' + type : '') + '">' + I.svg(type === 'ok' ? 'check' : type === 'err' ? 'alert' : 'info') + '<div>' + esc(msg) + '</div></div>');
    $('#toasts').appendChild(t);
    setTimeout(function () { t.classList.add('out'); setTimeout(function () { t.remove(); }, 320); }, type === 'err' ? 6500 : 4000);
  }

  /* ------------------------------------------------------------ taslak */
  var saveDraft = debounce(function () {
    try {
      var files = {};
      Object.keys(state.files).forEach(function (k) {
        files[k] = state.files[k].filter(function (f) { return f.status === 'done'; }).map(function (f) { return { token: f.token, name: f.name, size: f.size, mime: f.mime, at: f.at }; });
      });
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ v: S.version, data: state.data, files: files, step: state.step, maxStep: state.maxStep, idem: state.idem, startedAt: state.startedAt, audit: state.audit, savedAt: Date.now() }));
      var a = $('#autosave');
      a.classList.add('saving'); setTimeout(function () { a.classList.remove('saving'); }, 600);
    } catch (_) { /* gizli mod vb. */ }
  }, 350);

  function loadDraft() {
    try {
      var d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
      if (!d || !d.data) return false;
      state.data = d.data || {};
      state.idem = d.idem || state.idem;
      state.startedAt = d.startedAt || state.startedAt;
      state.audit = Array.isArray(d.audit) ? d.audit : [];
      state.step = Math.min(d.step || 0, REVIEW);
      state.maxStep = Math.min(Math.max(d.maxStep || 0, state.step), REVIEW);
      var fresh = function (f) { return f && f.at && Date.now() - f.at < DRAFT_FILE_TTL_MS; };
      if (d.files) {
        Object.keys(d.files).forEach(function (k) {
          if (!S.field(k) || !Array.isArray(d.files[k])) return;
          state.files[k] = d.files[k].filter(fresh).map(function (f) { return { id: uid(), key: k, token: f.token, name: f.name, size: f.size, mime: f.mime, at: f.at, status: 'done', progress: 100 }; });
        });
      }
      return Object.keys(state.data).length > 0;
    } catch (_) { return false; }
  }
  function clearDraft() { try { localStorage.removeItem(DRAFT_KEY); } catch (_) { /* */ } }

  /* ------------------------------------------------------------ alan oluşturma */
  function labelHtml(f, forId) {
    var out = '<label class="f-lbl"' + (forId ? ' for="' + forId + '"' : '') + '>';
    if (f.code) out += '<span class="code">' + esc(f.code) + '</span>';
    out += '<span>' + esc(f.label) + '</span>';
    if (f.required) out += '<span class="req" aria-hidden="true">*</span>';
    if (f.hint && f.type !== 'files') out += '<span class="hint">' + esc(f.hint) + '</span>';
    return out + '</label>';
  }

  function renderField(f) {
    var id = 'f_' + f.key;
    var wrap = h('<div class="field col-' + (f.col || 'full') + '" data-key="' + f.key + '" data-type="' + f.type + '"></div>');
    var html = '';
    var aria = ' aria-describedby="' + id + '_err"' + (f.required ? ' aria-required="true"' : '');

    switch (f.type) {
      case 'text': case 'email': case 'tel': case 'date': case 'number': {
        var type = f.type === 'number' ? 'text' : f.type;
        var extra = '';
        if (f.type === 'tel') extra += ' inputmode="tel" placeholder="05XX XXX XX XX"';
        if (f.type === 'email') extra += ' inputmode="email" placeholder="ornek@eposta.com" spellcheck="false" autocapitalize="off"';
        if (f.type === 'number') extra += ' inputmode="numeric" placeholder="ör. 3.000"';
        if (f.type === 'date' && f.past) extra += ' max="' + todayIso() + '" min="1920-01-01"';
        if (f.type === 'date' && !f.past) extra += ' min="1950-01-01" max="2060-12-31"';
        if (f.max) extra += ' maxlength="' + f.max + '"';
        if (f.autocomplete) extra += ' autocomplete="' + f.autocomplete + '"';
        if (f.key === 'ad_soyad') extra += ' autocapitalize="words"';
        html = labelHtml(f, id) +
          '<div class="control' + (f.type === 'number' ? ' has-suffix' : '') + '">' +
          (f.icon ? '<span class="c-ico">' + I.svg(f.icon) + '</span>' : '') +
          '<input id="' + id + '" name="' + f.key + '" type="' + type + '"' + extra + aria + '>' +
          (f.type === 'number' ? '<span class="suffix">€</span>' : '') +
          '<span class="ok-mark">' + I.svg('check') + '</span></div>';
        break;
      }
      case 'textarea':
        html = labelHtml(f, id) + '<div class="control"><textarea id="' + id + '" name="' + f.key + '" rows="' + (f.rows || 3) + '"' + (f.max ? ' maxlength="' + f.max + '"' : '') + aria + '></textarea></div>' +
          (f.max && f.max >= 1000 ? '<p class="counter" id="' + id + '_cnt">0 / ' + f.max + '</p>' : '');
        break;
      case 'radio': case 'checkbox':
        html = '<fieldset style="border:0;margin:0;padding:0;min-width:0"><legend class="f-lbl" style="padding:0">' + labelHtml(f).replace(/^<label class="f-lbl">|<\/label>$/g, '') + '</legend>' +
          '<div class="chips' + (f.layout === 'grid' ? ' grid-3' : '') + '" role="' + (f.type === 'radio' ? 'radiogroup' : 'group') + '">' +
          f.options.map(function (o) {
            return '<label class="chip"><input type="' + f.type + '" name="' + f.key + '" value="' + esc(o.value) + '"' + aria + '><span><i class="box">' + I.svg('check') + '</i>' + esc(o.label) + '</span></label>';
          }).join('') + '</div></fieldset>';
        break;
      case 'services':
        html = '<p class="f-lbl"><span>' + esc(f.label) + '</span><span class="hint">' + esc(f.hint || '') + '</span></p><div class="services">' +
          f.options.map(function (o) {
            return '<label class="svc"><input type="checkbox" name="' + f.key + '" value="' + esc(o.value) + '"><span><i class="box">' + I.svg('check') + '</i><em>' + esc(o.label) + '</em><b>' + euro(o.price) + '</b></span></label>';
          }).join('') + '</div>' +
          '<div class="svc-total empty" id="svcTotal"><div>Seçilen ek hizmetler<small>Temel hizmet bedeline dâhil değildir</small></div><b>0 €</b></div>';
        break;
      case 'payment':
        html = '<p class="pay-intro">' + esc(f.intro) + '</p><div class="pay" role="radiogroup" aria-label="Ödeme modeli">' + payLabels(f) +
          f.options.map(function (o) { return payCard(f, o); }).join('') + '</div>' +
          '<ul class="pay-notes">' + f.notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>';
        break;
      case 'consent':
        html = '<label class="consent' + (f.tone ? ' tone-' + f.tone : '') + '"><input type="checkbox" id="' + id + '" name="' + f.key + '"' + aria + '><i class="box">' + I.svg('check') + '</i>' +
          '<span class="ctext">' + esc(f.label) + (f.required ? '<span class="req" aria-hidden="true"> *</span>' : '') +
          (f.link === 'kvkk' ? ' <a href="/kvkk" target="_blank" rel="noopener" data-kvkk>Aydınlatma Metni’ni oku</a>' : '') + '</span></label>';
        break;
      case 'files':
        html = '<p class="f-lbl"><span>' + esc(f.label) + '</span></p>' + dropZone(f) + '<ul class="file-list" id="' + id + '_list"></ul>';
        break;
      case 'notice':
        html = '<div class="notice notice-' + (f.tone || 'info') + '">' + I.svg(f.tone === 'warning' ? 'alert' : 'info') + '<div><b>' + esc(f.title || '') + '</b><p>' + esc(f.text || '') + '</p></div></div>';
        break;
    }
    html += '<p class="err" id="' + id + '_err" hidden></p>';
    if (f.key === 'ehliyet_siniflari') html += '<p class="prof-hint" id="profHint" hidden></p>';
    wrap.innerHTML = html;
    return wrap;
  }

  function payLabels(f) {
    var st = f.stages;
    function row(s, cls, dark) { return '<div class="pl ' + (cls || '') + '"><span class="n' + (dark ? ' dark' : '') + '">' + s.no + '</span><div><b>' + esc(s.title) + '</b><small>' + esc(s.sub) + '</small></div></div>'; }
    return '<div class="pay-labels" aria-hidden="true">' + row(st[0]) + row(st[1]) + row(st[2]) +
      '<div class="pl sub"><div><b>Türkiye’de toplam</b></div></div>' + row(st[3], '', true) +
      '<div class="pl total"><div><b>GENEL TOPLAM</b></div></div></div>';
  }
  function payCard(f, o) {
    var st = f.stages;
    function cell(i) {
      var v = o.amounts[i];
      var ml = '<span class="ml">' + esc(st[i].title) + '<small>' + esc(st[i].sub) + '</small></span>';
      if (i === 3) return '<div class="pr' + (v ? '' : ' dash') + '">' + ml + '<span class="val">' + (v ? euro(v) : '—') + '<small>' + esc(o.germanyNote) + '</small></span></div>';
      return '<div class="pr' + (v ? '' : ' dash') + '">' + ml + '<span class="val">' + (v ? euro(v) : '—') + '</span></div>';
    }
    return '<label class="pay-card"><input type="radio" name="' + f.key + '" value="' + o.value + '" aria-label="' + esc(o.label + ' – ' + o.sub + ', genel toplam ' + euro(o.total)) + '">' +
      '<div class="pay-top"><i class="box">' + I.svg('check') + '</i><b>' + esc(o.label) + '</b><small>' + esc(o.sub) + '</small><span class="pill">' + esc(o.badge) + '</span></div>' +
      cell(0) + cell(1) + cell(2) +
      '<div class="pr sub"><span class="ml">Türkiye’de toplam</span><span class="val">' + euro(o.turkey) + '</span></div>' +
      cell(3) +
      '<div class="pr total"><span class="ml">Genel toplam</span><span class="val">' + euro(o.total) + '</span></div></label>';
  }
  function dropZone(f) {
    var video = f.kind === 'video';
    var accept = video ? S.upload.acceptVideo : S.upload.accept;
    return '<div class="drop" data-drop="' + f.key + '">' +
      '<div class="d-ico">' + I.svg(video ? 'video' : 'upload') + '</div>' +
      '<div class="d-txt"><b>' + (video ? 'Videoyu buraya sürükleyin' : 'Dosyaları buraya sürükleyin') + '</b><small>' + esc(f.hint || '') + '</small></div>' +
      '<div class="d-btns"><button type="button" class="btn btn-sm btn-dark" data-pick>' + I.svg('file') + (video ? 'Video seç' : 'Dosya seç') + '</button>' +
      '<button type="button" class="btn btn-sm btn-ghost cam-btn" data-cam>' + I.svg(video ? 'video' : 'camera') + (video ? 'Video çek' : 'Fotoğraf çek') + '</button></div>' +
      '<input type="file" hidden data-input accept="' + accept + '"' + ((f.maxFiles || 5) > 1 ? ' multiple' : '') + '>' +
      '<input type="file" hidden data-camera accept="' + (video ? 'video/*' : 'image/*') + '" capture="environment">' +
      '</div>';
  }

  /* ------------------------------------------------------------ adımları kur */
  function build() {
    var stepper = $('#stepper');
    var stepsEl = $('#steps');
    var items = STEPS.map(function (s) { return { title: s.title, icon: s.icon }; }).concat([{ title: 'Son Kontrol', icon: 'check' }]);
    items.forEach(function (it, i) {
      stepper.appendChild(h('<li data-i="' + i + '"><button type="button" class="step-dot" aria-label="Adım ' + (i + 1) + ': ' + esc(it.title) + '">' + I.svg(it.icon) + '</button><span class="step-name">' + esc(it.title) + '</span></li>'));
    });

    STEPS.forEach(function (s, i) {
      var sec = h('<section class="step" id="step-' + i + '" data-i="' + i + '" hidden aria-labelledby="h-' + i + '"></section>');
      sec.appendChild(h('<div class="step-head"><div class="step-ico">' + I.svg(s.icon) + '<i>' + (i + 1) + '</i></div><div><h2 id="h-' + i + '" tabindex="-1">' + esc(s.title) + '</h2><p>' + esc(s.subtitle) + '</p></div><span class="step-no">ADIM ' + (i + 1) + ' / ' + STEPS.length + '</span></div>'));
      var grid = h('<div class="grid"></div>');
      s.fields.forEach(function (f) { grid.appendChild(renderField(f)); });
      sec.appendChild(grid);
      stepsEl.appendChild(sec);
    });
    var rv = h('<section class="step" id="step-' + REVIEW + '" data-i="' + REVIEW + '" hidden aria-labelledby="h-' + REVIEW + '">' +
      '<div class="step-head"><div class="step-ico">' + I.svg('check') + '<i>' + TOTAL + '</i></div><div><h2 id="h-' + REVIEW + '" tabindex="-1">Son Kontrol</h2><p>Göndermeden önce bilgilerinizi gözden geçirin</p></div><span class="step-no">SON ADIM</span></div>' +
      '<div class="review" id="review"></div><div class="turnstile-box" id="turnstile"></div></section>');
    stepsEl.appendChild(rv);

    bindInputs();
    $$('[data-drop]').forEach(bindDrop);
  }

  /* ------------------------------------------------------------ değerler */
  function readField(f) {
    var els = $$('[name="' + f.key + '"]');
    if (!els.length) return;
    if (f.type === 'checkbox' || f.type === 'services') return els.filter(function (e) { return e.checked; }).map(function (e) { return e.value; });
    if (f.type === 'radio' || f.type === 'payment') { var c = els.find(function (e) { return e.checked; }); return c ? c.value : ''; }
    if (f.type === 'consent') return els[0].checked;
    return els[0].value;
  }
  function writeField(f, v) {
    var els = $$('[name="' + f.key + '"]');
    if (!els.length) return;
    if (f.type === 'checkbox' || f.type === 'services') els.forEach(function (e) { e.checked = Array.isArray(v) && v.indexOf(e.value) !== -1; });
    else if (f.type === 'radio' || f.type === 'payment') els.forEach(function (e) { e.checked = e.value === v; });
    else if (f.type === 'consent') els[0].checked = v === true;
    else els[0].value = v == null ? '' : v;
    if (f.type === 'textarea') updateCounter(f);
  }
  function updateCounter(f) {
    var c = $('#f_' + f.key + '_cnt');
    if (c) c.textContent = String((state.data[f.key] || '').length) + ' / ' + f.max;
  }

  function bindInputs() {
    S.allFields().forEach(function (f) {
      if (f.type === 'files') return;
      $$('[name="' + f.key + '"]').forEach(function (inp) {
        var ev = (f.type === 'radio' || f.type === 'checkbox' || f.type === 'services' || f.type === 'payment' || f.type === 'consent' || f.type === 'date') ? 'change' : 'input';
        inp.addEventListener(ev, function () {
          if (f.type === 'number') {
            var raw = inp.value.replace(/[^\d]/g, '').slice(0, 7);
            inp.value = raw ? Number(raw).toLocaleString('tr-TR') : '';
          }
          state.data[f.key] = readField(f);
          delete state.serverErrors[f.key];
          if (f.type === 'textarea') updateCounter(f);
          if (ev === 'change') state.touched[f.key] = true;
          if (state.touched[f.key]) showFieldState(f);
          if (f.type === 'consent') logAudit(state.data[f.key] ? 'onay_verildi' : 'onay_geri_alindi', f.key);
          applyVisibility(true);
          if (f.type === 'services') updateServicesTotal();
          if (f.key === 'ehliyet_siniflari') updateProfessionHint();
          refreshStepErrorDot(state.step);
          saveDraft();
        });
        if (ev === 'input') {
          inp.addEventListener('blur', function () {
            if (f.type === 'tel') { inp.value = formatPhone(inp.value); state.data[f.key] = inp.value; }
            if (f.type === 'text' || f.type === 'textarea') { var t = inp.value.replace(/\s+$/,''); if (t !== inp.value) { inp.value = t; state.data[f.key] = t; } }
            if (!isEmpty(state.data[f.key]) || f.required) state.touched[f.key] = true;
            if (state.touched[f.key]) showFieldState(f);
            saveDraft();
          });
        }
      });
    });
    // KVKK bağlantısı: onay kutusunu tetiklemeden modal aç
    document.addEventListener('click', function (e) {
      var a = e.target.closest('[data-kvkk]');
      if (a) { e.preventDefault(); e.stopPropagation(); openKvkk(); }
    });
  }

  function formatPhone(v) {
    var d = String(v || '').replace(/\D/g, '');
    if (d.length === 10 && d[0] === '5') d = '0' + d;
    if (d.length === 12 && d.indexOf('90') === 0) return '+90 ' + d.slice(2, 5) + ' ' + d.slice(5, 8) + ' ' + d.slice(8, 10) + ' ' + d.slice(10);
    if (d.length === 11 && d[0] === '0') return d.slice(0, 4) + ' ' + d.slice(4, 7) + ' ' + d.slice(7, 9) + ' ' + d.slice(9);
    return String(v || '').trim();
  }

  function applyVisibility(animate) {
    S.allFields().forEach(function (f) {
      if (!f.showIf) return;
      var w = $('.field[data-key="' + f.key + '"]');
      var vis = S.isVisible(f, state.data);
      var wasHidden = w.classList.contains('is-hidden');
      w.classList.toggle('is-hidden', !vis);
      if (vis && wasHidden && animate) { w.classList.remove('appear'); void w.offsetWidth; w.classList.add('appear'); }
      if (!vis) clearFieldState(f);
    });
  }

  function updateProfessionHint() {
    var el = $('#profHint');
    if (!el) return;
    var list = S.estimateProfessions(state.data.ehliyet_siniflari);
    el.hidden = !list.length;
    el.innerHTML = list.length ? I.svg('briefcase') + '<span>Ehliyetinize göre tahmini meslek: <b>' + list.map(function (v) { return esc(S.professionLabel(v)); }).join(', ') + '</b></span>' : '';
  }

  function updateServicesTotal() {
    var f = S.field('ek_hizmetler');
    var sel = state.data.ek_hizmetler || [];
    var total = f.options.filter(function (o) { return sel.indexOf(o.value) !== -1; }).reduce(function (a, o) { return a + o.price; }, 0);
    var box = $('#svcTotal');
    if (!box) return;
    box.classList.toggle('empty', !sel.length);
    box.querySelector('b').textContent = euro(total);
    box.querySelector('div').firstChild.textContent = sel.length ? 'Seçilen ek hizmetler (' + sel.length + ')' : 'Seçilen ek hizmetler';
  }

  /* ------------------------------------------------------------ doğrulama */
  function fieldError(f) {
    if (!S.isVisible(f, state.data)) return null;
    if (state.serverErrors[f.key]) return state.serverErrors[f.key];
    if (f.type === 'files') {
      var items = state.files[f.key] || [];
      if (items.some(function (x) { return x.status === 'uploading'; })) return 'Dosyalar yükleniyor, lütfen bekleyin.';
      if (items.some(function (x) { return x.status === 'error'; })) return 'Yüklenemeyen dosyaları kaldırın veya yeniden deneyin.';
      if (f.maxFiles && items.length > f.maxFiles) return 'En fazla ' + f.maxFiles + ' dosya yükleyebilirsiniz.';
      return null;
    }
    return S.validateField(f, state.data[f.key], state.data);
  }

  function showFieldState(f, err) {
    var w = $('.field[data-key="' + f.key + '"]');
    if (!w) return null;
    if (err === undefined) err = fieldError(f);
    var p = $('#f_' + f.key + '_err');
    w.classList.toggle('invalid', !!err);
    var textual = ['text', 'email', 'tel', 'date', 'number', 'textarea'].indexOf(f.type) !== -1;
    w.classList.toggle('valid', !err && textual && !isEmpty(state.data[f.key]));
    if (err) { p.innerHTML = I.svg('alert') + '<span>' + esc(err) + '</span>'; p.hidden = false; }
    else { p.hidden = true; p.textContent = ''; }
    $$('input, textarea', w).forEach(function (i) { if (err) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid'); });
    return err;
  }
  function clearFieldState(f) {
    var w = $('.field[data-key="' + f.key + '"]');
    if (!w) return;
    w.classList.remove('invalid', 'valid');
    var p = $('#f_' + f.key + '_err'); if (p) p.hidden = true;
  }

  function stepErrors(i) {
    if (i >= REVIEW) return [];
    return STEPS[i].fields.filter(function (f) { return !!fieldError(f); });
  }
  function validateStep(i) {
    var bad = [];
    STEPS[i].fields.forEach(function (f) {
      state.touched[f.key] = true;
      var e = showFieldState(f);
      if (e) bad.push(f);
    });
    return bad;
  }
  function refreshStepErrorDot(i) {
    var li = $('#stepper li[data-i="' + i + '"]');
    if (li && li.classList.contains('has-error') && !stepErrors(i).length) li.classList.remove('has-error');
  }

  function shake(fields) {
    fields.forEach(function (f) {
      var w = $('.field[data-key="' + f.key + '"]');
      if (!w) return;
      w.classList.remove('shake'); void w.offsetWidth; w.classList.add('shake');
    });
    var first = fields[0] && $('.field[data-key="' + fields[0].key + '"]');
    if (first) {
      first.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
      var focusable = $('input:not([type=hidden]), textarea, button', first);
      if (focusable) setTimeout(function () { try { focusable.focus({ preventScroll: true }); } catch (_) { /* */ } }, 350);
    }
  }

  /* ------------------------------------------------------------ adım geçişi */
  function goTo(i, opts) {
    opts = opts || {};
    var prev = state.step;
    var cur = $('#step-' + prev);
    var next = $('#step-' + i);
    if (!next) return;
    if (cur && cur !== next) { cur.hidden = true; cur.classList.remove('enter-fwd', 'enter-back'); }
    next.hidden = false;
    next.classList.remove('enter-fwd', 'enter-back');
    if (!opts.initial) { void next.offsetWidth; next.classList.add(i >= prev ? 'enter-fwd' : 'enter-back'); }
    state.step = i;
    state.maxStep = Math.max(state.maxStep, i);

    if (i === REVIEW) renderReview();

    updateChrome();
    reveal(next);
    saveDraft();

    if (!opts.initial) {
      var top = $('#wizard').getBoundingClientRect().top + window.scrollY - 8;
      if (window.scrollY > top) window.scrollTo({ top: top, behavior: reduceMotion ? 'auto' : 'smooth' });
      var hd = $('#h-' + i);
      if (hd) setTimeout(function () { try { hd.focus({ preventScroll: true }); } catch (_) { /* */ } }, 60);
    }
  }

  function updateChrome() {
    var i = state.step;
    var title = i === REVIEW ? 'Son Kontrol' : STEPS[i].title;
    $('#stepCounter').textContent = 'Adım ' + (i + 1) + ' / ' + TOTAL;
    $('#stepName').textContent = title;
    var pct = Math.round(i / TOTAL * 100);
    $('#progressFill').style.width = Math.max(pct, 3) + '%';
    animateNumber($('#progressPct'), pct);
    $$('#stepper li').forEach(function (li) {
      var k = Number(li.getAttribute('data-i'));
      li.classList.toggle('active', k === i);
      li.classList.toggle('done', k !== i && k <= state.maxStep);
      $('.step-dot', li).disabled = k > state.maxStep;
      if (k === i) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });
    var prevBtn = $('#prevBtn');
    prevBtn.classList.toggle('invisible', i === 0);
    var nb = $('#nextBtn');
    $('.lbl', nb).textContent = i === REVIEW ? 'Başvuruyu Gönder' : (i === REVIEW - 1 ? 'Kontrol Et' : 'Devam Et');
    document.title = title + ' • Ön Başvuru Formu | BERLINER';
  }

  var pctTimer;
  function animateNumber(el, to) {
    var from = parseInt(el.textContent, 10) || 0;
    if (reduceMotion || from === to) { el.textContent = to + '%'; return; }
    var t0 = performance.now();
    cancelAnimationFrame(pctTimer);
    (function tick(t) {
      var p = Math.min(1, (t - t0) / 600);
      el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - p, 3))) + '%';
      if (p < 1) pctTimer = requestAnimationFrame(tick);
    })(t0);
  }

  var revealObs = 'IntersectionObserver' in window ? new IntersectionObserver(function (ents) {
    ents.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); revealObs.unobserve(e.target); } });
  }, { rootMargin: '0px 0px -40px 0px' }) : null;
  function reveal(sec) {
    var items = $$('.grid > .field, .review > *', sec);
    items.forEach(function (n, k) {
      if (!revealObs || reduceMotion) { n.classList.add('in'); return; }
      n.classList.remove('in');
      n.classList.add('reveal');
      n.style.setProperty('--d', Math.min(k, 10) * 45 + 'ms');
      revealObs.observe(n);
    });
  }

  function next() {
    if (state.submitting) return;
    if (state.step === REVIEW) return submit();
    var bad = validateStep(state.step);
    var li = $('#stepper li[data-i="' + state.step + '"]');
    if (bad.length) {
      li.classList.add('has-error');
      shake(bad);
      toast(bad.length === 1 ? 'Lütfen işaretli alanı kontrol edin.' : 'Lütfen işaretli ' + bad.length + ' alanı kontrol edin.', 'err');
      return;
    }
    li.classList.remove('has-error');
    logAudit('adim_tamamlandi', (state.step + 1) + '. ' + STEPS[state.step].title);
    goTo(state.step + 1);
  }
  function prev() { if (state.step > 0 && !state.submitting) goTo(state.step - 1); }

  /* ------------------------------------------------------------ dosya yükleme */
  function uploadFile(file, field, onProgress) {
    return new Promise(function (resolve, reject) {
      var fd = new FormData();
      fd.append('field', field);
      fd.append('file', file, file.name || (field + '.png'));
      var xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/uploads');
      xhr.timeout = 120000;
      xhr.upload.onprogress = function (e) { if (e.lengthComputable && onProgress) onProgress(Math.round(e.loaded / e.total * 100)); };
      xhr.onload = function () {
        var j = {};
        try { j = JSON.parse(xhr.responseText); } catch (_) { /* */ }
        if (xhr.status === 201 && j.token) resolve(j);
        else reject(new Error(j.error || 'Dosya yüklenemedi.'));
      };
      xhr.onerror = function () { reject(new Error('Bağlantı hatası. İnternetinizi kontrol edip tekrar deneyin.')); };
      xhr.ontimeout = function () { reject(new Error('Yükleme zaman aşımına uğradı. Tekrar deneyin.')); };
      xhr.send(fd);
    });
  }

  var OK_EXT = /\.(jpe?g|png|webp|heic|heif|pdf)$/i;
  var OK_VID = /\.(mp4|mov|m4v|webm|3gp)$/i;
  function isVideoField(key) { var f = S.field(key); return !!(f && f.kind === 'video'); }
  function precheck(file, key) {
    var video = isVideoField(key);
    var max = video ? S.upload.videoMaxBytes : MAX_BYTES;
    if (file.size > max) return '“' + file.name + '” ' + Math.round(max / 1048576) + ' MB sınırını aşıyor.';
    if (!file.size) return '“' + file.name + '” boş görünüyor.';
    var okType = video ? (OK_VID.test(file.name) || /^video\//.test(file.type)) : (OK_EXT.test(file.name) || /^image\/|application\/pdf/.test(file.type));
    if (!okType) return '“' + file.name + '” desteklenmeyen bir dosya türü. ' + (video ? 'MP4, MOV, WEBM veya 3GP video yükleyin.' : 'JPG, PNG, WEBP, HEIC veya PDF yükleyin.');
    return null;
  }
  function fileList(key) { if (!state.files[key]) state.files[key] = []; return state.files[key]; }
  function fileKeys() { return S.allFields().filter(function (f) { return f.type === 'files'; }).map(function (f) { return f.key; }); }

  function bindDrop(zone) {
    var key = zone.getAttribute('data-drop');
    var input = $('[data-input]', zone);
    var cam = $('[data-camera]', zone);
    $('[data-pick]', zone).addEventListener('click', function () { input.click(); });
    $('[data-cam]', zone).addEventListener('click', function () { cam.click(); });
    function take(list) { addDocs(key, Array.prototype.slice.call(list)); }
    input.addEventListener('change', function () { take(input.files); input.value = ''; });
    cam.addEventListener('change', function () { take(cam.files); cam.value = ''; });
    ['dragenter', 'dragover'].forEach(function (ev) { zone.addEventListener(ev, function (e) { e.preventDefault(); zone.classList.add('over'); }); });
    ['dragleave', 'dragend'].forEach(function (ev) { zone.addEventListener(ev, function (e) { if (!zone.contains(e.relatedTarget)) zone.classList.remove('over'); }); });
    zone.addEventListener('drop', function (e) { e.preventDefault(); zone.classList.remove('over'); if (e.dataTransfer && e.dataTransfer.files.length) take(e.dataTransfer.files); });
  }

  var replaceTarget = null;
  function addDocs(key, list) {
    var f = S.field(key);
    var items = fileList(key);
    var max = f.maxFiles || 5;
    var room = max - items.length + (replaceTarget ? 1 : 0);
    if (list.length > room) { toast(max === 1 ? 'Bu alana yalnızca 1 dosya yükleyebilirsiniz. Değiştirmek için mevcut dosyanın yanındaki “Değiştir”e basın.' : 'En fazla ' + max + ' dosya yükleyebilirsiniz.', 'err'); list = list.slice(0, Math.max(0, room)); }
    list.forEach(function (file) {
      var err = precheck(file, key);
      if (err) { toast(err, 'err'); return; }
      var item = { id: uid(), key: key, name: file.name, size: file.size, mime: file.type, status: 'uploading', progress: 0, file: file };
      if (/^image\/(jpeg|png|webp)/.test(file.type)) item.preview = URL.createObjectURL(file);
      if (replaceTarget) {
        var idx = items.findIndex(function (x) { return x.id === replaceTarget; });
        if (idx !== -1) items.splice(idx, 1, item); else items.push(item);
        replaceTarget = null;
      } else items.push(item);
      startDocUpload(item);
    });
    replaceTarget = null;
    renderDocs(key);
  }
  function startDocUpload(item) {
    item.status = 'uploading'; item.progress = 0;
    uploadFile(item.file, item.key, function (p) { item.progress = p; updateDocItem(item); })
      .then(function (r) { item.status = 'done'; item.token = r.token; item.progress = 100; item.at = Date.now(); item.name = r.name; logAudit('belge_yuklendi', r.name); updateDocItem(item); afterDocsChange(item.key); })
      .catch(function (e) { item.status = 'error'; item.error = e.message; updateDocItem(item); afterDocsChange(item.key); });
  }
  function afterDocsChange(key) {
    var f = S.field(key);
    var w = $('.field[data-key="' + key + '"]');
    if (state.touched[key] || (w && w.classList.contains('invalid'))) showFieldState(f);
    refreshStepErrorDot(state.step);
    saveDraft();
  }
  function renderDocs(key) {
    if (!key) { fileKeys().forEach(renderDocs); return; }
    var ul = $('#f_' + key + '_list');
    if (!ul) return;
    var items = fileList(key);
    var ids = items.map(function (x) { return x.id; });
    $$('.file-item', ul).forEach(function (li) { if (ids.indexOf(li.getAttribute('data-id')) === -1) li.remove(); });
    items.forEach(function (item, k) {
      var li = $('.file-item[data-id="' + item.id + '"]', ul);
      if (!li) {
        var ico = item.preview ? '<img alt="" src="' + item.preview + '">' : I.svg(/^video\//.test(item.mime || '') || OK_VID.test(item.name) ? 'video' : /pdf/i.test(item.mime || item.name) ? 'file' : 'image');
        li = h('<li class="file-item" data-id="' + item.id + '">' +
          '<div class="f-ico">' + ico + '</div>' +
          '<div class="f-meta"><div class="f-name"></div><div class="f-sub"></div><div class="f-bar"><i></i></div></div>' +
          '<div class="f-actions"><button type="button" class="btn btn-xs btn-soft" data-act="replace" title="Değiştir">' + I.svg('refresh') + '<span class="sr-only">Değiştir</span></button>' +
          '<button type="button" class="btn btn-xs btn-soft" data-act="remove" title="Kaldır">' + I.svg('trash') + '<span class="sr-only">Kaldır</span></button></div></li>');
        li.addEventListener('click', function (e) {
          var b = e.target.closest('[data-act]'); if (!b) return;
          var it = fileList(key).find(function (x) { return x.id === item.id; });
          if (!it) return;
          if (b.getAttribute('data-act') === 'remove') {
            li.classList.add('removing');
            if (it.status === 'done') logAudit('belge_kaldirildi', it.name);
            setTimeout(function () { state.files[key] = fileList(key).filter(function (x) { return x.id !== item.id; }); if (it.preview) URL.revokeObjectURL(it.preview); renderDocs(key); afterDocsChange(key); }, 260);
          } else if (b.getAttribute('data-act') === 'retry') {
            startDocUpload(it);
          } else {
            replaceTarget = item.id;
            $('[data-drop="' + key + '"] [data-input]').click();
          }
        });
        var after = ul.children[k];
        ul.insertBefore(li, after || null);
      }
      updateDocItem(item);
    });
  }
  function updateDocItem(item) {
    var li = $('.file-item[data-id="' + item.id + '"]');
    if (!li) return;
    li.classList.toggle('done', item.status === 'done');
    li.classList.toggle('error', item.status === 'error');
    $('.f-name', li).textContent = item.name;
    var sub = $('.f-sub', li);
    if (item.status === 'uploading') sub.innerHTML = 'Yükleniyor… %' + item.progress + ' • ' + fmtBytes(item.size);
    else if (item.status === 'done') sub.innerHTML = I.svg('check') + 'Yüklendi • ' + fmtBytes(item.size);
    else sub.innerHTML = I.svg('alert') + esc(item.error || 'Yüklenemedi');
    $('.f-bar i', li).style.width = item.progress + '%';
    var rep = $('[data-act="replace"], [data-act="retry"]', li);
    if (item.status === 'error' && item.file) { rep.setAttribute('data-act', 'retry'); rep.title = 'Tekrar dene'; }
    else { rep.setAttribute('data-act', 'replace'); rep.title = 'Değiştir'; }
  }

  /* ------------------------------------------------------------ son kontrol */
  function displayValue(f) {
    var v = state.data[f.key];
    switch (f.type) {
      case 'radio': return isEmpty(v) ? '' : esc(S.optionLabel(f, v));
      case 'checkbox': return isEmpty(v) ? '' : v.map(function (x) { return esc(S.optionLabel(f, x)); }).join(', ');
      case 'date': return isEmpty(v) ? '' : esc(S.formatDateTR(v));
      case 'number': return isEmpty(v) ? '' : esc(v) + ' €';
      case 'consent': return v === true ? '✓ Onaylandı' : (f.required ? '' : 'Onaylanmadı');
      case 'services': {
        if (isEmpty(v)) return 'Seçilmedi';
        var tot = 0;
        var rows = f.options.filter(function (o) { return v.indexOf(o.value) !== -1; }).map(function (o) { tot += o.price; return esc(o.label) + ' — ' + euro(o.price); });
        return rows.join('\n') + '\nToplam: ' + euro(tot);
      }
      case 'payment': {
        var o = f.options.find(function (x) { return x.value === v; });
        return o ? esc(o.label + ' (' + o.sub + ') — Türkiye’de ' + euro(o.turkey) + ', Almanya’da ' + (o.amounts[3] ? euro(o.amounts[3]) + ' (' + o.germanyNote + ')' : 'ödeme yok') + ' • Genel toplam ' + euro(o.total)) : '';
      }
      case 'files': {
        var items = fileList(f.key).filter(function (x) { return x.status === 'done'; });
        return items.length ? items.map(function (x) { return '📎 ' + esc(x.name); }).join('\n') : (f.kind === 'video' ? 'Video eklenmedi' : 'Belge eklenmedi');
      }
      default: return isEmpty(v) ? '' : esc(v);
    }
  }

  function renderReview() {
    var box = $('#review');
    var totalBad = 0;
    var html = '';
    STEPS.forEach(function (s, i) {
      var bad = stepErrors(i);
      totalBad += bad.length;
      $('#stepper li[data-i="' + i + '"]').classList.toggle('has-error', !!bad.length);
      html += '<section class="rv-sec"><div class="rv-head' + (bad.length ? ' bad' : '') + '"><span class="n">' + (i + 1) + '</span><h3>' + esc(s.title) + '</h3>' +
        (bad.length ? '<span class="warn">' + I.svg('alert') + bad.length + ' eksik</span>' : '') +
        '<button type="button" class="btn btn-xs btn-ghost" data-edit="' + i + '">' + I.svg('pen') + 'Düzenle</button></div><dl class="rv-list">';
      s.fields.forEach(function (f) {
        if (!S.isVisible(f, state.data) || f.type === 'notice') return;
        var label = f.type === 'consent' ? (f.key === 'kvkk_acik_riza' ? 'KVKK Açık Rıza Beyanı' : f.key === 'dogruluk_beyani' ? 'Doğruluk beyanı' : 'Sözleşme örneği talebi') : f.label;
        var val = displayValue(f);
        var err = fieldError(f);
        var cls = err ? 'bad' : (val ? '' : 'empty');
        html += '<dt>' + (f.code ? '<span class="code">' + esc(f.code) + '</span>' : '') + '<span>' + esc(label) + '</span></dt><dd class="' + cls + '">' + (err ? esc(err) : (val || '—')) + '</dd>';
      });
      html += '</dl></section>';
    });
    var banner = totalBad
      ? '<div class="review-banner bad">' + I.svg('alert') + '<div>Göndermeden önce düzeltilmesi gereken <b>' + totalBad + '</b> alan var. İlgili bölümdeki “Düzenle” butonuna tıklayın.</div></div>'
      : '<div class="review-banner">' + I.svg('shield') + '<div>Her şey hazır görünüyor. Bilgilerinizi kontrol edip <b>Başvuruyu Gönder</b> butonuna tıklayın.</div></div>';
    box.innerHTML = banner + html;
    $$('[data-edit]', box).forEach(function (b) {
      b.addEventListener('click', function () {
        var i = Number(b.getAttribute('data-edit'));
        goTo(i);
        var bad = validateStep(i);
        if (bad.length) setTimeout(function () { shake(bad); }, 300);
      });
    });
    reveal($('#step-' + REVIEW));
    mountTurnstile();
    var last = state.audit[state.audit.length - 1];
    if (!last || last.e !== 'son_kontrol') logAudit('son_kontrol');
  }

  function mountTurnstile() {
    if (!cfg.turnstileSiteKey || $('#turnstile').dataset.mounted) return;
    $('#turnstile').dataset.mounted = '1';
    window.onTurnstileLoad = function () {
      window.turnstile.render('#turnstile', {
        sitekey: cfg.turnstileSiteKey, language: 'tr',
        callback: function (t) { turnstileToken = t; },
        'expired-callback': function () { turnstileToken = null; }
      });
    };
    var s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onTurnstileLoad&render=explicit';
    s.async = true; document.head.appendChild(s);
  }

  /* ------------------------------------------------------------ gönderim */
  function submit() {
    if (cfg.acceptingApplications === false) {
      toast('Online başvuru sistemi şu anda kurulum aşamasındadır. Lütfen proje@berliner.com.tr adresine yazın veya +90 312 418 70 70 numarasını arayın.', 'err');
      return;
    }
    // Tüm adımları tekrar doğrula
    for (var i = 0; i < STEPS.length; i++) {
      if (stepErrors(i).length) {
        renderReview();
        toast('Göndermeden önce eksik alanları tamamlayın.', 'err');
        var bad = $('.rv-head.bad');
        if (bad) bad.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
        return;
      }
    }
    if (cfg.turnstileSiteKey && !turnstileToken) { toast('Lütfen güvenlik doğrulamasını tamamlayın.', 'err'); return; }

    logAudit('gonder_tiklandi');
    var payload = {
      audit: state.audit,
      idempotencyKey: state.idem,
      clientVersion: 4,
      attribution: attribution ? { source: attribution.source, campaign: attribution.campaign, referrer: attribution.referrer } : null,
      startedAt: state.startedAt,
      website: $('#hp').value,
      turnstileToken: turnstileToken,
      data: state.data,
      files: (function () {
        var out = {};
        fileKeys().forEach(function (k) {
          var f = S.field(k);
          if (!S.isVisible(f, state.data)) return;
          out[k] = fileList(k).filter(function (x) { return x.status === 'done'; }).map(function (x) { return x.token; });
        });
        return out;
      })()
    };

    state.submitting = true;
    var btn = $('#nextBtn');
    btn.classList.add('is-loading'); btn.disabled = true;
    $('#prevBtn').disabled = true;

    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 60000);

    fetch('/api/applications', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, body: j }; });
    }).then(function (res) {
      clearTimeout(timer);
      // Başarı mesajı yalnızca sunucu kaydı onayladıktan sonra gösterilir
      if ((res.status === 201 || res.status === 200) && res.body.ok && res.body.applicationNo) { pdfData = res.body.pdf || null; return showSuccess(res.body.applicationNo); }
      endSubmitting();
      if (res.status === 422 && res.body.fields) {
        state.serverErrors = res.body.fields;
        Object.keys(res.body.fields).forEach(function (k) {
          if (state.files[k]) { state.files[k] = state.files[k].filter(function (x) { return x.status !== 'done'; }); renderDocs(k); }
        });
        renderReview();
        // Sunucu hatalarını alan yeniden değişene kadar göster, ama dosya hataları yeniden yüklemeyle giderilir
        fileKeys().forEach(function (k) { delete state.serverErrors[k]; });
        toast(res.body.error || 'Lütfen işaretli alanları kontrol edin.', 'err');
        return;
      }
      toast(res.body.error || 'Başvurunuz gönderilemedi. Lütfen tekrar deneyin.', 'err');
    }).catch(function () {
      clearTimeout(timer);
      endSubmitting();
      toast('Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin; bilgileriniz bu cihazda saklandı.', 'err');
    });
  }
  function endSubmitting() {
    state.submitting = false;
    var btn = $('#nextBtn');
    btn.classList.remove('is-loading'); btn.disabled = false;
    $('#prevBtn').disabled = false;
    if (window.turnstile && cfg.turnstileSiteKey) { try { window.turnstile.reset('#turnstile'); turnstileToken = null; } catch (_) { /* */ } }
  }

  function showSuccess(no) {
    clearDraft();
    state.submitting = false;
    $('#progressFill').style.width = '100%';
    animateNumber($('#progressPct'), 100);
    $$('#stepper li').forEach(function (li) { li.classList.remove('active', 'has-error'); li.classList.add('done'); });
    setTimeout(function () {
      $('#wizard').hidden = true;
      var s = $('#success');
      s.hidden = false;
      $('#appNo').textContent = no;
      $('#pdfBtn').hidden = !pdfData;
      $('#pdfMissing').hidden = !!pdfData;
      $('#homeBtn').href = cfg.homeUrl || '/';
      window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
      s.focus({ preventScroll: true });
      document.title = 'Başvurunuz alındı • ' + no + ' | BERLINER';
      confetti();
    }, 450);
  }
  function confetti() {
    if (reduceMotion) return;
    var box = $('#confetti');
    var colors = ['#d7141a', '#f5bf00', '#17191f', '#12a150', '#ef3b2d'];
    for (var i = 0; i < 34; i++) {
      var a = Math.random() * Math.PI * 2, d = 80 + Math.random() * 120;
      var p = document.createElement('i');
      p.style.background = colors[i % colors.length];
      p.style.setProperty('--x', Math.cos(a) * d + 'px');
      p.style.setProperty('--y', Math.sin(a) * d + 'px');
      p.style.setProperty('--r', (Math.random() * 720 - 360) + 'deg');
      p.style.animationDelay = (.75 + Math.random() * .2) + 's';
      box.appendChild(p);
    }
  }

  /* ------------------------------------------------------------ KVKK modal */
  var kvkkCache = null;
  function openKvkk() {
    var bd = h('<div class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="kvkkTitle"><div class="modal"><div class="modal-head"><h2 id="kvkkTitle">KVKK Aydınlatma Metni</h2><button type="button" class="btn btn-icon btn-sm btn-soft" data-close aria-label="Kapat">' + I.svg('x') + '</button></div><div class="modal-body">Yükleniyor…</div><div class="modal-foot"><button type="button" class="btn btn-sm btn-dark" data-close>Okudum, kapat</button></div></div></div>');
    document.body.appendChild(bd);
    var prevFocus = document.activeElement;
    function close() { bd.remove(); document.removeEventListener('keydown', onKey); if (prevFocus) prevFocus.focus(); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', onKey);
    bd.addEventListener('click', function (e) { if (e.target === bd || e.target.closest('[data-close]')) close(); });
    $('[data-close]', bd).focus();
    var body = $('.modal-body', bd);
    (kvkkCache ? Promise.resolve(kvkkCache) : fetch('/kvkk').then(function (r) { return r.text(); }).then(function (t) {
      var doc = new DOMParser().parseFromString(t, 'text/html');
      var art = doc.querySelector('article');
      kvkkCache = art ? art.innerHTML : '';
      return kvkkCache;
    })).then(function (html) { body.innerHTML = html || 'Metin yüklenemedi. <a href="/kvkk" target="_blank" rel="noopener">Yeni sekmede açın</a>.'; })
      .catch(function () { body.innerHTML = 'Metin yüklenemedi. <a href="/kvkk" target="_blank" rel="noopener">Yeni sekmede açın</a>.'; });
  }

  /* ------------------------------------------------------------ başlat */
  function restoreUI() {
    S.allFields().forEach(function (f) {
      if (f.type === 'files') return;
      if (state.data[f.key] !== undefined) writeField(f, state.data[f.key]);
    });
    applyVisibility(false);
    updateServicesTotal();
    updateProfessionHint();
    renderDocs();
  }

  /* ------------------------------------------------------------ kaynak (nereden geldi) */
  var SRC_KEY = 'brl_kaynak_v1';
  var attribution = null;
  function captureAttribution() {
    var q = new URLSearchParams(location.search);
    var rawSrc = q.get('kaynak') || q.get('utm_source') || q.get('ref') || q.get('k');
    var rawCamp = q.get('kampanya') || q.get('utm_campaign') || q.get('c');
    var refHost = '';
    try { if (document.referrer) { var u = new URL(document.referrer); if (u.host !== location.host) refHost = u.hostname; } } catch (_) { /* */ }
    var stored = null;
    try { stored = JSON.parse(localStorage.getItem(SRC_KEY) || 'null'); } catch (_) { /* */ }
    var fresh = null;
    if (rawSrc) fresh = { source: S.normalizeSource(rawSrc), campaign: rawCamp ? S.slug(rawCamp, 60) : null, referrer: refHost || null };
    else if (refHost) fresh = { source: S.sourceFromReferrer(refHost), campaign: rawCamp ? S.slug(rawCamp, 60) : null, referrer: refHost };
    else if (!stored) fresh = { source: S.sourceFromReferrer('', navigator.userAgent), campaign: null, referrer: null };
    // Linkle veya başka bir siteden gelindiyse o geçerli olur; yoksa ilk gelişteki kaynak korunur (30 gün)
    if (fresh && fresh.source) { fresh.at = Date.now(); attribution = fresh; }
    else if (stored && Date.now() - (stored.at || 0) < 30 * 864e5) attribution = stored;
    else attribution = { source: 'direkt', campaign: null, referrer: null, at: Date.now() };
    try { localStorage.setItem(SRC_KEY, JSON.stringify(attribution)); } catch (_) { /* */ }
    // Formun açılması günde bir kez sayılır (kişisel veri gönderilmez)
    try {
      var day = new Date().toISOString().slice(0, 10), vk = 'brl_ziyaret_' + day + '_' + attribution.source + '_' + (attribution.campaign || '');
      if (!localStorage.getItem(vk)) {
        localStorage.setItem(vk, '1');
        var body = JSON.stringify({ source: attribution.source, campaign: attribution.campaign, referrer: attribution.referrer });
        if (navigator.sendBeacon) navigator.sendBeacon('/api/visit', new Blob([body], { type: 'text/plain' }));
        else fetch('/api/visit', { method: 'POST', headers: { 'content-type': 'application/json' }, body: body, keepalive: true }).catch(function () { /* */ });
      }
    } catch (_) { /* */ }
  }

  function init() {
    captureAttribution();
    icons(document);
    build();
    var restored = loadDraft();
    restoreUI();
    if (!state.audit.length) logAudit('form_acildi');
    else if (restored) logAudit('taslak_geri_yuklendi');
    if (restored) {
      $('#draftNote').hidden = false;
      $('#draftReset').addEventListener('click', function () {
        if (!window.confirm('Formdaki tüm bilgiler silinecek. Emin misiniz?')) return;
        clearDraft(); location.reload();
      });
    }

    $('#nextBtn').addEventListener('click', next);
    $('#prevBtn').addEventListener('click', prev);
    $('#form').addEventListener('submit', function (e) { e.preventDefault(); });
    $('#form').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox' && e.target.type !== 'radio' && e.target.type !== 'file') { e.preventDefault(); next(); }
    });
    $('#stepper').addEventListener('click', function (e) {
      var li = e.target.closest('li'); if (!li) return;
      var i = Number(li.getAttribute('data-i'));
      if (i <= state.maxStep && i !== state.step && !state.submitting) goTo(i);
    });
    $('#pdfBtn').addEventListener('click', function () {
      if (!pdfData) return;
      try {
        var bin = atob(pdfData), arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        var url = URL.createObjectURL(new Blob([arr], { type: 'application/pdf' }));
        var a = document.createElement('a');
        a.href = url; a.download = 'Berliner-Basvuru-' + $('#appNo').textContent + '.pdf';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      } catch (_) { toast('PDF indirilemedi. Lütfen tekrar deneyin.', 'err'); }
    });
    $('#copyNo').addEventListener('click', function () {
      var t = $('#appNo').textContent;
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast('Başvuru numarası kopyalandı.', 'ok'); }, function () { toast(t, ''); });
    });

    // yapışkan ilerleme çubuğu gölgesi
    var pw = $('#progressWrap');
    var onScroll = function () { pw.classList.toggle('stuck', pw.getBoundingClientRect().top <= 0 && window.scrollY > 40); };
    window.addEventListener('scroll', onScroll, { passive: true });

    fetch('/api/config').then(function (r) { return r.json(); }).then(function (c) { cfg = c; $('#homeBtn').href = c.homeUrl || '/'; }).catch(function () { /* varsayılanlar */ });

    if (!reduceMotion) document.body.classList.add('intro');
    goTo(state.step, { initial: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
