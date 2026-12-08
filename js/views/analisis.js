/* Gastos Hormiga · vista Análisis: tabla dinámica, comparación por categoría, simulador y calculadora. */
(function (root) {
  'use strict';
  const GH = root.GH;
  const U = GH.util, S = GH.store, M = GH.metrics, CH = GH.charts;
  const h = U.h;
  GH.views = GH.views || {};

  const $ = function (id) { return document.getElementById(id); };
  let app = null;

  function options(select, list, value) {
    U.clear(select);
    list.forEach(function (o) { select.appendChild(h('option', { value: o.id, text: o.nombre })); });
    select.value = value;
  }

  /* ---------- Tabla dinámica ---------- */

  function fmtCell(v, format) {
    if (v == null) return '—';
    if (format === 'pct') return U.fmtPct(v, 1);
    if (format === 'count') return String(v);
    return U.fmtMoney(v);
  }

  function renderPivot() {
    const cfg = Object.assign({}, S.ui.pivot);
    if (cfg.columnas === cfg.filas) cfg.columnas = 'ninguna';
    const pctAllowed = cfg.valor === 'suma' || cfg.valor === 'conteo';
    $('pv-mostrar').disabled = !pctAllowed;
    if (!pctAllowed) $('pv-mostrar').value = 'valor';
    const p = app.period();
    const list = M.filterRange(S.state.gastos, p.start, p.end);
    const box = $('pivot');
    U.clear(box);
    if (!list.length) {
      box.appendChild(h('p', { class: 'empty-small', text: 'No hay gastos en ' + p.label + '. Cambia el período arriba.' }));
      return;
    }
    const pv = M.pivot(list, cfg, GH.ui.pivotContext(p));
    const rowName = (M.PIVOT_DIMS.find(function (d) { return d.id === cfg.filas; }) || {}).nombre;
    const valueName = (M.PIVOT_VALUES.find(function (v) { return v.id === cfg.valor; }) || {}).nombre;
    const table = h('table', { class: 'data-table' });
    table.appendChild(h('caption', { class: 'sr-only', text: 'Tabla dinámica: ' + GH.ui.pivotDescription(cfg) }));
    const head = h('tr', null, h('th', { scope: 'col', text: rowName }));
    if (pv.single) head.appendChild(h('th', { scope: 'col', class: 'num', text: valueName }));
    else {
      pv.cols.forEach(function (c) { head.appendChild(h('th', { scope: 'col', class: 'num', text: c.label })); });
      head.appendChild(h('th', { scope: 'col', class: 'num', text: 'Total' }));
    }
    table.appendChild(h('thead', null, head));
    const tbody = h('tbody');
    const heat = function (v) {
      if (v == null || !(v > 0) || !(pv.maxCell > 0)) return null;
      const pct = Math.round(6 + 46 * (v / pv.maxCell));
      return 'color-mix(in srgb, var(--data) ' + pct + '%, transparent)';
    };
    pv.rows.forEach(function (r) {
      const tr = h('tr', null, h('th', { scope: 'row', text: r.label }));
      r.cells.forEach(function (v) {
        const bg = heat(v);
        tr.appendChild(h('td', { class: 'num' + (bg ? ' heat' : ' zero'), style: bg ? { background: bg } : null, text: fmtCell(v, pv.format) }));
      });
      if (!pv.single) tr.appendChild(h('td', { class: 'num', style: { fontWeight: '600' }, text: fmtCell(r.total, pv.format) }));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    const foot = h('tr', null, h('th', { scope: 'row', text: 'Total' }));
    if (pv.single) foot.appendChild(h('td', { class: 'num', text: fmtCell(pv.grand, pv.format) }));
    else {
      pv.colTotals.forEach(function (v) { foot.appendChild(h('td', { class: 'num', text: fmtCell(v, pv.format) })); });
      foot.appendChild(h('td', { class: 'num', text: fmtCell(pv.grand, pv.format) }));
    }
    table.appendChild(h('tfoot', null, foot));
    box.appendChild(table);
  }

  /* ---------- Comparación ---------- */

  function renderCompare() {
    const p = app.period();
    const box = $('compare');
    const card = $('card-compare');
    U.clear(box);
    const s = M.summarize(S.state.gastos, p, app.today, S.state.ajustes, app.weekStart);
    if (!s.comparison) {
      $('compare-sub').textContent = 'Elige día, semana, mes, año o rango para comparar con el período anterior.';
      box.appendChild(h('p', { class: 'empty-small', text: 'En «Todo» no hay un período anterior con qué comparar.' }));
      card.querySelector('.table-box').hidden = true;
      return;
    }
    $('compare-sub').textContent = p.label + ' ' + s.comparison.label + '. Total: ' + U.fmtMoney(s.total) + ' vs ' + U.fmtMoney(s.comparison.total) + '.';
    const rows = M.compareByCategory(S.state.gastos, s);
    if (!rows.length) {
      box.appendChild(h('p', { class: 'empty-small', text: 'Sin gastos en ninguno de los dos períodos.' }));
      return;
    }
    const t = CH.tokens();
    box.appendChild(h('div', { class: 'compare-legend', 'aria-hidden': 'true' },
      h('span', { class: 'legend-item' }, h('span', { class: 'viz-key viz-key-rect', style: { background: 'var(--critical)' } }), 'Gastaste más'),
      h('span', { class: 'legend-item' }, h('span', { class: 'viz-key viz-key-rect', style: { background: t.data } }), 'Gastaste menos')));
    const maxAbs = rows.reduce(function (m, r) { return Math.max(m, Math.abs(r.diff)); }, 0) || 1;
    rows.forEach(function (r) {
      const c = S.cat(r.id);
      const w = Math.abs(r.diff) / maxAbs * 50;
      const row = h('div', { class: 'compare-row', tabindex: '0' },
        h('span', { class: 'compare-name' }, h('span', { 'aria-hidden': 'true', text: c.emoji }), h('span', { text: c.nombre })),
        h('span', { class: 'div-track' }, r.diff ? h('span', { class: 'div-bar ' + (r.diff > 0 ? 'up' : 'down'), style: { width: w.toFixed(2) + '%' } }) : null),
        h('span', { class: 'compare-val' },
          h('strong', { text: r.diff === 0 ? 'igual' : U.fmtMoney(r.diff, { sign: true }) }),
          h('small', { text: U.fmtMoneyShort(r.cur) + ' vs ' + U.fmtMoneyShort(r.prev) })));
      CH.attachTip(row, function () {
        return { title: c.emoji + ' ' + c.nombre, rows: [
          { value: U.fmtMoney(r.cur), label: 'ahora' },
          { value: U.fmtMoney(r.prev), label: 'antes' },
          { value: U.fmtMoney(r.diff, { sign: true }) + (r.pct != null ? ' (' + U.fmtSignedPct(r.pct) + ')' : ''), label: 'diferencia' }
        ] };
      });
      box.appendChild(row);
    });
    const tbox = card.querySelector('.table-box');
    U.clear(tbox);
    tbox.appendChild(CH.table(['Categoría', 'Ahora', 'Antes', 'Diferencia', 'Variación'],
      rows.map(function (r) { return [S.catLabel(r.id), U.fmtMoney(r.cur), U.fmtMoney(r.prev), U.fmtMoney(r.diff, { sign: true }), r.pct != null ? U.fmtSignedPct(r.pct) : 'nuevo']; }),
      { numeric: [false, true, true, true, true], compact: true }));
    const tog = card.querySelector('[data-toggle-table]');
    tbox.hidden = tog.getAttribute('aria-pressed') !== 'true';
  }

  /* ---------- Simulador de recorte ---------- */

  function renderSim() {
    const p = app.period();
    const s = M.summarize(S.state.gastos, p, app.today, S.state.ajustes, app.weekStart);
    const sel = $('sim-cat');
    const cur = S.ui.sim.categoria;
    U.clear(sel);
    sel.appendChild(h('option', { value: '__all__', text: 'Todos mis gastos hormiga' }));
    s.byCat.forEach(function (c) { sel.appendChild(h('option', { value: c.id, text: S.catLabel(c.id) })); });
    let catId = cur;
    if (cur === '__top__' || (cur !== '__all__' && !s.byCat.some(function (c) { return c.id === cur; }))) catId = s.byCat[0] ? s.byCat[0].id : '__all__';
    sel.value = catId;
    const pct = +S.ui.sim.recorte;
    $('sim-pct').value = String(pct);
    $('sim-pct-out').textContent = pct + '%';
    const out = $('sim-out');
    U.clear(out);
    if (!s.elapsed || !s.count) {
      $('sim-note').textContent = 'Necesito gastos en el período para simular.';
      return;
    }
    const total = catId === '__all__' ? s.total : (s.byCat.find(function (c) { return c.id === catId; }) || { total: 0 }).total;
    const monthly = total / s.elapsed * M.DAYS_PER_MONTH;
    const save = monthly * pct / 100;
    const stat = function (label, value, cls) { out.appendChild(h('div', { class: 'sim-stat ' + (cls || '') }, h('span', { text: label }), h('strong', { text: value }))); };
    stat('Hoy gastas al mes', U.fmtMoney(monthly));
    stat('Ahorrarías al mes', U.fmtMoney(save), 'good');
    stat('Ahorrarías al año', U.fmtMoney(save * 12), 'good');
    const name = catId === '__all__' ? 'todos tus gastos hormiga' : S.cat(catId).nombre;
    $('sim-sub').textContent = 'Si recortas ' + pct + '% de ' + name + '.';
    $('sim-note').textContent = 'Calculado con ' + p.label + ' (' + U.fmtMoney(total) + ' en ' + s.elapsed + (s.elapsed === 1 ? ' día' : ' días') + '), llevado a un mes de 30 días.' +
      (s.elapsed < 7 ? ' Ojo: con tan pocos días el cálculo es aproximado; prueba con un mes.' : '');
  }

  /* ---------- Calculadora hormiga ---------- */

  function renderCalc() {
    const c = S.ui.calc;
    const montoEl = $('calc-monto');
    if (document.activeElement !== montoEl) montoEl.value = String(c.monto);
    if (document.activeElement !== $('calc-veces')) $('calc-veces').value = String(c.veces);
    $('calc-por').value = c.por;
    if (document.activeElement !== $('calc-tasa')) $('calc-tasa').value = String(c.tasa);
    const monto = U.parseAmount(montoEl.value);
    const veces = Math.max(0, +$('calc-veces').value || 0);
    const out = $('calc-out');
    U.clear(out);
    if (!(monto > 0) || !(veces > 0)) {
      $('calc-note').textContent = 'Escribe un monto y cuántas veces.';
      return;
    }
    const perMonth = monto * veces * (c.por === 'dia' ? M.DAYS_PER_MONTH : c.por === 'semana' ? M.DAYS_PER_MONTH / 7 : 1);
    const perYear = perMonth * 12;
    const stat = function (label, value) { out.appendChild(h('div', { class: 'sim-stat' }, h('span', { text: label }), h('strong', { text: value }))); };
    stat('Al mes', U.fmtMoney(perMonth));
    stat('Al año', U.fmtMoney(perYear));
    stat('En 5 años', U.fmtMoney(perYear * 5));
    const tea = Math.max(0, +$('calc-tasa').value || 0) / 100;
    const rm = Math.pow(1 + tea, 1 / 12) - 1;
    const n = 60;
    const fv = rm > 0 ? perMonth * (Math.pow(1 + rm, n) - 1) / rm : perMonth * n;
    $('calc-note').textContent = '…en 5 años tendrías ' + U.fmtMoney(fv) + (fv > perYear * 5 + 0.5 ? ', de los cuales ' + U.fmtMoney(fv - perYear * 5) + ' serían intereses.' : '.') + ' (Ahorro mensual con interés compuesto, aproximado.)';
  }

  function saveCalc() {
    const monto = U.parseAmount($('calc-monto').value);
    S.setUI({ calc: {
      monto: isFinite(monto) && monto > 0 ? monto : S.ui.calc.monto,
      veces: Math.max(1, Math.min(100, Math.round(+$('calc-veces').value || 1))),
      por: $('calc-por').value,
      tasa: Math.max(0, Math.min(50, +$('calc-tasa').value || 0))
    } });
    renderCalc();
  }

  GH.views.analisis = {
    init: function (a) {
      app = a;
      const pv = S.ui.pivot;
      options($('pv-filas'), M.PIVOT_DIMS, pv.filas);
      options($('pv-cols'), [{ id: 'ninguna', nombre: '(ninguna)' }].concat(M.PIVOT_DIMS), pv.columnas);
      options($('pv-valor'), M.PIVOT_VALUES, pv.valor);
      options($('pv-mostrar'), M.PIVOT_SHOW, pv.mostrar);
      ['pv-filas', 'pv-cols', 'pv-valor', 'pv-mostrar'].forEach(function (id) {
        $(id).addEventListener('change', function () {
          let filas = $('pv-filas').value, cols = $('pv-cols').value;
          if (filas === cols) { cols = 'ninguna'; $('pv-cols').value = cols; }
          S.setUI({ pivot: { filas: filas, columnas: cols, valor: $('pv-valor').value, mostrar: $('pv-mostrar').value } });
          renderPivot();
        });
      });
      $('sim-cat').addEventListener('change', function (e) { S.setUI({ sim: { categoria: e.target.value } }); renderSim(); });
      $('sim-pct').addEventListener('input', function (e) { S.setUI({ sim: { recorte: +e.target.value } }); renderSim(); });
      ['calc-monto', 'calc-veces', 'calc-tasa'].forEach(function (id) { $(id).addEventListener('input', U.debounce(saveCalc, 150)); });
      $('calc-por').addEventListener('change', saveCalc);
    },
    render: function (a) {
      app = a;
      const pv = S.ui.pivot;
      $('pv-filas').value = pv.filas;
      $('pv-cols').value = pv.columnas;
      $('pv-valor').value = pv.valor;
      $('pv-mostrar').value = pv.mostrar;
      renderPivot();
      renderCompare();
      renderSim();
      renderCalc();
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
