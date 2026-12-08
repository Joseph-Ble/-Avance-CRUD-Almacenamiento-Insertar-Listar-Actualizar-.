'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../js/util.js');

test('parseAmount entiende decimales con coma o punto', () => {
  assert.equal(U.parseAmount('3.50'), 3.5);
  assert.equal(U.parseAmount('3,50'), 3.5);
  assert.equal(U.parseAmount('3,5'), 3.5);
  assert.equal(U.parseAmount('0,500'), 0.5);
  assert.equal(U.parseAmount('S/ 1,234.50'), 1234.5);
  assert.equal(U.parseAmount('1.234,50'), 1234.5);
  assert.equal(U.parseAmount('1,234'), 1234);
  assert.equal(U.parseAmount(12.345), 12.35);
});

test('parseAmount resuelve fórmulas tipo Excel', () => {
  assert.equal(U.parseAmount('=3.5*2'), 7);
  assert.equal(U.parseAmount('12+4,50'), 16.5);
  assert.equal(U.parseAmount('(3+2)*4'), 20);
  assert.equal(U.parseAmount('2x4.5'), 9);
  assert.equal(U.parseAmount('50*10%'), 5);
  assert.equal(U.parseAmount('10/4'), 2.5);
  assert.equal(U.parseAmount('2+3*4'), 14, 'respeta la precedencia');
  assert.equal(U.parseAmount('-(2-5)'), 3);
});

test('parseAmount rechaza lo que no es número', () => {
  assert.ok(Number.isNaN(U.parseAmount('')));
  assert.ok(Number.isNaN(U.parseAmount('abc')));
  assert.ok(Number.isNaN(U.parseAmount('3+')));
  assert.ok(Number.isNaN(U.parseAmount('(3+2')));
  assert.ok(Number.isNaN(U.parseAmount('alert(1)')));
  assert.ok(Number.isNaN(U.parseAmount('1/0')));
});

test('isFormula detecta operaciones', () => {
  assert.equal(U.isFormula('3+2'), true);
  assert.equal(U.isFormula('=3'), true);
  assert.equal(U.isFormula('3.50'), false);
  assert.equal(U.isFormula('3,50'), false);
  assert.equal(U.isFormula('-3'), false);
});

test('sumMoney no acumula errores de coma flotante', () => {
  assert.equal(U.sumMoney([0.1, 0.2]), 0.3);
  assert.equal(U.sumMoney([{ m: 1.15 }, { m: 2.2 }], (x) => x.m), 3.35);
});

test('fechas: meses, semanas y conteos', () => {
  assert.equal(U.addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(U.addMonths('2026-03-31', -1), '2026-02-28');
  assert.equal(U.addMonths('2026-12-15', 1), '2027-01-15');
  assert.equal(U.startOfWeek('2026-12-08', 1), '2026-12-07');
  assert.equal(U.startOfWeek('2026-12-06', 1), '2026-11-30');
  assert.equal(U.startOfWeek('2026-12-08', 0), '2026-12-06');
  assert.equal(U.dayCount('2026-12-01', '2026-12-31'), 31);
  assert.equal(U.eachDay('2026-02-27', '2026-03-02').length, 4);
  assert.equal(U.endOfMonth('2028-02-10'), '2028-02-29');
  assert.equal(U.weekday('2026-12-08'), 2);
  assert.equal(U.isISODate('2026-02-30'), false);
  assert.equal(U.isISODate('2026-02-28'), true);
});

test('semana ISO igual que ISOWEEKNUM de Excel', () => {
  assert.deepEqual(U.isoWeek('2026-12-08'), { year: 2026, week: 50 });
  assert.deepEqual(U.isoWeek('2027-01-01'), { year: 2026, week: 53 });
  assert.deepEqual(U.isoWeek('2026-01-01'), { year: 2026, week: 1 });
  assert.deepEqual(U.isoWeek('2021-01-03'), { year: 2020, week: 53 });
});

test('criterios de filtro como en Excel', () => {
  assert.equal(U.parseCriteria('>5').test(6), true);
  assert.equal(U.parseCriteria('>5').test(5), false);
  assert.equal(U.parseCriteria('<=10').test(10), true);
  assert.equal(U.parseCriteria('3-8').test(8), true);
  assert.equal(U.parseCriteria('3-8').test(8.5), false);
  assert.equal(U.parseCriteria('<>4.5').test(4.5), false);
  assert.equal(U.parseCriteria('4,50').test(4.5), true);
  assert.equal(U.parseCriteria('hola').invalid, true);
  assert.equal(U.parseCriteria(''), null);
});

test('formato de soles', () => {
  assert.equal(U.fmtMoney(1234.5), 'S/ 1,234.50');
  assert.equal(U.fmtMoney(-3), '−S/ 3.00');
  assert.equal(U.fmtMoney(2, { sign: true }), '+S/ 2.00');
  assert.equal(U.fmtMoneyShort(12345), 'S/ 12.3K');
  assert.equal(U.fmtPct(0.256), '26%');
});
