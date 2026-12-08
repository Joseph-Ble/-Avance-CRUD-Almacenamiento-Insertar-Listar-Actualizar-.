'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/store.js');
const X = require('../js/excel.js');

// En Node no hay localStorage: el store trabaja en memoria, ideal para probar.

test('agregar sanea los datos y rechaza montos inválidos', () => {
  const g = S.addGasto({ fecha: '2026-12-08', hora: '25:99', monto: '=3.5*2', categoria: 'no-existe', nota: '  café   con   leche ', medio: 'bitcoin' });
  assert.equal(g.monto, 7);
  assert.equal(g.hora, '');
  assert.equal(g.categoria, 'otros');
  assert.equal(g.nota, 'café con leche');
  assert.equal(g.medio, 'otro');
  assert.equal(S.addGasto({ fecha: '2026-12-08', monto: 0, categoria: 'cafe' }), null);
  assert.equal(S.addGasto({ fecha: '2026-13-01', monto: 3, categoria: 'cafe' }), null);
});

test('editar, duplicar, eliminar y deshacer', () => {
  const g = S.addGasto({ fecha: '2026-12-07', monto: 4.5, categoria: 'cafe', medio: 'yape' });
  const before = S.state.gastos.length;
  S.updateGasto(g.id, { monto: 5 });
  assert.equal(S.getGasto(g.id).monto, 5);
  S.undo();
  assert.equal(S.getGasto(g.id).monto, 4.5);
  const copies = S.duplicateGastos([g.id]);
  assert.equal(S.state.gastos.length, before + 1);
  assert.notEqual(copies[0].id, g.id);
  S.deleteGastos([g.id, copies[0].id]);
  assert.equal(S.state.gastos.length, before - 1);
  S.undo();
  assert.equal(S.state.gastos.length, before + 1);
});

test('borrar una categoría mueve sus gastos a Otros', () => {
  const c = S.addCategoria({ nombre: 'Chifa', emoji: '🥡' });
  const g = S.addGasto({ fecha: '2026-12-06', monto: 12, categoria: c.id });
  assert.equal(S.cat(g.categoria).nombre, 'Chifa');
  const moved = S.deleteCategoria(c.id);
  assert.equal(moved, 1);
  assert.equal(S.getGasto(g.id).categoria, 'otros');
  assert.equal(S.deleteCategoria('otros'), 0, 'Otros no se puede borrar');
});

test('importar filas omite duplicados y crea categorías nuevas', () => {
  const rows = [
    { fecha: '2026-12-01', hora: '08:00', monto: 3, categoriaNombre: 'café', nota: 'x', medio: 'yape' },
    { fecha: '2026-12-01', hora: '08:00', monto: 3, categoriaNombre: 'Café', nota: 'X', medio: 'yape' },
    { fecha: '2026-12-02', hora: '', monto: 15, categoriaNombre: 'Gimnasio', nota: '', medio: 'tarjeta' }
  ];
  const r = S.importRows(rows);
  assert.equal(r.added, 2);
  assert.equal(r.dup, 1);
  assert.deepEqual(r.created, ['Gimnasio']);
  const again = S.importRows(rows);
  assert.equal(again.added, 0);
});

test('respaldo: exportar y restaurar combinando sin duplicar', () => {
  const backup = JSON.parse(JSON.stringify(S.exportBackup()));
  const count = S.state.gastos.length;
  const a = S.analyzeBackup(backup);
  assert.equal(a.nuevos, 0);
  S.restoreBackup(a, 'combinar');
  assert.equal(S.state.gastos.length, count);
  assert.throws(() => S.analyzeBackup({ hola: 1 }));
});

test('datos de ejemplo se pueden quitar sin tocar los reales', () => {
  const real = S.state.gastos.length;
  const n = S.loadDemo('2026-12-08');
  assert.ok(n > 100);
  assert.equal(S.demoCount(), n);
  S.removeDemo();
  assert.equal(S.state.gastos.length, real);
});

test('CSV con punto y coma, comillas y decimales con coma', () => {
  const csv = '﻿Fecha;Hora;Categoría;Nota;Monto\n06/12/2026;7:40 pm;Café;"Capuchino; grande";"12,50"\n2026-12-07;08:05;Snacks;;3\n;;;;\nTotal;;;;15,50\n';
  const m = X.parseCSV(csv);
  assert.equal(m[1][3], 'Capuchino; grande');
  const r = X.rowsFromMatrix(m);
  assert.equal(r.rows.length, 2);
  assert.deepEqual(r.rows[0], { fecha: '2026-12-06', hora: '19:40', monto: 12.5, categoriaNombre: 'Café', nota: 'Capuchino; grande', medio: 'otro' });
  assert.equal(r.rows[1].fecha, '2026-12-07');
  assert.equal(r.skipped, 0, 'la fila Total no cuenta como error');
});

test('fechas y horas de Excel (Date UTC, serial y texto)', () => {
  assert.equal(X.parseDateValue(new Date(Date.UTC(2026, 11, 8))), '2026-12-08');
  assert.equal(X.parseDateValue(46364), '2026-12-08');
  assert.equal(X.parseDateValue('8/12/26'), '2026-12-08');
  assert.equal(X.parseDateValue('12/25/2026'), '2026-12-25', 'si el mes es > 12 se asume formato EE. UU.');
  assert.equal(X.parseDateValue({ formula: 'TODAY()', result: new Date(Date.UTC(2026, 0, 2)) }), '2026-01-02');
  assert.equal(X.parseTimeValue(0.5), '12:00');
  assert.equal(X.parseTimeValue(new Date(Date.UTC(1899, 11, 30, 7, 40))), '07:40');
  assert.equal(X.parseMedio('Yape / Plin'), 'yape');
  assert.equal(X.parseMedio('Tarjeta de crédito'), 'tarjeta');
});

test('sin encabezados reconocibles da un error claro', () => {
  assert.throws(() => X.rowsFromMatrix([['a', 'b'], [1, 2]]), /Fecha/);
});
