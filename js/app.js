/* Gastos Hormiga · arranque: rutas, período global, tema, atajos y modo sin conexión. */
(function (root) {
  'use strict';
  const GH = root.GH;
  const U = GH.util, S = GH.store, M = GH.metrics;
  const h = U.h;

  const ROUTES = ['resumen', 'registrar', 'hoja', 'analisis', 'ajustes'];
  const PERIOD_ROUTES = new Set(['resumen', 'hoja', 'analisis']);
  const inited = new Set();

  let route = null;
  let pendingOpts = null;
  let today = U.todayISO();
  const period = { type: S.ui.periodoTipo, anchor: today, start: null, end: null };

  function weekStart() { return S.state.ajustes.inicioSemana; }

  function currentPeriod() {
    return M.makePeriod(period.type, period.anchor, {
      today: today, weekStart: weekStart(), gastos: S.state.gastos, start: period.start, end: period.end
    });
  }

  const app = {
    get today() { return today; },
    get weekStart() { return weekStart(); },
    get route() { return route; },
    period: currentPeriod,
    setPeriod: function (patch) {
      Object.assign(period, patch);
      if (patch.type) S.setUI({ periodoTipo: patch.type });
      if (period.type === 'rango' && (!period.start || !period.end)) {
        const p = M.makePeriod('mes', period.anchor, { today: today });
        period.start = p.start;
        period.end = U.minISO(p.end, U.maxISO(p.start, today));
      }
      renderPeriodBar();
      renderView();
    },
    goto: function (r, opts) {
      pendingOpts = opts || null;
      if (route === r) renderView();
      else location.hash = '#/' + r;
    },
    refresh: function () { renderView(); }
  };
  GH.app = app;

  /* ---------- Barra de período ---------- */

  function renderPeriodBar() {
    const p = currentPeriod();
    const seg = document.getElementById('period-types');
    if (!seg.children.length) {
      M.PERIOD_TYPES.forEach(function (t) {
        seg.appendChild(h('button', {
          type: 'button', role: 'radio', 'data-ptype': t.id, text: t.nombre,
          onclick: function () { app.setPeriod({ type: t.id }); }
        }));
      });
    }
    Array.prototype.forEach.call(seg.children, function (b) {
      const on = b.getAttribute('data-ptype') === p.type;
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
    document.getElementById('period-label').textContent = p.label;
    const nav = document.querySelectorAll('[data-pnav="-1"], [data-pnav="1"]');
    nav.forEach(function (b) { b.disabled = p.type === 'todo'; });
    const next = document.querySelector('[data-pnav="1"]');
    if (p.type !== 'todo' && p.end >= today && p.type !== 'rango') next.disabled = true;
    const range = document.getElementById('period-range');
    range.hidden = p.type !== 'rango';
    if (p.type === 'rango') {
      document.getElementById('range-start').value = p.start;
      document.getElementById('range-end').value = p.end;
    }
  }

  function initPeriodBar() {
    document.getElementById('periodbar').addEventListener('click', function (e) {
      const b = e.target.closest('[data-pnav]');
      if (!b || b.disabled) return;
      const dir = +b.getAttribute('data-pnav');
      const p = currentPeriod();
      if (dir === 0) {
        if (p.type === 'rango') app.setPeriod({ anchor: today, start: U.addDays(today, -(p.days - 1)), end: today });
        else app.setPeriod({ anchor: today });
        return;
      }
      app.setPeriod(M.shiftAnchor(p, dir));
    });
    const seg = document.getElementById('period-types');
    seg.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const ids = M.PERIOD_TYPES.map(function (t) { return t.id; });
      const i = ids.indexOf(period.type);
      const n = ids[(i + (e.key === 'ArrowRight' ? 1 : ids.length - 1)) % ids.length];
      app.setPeriod({ type: n });
      const btn = seg.querySelector('[data-ptype="' + n + '"]');
      if (btn) btn.focus();
      e.preventDefault();
    });
    const jump = document.getElementById('period-jump');
    document.getElementById('period-label').addEventListener('click', function () {
      jump.value = period.anchor;
      try {
        if (jump.showPicker) jump.showPicker();
        else { jump.focus(); jump.click(); }
      } catch (err) { jump.focus(); jump.click(); }
    });
    jump.addEventListener('change', function () {
      if (!U.isISODate(jump.value)) return;
      if (period.type === 'todo' || period.type === 'rango') app.setPeriod({ type: 'dia', anchor: jump.value });
      else app.setPeriod({ anchor: jump.value });
    });
    ['range-start', 'range-end'].forEach(function (id) {
      document.getElementById(id).addEventListener('change', function () {
        const a = document.getElementById('range-start').value;
        const b = document.getElementById('range-end').value;
        if (U.isISODate(a) && U.isISODate(b)) app.setPeriod({ start: a, end: b, anchor: b });
      });
    });
  }

  /* ---------- Rutas ---------- */

  function parseRoute() {
    const r = (location.hash || '').replace(/^#\/?/, '').split(/[?/]/)[0];
    return ROUTES.indexOf(r) >= 0 ? r : 'resumen';
  }

  function onRoute() {
    const next = parseRoute();
    const changed = next !== route;
    route = next;
    document.querySelectorAll('.view').forEach(function (v) { v.hidden = v.getAttribute('data-view') !== route; });
    document.querySelectorAll('.nav a').forEach(function (a) {
      if (a.getAttribute('data-route') === route) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    document.getElementById('periodbar').hidden = !PERIOD_ROUTES.has(route);
    if (changed) {
      GH.charts.destroyAll();
      root.scrollTo(0, 0);
    }
    const titles = { resumen: 'Resumen', registrar: 'Registrar gasto', hoja: 'Hoja de gastos', analisis: 'Análisis', ajustes: 'Ajustes' };
    document.title = titles[route] + ' · Gastos Hormiga';
    renderView(changed);
  }

  function renderView(entering) {
    const v = GH.views[route];
    if (!v) return;
    if (!inited.has(route) && v.init) { v.init(app); inited.add(route); }
    const opts = pendingOpts;
    pendingOpts = null;
    try {
      v.render(app, Object.assign({ entering: !!entering }, opts || {}));
    } catch (e) {
      console.error(e);
      GH.ui.toast('Algo falló al dibujar esta sección. Recarga la página.', { tone: 'bad', icon: 'alert' });
    }
  }

  /* ---------- Tema ---------- */

  function systemDark() { return root.matchMedia && root.matchMedia('(prefers-color-scheme: dark)').matches; }

  function applyTheme() {
    const t = S.state.ajustes.tema;
    if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
    else document.documentElement.removeAttribute('data-theme');
    const dark = t === 'dark' || (t === 'auto' && systemDark());
    document.querySelectorAll('meta[name="theme-color"]').forEach(function (m) { m.setAttribute('content', dark ? '#0b0b0b' : '#f9f9f9'); });
  }

  function toggleTheme() {
    const t = S.state.ajustes.tema;
    const dark = t === 'dark' || (t === 'auto' && systemDark());
    S.setAjustes({ tema: dark ? 'light' : 'dark' });
  }

  /* ---------- Acciones globales ---------- */

  function onAction(e) {
    const t = e.target.closest('[data-action]');
    if (t) {
      const a = t.getAttribute('data-action');
      if (a === 'export') GH.ui.openExport();
      else if (a === 'demo') loadDemo();
      return;
    }
    const tog = e.target.closest('[data-toggle-table]');
    if (tog) {
      const card = tog.closest('.card');
      const box = card.querySelector('.table-box');
      const viz = card.querySelector('.chart-box, .chart-html');
      const on = tog.getAttribute('aria-pressed') !== 'true';
      tog.setAttribute('aria-pressed', on ? 'true' : 'false');
      tog.textContent = on ? 'Ver gráfica' : 'Ver tabla';
      if (box) box.hidden = !on;
      if (viz) viz.hidden = on;
    }
  }

  function loadDemo() {
    const n = S.loadDemo(today);
    app.setPeriod({ type: 'mes', anchor: today });
    GH.ui.toast('Cargué ' + n + ' gastos de ejemplo. Puedes quitarlos en Ajustes.', {
      tone: 'good', icon: 'check',
      action: { label: 'Quitar', run: function () { S.removeDemo(); } }
    });
    if (route !== 'resumen') app.goto('resumen');
  }

  function checkToday() {
    const t = U.todayISO();
    if (t === today) return;
    const followed = period.anchor === today;
    today = t;
    if (followed) period.anchor = t;
    renderPeriodBar();
    renderView();
  }

  function initKeyboard() {
    document.addEventListener('keydown', function (e) {
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'select' || tag === 'textarea' || e.target.isContentEditable) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('dialog[open]')) return;
      if (e.key === 'n' || e.key === 'N' || e.key === '+') {
        if (route === 'hoja') return;
        e.preventDefault();
        app.goto('registrar', { focus: true });
      }
    });
  }

  function init() {
    U.setCurrency(S.state.ajustes.moneda);
    applyTheme();
    GH.ui.init();
    initPeriodBar();
    initKeyboard();
    renderPeriodBar();
    document.addEventListener('click', onAction);
    document.getElementById('btn-theme').addEventListener('click', toggleTheme);
    root.addEventListener('hashchange', onRoute);
    if (root.matchMedia) {
      const mq = root.matchMedia('(prefers-color-scheme: dark)');
      const onScheme = function () { if (S.state.ajustes.tema === 'auto') { applyTheme(); renderView(); } };
      if (mq.addEventListener) mq.addEventListener('change', onScheme); else if (mq.addListener) mq.addListener(onScheme);
    }
    let lastTema = S.state.ajustes.tema;
    S.subscribe(function (reason) {
      if (reason === 'error') {
        const info = S.storageInfo();
        GH.ui.toast('No se pudo guardar: ' + (info.lastError && /quota/i.test(String(info.lastError)) ? 'el navegador se quedó sin espacio.' : 'el navegador no permite guardar datos.') + ' Descarga un respaldo.', { tone: 'bad', icon: 'alert', duration: 9000 });
        return;
      }
      U.setCurrency(S.state.ajustes.moneda);
      if (S.state.ajustes.tema !== lastTema) {
        lastTema = S.state.ajustes.tema;
        applyTheme();
        GH.charts.destroyAll();
      }
      GH.ui.refreshNotas();
      renderPeriodBar();
      renderView();
    });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) checkToday(); });
    setInterval(checkToday, 60 * 1000);
    let resizeT = null;
    root.addEventListener('resize', function () {
      clearTimeout(resizeT);
      resizeT = setTimeout(function () { GH.charts.hideTip(); }, 100);
    });
    if (!S.storageInfo().available) {
      GH.ui.toast('Este navegador no permite guardar datos (¿modo incógnito?). Lo que registres se perderá al cerrar.', { tone: 'bad', icon: 'alert', duration: 10000 });
    }
    if (!location.hash) history.replaceState(null, '', '#/resumen');
    onRoute();
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      root.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () { /* sin modo offline */ });
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(typeof globalThis !== 'undefined' ? globalThis : this);
