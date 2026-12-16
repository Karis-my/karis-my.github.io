/**
 * KARIS — aplikasi PWA (D4 dipinda 16 Dis 2026). Dipindahkan daripada UI HtmlService Iterasi 1 tanpa ubah fungsi.
 * Tiada logik kebenaran di sini; UI bukan lapisan keselamatan (Blueprint 9.4). Semua semakan di pelayan.
 * Storan pelayar: sessionStorage sahaja (token sesi, keadaan sidebar). Tiada localStorage, tiada IndexedDB.
 */
(function () {
  'use strict';
  // Anti-bingkai (PD-1B-5): GitHub Pages tidak boleh menghantar X-Frame-Options / frame-ancestors.
  if (window.top !== window.self) {
    try { window.top.location.href = window.self.location.href; } catch (e) { /* asal berbeza */ }
    return; // html.pending kekal tersembunyi dalam bingkai
  }
  document.documentElement.classList.remove('pending');

  var CFG = window.KARIS_CONFIG, API = window.KarisApi;
  var ASSET = 'assets/';
  var LOCKUP = '<img src="' + ASSET + 'karis-lockup-mendatar.svg" alt="KARIS" width="207" height="48">';
  var APPICON = '<img src="' + ASSET + 'karis-ikon-aplikasi.svg" alt="KARIS" width="36" height="36">';
  var S = { token: null, me: null, nav: [], years: null, route: '', dash: null, idleMin: 60, lastAct: Date.now(), expanded: {} };
  var app = document.getElementById('app');

  // ------------------------------------------------------------ Utiliti
  function esc(v) { return String(v === undefined || v === null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function icon(name, cls) { return '<svg class="ic ' + (cls || '') + '" aria-hidden="true"><use href="' + ASSET + 'karis-ikon-navigasi-sprite.svg#karis-' + esc(name) + '"></use></svg>'; }
  function store(k, v) { try { if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) { /* storan disekat */ } }
  function load(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function fmtDate(s) { if (!s) return '-'; var d = String(s).slice(0, 10).split('-'); return d.length === 3 ? d[2] + '/' + d[1] + '/' + d[0] : s; }
  function fmtTs(s) { if (!s) return '-'; try { return new Date(s).toLocaleString('ms-MY', { timeZone: 'Asia/Kuala_Lumpur', dateStyle: 'short', timeStyle: 'short' }); } catch (e) { return s; } }
  function rm(n) { return 'RM' + Number(n || 0).toFixed(2); }
  function toast(msg) {
    var t = document.createElement('div'); t.className = 't'; t.textContent = msg;
    $('#toast').appendChild(t); setTimeout(function () { t.remove(); }, 4200);
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  // ------------------------------------------------------------ Panggilan pelayan (js/api.js)
  function call(action, payload, opts) {
    opts = opts || {};
    S.lastAct = Date.now();
    return API.call(action, payload, { token: S.token, write: !!opts.write }).then(function (res) {
      if (res && res.code === 'SESSION_EXPIRED' && S.token) { endSession('Sesi anda telah tamat. Sila log masuk semula.'); throw res; }
      if (res && res.code === 'MUST_CHANGE_PASSWORD') { renderMustChange(); throw res; }
      return res;
    });
  }

  // ------------------------------------------------------------ Borang
  function field(o) {
    var id = 'f-' + o.name;
    var input;
    if (o.type === 'select') {
      input = '<select id="' + id + '" name="' + o.name + '"' + (o.required ? ' required' : '') + '>' +
        (o.placeholder ? '<option value="">' + esc(o.placeholder) + '</option>' : '') +
        (o.options || []).map(function (op) { return '<option value="' + esc(op.value) + '"' + (String(op.value) === String(o.value) ? ' selected' : '') + '>' + esc(op.label) + '</option>'; }).join('') +
        '</select>';
    } else {
      input = '<input id="' + id + '" name="' + o.name + '" type="' + (o.type || 'text') + '"' +
        (o.value !== undefined ? ' value="' + esc(o.value) + '"' : '') +
        (o.autocomplete ? ' autocomplete="' + o.autocomplete + '"' : '') +
        (o.required ? ' required' : '') + (o.extra || '') + '>';
    }
    return '<div class="field"><label for="' + id + '">' + esc(o.label) + '</label>' + input +
      (o.hint ? '<div class="hint">' + esc(o.hint) + '</div>' : '') + '<div class="error" id="' + id + '-err"></div></div>';
  }
  function formData(form) {
    var o = {};
    $all('input,select,textarea', form).forEach(function (el) {
      if (!el.name) return;
      if (el.type === 'checkbox') o[el.name] = el.checked; else o[el.name] = el.value;
    });
    return o;
  }
  function showErrors(form, res) {
    $all('.error', form).forEach(function (e) { e.textContent = ''; });
    $all('[aria-invalid]', form).forEach(function (e) { e.removeAttribute('aria-invalid'); });
    var box = $('.form-alert', form);
    if (box) { box.className = 'form-alert hidden'; box.textContent = ''; }
    if (!res || res.ok) return;
    var errs = res.errors || {};
    var first = null;
    Object.keys(errs).forEach(function (k) {
      var el = $('#f-' + k + '-err', form);
      var input = $('#f-' + k, form);
      if (el) { el.textContent = errs[k]; if (input) { input.setAttribute('aria-invalid', 'true'); first = first || input; } }
      else if (box) { box.className = 'form-alert alert err'; box.textContent = errs[k]; }
    });
    if (!Object.keys(errs).length && box) { box.className = 'form-alert alert err'; box.textContent = res.message || 'Ralat.'; }
    if (first) first.focus();
  }
  function busy(btn, on, label) {
    if (!btn) return;
    if (on) { btn.dataset.label = btn.textContent; btn.disabled = true; btn.textContent = label || 'Sila tunggu…'; }
    else { btn.disabled = false; btn.textContent = btn.dataset.label || btn.textContent; }
  }
  function onSubmit(form, handler) {
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var btn = $('button[type=submit]', form);
      busy(btn, true);
      Promise.resolve(handler(formData(form), form)).catch(function () {}).then(function () { busy(btn, false); });
    });
  }

  // ------------------------------------------------------------ Skrin awam
  function authShell(inner, wide) {
    app.innerHTML = '<main class="auth-wrap"><div class="auth-card' + (wide ? ' wide' : '') + '">' +
      '<div class="auth-head">' + LOCKUP + '</div>' + inner + '</div></main>';
  }

  function renderLogin(msg, kind) {
    authShell('<h1 class="h-auth">Log masuk</h1>' +
      (msg ? '<div class="alert ' + (kind || 'info') + '">' + esc(msg) + '</div>' : '') +
      '<form id="login" novalidate><div class="form-alert hidden" role="alert"></div>' +
      field({ name: 'username', label: 'Nama pengguna', autocomplete: 'username', required: true }) +
      field({ name: 'password', label: 'Kata laluan', type: 'password', autocomplete: 'current-password', required: true }) +
      '<button class="btn primary block" type="submit">Log masuk</button></form>' +
      '<div class="auth-links"><button class="linkbtn" id="go-forgot">Lupa kata laluan?</button><button class="linkbtn" id="go-register">Daftar akaun guru</button></div>' +
      '<div class="install' + (deferredInstall ? '' : ' hidden') + '" id="install-wrap"><button class="btn" id="install-btn">Pasang aplikasi KARIS</button></div>');
    bindInstall();
    $('#go-forgot').onclick = function () { renderForgot(); };
    $('#go-register').onclick = function () { renderRegister(); };
    $('#f-username').focus();
    onSubmit($('#login'), function (d, form) {
      return call('auth.login', { username: d.username, password: d.password }).then(function (res) {
        if (!res.ok) { showErrors(form, { ok: false, message: res.message }); $('#f-password').value = ''; return; }
        if (res.mfaRequired) return renderMfa(res.mfaToken);
        startSession(res.token);
      });
    });
  }

  function renderMfa(mfaToken) {
    authShell('<h1 class="h-auth">Pengesahan langkah kedua</h1>' +
      '<div class="alert info">Kod 6 digit telah dihantar ke e-mel Super Admin. Kod sah 10 minit.</div>' +
      '<form id="mfa" novalidate><div class="form-alert hidden" role="alert"></div>' +
      field({ name: 'code', label: 'Kod 6 digit', autocomplete: 'one-time-code', extra: ' inputmode="numeric" maxlength="6"', required: true }) +
      '<button class="btn primary block" type="submit">Sahkan</button></form>' +
      '<div class="auth-links"><button class="linkbtn" id="back">Kembali ke log masuk</button></div>');
    $('#back').onclick = function () { renderLogin(); };
    $('#f-code').focus();
    onSubmit($('#mfa'), function (d, form) {
      return call('auth.mfaVerify', { mfaToken: mfaToken, code: d.code }).then(function (res) {
        if (!res.ok) return showErrors(form, { ok: false, message: res.message });
        startSession(res.token);
      });
    });
  }

  var regForm = null;
  function renderRegister() {
    authShell('<div class="spinner" aria-label="Memuatkan"></div>', true);
    call('public.registerForm').then(function (f) {
      if (!f.ok) return renderLogin(f.message, 'err');
      regForm = f;
      authShell('<h1 class="h-reg">Daftar akaun guru</h1>' +
        '<p class="muted small">Akaun aktif serta-merta. Fungsi berbayar dibuka selepas pembayaran disahkan.</p>' +
        '<form id="reg" novalidate><div class="form-alert hidden" role="alert"></div>' +
        '<div class="grid2">' +
        field({ name: 'username', label: 'Nama pengguna', autocomplete: 'username', hint: '4–30 aksara: huruf, nombor, titik, garis bawah', required: true }) +
        field({ name: 'fullName', label: 'Nama penuh', autocomplete: 'name', required: true }) +
        '</div>' +
        field({ name: 'email', label: 'E-mel', type: 'email', autocomplete: 'email', hint: 'Untuk tetapan semula kata laluan dan makluman langganan', required: true }) +
        '<div class="grid2">' +
        field({ name: 'state', label: 'Negeri', type: 'select', placeholder: 'Pilih negeri', options: f.states.map(function (s) { return { value: s.code, label: s.name }; }), required: true }) +
        field({ name: 'schoolLevel', label: 'Tahap persekolahan', type: 'select', placeholder: 'Pilih', options: [{ value: 'SR', label: 'Sekolah Rendah (SR)' }, { value: 'SM', label: 'Sekolah Menengah (SM)' }], required: true }) +
        field({ name: 'calendarGroup', label: 'Kumpulan takwim', type: 'select', placeholder: 'Pilih', options: [{ value: 'A', label: 'Kumpulan A' }, { value: 'B', label: 'Kumpulan B' }], hint: 'Dicadangkan mengikut negeri; anda boleh menukarnya', required: true }) +
        '</div>' + schoolPickerHtml(null, f.schoolAttribution) + '<div class="grid2">' +
        field({ name: 'password', label: 'Kata laluan', type: 'password', autocomplete: 'new-password', hint: 'Minimum 10 aksara', required: true }) +
        field({ name: 'password2', label: 'Sahkan kata laluan', type: 'password', autocomplete: 'new-password', required: true }) +
        '</div>' +
        '<div class="field"><div class="notice" id="privacy-text">' + esc(f.privacyText) + '</div></div>' +
        '<div class="field check"><input type="checkbox" id="f-privacyAccepted" name="privacyAccepted"><label for="f-privacyAccepted">Saya telah membaca dan bersetuju dengan notis privasi (versi ' + esc(f.privacyVersion) + ').</label></div>' +
        '<div class="error" id="f-privacyAccepted-err"></div>' +
        '<button class="btn primary block" type="submit">Daftar</button></form>' +
        '<div class="auth-links"><button class="linkbtn" id="back">Sudah ada akaun? Log masuk</button></div>', true);
      $('#back').onclick = function () { renderLogin(); };
      var stateSel = $('#f-state'), groupSel = $('#f-calendarGroup'), levelSel = $('#f-schoolLevel');
      stateSel.onchange = function () {
        var st = stateSel.value;
        for (var g in f.groupDefaults) if (f.groupDefaults[g].indexOf(st) >= 0) groupSel.value = g;
      };
      bindSchoolPicker({ action: 'public.schoolSearch', states: f.states, getState: function () { return stateSel.value; }, getLevel: function () { return levelSel.value; },
        onPick: function (sc) {
          if (sc.state && stateSel.value !== sc.state) { stateSel.value = sc.state; stateSel.onchange(); }
          if ((sc.level === 'SR' || sc.level === 'SM') && !levelSel.value) levelSel.value = sc.level;
        } });
      onSubmit($('#reg'), function (d, form) {
        d.privacyAccepted = $('#f-privacyAccepted').checked;
        schoolPayload(d);
        return call('auth.register', d).then(function (res) {
          if (!res.ok) return showErrors(form, res);
          renderLogin(res.pending ? 'Pendaftaran berjaya. Akaun anda menunggu kelulusan Super Admin.' : 'Pendaftaran berjaya. Sila log masuk.', 'ok');
        });
      });
    });
  }

  function renderForgot() {
    authShell('<h1 class="h-auth">Lupa kata laluan</h1>' +
      '<p class="muted small">Masukkan nama pengguna anda. Kod 6 digit akan dihantar ke e-mel berdaftar.</p>' +
      '<form id="forgot" novalidate><div class="form-alert hidden" role="alert"></div>' +
      field({ name: 'username', label: 'Nama pengguna', autocomplete: 'username', required: true }) +
      '<button class="btn primary block" type="submit">Hantar kod</button></form>' +
      '<div class="auth-links"><button class="linkbtn" id="back">Kembali ke log masuk</button><button class="linkbtn" id="have">Saya sudah ada kod</button></div>');
    $('#back').onclick = function () { renderLogin(); };
    $('#have').onclick = function () { renderReset($('#f-username').value); };
    onSubmit($('#forgot'), function (d) {
      return call('auth.forgot', { username: d.username }).then(function (res) { renderReset(d.username, res.message); });
    });
  }

  function renderReset(username, msg) {
    authShell('<h1 class="h-auth">Tetapkan semula kata laluan</h1>' +
      (msg ? '<div class="alert info">' + esc(msg) + '</div>' : '') +
      '<form id="reset" novalidate><div class="form-alert hidden" role="alert"></div>' +
      field({ name: 'username', label: 'Nama pengguna', autocomplete: 'username', value: username || '', required: true }) +
      field({ name: 'code', label: 'Kod 6 digit', autocomplete: 'one-time-code', extra: ' inputmode="numeric" maxlength="6"', required: true }) +
      field({ name: 'newPassword', label: 'Kata laluan baharu', type: 'password', autocomplete: 'new-password', hint: 'Minimum 10 aksara', required: true }) +
      field({ name: 'newPassword2', label: 'Sahkan kata laluan baharu', type: 'password', autocomplete: 'new-password', required: true }) +
      '<button class="btn primary block" type="submit">Tetapkan kata laluan</button></form>' +
      '<div class="auth-links"><button class="linkbtn" id="back">Kembali ke log masuk</button></div>');
    $('#back').onclick = function () { renderLogin(); };
    onSubmit($('#reset'), function (d, form) {
      return call('auth.reset', d).then(function (res) {
        if (!res.ok) return showErrors(form, res);
        renderLogin('Kata laluan telah ditetapkan semula. Sila log masuk.', 'ok');
      });
    });
  }

  function renderMustChange() {
    authShell('<h1 class="h-auth">Tukar kata laluan</h1>' +
      '<div class="alert warn">Anda menggunakan kata laluan sementara. Tetapkan kata laluan baharu sebelum meneruskan.</div>' +
      changePwForm() + '<div class="auth-links"><button class="linkbtn" id="out">Log keluar</button></div>');
    $('#out').onclick = function () { logout(); };
    bindChangePw($('#chpw'));
  }

  function changePwForm() {
    return '<form id="chpw" novalidate><div class="form-alert hidden" role="alert"></div>' +
      field({ name: 'currentPassword', label: 'Kata laluan semasa', type: 'password', autocomplete: 'current-password', required: true }) +
      field({ name: 'newPassword', label: 'Kata laluan baharu', type: 'password', autocomplete: 'new-password', hint: 'Minimum 10 aksara; bukan nama pengguna atau e-mel', required: true }) +
      field({ name: 'newPassword2', label: 'Sahkan kata laluan baharu', type: 'password', autocomplete: 'new-password', required: true }) +
      '<button class="btn primary" type="submit">Tukar kata laluan</button></form>';
  }
  function bindChangePw(form) {
    onSubmit(form, function (d) {
      return call('auth.changePassword', d).then(function (res) {
        if (!res.ok) return showErrors(form, res);
        endSession('Kata laluan telah ditukar. Semua sesi ditamatkan; sila log masuk semula.', 'ok');
      });
    });
  }

  // ------------------------------------------------------------ Sesi
  function startSession(token) {
    S.token = token; store('karis.t', token);
    app.innerHTML = '<div class="spinner" aria-label="Memuatkan"></div>';
    call('session.load').then(function (res) {
      if (!res.ok) return renderLogin(res.message, 'err');
      S.me = res.me;
      if (res.me.mustChange) return renderMustChange();
      S.nav = res.nav || []; S.years = res.years || null; S.dash = res.dashboard; S.idleMin = res.idleMinutes || 60;
      S.lastAct = Date.now();
      renderShell();
      go(S.me.role === 'SUPER_ADMIN' ? 'sa-dashboard' : 'dashboard', true);
    }).catch(function () {});
  }
  function endSession(msg, kind) {
    S.token = null; S.me = null; store('karis.t', null);
    renderLogin(msg, kind || 'info');
  }
  function logout() {
    if (!S.token) return renderLogin();
    call('auth.logout').then(function () { endSession('Anda telah log keluar.', 'ok'); }).catch(function () { endSession('Anda telah log keluar.', 'ok'); });
  }
  // Log keluar automatik selepas 60 minit tidak aktif (pelayan juga menguatkuasakan).
  ['click', 'keydown', 'touchstart'].forEach(function (ev) { document.addEventListener(ev, function () { S.lastAct = Date.now(); }, { passive: true }); });
  setInterval(function () { if (S.token && Date.now() - S.lastAct > S.idleMin * 60000) logout(); }, 30000);

  // ------------------------------------------------------------ Kerangka + sidebar
  var GROUPS = {
    // Label paparan (Iterasi 1C): huruf A–H hanya rujukan dalaman dokumen; "Perancangan" selaras KP17.
    A_DASHBOARD: ['Dashboard', 'kumpulan-a-dashboard'], B_PLANNING: ['Perancangan', 'kumpulan-b-perancangan'],
    C_RESOURCES: ['Sumber', 'kumpulan-c-sumber'], D_STUDENTS: ['Murid', 'kumpulan-d-murid'],
    E_IMPLEMENTATION: ['Pelaksanaan', 'kumpulan-e-pelaksanaan'], F_REPORTS: ['Rumusan & Laporan', 'kumpulan-f-rumusan-laporan'],
    G_ACCOUNT: ['Akaun', 'kumpulan-g-akaun'], H_SUPER_ADMIN: ['Super Admin', 'kumpulan-h-super-admin']
  };
  function renderShell() {
    var rail = load('karis.rail') === '1';
    try { S.expanded = JSON.parse(load('karis.exp') || '{}'); } catch (e) { S.expanded = {}; }
    app.innerHTML = '<div class="shell' + (rail ? ' rail' : '') + '" id="shell">' +
      '<aside class="sidebar" id="sidebar">' +
      '<div class="side-top"><span class="brand">' + LOCKUP + '</span><span class="brand-icon">' + APPICON + '</span>' +
      '<button class="iconbtn desktop-only" id="railbtn" aria-label="' + (rail ? 'Kembangkan sidebar' : 'Kecilkan sidebar') + '" data-tip="' + (rail ? 'Kembangkan sidebar' : 'Kecilkan sidebar') + '">' + icon(rail ? 'util-kembangkan' : 'util-kecilkan-sidebar') + '</button></div>' +
      '<nav class="mainnav" aria-label="Navigasi utama" id="nav"></nav>' +
      '<div class="side-foot">' + userCard() + '<div id="footnav"></div>' +
      '<button class="mi install-mi' + (deferredInstall ? '' : ' hidden') + '" id="install-btn" data-tip="Pasang aplikasi">' + '<img class="ic" src="' + ASSET + 'karis-ikon-aplikasi.svg" alt="">' + '<span class="label">Pasang aplikasi</span></button>' +
      '<button class="mi" id="logout" data-tip="Log keluar">' + icon('util-log-keluar') + '<span class="label">Log keluar</span></button></div>' +
      '</aside>' +
      '<div class="main"><header class="topbar">' +
      '<button class="iconbtn mobile-only" id="menubtn" aria-label="Buka menu" aria-controls="sidebar" aria-expanded="false">' + icon('util-menu') + '</button>' +
      '<div class="title" id="pagetitle"></div><div id="yearslot"></div>' +
      '</header><main class="content" id="content" tabindex="-1"></main></div></div>';
    $('#logout').onclick = logout;
    bindInstall();
    $('#railbtn').onclick = function () {
      var sh = $('#shell'); var on = !sh.classList.contains('rail');
      sh.classList.toggle('rail', on); store('karis.rail', on ? '1' : '0');
      var rb = $('#railbtn'), t = on ? 'Kembangkan sidebar' : 'Kecilkan sidebar';
      rb.innerHTML = icon(on ? 'util-kembangkan' : 'util-kecilkan-sidebar'); rb.setAttribute('aria-label', t); rb.setAttribute('data-tip', t);
      hideTip();
    };
    bindTips($('#sidebar'));
    $('#menubtn').onclick = function () { openDrawer(true); };
    renderNav();
    renderYear();
  }
  function openDrawer(on) {
    var sh = $('#shell'); if (!sh) return;
    sh.classList.toggle('drawer-open', on);
    $('#menubtn').setAttribute('aria-expanded', on ? 'true' : 'false');
    var scrim = $('.scrim');
    if (on && !scrim) { scrim = document.createElement('div'); scrim.className = 'scrim'; scrim.onclick = function () { openDrawer(false); }; sh.appendChild(scrim); var f = $('#nav .mi'); if (f) f.focus(); }
    if (!on && scrim) { scrim.remove(); $('#menubtn').focus(); }
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { var sh = $('#shell'); if (sh && sh.classList.contains('drawer-open')) openDrawer(false); var m = $('.modal-bg'); if (m) closeModal(); } });

  // Menu bawah sidebar (Iterasi 1C): Profil Guru dipindahkan ke sini; Bantuan belum dibina.
  var FOOT_KEYS = ['PROFILE'];
  var DASH_KEYS = ['DASHBOARD', 'SA_DASHBOARD'];
  var HELP_ITEM = { key: 'HELP', group: 'FOOT', label: 'Bantuan', icon: 'util-bantuan', route: 'bantuan', state: 'OPEN', lockLabel: '' };
  function userCard() {
    var sub = S.dash && S.dash.subscription;
    var line = S.me.role === 'SUPER_ADMIN' ? 'Super Admin' : (sub && sub.packageName ? 'Pakej ' + sub.packageName : 'Tiada langganan aktif');
    var ini = String(S.me.fullName || '?').replace(/\(.*?\)/g, '').trim().split(/\s+/).filter(function (w) { return /^[A-Za-z]/.test(w) && !/^(bin|binti|a\/l|a\/p)$/i.test(w); })
      .slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join('') || 'K';
    return '<div class="ucard" data-tip="' + esc(S.me.fullName) + ' · ' + esc(line) + '"><span class="avatar" aria-hidden="true">' + esc(ini) + '</span>' +
      '<span class="uinfo"><span class="uname">' + esc(S.me.fullName) + '</span><span class="usub">' + esc((S.me.username ? S.me.username + ' · ' : '') + line) + '</span></span></div>';
  }
  function isSoon(m) { var r = String(m.route || ''); return r.indexOf('modul/') === 0 || r.indexOf('sa-akan-datang/') === 0 || r === 'bantuan'; }

  // Tooltip (mod kuncup, label dipotong). Elemen tetap supaya tidak dipotong oleh skrol sidebar; tiada gaya sebaris dalam HTML.
  var tipEl = null;
  function hideTip() { if (tipEl) tipEl.classList.remove('show'); }
  function showTip(el) {
    var shell = $('#shell'); if (!shell) return;
    var lab = $('.label', el) || $('.uname', el);
    var cut = lab && lab.scrollWidth > lab.clientWidth + 1;
    var railOn = shell.classList.contains('rail') || (window.matchMedia('(min-width: 768px) and (max-width: 1199px)').matches && !shell.classList.contains('expanded'));
    if (!railOn && !cut && el.id !== 'railbtn' && !el.classList.contains('dim')) return;
    if (!tipEl) { tipEl = document.createElement('div'); tipEl.id = 'tip'; tipEl.setAttribute('role', 'tooltip'); document.body.appendChild(tipEl); }
    tipEl.textContent = el.getAttribute('data-tip') || (lab ? lab.textContent : '');
    var r = el.getBoundingClientRect();
    tipEl.style.left = Math.round(r.right + 8) + 'px';
    tipEl.style.top = Math.round(r.top + r.height / 2) + 'px';
    tipEl.classList.add('show');
  }
  function bindTips(root) {
    if (!root || root.__tips) return; root.__tips = true;
    ['mouseover', 'focusin'].forEach(function (ev) {
      root.addEventListener(ev, function (e) { var el = e.target.closest('[data-tip]'); if (el && root.contains(el)) showTip(el); else hideTip(); });
    });
    ['mouseleave', 'focusout', 'scroll'].forEach(function (ev) { root.addEventListener(ev, hideTip, true); });
  }

  function renderNav() {
    var nav = $('#nav'); if (!nav) return;
    var groups = {};
    S.nav.forEach(function (m) { if (FOOT_KEYS.indexOf(m.key) < 0) (groups[m.group] = groups[m.group] || []).push(m); });
    var foot = $('#footnav');
    if (foot) foot.innerHTML = S.nav.filter(function (m) { return FOOT_KEYS.indexOf(m.key) >= 0; }).concat([HELP_ITEM]).map(navItem).join('');
    // Dashboard (guru atau Super Admin) berdiri sendiri di atas tanpa label kumpulan; kumpulan lain sentiasa berlabel.
    var html = '';
    S.nav.forEach(function (m) { if (DASH_KEYS.indexOf(m.key) >= 0) html += navItem(m); });
    var mobile = window.matchMedia('(max-width: 767px)').matches;
    Object.keys(GROUPS).forEach(function (g) {
      var items = (groups[g] || []).filter(function (m) { return DASH_KEYS.indexOf(m.key) < 0; }); if (!items.length) return;
      var activeIn = items.some(function (m) { return navRoute(m) === S.route; });
      var built = items.some(function (m) { return m.state !== 'LOCKED' && !isSoon(m); });
      // Mudah alih: kumpulan tanpa menu siap dikuncupkan secara lalai (pilihan pengguna dihormati).
      var open = activeIn || (S.expanded[g] === undefined ? !(mobile && !built) : S.expanded[g] !== false);
      html += '<div class="grp"><button class="grp-btn" aria-expanded="' + open + '" data-g="' + g + '" title="' + esc(GROUPS[g][0]) + '">' +
        '<span>' + esc(GROUPS[g][0]) + '</span><svg class="ic sm chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>' +
        '<div class="grp-items"' + (open ? '' : ' hidden') + '>' + items.map(navItem).join('') + '</div></div>';
    });
    nav.innerHTML = html;
    $all('.grp-btn', nav).forEach(function (b) {
      b.onclick = function () {
        var open = b.getAttribute('aria-expanded') !== 'true';
        b.setAttribute('aria-expanded', open); b.nextElementSibling.hidden = !open;
        S.expanded[b.dataset.g] = open; store('karis.exp', JSON.stringify(S.expanded));
      };
    });
    $all('#sidebar .mi[data-route]').forEach(function (b) { b.onclick = function () { go(b.dataset.route); }; });
  }
  function navRoute(m) { return m.key === 'SA_SETTINGS' ? (S.route === 'sa-sekolah' ? 'sa-sekolah' : 'sa-tetapan') : m.route; }
  function navItem(m) {
    var locked = m.state === 'LOCKED', soon = !locked && isSoon(m);
    var tip = m.label + (locked ? ' — dikunci (pakej ' + m.lockLabel + ')' : soon ? ' — akan datang' : '');
    var tag = locked ? '<span class="tag lock" aria-label="Dikunci, pakej ' + esc(m.lockLabel) + '">' + icon('util-kunci', 'sm') + '</span>'
            : soon ? '<span class="tag soon" aria-label="Akan datang"><span class="dot" aria-hidden="true"></span></span>' : '';
    return '<button class="mi' + (locked ? ' locked dim' : soon ? ' soon dim' : '') + '" data-route="' + esc(navRoute(m)) + '" data-tip="' + esc(tip) + '"' +
      (navRoute(m) === S.route ? ' aria-current="page"' : '') + '>' + icon(m.icon) + '<span class="label">' + esc(m.label) + '</span>' + tag + '</button>';
  }
  function renderYear() {
    var slot = $('#yearslot'); if (!slot) return;
    if (!S.years || !S.years.options.length) { slot.innerHTML = ''; return; }
    slot.innerHTML = '<label class="yearsel"><span class="small muted">Tahun</span><select id="yearsel" aria-label="Pilih tahun">' +
      S.years.options.map(function (o) {
        return '<option value="' + o.year + '"' + (o.year === S.years.selected ? ' selected' : '') + (o.active ? '' : ' disabled') + '>' +
          o.year + (o.note ? ' — ' + esc(o.note) : '') + '</option>';
      }).join('') + '</select></label>';
    $('#yearsel').onchange = function (e) {
      var y = Number(e.target.value);
      if (S.route === 'rancangan-tahunan' && RT.dirty && !window.confirm('Perubahan belum disimpan akan hilang. Teruskan?')) { e.target.value = S.years.selected; return; }
      call('year.select', { year: y }, { write: true }).then(function (res) {
        if (!res.ok) { toast(res.message); e.target.value = S.years.selected; return; }
        S.years.selected = y; toast('Tahun ' + y + (res.readOnly ? ' (baca sahaja)' : '') + ' dipilih.');
        if (S.route === 'dashboard') pageDashboard();
        if (S.route === 'rancangan-tahunan') { RT.dirty = false; rtLoad({}); }
      });
    };
  }

  // ------------------------------------------------------------ Penghala halaman
  var PAGES = {};
  function go(route, initial) {
    if (route === 'sa-akan-datang/tetapan') route = 'sa-tetapan'; // NAV DEV lama (Setup sebelum Iterasi 1B)
    if (S.route === 'rancangan-tahunan' && route !== S.route && RT.dirty && !window.confirm('Perubahan Rancangan Tahunan belum disimpan akan hilang. Teruskan?')) return;
    if (S.route === 'rancangan-tahunan') RT.dirty = false;
    S.route = route;
    openDrawer(false);
    renderNav();
    var m = S.nav.concat([HELP_ITEM]).filter(function (x) { return x.route === route || (x.key === 'SA_SETTINGS' && (route === 'sa-tetapan' || route === 'sa-sekolah')); })[0];
    $('#pagetitle').textContent = m ? m.label : '';
    var c = $('#content');
    c.innerHTML = '<div class="spinner" aria-label="Memuatkan"></div>';
    if (!initial) c.focus();
    var key = route.indexOf('modul/') === 0 ? 'modul' : (route.indexOf('sa-akan-datang/') === 0 || route === 'bantuan' ? 'sa-soon' : route);
    (PAGES[key] || pageMissing)(m);
  }
  function content(html) { $('#content').innerHTML = html; }
  function errorBox(res) { content('<div class="alert err">' + esc(res && res.message || 'Ralat.') + '</div>'); }
  function pageMissing() { content('<div class="empty">Halaman tidak dijumpai.</div>'); }

  // ------------------------------------------------------------ Guru: Dashboard
  var SUB_LABEL = { ACTIVE: ['Aktif', 'ok'], EXPIRED: ['Tamat', 'err'], NONE: ['Tiada langganan', 'warn'], SUSPENDED: ['Digantung', 'err'], UPCOMING: ['Belum bermula', 'warn'] };
  PAGES.dashboard = pageDashboard;
  function pageDashboard() {
    var render = function (d) {
      var sub = d.subscription, p = d.profile, sl = SUB_LABEL[sub.status] || [sub.status, ''];
      var yr = S.years ? S.years.options.filter(function (o) { return o.year === S.years.selected; })[0] : null;
      content('<section class="hero"><h1>Selamat datang, ' + esc(p.fullName) + '</h1><p>' + esc(p.schoolName) + (p.state ? ' · ' + esc(p.state) : '') +
        ' · Tahun ' + esc(S.years ? S.years.selected : '') + (yr && yr.readOnly ? ' (baca sahaja)' : '') + '</p></section>' +
        '<div class="cards">' +
        '<div class="card"><h3>' + icon('menu-pakej-langganan') + 'Langganan</h3><p><span class="badge ' + sl[1] + '">' + esc(sl[0]) + '</span> ' + esc(sub.packageName || '') + '</p>' +
        (sub.endDate ? '<p class="small muted">Tamat: ' + fmtDate(sub.endDate) + '</p>' : '<p class="small muted">Fungsi berbayar dikunci sehingga pembayaran disahkan.</p>') +
        '<button class="btn sm" data-go="pakej">Lihat pakej</button></div>' +
        '<div class="card"><h3>' + icon('menu-profil-guru') + 'Profil</h3><p class="small">Tahap: <b>' + (p.schoolLevel === 'SM' ? 'Sekolah Menengah' : 'Sekolah Rendah') + '</b><br>Kumpulan takwim: <b>' + esc(p.calendarGroup) + '</b></p>' +
        '<button class="btn sm" data-go="profil">Kemas kini profil</button></div>' +
        planCard(d.annualPlan) + '</div>' +
        (p.schoolVerification === 'UNVERIFIED' ? '<div class="alert info">Sekolah anda <b>belum disahkan</b> oleh Super Admin. Semua fungsi tetap boleh digunakan.</div>' : '') +
        '<div class="section"><h2>Akan datang</h2><p class="muted">Borang Pelaksanaan Aktiviti, Kalendar Perancangan, Bank Aktiviti dan Bank Lembaran Kerja akan dibina dalam iterasi seterusnya.</p></div>');
      setWidths($('#content'));
      $all('[data-go]').forEach(function (b) { b.onclick = function () { go(b.dataset.go); }; });
    };
    if (S.dash) { var d = S.dash; S.dash = null; return render(d); }
    call('dashboard.load').then(function (res) { if (!res.ok) return errorBox(res); S.years = res.years; renderYear(); render(res.dashboard); });
  }

  /** Kad liputan Rancangan Tahunan (menggantikan kad "Modul"; Iterasi 2). */
  function planCard(a) {
    var head = '<div class="card plancard"><h3>' + icon('menu-rpt') + 'Rancangan Tahunan ' + esc(a ? a.year : '') + '</h3>';
    if (!a || a.locked) return head + '<p class="small muted">Liputan amalan dipaparkan selepas langganan aktif.</p><button class="btn sm" data-go="pakej">Lihat pakej</button></div>';
    if (!a.plans.length) return head + '<p class="small muted">Belum ada rancangan. Rancang 42 amalan bagi setiap tahun/tingkatan (12/9/12/9).</p><button class="btn sm" data-go="rancangan-tahunan">Mula merancang</button></div>';
    var st = { DRAFT: 'Draf', FINAL: 'Muktamad', SUPERSEDED: 'Diganti' };
    return head + a.plans.map(function (x) {
      var b = x.byElement || {};
      return '<div class="pc-row"><div class="pc-top"><b>' + esc(x.label) + '</b><span class="badge ' + (x.status === 'FINAL' ? 'ok' : 'warn') + '">' + (st[x.status] || x.status) + ' v' + x.versionNo + '</span>' +
        '<span class="pc-n' + (x.coverage === a.total ? ' ok-t' : '') + '">' + x.coverage + '/' + a.total + '</span></div>' +
        '<div class="bar"><span class="bar-f" data-w="' + Math.round(x.coverage * 100 / a.total) + '"></span></div>' +
        '<div class="small muted">' + ['E1', 'E2', 'E3', 'E4'].map(function (e) { return e + ' ' + (b[e] || 0) + '/' + a.target[e]; }).join(' · ') + '</div></div>';
    }).join('') + '<button class="btn sm" data-go="rancangan-tahunan">Buka rancangan</button></div>';
  }

  // ------------------------------------------------------------ Guru: Profil
  PAGES.profil = function () {
    call('profile.load').then(function (res) {
      if (!res.ok) return errorBox(res);
      var p = res.profile, f = res.form;
      var stOpts = f.states.map(function (s) { return { value: s.code, label: s.name }; });
      content('<div class="section"><h2>Maklumat profil</h2><p class="small muted">Nama pengguna: <b>' + esc(p.username) + '</b> (tidak boleh diubah)</p>' +
        '<form id="prof" novalidate><div class="form-alert hidden" role="alert"></div><div class="grid2">' +
        field({ name: 'fullName', label: 'Nama penuh', value: p.fullName, required: true }) +
        field({ name: 'schoolLevel', label: 'Tahap persekolahan (KP16)', type: 'select', value: p.schoolLevel, options: [{ value: 'SR', label: 'Sekolah Rendah (SR)' }, { value: 'SM', label: 'Sekolah Menengah (SM)' }], hint: 'Pertukaran hanya mempengaruhi rekod baharu' }) +
        field({ name: 'state', label: 'Negeri', type: 'select', value: p.state, options: stOpts }) +
        field({ name: 'calendarGroup', label: 'Kumpulan takwim (KP13)', type: 'select', value: p.calendarGroup, options: [{ value: 'A', label: 'Kumpulan A' }, { value: 'B', label: 'Kumpulan B' }] }) +
        '</div>' + schoolPickerHtml(p.school, f.schoolAttribution) + '<div id="grpwarn"></div><button class="btn primary" type="submit">Simpan</button></form></div>' +
        '<div class="section"><h2>E-mel</h2><p>E-mel semasa: <b>' + esc(p.email) + '</b>' + (p.pendingEmail ? '<br><span class="small muted">Menunggu pengesahan: ' + esc(p.pendingEmail) + '</span>' : '') + '</p>' +
        '<form id="emailreq" novalidate><div class="form-alert hidden" role="alert"></div><div class="grid2">' +
        field({ name: 'newEmail', label: 'E-mel baharu', type: 'email', autocomplete: 'email' }) +
        field({ name: 'currentPassword', label: 'Kata laluan semasa', type: 'password', autocomplete: 'current-password' }) +
        '</div><button class="btn" type="submit">Hantar kod pengesahan</button></form>' +
        '<form id="emailconf" novalidate class="mt12' + (p.pendingEmail ? '' : ' hidden') + '"><div class="form-alert hidden" role="alert"></div>' +
        field({ name: 'code', label: 'Kod 6 digit daripada e-mel baharu', extra: ' inputmode="numeric" maxlength="6"' }) +
        '<button class="btn primary" type="submit">Sahkan e-mel</button></form></div>' +
        '<div class="section"><h2>Tukar kata laluan</h2><p class="small muted">Selepas kata laluan ditukar, semua sesi ditamatkan dan anda perlu log masuk semula.</p>' + changePwForm() + '</div>');
      var version = p.version;
      var stSel = $('#f-state'), gSel = $('#f-calendarGroup');
      bindSchoolPicker({ action: 'school.search', states: f.states, getState: function () { return stSel.value; }, getLevel: function () { return $('#f-schoolLevel').value; },
        onPick: function (sc) { if (sc.state && stSel.value !== sc.state) { stSel.value = sc.state; warnGroup(); } } });
      function warnGroup() {
        var sug = null; for (var g in f.groupDefaults) if (f.groupDefaults[g].indexOf(stSel.value) >= 0) sug = g;
        $('#grpwarn').innerHTML = sug && sug !== gSel.value ? '<div class="alert warn">Negeri ini lazimnya Kumpulan ' + sug + '. Pilihan anda tetap boleh disimpan.</div>' : '';
      }
      warnGroup();
      stSel.onchange = warnGroup;
      gSel.onchange = warnGroup;
      onSubmit($('#prof'), function (d, form) {
        d.version = version; schoolPayload(d);
        return call('profile.save', d, { write: true }).then(function (r) {
          if (!r.ok) return showErrors(form, r);
          version = r.version; toast('Profil disimpan.' + (r.warning ? ' ' + r.warning : ''));
          if (d.schoolUnlisted) go('profil');
          S.me.fullName = d.fullName; var un = $('.ucard .uname'); if (un) un.textContent = d.fullName;
        });
      });
      onSubmit($('#emailreq'), function (d, form) {
        return call('profile.emailRequest', d).then(function (r) {
          if (!r.ok) return showErrors(form, r);
          toast('Kod dihantar ke e-mel baharu.'); $('#emailconf').classList.remove('hidden'); $('#f-code').focus();
        });
      });
      onSubmit($('#emailconf'), function (d, form) {
        return call('profile.emailConfirm', d).then(function (r) {
          if (!r.ok) return showErrors(form, { ok: false, message: r.message });
          toast('E-mel dikemas kini.'); go('profil');
        });
      });
      bindChangePw($('#chpw'));
    });
  };

  PAGES.sekolah = function () {
    call('school.load').then(function (r) {
      if (!r.ok) return errorBox(r);
      var s = r.school;
      content('<div class="section"><h2>' + esc(s.name) + (s.verification === 'UNVERIFIED' ? ' <span class="badge warn">Belum disahkan</span>' : '') + '</h2>' +
        (s.verification === 'UNVERIFIED' ? '<p class="small muted">Sekolah ini dicadangkan oleh anda dan menunggu semakan Super Admin. Semua fungsi KARIS boleh digunakan.</p>' : '') +
        (s.verification === 'REJECTED' ? '<div class="alert warn">Cadangan sekolah ditolak. Sila pilih sekolah daripada senarai dalam Profil Guru.</div>' : '') + '<table><tbody>' +
        (s.category ? '<tr><th>Jenis</th><td>' + esc(s.category) + '</td></tr>' : '') +
        '<tr><th>Tahap</th><td>' + esc(s.level) + '</td></tr><tr><th>Negeri</th><td>' + esc(s.state) + '</td></tr>' +
        '<tr><th>Daerah</th><td>' + esc(s.district || '-') + '</td></tr>' + (s.code ? '<tr><th>Kod sekolah</th><td>' + esc(s.code) + '</td></tr>' : '') +
        '</tbody></table><p class="small muted mt12">Tukar sekolah melalui Profil Guru. Pertukaran direkodkan tanpa memadam sejarah (FR-AKN-05).</p>' +
        (s.code ? '<p class="small muted att">' + esc(r.attribution) + '</p>' : '') + '</div>' +
        '<div class="section"><h2>Sejarah pertukaran sekolah</h2>' + (r.history.length ? '<div class="tablewrap"><table><thead><tr><th>Tarikh</th><th>Daripada</th><th>Kepada</th></tr></thead><tbody>' +
        r.history.map(function (h) { return '<tr><td>' + fmtTs(h.at) + '</td><td>' + esc(h.from) + '</td><td>' + esc(h.to) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="muted">Tiada pertukaran.</p>') + '</div>');
    });
  };

  // ------------------------------------------------------------ Guru: Pakej dan Pembayaran
  var PAY_LABEL = { PENDING: ['Menunggu semakan', 'warn'], APPROVED: ['Diluluskan', 'ok'], REJECTED: ['Ditolak', 'err'], CANCELLED: ['Dibatalkan', ''] };
  PAGES.pakej = function () {
    call('sub.load').then(function (r) {
      if (!r.ok) return errorBox(r);
      var c = r.current, sl = SUB_LABEL[c.status] || [c.status, ''];
      content('<div class="section"><h2>Langganan semasa</h2><p><span class="badge ' + sl[1] + '">' + esc(sl[0]) + '</span> ' + esc(c.packageName) +
        (c.endDate ? ' · ' + fmtDate(c.startDate) + ' hingga ' + fmtDate(c.endDate) : '') + '</p>' +
        (c.status !== 'ACTIVE' ? '<p class="small muted">Anda masih boleh log masuk, melihat profil dan menghantar bukti pembayaran. Fungsi berbayar dikunci di pelayan sehingga pembayaran disahkan.</p>' : '') + '</div>' +
        '<div class="section"><h2>Pakej</h2><div class="pkgs">' + r.packages.map(function (p) {
          return '<div class="pkg"><div class="badge pri">' + esc(p.name) + '</div><div class="price">' + rm(p.price) + '</div><div class="small muted">' + p.months + ' bulan</div></div>';
        }).join('') + '</div><p class="small muted mt10">Harga ialah cadangan awal (Blueprint 9.1).</p></div>' +
        '<div class="section"><h2>Arahan pembayaran</h2><div class="notice pre nomax">' + esc(r.instructions) + '</div></div>' +
        '<div class="section"><h2>Hantar bukti pembayaran</h2><form id="pay" novalidate><div class="form-alert hidden" role="alert"></div><div class="grid2">' +
        field({ name: 'packageId', label: 'Pakej', type: 'select', placeholder: 'Pilih pakej', options: r.packages.map(function (p) { return { value: p.id, label: p.name + ' — ' + rm(p.price) }; }), required: true }) +
        field({ name: 'amount', label: 'Amaun dibayar (RM)', type: 'number', extra: ' step="0.01" min="0.01"', required: true }) +
        field({ name: 'paymentDate', label: 'Tarikh bayaran', type: 'date', extra: ' max="' + esc(r.today) + '"', required: true }) +
        field({ name: 'transactionRef', label: 'Rujukan transaksi', hint: 'Jangan masukkan nombor akaun atau kad penuh', extra: ' maxlength="100"', required: true }) +
        '</div><div class="field"><label for="f-file">Bukti (PNG, JPEG atau PDF; maksimum 5 MB)</label><input id="f-file" name="file" type="file" accept=".png,.jpg,.jpeg,.pdf,image/png,image/jpeg,application/pdf"><div class="error" id="f-file-err"></div></div>' +
        '<button class="btn primary" type="submit">Hantar bukti</button></form></div>' +
        '<div class="section"><h2>Sejarah langganan</h2>' + (r.subscriptions.length ? '<div class="tablewrap"><table><thead><tr><th>Pakej</th><th>Mula</th><th>Tamat</th><th>Status</th></tr></thead><tbody>' +
        r.subscriptions.map(function (s) { return '<tr><td>' + esc(s.packageName) + '</td><td>' + fmtDate(s.start) + '</td><td>' + fmtDate(s.end) + '</td><td>' + esc(s.adminStatus) + '</td></tr>'; }).join('') +
        '</tbody></table></div>' : '<p class="muted">Tiada langganan.</p>') + '</div>');
      var pk = $('#f-packageId');
      pk.onchange = function () { var p = r.packages.filter(function (x) { return x.id === pk.value; })[0]; if (p) $('#f-amount').value = p.price.toFixed(2); };
      onSubmit($('#pay'), function (d, form) {
        var file = $('#f-file').files[0];
        if (!file) return showErrors(form, { ok: false, errors: { file: 'Pilih fail bukti.' } });
        if (file.size > 5 * 1024 * 1024) return showErrors(form, { ok: false, errors: { file: 'Saiz fail maksimum 5 MB.' } });
        return readB64(file).then(function (b64) {
          delete d.file;
          d.file = { name: file.name, b64: b64 };
          return call('pay.submit', d, { write: true });
        }).then(function (res) {
          if (!res.ok) return showErrors(form, res);
          toast('Bukti dihantar. Status: Menunggu semakan.'); go('pembayaran');
        });
      });
    });
  };
  function readB64(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(String(fr.result).split(',')[1] || ''); };
      fr.onerror = reject;
      fr.readAsDataURL(file);
    });
  }
  PAGES.pembayaran = function () {
    call('sub.load').then(function (r) {
      if (!r.ok) return errorBox(r);
      content('<div class="section"><div class="toolbar"><h2 class="flex1">Status pembayaran</h2><button class="btn sm" data-go="pakej">Hantar bukti baharu</button></div>' +
        (r.payments.length ? '<div class="tablewrap"><table><thead><tr><th>Dihantar</th><th>Pakej</th><th>Amaun</th><th>Tarikh bayar</th><th>Rujukan</th><th>Status</th><th>Catatan</th></tr></thead><tbody>' +
          r.payments.map(function (p) { var l = PAY_LABEL[p.status] || [p.status, '']; return '<tr><td>' + fmtTs(p.submittedAt) + '</td><td>' + esc(p.packageName) + '</td><td>' + rm(p.amount) + '</td><td>' + fmtDate(p.paymentDate) + '</td><td>' + esc(p.ref) + '</td><td><span class="badge ' + l[1] + '">' + esc(l[0]) + '</span></td><td>' + esc(p.note) + '</td></tr>'; }).join('') +
          '</tbody></table></div>' : '<div class="empty">' + icon('menu-status-pembayaran') + '<p>Belum ada bukti pembayaran.</p></div>') + '</div>');
      $all('[data-go]').forEach(function (b) { b.onclick = function () { go(b.dataset.go); }; });
    });
  };

  // ------------------------------------------------------------ Guru: modul belum dibina (entitlement di pelayan)
  PAGES.modul = function (m) {
    if (!m) return pageMissing();
    call('modul.buka', { feature: m.feature }).then(function (r) {
      if (!r.ok) {
        return content('<div class="section empty">' + icon('util-kunci') + '<h2>' + esc(m.label) + '</h2><p>' + esc(r.message) + '</p>' +
          '<button class="btn primary" data-go="pakej">Lihat Pakej Langganan</button></div>');
      }
      content('<div class="section empty">' + icon(m.icon) + '<h2>' + esc(m.label) + '</h2><p><span class="badge pri">Akan datang</span></p><p class="muted">' + esc(r.message) + '</p></div>');
    }).then(function () { $all('[data-go]').forEach(function (b) { b.onclick = function () { go(b.dataset.go); }; }); });
  };

  // ------------------------------------------------------------ Super Admin
  PAGES['sa-dashboard'] = function () {
    var render = function (d) {
      var bs = d.teachers.byStatus || {};
      content('<section class="hero"><h1>Dashboard Super Admin</h1><p>' + (CFG.ENV === 'DEV' ? 'Persekitaran DEV · data rekaan sahaja' : 'Persekitaran ' + esc(CFG.ENV)) + '</p></section><div class="cards">' +
        '<div class="card"><h3>' + icon('sa-pengurusan-akaun-guru') + 'Guru</h3><p class="kpi">' + d.teachers.total + '</p><p class="small muted">Aktif ' + (bs.ACTIVE || 0) + ' · Menunggu ' + (bs.PENDING || 0) + ' · Nyahaktif ' + (bs.DEACTIVATED || 0) + ' · Digantung ' + (bs.SUSPENDED || 0) + '</p></div>' +
        '<div class="card"><h3>' + icon('sa-pengesahan-pembayaran') + 'Pembayaran menunggu</h3><p class="kpi">' + d.pendingPayments + '</p><button class="btn sm" data-go="sa-pembayaran">Semak</button></div>' +
        '<div class="card"><h3>' + icon('sa-pengurusan-langganan') + 'Langganan aktif</h3><p class="kpi">' + d.activeSubs + '</p><p class="small muted">' + d.expiringSoon + ' tamat dalam 30 hari</p></div>' +
        '<div class="card"><h3>' + icon('util-kunci') + 'Akaun dikunci sekarang</h3><p class="kpi">' + d.lockedNow + '</p><p class="small muted">5 cubaan gagal → 15 minit</p></div>' +
        '</div><div class="section"><h2>Status sistem</h2><p class="small">Baris CORE: TEACHER ' + d.coreRows.TEACHER + ', PAYMENT ' + d.coreRows.PAYMENT + ', SUBSCRIPTION ' + d.coreRows.SUBSCRIPTION + '.<br>' + esc(d.capacityNote) + '</p></div>');
      $all('[data-go]').forEach(function (b) { b.onclick = function () { go(b.dataset.go); }; });
    };
    if (S.dash) { var d = S.dash; S.dash = null; return render(d); }
    call('admin.dashboard').then(function (r) { if (!r.ok) return errorBox(r); render(r); });
  };

  var saTeacherState = { q: '', page: 1 };
  PAGES['sa-guru'] = function () {
    call('admin.teachers', saTeacherState).then(function (r) {
      if (!r.ok) return errorBox(r);
      var pages = Math.max(1, Math.ceil(r.total / r.pageSize));
      content('<div class="section"><form class="toolbar" id="tq"><input type="text" name="q" aria-label="Cari guru" placeholder="Cari nama, nama pengguna, e-mel atau sekolah" value="' + esc(saTeacherState.q) + '"><button class="btn" type="submit">Cari</button></form>' +
        '<div class="tablewrap"><table><thead><tr><th>Nama</th><th>Nama pengguna</th><th>Sekolah</th><th>Status</th><th>Langganan</th><th>Log masuk terakhir</th><th>Tindakan</th></tr></thead><tbody>' +
        (r.rows.length ? r.rows.map(function (t) {
          var sl = SUB_LABEL[t.sub] || [t.sub, ''];
          return '<tr><td>' + esc(t.fullName) + '<br><span class="small muted">' + esc(t.email) + '</span></td><td>' + esc(t.username) + '</td><td>' + esc(t.school) + ' (' + esc(t.level) + ')</td>' +
            '<td><span class="badge ' + (t.status === 'ACTIVE' ? 'ok' : 'err') + '">' + esc(t.status) + '</span>' + (t.locked ? ' <span class="badge warn">Dikunci</span>' : '') + '</td>' +
            '<td><span class="badge ' + sl[1] + '">' + esc(sl[0]) + '</span> ' + esc(t.packageName) + (t.endDate ? '<br><span class="small muted">hingga ' + fmtDate(t.endDate) + '</span>' : '') + '</td>' +
            '<td class="small">' + fmtTs(t.lastLogin) + '</td>' +
            '<td><div class="actions">' + (t.status === 'ACTIVE'
              ? '<button class="btn sm danger" data-act="status" data-id="' + esc(t.id) + '" data-to="DEACTIVATED" data-name="' + esc(t.fullName) + '">Nyahaktif</button>'
              : '<button class="btn sm" data-act="status" data-id="' + esc(t.id) + '" data-to="ACTIVE" data-name="' + esc(t.fullName) + '">Aktifkan</button>') +
            '<button class="btn sm" data-act="reset" data-id="' + esc(t.id) + '" data-name="' + esc(t.fullName) + '">Tetap semula kata laluan</button>' +
            '<button class="btn sm" data-act="subs" data-id="' + esc(t.id) + '">Langganan</button></div></td></tr>';
        }).join('') : '<tr><td colspan="7" class="empty">Tiada guru dijumpai.</td></tr>') +
        '</tbody></table></div><div class="pager"><span class="small muted">' + r.total + ' guru · halaman ' + r.page + '/' + pages + '</span>' +
        '<button class="btn sm" id="pprev"' + (r.page <= 1 ? ' disabled' : '') + '>Sebelum</button><button class="btn sm" id="pnext"' + (r.page >= pages ? ' disabled' : '') + '>Seterusnya</button></div></div>');
      $('#tq').onsubmit = function (e) { e.preventDefault(); saTeacherState = { q: e.target.q.value, page: 1 }; go('sa-guru'); };
      $('#pprev').onclick = function () { saTeacherState.page--; go('sa-guru'); };
      $('#pnext').onclick = function () { saTeacherState.page++; go('sa-guru'); };
      $all('[data-act=status]').forEach(function (b) {
        b.onclick = function () {
          reasonModal((b.dataset.to === 'ACTIVE' ? 'Aktifkan' : 'Nyahaktif') + ' akaun ' + b.dataset.name, function (reason) {
            return call('admin.setStatus', { teacherId: b.dataset.id, status: b.dataset.to, reason: reason }, { write: true }).then(function (res) {
              if (res.ok) { toast('Status dikemas kini.'); go('sa-guru'); } return res;
            });
          });
        };
      });
      $all('[data-act=reset]').forEach(function (b) {
        b.onclick = function () {
          reasonModal('Tetapkan semula kata laluan ' + b.dataset.name, function (reason) {
            return call('admin.resetPassword', { teacherId: b.dataset.id, reason: reason }, { write: true }).then(function (res) {
              if (!res.ok) return res;
              openModal('<h2>Kata laluan sementara</h2><p>Berikan kata laluan ini kepada guru melalui saluran selamat. Ia dipaparkan <b>sekali sahaja</b> dan wajib ditukar semasa log masuk seterusnya.</p>' +
                '<p class="tmppw" id="tmppw">' + esc(res.tempPassword) + '</p>' +
                '<div class="modal-actions"><button class="btn primary" id="mclose">Tutup</button></div>');
              $('#mclose').onclick = closeModal;
              return res;
            });
          });
        };
      });
      $all('[data-act=subs]').forEach(function (b) { b.onclick = function () { saSubsFor = b.dataset.id; go('sa-langganan'); }; });
    });
  };

  var saSubsFor = '';
  PAGES['sa-langganan'] = function () {
    if (!saSubsFor) {
      return call('admin.teachers', { q: '', page: 1 }).then(function (r) {
        if (!r.ok) return errorBox(r);
        content('<div class="section"><h2>Pilih guru</h2><p class="muted small">Atau gunakan butang "Langganan" dalam Pengurusan Akaun Guru.</p><div class="tablewrap"><table><thead><tr><th>Guru</th><th>Langganan</th><th></th></tr></thead><tbody>' +
          r.rows.map(function (t) { var sl = SUB_LABEL[t.sub] || [t.sub, '']; return '<tr><td>' + esc(t.fullName) + '</td><td><span class="badge ' + sl[1] + '">' + esc(sl[0]) + '</span> ' + esc(t.packageName) + '</td><td><button class="btn sm" data-id="' + esc(t.id) + '">Urus</button></td></tr>'; }).join('') +
          '</tbody></table></div></div>');
        $all('[data-id]').forEach(function (b) { b.onclick = function () { saSubsFor = b.dataset.id; go('sa-langganan'); }; });
      });
    }
    call('admin.teacherSubs', { teacherId: saSubsFor }).then(function (r) {
      if (!r.ok) { saSubsFor = ''; return errorBox(r); }
      var c = r.current, sl = SUB_LABEL[c.status] || [c.status, ''];
      var pkOpts = r.packages.map(function (p) { return { value: p.id, label: p.name + ' (' + rm(p.price) + ')' }; });
      content('<div class="section"><div class="toolbar"><h2 class="flex1">' + esc(r.teacher.fullName) + '</h2><button class="btn sm" id="other">Guru lain</button></div>' +
        '<p><span class="badge ' + sl[1] + '">' + esc(sl[0]) + '</span> ' + esc(c.packageName) + (c.endDate ? ' hingga ' + fmtDate(c.endDate) : '') + '</p>' +
        '<div class="tablewrap"><table><thead><tr><th>Pakej</th><th>Mula</th><th>Tamat</th><th>Status</th><th>Sebab pelarasan</th><th></th></tr></thead><tbody>' +
        (r.subscriptions.length ? r.subscriptions.map(function (s, i) {
          return '<tr><td>' + esc(s.packageId) + '</td><td>' + fmtDate(s.start) + '</td><td>' + fmtDate(s.end) + '</td><td>' + esc(s.adminStatus) + '</td><td class="small">' + esc(s.reason) + '</td><td><button class="btn sm" data-edit="' + i + '">Ubah</button></td></tr>';
        }).join('') : '<tr><td colspan="6" class="muted">Tiada langganan.</td></tr>') + '</tbody></table></div></div>' +
        '<div class="section"><h2 id="subformtitle">Tetapkan langganan baharu</h2><form id="subf" novalidate><div class="form-alert hidden" role="alert"></div><div class="grid2">' +
        field({ name: 'packageId', label: 'Pakej', type: 'select', placeholder: 'Pilih pakej', options: pkOpts }) +
        field({ name: 'adminStatus', label: 'Status', type: 'select', value: 'ACTIVE', options: [{ value: 'ACTIVE', label: 'Aktif' }, { value: 'SUSPENDED', label: 'Digantung' }, { value: 'CANCELLED', label: 'Dibatalkan' }] }) +
        field({ name: 'startDate', label: 'Tarikh mula', type: 'date', value: r.today }) +
        field({ name: 'endDate', label: 'Tarikh tamat', type: 'date' }) +
        '</div>' + field({ name: 'reason', label: 'Sebab (wajib, jejak audit)' }) +
        '<input type="hidden" name="subscriptionId" id="f-subscriptionId"><input type="hidden" name="version" id="f-version">' +
        '<button class="btn primary" type="submit">Simpan</button></form></div>');
      $('#other').onclick = function () { saSubsFor = ''; go('sa-langganan'); };
      $all('[data-edit]').forEach(function (b) {
        b.onclick = function () {
          var s = r.subscriptions[Number(b.dataset.edit)];
          $('#subformtitle').textContent = 'Ubah langganan';
          $('#f-packageId').value = s.packageId; $('#f-adminStatus').value = s.adminStatus; $('#f-startDate').value = s.start; $('#f-endDate').value = s.end;
          $('#f-subscriptionId').value = s.id; $('#f-version').value = s.version; $('#f-reason').focus();
        };
      });
      onSubmit($('#subf'), function (d, form) {
        d.teacherId = saSubsFor;
        if (!d.subscriptionId) delete d.subscriptionId;
        return call('admin.subSet', d, { write: true }).then(function (res) {
          if (!res.ok) return showErrors(form, res);
          toast('Langganan disimpan.'); go('sa-langganan');
        });
      });
    });
  };

  var saPayStatus = 'PENDING';
  PAGES['sa-pembayaran'] = function () {
    call('admin.payments', { status: saPayStatus }).then(function (r) {
      if (!r.ok) return errorBox(r);
      content('<div class="section"><div class="toolbar"><h2 class="flex1">Pengesahan pembayaran</h2><select id="pst" aria-label="Tapis status">' +
        ['PENDING', 'APPROVED', 'REJECTED', 'ALL'].map(function (s) { return '<option value="' + s + '"' + (s === saPayStatus ? ' selected' : '') + '>' + (s === 'ALL' ? 'Semua' : (PAY_LABEL[s] || [s])[0]) + '</option>'; }).join('') + '</select></div>' +
        '<div class="tablewrap"><table><thead><tr><th>Dihantar</th><th>Guru</th><th>Pakej</th><th>Amaun</th><th>Tarikh bayar</th><th>Rujukan</th><th>Status</th><th></th></tr></thead><tbody>' +
        (r.rows.length ? r.rows.map(function (p, i) {
          var l = PAY_LABEL[p.status] || [p.status, ''];
          return '<tr><td class="small">' + fmtTs(p.submittedAt) + '</td><td>' + esc(p.teacherName) + '</td><td>' + esc(p.packageName) + '</td><td>' + rm(p.amount) +
            (p.amount !== p.expected ? '<br><span class="badge warn">Harga ' + rm(p.expected) + '</span>' : '') + '</td><td>' + fmtDate(p.paymentDate) + '</td><td>' + esc(p.ref) + '</td>' +
            '<td><span class="badge ' + l[1] + '">' + esc(l[0]) + '</span>' + (p.note ? '<br><span class="small">' + esc(p.note) + '</span>' : '') + '</td><td><button class="btn sm" data-i="' + i + '">' + (p.status === 'PENDING' ? 'Semak' : 'Lihat') + '</button></td></tr>';
        }).join('') : '<tr><td colspan="8" class="empty">Tiada rekod.</td></tr>') + '</tbody></table></div></div>');
      $('#pst').onchange = function (e) { saPayStatus = e.target.value; go('sa-pembayaran'); };
      $all('[data-i]').forEach(function (b) { b.onclick = function () { reviewPayment(r.rows[Number(b.dataset.i)]); }; });
    });
  };
  function reviewPayment(p) {
    openModal('<h2>Bukti pembayaran — ' + esc(p.teacherName) + '</h2><p class="small">' + esc(p.packageName) + ' · ' + rm(p.amount) + ' · ' + fmtDate(p.paymentDate) + ' · Ruj: ' + esc(p.ref) + '</p>' +
      '<div class="proof" id="proof"><div class="spinner"></div></div>' +
      (p.status === 'PENDING' ? '<form id="dec" novalidate><div class="form-alert hidden" role="alert"></div>' + field({ name: 'note', label: 'Catatan / sebab penolakan' }) +
        '<div class="modal-actions"><button type="button" class="btn" id="mclose">Tutup</button><button type="button" class="btn danger" id="rej">Tolak</button><button type="button" class="btn primary" id="appr">Luluskan</button></div></form>'
        : '<div class="modal-actions"><button class="btn" id="mclose">Tutup</button></div>'), true);
    $('#mclose').onclick = closeModal;
    call('admin.paymentProof', { paymentId: p.id }).then(function (r) {
      var box = $('#proof'); if (!box) return;
      if (!r.ok) { box.innerHTML = '<div class="alert err">' + esc(r.message) + '</div>'; return; }
      var bin = atob(r.b64), arr = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      var url = URL.createObjectURL(new Blob([arr], { type: r.mime }));
      box.innerHTML = r.mime === 'application/pdf'
        ? '<p><a href="' + url + '" target="_blank" rel="noopener" download="bukti.pdf">Buka/muat turun PDF bukti</a></p>'
        : '<img alt="Bukti pembayaran" src="' + url + '">';
    });
    if (p.status !== 'PENDING') return;
    var decide = function (decision) {
      var form = $('#dec'); var note = $('#f-note').value;
      return call('admin.paymentDecide', { paymentId: p.id, decision: decision, note: note, version: p.version }, { write: true }).then(function (res) {
        if (!res.ok) return showErrors(form, res);
        closeModal();
        toast(decision === 'APPROVED' ? 'Diluluskan. Langganan ' + (res.subscription ? fmtDate(res.subscription.start) + ' – ' + fmtDate(res.subscription.end) : '') : 'Ditolak.');
        go('sa-pembayaran');
      });
    };
    $('#appr').onclick = function () { busy($('#appr'), true); decide('APPROVED').then(function () { busy($('#appr'), false); }); };
    $('#rej').onclick = function () { busy($('#rej'), true); decide('REJECTED').then(function () { busy($('#rej'), false); }); };
  }

  var saAudit = { year: 0, action: '', actor: '', page: 1 };
  PAGES['sa-audit'] = function () {
    call('admin.audit', saAudit).then(function (r) {
      if (!r.ok) return errorBox(r);
      saAudit.year = r.year;
      var pages = Math.max(1, Math.ceil(r.total / (r.pageSize || 50)));
      content('<div class="section"><form class="toolbar" id="af"><select name="year" aria-label="Tahun">' + r.years.map(function (y) { return '<option' + (y === r.year ? ' selected' : '') + '>' + y + '</option>'; }).join('') + '</select>' +
        '<select name="action" aria-label="Tindakan"><option value="">Semua tindakan</option>' + (r.actions || []).map(function (a) { return '<option' + (a === saAudit.action ? ' selected' : '') + '>' + esc(a) + '</option>'; }).join('') + '</select>' +
        '<input type="text" name="actor" placeholder="ID pelaku atau entiti" value="' + esc(saAudit.actor) + '" aria-label="ID pelaku atau entiti"><button class="btn" type="submit">Tapis</button></form>' +
        '<div class="tablewrap"><table><thead><tr><th>Masa</th><th>Pelaku</th><th>Peranan</th><th>Tindakan</th><th>Entiti</th><th>Hasil</th><th>Sebab</th></tr></thead><tbody>' +
        (r.rows.length ? r.rows.map(function (a) {
          return '<tr><td class="small">' + fmtTs(a.Timestamp) + '</td><td class="small">' + esc(a.ActorID) + '</td><td>' + esc(a.ActorRole) + '</td><td>' + esc(a.Action) + '</td><td class="small">' + esc(a.EntityType) + ' ' + esc(a.EntityID) + '</td>' +
            '<td><span class="badge ' + (a.Outcome === 'SUCCESS' ? 'ok' : 'err') + '">' + esc(a.Outcome) + '</span></td><td class="small">' + esc(a.Reason) + '</td></tr>';
        }).join('') : '<tr><td colspan="7" class="empty">Tiada rekod.</td></tr>') + '</tbody></table></div>' +
        '<div class="pager"><span class="small muted">' + r.total + ' rekod · halaman ' + (r.page || 1) + '/' + pages + '</span><button class="btn sm" id="aprev"' + ((r.page || 1) <= 1 ? ' disabled' : '') + '>Sebelum</button><button class="btn sm" id="anext"' + ((r.page || 1) >= pages ? ' disabled' : '') + '>Seterusnya</button></div></div>');
      $('#af').onsubmit = function (e) { e.preventDefault(); saAudit = { year: Number(e.target.year.value), action: e.target.action.value, actor: e.target.actor.value, page: 1 }; go('sa-audit'); };
      $('#aprev').onclick = function () { saAudit.page--; go('sa-audit'); };
      $('#anext').onclick = function () { saAudit.page++; go('sa-audit'); };
    });
  };
  PAGES['sa-tetapan'] = function () {
    call('admin.settings').then(function (r) {
      if (!r.ok) return errorBox(r);
      var ny = r.nextYear;
      content(saSettingsTabs('sa-tetapan') +
        '<div class="section"><h2>Tahun hadapan dalam pemilih tahun (KP14.5)</h2><p class="small muted">Apabila dibuka, guru boleh memilih tahun ' + ny.year + ' untuk merancang lebih awal. ' +
        'Tetapan <code>' + esc(ny.key) + '</code> = ' + esc(ny.value || '(tutup)') + '.</p>' +
        '<form id="nyf" class="setting-row" novalidate><div><div class="form-alert hidden" role="alert"></div><p><span class="badge ' + (ny.open ? 'ok' : '') + '">' + (ny.open ? 'Dibuka: ' + ny.year : 'Ditutup') + '</span></p>' +
        field({ name: 'reason', label: 'Sebab (wajib, jejak audit)' }) + '</div><div><button class="btn primary" type="submit">' + (ny.open ? 'Tutup ' + ny.year : 'Buka tahun ' + ny.year) + '</button></div></form></div>' +
        '<div class="section"><h2>Had global</h2><p class="small muted">URL API adalah awam. Had ini melindungi kuota e-mel dan mengekang pendaftaran berlebihan. ' +
        'Kod log masuk Super Admin tidak tertakluk kepada had e-mel. Setiap perubahan direkod dalam Audit Log.</p>' +
        r.settings.map(function (x) {
          return '<form class="setting-row" data-key="' + esc(x.key) + '" novalidate><div><div class="form-alert hidden" role="alert"></div>' +
            '<b>' + esc(x.label) + '</b><div class="small muted">' + esc(x.key) + ' · lalai ' + x.dflt + ' · digunakan jam ini: ' + x.usedThisHour + '</div>' +
            '<div class="grid2">' + field({ name: 'value', label: 'Nilai sejam (' + x.min + '–' + x.max + ')', type: 'number', value: x.value, extra: ' min="' + x.min + '" max="' + x.max + '" step="1"' }) +
            field({ name: 'reason', label: 'Sebab (wajib, jejak audit)' }) + '</div></div>' +
            '<div><button class="btn primary" type="submit">Simpan</button></div></form>';
        }).join('') + '</div>');
      bindGo();
      onSubmit($('#nyf'), function (d, form) {
        return call('admin.nextYearSet', { open: !ny.open, reason: d.reason }, { write: true }).then(function (res) {
          if (!res.ok) return showErrors(form, res);
          toast('Tahun hadapan ' + (ny.open ? 'ditutup.' : 'dibuka: ' + ny.year + '.')); go('sa-tetapan');
        });
      });
      $all('form.setting-row[data-key]').forEach(function (form) {
        // ID medan unik bagi setiap baris supaya mesej ralat dipaparkan pada baris yang betul.
        $all('[id^="f-"]', form).forEach(function (el) { el.id = el.id.replace(/^f-/, 'f-' + form.dataset.key + '-'); });
        $all('label[for^="f-"]', form).forEach(function (el) { el.htmlFor = el.htmlFor.replace(/^f-/, 'f-' + form.dataset.key + '-'); });
        onSubmit(form, function (d) {
          return call('admin.settingSet', { key: form.dataset.key, value: d.value, reason: d.reason }, { write: true }).then(function (res) {
            if (!res.ok) {
              var e = res.errors || {}, box = $('.form-alert', form);
              box.className = 'form-alert alert err'; box.textContent = e.value || e.reason || e.key || res.message || 'Ralat.';
              return;
            }
            toast('Tetapan disimpan: ' + res.key + ' = ' + res.value); go('sa-tetapan');
          });
        });
      });
    });
  };

  PAGES['sa-soon'] = function (m) {
    content('<div class="section empty">' + icon(m ? m.icon : 'sa-dashboard') + '<h2>' + esc(m ? m.label : '') + '</h2><p><span class="badge pri">Akan datang</span></p><p class="muted">Menu ini akan dibina dalam iterasi seterusnya.</p></div>');
  };

  // ============================================================ Iterasi 2
  function download(name, text, mime) {
    var url = URL.createObjectURL(new Blob(['﻿' + text], { type: mime || 'text/csv;charset=utf-8' }));
    var a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { a.remove(); URL.revokeObjectURL(url); }, 1000);
  }
  function readText(file) {
    return new Promise(function (resolve, reject) { var fr = new FileReader(); fr.onload = function () { resolve(String(fr.result)); }; fr.onerror = reject; fr.readAsText(file, 'utf-8'); });
  }
  function parseCsv(text) { // RFC 4180 ringkas (sama seperti Plan.js parseCsv_)
    var rows = [], row = [], f = '', q = false, s = String(text || '').replace(/^﻿/, '');
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      if (q) { if (c === '"') { if (s.charAt(i + 1) === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && s.charAt(i + 1) === '\n') i++; row.push(f); f = ''; if (row.length > 1 || row[0] !== '') rows.push(row); row = []; }
      else f += c;
    }
    if (f !== '' || row.length) { row.push(f); if (row.length > 1 || row[0] !== '') rows.push(row); }
    return rows;
  }
  function setWidths(root) { $all('[data-w]', root).forEach(function (el) { el.style.width = Math.max(0, Math.min(100, Number(el.dataset.w))) + '%'; }); }
  function bindGo(root) { $all('[data-go]', root).forEach(function (b) { b.onclick = function () { go(b.dataset.go); }; }); }
  function lockedPage(m, res) {
    content('<div class="section empty">' + icon('util-kunci') + '<h2>' + esc(m ? m.label : '') + '</h2><p>' + esc(res.message) + '</p>' +
      '<button class="btn primary" data-go="pakej">Lihat Pakej Langganan</button></div>');
    bindGo();
  }

  // ------------------------------------------------------------ Pemilih sekolah (carian di pelayan; atribusi CC BY)
  function schoolPickerHtml(cur, attribution) {
    var chosen = cur ? schoolLabel(cur) : '';
    return '<div class="field schoolpick" id="sp">' +
      '<label for="sp-q">Sekolah</label>' +
      '<input type="hidden" name="schoolId" id="f-schoolId" value="' + esc(cur ? cur.id : '') + '">' +
      '<input type="hidden" name="schoolUnlisted" id="f-schoolUnlisted" value="">' +
      '<div id="sp-chosen" class="sp-chosen' + (cur ? '' : ' hidden') + '"><span id="sp-chosen-t">' + chosen + '</span> <button type="button" class="linkbtn" id="sp-change">Tukar</button></div>' +
      '<div id="sp-search"' + (cur ? ' class="hidden"' : '') + '><input type="text" id="sp-q" autocomplete="off" placeholder="Cari nama atau kod sekolah (minimum 3 aksara)" aria-describedby="sp-att" aria-controls="sp-res">' +
      '<div id="sp-res" class="sp-res" role="list"></div></div>' +
      '<div class="error" id="f-schoolId-err"></div>' +
      '<div id="sp-unl" class="hidden">' + field({ name: 'schoolNameInput', label: 'Nama sekolah (tidak tersenarai)', extra: ' maxlength="200"' }) +
      '<p class="small muted">Cadangan disimpan berstatus <b>Belum disahkan</b> dan disemak oleh Super Admin. Anda boleh terus menggunakan KARIS. Pastikan negeri dipilih.</p></div>' +
      '<p class="small muted att" id="sp-att">' + esc(attribution || '') + '</p></div>';
  }
  function schoolLabel(s) {
    return '<b>' + esc(s.name) + '</b>' + (s.code ? ' <span class="small muted">(' + esc(s.code) + ')</span>' : '') +
      '<span class="small muted"> · ' + esc([s.district, s.stateName || (s.state || '')].filter(Boolean).join(', ')) + '</span>' +
      (s.verification === 'UNVERIFIED' ? ' <span class="badge warn">Belum disahkan</span>' : s.verification === 'REJECTED' ? ' <span class="badge err">Ditolak — sila pilih semula</span>' : '');
  }
  function bindSchoolPicker(o) {
    var q = $('#sp-q'), res = $('#sp-res'), timer = null, seq = 0;
    var stateName = function (c) { var st = (o.states || []).filter(function (x) { return x.code === c; })[0]; return st ? st.name : c; };
    function pick(sc) {
      $('#f-schoolId').value = sc.id; $('#f-schoolUnlisted').value = '';
      $('#sp-chosen-t').innerHTML = schoolLabel(Object.assign({ stateName: stateName(sc.state) }, sc));
      $('#sp-chosen').classList.remove('hidden'); $('#sp-search').classList.add('hidden'); $('#sp-unl').classList.add('hidden');
      res.innerHTML = '';
      if (o.onPick) o.onPick(sc);
    }
    function unlisted() {
      $('#f-schoolId').value = ''; $('#f-schoolUnlisted').value = 'true';
      $('#sp-chosen-t').innerHTML = '<b>Sekolah tidak tersenarai</b>';
      $('#sp-chosen').classList.remove('hidden'); $('#sp-search').classList.add('hidden'); $('#sp-unl').classList.remove('hidden');
      var n = $('#f-schoolNameInput'); if (n) { if (q.value && !n.value) n.value = q.value; n.focus(); }
    }
    $('#sp-change').onclick = function () {
      $('#sp-chosen').classList.add('hidden'); $('#sp-search').classList.remove('hidden'); $('#sp-unl').classList.add('hidden');
      $('#f-schoolUnlisted').value = ''; q.focus();
    };
    function search() {
      var v = q.value.trim(), my = ++seq;
      if (v.length < 3) { res.innerHTML = v ? '<p class="small muted">Taip sekurang-kurangnya 3 aksara.</p>' : ''; return; }
      res.innerHTML = '<p class="small muted">Mencari…</p>';
      call(o.action, { q: v, state: o.getState ? o.getState() : '', level: o.getLevel ? o.getLevel() : '' }).then(function (r) {
        if (my !== seq) return;
        if (!r.ok) { res.innerHTML = '<p class="small error">' + esc(r.message) + '</p>'; return; }
        res.innerHTML = r.results.map(function (s, i) {
          return '<button type="button" class="sp-item" data-i="' + i + '" role="listitem"><b>' + esc(s.name) + '</b><span class="small muted">' + esc([s.code, [s.district, stateName(s.state)].filter(Boolean).join(', '), s.level].filter(Boolean).join(' · ')) + '</span></button>';
        }).join('') + (r.results.length ? '' : '<p class="small muted">Tiada padanan' + (o.getState && o.getState() ? ' dalam negeri dipilih' : '') + '.</p>') +
          '<button type="button" class="sp-item sp-unl" id="sp-unl-btn" role="listitem"><b>Sekolah tidak tersenarai</b><span class="small muted">Masukkan nama sekolah secara manual (Belum disahkan)</span></button>';
        $all('.sp-item[data-i]', res).forEach(function (b) { b.onclick = function () { pick(r.results[Number(b.dataset.i)]); }; });
        $('#sp-unl-btn').onclick = unlisted;
      }).catch(function () {});
    }
    q.oninput = function () { clearTimeout(timer); timer = setTimeout(search, 350); };
    q.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); search(); } };
  }
  function schoolPayload(d) { d.schoolUnlisted = d.schoolUnlisted === 'true'; if (!d.schoolUnlisted) delete d.schoolNameInput; return d; }

  // ------------------------------------------------------------ Katalog Senarai Amalan (susun atur seperti modul)
  var CAT = { level: '', stage: '', grade: 0, codes: load('karis.codes') !== '0' };
  PAGES.katalog = function (m) {
    call('catalog.load', { level: CAT.level || undefined }).then(function (r) {
      if (!r.ok) return r.code === 'ENTITLEMENT' ? lockedPage(m, r) : errorBox(r);
      CAT.level = r.level;
      if (!r.stages.some(function (s) { return s.code === CAT.stage; })) { CAT.stage = r.stages[0].code; CAT.grade = 0; }
      content('<div class="section noprint"><div class="toolbar">' +
        '<select id="cat-level" aria-label="Tahap persekolahan"><option value="SR"' + (r.level === 'SR' ? ' selected' : '') + '>Sekolah Rendah</option><option value="SM"' + (r.level === 'SM' ? ' selected' : '') + '>Sekolah Menengah</option></select>' +
        '<select id="cat-stage" aria-label="Tahap">' + r.stages.map(function (s) { return '<option value="' + s.code + '"' + (s.code === CAT.stage ? ' selected' : '') + '>' + esc(s.label) + ' (' + s.code + ')</option>'; }).join('') + '</select>' +
        '<select id="cat-grade" aria-label="Paparan tahun/tingkatan"></select>' +
        '<label class="toggle"><input type="checkbox" id="cat-codes"' + (CAT.codes ? ' checked' : '') + '> Papar kod amalan</label>' +
        '<button class="btn sm" id="cat-print">Cetak</button></div>' +
        '<p class="small muted">Teks verbatim Modul Bimbingan Guru Program Pembentukan Karakter KP2027 (' + (r.level === 'SM' ? 'MBG-SM h. 10–19' : 'MBG-SR h. 10–25') + '), katalog versi ' + esc(r.version) + '. Baca sahaja.</p></div>' +
        '<div id="cat-body"></div>');
      var stage = r.stages.filter(function (s) { return s.code === CAT.stage; })[0];
      $('#cat-grade').innerHTML = '<option value="0">Semua ' + (r.level === 'SM' ? 'tingkatan' : 'tahun') + ' dalam ' + esc(stage.label) + '</option>' +
        stage.grades.map(function (g) { return '<option value="' + g + '"' + (g === CAT.grade ? ' selected' : '') + '>' + (r.level === 'SM' ? 'Tingkatan ' : 'Tahun ') + g + ' sahaja</option>'; }).join('');
      var draw = function () { $('#cat-body').innerHTML = catalogTables(r, stage, CAT.grade, CAT.codes); };
      draw();
      $('#cat-level').onchange = function (e) { CAT.level = e.target.value; CAT.stage = ''; go('katalog'); };
      $('#cat-stage').onchange = function (e) { CAT.stage = e.target.value; CAT.grade = 0; go('katalog'); };
      $('#cat-grade').onchange = function (e) { CAT.grade = Number(e.target.value); draw(); };
      $('#cat-codes').onchange = function (e) { CAT.codes = e.target.checked; store('karis.codes', CAT.codes ? '1' : '0'); draw(); };
      $('#cat-print').onclick = function () { window.print(); };
    });
  };
  /** Satu jadual bagi setiap elemen; sel elemen dan nilai bergabung (rowspan); lajur ikut tahun dalam tahap. */
  function catalogTables(cat, stage, onlyGrade, codes) {
    var grades = onlyGrade ? [onlyGrade] : stage.grades;
    var unit = cat.level === 'SM' ? 'TINGKATAN ' : 'TAHUN ';
    var title = 'SENARAI AMALAN PEMBENTUKAN KARAKTER ' + (cat.level === 'SM' ? 'SEKOLAH MENENGAH' : 'SEKOLAH RENDAH') + ' — ' + stage.label.toUpperCase();
    return cat.elements.map(function (el) {
      var vals = cat.values.filter(function (v) { return v.element === el.code; });
      var head = '<thead><tr><th rowspan="3" class="c-el">ELEMEN TERAS KARAKTER</th><th rowspan="3" class="c-val">NILAI</th><th colspan="' + (grades.length * 3) + '" class="c-stage">' + esc(stage.label.toUpperCase()) + ' (' + stage.code + ')</th></tr>' +
        '<tr><th colspan="' + (grades.length * 3) + '" class="c-stage2">SENARAI AMALAN</th></tr><tr>' +
        grades.map(function (g, i) { return '<th colspan="3" class="c-yr y' + ((stage.grades.indexOf(g)) + 1) + '">' + unit + g + '</th>'; }).join('') + '</tr></thead>';
      var body = vals.map(function (v, vi) {
        var cells = grades.map(function (g) {
          var ps = cat.practices.filter(function (p) { return p.value === v.id && p.grade === g; }).sort(function (a, b) { return a.seq - b.seq; });
          return ps.map(function (p) { return '<td class="c-pr y' + (stage.grades.indexOf(g) + 1) + '">' + (codes ? '<span class="pcode">(' + esc(p.code) + ')</span>' : '') + esc(p.text) + '</td>'; }).join('');
        }).join('');
        return '<tr>' + (vi === 0 ? '<th rowspan="' + vals.length + '" class="c-el">(' + esc(el.code) + ')<br>' + esc(el.name) + '</th>' : '') +
          '<th class="c-val">(' + esc(v.id.slice(2)) + ')<br>' + esc(v.name) + '</th>' + cells + '</tr>';
      }).join('');
      return '<section class="section cat-sheet"><h2 class="cat-title">' + esc(title) + '</h2><div class="tablewrap"><table class="cat">' + head + '<tbody>' + body + '</tbody></table></div></section>';
    }).join('');
  }

  // ------------------------------------------------------------ Rancangan Tahunan (templat GBK slaid 12; 48 baris)
  var RT = { d: null, items: [], dirty: false, sel: {}, tab: 'E1', codes: true, grade: 0 };
  var ETARGET = { E1: 12, E2: 9, E3: 12, E4: 9 };
  window.addEventListener('beforeunload', function (e) { if (S.route === 'rancangan-tahunan' && RT.dirty) { e.preventDefault(); e.returnValue = ''; } });
  PAGES['rancangan-tahunan'] = function (m) { RT.m = m; rtLoad({}); };
  function rtLoad(o) {
    var y = S.years ? S.years.selected : 0;
    call('plan.load', { year: y, grade: o.grade || RT.grade || 0, planId: o.planId || '' }).then(function (r) {
      if (!r.ok) return r.code === 'ENTITLEMENT' ? lockedPage(RT.m, r) : errorBox(r);
      RT.d = r; RT.grade = r.grade; RT.dirty = false; RT.sel = {};
      RT.items = r.items.map(function (it) { return { month: it.month, week: it.week, code: it.code, budget: it.budget === '' ? '' : String(it.budget), source: it.source }; });
      RT.codes = r.plan ? r.plan.showCodes : true;
      RT.P = {}; r.catalog.practices.forEach(function (p) { RT.P[p.code] = p; });
      RT.E = {}; r.catalog.elements.forEach(function (e) { RT.E[e.code] = e.name; });
      RT.V = {}; r.catalog.values.forEach(function (v) { RT.V[v.id] = v.name; });
      rtRender();
    });
  }
  function rtCoverage() {
    var placed = {}, by = { E1: 0, E2: 0, E3: 0, E4: 0 }, n = 0, missing = [];
    RT.items.forEach(function (it) { placed[it.code] = (placed[it.code] || 0) + 1; });
    RT.d.catalog.practices.forEach(function (p) { if (placed[p.code]) { n++; by[p.element]++; } else missing.push(p); });
    return { placed: placed, by: by, n: n, total: RT.d.catalog.practices.length, missing: missing };
  }
  var PST = { DRAFT: ['Draf', 'warn'], FINAL: ['Muktamad', 'ok'], SUPERSEDED: ['Diganti', ''] };
  var PSRC = { OWN: 'Sendiri', COPY_PREVIOUS_YEAR: 'Salinan', IMPORT_FILE: 'Import' };
  function rtEditable() { return !!(RT.d && RT.d.editable); }
  function rtRender() {
    var d = RT.d, p = d.plan, ed = rtEditable();
    var ro = d.readOnly ? '<span class="badge">Tahun lepas — baca sahaja (boleh dicetak)</span>' : '';
    var st = p ? (PST[p.status] || [p.status, '']) : null;
    content('<div class="section rt-head noprint"><div class="toolbar">' +
      '<select id="rt-grade" aria-label="Tahun/tingkatan">' + d.grades.map(function (g) {
        return '<option value="' + g.grade + '"' + (g.grade === d.grade ? ' selected' : '') + '>' + esc(g.label) + (g.plan ? ' — ' + (PST[g.plan.status] || [''])[0] + ' v' + g.plan.versionNo + ' · ' + g.plan.coverage + '/42' : ' — belum ada') + '</option>';
      }).join('') + '</select>' +
      (d.versions.length ? '<select id="rt-ver" aria-label="Versi">' + d.versions.map(function (v) {
        return '<option value="' + esc(v.id) + '"' + (p && v.id === p.id ? ' selected' : '') + '>Versi ' + v.versionNo + ' · ' + (PST[v.status] || [v.status])[0] + '</option>';
      }).join('') + '</select>' : '') +
      (st ? '<span class="badge ' + st[1] + '">' + st[0] + '</span>' : '') + ro +
      (p ? '<span class="small muted">' + esc(PSRC[p.source] || p.source) + (p.sourceRef ? ': ' + esc(p.sourceRef) : '') + (p.importFileName ? ': ' + esc(p.importFileName) : '') + '</span>' : '') +
      '<span class="flex1"></span><span id="rt-dirty" class="badge warn hidden">Perubahan belum disimpan</span></div>' +
      '<div class="toolbar rt-actions">' +
      (ed ? '<button class="btn primary sm" id="rt-save">Simpan</button><button class="btn sm" id="rt-final">Muktamadkan</button>' : '') +
      (!d.readOnly && p && p.status === 'FINAL' && d.isLatest ? '<button class="btn sm" id="rt-newver">Cipta versi baharu untuk disunting</button>' : '') +
      (!d.readOnly && !p ? '<button class="btn primary sm" id="rt-create">Mula rancangan ' + esc(d.gradeLabel) + ' ' + d.year + '</button>' : '') +
      (!d.readOnly && d.previous && (!p || ed) ? '<button class="btn sm" id="rt-copy">Salin rancangan ' + d.previous.year + '</button>' : '') +
      (!d.readOnly && (!p || ed || (p.status === 'FINAL' && d.isLatest)) ? '<button class="btn sm" id="rt-import">Import CSV</button>' : '') +
      (p && d.canExport ? '<button class="btn sm" id="rt-csv">Eksport CSV</button><button class="btn sm" id="rt-print">Cetak / PDF</button>' : '') +
      '<label class="toggle"><input type="checkbox" id="rt-codes"' + (RT.codes ? ' checked' : '') + '> Papar kod amalan</label>' +
      '</div></div>' +
      '<div class="section rt-cov noprint" id="rt-cov"></div>' +
      (p ? '<div class="rt-body"><div class="section rt-left" id="rt-left"></div><div class="section rt-right"><div class="rt-hint small muted" id="rt-hint"></div><div class="tablewrap"><table class="rt-grid" id="rt-grid"></table></div></div></div>'
        : '<div class="section empty">' + icon('menu-rpt') + '<h2>Tiada rancangan ' + esc(d.gradeLabel) + ' ' + d.year + '</h2><p class="muted">Rancangan ditetapkan secara manual mengikut templat penataran (Simulasi Peranan GBK, slaid 12): 12 bulan × Minggu 1–4.</p></div>'));
    rtRenderCov();
    if (p) { rtRenderLeft(); rtRenderGrid(); }
    rtBind();
  }
  function rtMarkDirty() { RT.dirty = true; var b = $('#rt-dirty'); if (b) b.classList.remove('hidden'); rtRenderCov(); }
  function rtRenderCov() {
    var box = $('#rt-cov'); if (!box) return;
    var c = rtCoverage(), pct = c.total ? Math.round(c.n * 100 / c.total) : 0;
    box.innerHTML = '<div class="cov-top"><div><span class="small muted">Liputan amalan</span><div class="kpi">' + c.n + '/' + c.total + '</div></div>' +
      '<div class="cov-els">' + ['E1', 'E2', 'E3', 'E4'].map(function (e) {
        var ok = c.by[e] === ETARGET[e];
        return '<div class="cov-el"><span class="small"><b>' + e + '</b> ' + esc(RT.E[e] || '') + '</span><span class="badge ' + (ok ? 'ok' : 'warn') + '">' + c.by[e] + '/' + ETARGET[e] + '</span>' +
          '<div class="bar"><span class="bar-f" data-w="' + Math.round(c.by[e] * 100 / ETARGET[e]) + '"></span></div></div>';
      }).join('') + '</div></div><div class="bar big"><span class="bar-f" data-w="' + pct + '"></span></div>' +
      (c.missing.length ? '<details class="cov-miss"><summary><span class="badge warn">Amaran</span> ' + c.missing.length + ' amalan belum dirancang. Setiap amalan perlu dirancang sekurang-kurangnya sekali setahun (Simulasi Peranan GBK, SLOT3 slaid 8).</summary><ul>' +
        c.missing.map(function (p) { return '<li>' + (RT.codes ? '<span class="pcode">(' + esc(p.code) + ')</span> ' : '') + esc(p.text) + '</li>'; }).join('') + '</ul></details>'
        : (c.total ? '<p class="small ok-t">Semua ' + c.total + ' amalan telah dirancang.</p>' : ''));
    setWidths(box);
  }
  function rtRenderLeft() {
    var box = $('#rt-left'); if (!box) return;
    var c = rtCoverage(), ed = rtEditable();
    var vals = RT.d.catalog.values.filter(function (v) { return v.element === RT.tab; });
    box.innerHTML = '<div class="tabs" role="tablist">' + ['E1', 'E2', 'E3', 'E4'].map(function (e) {
      return '<button class="tab' + (e === RT.tab ? ' on' : '') + '" role="tab" aria-selected="' + (e === RT.tab) + '" data-tab="' + e + '">' + e + ' ' + esc(RT.E[e] || '') + ' <span class="small">' + c.by[e] + '/' + ETARGET[e] + '</span></button>';
    }).join('') + '</div>' +
      (ed ? '<p class="small muted">Tandakan amalan, kemudian tekan <b>Letak</b> pada baris Bulan/Minggu. Satu amalan boleh diletakkan pada lebih daripada satu baris.</p>' : '') +
      vals.map(function (v) {
        var ps = RT.d.catalog.practices.filter(function (p) { return p.value === v.id; });
        return '<div class="vgrp"><h3>(' + esc(v.id.slice(2)) + ') ' + esc(v.name) + '</h3>' + ps.map(function (p) {
          var n = c.placed[p.code] || 0;
          return '<label class="pr' + (n ? '' : ' unplanned') + '">' + (ed ? '<input type="checkbox" data-sel="' + esc(p.code) + '"' + (RT.sel[p.code] ? ' checked' : '') + '>' : '') +
            '<span class="pr-t">' + (RT.codes ? '<span class="pcode">(' + esc(p.code) + ')</span> ' : '') + esc(p.text) + '</span>' +
            '<span class="badge ' + (n ? 'ok' : 'warn') + '">' + (n ? n + ' baris' : 'Belum') + '</span></label>';
        }).join('') + '</div>';
      }).join('');
    $all('[data-tab]', box).forEach(function (b) { b.onclick = function () { RT.tab = b.dataset.tab; rtRenderLeft(); }; });
    $all('[data-sel]', box).forEach(function (cb) { cb.onchange = function () { if (cb.checked) RT.sel[cb.dataset.sel] = true; else delete RT.sel[cb.dataset.sel]; rtHint(); }; });
    rtHint();
  }
  function rtHint() {
    var h = $('#rt-hint'); if (!h) return;
    var n = Object.keys(RT.sel).length;
    h.innerHTML = rtEditable() ? (n ? '<b>' + n + ' amalan dipilih.</b> Tekan <b>Letak</b> pada baris. <button class="linkbtn" id="rt-clear">Kosongkan pilihan</button>' : 'Pilih amalan di panel kiri untuk diletakkan.') : '';
    var cl = $('#rt-clear'); if (cl) cl.onclick = function () { RT.sel = {}; rtRenderLeft(); };
    $all('.rt-grid [data-place]').forEach(function (b) { b.disabled = !n; });
  }
  function rtRenderGrid() {
    var t = $('#rt-grid'); if (!t) return;
    var ed = rtEditable(), months = RT.d.months, html = '<thead><tr><th>Bulan</th><th>Minggu</th><th>Elemen teras · Nilai · Senarai amalan</th><th>Anggaran (RM)</th>' + (ed ? '<th></th>' : '') + '</tr></thead><tbody>';
    for (var m = 1; m <= 12; m++) for (var w = 1; w <= RT.d.weeksPerMonth; w++) {
      var cell = [];
      RT.items.forEach(function (it, i) { if (it.month === m && it.week === w) cell.push(i); });
      html += '<tr class="' + (w === RT.d.weeksPerMonth ? 'mend' : '') + '">' + (w === 1 ? '<th rowspan="' + RT.d.weeksPerMonth + '" class="rt-month">' + esc(months[m - 1]) + '</th>' : '') +
        '<td class="rt-wk">' + w + '</td><td class="rt-cell">' + cell.map(function (i) {
          var it = RT.items[i], p = RT.P[it.code] || {};
          return '<div class="chip ' + esc((p.element || '').toLowerCase()) + '"><div class="chip-t">' + (RT.codes ? '<span class="pcode">(' + esc(it.code) + ')</span> ' : '') + esc(p.text || it.code) + '</div>' +
            '<div class="chip-sub small">' + esc(RT.E[p.element] || '') + ' · ' + esc(RT.V[p.value] || '') + '</div>' +
            (ed ? '<button type="button" class="chip-x" data-rm="' + i + '" aria-label="Buang amalan ' + esc(it.code) + ' daripada ' + esc(months[m - 1]) + ' minggu ' + w + '">×</button>' : '') + '</div>';
        }).join('') + '</td><td class="rt-rm">' + cell.map(function (i) {
          var it = RT.items[i];
          return ed ? '<input type="text" inputmode="decimal" class="rm-in" data-budget="' + i + '" value="' + esc(it.budget) + '" aria-label="Anggaran RM ' + esc(it.code) + '" placeholder="0.00">'
            : '<div class="rm-v">' + (it.budget !== '' && it.budget !== undefined ? Number(it.budget).toFixed(2) : '') + '</div>';
        }).join('') + '</td>' +
        (ed ? '<td class="rt-act"><button type="button" class="btn sm" data-place="' + m + '|' + w + '" aria-label="Letak amalan dipilih pada ' + esc(months[m - 1]) + ' minggu ' + w + '">Letak</button></td>' : '') + '</tr>';
    }
    t.innerHTML = html + '</tbody>';
    $all('[data-rm]', t).forEach(function (b) { b.onclick = function () { RT.items.splice(Number(b.dataset.rm), 1); rtMarkDirty(); rtRenderGrid(); rtRenderLeft(); }; });
    $all('[data-budget]', t).forEach(function (inp) {
      inp.oninput = function () {
        var v = inp.value.trim(); RT.items[Number(inp.dataset.budget)].budget = v;
        inp.setAttribute('aria-invalid', v && !/^\d{1,7}(\.\d{1,2})?$/.test(v) ? 'true' : 'false'); rtMarkDirty();
      };
    });
    $all('[data-place]', t).forEach(function (b) {
      b.onclick = function () {
        var mw = b.dataset.place.split('|').map(Number), added = 0, full = false;
        Object.keys(RT.sel).forEach(function (code) {
          if (RT.items.some(function (it) { return it.month === mw[0] && it.week === mw[1] && it.code === code; })) return;
          if (RT.items.filter(function (it) { return it.month === mw[0] && it.week === mw[1]; }).length >= 6) { full = true; return; }
          RT.items.push({ month: mw[0], week: mw[1], code: code, budget: '', source: 'TEACHER' }); added++;
        });
        if (full) toast('Maksimum 6 amalan bagi satu minggu.');
        if (!added) return full ? null : toast('Amalan dipilih sudah ada pada baris ini.');
        RT.items.sort(function (a, c) { return a.month - c.month || a.week - c.week; });
        rtMarkDirty(); rtRenderGrid(); rtRenderLeft();
      };
    });
    rtHint();
  }
  function rtConfirmLeave() { return !RT.dirty || window.confirm('Perubahan belum disimpan akan hilang. Teruskan?'); }
  function rtBind() {
    var d = RT.d, p = d.plan;
    var g = $('#rt-grade'); if (g) g.onchange = function () { if (!rtConfirmLeave()) { g.value = d.grade; return; } rtLoad({ grade: Number(g.value) }); };
    var v = $('#rt-ver'); if (v) v.onchange = function () { if (!rtConfirmLeave()) { v.value = p.id; return; } rtLoad({ grade: d.grade, planId: v.value }); };
    var cd = $('#rt-codes'); if (cd) cd.onchange = function () { RT.codes = cd.checked; if (rtEditable()) rtMarkDirty(); else rtRenderCov(); rtRenderLeft(); rtRenderGrid(); };
    var sv = $('#rt-save'); if (sv) sv.onclick = function () { busy(sv, true, 'Menyimpan…'); rtSave().then(function () { busy(sv, false); }); };
    var fi = $('#rt-final'); if (fi) fi.onclick = rtFinalize;
    var nv = $('#rt-newver'); if (nv) nv.onclick = function () {
      busy(nv, true); call('plan.newVersion', { year: d.year, planId: p.id, baseVersion: p.version }, { write: true }).then(function (r) {
        busy(nv, false); if (!r.ok) return toast(r.message || 'Ralat.'); toast('Versi ' + r.versionNo + ' (Draf) dicipta.'); rtLoad({ grade: d.grade });
      });
    };
    var cr = $('#rt-create'); if (cr) cr.onclick = function () {
      busy(cr, true); call('plan.create', { year: d.year, grade: d.grade }, { write: true }).then(function (r) {
        busy(cr, false); if (!r.ok) return toast(r.message || 'Ralat.'); rtLoad({ grade: d.grade });
      });
    };
    var cp = $('#rt-copy'); if (cp) cp.onclick = function () {
      var go2 = function () {
        busy(cp, true); return call('plan.copyPrevious', { year: d.year, grade: d.grade, replace: !!p, baseVersion: p ? p.version : undefined }, { write: true }).then(function (r) {
          busy(cp, false); if (!r.ok) return toast(r.message || 'Ralat.');
          toast(r.copied + ' item disalin' + (r.unmapped.length ? '; ' + r.unmapped.length + ' tidak dapat dipetakan: ' + r.unmapped.join(', ') : '.')); rtLoad({ grade: d.grade });
        });
      };
      if (!p) return go2();
      openModal('<h2>Salin rancangan ' + d.previous.year + '</h2><p>Semua item dalam Draf semasa akan <b>diganti</b> dengan item rancangan ' + esc(d.gradeLabel) + ' ' + d.previous.year + ' (versi ' + d.previous.versionNo + ').</p>' +
        '<div class="modal-actions"><button class="btn" id="mclose">Batal</button><button class="btn primary" id="mok">Ganti semua item</button></div>');
      $('#mclose').onclick = closeModal; $('#mok').onclick = function () { closeModal(); go2(); };
    };
    var im = $('#rt-import'); if (im) im.onclick = rtImport;
    var cs = $('#rt-csv'); if (cs) cs.onclick = function () {
      call('plan.exportCsv', { year: d.year, planId: p.id }).then(function (r) { if (!r.ok) return toast(r.message || 'Ralat.'); download(r.fileName, r.csv); });
    };
    var pr = $('#rt-print'); if (pr) pr.onclick = function () {
      if (RT.dirty) return toast('Simpan perubahan dahulu sebelum mencetak.');
      busy(pr, true); call('plan.print', { year: d.year, planId: p.id }).then(function (r) { busy(pr, false); if (!r.ok) return toast(r.message || 'Ralat.'); printPlan(r, RT.codes); });
    };
  }
  function rtSave() {
    var d = RT.d, p = d.plan;
    var bad = RT.items.filter(function (it) { return it.budget && !/^\d{1,7}(\.\d{1,2})?$/.test(String(it.budget).trim()); });
    if (bad.length) { toast('Anggaran RM tidak sah pada ' + bad.length + ' item (nombor ≥ 0, 2 tempat perpuluhan).'); return Promise.resolve(false); }
    return call('plan.save', { year: d.year, planId: p.id, baseVersion: p.version, showCodes: RT.codes,
      items: RT.items.map(function (it) { return { month: it.month, week: it.week, code: it.code, budget: it.budget, source: it.source }; }) }, { write: true }).then(function (r) {
      if (!r.ok) { toast(r.code === 'CONFLICT' ? 'Rancangan telah dikemas kini di sesi lain. Muat semula halaman.' : (r.message || 'Ralat.')); return false; }
      p.version = r.version; RT.dirty = false; var b = $('#rt-dirty'); if (b) b.classList.add('hidden');
      toast('Disimpan. Liputan ' + r.coverage.count + '/' + r.coverage.total + '.'); return true;
    });
  }
  function rtFinalize() {
    var c = rtCoverage();
    openModal('<h2>Muktamadkan rancangan</h2>' + (c.n < c.total ? '<div class="alert warn">' + (c.total - c.n) + ' amalan belum dirancang (liputan ' + c.n + '/' + c.total + ').</div>' : '<div class="alert ok">Liputan lengkap ' + c.n + '/' + c.total + '.</div>') +
      '<p>Rancangan Muktamad tidak boleh disunting. Pindaan selepas ini dibuat dalam versi baharu.</p>' +
      '<div class="modal-actions"><button class="btn" id="mclose">Batal</button><button class="btn primary" id="mok">Simpan dan muktamadkan</button></div>');
    $('#mclose').onclick = closeModal;
    $('#mok').onclick = function () {
      busy($('#mok'), true);
      (RT.dirty ? rtSave() : Promise.resolve(true)).then(function (ok) {
        if (!ok) { closeModal(); return; }
        return call('plan.finalize', { year: RT.d.year, planId: RT.d.plan.id, baseVersion: RT.d.plan.version }, { write: true }).then(function (r) {
          closeModal(); if (!r.ok) return toast(r.message || 'Ralat.'); toast('Rancangan dimuktamadkan.'); rtLoad({ grade: RT.d.grade });
        });
      });
    };
  }
  function rtTemplateCsv() {
    var d = RT.d, ex = d.catalog.practices.slice(0, 3);
    var lines = ['FormatVersion,SchoolLevel,Grade,PlanYear,Month,WeekInMonth,PracticeCode,BudgetMYR'];
    ex.forEach(function (p, i) { lines.push(['KARIS-RTH-1', d.level, d.grade, d.year, i + 1, 1, p.code, ''].join(',')); });
    return lines.join('\r\n') + '\r\n';
  }
  function rtImport() {
    var d = RT.d, p = d.plan;
    openModal('<h2>Import CSV (format KARIS-RTH-1)</h2><p class="small muted">Lajur: FormatVersion, SchoolLevel, Grade, PlanYear, Month (1–12 atau nama bulan), WeekInMonth (1–4), PracticeCode, BudgetMYR (pilihan). ' +
      'Fail eksport KARIS boleh diimport semula. XLSX belum disokong. Saiz maksimum 1 MB.</p>' +
      '<div class="field"><label for="imf">Fail CSV</label><input type="file" id="imf" accept=".csv,text/csv"></div>' +
      (p && p.status === 'DRAFT' ? field({ name: 'mode', label: 'Cara import ke Draf sedia ada', type: 'select', value: 'replace', options: [{ value: 'replace', label: 'Ganti semua item' }, { value: 'fillEmpty', label: 'Tambah ke minggu kosong sahaja' }] }) : '') +
      (p && p.status === 'FINAL' ? '<div class="alert info">Rancangan Muktamad tidak diubah: import mencipta versi Draf baharu.</div>' : '') +
      '<div id="impres"></div><div class="modal-actions"><button class="btn sm" id="imtpl">Muat turun templat</button><span class="flex1"></span><button class="btn" id="mclose">Batal</button>' +
      '<button class="btn" id="imprev">Pratonton</button><button class="btn primary" id="imok" disabled>Sahkan import</button></div>', true);
    var text = '', fname = '';
    $('#mclose').onclick = closeModal;
    $('#imtpl').onclick = function () { download('templat-KARIS-RTH-1-' + d.level + d.grade + '.csv', rtTemplateCsv()); };
    $('#imprev').onclick = function () {
      var f = $('#imf').files[0];
      if (!f) return toast('Pilih fail CSV.');
      if (f.size > 1024 * 1024) return toast('Saiz fail melebihi 1 MB.');
      busy($('#imprev'), true);
      readText(f).then(function (t) {
        text = t; fname = f.name;
        return call('plan.import', { year: d.year, grade: d.grade, csv: text, fileName: fname, commit: false });
      }).then(function (r) {
        busy($('#imprev'), false);
        var box = $('#impres');
        if (!r.ok) { box.innerHTML = '<div class="alert err">' + esc((r.errors && (r.errors.file || r.errors.grade)) || r.message) + '</div>'; $('#imok').disabled = true; return; }
        var s = r.summary, rej = r.rows.filter(function (x) { return !x.ok || x.warning; });
        box.innerHTML = '<div class="alert ' + (s.rowsRejected ? 'warn' : 'ok') + '">Dibaca ' + s.rowsRead + ' · diterima ' + s.rowsImported + ' · ditolak ' + s.rowsRejected + '. Baris yang ditolak tidak diimport.</div>' +
          (rej.length ? '<div class="tablewrap"><table><thead><tr><th>Baris</th><th>Kod</th><th>Bulan</th><th>Minggu</th><th>Sebab / amaran</th></tr></thead><tbody>' + rej.map(function (x) {
            return '<tr><td>' + x.line + '</td><td>' + esc(x.code) + '</td><td>' + esc(x.month) + '</td><td>' + esc(x.week) + '</td><td>' + (x.ok ? '<span class="badge warn">Amaran</span> ' + esc(x.warning) : '<span class="badge err">Ditolak</span> ' + esc(x.reason)) + '</td></tr>';
          }).join('') + '</tbody></table></div>' : '');
        $('#imok').disabled = !s.rowsImported;
      });
    };
    $('#imok').onclick = function () {
      if (RT.dirty && !window.confirm('Perubahan belum disimpan akan hilang. Teruskan import?')) return;
      busy($('#imok'), true);
      var mode = $('#f-mode') ? $('#f-mode').value : 'replace';
      call('plan.import', { year: d.year, grade: d.grade, csv: text, fileName: fname, commit: true, mode: mode, baseVersion: p ? p.version : undefined }, { write: true }).then(function (r) {
        busy($('#imok'), false);
        if (!r.ok) { $('#impres').innerHTML = '<div class="alert err">' + esc((r.errors && r.errors.file) || r.message) + '</div>'; return; }
        closeModal(); toast('Import selesai: ' + r.summary.rowsImported + ' item.'); rtLoad({ grade: d.grade });
      });
    };
  }

  /** Cetakan: TEPAT templat GBK slaid 12 — 48 baris; tiada tarikh, tiada Minggu 5, tiada "Cuti". A4 landskap (css @page). */
  function printPlan(r, codes) {
    var P = {}, E = {}, V = {};
    r.catalog.practices.forEach(function (p) { P[p.code] = p; });
    r.catalog.elements.forEach(function (e) { E[e.code] = e.name; });
    r.catalog.values.forEach(function (v) { V[v.id] = v.name; });
    var h = r.header, rows = '';
    for (var m = 1; m <= 12; m++) for (var w = 1; w <= r.weeksPerMonth; w++) {
      var its = r.items.filter(function (it) { return it.month === m && it.week === w; });
      var col = function (fn) { return its.map(function (it) { return '<div class="pl">' + fn(it, P[it.code] || {}) + '</div>'; }).join(''); };
      rows += '<tr' + (w === 1 ? ' class="mstart"' : '') + '>' + (w === 1 ? '<td rowspan="' + r.weeksPerMonth + '" class="p-mon">' + esc(r.months[m - 1].toUpperCase()) + '</td>' : '') +
        '<td class="p-wk">' + w + '</td>' +
        '<td>' + col(function (it, p) { return esc(E[p.element] || ''); }) + '</td>' +
        '<td>' + col(function (it, p) { return esc(V[p.value] || ''); }) + '</td>' +
        '<td>' + col(function (it, p) { return (codes ? '(' + esc(it.code) + ') ' : '') + esc(p.text || it.code); }) + '</td>' +
        '<td class="p-rm">' + col(function (it) { return it.budget !== '' && it.budget !== undefined ? Number(it.budget).toFixed(2) : ''; }) + '</td></tr>';
    }
    var root = $('#print-root');
    if (!root) { root = document.createElement('div'); root.id = 'print-root'; document.body.appendChild(root); }
    root.innerHTML = '<table class="ptable"><thead><tr class="p-title"><th colspan="6">RANCANGAN TAHUNAN PROGRAM PEMBENTUKAN KARAKTER</th></tr><tr class="p-head"><th colspan="6">' + esc(h.schoolName) + ' · ' + esc(h.gradeLabel) + ' · ' + h.year + '</th></tr>' +
      '<tr class="p-cols"><th class="p-mon">BULAN</th><th class="p-wk">MINGGU</th><th>ELEMEN TERAS</th><th>NILAI</th><th>SENARAI AMALAN</th><th class="p-rm">ANGGARAN PERUNTUKAN (RM)</th></tr></thead>' +
      '<tbody>' + rows + '</tbody><tfoot><tr><td colspan="6" class="p-foot"><img src="' + ASSET + 'karis-logo-utama.svg" alt="KARIS" width="14" height="14"> KARIS · Berdasarkan templat penataran (Simulasi Peranan GBK, slaid 12)</td></tr></tfoot></table>';
    document.body.classList.add('printing');
    var done = function () { document.body.classList.remove('printing'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(function () { window.print(); }, 50);
  }

  // ------------------------------------------------------------ Super Admin: Senarai Sekolah (tab Tetapan Sistem)
  function saSettingsTabs(active) {
    return '<div class="tabs page-tabs noprint" role="tablist"><button class="tab' + (active === 'sa-tetapan' ? ' on' : '') + '" data-go="sa-tetapan" role="tab">Tetapan</button>' +
      '<button class="tab' + (active === 'sa-sekolah' ? ' on' : '') + '" data-go="sa-sekolah" role="tab">Senarai Sekolah</button></div>';
  }
  var SCH = { q: '', state: '', level: '', status: 'ACTIVE', page: 1 };
  var SCH_ST = { ACTIVE: 'Aktif (disahkan)', UNVERIFIED: 'Belum disahkan', MERGED: 'Digabung', INACTIVE: 'Tidak aktif / ditolak' };
  var STATE_OPTS = [['JHR', 'Johor'], ['KDH', 'Kedah'], ['KTN', 'Kelantan'], ['MLK', 'Melaka'], ['NSN', 'Negeri Sembilan'], ['PHG', 'Pahang'], ['PRK', 'Perak'], ['PLS', 'Perlis'],
    ['PNG', 'Pulau Pinang'], ['SBH', 'Sabah'], ['SWK', 'Sarawak'], ['SGR', 'Selangor'], ['TRG', 'Terengganu'], ['KUL', 'W.P. Kuala Lumpur'], ['LBN', 'W.P. Labuan'], ['PJY', 'W.P. Putrajaya']];
  PAGES['sa-sekolah'] = function () {
    call('admin.schools', SCH).then(function (r) {
      if (!r.ok) return errorBox(r);
      var pages = Math.max(1, Math.ceil(r.total / r.pageSize));
      content(saSettingsTabs('sa-sekolah') + '<div class="section"><form class="toolbar" id="schf">' +
        '<input type="text" name="q" placeholder="Cari nama atau kod (minimum 3 aksara)" aria-label="Cari sekolah" value="' + esc(SCH.q) + '">' +
        '<select name="state" aria-label="Negeri"><option value="">Semua negeri</option>' + STATE_OPTS.map(function (s) { return '<option value="' + s[0] + '"' + (s[0] === SCH.state ? ' selected' : '') + '>' + s[1] + '</option>'; }).join('') + '</select>' +
        '<select name="level" aria-label="Tahap"><option value="">SR & SM</option><option value="SR"' + (SCH.level === 'SR' ? ' selected' : '') + '>SR</option><option value="SM"' + (SCH.level === 'SM' ? ' selected' : '') + '>SM</option></select>' +
        '<select name="status" aria-label="Status">' + Object.keys(SCH_ST).map(function (k) { return '<option value="' + k + '"' + (k === SCH.status ? ' selected' : '') + '>' + SCH_ST[k] + '</option>'; }).join('') + '</select>' +
        '<button class="btn" type="submit">Tapis</button><button class="btn" type="button" id="sch-add">+ Tambah</button><button class="btn" type="button" id="sch-imp">Import CSV KPM</button></form>' +
        '<p class="small muted">' + r.indexCount + ' sekolah aktif boleh dipilih. ' + esc(r.attribution) + '</p>' +
        '<div class="tablewrap"><table><thead><tr><th>Kod</th><th>Nama sekolah</th><th>Negeri</th><th>Daerah</th><th>Tahap</th><th>Jenis</th><th>Status</th><th></th></tr></thead><tbody>' +
        (r.rows.length ? r.rows.map(function (s, i) {
          return '<tr><td>' + esc(s.code || '—') + '</td><td>' + esc(s.name) + (s.suggestedBy ? '<br><span class="small muted">Cadangan guru</span>' : '') + '</td><td>' + esc(s.state) + '</td><td>' + esc(s.district || '—') + '</td><td>' + esc(s.level) + '</td><td>' + esc(s.category || '—') + '</td>' +
            '<td><span class="badge ' + (s.verification === 'UNVERIFIED' ? 'warn' : s.active ? 'ok' : 'err') + '">' + esc(s.verification === 'UNVERIFIED' ? 'Belum disahkan' : s.mergedInto ? 'Digabung' : s.active ? 'Aktif' : (s.verification === 'REJECTED' ? 'Ditolak' : 'Tidak aktif')) + '</span></td>' +
            '<td><div class="actions">' + (s.verification === 'UNVERIFIED' ? '<button class="btn sm" data-ver="' + i + '">Sahkan/Tolak</button>' : '') +
            (!s.mergedInto ? '<button class="btn sm" data-edit="' + i + '">Ubah</button><button class="btn sm" data-merge="' + i + '">Gabung ke…</button>' : '') + '</div></td></tr>';
        }).join('') : '<tr><td colspan="8" class="empty">' + (SCH.status === 'ACTIVE' && !SCH.q && !SCH.state ? 'Tapis mengikut negeri atau cari nama/kod.' : 'Tiada sekolah dijumpai.') + '</td></tr>') +
        '</tbody></table></div><div class="pager"><span class="small muted">' + r.total + ' sekolah · halaman ' + r.page + '/' + pages + '</span>' +
        '<button class="btn sm" id="sprev"' + (r.page <= 1 ? ' disabled' : '') + '>Sebelum</button><button class="btn sm" id="snext"' + (r.page >= pages ? ' disabled' : '') + '>Seterusnya</button></div></div>');
      bindGo();
      $('#schf').onsubmit = function (e) { e.preventDefault(); var f = e.target; SCH = { q: f.q.value, state: f.state.value, level: f.level.value, status: f.status.value, page: 1 }; go('sa-sekolah'); };
      $('#sprev').onclick = function () { SCH.page--; go('sa-sekolah'); };
      $('#snext').onclick = function () { SCH.page++; go('sa-sekolah'); };
      $('#sch-add').onclick = function () { schoolForm(null); };
      $('#sch-imp').onclick = schoolImportModal;
      $all('[data-edit]').forEach(function (b) { b.onclick = function () { schoolForm(r.rows[Number(b.dataset.edit)]); }; });
      $all('[data-ver]').forEach(function (b) { b.onclick = function () { schoolVerifyModal(r.rows[Number(b.dataset.ver)]); }; });
      $all('[data-merge]').forEach(function (b) { b.onclick = function () { schoolMergeModal(r.rows[Number(b.dataset.merge)]); }; });
    });
  };
  function schoolFields(s) {
    return '<div class="grid2">' + field({ name: 'name', label: 'Nama sekolah', value: s ? s.name : '' }) + field({ name: 'code', label: 'Kod sekolah KPM', value: s ? s.code : '', hint: 'Contoh ABA0001 (pilihan bagi cadangan)' }) +
      field({ name: 'level', label: 'Tahap', type: 'select', value: s ? s.level : '', placeholder: 'Pilih', options: [{ value: 'SR', label: 'SR' }, { value: 'SM', label: 'SM' }, { value: 'SR_SM', label: 'SR & SM' }] }) +
      field({ name: 'state', label: 'Negeri', type: 'select', value: s ? s.state : '', placeholder: 'Pilih', options: STATE_OPTS.map(function (x) { return { value: x[0], label: x[1] }; }) }) +
      field({ name: 'district', label: 'Daerah / PPD', value: s ? s.district : '' }) + field({ name: 'category', label: 'Jenis/label (contoh SK, SJKC, SMK)', value: s ? s.category : '' }) + '</div>';
  }
  function schoolForm(s) {
    var load2 = s && s.id ? call('admin.schoolGet', { id: s.id }) : Promise.resolve({ ok: true, school: null });
    load2.then(function (g) {
      if (!g.ok) return toast(g.message);
      var sc = g.school;
      openModal('<h2>' + (sc ? 'Ubah sekolah' : 'Tambah sekolah') + '</h2>' + (sc ? '<p class="small muted">Sumber: ' + esc(sc.source) + ' · ' + sc.teacherCount + ' guru memilih sekolah ini.</p>' : '') +
        '<form id="sf" novalidate><div class="form-alert hidden" role="alert"></div>' + schoolFields(sc) +
        (sc ? '<div class="field check"><input type="checkbox" id="f-isActive" name="isActive"' + (sc.active ? ' checked' : '') + '><label for="f-isActive">Aktif (boleh dipilih guru)</label></div>' : '') +
        field({ name: 'reason', label: 'Sebab (wajib, jejak audit)' }) +
        '<div class="modal-actions"><button type="button" class="btn" id="mclose">Batal</button><button type="submit" class="btn primary">Simpan</button></div></form>', true);
      $('#mclose').onclick = closeModal;
      onSubmit($('#sf'), function (d, form) {
        if (sc) { d.id = sc.id; d.version = sc.version; }
        return call('admin.schoolSave', d, { write: true }).then(function (res) { if (!res.ok) return showErrors(form, res); closeModal(); toast('Sekolah disimpan.'); go('sa-sekolah'); });
      });
    });
  }
  function schoolVerifyModal(s) {
    openModal('<h2>Cadangan guru: ' + esc(s.name) + '</h2><p class="small muted">Semak dengan senarai rasmi. Jika sekolah ini sudah wujud dalam senarai, gunakan <b>Gabung ke…</b> supaya guru dipindahkan ke rekod rasmi.</p>' +
      '<form id="vf" novalidate><div class="form-alert hidden" role="alert"></div>' + schoolFields(s) + field({ name: 'reason', label: 'Sebab (wajib)' }) +
      '<div class="modal-actions"><button type="button" class="btn" id="mclose">Batal</button><button type="button" class="btn danger" id="vrej">Tolak</button><button type="submit" class="btn primary">Sahkan</button></div></form>', true);
    $('#mclose').onclick = closeModal;
    var send = function (decision) {
      var form = $('#vf'), d = formData(form); d.id = s.id; d.version = s.version; d.decision = decision;
      return call('admin.schoolVerify', d, { write: true }).then(function (res) { if (!res.ok) return showErrors(form, res); closeModal(); toast(decision === 'VERIFY' ? 'Disahkan.' : 'Ditolak.'); go('sa-sekolah'); });
    };
    $('#vrej').onclick = function () { send('REJECT'); };
    onSubmit($('#vf'), function () { return send('VERIFY'); });
  }
  function schoolMergeModal(s) {
    openModal('<h2>Gabung "' + esc(s.name) + '" ke…</h2><p class="small muted">Rekod ini menjadi tidak aktif. Guru yang memilihnya dipindahkan ke sekolah sasaran (direkod dalam sejarah profil dan Audit Log).</p>' +
      '<form id="mf" novalidate><div class="form-alert hidden" role="alert"></div><div class="field"><label for="mq">Cari sekolah sasaran</label><input type="text" id="mq" autocomplete="off" placeholder="Nama atau kod"></div>' +
      '<div id="mres" class="sp-res"></div><input type="hidden" name="targetId" id="f-targetId"><div class="error" id="f-targetId-err"></div><p id="mchosen" class="small"></p>' +
      field({ name: 'reason', label: 'Sebab (wajib)' }) +
      '<div class="modal-actions"><button type="button" class="btn" id="mclose">Batal</button><button type="submit" class="btn primary">Gabung</button></div></form>', true);
    $('#mclose').onclick = closeModal;
    var timer;
    $('#mq').oninput = function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        var q = $('#mq').value.trim(); if (q.length < 3) return;
        call('admin.schools', { q: q, status: 'ACTIVE', page: 1 }).then(function (r) {
          if (!r.ok) return;
          $('#mres').innerHTML = r.rows.filter(function (x) { return x.id !== s.id; }).map(function (x) {
            return '<button type="button" class="sp-item" data-id="' + esc(x.id) + '" data-n="' + esc(x.name + ' (' + x.code + ')') + '"><b>' + esc(x.name) + '</b><span class="small muted">' + esc(x.code) + ' · ' + esc(x.district) + ', ' + esc(x.state) + '</span></button>';
          }).join('') || '<p class="small muted">Tiada padanan.</p>';
          $all('#mres .sp-item').forEach(function (b) { b.onclick = function () { $('#f-targetId').value = b.dataset.id; $('#mchosen').textContent = 'Sasaran: ' + b.dataset.n; $('#mres').innerHTML = ''; }; });
        });
      }, 350);
    };
    onSubmit($('#mf'), function (d, form) {
      return call('admin.schoolMerge', { sourceId: s.id, targetId: d.targetId, reason: d.reason, version: s.version }, { write: true }).then(function (res) {
        if (!res.ok) return showErrors(form, res); closeModal(); toast('Digabungkan. ' + res.movedTeachers + ' guru dipindahkan.'); go('sa-sekolah');
      });
    });
  }
  var KPM_STATES = { 'JOHOR': 'JHR', 'KEDAH': 'KDH', 'KELANTAN': 'KTN', 'MELAKA': 'MLK', 'NEGERI SEMBILAN': 'NSN', 'PAHANG': 'PHG', 'PERAK': 'PRK', 'PERLIS': 'PLS', 'PULAU PINANG': 'PNG',
    'SABAH': 'SBH', 'SARAWAK': 'SWK', 'SELANGOR': 'SGR', 'TERENGGANU': 'TRG', 'WILAYAH PERSEKUTUAN KUALA LUMPUR': 'KUL', 'WILAYAH PERSEKUTUAN LABUAN': 'LBN', 'WILAYAH PERSEKUTUAN PUTRAJAYA': 'PJY' };
  function schoolImportModal() {
    openModal('<h2>Import senarai sekolah rasmi (CSV KPM)</h2><p class="small muted">Format set data "Senarai Sekolah Rendah/Menengah KPM" (data.gov.my): lajur NEGERI, PPD, JENIS/LABEL, KODSEKOLAH, NAMASEKOLAH. ' +
      'Kunci padanan: kod sekolah. Rekod sedia ada dikemas kini; rekod baharu ditambah; tiada rekod dipadam. Kelompok 500 baris.</p>' +
      '<form id="sif" novalidate><div class="form-alert hidden" role="alert"></div><div class="grid2">' +
      field({ name: 'level', label: 'Tahap fail', type: 'select', placeholder: 'Pilih', options: [{ value: 'SR', label: 'Sekolah Rendah' }, { value: 'SM', label: 'Sekolah Menengah' }] }) +
      field({ name: 'source', label: 'Sumber (direkod pada setiap baris)', value: 'data.gov.my KPM 2022-06-30 (CC BY)' }) + '</div>' +
      field({ name: 'attribution', label: 'Teks atribusi dipaparkan kepada guru', value: '' }) +
      '<div class="field"><label for="sifile">Fail CSV</label><input type="file" id="sifile" accept=".csv,text/csv"></div>' +
      '<div class="field check"><input type="checkbox" id="f-dry" name="dry" checked><label for="f-dry">Larian kering dahulu (tiada perubahan)</label></div>' +
      '<div id="siprog"></div><div class="modal-actions"><button type="button" class="btn" id="mclose">Tutup</button><button type="submit" class="btn primary">Mula</button></div></form>', true);
    $('#mclose').onclick = closeModal;
    onSubmit($('#sif'), function (d, form) {
      var f = $('#sifile').files[0];
      if (!f || (d.level !== 'SR' && d.level !== 'SM')) return showErrors(form, { ok: false, message: 'Pilih tahap dan fail CSV.' });
      return readText(f).then(function (t) {
        var rows = parseCsv(t), head = rows[0].map(function (h) { return h.trim(); }), out = [], bad = 0;
        rows.slice(1).forEach(function (r) {
          var o = {}; head.forEach(function (h, i) { o[h] = (r[i] || '').trim(); });
          var st = KPM_STATES[String(o.NEGERI || '').toUpperCase()];
          if (!st || !o.KODSEKOLAH || !o.NAMASEKOLAH) { bad++; return; }
          out.push({ code: o.KODSEKOLAH.toUpperCase(), name: o.NAMASEKOLAH.replace(/\s+/g, ' '), level: d.level, state: st, district: String(o.PPD || '').replace(/^PPD\s+/i, ''), category: String(o['JENIS/LABEL'] || '').toUpperCase() });
        });
        var prog = $('#siprog'), tot = { inserted: 0, updated: 0, unchanged: 0, invalid: 0 }, i = 0;
        var next = function () {
          if (i >= out.length) { prog.innerHTML = '<div class="alert ok">' + (d.dry ? 'Larian kering: ' : 'Selesai: ') + 'baharu ' + tot.inserted + ' · dikemas kini ' + tot.updated + ' · tiada perubahan ' + tot.unchanged + ' · tidak sah ' + (tot.invalid + bad) + '</div>'; return; }
          prog.innerHTML = '<p class="small">Memproses ' + Math.min(i + 500, out.length) + '/' + out.length + '…</p>';
          return call('admin.schoolImport', { rows: out.slice(i, i + 500), source: d.source, attribution: d.attribution || undefined, dryRun: !!d.dry, last: i + 500 >= out.length }, { write: true }).then(function (r) {
            if (!r.ok) { prog.innerHTML = '<div class="alert err">' + esc(r.message || 'Ralat.') + '</div>'; return; }
            tot.inserted += r.inserted; tot.updated += r.updated; tot.unchanged += r.unchanged; tot.invalid += r.invalid.length; i += 500; return next();
          });
        };
        return next();
      });
    });
  }

  // ------------------------------------------------------------ Super Admin: Pengurusan Kandungan → Katalog (baca sahaja)
  var SAK = { level: 'SR', stage: '' };
  PAGES['sa-kandungan'] = function () {
    call('admin.catalogStatus', { level: SAK.level }).then(function (r) {
      if (!r.ok) return errorBox(r);
      var c = r.catalog;
      if (!c.stages.some(function (s) { return s.code === SAK.stage; })) SAK.stage = c.stages[0].code;
      var v = r.versionRow || {};
      content('<div class="section"><h2>Katalog Senarai Amalan</h2><p class="small">Versi <b>' + esc(r.version) + '</b> · ' + r.practiceCount + ' amalan · SHA-256 <code>' + esc(String(v.Sha256 || '').slice(0, 16)) + '…</code> · dimuatkan ' + fmtTs(v.LoadedAt) + '</p>' +
        '<p class="small muted">' + esc(v.VerificationNote || '') + '. Tiada borang untuk menyunting teks amalan (keputusan 7.2).</p>' +
        '<div class="tablewrap"><table><thead><tr><th>Tahap</th><th>Tahun/Tingkatan</th><th>Jumlah</th><th>E1</th><th>E2</th><th>E3</th><th>E4</th><th>Validasi</th></tr></thead><tbody>' +
        r.grades.map(function (g) { return '<tr><td>' + g.level + '</td><td>' + g.grade + '</td><td>' + g.total + '</td><td>' + g.E1 + '</td><td>' + g.E2 + '</td><td>' + g.E3 + '</td><td>' + g.E4 + '</td><td><span class="badge ' + (g.ok ? 'ok' : 'err') + '">' + (g.ok ? 'Lulus' : 'Gagal') + '</span></td></tr>'; }).join('') +
        '</tbody></table></div><h3 class="mt12">Pembetulan ejaan (keputusan pemilik)</h3><div class="tablewrap"><table><thead><tr><th>Kod</th><th>Teks KARIS</th><th>Teks asal modul</th></tr></thead><tbody>' +
        r.corrections.map(function (x) { return '<tr><td>' + esc(x.code) + '</td><td>' + esc(x.text) + '</td><td>' + esc(x.source) + '</td></tr>'; }).join('') + '</tbody></table></div></div>' +
        '<div class="section noprint"><div class="toolbar"><select id="sak-level" aria-label="Tahap"><option value="SR"' + (SAK.level === 'SR' ? ' selected' : '') + '>Sekolah Rendah</option><option value="SM"' + (SAK.level === 'SM' ? ' selected' : '') + '>Sekolah Menengah</option></select>' +
        '<select id="sak-stage" aria-label="Tahap">' + c.stages.map(function (s) { return '<option value="' + s.code + '"' + (s.code === SAK.stage ? ' selected' : '') + '>' + esc(s.label) + '</option>'; }).join('') + '</select></div></div>' +
        catalogTables(c, c.stages.filter(function (s) { return s.code === SAK.stage; })[0], 0, true));
      $('#sak-level').onchange = function (e) { SAK.level = e.target.value; SAK.stage = ''; go('sa-kandungan'); };
      $('#sak-stage').onchange = function (e) { SAK.stage = e.target.value; go('sa-kandungan'); };
    });
  };

  // ------------------------------------------------------------ Modal
  function openModal(html, wide) {
    var root = $('#modal-root');
    root.innerHTML = '<div class="modal-bg"><div class="modal' + (wide ? ' wide' : '') + '" role="dialog" aria-modal="true">' + html + '</div></div>';
    var first = $('.modal input, .modal button', root); if (first) first.focus();
  }
  function closeModal() { $('#modal-root').innerHTML = ''; }
  function reasonModal(title, submit) {
    openModal('<h2>' + esc(title) + '</h2><form id="rf" novalidate><div class="form-alert hidden" role="alert"></div>' + field({ name: 'reason', label: 'Sebab (wajib, direkod dalam audit)' }) +
      '<div class="modal-actions"><button type="button" class="btn" id="rcancel">Batal</button><button type="submit" class="btn primary">Sahkan</button></div></form>');
    $('#rcancel').onclick = closeModal;
    onSubmit($('#rf'), function (d, form) {
      return submit(d.reason).then(function (res) { if (res && !res.ok) showErrors(form, res); else if ($('#rf')) closeModal(); });
    });
  }

  // ------------------------------------------------------------ PWA: pemasangan, luar talian, service worker
  var deferredInstall = null;
  function bindInstall() {
    var b = $('#install-btn'); if (!b) return;
    b.onclick = function () {
      if (!deferredInstall) return;
      deferredInstall.prompt();
      deferredInstall.userChoice.then(function () { deferredInstall = null; $all('#install-btn, #install-wrap').forEach(function (x) { x.classList.add('hidden'); }); });
    };
  }
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); deferredInstall = e; window.__karisInstallable = true; // dibaca oleh semakan QA (kriteria pemasangan Chrome)
    $all('#install-btn, #install-wrap').forEach(function (x) { x.classList.remove('hidden'); });
  });
  window.addEventListener('appinstalled', function () { deferredInstall = null; toast('KARIS telah dipasang.'); });
  function netBanner() { var o = $('#offline'); if (o) o.classList.toggle('hidden', navigator.onLine !== false); }
  window.addEventListener('online', netBanner); window.addEventListener('offline', netBanner); netBanner();
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js', { scope: './' }).catch(function () { /* PWA tanpa SW tetap berfungsi dalam talian */ }); });
  }
  if (CFG.ENV !== 'PROD') { var rb = $('#env-ribbon'); rb.textContent = CFG.ENV + ' · data rekaan'; rb.classList.remove('hidden'); }

  // ------------------------------------------------------------ Mula
  var saved = load('karis.t');
  if (saved) startSession(saved); else renderLogin();
})();
