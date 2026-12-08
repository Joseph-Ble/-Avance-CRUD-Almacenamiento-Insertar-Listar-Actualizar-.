'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../js/metrics.js');

const TODAY = '2026-12-08'; // martes

let n = 0;
const g = (fecha, monto, categoria, extra) => Object.assign({ id: 'g' + (n++), fecha, monto, categoria, hora: '', nota: '', medio: 'yape', creado: n }, extra || {});

const DATA = [
  g('2026-11-02', 10, 'cafe', { hora: '08:00' }),
  g('2026-11-03', 20, 'delivery', { hora: '20:00' }),
  g('2026-11-20', 30, 'cafe', { hora: '08:30' }),
  g('2026-12-01', 4.5, 'cafe', { hora: '08:10', nota: 'Americano' }),
  g('2026-12-02', 4.5, 'cafe', { hora: '08:15', nota: 'Americano' }),
  g('2026-12-04', 25, 'delivery', { hora: '21:00', medio: 'tarjeta' }),
  g('2026-12-05', 6, 'snacks', { hora: '16:00' }),
  g('2026-12-05', 4.5, 'cafe', { hora: '09:00', nota: 'americano' })
];

test('períodos: día, semana, mes, año, todo y rango', () => {
  assert.deepEqual(pick(M.makePeriod('dia', TODAY, { today: TODAY })), ['2026-12-08', '2026-12-08', 1]);
  assert.deepEqual(pick(M.makePeriod('semana', TODAY, { today: TODAY, weekStart: 1 })), ['2026-12-07', '2026-12-13', 7]);
  assert.deepEqual(pick(M.makePeriod('semana', TODAY, { today: TODAY, weekStart: 0 })), ['2026-12-06', '2026-12-12', 7]);
  assert.deepEqual(pick(M.makePeriod('mes', TODAY, { today: TODAY })), ['2026-12-01', '2026-12-31', 31]);
  assert.deepEqual(pick(M.makePeriod('anio', TODAY, { today: TODAY })), ['2026-01-01', '2026-12-31', 365]);
  assert.deepEqual(pick(M.makePeriod('todo', TODAY, { today: TODAY, gastos: DATA })), ['2026-11-02', '2026-12-08', 37]);
  assert.deepEqual(pick(M.makePeriod('rango', TODAY, { today: TODAY, start: '2026-12-05', end: '2026-12-01' })), ['2026-12-01', '2026-12-05', 5]);
  function pick(p) { return [p.start, p.end, p.days]; }
});

test('el mes en curso se compara contra el mismo tramo del mes anterior', () => {
  const p = M.makePeriod('mes', TODAY, { today: TODAY });
  const c = M.comparisonRange(p, TODAY);
  assert.equal(c.start, '2026-11-01');
  assert.equal(c.end, '2026-11-08');
  assert.equal(c.partial, true);
  const nov = M.makePeriod('mes', '2026-11-15', { today: TODAY });
  const c2 = M.comparisonRange(nov, TODAY);
  assert.equal(c2.start, '2026-10-01');
  assert.equal(c2.end, '2026-10-31');
  assert.equal(c2.partial, false);
});

test('presupuesto prorrateado por día de cada mes', () => {
  assert.equal(M.budgetForRange(700, '2026-12-01', '2026-12-31'), 700);
  assert.equal(M.budgetForRange(300, '2026-11-30', '2026-12-01'), 19.68, '1 día de noviembre (300/30) + 1 de diciembre (300/31)');
  assert.equal(M.budgetForRange(0, '2026-12-01', '2026-12-31'), 0);
});

test('resumen del mes: total, promedio, proyección, días en cero y comparación', () => {
  const p = M.makePeriod('mes', TODAY, { today: TODAY });
  const s = M.summarize(DATA, p, TODAY, { presupuestoMensual: 310 }, 1);
  assert.equal(s.total, 44.5);
  assert.equal(s.count, 5);
  assert.equal(s.elapsed, 8);
  assert.equal(s.dailyAvg, 44.5 / 8);
  assert.ok(Math.abs(s.projection - 44.5 / 8 * 31) < 1e-9);
  assert.equal(s.daysWithSpend, 4);
  assert.equal(s.zeroDays, 4);
  assert.equal(s.streak, 3, 'del 6 al 8 sin gastos');
  assert.equal(s.comparison.total, 30, 'del 1 al 8 de noviembre');
  assert.ok(Math.abs(s.comparison.delta - (44.5 - 30) / 30) < 1e-9);
  assert.equal(s.budget.amount, 310);
  assert.equal(s.budget.remaining, 265.5);
  assert.equal(s.budget.daysLeft, 24);
  assert.equal(s.byCat[0].id, 'delivery');
  assert.equal(s.maxGasto.monto, 25);
});

