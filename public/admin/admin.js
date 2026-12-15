/* ===================================================================
   BERLINER Admin Paneli – Online Başvurular modülü
   =================================================================== */
(function () {
  'use strict';
  var S = window.FORM_SCHEMA;
  var I = window.Icons;
  var me = null;
  var listState = { q: '', status: '', profession: '', employer: '', from: '', to: '', page: 1, sort: 'newest' };
  var employersCache = [];
  var STATUS_COLOR = {};
  S.statuses.forEach(function (s) { STATUS_COLOR[s.value] = s.color; });

  /* ------------------------------------------------------------ yardımcılar */
  function $(s, c) { return (c || document).querySelector(s); }
  function $$(s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function icons(ctx) { $$('[data-icon]', ctx).forEach(function (n) { var t = document.createElement('template'); t.innerHTML = I.svg(n.getAttribute('data-icon')); n.replaceWith(t.content.firstChild); }); }
  function euro(n) { return Number(n).toLocaleString('tr-TR') + ' €'; }
  function fmtDT(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    return d.toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' +
      d.toLocaleTimeString('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' });
  }
  function rel(iso) {
    var s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (s < 60) return 'az önce';
    if (s < 3600) return Math.floor(s / 60) + ' dk önce';
    if (s < 86400) return Math.floor(s / 3600) + ' sa önce';
    if (s < 86400 * 7) return Math.floor(s / 86400) + ' gün önce';
    return fmtDT(iso).split(' ')[0];
  }
  function fmtBytes(b) { return b < 1048576 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / 1048576).toFixed(1).replace('.', ',') + ' MB'; }
  function initials(n) { return String(n || '?').trim().split(/\s+/).slice(0, 2).map(function (p) { return p[0]; }).join('').toLocaleUpperCase('tr-TR'); }
  function profChips(list) {
    if (!list || !list.length) return '<span class="muted" style="font-size:12.5px">—</span>';
    return list.map(function (v) { return '<span class="pchip pchip-' + esc(v) + '">' + esc(S.professionLabel(v)) + '</span>'; }).join('');
  }
  function setNav(which) { $$('.side-nav a').forEach(function (a) { a.classList.toggle('on', a.getAttribute('data-nav') === which); }); }
  function loadEmployers() { return api('/employers').then(function (r) { employersCache = r.items; return r; }); }
  function badge(st) { return '<span class="badge badge-' + (STATUS_COLOR[st] || 'blue') + '">' + esc(S.statusLabel(st)) + '</span>'; }
  function toast(msg, type) {
    var t = document.createElement('div');
    t.className = 'toast ' + (type ? 't-' + type : '');
    t.innerHTML = I.svg(type === 'ok' ? 'check' : type === 'err' ? 'alert' : 'info') + '<div>' + esc(msg) + '</div>';
    $('#toasts').appendChild(t);
    setTimeout(function () { t.classList.add('out'); setTimeout(function () { t.remove(); }, 320); }, 3800);
  }

  function api(path, opts) {
    opts = opts || {};
    var headers = { 'x-requested-with': 'fetch' };
    if (opts.body) headers['content-type'] = 'application/json';
    return fetch('/api/admin' + path, { method: opts.method || 'GET', headers: headers, body: opts.body ? JSON.stringify(opts.body) : undefined, credentials: 'same-origin' })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (r.status === 401 && path !== '/login') { showLogin(); throw new Error(j.error || 'Oturum sona erdi.'); }
          if (!r.ok) throw new Error(j.error || 'İşlem başarısız.');
          return j;
        });
      });
  }

  /* ------------------------------------------------------------ oturum */
  function showLogin() {
    me = null;
    $('#shell').hidden = true;
    $('#login').hidden = false;
    setTimeout(function () { $('#loginForm [name=email]').focus(); }, 50);
  }
  function showShell(user) {
    me = user;
    $('#login').hidden = true;
    $('#shell').hidden = false;
    $('#userName').textContent = user.name;
    $('#userMail').textContent = user.email;
    $('#avatar').textContent = initials(user.name);
    route();
  }

  $('#loginForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, btn = $('#loginBtn'), err = $('#loginErr');
    err.hidden = true;
    btn.classList.add('is-loading');
    api('/login', { method: 'POST', body: { email: f.email.value, password: f.password.value } })
      .then(function (j) { f.password.value = ''; showShell(j.user); })
      .catch(function (ex) { err.textContent = ex.message; err.hidden = false; })
      .then(function () { btn.classList.remove('is-loading'); });
  });
  $('#logoutBtn').addEventListener('click', function () {
    api('/logout', { method: 'POST' }).catch(function () { /* */ }).then(showLogin);
  });

  /* ------------------------------------------------------------ yönlendirme */
  function route() {
    if (!me) return;
    var m = /^#\/basvuru\/(\d+)/.exec(location.hash);
    var e = /^#\/isveren\/(\d+)/.exec(location.hash);
    if (m) { setNav('apps'); renderDetail(Number(m[1])); }
    else if (e) { setNav('emps'); renderEmployer(Number(e[1])); }
    else if (/^#\/isverenler/.test(location.hash)) { setNav('emps'); renderEmployers(); }
    else { setNav('apps'); renderList(); }
  }
  window.addEventListener('hashchange', route);

  /* ------------------------------------------------------------ liste */
  function readHashQuery() {
    var q = location.hash.split('?')[1];
    if (!q) return;
    var p = new URLSearchParams(q);
    ['q', 'status', 'profession', 'employer', 'from', 'to', 'sort'].forEach(function (k) { if (p.has(k)) listState[k] = p.get(k); });
    if (p.has('page')) listState.page = Number(p.get('page')) || 1;
  }
  function writeHashQuery() {
    var p = new URLSearchParams();
    Object.keys(listState).forEach(function (k) { if (listState[k] && !(k === 'page' && listState[k] === 1) && !(k === 'sort' && listState[k] === 'newest')) p.set(k, listState[k]); });
    var h = '#/' + (p.toString() ? '?' + p.toString() : '');
    if (location.hash !== h) history.replaceState(null, '', h);
  }

  function renderList() {
    readHashQuery();
    var main = $('#main');
    main.innerHTML =
      '<div class="view"><div class="page-head"><div><h1>Online Başvurular</h1><p>Lojistik Meslekleri Projesi – web sitesinden gelen ön başvurular</p></div>' +
      '<button class="btn btn-sm btn-ghost" id="refresh"><span data-icon="refresh"></span>Yenile</button></div>' +
      '<div class="stats" id="stats"></div>' +
      '<div class="card"><div class="toolbar">' +
      '<label class="search"><span data-icon="search"></span><span class="sr-only">Ara</span><input class="inp" id="q" type="search" placeholder="Ad, e-posta, telefon veya başvuru no ile ara"></label>' +
      '<select class="inp" id="fStatus" aria-label="Durum"><option value="">Tüm durumlar</option>' + S.statuses.map(function (s) { return '<option value="' + s.value + '">' + esc(s.label) + '</option>'; }).join('') + '</select>' +
      '<select class="inp" id="fProf" aria-label="Tahmini meslek"><option value="">Tüm meslekler</option>' + S.professions.map(function (p) { return '<option value="' + p.value + '">' + esc(p.label) + '</option>'; }).join('') + '<option value="none">Belirlenemeyen</option></select>' +
      '<select class="inp" id="fEmp" aria-label="İşveren"><option value="">Tüm işverenler</option><option value="any">Bir işverene atanmış</option><option value="none">İşverene atanmamış</option></select>' +
      '<div class="date-range"><input class="inp" type="date" id="fFrom" aria-label="Başlangıç tarihi"><span>–</span><input class="inp" type="date" id="fTo" aria-label="Bitiş tarihi"></div>' +
      '<select class="inp" id="fSort" aria-label="Sıralama"><option value="newest">En yeni</option><option value="oldest">En eski</option></select>' +
      '<button class="btn btn-sm btn-soft" id="clear">Temizle</button></div>' +
      '<div class="table-wrap"><table class="list"><thead><tr><th>Başvuru No</th><th>Tarih</th><th>Ad Soyad</th><th>İletişim</th><th>Tahmini meslek</th><th>Durum</th><th></th><th></th></tr></thead><tbody id="rows"></tbody></table></div>' +
      '<div class="pager" id="pager"></div></div></div>';
    icons(main);

    $('#fProf').value = listState.profession;
    $('#fProf').addEventListener('change', function () { listState.profession = this.value; listState.page = 1; loadList(); });
    $('#fEmp').addEventListener('change', function () { listState.employer = this.value; listState.page = 1; loadList(); });
    loadEmployers().then(function () {
      var sel = $('#fEmp'); if (!sel) return;
      employersCache.forEach(function (e) { var o = document.createElement('option'); o.value = String(e.id); o.textContent = e.name + (e.city ? ' – ' + e.city : ''); sel.appendChild(o); });
      sel.value = listState.employer;
    }).catch(function () { /* */ });
    $('#q').value = listState.q; $('#fStatus').value = listState.status; $('#fFrom').value = listState.from; $('#fTo').value = listState.to; $('#fSort').value = listState.sort;
    var t;
    $('#q').addEventListener('input', function () { clearTimeout(t); t = setTimeout(function () { listState.q = $('#q').value.trim(); listState.page = 1; loadList(); }, 300); });
    $('#fStatus').addEventListener('change', function () { listState.status = this.value; listState.page = 1; loadList(); });
    $('#fFrom').addEventListener('change', function () { listState.from = this.value; listState.page = 1; loadList(); });
    $('#fTo').addEventListener('change', function () { listState.to = this.value; listState.page = 1; loadList(); });
    $('#fSort').addEventListener('change', function () { listState.sort = this.value; listState.page = 1; loadList(); });
    $('#clear').addEventListener('click', function () { listState = { q: '', status: '', profession: '', employer: '', from: '', to: '', page: 1, sort: 'newest' }; renderList(); });
    $('#refresh').addEventListener('click', function () { loadStats(); loadList(); });

    loadStats();
    loadList();
  }

  function loadStats() {
    api('/stats').then(function (s) {
      var box = $('#stats'); if (!box) return;
      var nav = $('#navNew');
      nav.hidden = !s.counts.yeni; nav.textContent = s.counts.yeni;
      var cards = [{ v: '', label: 'Tümü', color: 'all', n: s.total }].concat(S.statuses.map(function (st) { return { v: st.value, label: st.label, color: st.color, n: s.counts[st.value] || 0 }; }));
      box.innerHTML = cards.map(function (c) {
        return '<button class="stat' + (listState.status === c.v ? ' on' : '') + '" data-st="' + c.v + '"><small><i class="dot-' + c.color + '"></i>' + esc(c.label) + '</small><b>' + c.n + '</b>' +
          (c.v === '' && s.today ? '<span class="today">+' + s.today + ' bugün</span>' : '') + '</button>';
      }).join('');
      $$('.stat', box).forEach(function (b) {
        b.addEventListener('click', function () { listState.status = b.getAttribute('data-st'); listState.page = 1; $('#fStatus').value = listState.status; loadList(); });
      });
    }).catch(function () { /* */ });
  }

  function loadList() {
    writeHashQuery();
    $$('.stat').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-st') === listState.status); });
    var rows = $('#rows');
    rows.innerHTML = Array(5).join('<tr class="skeleton">' + Array(9).join('<td><div></div></td>') + '</tr>');
    var p = new URLSearchParams({ q: listState.q, status: listState.status, profession: listState.profession, employer: listState.employer, from: listState.from, to: listState.to, page: listState.page, sort: listState.sort, pageSize: 20 });
    api('/applications?' + p.toString()).then(function (r) {
      if (!r.items.length) {
        rows.innerHTML = '<tr><td colspan="8"><div class="empty">' + I.svg('inbox') + '<b>' + (listState.q || listState.status || listState.profession || listState.employer || listState.from || listState.to ? 'Sonuç bulunamadı' : 'Henüz başvuru yok') + '</b>' +
          (listState.q || listState.status || listState.profession || listState.employer || listState.from || listState.to ? 'Filtreleri değiştirerek tekrar deneyin.' : 'Web sitesinden gelen başvurular burada listelenecek.') + '</div></td></tr>';
      } else {
        rows.innerHTML = r.items.map(function (a, k) {
          return '<tr data-id="' + a.id + '" style="animation-delay:' + (k * 25) + 'ms" tabindex="0">' +
            '<td data-c="no" class="app-no-cell">' + (a.status === 'yeni' ? '<span class="new-dot" title="Yeni"></span>' : '') + esc(a.application_no) + '</td>' +
            '<td data-c="date" class="nowrap"><span>' + esc(fmtDT(a.created_at)) + '</span><br><small class="muted">' + esc(rel(a.created_at)) + '</small></td>' +
            '<td data-c="name" class="name-cell"><b>' + esc(a.full_name) + '</b></td>' +
            '<td data-c="contact" class="name-cell"><span class="nowrap">' + esc(a.phone) + '</span><br><small>' + esc(a.email) + '</small></td>' +
            '<td data-c="prof">' + profChips(a.professions) + (a.employer_name ? '<div class="emp-line">' + I.svg('briefcase') + esc(a.employer_name) + '</div>' : '') + '</td>' +
            '<td data-c="status">' + badge(a.status) + '</td>' +
            '<td data-c="extra" class="nowrap">' + (a.doc_count ? '<span class="mini" title="Belge">' + I.svg('file') + a.doc_count + '</span>' : '') + (a.note_count ? '<span class="mini" title="Not">' + I.svg('note') + a.note_count + '</span>' : '') + '</td>' +
            '<td data-c="go"><a class="mini" title="PDF indir" href="/api/admin/applications/' + a.id + '/pdf" data-pdf>' + I.svg('download') + '</a>' + I.svg('chevron', 'go') + '</td></tr>';
        }).join('');
        $$('tr[data-id]', rows).forEach(function (tr) {
          var go = function () { location.hash = '#/basvuru/' + tr.getAttribute('data-id'); };
          tr.addEventListener('click', function (e) { if (e.target.closest('[data-pdf]')) return; go(); });
          tr.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
        });
      }
      var pg = $('#pager');
      var from = r.total ? (r.page - 1) * r.pageSize + 1 : 0, to = Math.min(r.total, r.page * r.pageSize);
      pg.innerHTML = '<span>' + r.total + ' başvurudan ' + from + '–' + to + ' gösteriliyor</span><div class="pg-btns">' +
        '<button class="btn btn-xs btn-ghost" id="pPrev"' + (r.page <= 1 ? ' disabled' : '') + '>' + I.svg('arrow-left') + 'Önceki</button>' +
        '<span class="btn btn-xs" style="pointer-events:none">' + r.page + ' / ' + r.pages + '</span>' +
        '<button class="btn btn-xs btn-ghost" id="pNext"' + (r.page >= r.pages ? ' disabled' : '') + '>Sonraki' + I.svg('arrow-right') + '</button></div>';
      $('#pPrev').addEventListener('click', function () { listState.page--; loadList(); });
      $('#pNext').addEventListener('click', function () { listState.page++; loadList(); });
    }).catch(function (e) { rows.innerHTML = '<tr><td colspan="8"><div class="empty">' + I.svg('alert') + '<b>Liste yüklenemedi</b>' + esc(e.message) + '</div></td></tr>'; });
  }

  /* ------------------------------------------------------------ detay */
  function valueHtml(f, data) {
    var v = data[f.key];
    var empty = v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
    switch (f.type) {
      case 'consent': return v === true ? '<span style="color:var(--green)">✓ Onaylandı</span>' : '<span class="muted">Onaylanmadı</span>';
      case 'radio': {
        if (empty) return null;
        var lbl = esc(S.optionLabel(f, v));
        if ((f.key === 'adli_sicil' || f.key === 'yabancilar_dairesi') && v === 'evet') return '<span class="flag-yes">' + lbl + '</span>';
        return lbl;
      }
      case 'checkbox': return empty ? null : v.map(function (x) { return esc(S.optionLabel(f, x)); }).join(', ');
      case 'date': return empty ? null : esc(S.formatDateTR(v));
      case 'number': return empty ? null : esc(Number(v).toLocaleString('tr-TR')) + ' €';
      case 'services': {
        var snap = data._fiyatlar && data._fiyatlar.services;
        if (!snap || !snap.length) return null;
        return '<ul class="svc-list">' + snap.map(function (s) { return '<li><span>' + esc(s.label) + '</span><b>' + euro(s.price) + '</b></li>'; }).join('') +
          '<li class="tot"><span>Toplam</span><b>' + euro(data._fiyatlar.servicesTotal) + '</b></li></ul>';
      }
      case 'payment': {
        var p = data._fiyatlar && data._fiyatlar.payment;
        if (!p) return null;
        return '<div class="pay-sum"><b>' + esc(p.label + ' – ' + p.sub) + '</b><small>Sözleşmede ' + euro(p.amounts[0]) + ' • 81a ön onayda ' + (p.amounts[1] ? euro(p.amounts[1]) : '—') + ' • Vizede ' + (p.amounts[2] ? euro(p.amounts[2]) : '—') +
          '</small><small>Türkiye’de toplam ' + euro(p.turkey) + ' • Almanya’da ' + (p.amounts[3] ? euro(p.amounts[3]) + ' (' + esc(p.germanyNote) + ')' : 'ödeme yok') + '</small><b>Genel toplam: ' + euro(p.total) + '</b></div>';
      }
      default: return empty ? null : esc(v);
    }
  }

  function fileUrl(id, dl, thumb) { return '/api/admin/files/' + id + (dl ? '?download=1' : thumb ? '?thumb=1' : ''); }

  function renderDetail(id) {
    var main = $('#main');
    main.innerHTML = '<div class="view"><a class="back" href="#/">' + I.svg('arrow-left') + 'Online Başvurular</a><div class="card d-head"><div class="empty" style="padding:30px;width:100%">Yükleniyor…</div></div></div>';
    api('/applications/' + id).then(function (r) {
      var a = r.application, data = r.data;
      var docs = r.files.filter(function (f) { return f.field_key === 'belgeler'; });
      var sig = r.files.find(function (f) { return f.field_key === 'imza'; });
      document.title = a.application_no + ' • ' + a.full_name + ' | Admin';

      var html = '<div class="view"><a class="back" href="#/' + (location.hash.split('?')[1] ? '' : '') + '">' + I.svg('arrow-left') + 'Online Başvurular</a>' +
        '<div class="card d-head"><div class="d-avatar">' + esc(initials(a.full_name)) + '</div><div class="d-title"><h1>' + esc(a.full_name) + ' <span id="hdBadge">' + badge(a.status) + '</span>' + (a.professions.length ? ' ' + profChips(a.professions) : '') + '</h1>' +
        '<p><span>' + I.svg('file') + '<b>' + esc(a.application_no) + '</b></span><span>' + I.svg('calendar') + esc(fmtDT(a.created_at)) + '</span>' +
        '<span>' + I.svg('phone') + '<a href="tel:' + esc(a.phone.replace(/[^\d+]/g, '')) + '">' + esc(a.phone) + '</a></span>' +
        '<span>' + I.svg('mail') + '<a href="mailto:' + esc(a.email) + '">' + esc(a.email) + '</a></span></p></div>' +
        '<div class="d-actions"><a class="btn btn-sm btn-primary" href="/api/admin/applications/' + a.id + '/pdf">' + I.svg('download') + 'PDF indir</a><button class="btn btn-sm btn-ghost" id="printBtn">Yazdır</button></div></div>' +
        '<div class="d-grid"><div class="d-main">';

      S.steps.forEach(function (s, i) {
        var rows = '';
        s.fields.forEach(function (f) {
          if (f.type === 'files' || f.type === 'signature') return;
          if (f.showIf && !S.isVisible(f, data)) return;
          var label = f.type === 'consent' ? (f.key === 'kvkk_acik_riza' ? 'KVKK açık rıza' : f.key === 'dogruluk_beyani' ? 'Doğruluk beyanı' : 'Sözleşme örneği talebi') : f.label;
          var v = valueHtml(f, data);
          rows += '<dt>' + (f.code ? '<span class="code">' + esc(f.code) + '</span>' : '') + '<span>' + esc(label) + '</span></dt><dd' + (v == null ? ' class="empty-v">—' : '>' + v) + '</dd>';
        });
        html += '<section class="card sec"><div class="sec-head"><span class="n">' + (i + 1) + '</span><h2>' + esc(s.title) + '</h2></div><dl class="kv">' + rows + '</dl></section>';
      });

      // belgeler (eski başvurularda imza da olabilir)
      html += '<section class="card sec"><div class="sec-head"><span class="n">' + I.svg('file') + '</span><h2>Belgeler</h2><span class="cnt">' + docs.length + ' belge</span></div>';
      var cards = docs.map(fileCard).join('') + (sig ? fileCard(sig, true) : '');
      html += cards ? '<div class="files">' + cards + '</div>' : '<p class="no-files">Belge yüklenmemiş.</p>';
      html += '</section></div>';

      // yan panel
      html += '<aside class="d-side">' +
        '<div class="card panel"><h3>' + I.svg('refresh') + 'Başvuru durumu</h3><form id="stForm"><div class="status-opts">' +
        S.statuses.map(function (s) { return '<label class="status-opt"><input type="radio" name="st" value="' + s.value + '"' + (s.value === a.status ? ' checked' : '') + '><span><i class="dot-' + s.color + '"></i>' + esc(s.label) + (s.value === a.status ? '<em>mevcut</em>' : '') + '</span></label>'; }).join('') +
        '</div><textarea class="inp" name="note" placeholder="Durum değişikliği notu (isteğe bağlı, ör. eksik belge listesi)" maxlength="2000"></textarea><button class="btn btn-sm btn-dark" type="submit" id="stBtn"><span class="lbl">Durumu güncelle</span><span class="spinner"></span></button></form></div>' +
        employerPanel(a, r.employer) +
        '<div class="card panel"><h3>' + I.svg('note') + 'İç notlar <small class="muted" style="font-weight:500">(yalnızca personel görür)</small></h3><form id="noteForm"><textarea class="inp" name="body" placeholder="Not ekleyin…" maxlength="2000" required></textarea><button class="btn btn-sm btn-ghost" type="submit" id="noteBtn"><span class="lbl">Not ekle</span><span class="spinner"></span></button></form>' +
        '<ul class="notes">' + (r.notes.length ? r.notes.map(noteHtml).join('') : '<li class="muted" style="font-size:13px">Henüz not yok.</li>') + '</ul></div>' +
        '<div class="card panel"><h3>' + I.svg('history') + 'Geçmiş</h3><ul class="timeline">' + r.history.map(histHtml).join('') + '</ul></div>' +
        auditPanel(data) +
        '<div class="card panel"><h3>' + I.svg('shield') + 'Kayıt bilgileri</h3><dl class="meta-list">' +
        '<div><dt>KVKK onay zamanı</dt><dd>' + esc(fmtDT(a.kvkk_consent_at)) + '</dd></div>' +
        '<div><dt>KVKK metin sürümü</dt><dd>' + esc(a.kvkk_version) + '</dd></div>' +
        '<div><dt>IP adresi</dt><dd>' + esc(a.ip || '—') + '</dd></div>' +
        '<div><dt>Form sürümü</dt><dd>' + esc(a.schema_version) + '</dd></div>' +
        '<div><dt>Son güncelleme</dt><dd>' + esc(fmtDT(a.updated_at)) + '</dd></div></dl></div>' +
        '</aside></div></div>';

      main.innerHTML = html;
      bindDetail(a);
    }).catch(function (e) {
      main.innerHTML = '<div class="view"><a class="back" href="#/">' + I.svg('arrow-left') + 'Online Başvurular</a><div class="card"><div class="empty">' + I.svg('alert') + '<b>Başvuru açılamadı</b>' + esc(e.message) + '</div></div></div>';
    });
  }

  function fileCard(f, isSig) {
    var img = /^image\/(jpeg|png|webp)$/.test(f.mime);
    var pdf = f.mime === 'application/pdf';
    return '<div class="fcard"><div class="fthumb' + (isSig ? ' sig' : '') + '" data-view="' + f.id + '" data-kind="' + (img ? 'img' : pdf ? 'pdf' : 'other') + '" title="Görüntüle">' +
      (img ? '<img alt="" src="' + fileUrl(f.id, false, true) + '">' : I.svg('file')) + '</div>' +
      '<div class="fmeta"><b title="' + esc(f.original_name) + '">' + (isSig ? 'İmza' : esc(f.original_name)) + '</b><small>' + esc(f.mime.split('/')[1].toUpperCase()) + ' • ' + fmtBytes(f.size) + '</small></div>' +
      '<div class="fbtns"><button class="btn btn-xs btn-soft" data-view="' + f.id + '" data-kind="' + (img ? 'img' : pdf ? 'pdf' : 'other') + '">' + I.svg('eye') + 'Görüntüle</button>' +
      '<a class="btn btn-xs btn-soft" href="' + fileUrl(f.id, true) + '">' + I.svg('download') + 'İndir</a></div></div>';
  }
  var CONSENT_NAMES = { kvkk_acik_riza: 'KVKK açık rıza', dogruluk_beyani: 'Doğruluk beyanı', sozlesme_ornegi: 'Sözleşme örneği talebi' };
  function auditPanel(data) {
    var au = data._audit || {};
    var ev = (au.client || []).slice();
    if (au.server && au.server.receivedAt) ev.push({ e: 'sunucu_alindi', t: au.server.receivedAt, srv: true });
    if (!ev.length) return '';
    ev.sort(function (a, b) { return new Date(a.t) - new Date(b.t); });
    return '<div class="card panel"><h3>' + I.svg('signature') + 'İşlem kaydı <small class="muted" style="font-weight:500">(başvuru sahibinin)</small></h3><ul class="timeline">' +
      ev.map(function (x) {
        var t = S.auditEvents[x.e] || x.e;
        if (x.d) t += x.e === 'imza_atildi' ? (x.d === 'type' ? ' (yazılarak)' : ' (çizilerek)') : ': ' + (CONSENT_NAMES[x.d] || x.d);
        var cls = x.e === 'imza_atildi' || x.e === 'sunucu_alindi' ? 't-create' : x.e === 'onay_verildi' ? 't-status' : '';
        return '<li class="' + cls + '"><b>' + esc(t) + '</b><small>' + esc(fmtDT(x.t)) + (x.srv ? ' • sunucu' : '') + '</small></li>';
      }).join('') + '</ul>' +
      (au.server && au.server.documentHash ? '<p class="muted" style="font-size:11px;margin:8px 0 0;word-break:break-all">Belge özeti (SHA-256): ' + esc(au.server.documentHash) + '</p>' : '') + '</div>';
  }
  function noteHtml(n) { return '<li class="note"><p>' + esc(n.body) + '</p><small>' + esc(n.author || 'Sistem') + ' • ' + esc(fmtDT(n.created_at)) + '</small></li>'; }
  var ACTIONS = { isverene_atandi: 'İşverene atandı', isveren_kaldirildi: 'İşveren ataması kaldırıldı', pdf_indirildi: 'PDF indirildi', olusturuldu: 'Başvuru oluşturuldu', durum_degisti: 'Durum değiştirildi', not_eklendi: 'Not eklendi', belge_goruntulendi: 'Belge görüntülendi', belge_indirildi: 'Belge indirildi' };
  function histHtml(h) {
    var cls = h.action === 'durum_degisti' ? 't-status' : (h.action === 'olusturuldu' || h.action === 'isverene_atandi') ? 't-create' : h.action === 'not_eklendi' ? 't-note' : '';
    var title = ACTIONS[h.action] || h.action;
    if (h.action === 'durum_degisti') title += ': ' + S.statusLabel(h.from_status) + ' → ' + S.statusLabel(h.to_status);
    return '<li class="' + cls + '"><b>' + esc(title) + '</b>' + (h.detail ? '<p>' + esc(h.detail) + '</p>' : '') + '<small>' + esc(h.author || (h.action === 'olusturuldu' ? 'Başvuru sahibi (web formu)' : 'Sistem')) + ' • ' + esc(fmtDT(h.created_at)) + '</small></li>';
  }

  function employerPanel(a, emp) {
    var head = '<div class="card panel" id="empPanel"><h3>' + I.svg('briefcase') + 'İşveren</h3>';
    if (emp) {
      return head + '<a class="emp-current" href="#/isveren/' + emp.id + '"><b>' + esc(emp.name) + '</b>' + (emp.city ? '<small>' + esc(emp.city) + '</small>' : '') + '</a>' +
        '<p class="muted" style="font-size:12px;margin:8px 0 10px">Atanma: ' + esc(fmtDT(a.employer_assigned_at)) + '</p>' +
        '<div class="emp-actions"><select class="inp" id="empSel" aria-label="Başka işverene aktar"><option value="">Başka işverene aktar…</option></select>' +
        '<button class="btn btn-xs btn-soft" id="empMove">Aktar</button><button class="btn btn-xs btn-ghost" id="empRemove">Atamayı kaldır</button></div></div>';
    }
    if (a.status !== 'onaylandi') {
      return head + '<p class="muted" style="font-size:13px;margin:0">Yalnızca durumu <b>Onaylandı</b> olan adaylar bir işverene atanabilir.</p></div>';
    }
    return head + '<p style="font-size:13px;margin:0 0 10px">Aday onaylandı; bir işverene atayabilirsiniz.</p>' +
      '<div class="emp-actions"><select class="inp" id="empSel" aria-label="İşveren seç"><option value="">İşveren seçin…</option></select>' +
      '<button class="btn btn-xs btn-dark" id="empAssign">Ata</button></div>' +
      '<p style="font-size:12px;margin:10px 0 0"><a href="#/isverenler" id="empNewLink">+ Yeni işveren oluştur</a></p></div>';
  }
  function bindEmployerPanel(a) {
    var sel = $('#empSel');
    if (sel) {
      loadEmployers().then(function () {
        employersCache.filter(function (e) { return e.id !== a.employer_id; }).forEach(function (e) {
          var o = document.createElement('option'); o.value = String(e.id); o.textContent = e.name + (e.city ? ' – ' + e.city : ''); sel.appendChild(o);
        });
        if (!employersCache.length && $('#empAssign')) { sel.disabled = true; sel.options[0].textContent = 'Henüz işveren yok'; }
      }).catch(function () { /* */ });
    }
    var assign = function (id) {
      if (!id) { toast('Önce bir işveren seçin.', 'err'); return; }
      api('/applications/' + a.id + '/employer', { method: 'PUT', body: { employer_id: Number(id) } })
        .then(function (r) { toast('Aday işverene atandı: ' + r.employer.name, 'ok'); renderDetail(a.id); })
        .catch(function (ex) { toast(ex.message, 'err'); });
    };
    if ($('#empAssign')) $('#empAssign').addEventListener('click', function () { assign(sel.value); });
    if ($('#empMove')) $('#empMove').addEventListener('click', function () { assign(sel.value); });
    if ($('#empRemove')) $('#empRemove').addEventListener('click', function () {
      if (!window.confirm('Adayın işveren ataması kaldırılsın mı?')) return;
      api('/applications/' + a.id + '/employer', { method: 'PUT', body: { employer_id: null } })
        .then(function () { toast('İşveren ataması kaldırıldı.', 'ok'); renderDetail(a.id); })
        .catch(function (ex) { toast(ex.message, 'err'); });
    });
  }

  /* ------------------------------------------------------------ işverenler */
  function renderEmployers() {
    var main = $('#main');
    document.title = 'İşverenler | Admin';
    main.innerHTML = '<div class="view"><div class="page-head"><div><h1>İşverenler</h1><p>Onaylanan adayların yerleştirileceği firmalar</p></div>' +
      '<button class="btn btn-sm btn-primary" id="empAdd">' + I.svg('briefcase') + 'Yeni işveren</button></div>' +
      '<div id="empInfo"></div><div class="emp-grid" id="empGrid"><div class="card"><div class="empty">Yükleniyor…</div></div></div></div>';
    $('#empAdd').addEventListener('click', function () { employerForm(null); });
    loadEmployers().then(function (r) {
      $('#empInfo').innerHTML = r.unassignedApproved
        ? '<div class="info-bar">' + I.svg('info') + '<span><b>' + r.unassignedApproved + '</b> onaylı aday henüz bir işverene atanmadı. <a href="#/?status=onaylandi&employer=none">Listeyi göster</a></span></div>' : '';
      var grid = $('#empGrid');
      if (!r.items.length) {
        grid.innerHTML = '<div class="card"><div class="empty">' + I.svg('briefcase') + '<b>Henüz işveren yok</b>Sağ üstteki “Yeni işveren” ile ilk firmayı ekleyin.</div></div>';
        return;
      }
      grid.innerHTML = r.items.map(function (e, k) {
        return '<a class="card emp-card" href="#/isveren/' + e.id + '" style="animation-delay:' + (k * 30) + 'ms"><div class="emp-ico">' + esc(initials(e.name)) + '</div>' +
          '<div class="emp-body"><b>' + esc(e.name) + '</b><small>' + esc([e.city, e.contact_name].filter(Boolean).join(' • ') || '—') + '</small>' +
          (e.positions ? '<p>' + esc(e.positions) + '</p>' : '') + '</div><div class="emp-count"><b>' + e.candidate_count + '</b><small>aday</small></div></a>';
      }).join('');
    }).catch(function (ex) { $('#empGrid').innerHTML = '<div class="card"><div class="empty">' + I.svg('alert') + '<b>Yüklenemedi</b>' + esc(ex.message) + '</div></div>'; });
  }

  function renderEmployer(id) {
    var main = $('#main');
    main.innerHTML = '<div class="view"><a class="back" href="#/isverenler">' + I.svg('arrow-left') + 'İşverenler</a><div class="card"><div class="empty">Yükleniyor…</div></div></div>';
    api('/employers/' + id).then(function (r) {
      var e = r.employer;
      document.title = e.name + ' | İşverenler';
      var info = [['Şehir', e.city], ['Yetkili kişi', e.contact_name], ['Telefon', e.phone], ['E-posta', e.email], ['Aranan pozisyonlar', e.positions], ['Notlar', e.notes]]
        .map(function (x) { return '<dt>' + x[0] + '</dt><dd' + (x[1] ? '>' + esc(x[1]) : ' class="empty-v">—') + '</dd>'; }).join('');
      main.innerHTML = '<div class="view"><a class="back" href="#/isverenler">' + I.svg('arrow-left') + 'İşverenler</a>' +
        '<div class="card d-head"><div class="d-avatar">' + esc(initials(e.name)) + '</div><div class="d-title"><h1>' + esc(e.name) + '</h1><p><span>' + I.svg('pin') + esc(e.city || 'Şehir belirtilmemiş') + '</span><span>' + I.svg('user') + r.candidates.length + ' aday</span></p></div>' +
        '<div class="d-actions"><button class="btn btn-sm btn-ghost" id="empEdit">' + I.svg('pen') + 'Düzenle</button><button class="btn btn-sm btn-ghost" id="empDel">' + I.svg('trash') + 'Sil</button></div></div>' +
        '<div class="d-grid"><div class="d-main"><section class="card sec"><div class="sec-head"><span class="n">' + I.svg('user') + '</span><h2>Atanan adaylar</h2><span class="cnt">' + r.candidates.length + '</span></div>' +
        (r.candidates.length ? '<div class="table-wrap"><table class="list"><thead><tr><th>Başvuru No</th><th>Ad Soyad</th><th>Tahmini meslek</th><th>Atanma</th><th></th></tr></thead><tbody>' +
          r.candidates.map(function (c) {
            return '<tr data-go="' + c.id + '"><td class="app-no-cell">' + esc(c.application_no) + '</td><td class="name-cell"><b>' + esc(c.full_name) + '</b><br><small>' + esc(c.phone) + '</small></td><td>' + profChips(c.professions) + '</td><td class="nowrap">' + esc(fmtDT(c.employer_assigned_at)) + '</td><td>' + I.svg('chevron', 'go') + '</td></tr>';
          }).join('') + '</tbody></table></div>'
          : '<p class="no-files">Bu işverene henüz aday atanmadı.</p>') + '</section></div>' +
        '<aside class="d-side"><div class="card panel"><h3>' + I.svg('user') + 'Onaylı aday ata</h3>' +
        (r.available.length ? '<div class="emp-actions"><select class="inp" id="addCand"><option value="">Aday seçin…</option>' +
          r.available.map(function (c) { return '<option value="' + c.id + '">' + esc(c.full_name + ' – ' + c.application_no + (c.professions.length ? ' (' + c.professions.map(S.professionLabel).join(', ') + ')' : '')) + '</option>'; }).join('') +
          '</select><button class="btn btn-xs btn-dark" id="addCandBtn">Ata</button></div>'
          : '<p class="muted" style="font-size:13px;margin:0">Atanmayı bekleyen onaylı aday yok.</p>') + '</div>' +
        '<div class="card panel"><h3>' + I.svg('info') + 'Firma bilgileri</h3><dl class="kv kv-side">' + info + '</dl></div></aside></div></div>';
      $$('tr[data-go]').forEach(function (tr) { tr.addEventListener('click', function () { location.hash = '#/basvuru/' + tr.getAttribute('data-go'); }); });
      $('#empEdit').addEventListener('click', function () { employerForm(e); });
      $('#empDel').addEventListener('click', function () {
        var msg = r.candidates.length ? 'Bu işverene atanmış ' + r.candidates.length + ' adayın ataması kaldırılacak. İşveren silinsin mi?' : 'İşveren silinsin mi?';
        if (!window.confirm(msg)) return;
        api('/employers/' + e.id, { method: 'DELETE' }).then(function () { toast('İşveren silindi.', 'ok'); location.hash = '#/isverenler'; }).catch(function (ex) { toast(ex.message, 'err'); });
      });
      if ($('#addCandBtn')) $('#addCandBtn').addEventListener('click', function () {
        var v = $('#addCand').value;
        if (!v) { toast('Önce bir aday seçin.', 'err'); return; }
        api('/applications/' + v + '/employer', { method: 'PUT', body: { employer_id: e.id } })
          .then(function () { toast('Aday atandı.', 'ok'); renderEmployer(e.id); })
          .catch(function (ex) { toast(ex.message, 'err'); });
      });
    }).catch(function (ex) {
      main.innerHTML = '<div class="view"><a class="back" href="#/isverenler">' + I.svg('arrow-left') + 'İşverenler</a><div class="card"><div class="empty">' + I.svg('alert') + '<b>İşveren açılamadı</b>' + esc(ex.message) + '</div></div></div>';
    });
  }

  function employerForm(e) {
    var v = e || {};
    var f = function (name, label, type, ph) {
      return '<label class="a-field"><span>' + label + '</span>' + (type === 'textarea'
        ? '<textarea name="' + name + '" rows="3" placeholder="' + (ph || '') + '">' + esc(v[name] || '') + '</textarea>'
        : '<input name="' + name + '" type="' + (type || 'text') + '" value="' + esc(v[name] || '') + '" placeholder="' + (ph || '') + '">') + '</label>';
    };
    var bd = document.createElement('div');
    bd.className = 'modal-backdrop';
    bd.innerHTML = '<form class="modal" novalidate><div class="modal-head"><h2>' + (e ? 'İşvereni düzenle' : 'Yeni işveren') + '</h2><button type="button" class="btn btn-icon btn-sm btn-soft" data-close aria-label="Kapat">' + I.svg('x') + '</button></div>' +
      '<div class="modal-body emp-form">' + f('name', 'Firma adı *', 'text', 'ör. Müller Logistik GmbH') + f('city', 'Şehir / eyalet', 'text', 'ör. Köln, NRW') +
      f('contact_name', 'Yetkili kişi') + f('phone', 'Telefon', 'tel') + f('email', 'E-posta', 'email') +
      f('positions', 'Aranan pozisyonlar', 'textarea', 'ör. 5 × CE TIR şoförü, uzun yol') + f('notes', 'Notlar', 'textarea') + '</div>' +
      '<div class="modal-foot"><button type="button" class="btn btn-sm btn-ghost" data-close>Vazgeç</button><button type="submit" class="btn btn-sm btn-primary"><span class="lbl">Kaydet</span><span class="spinner"></span></button></div></form>';
    document.body.appendChild(bd);
    var close = function () { bd.remove(); };
    bd.addEventListener('click', function (ev) { if (ev.target === bd || ev.target.closest('[data-close]')) close(); });
    bd.querySelector('[name=name]').focus();
    bd.querySelector('form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var fd = new FormData(ev.target), body = {};
      fd.forEach(function (val, k) { body[k] = val; });
      if (!String(body.name || '').trim()) { toast('Firma adı zorunludur.', 'err'); return; }
      var btn = ev.target.querySelector('[type=submit]'); btn.classList.add('is-loading');
      api(e ? '/employers/' + e.id : '/employers', { method: e ? 'PATCH' : 'POST', body: body })
        .then(function (r) { close(); toast(e ? 'İşveren güncellendi.' : 'İşveren eklendi.', 'ok'); if (e) renderEmployer(e.id); else location.hash = '#/isveren/' + r.id; })
        .catch(function (ex) { toast(ex.message, 'err'); btn.classList.remove('is-loading'); });
    });
  }

  function bindDetail(a) {
    bindEmployerPanel(a);
    $('#printBtn').addEventListener('click', function () { window.print(); });
    $$('[data-view]').forEach(function (el) {
      el.addEventListener('click', function () {
        var id = el.getAttribute('data-view'), kind = el.getAttribute('data-kind');
        if (kind === 'other') { window.open(fileUrl(id, true)); return; }
        if (kind === 'pdf') { window.open(fileUrl(id), '_blank', 'noopener'); return; }
        var lb = document.createElement('div');
        lb.className = 'lightbox';
        lb.innerHTML = '<div class="lb-bar"><a class="btn btn-sm btn-soft" href="' + fileUrl(id, true) + '">' + I.svg('download') + 'İndir</a><button class="btn btn-sm btn-soft btn-icon" aria-label="Kapat">' + I.svg('x') + '</button></div><img alt="" src="' + fileUrl(id) + '">';
        document.body.appendChild(lb);
        var close = function () { lb.remove(); document.removeEventListener('keydown', onKey); };
        var onKey = function (e) { if (e.key === 'Escape') close(); };
        document.addEventListener('keydown', onKey);
        lb.addEventListener('click', function (e) { if (!e.target.closest('a')) close(); });
      });
    });

    $('#stForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var st = (e.target.st.value || ''), note = e.target.note.value.trim();
      if (st === a.status) { toast('Başvuru zaten bu durumda. Farklı bir durum seçin.', 'err'); return; }
      var btn = $('#stBtn'); btn.classList.add('is-loading');
      api('/applications/' + a.id + '/status', { method: 'PATCH', body: { status: st, note: note } })
        .then(function () { toast('Durum güncellendi: ' + S.statusLabel(st), 'ok'); loadStatsQuiet(); renderDetail(a.id); })
        .catch(function (ex) { toast(ex.message, 'err'); btn.classList.remove('is-loading'); });
    });
    $('#noteForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var body = e.target.body.value.trim();
      if (!body) return;
      var btn = $('#noteBtn'); btn.classList.add('is-loading');
      api('/applications/' + a.id + '/notes', { method: 'POST', body: { body: body } })
        .then(function () { toast('Not eklendi.', 'ok'); renderDetail(a.id); })
        .catch(function (ex) { toast(ex.message, 'err'); btn.classList.remove('is-loading'); });
    });
  }
  function loadStatsQuiet() {
    api('/stats').then(function (s) { var nav = $('#navNew'); nav.hidden = !s.counts.yeni; nav.textContent = s.counts.yeni; }).catch(function () { /* */ });
  }

  /* ------------------------------------------------------------ başlat */
  icons(document);
  api('/me').then(function (j) { showShell(j.user); loadStatsQuiet(); }).catch(function () { showLogin(); });
})();
