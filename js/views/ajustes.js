/* Gastos Hormiga · vista Ajustes: moneda, semana, tema, presupuesto, categorías y datos. */
(function (root) {
  'use strict';
  const GH = root.GH;
  const U = GH.util, S = GH.store, M = GH.metrics;
  const h = U.h;
  GH.views = GH.views || {};

  const $ = function (id) { return document.getElementById(id); };

  function setIfIdle(el, value) { if (document.activeElement !== el) el.value = value; }

  function renderGeneral() {
    const a = S.state.ajustes;
    setIfIdle($('set-moneda'), a.moneda);
    $('set-semana').value = String(a.inicioSemana);
    $('set-tema').value = a.tema;
    setIfIdle($('set-presupuesto'), a.presupuestoMensual > 0 ? U.fmtNum(a.presupuestoMensual, 2).replace(/,/g, '') : '');
    $('set-presupuesto-eq').textContent = a.presupuestoMensual > 0
      ? '≈ ' + U.fmtMoney(a.presupuestoMensual / M.DAYS_PER_MONTH) + ' por día · ' + U.fmtMoney(a.presupuestoMensual / M.DAYS_PER_MONTH * 7) + ' por semana · ' + U.fmtMoney(a.presupuestoMensual * 12) + ' al año'
      : 'Sin presupuesto.';
  }

  /* Filas de categorías con actualización por clave para no perder el foco al escribir. */
  function renderCats() {
    const box = $('cat-edit');
    const counts = new Map();
    S.state.gastos.forEach(function (g) { counts.set(g.categoria, (counts.get(g.categoria) || 0) + 1); });
    const ids = S.state.categorias.map(function (c) { return c.id; }).join('|');
    if (box.getAttribute('data-ids') !== ids) {
      box.setAttribute('data-ids', ids);
      U.clear(box);
      box.appendChild(h('div', { class: 'cat-edit-row cat-edit-head', 'aria-hidden': 'true' },
        h('span', { text: 'Emoji' }), h('span', { text: 'Nombre' }), h('span', { text: 'Límite al mes' }), h('span')));
      S.state.categorias.forEach(function (c) {
        const row = h('div', { class: 'cat-edit-row', 'data-id': c.id },
          h('input', { type: 'text', class: 'emoji-in', maxlength: '8', 'aria-label': 'Emoji de ' + c.nombre, 'data-f': 'emoji' }),
          h('input', { type: 'text', maxlength: '40', 'aria-label': 'Nombre de la categoría', 'data-f': 'nombre' }),
          h('input', { type: 'text', inputmode: 'decimal', placeholder: 'Sin límite', 'aria-label': 'Límite mensual de ' + c.nombre, 'data-f': 'limite' }),
          c.id === 'otros'
            ? h('span', { title: '«Otros» no se puede borrar' })
            : h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': 'Borrar categoría ' + c.nombre, title: 'Borrar', 'data-del': c.id }, U.svgIcon('trash', 18)));
        box.appendChild(row);
      });
    }
    S.state.categorias.forEach(function (c) {
      const row = box.querySelector('[data-id="' + (root.CSS && CSS.escape ? CSS.escape(c.id) : c.id) + '"]');
      if (!row) return;
      setIfIdle(row.querySelector('[data-f="emoji"]'), c.emoji);
      setIfIdle(row.querySelector('[data-f="nombre"]'), c.nombre);
      setIfIdle(row.querySelector('[data-f="limite"]'), c.limite > 0 ? U.fmtNum(c.limite, 2).replace(/,/g, '') : '');
      const del = row.querySelector('[data-del]');
      if (del) del.setAttribute('data-count', String(counts.get(c.id) || 0));
    });
  }

  function renderData() {
    const st = S.state;
    const box = $('data-stats');
    U.clear(box);
    const b = M.bounds(st.gastos);
    const info = S.storageInfo();
    const stat = function (label, value) { box.appendChild(h('div', { class: 'sim-stat' }, h('span', { text: label }), h('strong', { text: value }))); };
    stat('Gastos guardados', String(st.gastos.length));
    stat('Desde', b ? U.fmtDateMedium(b.min) : '—');
    stat('Espacio usado', (info.bytes / 1024).toFixed(info.bytes > 102400 ? 0 : 1) + ' KB');
    const warn = $('backup-warning');
    U.clear(warn);
    const real = st.gastos.length - S.demoCount();
    const last = st.ajustes.ultimoBackup;
    const days = last ? Math.floor((Date.now() - last) / 86400000) : null;
    if (real >= 10 && (days == null || days >= 14)) {
      warn.appendChild(h('div', { class: 'backup-warning', role: 'note' }, U.svgIcon('alert', 18),
        h('span', { text: days == null
          ? 'Aún no descargas ningún respaldo. Si borras los datos del navegador o cambias de celular, perderías tus ' + real + ' gastos.'
          : 'Tu último respaldo fue hace ' + days + ' días. Descarga uno nuevo para no perder lo reciente.' })));
    } else if (last) {
      warn.appendChild(h('p', { class: 'muted', style: { marginBottom: '12px', fontSize: '14px' }, text: 'Último respaldo: ' + U.fmtDateMedium(U.toISO(new Date(last))) + '.' }));
    }
    $('btn-demo-remove').disabled = S.demoCount() === 0;
    $('btn-demo-remove').textContent = S.demoCount() ? 'Quitar datos de ejemplo (' + S.demoCount() + ')' : 'Quitar datos de ejemplo';
  }

  GH.views.ajustes = {
    init: function () {
      $('set-moneda').addEventListener('change', function (e) {
        const v = e.target.value.trim();
        S.setAjustes({ moneda: v || 'S/' });
      });
      $('set-semana').addEventListener('change', function (e) { S.setAjustes({ inicioSemana: +e.target.value }); });
      $('set-tema').addEventListener('change', function (e) { S.setAjustes({ tema: e.target.value }); });
      $('set-presupuesto').addEventListener('change', function (e) {
        const raw = e.target.value.trim();
        const v = raw ? U.parseAmount(raw) : 0;
        if (!isFinite(v) || v < 0) { GH.ui.toast('Escribe un monto válido (o déjalo vacío).', { tone: 'bad', icon: 'alert' }); return; }
        S.setAjustes({ presupuestoMensual: v, presupuestoDemo: false });
        GH.ui.toast(v ? 'Presupuesto guardado: ' + U.fmtMoney(v) + ' al mes.' : 'Presupuesto quitado.', { tone: 'good', icon: 'check' });
      });
      const box = $('cat-edit');
      box.addEventListener('change', function (e) {
        const input = e.target.closest('input[data-f]');
        if (!input) return;
        const id = input.closest('[data-id]').getAttribute('data-id');
        const f = input.getAttribute('data-f');
        const patch = {};
        if (f === 'limite') {
          const raw = input.value.trim();
          const v = raw ? U.parseAmount(raw) : 0;
          if (!isFinite(v) || v < 0) { GH.ui.toast('Límite no válido.', { tone: 'bad', icon: 'alert' }); return; }
          patch.limite = v;
        } else if (f === 'nombre') {
          if (!input.value.trim()) { GH.ui.toast('La categoría necesita un nombre.', { tone: 'bad', icon: 'alert' }); input.value = S.cat(id).nombre; return; }
          patch.nombre = input.value;
        } else {
          patch.emoji = input.value.trim() || '🏷️';
        }
        S.updateCategoria(id, patch);
      });
      box.addEventListener('click', async function (e) {
        const b = e.target.closest('[data-del]');
        if (!b) return;
        const id = b.getAttribute('data-del');
        const c = S.cat(id);
        const n = +b.getAttribute('data-count') || 0;
        const ok = n === 0 || await GH.ui.confirm({
          title: '¿Borrar «' + c.nombre + '»?',
          text: 'Sus ' + n + (n === 1 ? ' gasto pasará' : ' gastos pasarán') + ' a «Otros». Puedes deshacerlo justo después.',
          ok: 'Borrar', danger: true
        });
        if (!ok) return;
        S.deleteCategoria(id);
        GH.ui.undoToast('Categoría «' + c.nombre + '» borrada.');
      });
      $('cat-add').addEventListener('click', function () {
        const c = S.addCategoria({ nombre: 'Nueva categoría', emoji: '🏷️' });
        if (!c) return;
        setTimeout(function () {
          const input = box.querySelector('[data-id="' + c.id + '"] [data-f="nombre"]');
          if (input) { input.focus(); input.select(); }
        }, 0);
      });
      $('btn-backup').addEventListener('click', GH.ui.downloadBackup);
      $('btn-import').addEventListener('click', GH.ui.pickImportFile);
      $('btn-demo-remove').addEventListener('click', function () {
        const n = S.removeDemo();
        if (n) GH.ui.undoToast('Quité ' + n + ' gastos de ejemplo.');
      });
      $('btn-clear').addEventListener('click', async function () {
        if (!S.state.gastos.length) { GH.ui.toast('No hay nada que borrar.', { icon: 'check' }); return; }
        const ok = await GH.ui.confirm({
          title: '¿Borrar todos tus datos?',
          text: 'Se borrarán ' + S.state.gastos.length + ' gastos y tus categorías personalizadas de este navegador. Puedes deshacerlo justo después, pero si cierras la app ya no.',
          ok: 'Sí, borrar todo', danger: true
        });
        if (!ok) return;
        S.clearAll();
        GH.ui.undoToast('Todo borrado.');
      });
    },
    render: function (app, opts) {
      renderGeneral();
      renderCats();
      renderData();
      if (opts && opts.focus === 'presupuesto') {
        setTimeout(function () {
          const el = $('set-presupuesto');
          el.scrollIntoView({ block: 'center' });
          el.focus();
        }, 50);
      }
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
