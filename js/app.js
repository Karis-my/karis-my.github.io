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
        field({ name: 'schoolId', label: 'Sekolah', type: 'select', placeholder: 'Pilih negeri dahulu', options: [], required: true }) +
        field({ name: 'schoolLevel', label: 'Tahap persekolahan', type: 'select', placeholder: 'Pilih', options: [{ value: 'SR', label: 'Sekolah Rendah (SR)' }, { value: 'SM', label: 'Sekolah Menengah (SM)' }], required: true }) +
        field({ name: 'calendarGroup', label: 'Kumpulan takwim', type: 'select', placeholder: 'Pilih', options: [{ value: 'A', label: 'Kumpulan A' }, { value: 'B', label: 'Kumpulan B' }], hint: 'Dicadangkan mengikut negeri; anda boleh menukarnya', required: true }) +
        field({ name: 'password', label: 'Kata laluan', type: 'password', autocomplete: 'new-password', hint: 'Minimum 10 aksara', required: true }) +
        field({ name: 'password2', label: 'Sahkan kata laluan', type: 'password', autocomplete: 'new-password', required: true }) +
        '</div>' +
        '<div class="field"><div class="notice" id="privacy-text">' + esc(f.privacyText) + '</div></div>' +
        '<div class="field check"><input type="checkbox" id="f-privacyAccepted" name="privacyAccepted"><label for="f-privacyAccepted">Saya telah membaca dan bersetuju dengan notis privasi (versi ' + esc(f.privacyVersion) + ').</label></div>' +
        '<div class="error" id="f-privacyAccepted-err"></div>' +
        '<button class="btn primary block" type="submit">Daftar</button></form>' +
        '<div class="auth-links"><button class="linkbtn" id="back">Sudah ada akaun? Log masuk</button></div>', true);
      $('#back').onclick = function () { renderLogin(); };
      var stateSel = $('#f-state'), schoolSel = $('#f-schoolId'), groupSel = $('#f-calendarGroup'), levelSel = $('#f-schoolLevel');
      stateSel.onchange = function () {
        var st = stateSel.value;
        var list = f.schools.filter(function (s) { return s.state === st; });
        schoolSel.innerHTML = '<option value="">' + (list.length ? 'Pilih sekolah' : 'Tiada sekolah dalam senarai') + '</option>' +
          list.map(function (s) { return '<option value="' + esc(s.id) + '">' + esc(s.name) + '</option>'; }).join('');
        for (var g in f.groupDefaults) if (f.groupDefaults[g].indexOf(st) >= 0) groupSel.value = g;
      };
      schoolSel.onchange = function () {
        var sc = f.schools.filter(function (s) { return s.id === schoolSel.value; })[0];
        if (sc && (sc.level === 'SR' || sc.level === 'SM') && !levelSel.value) levelSel.value = sc.level;
      };
      onSubmit($('#reg'), function (d, form) {
        d.privacyAccepted = $('#f-privacyAccepted').checked;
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
  function navRoute(m) { return m.key === 'SA_SETTINGS' ? 'sa-tetapan' : m.route; }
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
      call('year.select', { year: y }, { write: true }).then(function (res) {
        if (!res.ok) { toast(res.message); e.target.value = S.years.selected; return; }
        S.years.selected = y; toast('Tahun ' + y + (res.readOnly ? ' (baca sahaja)' : '') + ' dipilih.');
        if (S.route === 'dashboard') pageDashboard();
      });
    };
  }

  // ------------------------------------------------------------ Penghala halaman
  var PAGES = {};
  function go(route, initial) {
    if (route === 'sa-akan-datang/tetapan') route = 'sa-tetapan'; // NAV DEV lama (Setup sebelum Iterasi 1B)
    S.route = route;
    openDrawer(false);
    renderNav();
    var m = S.nav.concat([HELP_ITEM]).filter(function (x) { return x.route === route || (x.key === 'SA_SETTINGS' && route === 'sa-tetapan'); })[0];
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
        '<div class="card"><h3>' + icon('kumpulan-a-dashboard') + 'Modul</h3><p class="kpi">' + d.modules.open + '</p><p class="small muted">menu dibuka · ' + d.modules.locked + ' berkunci</p></div>' +
        '</div>' +
        '<div class="section"><h2>Akan datang</h2><p class="muted">Rancangan Tahunan, Borang Pelaksanaan Aktiviti, Kalendar Perancangan, Bank Aktiviti dan Bank Lembaran Kerja akan dibina dalam iterasi seterusnya. Sesi hari ini, borang Draf dan liputan amalan akan dipaparkan di sini.</p></div>');
      $all('[data-go]').forEach(function (b) { b.onclick = function () { go(b.dataset.go); }; });
    };
    if (S.dash) { var d = S.dash; S.dash = null; return render(d); }
    call('dashboard.load').then(function (res) { if (!res.ok) return errorBox(res); S.years = res.years; renderYear(); render(res.dashboard); });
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
        field({ name: 'schoolId', label: 'Sekolah', type: 'select', value: p.schoolId, options: [] }) +
        field({ name: 'calendarGroup', label: 'Kumpulan takwim (KP13)', type: 'select', value: p.calendarGroup, options: [{ value: 'A', label: 'Kumpulan A' }, { value: 'B', label: 'Kumpulan B' }] }) +
        '</div><div id="grpwarn"></div><button class="btn primary" type="submit">Simpan</button></form></div>' +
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
      var stSel = $('#f-state'), scSel = $('#f-schoolId'), gSel = $('#f-calendarGroup');
      function fillSchools(keep) {
        var list = f.schools.filter(function (s) { return s.state === stSel.value; });
        scSel.innerHTML = '<option value="">' + (list.length ? 'Pilih sekolah' : 'Tiada sekolah dalam senarai') + '</option>' +
          list.map(function (s) { return '<option value="' + esc(s.id) + '"' + (s.id === keep ? ' selected' : '') + '>' + esc(s.name) + '</option>'; }).join('');
      }
      function warnGroup() {
        var sug = null; for (var g in f.groupDefaults) if (f.groupDefaults[g].indexOf(stSel.value) >= 0) sug = g;
        $('#grpwarn').innerHTML = sug && sug !== gSel.value ? '<div class="alert warn">Negeri ini lazimnya Kumpulan ' + sug + '. Pilihan anda tetap boleh disimpan.</div>' : '';
      }
      fillSchools(p.schoolId); warnGroup();
      stSel.onchange = function () { fillSchools(''); warnGroup(); };
      gSel.onchange = warnGroup;
      onSubmit($('#prof'), function (d, form) {
        d.version = version;
        return call('profile.save', d, { write: true }).then(function (r) {
          if (!r.ok) return showErrors(form, r);
          version = r.version; toast('Profil disimpan.' + (r.warning ? ' ' + r.warning : ''));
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
      content('<div class="section"><h2>' + esc(s.name) + '</h2><table><tbody>' +
        '<tr><th>Tahap</th><td>' + esc(s.level) + '</td></tr><tr><th>Negeri</th><td>' + esc(s.state) + '</td></tr>' +
        '<tr><th>Daerah</th><td>' + esc(s.district || '-') + '</td></tr>' + (s.code ? '<tr><th>Kod sekolah</th><td>' + esc(s.code) + '</td></tr>' : '') +
        '</tbody></table><p class="small muted mt12">Tukar sekolah melalui Profil Guru. Pertukaran direkodkan tanpa memadam sejarah (FR-AKN-05).</p></div>' +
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
      content('<div class="section"><h2>Had global</h2><p class="small muted">URL API adalah awam. Had ini melindungi kuota e-mel dan mengekang pendaftaran berlebihan. ' +
        'Kod log masuk Super Admin tidak tertakluk kepada had e-mel. Setiap perubahan direkod dalam Audit Log.</p>' +
        r.settings.map(function (x) {
          return '<form class="setting-row" data-key="' + esc(x.key) + '" novalidate><div><div class="form-alert hidden" role="alert"></div>' +
            '<b>' + esc(x.label) + '</b><div class="small muted">' + esc(x.key) + ' · lalai ' + x.dflt + ' · digunakan jam ini: ' + x.usedThisHour + '</div>' +
            '<div class="grid2">' + field({ name: 'value', label: 'Nilai sejam (' + x.min + '–' + x.max + ')', type: 'number', value: x.value, extra: ' min="' + x.min + '" max="' + x.max + '" step="1"' }) +
            field({ name: 'reason', label: 'Sebab (wajib, jejak audit)' }) + '</div></div>' +
            '<div><button class="btn primary" type="submit">Simpan</button></div></form>';
        }).join('') + '</div>');
      $all('form.setting-row').forEach(function (form) {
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
