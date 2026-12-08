/* Gastos Hormiga · gráficas (Chart.js + piezas en HTML: ranking, calendario, medidor y tooltip). */
(function (root) {
  'use strict';
  const GH = root.GH;
  const U = GH.util;
  const h = U.h;

  const registry = new Map();
  const reduceMotion = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }

  function tokens() {
    return {
      ink: css('--ink'), ink2: css('--ink-2'), grid: css('--grid'), axis: css('--axis'),
      data: css('--data'), dataHover: css('--data-hover'), wash: css('--data-wash'),
      deemph: css('--deemph'), deemphHover: css('--deemph-hover'), surface: css('--surface'),
      seq: [css('--seq-1'), css('--seq-2'), css('--seq-3'), css('--seq-4'), css('--seq-5')],
      seqEmpty: css('--seq-empty'),
      font: getComputedStyle(document.body).fontFamily
    };
  }

  /* ---------- Tooltip compartido (valor primero, etiqueta después) ---------- */

  let tipEl = null;
  function tip() {
    if (!tipEl) {
      tipEl = h('div', { class: 'viz-tip', role: 'tooltip', 'aria-hidden': 'true' });
      document.body.appendChild(tipEl);
    }
    return tipEl;
  }

  function renderTip(content) {
    const el = tip();
    U.clear(el);
    if (content.title) el.appendChild(h('div', { class: 'viz-tip-title', text: content.title }));
    (content.rows || []).forEach(function (r) {
      el.appendChild(h('div', { class: 'viz-tip-row' },
        r.color ? h('span', { class: 'viz-key viz-key-' + (r.kind || 'line'), style: { background: r.color } }) : null,
        h('strong', { text: r.value }),
        r.label ? h('span', { text: r.label }) : null));
    });
    if (content.note) el.appendChild(h('div', { class: 'viz-tip-note', text: content.note }));
  }

  function placeTip(x, y) {
    const el = tip();
    el.classList.add('show');
    const w = el.offsetWidth, ht = el.offsetHeight;
    const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
    let left = x + 14, top = y - ht - 12;
    if (left + w > vw - 8) left = x - w - 14;
    if (left < 8) left = Math.max(8, Math.min(vw - w - 8, x - w / 2));
    if (top < 8) top = y + 16;
    if (top + ht > vh - 8) top = vh - ht - 8;
    el.style.transform = 'translate(' + Math.round(left) + 'px,' + Math.round(top) + 'px)';
  }

  function hideTip() { if (tipEl) tipEl.classList.remove('show'); }

  /* Tooltip para piezas HTML (celdas, filas): mouse y foco de teclado. */
  function attachTip(el, contentFn) {
    const show = function (x, y) { const c = contentFn(); if (!c) return; renderTip(c); placeTip(x, y); };
    el.addEventListener('pointermove', function (e) { if (e.pointerType === 'mouse') show(e.clientX, e.clientY); });
    el.addEventListener('pointerleave', hideTip);
    el.addEventListener('focus', function () { const r = el.getBoundingClientRect(); show(r.left + r.width / 2, r.top); });
    el.addEventListener('blur', hideTip);
  }

  root.addEventListener('scroll', hideTip, { passive: true });

  function external(contentFn) {
    return function (context) {
      const tt = context.tooltip;
      if (!tt || tt.opacity === 0 || !tt.dataPoints || !tt.dataPoints.length) { hideTip(); return; }
      const content = contentFn(tt.dataPoints[0].dataIndex, tt.dataPoints);
      if (!content) { hideTip(); return; }
      renderTip(content);
      const r = context.chart.canvas.getBoundingClientRect();
      placeTip(r.left + tt.caretX, r.top + tt.caretY);
    };
  }

  /* ---------- Plugins propios ---------- */

  const refLinePlugin = {
    id: 'ghRefLine',
    beforeDatasetsDraw: function (chart, args, opts) {
      if (!opts || opts.value == null || !(opts.value > 0)) return;
      const y = chart.scales.y.getPixelForValue(opts.value);
      const a = chart.chartArea;
      if (y < a.top || y > a.bottom) return;
      const ctx = chart.ctx;
      ctx.save();
      ctx.strokeStyle = opts.color;
      ctx.lineWidth = 1;
      if (opts.dashed) ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(a.left, Math.round(y) + 0.5);
      ctx.lineTo(a.right, Math.round(y) + 0.5);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    },
    afterDatasetsDraw: function (chart, args, opts) {
      if (!opts || !opts.label || opts.value == null || !(opts.value > 0)) return;
      const y = chart.scales.y.getPixelForValue(opts.value);
      const a = chart.chartArea;
      if (y < a.top || y > a.bottom) return;
      const ctx = chart.ctx;
      ctx.save();
      ctx.font = '500 11px ' + opts.font;
      const w = ctx.measureText(opts.label).width;
      const x = a.right - w - 6;
      ctx.fillStyle = opts.surface;
      ctx.fillRect(x - 4, y - 17, w + 8, 14);
      ctx.fillStyle = opts.color;
      ctx.textBaseline = 'middle';
      ctx.fillText(opts.label, x, y - 10);
      ctx.restore();
    }
  };

  /* Etiqueta directa sobre una sola barra (la que cuenta la historia). */
  const barLabelPlugin = {
    id: 'ghBarLabel',
    afterDatasetsDraw: function (chart, args, opts) {
      if (!opts || opts.index == null || opts.index < 0) return;
      const meta = chart.getDatasetMeta(0);
      const bar = meta.data[opts.index];
      if (!bar) return;
      const ctx = chart.ctx;
      ctx.save();
      ctx.font = '600 11px ' + opts.font;
      ctx.fillStyle = opts.color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      const w = ctx.measureText(opts.text).width;
      let x = bar.x;
      x = Math.max(chart.chartArea.left + w / 2, Math.min(chart.chartArea.right - w / 2, x));
      ctx.fillText(opts.text, x, bar.y - 4);
      ctx.restore();
    }
  };

  const crosshairPlugin = {
    id: 'ghCrosshair',
    afterDatasetsDraw: function (chart, args, opts) {
      const act = chart.tooltip && chart.tooltip.getActiveElements ? chart.tooltip.getActiveElements() : [];
      if (!act.length) return;
      const x = Math.round(act[0].element.x) + 0.5;
      const a = chart.chartArea;
      const ctx = chart.ctx;
      ctx.save();
      ctx.strokeStyle = opts.color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, a.top);
      ctx.lineTo(x, a.bottom);
      ctx.stroke();
      ctx.restore();
    }
  };

  /* Valor al final de la línea principal. */
  const endLabelPlugin = {
    id: 'ghEndLabel',
    afterDatasetsDraw: function (chart, args, opts) {
      if (!opts || opts.dataset == null) return;
      const ds = chart.data.datasets[opts.dataset];
      const meta = chart.getDatasetMeta(opts.dataset);
      if (!ds || meta.hidden) return;
      let i = ds.data.length - 1;
      while (i >= 0 && ds.data[i] == null) i--;
      if (i < 0) return;
      const pt = meta.data[i];
      const ctx = chart.ctx;
      ctx.save();
      ctx.font = '600 12px ' + opts.font;
      ctx.fillStyle = opts.color;
      ctx.textBaseline = 'middle';
      const text = opts.format(ds.data[i]);
      const w = ctx.measureText(text).width;
      let x = pt.x + 10, y = pt.y;
      if (x + w > chart.chartArea.right) { x = pt.x - w - 10; y = pt.y - 14; }
      y = Math.max(chart.chartArea.top + 6, y);
      ctx.fillStyle = opts.surface;
      ctx.fillRect(x - 3, y - 8, w + 6, 16);
      ctx.fillStyle = opts.color;
      ctx.fillText(text, x, y);
      ctx.restore();
    }
  };

  function destroy(id) {
    const c = registry.get(id);
    if (c) { c.destroy(); registry.delete(id); }
  }

  function destroyAll() { registry.forEach(function (c) { c.destroy(); }); registry.clear(); hideTip(); }

  function baseOptions(t) {
    return {
      responsive: true,
      maintainAspectRatio: false,
      animation: reduceMotion ? false : { duration: 350 },
      layout: { padding: { top: 20, right: 6, left: 0, bottom: 0 } },
      interaction: { mode: 'index', intersect: false, axis: 'x' },
      scales: {
        x: {
          grid: { display: false, drawTicks: false },
          border: { color: t.axis, width: 1 },
          ticks: { color: t.ink2, font: { size: 11, family: t.font }, maxRotation: 0, autoSkip: true, autoSkipPadding: 10, padding: 6 }
        },
        y: {
          beginAtZero: true,
          grace: '8%',
          border: { display: false },
          grid: { color: t.grid, lineWidth: 1, drawTicks: false },
          ticks: { color: t.ink2, font: { size: 11, family: t.font }, maxTicksLimit: 5, padding: 8, callback: function (v) { return U.fmtAxisMoney(v); } }
        }
      },
      plugins: { legend: { display: false }, tooltip: { enabled: false } }
    };
  }

  function argmax(values, skip) {
    let best = -1;
    values.forEach(function (v, i) { if ((!skip || !skip[i]) && v > 0 && (best < 0 || v > values[best])) best = i; });
    return best;
  }

  /* Columnas de una sola serie. cfg: labels, values, titles, counts, emphasis ('max'|null),
   * future[], ref {value,label,dashed}, unit ('money'|'avg'), tipNote(i) */
  function bars(canvas, cfg) {
    if (typeof Chart === 'undefined') return null;
    destroy(canvas.id);
    const t = tokens();
    const values = cfg.values;
    const maxIdx = argmax(values, cfg.future);
    const emph = cfg.emphasis === 'max';
    const colors = values.map(function (v, i) { return emph && i !== maxIdx ? t.deemph : t.data; });
    const hover = values.map(function (v, i) { return emph && i !== maxIdx ? t.deemphHover : t.dataHover; });
    const opts = baseOptions(t);
    opts.plugins.tooltip.external = external(function (i) {
      if (cfg.future && cfg.future[i] && !values[i]) return { title: cfg.titles[i], rows: [{ value: 'Aún no llega', label: '' }] };
      const rows = [{ color: colors[i], kind: 'rect', value: U.fmtMoney(values[i]), label: cfg.valueLabel || 'gastado' }];
      if (cfg.counts) rows.push({ value: String(cfg.counts[i]), label: cfg.counts[i] === 1 ? 'gasto' : 'gastos' });
      return { title: cfg.titles[i], rows: rows, note: cfg.tipNote ? cfg.tipNote(i) : null };
    });
    opts.plugins.ghRefLine = cfg.ref ? { value: cfg.ref.value, label: cfg.ref.label, dashed: cfg.ref.dashed, color: t.ink2, surface: t.surface, font: t.font } : {};
    opts.plugins.ghBarLabel = cfg.labelMax && maxIdx >= 0 ? { index: maxIdx, text: U.fmtMoneyShort(values[maxIdx]), color: t.ink, font: t.font } : {};
    const chart = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: cfg.labels,
        datasets: [{
          data: values,
          backgroundColor: colors,
          hoverBackgroundColor: hover,
          borderRadius: 4,
          borderSkipped: 'start',
          maxBarThickness: 24,
          barPercentage: 0.78,
          categoryPercentage: 0.92
        }]
      },
      options: opts,
      plugins: [refLinePlugin, barLabelPlugin]
    });
    registry.set(canvas.id, chart);
    return chart;
  }

  /* Líneas acumuladas: actual (acento + área 10%), anterior (gris), presupuesto (umbral punteado). */
  function lines(canvas, cfg) {
    if (typeof Chart === 'undefined') return null;
    destroy(canvas.id);
    const t = tokens();
    const ds = [];
    let lastIdx = cfg.current.length - 1;
    while (lastIdx >= 0 && cfg.current[lastIdx] == null) lastIdx--;
    ds.push({
      label: cfg.curLabel, data: cfg.current, borderColor: t.data, backgroundColor: t.wash, fill: 'origin',
      borderWidth: 2, tension: 0, spanGaps: false, borderCapStyle: 'round', borderJoinStyle: 'round',
      pointRadius: cfg.current.map(function (v, i) { return i === lastIdx ? 4 : 0; }),
      pointHoverRadius: 5, pointBackgroundColor: t.data, pointBorderColor: t.surface, pointBorderWidth: 2,
      pointHitRadius: 12, order: 0
    });
    if (cfg.previous) {
      ds.push({
        label: cfg.prevLabel, data: cfg.previous, borderColor: t.deemph, backgroundColor: t.deemph, fill: false,
        borderWidth: 2, tension: 0, pointRadius: 0, pointHoverRadius: 4, pointHoverBorderColor: t.surface, pointHoverBorderWidth: 2, order: 1
      });
    }
    if (cfg.budget) {
      ds.push({
        label: 'Presupuesto', data: cfg.budget, borderColor: t.ink2, backgroundColor: t.ink2, fill: false,
        borderWidth: 1.5, borderDash: [5, 4], tension: 0, pointRadius: 0, pointHoverRadius: 0, order: 2
      });
    }
    const opts = baseOptions(t);
    opts.layout.padding.right = 12;
    opts.scales.x.ticks.maxTicksLimit = 8;
    opts.plugins.ghCrosshair = { color: t.axis };
    opts.plugins.ghEndLabel = { dataset: 0, color: t.ink, surface: t.surface, font: t.font, format: function (v) { return U.fmtMoneyShort(v); } };
    opts.plugins.tooltip.external = external(function (i) {
      const rows = [];
      if (cfg.current[i] != null) rows.push({ color: t.data, value: U.fmtMoney(cfg.current[i]), label: cfg.curLabel });
      if (cfg.previous && cfg.previous[i] != null) rows.push({ color: t.deemph, value: U.fmtMoney(cfg.previous[i]), label: cfg.prevLabel });
      if (cfg.budget) rows.push({ color: t.ink2, value: U.fmtMoney(cfg.budget[i]), label: 'presupuesto acumulado' });
      if (!rows.length) return null;
      return { title: cfg.titles ? cfg.titles[i] : cfg.labels[i], rows: rows };
    });
    const chart = new Chart(canvas, {
      type: 'line',
      data: { labels: cfg.labels, datasets: ds },
      options: opts,
      plugins: [crosshairPlugin, endLabelPlugin]
    });
    registry.set(canvas.id, chart);
    return chart;
  }

  /* ---------- Piezas en HTML ---------- */

  /* Barras horizontales ordenadas (una sola tonalidad) con marca de límite opcional. */
  function rankList(container, items, opts) {
    const o = opts || {};
    U.clear(container);
    const scaleMax = items.reduce(function (m, it) { return Math.max(m, it.value, it.limit || 0); }, 0) || 1;
    items.forEach(function (it) {
      const pct = Math.max(0, it.value / scaleMax * 100);
      const over = it.limit > 0 && it.value > it.limit;
      const row = h(o.onClick ? 'button' : 'div', { class: 'rank-row' + (over ? ' is-over' : ''), type: o.onClick ? 'button' : null },
        h('span', { class: 'rank-name' },
          h('span', { class: 'rank-emoji', text: it.emoji || '' }),
          h('span', { class: 'rank-label', text: it.label })),
        h('span', { class: 'rank-track' },
          h('span', { class: 'rank-bar', style: { width: pct.toFixed(2) + '%' } }),
          it.limit > 0 ? h('span', { class: 'rank-limit', style: { left: Math.min(100, it.limit / scaleMax * 100).toFixed(2) + '%' }, title: 'Límite ' + U.fmtMoney(it.limit) }) : null),
        h('span', { class: 'rank-value' },
          h('strong', { text: U.fmtMoney(it.value) }),
          h('small', { text: it.sub || '' })));
      if (o.onClick) row.addEventListener('click', function () { o.onClick(it); });
      attachTip(row, function () {
        const rows = [{ value: U.fmtMoney(it.value), label: it.label }];
        if (it.count != null) rows.push({ value: String(it.count), label: it.count === 1 ? 'compra' : 'compras' });
        if (it.share != null) rows.push({ value: U.fmtPct(it.share, 1), label: 'del total' });
        if (it.limit > 0) rows.push({ value: U.fmtMoney(it.limit), label: over ? 'límite (superado)' : 'límite mensual' });
        return { title: (it.emoji ? it.emoji + ' ' : '') + it.label, rows: rows, note: o.onClick ? 'Clic para verlos en la hoja' : null };
      });
      container.appendChild(row);
    });
  }

  /* Medidor de presupuesto: el relleno lleva la severidad; la pista es un paso más claro del mismo color. */
  function meter(container, b) {
    U.clear(container);
    const sev = b.status === 'over' ? 'critical' : b.status === 'warning' ? 'warning' : 'accent';
    const fill = Math.min(100, b.ratio * 100);
    const m = h('div', { class: 'meter meter-' + sev, role: 'meter', 'aria-valuemin': '0', 'aria-valuemax': String(Math.round(b.amount)), 'aria-valuenow': String(Math.round(b.amount * b.ratio)), 'aria-label': 'Presupuesto usado' },
      h('div', { class: 'meter-fill', style: { width: fill.toFixed(2) + '%' } }),
      b.inProgress ? h('div', { class: 'meter-pace', style: { left: Math.min(100, b.pace * 100).toFixed(2) + '%' }, title: 'Dónde deberías ir hoy' }) : null);
    container.appendChild(m);
    if (b.inProgress) {
      attachTip(m, function () {
        return { title: 'Presupuesto', rows: [
          { value: U.fmtPct(b.ratio), label: 'usado' },
          { value: U.fmtPct(b.pace), label: 'del período transcurrido' }
        ], note: 'La rayita marca dónde deberías ir hoy para cerrar justo.' };
      });
    }
  }

  function seqColor(bin, t) { return bin < 0 ? t.seqEmpty : t.seq[Math.min(bin, t.seq.length - 1)]; }

  function scaleLegend(thresholds, t) {
    const wrap = h('div', { class: 'scale-legend', 'aria-hidden': 'true' }, h('span', { text: 'Menos' }));
    const edges = [0].concat(thresholds);
    t.seq.forEach(function (c, i) {
      const from = edges[i], to = thresholds[i];
      const sw = h('span', { class: 'scale-swatch', style: { background: c } });
      sw.title = to != null ? U.fmtMoney(from) + ' – ' + U.fmtMoney(to) : 'Más de ' + U.fmtMoney(from);
      wrap.appendChild(sw);
    });
    wrap.appendChild(h('span', { text: 'Más' }));
    return wrap;
  }

  /* Calendario del mes con el gasto de cada día (mapa de calor secuencial azul). */
  function calendarMonth(container, cfg) {
    const t = tokens();
    U.clear(container);
    const first = U.startOfMonth(cfg.month);
    const last = U.endOfMonth(cfg.month);
    const days = U.eachDay(first, last);
    const totals = days.map(function (d) { return cfg.totals.get(d) || 0; });
    const thresholds = GHm().quantileThresholds(totals, t.seq.length);
    const grid = h('div', { class: 'cal-grid', role: 'grid', 'aria-label': 'Calendario de ' + U.fmtMonth(first) });
    GHm().weekdayOrder(cfg.weekStart).forEach(function (wd) {
      grid.appendChild(h('div', { class: 'cal-head', text: U.cap(U.DIAS_CORTOS[wd]).slice(0, 2) }));
    });
    const offset = (U.weekday(first) - cfg.weekStart + 7) % 7;
    for (let i = 0; i < offset; i++) grid.appendChild(h('div', { class: 'cal-pad' }));
    days.forEach(function (d, i) {
      const v = totals[i];
      const future = d > cfg.today;
      const bin = GHm().binOf(v, thresholds);
      const bg = future ? 'transparent' : seqColor(bin, t);
      const cell = h('button', {
        type: 'button',
        class: 'cal-cell' + (future ? ' is-future' : '') + (d === cfg.today ? ' is-today' : '') + (cfg.highlight && d >= cfg.highlight.start && d <= cfg.highlight.end ? ' is-sel' : ''),
        style: { background: bg, color: bin >= 0 ? U.textOn(bg) : '' },
        'aria-label': U.cap(U.fmtDateLong(d)) + ': ' + (v ? U.fmtMoney(v) : 'sin gastos')
      },
      h('span', { class: 'cal-day', text: String(+d.slice(8, 10)) }),
      v ? h('span', { class: 'cal-amt', text: U.fmtMoneyShort(v).replace(U.currency() + ' ', '') }) : null);
      attachTip(cell, function () {
        const n = cfg.counts.get(d) || 0;
        return { title: U.cap(U.fmtDateMedium(d)), rows: future ? [{ value: 'Aún no llega' }] : [
          { value: v ? U.fmtMoney(v) : U.fmtMoney(0), label: 'gastado' },
          { value: String(n), label: n === 1 ? 'gasto' : 'gastos' }
        ], note: future ? null : 'Clic para ver ese día' };
      });
      if (!future && cfg.onPick) cell.addEventListener('click', function () { cfg.onPick(d); });
      grid.appendChild(cell);
    });
    container.appendChild(grid);
    container.appendChild(scaleLegend(thresholds, t));
  }

  /* Mapa de calor anual estilo "contribuciones": semanas en columnas, días en filas. */
  function calendarYear(container, cfg) {
    const t = tokens();
    U.clear(container);
    const start = U.startOfWeek(cfg.start, cfg.weekStart);
    const end = cfg.end;
    const days = U.eachDay(start, end);
    const totals = days.map(function (d) { return d < cfg.start ? 0 : (cfg.totals.get(d) || 0); });
    const thresholds = GHm().quantileThresholds(totals, t.seq.length);
    const weeks = Math.ceil(days.length / 7);
    const scroller = h('div', { class: 'heat-scroll' });
    const wrap = h('div', { class: 'heat-year', style: { gridTemplateColumns: 'auto repeat(' + weeks + ', var(--heat-cell))' } });
    wrap.appendChild(h('span', { class: 'heat-corner' }));
    const monthStartIn = function (w) {
      for (let k = 0; k < 7; k++) {
        const d = days[w * 7 + k];
        if (d && d >= cfg.start && d <= end && +d.slice(8, 10) === 1) return d;
      }
      return null;
    };
    for (let w = 0; w < weeks; w++) {
      let d = monthStartIn(w);
      if (!d && w === 0 && !(weeks > 1 && monthStartIn(1))) d = cfg.start;
      wrap.appendChild(h('span', { class: 'heat-month', text: d ? U.cap(U.MESES_CORTOS[+d.slice(5, 7) - 1]) : '' }));
    }
    GHm().weekdayOrder(cfg.weekStart).forEach(function (wd, r) {
      wrap.appendChild(h('span', { class: 'heat-wd', text: r % 2 === 0 ? U.cap(U.DIAS_CORTOS[wd]) : '' }));
      for (let w = 0; w < weeks; w++) {
        const idx = w * 7 + r;
        const d = days[idx];
        if (!d || d < cfg.start || d > end) { wrap.appendChild(h('span', { class: 'heat-pad' })); continue; }
        const v = totals[idx];
        const future = d > cfg.today;
        const cell = h('button', {
          type: 'button', class: 'heat-cell' + (future ? ' is-future' : '') + (d === cfg.today ? ' is-today' : ''),
          style: { background: future ? 'transparent' : seqColor(GHm().binOf(v, thresholds), t) },
          'aria-label': U.cap(U.fmtDateLong(d)) + ': ' + (v ? U.fmtMoney(v) : 'sin gastos')
        });
        attachTip(cell, function () {
          const n = cfg.counts.get(d) || 0;
          return { title: U.cap(U.fmtDateMedium(d)), rows: future ? [{ value: 'Aún no llega' }] : [
            { value: U.fmtMoney(v), label: 'gastado' },
            { value: String(n), label: n === 1 ? 'gasto' : 'gastos' }
          ] };
        });
        if (!future && cfg.onPick) cell.addEventListener('click', function () { cfg.onPick(d); });
        wrap.appendChild(cell);
      }
    });
    scroller.appendChild(wrap);
    container.appendChild(scroller);
    container.appendChild(scaleLegend(thresholds, t));
    requestAnimationFrame(function () { scroller.scrollLeft = scroller.scrollWidth; });
  }

  function GHm() { return GH.metrics; }

  /* Tabla equivalente de cada gráfica (accesible y sin tooltip). */
  function table(headers, rows, opts) {
    const o = opts || {};
    const t = h('table', { class: 'data-table' + (o.compact ? ' compact' : '') });
    if (o.caption) t.appendChild(h('caption', { class: 'sr-only', text: o.caption }));
    t.appendChild(h('thead', null, h('tr', null, headers.map(function (x, i) {
      return h('th', { scope: 'col', class: o.numeric && o.numeric[i] ? 'num' : null, text: x });
    }))));
    t.appendChild(h('tbody', null, rows.map(function (r) {
      return h('tr', null, r.map(function (c, i) { return h('td', { class: o.numeric && o.numeric[i] ? 'num' : null, text: c }); }));
    })));
    return t;
  }

  /* Leyenda: rectángulo para barras/áreas, línea corta para líneas. */
  function legend(items) {
    return h('div', { class: 'legend' }, items.map(function (it) {
      return h('span', { class: 'legend-item' },
        h('span', { class: 'viz-key viz-key-' + (it.kind || 'line') + (it.dashed ? ' is-dashed' : ''), style: it.dashed ? { color: it.color } : { background: it.color } }),
        h('span', { text: it.label }));
    }));
  }

  GH.charts = {
    tokens: tokens, bars: bars, lines: lines, destroy: destroy, destroyAll: destroyAll,
    rankList: rankList, meter: meter, calendarMonth: calendarMonth, calendarYear: calendarYear,
    table: table, legend: legend, attachTip: attachTip, hideTip: hideTip
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