test('los días antes del primer registro no cuentan como días en cero', () => {
  const p = M.makePeriod('anio', TODAY, { today: TODAY });
  const s = M.summarize(DATA, p, TODAY, { presupuestoMensual: 300 }, 1);
  assert.equal(s.effStart, '2026-11-02');
  assert.equal(s.elapsed, 37);
  assert.equal(s.total, 104.5);
  assert.ok(Math.abs(s.projection - (104.5 + 104.5 / 37 * 23)) < 1e-9);
  assert.equal(s.budget.amount, M.budgetForRange(300, '2026-11-02', '2026-12-31'));
});

test('promedio por día de la semana usa cuántas veces ocurrió cada día', () => {
  const p = M.makePeriod('mes', TODAY, { today: TODAY });
  const s = M.summarize(DATA, p, TODAY, {}, 1);
  const mar = s.byWeekday.find((d) => d.wd === 2);
  assert.equal(mar.occ, 2, 'martes 1 y martes 8');
  assert.equal(mar.avg, 4.5 / 2);
  assert.equal(s.byWeekday[0].wd, 1, 'empieza en lunes');
});

test('evolución diaria del mes y mensual del año', () => {
  const p = M.makePeriod('mes', TODAY, { today: TODAY });
  const ev = M.evolution(M.filterRange(DATA, p.start, p.end), p, TODAY, 1);
  assert.equal(ev.gran, 'dia');
  assert.equal(ev.buckets.length, 31);
  assert.equal(ev.buckets[4].total, 10.5);
  assert.equal(ev.buckets[10].future, true);
  const y = M.makePeriod('anio', TODAY, { today: TODAY });
  const ey = M.evolution(M.filterRange(DATA, y.start, y.end), y, TODAY, 1);
  assert.equal(ey.gran, 'mes');
  assert.equal(ey.buckets[10].total, 60);
  assert.equal(ey.buckets[11].total, 44.5);
});

test('acumulado: presupuesto desde el primer registro y sin serie vacía', () => {
  const y = M.makePeriod('anio', TODAY, { today: TODAY });
  const cu = M.cumulative(DATA, y, TODAY, 300, 1);
  assert.equal(cu.budget[9], 0, 'octubre aún no registrabas');
  assert.equal(cu.previous, null, 'sin datos en 2025');
  assert.equal(cu.current[11], 104.5);
});

test('tabla dinámica: sumas, totales y porcentajes', () => {
  const p = M.makePeriod('mes', TODAY, { today: TODAY });
  const list = M.filterRange(DATA, p.start, p.end);
  const ctx = { period: p, weekStart: 1, catLabel: (x) => x, medioLabel: (x) => x };
  const pv = M.pivot(list, { filas: 'categoria', columnas: 'medio', valor: 'suma', mostrar: 'valor' }, ctx);
  assert.equal(pv.grand, 44.5);
  const cafe = pv.rows.find((r) => r.key === 'cafe');
  assert.equal(cafe.total, 13.5);
  const pct = M.pivot(list, { filas: 'categoria', columnas: 'ninguna', valor: 'suma', mostrar: 'pctTotal' }, ctx);
  const sum = pct.rows.reduce((a, r) => a + r.total, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9);
  const cnt = M.pivot(list, { filas: 'diaSemana', columnas: 'ninguna', valor: 'conteo', mostrar: 'valor' }, ctx);
  assert.equal(cnt.rows.length, 7, 'muestra los 7 días aunque alguno esté vacío');
  assert.equal(cnt.grand, 5);
});

test('compras frecuentes agrupan por categoría, monto y nota (sin importar mayúsculas)', () => {
  const f = M.frequent(DATA, { min: 2 });
  assert.equal(f.length, 1);
  assert.equal(f[0].count, 3);
  assert.equal(f[0].monto, 4.5);
});

test('insights en lenguaje natural', () => {
  const p = M.makePeriod('mes', TODAY, { today: TODAY });
  const s = M.summarize(DATA, p, TODAY, { presupuestoMensual: 100 }, 1);
  const cat = (id) => ({ id, nombre: id, emoji: '*', limite: id === 'cafe' ? 10 : 0 });
  const ins = M.insights(s, { cat });
  const text = ins.map((i) => i.parts.map((x) => (typeof x === 'string' ? x : x.b)).join('')).join('\n');
  assert.match(text, /te pasarías del presupuesto/);
  assert.match(text, /cafe ya pasó su límite/);
  assert.match(text, /Llevas 3 días seguidos/);
});
