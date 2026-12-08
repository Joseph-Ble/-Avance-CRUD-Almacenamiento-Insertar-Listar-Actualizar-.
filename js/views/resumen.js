/* Gastos Hormiga · vista Resumen: cifra principal, presupuesto, indicadores, insights y gráficas. */
(function (root) {
  'use strict';
  const GH = root.GH;
  const U = GH.util, S = GH.store, M = GH.metrics, CH = GH.charts;
  const h = U.h;
  GH.views = GH.views || {};

  const $ = function (id) { return document.getElementById(id); };

  function setTable(card, headers, rows, numeric) {
    const box = card.querySelector('.table-box');
    if (!box) return;
    U.clear(box);
    box.appendChild(CH.table(headers, rows, { numeric: numeric, compact: true }));
  }

  /* ---------- Cifra principal ---------- */

  function heroFigure(el, value) {
    U.clear(el);
    const txt = U.fmtNum(value, 2);
    const dot = txt.lastIndexOf('.');
    el.appendChild(h('span', { class: 'cur', text: U.currency() }));
    el.appendChild(document.createTextNode(txt.slice(0, dot)));
    el.appendChild(h('span', { class: 'dec', text: txt.slice(dot) }));
    el.setAttribute('aria-label', U.fmtMoney(value));
  }

  function deltaPill(delta, label) {
    if (delta == null) return null;
    const pct = Math.round(delta * 100);
    if (pct === 0) return h('span', { class: 'delta flat', title: 'Igual que el período anterior' }, '= ' + label);
    const up = pct > 0;
    return h('span', {
      class: 'delta ' + (up ? 'up' : 'down'),
      'aria-label': Math.abs(pct) + '% ' + (up ? 'más' : 'menos') + ' que el período anterior (' + label + ')'
    }, (up ? '▲ ' : '▼ ') + U.fmtSignedPct(delta) + ' ' + label);
  }

  function renderHero(s, p) {
    $('hero-label').textContent = 'Gastaste ' + p.phrase;
    heroFigure($('hero-total'), s.total);
    const d = $('hero-delta');
    U.clear(d);
    const c = s.comparison;
    if (c) {
      if (c.total > 0) d.appendChild(deltaPill(c.delta, c.label));
      else if (s.total > 0) d.appendChild(h('span', { class: 'delta flat' }, 'Sin gastos en el período anterior'));
    }
    $('hero-sub').textContent = s.count + (s.count === 1 ? ' gasto' : ' gastos') +
      (s.ticket != null ? ' · ' + U.fmtMoney(s.ticket) + ' por compra' : '');
  }

  /* ---------- Presupuesto ---------- */

  function statusBadge(status) {
    const map = {
      ok: { icon: 'check', text: 'Vas bien' },
      warning: { icon: 'alert', text: 'Atención' },
      over: { icon: 'stop', text: 'Te pasaste' }
    };
    const m = map[status] || map.ok;
    return h('span', { class: 'status ' + status }, U.svgIcon(m.icon, 15), m.text);
  }

  function renderBudget(s, p, today) {
    const card = $('budget-card');
    const body = $('budget-body');
    const stEl = $('budget-status');
    U.clear(body);
    U.clear(stEl);
    const monthly = S.state.ajustes.presupuestoMensual;
    card.hidden = false;
    if (!(monthly > 0)) {
      $('budget-title').textContent = 'Presupuesto';
      $('budget-sub').textContent = '';
      body.appendChild(h('div', { class: 'budget-empty' },
        h('p', { class: 'muted', text: 'Define cuánto te permites al mes en gastos hormiga y te aviso cuando vayas a pasarte.' }),
        h('button', { type: 'button', class: 'btn btn-sm', text: 'Poner presupuesto', onclick: function () { GH.app.goto('ajustes', { focus: 'presupuesto' }); } })));
      return;
    }
    if (p.type === 'todo') {
      const perMonth = s.dailyAvg != null ? s.dailyAvg * M.DAYS_PER_MONTH : 0;
      const ratio = perMonth / monthly;
      const status = ratio > 1 ? 'over' : ratio >= 0.85 ? 'warning' : 'ok';
      $('budget-title').textContent = 'Promedio mensual';
      $('budget-sub').textContent = 'Tu gasto típico de un mes contra tu presupuesto.';
      stEl.appendChild(statusBadge(status));
      body.appendChild(h('div', { class: 'budget-figures' },
        h('strong', { text: U.fmtMoney(perMonth) }),
        h('span', { class: 'muted', text: 'de ' + U.fmtMoney(monthly) + ' (' + U.fmtPct(ratio) + ')' })));
      const meterBox = h('div');
      body.appendChild(meterBox);
      CH.meter(meterBox, { amount: monthly, ratio: ratio, status: status, inProgress: false });
      body.appendChild(h('p', { class: 'budget-text', text: ratio > 1
        ? 'En promedio te pasas por ' + U.fmtMoney(perMonth - monthly) + ' al mes.'
        : 'En promedio te sobran ' + U.fmtMoney(monthly - perMonth) + ' al mes.' }));
      return;
    }
    const b = s.budget;
    if (!b) { card.hidden = true; return; }
    const names = { dia: 'del día', semana: 'de la semana', mes: 'de ' + U.MESES[+p.start.slice(5, 7) - 1], anio: 'del año', rango: 'del rango' };
    $('budget-title').textContent = 'Presupuesto ' + (names[p.type] || '');
    const bDays = U.dayCount(b.from, p.end);
    $('budget-sub').textContent = (p.type === 'mes' && !s.partialStart) ? U.fmtMoney(monthly) + ' al mes'
      : 'Tu presupuesto de ' + U.fmtMoney(monthly) + '/mes repartido en ' + bDays + (bDays === 1 ? ' día' : ' días') + (s.partialStart ? ', desde que empezaste a registrar (' + U.fmtDayMonth(b.from) + ')' : '');
    stEl.appendChild(statusBadge(b.status));
    body.appendChild(h('div', { class: 'budget-figures' },
      h('strong', { text: U.fmtMoney(s.total) }),
      h('span', { class: 'muted', text: 'de ' + U.fmtMoney(b.amount) + ' (' + U.fmtPct(b.ratio) + ')' })));
    const meterBox = h('div');
    body.appendChild(meterBox);
    CH.meter(meterBox, b);
    let text;
    if (b.remaining < 0) {
      text = 'Te pasaste por ' + U.fmtMoney(-b.remaining) + '.' + (b.inProgress && b.daysLeft > 1 ? ' Aún quedan ' + b.daysLeft + ' días: intenta no sumar más.' : '');
    } else if (b.inProgress) {
      text = 'Te quedan ' + U.fmtMoney(b.remaining) + (b.daysLeft > 1 ? ' para ' + b.daysLeft + ' días: ' + U.fmtMoney(b.perDayLeft) + ' por día.' : ' para hoy.');
      if (s.projection != null && b.projRatio > 1) text += ' A este ritmo cerrarías en ' + U.fmtMoney(s.projection) + '.';
    } else if (p.start > today) {
      text = 'Este período aún no empieza.';
    } else {
      text = 'Cerraste con ' + U.fmtMoney(b.remaining) + ' de sobra. ¡Bien!';
    }
    body.appendChild(h('p', { class: 'budget-text', text: text }));
  }

  /* ---------- Indicadores ---------- */

  function kpi(label, value, sub) {
    return h('article', { class: 'card kpi' },
      h('p', { class: 'kpi-label', text: label }),
      h('p', { class: 'kpi-value', text: value }),
      sub ? h('p', { class: 'kpi-sub', text: sub }) : null);
  }

  function renderKpis(s, p, today) {
    const box = $('kpis');
    U.clear(box);
    const mg = s.maxGasto;
    const maxSub = mg ? S.cat(mg.categoria).emoji + ' ' + (mg.nota || S.cat(mg.categoria).nombre) + (p.type !== 'dia' ? ' · ' + U.fmtDayMonth(mg.fecha) : '') : '';
    if (p.type === 'dia') {
      const mp = M.makePeriod('mes', p.start, { today: today });
      const ms = M.summarize(S.state.gastos, mp, today, S.state.ajustes, GH.app.weekStart);
      box.appendChild(kpi('Gastos del día', String(s.count), s.count ? 'compras registradas' : 'ninguna compra'));
      box.appendChild(kpi('Gasto promedio', s.ticket != null ? U.fmtMoney(s.ticket) : '—', 'por compra'));
      box.appendChild(kpi('Gasto más alto', mg ? U.fmtMoney(mg.monto) : '—', maxSub));
      box.appendChild(kpi('Tu promedio diario', ms.dailyAvg != null ? U.fmtMoney(ms.dailyAvg) : '—',
        ms.dailyAvg ? (s.total > ms.dailyAvg ? 'Hoy vas ' + U.fmtPct(s.total / ms.dailyAvg - 1) + ' arriba' : 'en ' + U.MESES[+p.start.slice(5, 7) - 1]) : 'en ' + U.MESES[+p.start.slice(5, 7) - 1]));
      return;
    }
    box.appendChild(kpi('Promedio diario', s.dailyAvg != null ? U.fmtMoney(s.dailyAvg) : '—',
      s.elapsed ? 'en ' + s.elapsed + (s.elapsed === 1 ? ' día' : ' días') + (s.partialStart ? ' (desde el ' + U.fmtDayMonth(s.effStart) + ')' : s.inProgress && p.type !== 'todo' ? ' transcurridos' : '') : ''));
    if (s.projection != null) {
      box.appendChild(kpi('Proyección al cierre', U.fmtMoney(s.projection), 'si sigues a este ritmo'));
    } else {
      box.appendChild(kpi('A este ritmo, al año', s.dailyAvg != null ? U.fmtMoney(s.dailyAvg * 365) : '—', s.dailyAvg != null ? U.fmtMoney(s.dailyAvg * M.DAYS_PER_MONTH) + ' al mes' : ''));
    }
    box.appendChild(kpi('Gasto más alto', mg ? U.fmtMoney(mg.monto) : '—', maxSub));
    box.appendChild(kpi('Días sin gastos', s.elapsed ? s.zeroDays + ' de ' + s.elapsed : '—',
      s.inProgress && s.streak > 0 ? 'Racha actual: ' + s.streak + (s.streak === 1 ? ' día' : ' días') : s.zeroDays ? '¡Cada día en cero suma!' : 'Ningún día en cero'));
  }

  /* ---------- Insights ---------- */

  function renderInsights(s) {
    const ul = $('insights');
    U.clear(ul);
    const list = M.insights(s, { cat: S.cat });
    $('insights-card').hidden = !list.length;
    list.forEach(function (it) {
      const icon = h('span', { class: 'insight-icon ' + (it.tone || ''), 'aria-hidden': 'true' });
      if (it.icon) icon.appendChild(U.svgIcon(it.icon, 18));
      else icon.textContent = it.emoji || '•';
      const text = h('span');
      it.parts.forEach(function (part) {
        if (part == null || part === '') return;
        if (typeof part === 'string') text.appendChild(document.createTextNode(part));
        else text.appendChild(h('b', { text: part.b }));
      });
      ul.appendChild(h('li', null, icon, text));
    });
  }

  /* ---------- Gráficas ---------- */

  function renderEvol(s, p, today) {
    const ev = M.evolution(s.list, p, today, GH.app.weekStart);
    const titles = { hora: 'Gasto por hora', dia: 'Gasto por día', semana: 'Gasto por semana', mes: 'Gasto por mes' };
    $('evol-title').textContent = titles[ev.gran];
    const past = ev.buckets.filter(function (b) { return !b.future && b.end >= s.effStart; });
    const avg = past.length ? U.sumMoney(past, function (b) { return b.total; }) / past.length : 0;
    const unit = { hora: 'por hora', dia: 'por día', semana: 'por semana', mes: 'por mes' }[ev.gran];
    $('evol-sub').textContent = ev.gran === 'hora' ? 'Cada barra es una hora del día.' : 'Promedio: ' + U.fmtMoney(avg) + ' ' + unit + '.';
    const monthly = S.state.ajustes.presupuestoMensual;
    let ref = null;
    if (ev.gran === 'dia' && monthly > 0) {
      const dim = U.daysInMonth(+p.end.slice(0, 4), +p.end.slice(5, 7));
      const daily = monthly / dim;
      ref = { value: daily, label: 'Presupuesto diario ' + U.fmtMoneyShort(daily), dashed: true };
    } else if (ev.gran !== 'hora' && avg > 0) {
      ref = { value: avg, label: 'Promedio ' + U.fmtMoneyShort(avg), dashed: false };
    }
    const canvas = $('ch-evol');
    canvas.setAttribute('aria-label', $('evol-title').textContent + '. Detalle disponible en «Ver tabla».');
    CH.bars(canvas, {
      labels: ev.buckets.map(function (b) { return b.label; }),
      values: ev.buckets.map(function (b) { return b.total; }),
      titles: ev.buckets.map(function (b) { return b.title; }),
      counts: ev.buckets.map(function (b) { return b.count; }),
      future: ev.buckets.map(function (b) { return b.future; }),
      ref: ref,
      labelMax: true
    });
    setTable($('card-evol'), ['Período', 'Total', 'N° gastos'],
      ev.buckets.filter(function (b) { return !b.future || b.total; }).map(function (b) { return [b.title, U.fmtMoney(b.total), String(b.count)]; }),
      [false, true, true]);
    const note = $('evol-note');
    note.hidden = !(ev.gran === 'hora' && ev.sinHora);
    if (!note.hidden) note.textContent = ev.sinHora + (ev.sinHora === 1 ? ' gasto no tiene hora y no aparece aquí.' : ' gastos no tienen hora y no aparecen aquí.');
  }

  function renderAcum(p, today) {
    const card = $('card-acum');
    const monthly = S.state.ajustes.presupuestoMensual;
    const cu = p.type === 'dia' ? null : M.cumulative(S.state.gastos, p, today, monthly, GH.app.weekStart);
    card.hidden = !cu;
    if (!cu) { CH.destroy('ch-acum'); return; }
    const t = CH.tokens();
    const leg = $('acum-legend');
    U.clear(leg);
    const items = [{ label: cu.curLabel, color: t.data, kind: 'line' }];
    if (cu.previous) items.push({ label: cu.prevLabel, color: t.deemph, kind: 'line' });
    if (cu.budget) items.push({ label: 'Presupuesto', color: t.ink2, kind: 'line', dashed: true });
    leg.appendChild(CH.legend(items));
    $('acum-sub').textContent = cu.budget ? 'Si tu línea azul pasa la punteada, vas por encima del presupuesto.' : 'Cómo vas contra el período anterior.';
    $('ch-acum').setAttribute('aria-label', 'Gasto acumulado de ' + cu.curLabel + '. Detalle en «Ver tabla».');
    CH.lines($('ch-acum'), cu);
    const headers = ['Día', cu.curLabel];
    if (cu.previous) headers.push(cu.prevLabel);
    if (cu.budget) headers.push('Presupuesto');
    setTable(card, headers, cu.labels.map(function (l, i) {
      const r = [cu.titles[i], cu.current[i] == null ? '—' : U.fmtMoney(cu.current[i])];
      if (cu.previous) r.push(cu.previous[i] == null ? '—' : U.fmtMoney(cu.previous[i]));
      if (cu.budget) r.push(U.fmtMoney(cu.budget[i]));
      return r;
    }), headers.map(function (x, i) { return i > 0; }));
  }

  function renderCats(s, p) {
    const items = s.byCat.map(function (c) {
      const cat = S.cat(c.id);
      return {
        id: c.id, label: cat.nombre, emoji: cat.emoji, value: c.total, count: c.count, share: c.share,
        sub: U.fmtPct(c.share) + ' · ' + c.count + (c.count === 1 ? ' compra' : ' compras'),
        limit: cat.limite > 0 && p.type !== 'todo' ? M.budgetForRange(cat.limite, p.start, p.end) : 0
      };
    });
    CH.rankList($('rank-cats'), items, {
      onClick: function (it) { GH.app.goto('hoja', { filter: { categoria: it.id } }); }
    });
    setTable($('card-cats'), ['Categoría', 'Total', '% del total', 'N° compras', 'Promedio'],
      s.byCat.map(function (c) { return [S.catLabel(c.id), U.fmtMoney(c.total), U.fmtPct(c.share, 1), String(c.count), U.fmtMoney(c.avg)]; }),
      [false, true, true, true, true]);
  }

  function dayTotals(start, end) {
    const totals = new Map(), counts = new Map();
    S.state.gastos.forEach(function (g) {
      if (g.fecha < start || g.fecha > end) return;
      totals.set(g.fecha, U.round2((totals.get(g.fecha) || 0) + g.monto));
      counts.set(g.fecha, (counts.get(g.fecha) || 0) + 1);
    });
    return { totals: totals, counts: counts };
  }

  function renderCalendar(p, today) {
    const box = $('cal');
    const ws = GH.app.weekStart;
    const pick = function (d) { GH.app.setPeriod({ type: 'dia', anchor: d }); };
    const yearMode = p.type === 'anio' || p.type === 'todo' || (p.type === 'rango' && p.days > 62);
    $('grid-cats-cal').classList.toggle('single', yearMode);
    if (yearMode) {
      const start = p.type === 'anio' ? p.start : U.maxISO(p.start, U.addDays(p.end, -364));
      const end = p.end;
      const dt = dayTotals(start, end);
      $('cal-title').textContent = p.type === 'anio' ? 'Mapa del año ' + p.start.slice(0, 4) : 'Mapa de ' + U.fmtRange(start, end);
      $('cal-sub').textContent = 'Cada cuadrito es un día; color más intenso = más gasto. Toca uno para verlo.';
      CH.calendarYear(box, { start: start, end: end, today: today, weekStart: ws, totals: dt.totals, counts: dt.counts, onPick: pick });
      return;
    }
    const month = p.type === 'rango' ? p.end : p.type === 'mes' ? p.start : p.anchor;
    const dt = dayTotals(U.startOfMonth(month), U.endOfMonth(month));
    $('cal-title').textContent = 'Calendario de ' + U.MESES[+month.slice(5, 7) - 1] + ' ' + month.slice(0, 4);
    $('cal-sub').textContent = 'Color más intenso = más gasto. Toca un día para verlo.';
    CH.calendarMonth(box, {
      month: month, today: today, weekStart: ws, totals: dt.totals, counts: dt.counts, onPick: pick,
      highlight: p.type === 'mes' ? null : { start: p.start, end: p.end }
    });
  }

  function renderWeekday(s, p) {
    const card = $('card-wd');
    const show = p.type !== 'dia' && p.type !== 'semana' && s.elapsed >= 7;
    card.hidden = !show;
    if (!show) { CH.destroy('ch-wd'); return; }
    const wd = s.byWeekday;
    $('ch-wd').setAttribute('aria-label', 'Gasto promedio por día de la semana. Detalle en «Ver tabla».');
    CH.bars($('ch-wd'), {
      labels: wd.map(function (d) { return d.label; }),
      values: wd.map(function (d) { return U.round2(d.avg); }),
      titles: wd.map(function (d) { return d.nombre + ' · promedio de ' + d.occ + (d.occ === 1 ? ' día' : ' días'); }),
      emphasis: 'max',
      labelMax: true,
      valueLabel: 'en promedio',
      tipNote: function (i) { return 'Total: ' + U.fmtMoney(wd[i].total) + ' en ' + wd[i].count + (wd[i].count === 1 ? ' compra' : ' compras'); }
    });
    setTable(card, ['Día', 'Promedio por día', 'Total', 'N° compras', 'Días contados'],
      wd.map(function (d) { return [d.nombre, U.fmtMoney(d.avg), U.fmtMoney(d.total), String(d.count), String(d.occ)]; }),
      [false, true, true, true, true]);
  }

  function renderBands(s, p) {
    const card = $('card-band');
    const bb = s.byBand;
    const withHour = bb.bands.reduce(function (a, b) { return a + b.count; }, 0);
    const show = p.type !== 'dia' && withHour > 0;
    card.hidden = !show;
    if (!show) { CH.destroy('ch-band'); return; }
    $('ch-band').setAttribute('aria-label', 'Gasto por franja horaria. Detalle en «Ver tabla».');
    CH.bars($('ch-band'), {
      labels: bb.bands.map(function (b) { return b.nombre; }),
      values: bb.bands.map(function (b) { return b.total; }),
      titles: bb.bands.map(function (b) { return b.nombre + ' (' + b.rango + ')'; }),
      counts: bb.bands.map(function (b) { return b.count; }),
      emphasis: 'max',
      labelMax: true
    });
    setTable(card, ['Franja', 'Horas', 'Total', 'N° compras'],
      bb.bands.map(function (b) { return [b.nombre, b.rango, U.fmtMoney(b.total), String(b.count)]; }),
      [false, false, true, true]);
    const note = $('band-note');
    note.hidden = !bb.sinHora;
    if (bb.sinHora) note.textContent = bb.sinHora + (bb.sinHora === 1 ? ' gasto no tiene hora.' : ' gastos no tienen hora.');
  }

  function renderRecent(s) {
    const ul = $('recent');
    U.clear(ul);
    s.list.slice().sort(function (a, b) {
      return (b.fecha + (b.hora || '')).localeCompare(a.fecha + (a.hora || '')) || b.creado - a.creado;
    }).slice(0, 6).forEach(function (g) { ul.appendChild(GH.ui.gastoItem(g, { showDate: s.period.type !== 'dia' })); });
  }

  GH.views.resumen = {
    render: function (app) {
      const st = S.state;
      const p = app.period();
      const today = app.today;
      const hasAny = st.gastos.length > 0;
      $('res-empty').hidden = hasAny;
      $('res-cta').hidden = !hasAny;
      if (!hasAny) {
        $('res-content').hidden = true;
        $('res-period-empty').hidden = true;
        CH.destroyAll();
        return;
      }
      const s = M.summarize(st.gastos, p, today, st.ajustes, app.weekStart);
      const emptyPeriod = s.count === 0;
      $('res-period-empty').hidden = !emptyPeriod;
      $('res-content').hidden = emptyPeriod;
      if (emptyPeriod) {
        CH.destroyAll();
        const future = p.start > today;
        $('res-period-empty-title').textContent = future ? 'Este período aún no llega' : 'Cero gastos hormiga ' + p.phrase;
        $('res-period-empty-text').textContent = future
          ? 'Usa las flechas para volver a un período con gastos.'
          : 'No registraste gastos hormiga aquí. ¡Bien ahí! O cambia de período con las flechas de arriba.';
        return;
      }
      renderHero(s, p);
      renderBudget(s, p, today);
      renderKpis(s, p, today);
      renderInsights(s);
      renderEvol(s, p, today);
      renderAcum(p, today);
      renderCats(s, p);
      renderCalendar(p, today);
      renderWeekday(s, p);
      renderBands(s, p);
      renderRecent(s);
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
