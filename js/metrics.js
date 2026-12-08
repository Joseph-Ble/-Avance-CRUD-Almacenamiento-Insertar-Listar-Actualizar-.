/* Gastos Hormiga · cálculos: períodos, comparaciones, presupuesto, series, tabla dinámica e insights. */
(function (root, name, deps, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory.apply(null, deps.map(function (d) { return require('./' + d + '.js'); }));
  } else {
    root.GH = root.GH || {};
    root.GH[name] = factory.apply(null, deps.map(function (d) { return root.GH[d]; }));
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, 'metrics', ['util'], function (U) {
  'use strict';

  const DAYS_PER_MONTH = 30.44;

  const PERIOD_TYPES = [
    { id: 'dia', nombre: 'Día' },
    { id: 'semana', nombre: 'Semana' },
    { id: 'mes', nombre: 'Mes' },
    { id: 'anio', nombre: 'Año' },
    { id: 'todo', nombre: 'Todo' },
    { id: 'rango', nombre: 'Rango' }
  ];

  const BANDS = [
    { id: 'madrugada', nombre: 'Madrugada', rango: '0–5 h', from: 0, to: 5 },
    { id: 'manana', nombre: 'Mañana', rango: '6–11 h', from: 6, to: 11 },
    { id: 'mediodia', nombre: 'Mediodía', rango: '12–14 h', from: 12, to: 14 },
    { id: 'tarde', nombre: 'Tarde', rango: '15–18 h', from: 15, to: 18 },
    { id: 'noche', nombre: 'Noche', rango: '19–23 h', from: 19, to: 23 }
  ];

  function bandOf(hora) {
    if (!U.isHM(hora)) return null;
    const hh = +hora.slice(0, 2);
    return BANDS.find(function (b) { return hh >= b.from && hh <= b.to; }) || null;
  }

  function cents(n) { return Math.round(n * 100); }

  function bounds(gastos) {
    if (!gastos.length) return null;
    let min = gastos[0].fecha, max = gastos[0].fecha;
    for (let i = 1; i < gastos.length; i++) {
      const f = gastos[i].fecha;
      if (f < min) min = f;
      if (f > max) max = f;
    }
    return { min: min, max: max };
  }

  function filterRange(gastos, start, end) {
    return gastos.filter(function (g) { return g.fecha >= start && g.fecha <= end; });
  }

  /* ---------- Períodos ---------- */

  function makePeriod(type, anchor, opts) {
    const o = opts || {};
    const today = o.today || U.todayISO();
    const ws = o.weekStart == null ? 1 : o.weekStart;
    let start, end;
    switch (type) {
      case 'dia': start = end = anchor; break;
      case 'semana': start = U.startOfWeek(anchor, ws); end = U.addDays(start, 6); break;
      case 'anio': start = U.startOfYear(anchor); end = U.endOfYear(anchor); break;
      case 'todo': {
        const b = bounds(o.gastos || []);
        start = b ? U.minISO(b.min, today) : today;
        end = b ? U.maxISO(b.max, today) : today;
        break;
      }
      case 'rango': {
        start = o.start && U.isISODate(o.start) ? o.start : anchor;
        end = o.end && U.isISODate(o.end) ? o.end : anchor;
        if (start > end) { const t = start; start = end; end = t; }
        break;
      }
      default: type = 'mes'; start = U.startOfMonth(anchor); end = U.endOfMonth(anchor);
    }
    return {
      type: type,
      anchor: anchor,
      start: start,
      end: end,
      days: U.dayCount(start, end),
      label: periodLabel(type, start, end, today),
      phrase: periodPhrase(type, start, end, today)
    };
  }

  function periodLabel(type, start, end, today) {
    switch (type) {
      case 'dia':
        if (start === today) return 'Hoy · ' + U.fmtDateShort(start);
        if (start === U.addDays(today, -1)) return 'Ayer · ' + U.fmtDateShort(start);
        return U.cap(U.fmtDateMedium(start));
      case 'semana': return U.fmtRange(start, end);
      case 'mes': return U.fmtMonth(start);
      case 'anio': return start.slice(0, 4);
      case 'todo': return 'Todo el historial';
      default: return U.fmtRange(start, end);
    }
  }

  /* Frase para oraciones: "hoy", "esta semana", "en noviembre 2026"... */
  function periodPhrase(type, start, end, today) {
    const now = start <= today && today <= end;
    switch (type) {
      case 'dia':
        if (start === today) return 'hoy';
        if (start === U.addDays(today, -1)) return 'ayer';
        return 'el ' + U.fmtDateShort(start);
      case 'semana': return now ? 'esta semana' : 'la semana del ' + U.fmtRange(start, end);
      case 'mes': return now ? 'este mes' : 'en ' + U.MESES[+start.slice(5, 7) - 1] + ' ' + start.slice(0, 4);
      case 'anio': return now ? 'este año' : 'en ' + start.slice(0, 4);
      case 'todo': return 'en todo tu historial';
      default: return 'del ' + U.fmtRange(start, end);
    }
  }

  function shiftAnchor(p, dir) {
    switch (p.type) {
      case 'dia': return { anchor: U.addDays(p.anchor, dir) };
      case 'semana': return { anchor: U.addDays(p.start, 7 * dir) };
      case 'mes': return { anchor: U.addMonths(p.start, dir) };
      case 'anio': return { anchor: U.addMonths(p.start, 12 * dir) };
      case 'rango': return { anchor: U.addDays(p.start, p.days * dir), start: U.addDays(p.start, p.days * dir), end: U.addDays(p.end, p.days * dir) };
      default: return { anchor: p.anchor };
    }
  }

  function wordFor(p) {
    return { dia: 'el día', semana: 'la semana', mes: 'el mes', anio: 'el año' }[p.type] || 'el período';
  }

  /* Período anterior para comparar. Si el actual está en curso, se compara el mismo tramo
   * (p. ej. 1–8 dic contra 1–8 nov) para que la comparación sea justa. */
  function comparisonRange(p, today) {
    if (p.type === 'todo') return null;
    let ps, pe;
    switch (p.type) {
      case 'dia': ps = pe = U.addDays(p.start, -1); break;
      case 'semana': ps = U.addDays(p.start, -7); pe = U.addDays(p.end, -7); break;
      case 'mes': ps = U.addMonths(p.start, -1); pe = U.endOfMonth(ps); break;
      case 'anio': ps = U.addMonths(p.start, -12); pe = U.endOfYear(ps); break;
      default: ps = U.addDays(p.start, -p.days); pe = U.addDays(p.start, -1);
    }
    const fullStart = ps, fullEnd = pe;
    let partial = false;
    if (p.type !== 'dia' && p.start <= today && today < p.end) {
      const cut = U.addDays(ps, U.diffDays(p.start, today));
      if (cut < pe) { pe = cut; partial = true; }
    }
    let label;
    if (p.type === 'dia') label = p.start === U.todayISO() || p.start === today ? 'vs ayer' : 'vs ' + U.fmtDateShort(ps);
    else if (p.type === 'semana') label = partial ? 'vs mismos días de la semana anterior' : 'vs semana anterior';
    else if (p.type === 'mes') label = partial ? 'vs ' + U.fmtRange(ps, pe) : 'vs ' + U.MESES[+ps.slice(5, 7) - 1];
    else if (p.type === 'anio') label = partial ? 'vs mismo tramo de ' + ps.slice(0, 4) : 'vs ' + ps.slice(0, 4);
    else label = 'vs ' + U.fmtRange(ps, pe);
    return { start: ps, end: pe, fullStart: fullStart, fullEnd: fullEnd, partial: partial, label: label };
  }

  /* ---------- Presupuesto ---------- */

  function budgetForRange(monthly, start, end) {
    if (!(monthly > 0) || start > end) return 0;
    let total = 0;
    let cur = start;
    while (cur <= end) {
      const mEnd = U.minISO(U.endOfMonth(cur), end);
      const dim = U.daysInMonth(+cur.slice(0, 4), +cur.slice(5, 7));
      total += monthly * U.dayCount(cur, mEnd) / dim;
      cur = U.addDays(mEnd, 1);
    }
    return U.round2(total);
  }

  /* effStart: desde cuándo cuenta el período (si empezaste a registrar a mitad, desde ese día). */
  function budgetInfo(monthly, p, today, total, projection, elapsed, effStart) {
    if (!(monthly > 0) || p.type === 'todo') return null;
    const from = effStart || p.start;
    const amount = budgetForRange(monthly, from, p.end);
    if (!(amount > 0)) return null;
    const inProgress = p.start <= today && today <= p.end;
    const remaining = U.round2(amount - total);
    const daysLeft = inProgress ? U.dayCount(today, p.end) : 0;
    const ratio = total / amount;
    const projRatio = projection != null ? projection / amount : ratio;
    let status = 'ok';
    if (ratio > 1) status = 'over';
    else if ((inProgress && projRatio > 1.0001) || ratio >= 0.85) status = 'warning';
    return {
      amount: amount,
      ratio: ratio,
      remaining: remaining,
      daysLeft: daysLeft,
      perDayLeft: inProgress && remaining > 0 ? remaining / daysLeft : 0,
      pace: inProgress ? Math.max(0, elapsed - 0.5) / U.dayCount(from, p.end) : (today > p.end ? 1 : 0),
      from: from,
      projRatio: projRatio,
      status: status,
      inProgress: inProgress
    };
  }

  /* ---------- Agrupaciones ---------- */

  function byCategory(list) {
    const map = new Map();
    let all = 0;
    list.forEach(function (g) {
      const c = cents(g.monto);
      all += c;
      const e = map.get(g.categoria) || { id: g.categoria, cents: 0, count: 0, max: 0 };
      e.cents += c;
      e.count++;
      e.max = Math.max(e.max, c);
      map.set(g.categoria, e);
    });
    return Array.from(map.values()).map(function (e) {
      return { id: e.id, total: e.cents / 100, count: e.count, avg: e.cents / 100 / e.count, max: e.max / 100, share: all ? e.cents / all : 0 };
    }).sort(function (a, b) { return b.total - a.total || b.count - a.count; });
  }

  function weekdayOrder(weekStart) {
    const ws = weekStart == null ? 1 : weekStart;
    return [0, 1, 2, 3, 4, 5, 6].map(function (i) { return (ws + i) % 7; });
  }

  function byWeekday(list, p, today, weekStart, effStart) {
    const occ = [0, 0, 0, 0, 0, 0, 0];
    const tot = [0, 0, 0, 0, 0, 0, 0];
    const cnt = [0, 0, 0, 0, 0, 0, 0];
    const last = U.minISO(p.end, today);
    const from = effStart || p.start;
    if (from <= last) {
      const n = U.dayCount(from, last);
      const first = U.weekday(from);
      for (let i = 0; i < n; i++) occ[(first + i) % 7]++;
    }
    list.forEach(function (g) {
      const wd = U.weekday(g.fecha);
      tot[wd] += cents(g.monto);
      cnt[wd]++;
    });
    return weekdayOrder(weekStart).map(function (wd) {
      return {
        wd: wd, label: U.cap(U.DIAS_CORTOS[wd]), nombre: U.cap(U.DIAS[wd]),
        total: tot[wd] / 100, count: cnt[wd], occ: occ[wd],
        avg: occ[wd] ? tot[wd] / 100 / occ[wd] : 0
      };
    });
  }

  function byBand(list) {
    const out = BANDS.map(function (b) { return Object.assign({ total: 0, count: 0, c: 0 }, b); });
    let sinHora = 0;
    list.forEach(function (g) {
      const b = bandOf(g.hora);
      if (!b) { sinHora++; return; }
      const e = out[BANDS.indexOf(b)];
      e.c += cents(g.monto);
      e.count++;
    });
    out.forEach(function (e) { e.total = e.c / 100; delete e.c; });
    return { bands: out, sinHora: sinHora };
  }

  function byMedio(list) {
    const map = new Map();
    list.forEach(function (g) {
      const e = map.get(g.medio) || { id: g.medio, c: 0, count: 0 };
      e.c += cents(g.monto);
      e.count++;
      map.set(g.medio, e);
    });
    return Array.from(map.values()).map(function (e) { return { id: e.id, total: e.c / 100, count: e.count }; })
      .sort(function (a, b) { return b.total - a.total; });
  }

  /* Compras que repites (misma categoría + monto + nota): sirven de atajos de un toque. */
  function frequent(gastos, opts) {
    const o = opts || {};
    const since = o.since || null;
    const map = new Map();
    gastos.forEach(function (g) {
      if (since && g.fecha < since) return;
      const key = g.categoria + '|' + cents(g.monto) + '|' + U.norm(g.nota);
      const e = map.get(key);
      const stamp = g.fecha + ' ' + (g.hora || '00:00');
      if (!e) map.set(key, { categoria: g.categoria, monto: g.monto, nota: g.nota, medio: g.medio, count: 1, last: stamp });
      else {
        e.count++;
        if (stamp > e.last) { e.last = stamp; e.nota = g.nota; e.medio = g.medio; }
      }
    });
    return Array.from(map.values())
      .filter(function (e) { return e.count >= (o.min || 2); })
      .sort(function (a, b) { return b.count - a.count || (b.last > a.last ? 1 : -1); })
      .slice(0, o.limit || 6);
  }

  /* ---------- Series para gráficas ---------- */

  function granularity(p) {
    if (p.type === 'dia') return 'hora';
    if (p.type === 'anio') return 'mes';
    if (p.days <= 62) return 'dia';
    if (p.days <= 370) return 'semana';
    return 'mes';
  }

  function evolution(list, p, today, weekStart, nowHour) {
    const gran = granularity(p);
    const buckets = [];
    let sinHora = 0;
    const hourNow = nowHour == null ? new Date().getHours() : nowHour;
    if (gran === 'hora') {
      for (let hh = 0; hh < 24; hh++) {
        buckets.push({ key: hh, start: p.start, end: p.start, label: hh + 'h', title: U.pad2(hh) + ':00 – ' + U.pad2(hh) + ':59', c: 0, count: 0, future: p.start > today || (p.start === today && hh > hourNow) });
      }
      list.forEach(function (g) {
        if (!U.isHM(g.hora)) { sinHora++; return; }
        const b = buckets[+g.hora.slice(0, 2)];
        b.c += cents(g.monto);
        b.count++;
      });
    } else if (gran === 'dia') {
      const idx = new Map();
      U.eachDay(p.start, p.end).forEach(function (f) {
        idx.set(f, buckets.length);
        const label = p.type === 'semana' ? U.cap(U.DIAS_CORTOS[U.weekday(f)]) + ' ' + (+f.slice(8, 10))
          : p.type === 'mes' ? String(+f.slice(8, 10)) : U.fmtDayMonth(f);
        buckets.push({ key: f, start: f, end: f, label: label, title: U.cap(U.fmtDateMedium(f)), c: 0, count: 0, future: f > today });
      });
      list.forEach(function (g) {
        const i = idx.get(g.fecha);
        if (i == null) return;
        buckets[i].c += cents(g.monto);
        buckets[i].count++;
      });
    } else if (gran === 'semana') {
      const first = U.startOfWeek(p.start, weekStart);
      let ws = first;
      while (ws <= p.end) {
        const a = U.maxISO(ws, p.start), b = U.minISO(U.addDays(ws, 6), p.end);
        buckets.push({ key: ws, start: a, end: b, label: U.fmtDayMonth(a), title: 'Semana ' + U.fmtRange(a, b), c: 0, count: 0, future: a > today });
        ws = U.addDays(ws, 7);
      }
      list.forEach(function (g) {
        const b = buckets[Math.floor(U.diffDays(first, g.fecha) / 7)];
        if (!b) return;
        b.c += cents(g.monto);
        b.count++;
      });
    } else {
      const idx = new Map();
      let m = U.startOfMonth(p.start);
      while (m <= p.end) {
        idx.set(m.slice(0, 7), buckets.length);
        buckets.push({ key: m.slice(0, 7), start: U.maxISO(m, p.start), end: U.minISO(U.endOfMonth(m), p.end), label: U.cap(U.MESES_CORTOS[+m.slice(5, 7) - 1]) + (p.type === 'anio' ? '' : ' ' + m.slice(2, 4)), title: U.fmtMonth(m), c: 0, count: 0, future: m > today });
        m = U.addMonths(m, 1);
      }
      list.forEach(function (g) {
        const i = idx.get(g.fecha.slice(0, 7));
        if (i == null) return;
        buckets[i].c += cents(g.monto);
        buckets[i].count++;
      });
    }
    buckets.forEach(function (b) { b.total = b.c / 100; delete b.c; });
    return { gran: gran, buckets: buckets, sinHora: sinHora };
  }

  /* Acumulado del período vs período anterior completo vs ritmo del presupuesto. */
  function cumulative(gastos, p, today, monthly, weekStart) {
    const gran = granularity(p);
    const effStart = effectiveStart(gastos, p);
    if (gran !== 'dia' && !(gran === 'mes' && p.type === 'anio')) return null;
    const cur = evolution(filterRange(gastos, p.start, p.end), p, today, weekStart);
    const comp = comparisonRange(p, today);
    let prevPts = null;
    let prevLabel = null;
    if (comp) {
      const pp = { type: p.type, start: comp.fullStart, end: comp.fullEnd, days: U.dayCount(comp.fullStart, comp.fullEnd) };
      const prev = evolution(filterRange(gastos, pp.start, pp.end), pp, today, weekStart);
      let acc = 0;
      prevPts = prev.buckets.map(function (b) { acc += cents(b.total); return acc / 100; });
      if (!acc) prevPts = null;
      prevLabel = p.type === 'mes' ? U.fmtMonth(comp.fullStart)
        : p.type === 'anio' ? comp.fullStart.slice(0, 4)
          : p.type === 'semana' ? 'Semana anterior' : 'Período anterior';
    }
    let acc = 0;
    const curPts = cur.buckets.map(function (b) {
      acc += cents(b.total);
      return b.future ? null : acc / 100;
    });
    let budgetPts = null;
    if (monthly > 0) {
      let bAcc = 0;
      budgetPts = cur.buckets.map(function (b) {
        if (b.end >= effStart) bAcc += budgetForRange(monthly, U.maxISO(b.start, effStart), b.end);
        return U.round2(bAcc);
      });
    }
    const n = cur.buckets.length;
    if (prevPts) {
      prevPts = prevPts.slice(0, n);
      while (prevPts.length < n) prevPts.push(null);
    }
    return {
      labels: cur.buckets.map(function (b) { return b.label; }),
      titles: cur.buckets.map(function (b) { return b.title; }),
      current: curPts,
      previous: prevPts,
      budget: budgetPts,
      curLabel: p.type === 'mes' ? U.fmtMonth(p.start) : p.type === 'anio' ? p.start.slice(0, 4) : p.type === 'semana' ? 'Esta semana' : 'Este período',
      prevLabel: prevLabel
    };
  }

  /* ---------- Resumen del período ---------- */

  /* Los días anteriores a tu primer registro no cuentan como "días en cero": aún no usabas la app. */
  function effectiveStart(gastos, p) {
    const b = bounds(gastos);
    return b && b.min > p.start ? U.minISO(b.min, p.end) : p.start;
  }

  function summarize(gastos, p, today, ajustes, weekStart) {
    const list = filterRange(gastos, p.start, p.end);
    const total = U.sumMoney(list, function (g) { return g.monto; });
    const count = list.length;
    const effStart = effectiveStart(gastos, p);
    const last = effStart <= today ? U.minISO(p.end, today) : null;
    const elapsed = last ? U.dayCount(effStart, last) : 0;
    const dailyAvg = elapsed ? total / elapsed : null;
    const inProgress = p.start <= today && today <= p.end;
    const remainingDays = inProgress ? U.diffDays(today, p.end) : 0;
    const projection = inProgress && p.days > 1 && p.type !== 'todo' && dailyAvg != null ? total + dailyAvg * remainingDays : null;

    const dayMap = new Map();
    list.forEach(function (g) { dayMap.set(g.fecha, (dayMap.get(g.fecha) || 0) + cents(g.monto)); });
    let maxDay = null;
    dayMap.forEach(function (c, f) { if (!maxDay || c > maxDay.c) maxDay = { fecha: f, c: c }; });
    let daysWithSpend = 0;
    dayMap.forEach(function (c, f) { if (last && f <= last) daysWithSpend++; });
    const zeroDays = Math.max(0, elapsed - daysWithSpend);

    let streak = 0;
    if (inProgress) {
      let d = dayMap.has(today) ? null : today;
      while (d && d >= effStart && !dayMap.has(d)) { streak++; d = U.addDays(d, -1); }
    }

    let maxGasto = null;
    list.forEach(function (g) { if (!maxGasto || g.monto > maxGasto.monto) maxGasto = g; });

    const comp = comparisonRange(p, today);
    let compTotal = null, compCount = null, delta = null;
    if (comp) {
      const cl = filterRange(gastos, comp.start, comp.end);
      compTotal = U.sumMoney(cl, function (g) { return g.monto; });
      compCount = cl.length;
      delta = compTotal > 0 ? (total - compTotal) / compTotal : null;
    }

    const monthly = ajustes && ajustes.presupuestoMensual;
    return {
      period: p,
      list: list,
      total: total,
      count: count,
      ticket: count ? total / count : null,
      elapsed: elapsed,
      effStart: effStart,
      partialStart: effStart > p.start,
      dailyAvg: dailyAvg,
      projection: projection,
      inProgress: inProgress,
      maxDay: maxDay ? { fecha: maxDay.fecha, total: maxDay.c / 100 } : null,
      maxGasto: maxGasto,
      daysWithSpend: daysWithSpend,
      zeroDays: zeroDays,
      streak: streak,
      comparison: comp ? Object.assign({}, comp, { total: compTotal, count: compCount, delta: delta }) : null,
      budget: budgetInfo(monthly, p, today, total, projection, elapsed, effStart),
      byCat: byCategory(list),
      byWeekday: byWeekday(list, p, today, weekStart, effStart),
      byBand: byBand(list)
    };
  }

  /* Comparación por categoría contra el período anterior (mismo tramo si está en curso). */
  function compareByCategory(gastos, s) {
    if (!s.comparison) return [];
    const prev = byCategory(filterRange(gastos, s.comparison.start, s.comparison.end));
    const map = new Map();
    s.byCat.forEach(function (c) { map.set(c.id, { id: c.id, cur: c.total, prev: 0 }); });
    prev.forEach(function (c) {
      const e = map.get(c.id) || { id: c.id, cur: 0, prev: 0 };
      e.prev = c.total;
      map.set(c.id, e);
    });
    return Array.from(map.values()).map(function (e) {
      e.diff = U.round2(e.cur - e.prev);
      e.pct = e.prev > 0 ? e.diff / e.prev : null;
      return e;
    }).sort(function (a, b) { return Math.abs(b.diff) - Math.abs(a.diff) || b.cur - a.cur; });
  }

  /* ---------- Insights en lenguaje natural ---------- */

  function pluralDia(wd) { return wd === 0 || wd === 6 ? U.DIAS[wd] + 's' : U.DIAS[wd]; }

  function insights(s, ctx) {
    const out = [];
    if (!s.count) return out;
    const p = s.period;
    const money = U.fmtMoney;
    const cat = ctx.cat;

    if (s.budget && s.budget.inProgress && s.projection != null && p.days > 1 && s.elapsed >= 2) {
      const diff = s.projection - s.budget.amount;
      if (diff > 0.5) {
        out.push({ tone: 'bad', icon: 'alert', parts: [
          'A este ritmo cerrarás ' + wordFor(p) + ' en ', { b: money(s.projection) }, ': te pasarías del presupuesto por ', { b: money(diff) }, '.',
          s.budget.perDayLeft > 0 ? ' Para llegar, no gastes más de ' : '', s.budget.perDayLeft > 0 ? { b: money(s.budget.perDayLeft) + ' por día' } : '', s.budget.perDayLeft > 0 ? '.' : ''
        ] });
      } else {
        out.push({ tone: 'good', icon: 'check', parts: [
          'A este ritmo cerrarás ' + wordFor(p) + ' en ', { b: money(s.projection) }, ', ', { b: money(-diff) }, ' por debajo de tu presupuesto. ¡Bien ahí!'
        ] });
      }
    }

    if (p.type === 'mes') {
      s.byCat.forEach(function (c) {
        const lim = cat(c.id).limite;
        if (!(lim > 0)) return;
        if (c.total > lim) {
          out.push({ tone: 'bad', icon: 'alert', parts: [cat(c.id).emoji + ' ', { b: cat(c.id).nombre }, ' ya pasó su límite de ' + money(lim) + ': llevas ', { b: money(c.total) }, '.'] });
        } else if (c.total >= lim * 0.8) {
          out.push({ tone: 'warn', icon: 'alert', parts: [cat(c.id).emoji + ' ', { b: cat(c.id).nombre }, ' va en ' + U.fmtPct(c.total / lim) + ' de su límite (', { b: money(c.total) }, ' de ' + money(lim) + ').'] });
        }
      });
    }

    const top = s.byCat[0];
    if (top && s.byCat.length > 1) {
      out.push({ tone: 'info', emoji: cat(top.id).emoji, parts: [
        'Tu gasto hormiga top ' + p.phrase + ' es ', { b: cat(top.id).nombre }, ': ', { b: money(top.total) },
        ' en ' + top.count + (top.count === 1 ? ' compra' : ' compras') + ' (' + U.fmtPct(top.share) + ' del total).'
      ] });
    }

    const freq = frequent(s.list, { min: 3, limit: 1 })[0];
    if (freq) {
      const c = cat(freq.categoria);
      out.push({ tone: 'info', emoji: '🔁', parts: [
        'Tu compra más repetida: ', { b: c.emoji + ' ' + (freq.nota || c.nombre) + ' de ' + money(freq.monto) }, ', ',
        { b: freq.count + ' veces' }, ' → ' + money(freq.monto * freq.count) + '.'
      ] });
    }

    if (s.elapsed >= 14 && s.dailyAvg > 0) {
      const best = s.byWeekday.filter(function (d) { return d.occ > 0; }).sort(function (a, b) { return b.avg - a.avg; })[0];
      if (best && best.avg > s.dailyAvg * 1.25) {
        out.push({ tone: 'info', emoji: '📅', parts: [
          'Los ', { b: pluralDia(best.wd) }, ' gastas en promedio ', { b: money(best.avg) },
          ', ' + U.fmtPct(best.avg / s.dailyAvg - 1) + ' más que tu promedio diario (' + money(s.dailyAvg) + ').'
        ] });
      }
    }

    const withHour = s.byBand.bands.reduce(function (a, b) { return a + b.count; }, 0);
    if (withHour >= 10) {
      const band = s.byBand.bands.slice().sort(function (a, b) { return b.count - a.count; })[0];
      if (band.count / withHour >= 0.3) {
        out.push({ tone: 'info', emoji: '🕒', parts: [
          'El ' + U.fmtPct(band.count / withHour) + ' de tus compras son en la ', { b: band.nombre.toLowerCase() + ' (' + band.rango + ')' }, '. Ojo con esa hora.'
        ] });
      }
    }

    if (s.inProgress && s.streak >= 2) {
      out.push({ tone: 'good', emoji: '🌱', parts: ['Llevas ', { b: s.streak + ' días seguidos' }, ' sin gastos hormiga. ¡Sigue así!'] });
    } else if (s.elapsed >= 2 && s.zeroDays > 0) {
      out.push({ tone: 'good', emoji: '🌱', parts: ['Tuviste ', { b: s.zeroDays + (s.zeroDays === 1 ? ' día' : ' días') }, ' sin gastos hormiga ' + p.phrase + '.'] });
    } else if (s.elapsed >= 5 && s.zeroDays === 0) {
      out.push({ tone: 'warn', emoji: '🐜', parts: ['No tuviste ni un día sin gastos hormiga ' + p.phrase + '. ¿Te animas a un ', { b: 'día en cero' }, '?'] });
    }

    if (s.elapsed >= 7 && s.dailyAvg > 0 && p.type !== 'anio' && p.type !== 'todo') {
      out.push({ tone: 'info', emoji: '📈', parts: ['A este ritmo, tus gastos hormiga suman ', { b: money(s.dailyAvg * 365) + ' al año' }, ' (' + money(s.dailyAvg * DAYS_PER_MONTH) + ' al mes).'] });
    }

    return out.slice(0, 6);
  }

  /* ---------- Tabla dinámica ---------- */

  const PIVOT_DIMS = [
    { id: 'categoria', nombre: 'Categoría' },
    { id: 'dia', nombre: 'Día' },
    { id: 'semana', nombre: 'Semana' },
    { id: 'mes', nombre: 'Mes' },
    { id: 'diaSemana', nombre: 'Día de la semana' },
    { id: 'franja', nombre: 'Franja horaria' },
    { id: 'medio', nombre: 'Medio de pago' }
  ];

  const PIVOT_VALUES = [
    { id: 'suma', nombre: 'Suma' },
    { id: 'conteo', nombre: 'Recuento' },
    { id: 'promedio', nombre: 'Promedio por gasto' },
    { id: 'max', nombre: 'Máximo' },
    { id: 'min', nombre: 'Mínimo' }
  ];

  const PIVOT_SHOW = [
    { id: 'valor', nombre: 'Valor' },
    { id: 'pctTotal', nombre: '% del total' },
    { id: 'pctFila', nombre: '% de la fila' },
    { id: 'pctColumna', nombre: '% de la columna' }
  ];

  function dimDef(id, ctx) {
    const ws = ctx.weekStart == null ? 1 : ctx.weekStart;
    const p = ctx.period;
    switch (id) {
      case 'dia': return {
        key: function (g) { return g.fecha; },
        label: function (k) { return U.cap(U.fmtDateShort(k)); },
        fill: function () { return U.eachDay(p.start, p.end); }
      };
      case 'semana': return {
        key: function (g) { return U.startOfWeek(g.fecha, ws); },
        label: function (k) { return 'Sem. ' + U.fmtDayMonth(k); },
        fill: function () {
          const out = [];
          let w = U.startOfWeek(p.start, ws);
          while (w <= p.end) { out.push(w); w = U.addDays(w, 7); }
          return out;
        }
      };
      case 'mes': return {
        key: function (g) { return g.fecha.slice(0, 7); },
        label: function (k) { return U.fmtMonth(k + '-01'); },
        fill: function () {
          const out = [];
          let m = U.startOfMonth(p.start);
          while (m <= p.end) { out.push(m.slice(0, 7)); m = U.addMonths(m, 1); }
          return out;
        }
      };
      case 'diaSemana': return {
        key: function (g) { return U.weekday(g.fecha); },
        label: function (k) { return U.cap(U.DIAS[k]); },
        fill: function () { return weekdayOrder(ws); }
      };
      case 'franja': return {
        key: function (g) { const b = bandOf(g.hora); return b ? b.id : 'sin'; },
        label: function (k) { const b = BANDS.find(function (x) { return x.id === k; }); return b ? b.nombre + ' (' + b.rango + ')' : 'Sin hora'; },
        fill: function () { return BANDS.map(function (b) { return b.id; }); },
        extra: 'sin'
      };
      case 'medio': return {
        key: function (g) { return g.medio; },
        label: function (k) { return ctx.medioLabel(k); },
        sortByTotal: true
      };
      case 'ninguna': return {
        key: function () { return '__all__'; },
        label: function () { return 'Total'; },
        fill: function () { return ['__all__']; }
      };
      default: return {
        key: function (g) { return g.categoria; },
        label: function (k) { return ctx.catLabel(k); },
        sortByTotal: true
      };
    }
  }

  function pivot(list, cfg, ctx) {
    const R = dimDef(cfg.filas, ctx);
    const C = dimDef(cfg.columnas || 'ninguna', ctx);
    const valor = cfg.valor || 'suma';
    const showAs = (valor === 'suma' || valor === 'conteo') ? (cfg.mostrar || 'valor') : 'valor';
    const newAgg = function () { return { c: 0, n: 0, max: -Infinity, min: Infinity }; };
    const cells = new Map();
    const rowAgg = new Map();
    const colAgg = new Map();
    const grand = newAgg();
    const feed = function (a, c) { a.c += c; a.n++; if (c > a.max) a.max = c; if (c < a.min) a.min = c; };

    list.forEach(function (g) {
      const rk = R.key(g), ck = C.key(g), c = cents(g.monto);
      const k = rk + '\u0000' + ck;
      if (!cells.has(k)) cells.set(k, newAgg());
      feed(cells.get(k), c);
      if (!rowAgg.has(rk)) rowAgg.set(rk, newAgg());
      feed(rowAgg.get(rk), c);
      if (!colAgg.has(ck)) colAgg.set(ck, newAgg());
      feed(colAgg.get(ck), c);
      feed(grand, c);
    });

    const value = function (a) {
      if (!a || !a.n) return valor === 'suma' || valor === 'conteo' ? 0 : null;
      switch (valor) {
        case 'conteo': return a.n;
        case 'promedio': return a.c / a.n / 100;
        case 'max': return a.max / 100;
        case 'min': return a.min / 100;
        default: return a.c / 100;
      }
    };

    const orderKeys = function (D, agg) {
      let keys;
      if (D.fill) {
        keys = D.fill().slice();
        if (D.extra && agg.has(D.extra)) keys.push(D.extra);
        agg.forEach(function (v, k) { if (keys.indexOf(k) < 0) keys.push(k); });
      } else {
        keys = Array.from(agg.keys());
      }
      if (D.sortByTotal) keys.sort(function (a, b) { return (agg.get(b) ? agg.get(b).c : 0) - (agg.get(a) ? agg.get(a).c : 0); });
      return keys;
    };

    const rowKeys = orderKeys(R, rowAgg);
    const colKeys = orderKeys(C, colAgg);
    const grandV = value(grand);
    let maxCell = 0;

    const rows = rowKeys.map(function (rk) {
      const rTot = value(rowAgg.get(rk));
      const vals = colKeys.map(function (ck) {
        let v = value(cells.get(rk + '\u0000' + ck));
        if (v != null && showAs !== 'valor') {
          const den = showAs === 'pctTotal' ? grandV : showAs === 'pctFila' ? rTot : value(colAgg.get(ck));
          v = den ? v / den : 0;
        }
        if (v != null && v > maxCell) maxCell = v;
        return v;
      });
      let tot = rTot;
      if (tot != null && showAs !== 'valor') {
        tot = showAs === 'pctTotal' ? (grandV ? rTot / grandV : 0) : showAs === 'pctFila' ? (rTot ? 1 : 0) : (grandV ? rTot / grandV : 0);
      }
      return { key: rk, label: R.label(rk), cells: vals, total: tot };
    });

    const colTotals = colKeys.map(function (ck) {
      const v = value(colAgg.get(ck));
      if (v == null || showAs === 'valor') return v;
      if (showAs === 'pctColumna') return v ? 1 : 0;
      return grandV ? v / grandV : 0;
    });

    return {
      rows: rows,
      cols: colKeys.map(function (ck) { return { key: ck, label: C.label(ck) }; }),
      colTotals: colTotals,
      grand: showAs === 'valor' ? grandV : (grandV ? 1 : 0),
      maxCell: maxCell,
      format: showAs !== 'valor' ? 'pct' : valor === 'conteo' ? 'count' : 'money',
      single: (cfg.columnas || 'ninguna') === 'ninguna'
    };
  }

  /* ---------- Escalas para mapas de calor (cuantiles de días con gasto) ---------- */

  function quantileThresholds(values, bins) {
    const v = values.filter(function (x) { return x > 0; }).sort(function (a, b) { return a - b; });
    if (!v.length) return [];
    const out = [];
    for (let i = 1; i < bins; i++) {
      const pos = (v.length - 1) * i / bins;
      const lo = Math.floor(pos), hi = Math.ceil(pos);
      out.push(v[lo] + (v[hi] - v[lo]) * (pos - lo));
    }
    return out;
  }

  function binOf(value, thresholds) {
    if (!(value > 0)) return -1;
    let i = 0;
    while (i < thresholds.length && value > thresholds[i]) i++;
    return i;
  }

  return {
    DAYS_PER_MONTH: DAYS_PER_MONTH, PERIOD_TYPES: PERIOD_TYPES, BANDS: BANDS,
    PIVOT_DIMS: PIVOT_DIMS, PIVOT_VALUES: PIVOT_VALUES, PIVOT_SHOW: PIVOT_SHOW,
    bandOf: bandOf, bounds: bounds, filterRange: filterRange,
    makePeriod: makePeriod, shiftAnchor: shiftAnchor, comparisonRange: comparisonRange, wordFor: wordFor,
    budgetForRange: budgetForRange, budgetInfo: budgetInfo,
    byCategory: byCategory, byWeekday: byWeekday, byBand: byBand, byMedio: byMedio, weekdayOrder: weekdayOrder,
    frequent: frequent, granularity: granularity, evolution: evolution, cumulative: cumulative,
    summarize: summarize, effectiveStart: effectiveStart, compareByCategory: compareByCategory, insights: insights,
    pivot: pivot, quantileThresholds: quantileThresholds, binOf: binOf
  };
});
