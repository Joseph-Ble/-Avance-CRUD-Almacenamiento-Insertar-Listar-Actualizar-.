/* Gastos Hormiga · Excel: exporta un libro con fórmulas vivas e importa desde Excel/CSV.
 * buildWorkbook() recibe el constructor de ExcelJS para poder probarse también en Node. */
(function (root, name, deps, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory.apply(null, deps.map(function (d) { return require('./' + d + '.js'); }));
  } else {
    root.GH = root.GH || {};
    root.GH[name] = factory.apply(null, deps.map(function (d) { return root.GH[d]; }));
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, 'excel', ['util', 'metrics'], function (U, M) {
  'use strict';

  const C = {
    head: 'FF2370CD', headDark: 'FF1B64BE', headText: 'FFFFFFFF', zebra: 'FFF5F8FC',
    border: 'FFE2E7EE', ink2: 'FF666666', total: 'FFE6F0FC', title: 'FF191919',
    scaleLow: 'FFFFFFFF', scaleHigh: 'FF6AABF1'
  };

  /* Fuente con nombre explícito: sin él, LibreOffice/Numbers pueden caer en una serif. */
  function F(o) { return Object.assign({ name: 'Calibri', size: 11, family: 2 }, o); }

  function utcDate(iso) { return new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10))); }
  function timeFraction(hm) { return U.isHM(hm) ? (+hm.slice(0, 2) * 60 + +hm.slice(3, 5)) / 1440 : null; }
  function colLetter(n) { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
  function f(formula, result) { return { formula: formula, result: result }; }

  /* numeric: número de columna desde la que todo es numérico, o un Set de columnas numéricas. */
  function styleHeader(row, numeric) {
    row.height = 30;
    row.eachCell(function (c, col) {
      const isNum = numeric instanceof Set ? numeric.has(col) : (numeric ? col >= numeric : false);
      c.font = F({ bold: true, color: { argb: C.headText } });
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.head } };
      c.alignment = { vertical: 'middle', horizontal: isNum ? 'right' : 'left', wrapText: true };
      c.border = { bottom: { style: 'thin', color: { argb: C.headDark } } };
    });
  }

  function printSetup(ws, landscape) {
    ws.pageSetup = { orientation: landscape ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9,
      margins: { left: 0.5, right: 0.5, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 } };
  }

  function styleBody(ws, fromRow, toRow, ncols) {
    for (let r = fromRow; r <= toRow; r++) {
      const row = ws.getRow(r);
      for (let c = 1; c <= ncols; c++) {
        const cell = row.getCell(c);
        cell.border = { bottom: { style: 'hair', color: { argb: C.border } } };
        if ((r - fromRow) % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.zebra } };
      }
    }
  }

  function styleTotal(row, ncols) {
    for (let c = 1; c <= ncols; c++) {
      const cell = row.getCell(c);
      cell.font = F({ bold: true });
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.total } };
      cell.border = { top: { style: 'thin', color: { argb: C.head } } };
    }
  }

  function colorScale(ws, ref) {
    ws.addConditionalFormatting({
      ref: ref,
      rules: [{ type: 'colorScale', priority: 1, cfvo: [{ type: 'min' }, { type: 'max' }], color: [{ argb: C.scaleLow }, { argb: C.scaleHigh }] }]
    });
  }

  function title(ws, text, sub, ncols) {
    ws.getCell('A1').value = text;
    ws.getCell('A1').font = F({ bold: true, size: 15, color: { argb: C.title } });
    if (ncols > 1) ws.mergeCells(1, 1, 1, ncols);
    if (sub) {
      ws.getCell('A2').value = sub;
      ws.getCell('A2').font = F({ color: { argb: C.ink2 }, size: 10 });
      if (ncols > 1) ws.mergeCells(2, 1, 2, ncols);
    }
  }

  function sumC(list) { return U.sumMoney(list, function (g) { return g.monto; }); }

  /* d: { gastos, period, today, ajustes, cat(id), medio(id), weekStart, scopeLabel, pivot } */
  function buildWorkbook(ExcelJS, d) {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Gastos Hormiga';
    wb.created = new Date();
    wb.calcProperties.fullCalcOnLoad = true;

    const sym = String(d.ajustes.moneda || 'S/').replace(/"/g, '');
    const MONEY = '"' + sym + '" #,##0.00';
    const DATE = 'dd/mm/yyyy';
    const PCT = '0.0%';
    const p = d.period;
    const today = d.today;
    const list = d.gastos.slice().sort(function (a, b) {
      return a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : (a.hora || '') < (b.hora || '') ? -1 : (a.hora || '') > (b.hora || '') ? 1 : 0;
    });
    const total = sumC(list);
    const monthly = d.ajustes.presupuestoMensual > 0 ? d.ajustes.presupuestoMensual : 0;
    const catName = function (id) { return d.cat(id).nombre; };

    const wsR = wb.addWorksheet('Resumen', { properties: { tabColor: { argb: C.head } }, views: [{ showGridLines: false }] });
    const wsG = wb.addWorksheet('Gastos', { views: [{ state: 'frozen', ySplit: 1 }] });
    const wsD = wb.addWorksheet('Por día', { views: [{ state: 'frozen', ySplit: 1 }] });
    const wsS = wb.addWorksheet('Por semana', { views: [{ state: 'frozen', ySplit: 1 }] });
    const wsM = wb.addWorksheet('Por mes', { views: [{ state: 'frozen', ySplit: 1 }] });
    const wsX = wb.addWorksheet('Categoría x Mes', { views: [{ state: 'frozen', xSplit: 1, ySplit: 2 }] });

    printSetup(wsR, false);
    printSetup(wsG, true);
    printSetup(wsD, false);
    printSetup(wsS, true);
    printSetup(wsM, true);
    printSetup(wsX, true);

    /* ----- Gastos (detalle) ----- */
    wsG.columns = [
      { header: 'Fecha', key: 'fecha', width: 12, style: { numFmt: DATE } },
      { header: 'Hora', key: 'hora', width: 8, style: { numFmt: 'hh:mm' } },
      { header: 'Día', key: 'dia', width: 11 },
      { header: 'Categoría', key: 'categoria', width: 22 },
      { header: 'Nota', key: 'nota', width: 30 },
      { header: 'Medio de pago', key: 'medio', width: 14 },
      { header: 'Monto', key: 'monto', width: 13, style: { numFmt: MONEY } },
      { header: 'Semana', key: 'semana', width: 10 },
      { header: 'Mes', key: 'mes', width: 9 }
    ];
    list.forEach(function (g) {
      const w = U.isoWeek(g.fecha);
      wsG.addRow({
        fecha: utcDate(g.fecha),
        hora: timeFraction(g.hora),
        dia: U.cap(U.DIAS[U.weekday(g.fecha)]),
        categoria: catName(g.categoria),
        nota: g.nota || '',
        medio: d.medio(g.medio).nombre,
        monto: g.monto,
        semana: w.year + '-S' + U.pad2(w.week),
        mes: g.fecha.slice(0, 7)
      });
    });
    styleHeader(wsG.getRow(1), new Set([7]));
    [2, 8, 9].forEach(function (c) {
      wsG.getColumn(c).alignment = { horizontal: 'center' };
      wsG.getRow(1).getCell(c).alignment = { vertical: 'middle', horizontal: 'center' };
    });
    styleBody(wsG, 2, list.length + 1, 9);
    wsG.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(2, list.length + 1), column: 9 } };

    /* ----- Por día ----- */
    const dStart = p.start, dEnd = p.end;
    const days = U.eachDay(dStart, dEnd);
    const dayTot = new Map(), dayCnt = new Map();
    list.forEach(function (g) {
      dayTot.set(g.fecha, (dayTot.get(g.fecha) || 0) + Math.round(g.monto * 100));
      dayCnt.set(g.fecha, (dayCnt.get(g.fecha) || 0) + 1);
    });
    const dCols = [
      { header: 'Fecha', width: 12, style: { numFmt: DATE } },
      { header: 'Día', width: 11 },
      { header: 'Total', width: 13, style: { numFmt: MONEY } },
      { header: 'N° gastos', width: 10, style: { numFmt: '0' } },
      { header: 'Acumulado', width: 14, style: { numFmt: MONEY } }
    ];
    if (monthly) {
      dCols.push({ header: 'Presupuesto diario', width: 18, style: { numFmt: MONEY } });
      dCols.push({ header: 'Diferencia (+ = te sobró)', width: 22, style: { numFmt: MONEY } });
    }
    wsD.columns = dCols;
    let acc = 0;
    days.forEach(function (day, i) {
      const r = i + 2;
      const t = (dayTot.get(day) || 0) / 100;
      acc += Math.round(t * 100);
      const row = [
        utcDate(day),
        U.cap(U.DIAS[U.weekday(day)]),
        f('SUMIFS(Gastos!$G:$G,Gastos!$A:$A,$A' + r + ')', t),
        f('COUNTIFS(Gastos!$A:$A,$A' + r + ')', dayCnt.get(day) || 0),
        f('SUM($C$2:C' + r + ')', acc / 100)
      ];
      if (monthly) {
        const bd = U.round2(monthly / U.daysInMonth(+day.slice(0, 4), +day.slice(5, 7)));
        row.push(bd);
        row.push(f('F' + r + '-C' + r, U.round2(bd - t)));
      }
      wsD.addRow(row);
    });
    styleHeader(wsD.getRow(1), 3);
    styleBody(wsD, 2, days.length + 1, dCols.length);
    if (days.length) colorScale(wsD, 'C2:C' + (days.length + 1));
    const dTotRow = wsD.addRow(['Total', '', f('SUM(C2:C' + (days.length + 1) + ')', total), f('SUM(D2:D' + (days.length + 1) + ')', list.length)]);
    styleTotal(dTotRow, dCols.length);
    wsD.autoFilter = { from: { row: 1, column: 1 }, to: { row: days.length + 1, column: dCols.length } };

    /* ----- Por semana ----- */
    const ws0 = d.weekStart == null ? 1 : d.weekStart;
    wsS.columns = [
      { header: 'Desde', width: 12, style: { numFmt: DATE } },
      { header: 'Hasta', width: 12, style: { numFmt: DATE } },
      { header: 'Semana', width: 22 },
      { header: 'Total', width: 13, style: { numFmt: MONEY } },
      { header: 'N° gastos', width: 10, style: { numFmt: '0' } },
      { header: 'Promedio diario', width: 15, style: { numFmt: MONEY } }
    ].concat(monthly ? [{ header: 'Presupuesto', width: 14, style: { numFmt: MONEY } }, { header: 'Diferencia (+ = te sobró)', width: 22, style: { numFmt: MONEY } }] : []);
    let w = U.startOfWeek(dStart, ws0);
    let sr = 2;
    while (w <= dEnd) {
      const a = U.maxISO(w, dStart), b = U.minISO(U.addDays(w, 6), dEnd);
      const wl = M.filterRange(list, a, b);
      const wt = sumC(wl);
      const iw = U.isoWeek(w);
      const row = [
        utcDate(a), utcDate(b), 'S' + U.pad2(iw.week) + ' · ' + U.fmtRange(a, b),
        f('SUMIFS(Gastos!$G:$G,Gastos!$A:$A,">="&$A' + sr + ',Gastos!$A:$A,"<="&$B' + sr + ')', wt),
        f('COUNTIFS(Gastos!$A:$A,">="&$A' + sr + ',Gastos!$A:$A,"<="&$B' + sr + ')', wl.length),
        f('IFERROR(D' + sr + '/(B' + sr + '-A' + sr + '+1),0)', wt / U.dayCount(a, b))
      ];
      if (monthly) {
        const bw = M.budgetForRange(monthly, a, b);
        row.push(bw);
        row.push(f('G' + sr + '-D' + sr, U.round2(bw - wt)));
      }
      wsS.addRow(row);
      sr++;
      w = U.addDays(w, 7);
    }
    styleHeader(wsS.getRow(1), 4);
    styleBody(wsS, 2, sr - 1, monthly ? 8 : 6);
    if (sr > 2) colorScale(wsS, 'D2:D' + (sr - 1));
    styleTotal(wsS.addRow(['Total', '', '', f('SUM(D2:D' + (sr - 1) + ')', total), f('SUM(E2:E' + (sr - 1) + ')', list.length)]), monthly ? 8 : 6);

    /* ----- Por mes ----- */
    wsM.columns = [
      { header: 'Mes', width: 16, style: { numFmt: 'mmmm yyyy' } },
      { header: 'Desde', width: 12, style: { numFmt: DATE } },
      { header: 'Hasta', width: 12, style: { numFmt: DATE } },
      { header: 'Total', width: 13, style: { numFmt: MONEY } },
      { header: 'N° gastos', width: 10, style: { numFmt: '0' } },
      { header: 'Promedio diario', width: 15, style: { numFmt: MONEY } }
    ].concat(monthly ? [{ header: 'Presupuesto', width: 14, style: { numFmt: MONEY } }, { header: 'Diferencia (+ = te sobró)', width: 22, style: { numFmt: MONEY } }] : []);
    const months = [];
    let m = U.startOfMonth(dStart);
    while (m <= dEnd) { months.push(m); m = U.addMonths(m, 1); }
    months.forEach(function (ms, i) {
      const r = i + 2;
      const a = U.maxISO(ms, dStart), b = U.minISO(U.endOfMonth(ms), dEnd);
      const ml = M.filterRange(list, a, b);
      const mt = sumC(ml);
      const row = [
        utcDate(ms), utcDate(a), utcDate(b),
        f('SUMIFS(Gastos!$G:$G,Gastos!$A:$A,">="&$B' + r + ',Gastos!$A:$A,"<="&$C' + r + ')', mt),
        f('COUNTIFS(Gastos!$A:$A,">="&$B' + r + ',Gastos!$A:$A,"<="&$C' + r + ')', ml.length),
        f('IFERROR(D' + r + '/(C' + r + '-B' + r + '+1),0)', mt / U.dayCount(a, b))
      ];
      if (monthly) {
        const bm = M.budgetForRange(monthly, a, b);
        row.push(bm);
        row.push(f('G' + r + '-D' + r, U.round2(bm - mt)));
      }
      wsM.addRow(row);
    });
    styleHeader(wsM.getRow(1), 4);
    styleBody(wsM, 2, months.length + 1, monthly ? 8 : 6);
    if (months.length > 1) colorScale(wsM, 'D2:D' + (months.length + 1));
    styleTotal(wsM.addRow(['Total', '', '', f('SUM(D2:D' + (months.length + 1) + ')', total), f('SUM(E2:E' + (months.length + 1) + ')', list.length)]), monthly ? 8 : 6);

    /* ----- Categoría x Mes (matriz con SUMIFS sobre la columna Mes) ----- */
    const cats = M.byCategory(list);
    wsX.getCell('A1').value = 'Gasto por categoría y mes';
    wsX.getCell('A1').font = F({ bold: true, size: 13 });
    const xHead = ['Categoría'].concat(months.map(function (ms) { return ms.slice(0, 7); })).concat(['Total']);
    const hr = wsX.getRow(2);
    hr.values = xHead;
    styleHeader(hr, 2);
    wsX.getColumn(1).width = 24;
    const nM = months.length;
    cats.forEach(function (c, i) {
      const r = i + 3;
      const row = wsX.getRow(r);
      row.getCell(1).value = catName(c.id);
      months.forEach(function (ms, j) {
        const col = colLetter(j + 2);
        const val = sumC(list.filter(function (g) { return g.categoria === c.id && g.fecha.slice(0, 7) === ms.slice(0, 7); }));
        const cell = row.getCell(j + 2);
        cell.value = f('SUMIFS(Gastos!$G:$G,Gastos!$D:$D,$A' + r + ',Gastos!$I:$I,' + col + '$2)', val);
        cell.numFmt = MONEY;
      });
      const tc = row.getCell(nM + 2);
      tc.value = f('SUM(B' + r + ':' + colLetter(nM + 1) + r + ')', c.total);
      tc.numFmt = MONEY;
      tc.font = F({ bold: true });
    });
    for (let j = 2; j <= nM + 2; j++) wsX.getColumn(j).width = 13;
    styleBody(wsX, 3, cats.length + 2, nM + 2);
    if (cats.length && nM) colorScale(wsX, 'B3:' + colLetter(nM + 1) + (cats.length + 2));
    const xt = wsX.getRow(cats.length + 3);
    xt.getCell(1).value = 'Total';
    for (let j = 2; j <= nM + 2; j++) {
      const col = colLetter(j);
      const val = j <= nM + 1 ? sumC(list.filter(function (g) { return g.fecha.slice(0, 7) === months[j - 2].slice(0, 7); })) : total;
      xt.getCell(j).value = f('SUM(' + col + '3:' + col + (cats.length + 2) + ')', val);
      xt.getCell(j).numFmt = MONEY;
    }
    styleTotal(xt, nM + 2);

    /* ----- Resumen ----- */
    const s = M.summarize(d.allGastos || list, p, today, d.ajustes, ws0);
    wsR.columns = [{ width: 34 }, { width: 18 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 18 }, { width: 22 }];
    title(wsR, 'Gastos Hormiga · Reporte de gastos',
      (d.scopeLabel || p.label) + ' (' + U.fmtDMY(p.start) + ' – ' + U.fmtDMY(p.end) + ')', 7);
    wsR.getCell('A3').value = 'Generado el ' + U.fmtDMY(today) + ' a las ' + U.nowHM() + '. Las fórmulas se recalculan si editas la hoja «Gastos».';
    wsR.getCell('A3').font = F({ italic: true, size: 9, color: { argb: C.ink2 } });
    wsR.mergeCells(3, 1, 3, 7);

    const kpiHead = wsR.getRow(5);
    kpiHead.values = ['Indicador', 'Valor', 'Cómo se calcula'];
    styleHeader(kpiHead, new Set([2]));
    kpiHead.getCell(3).alignment = { vertical: 'middle', indent: 1 };
    wsR.mergeCells(5, 3, 5, 7);
    const refs = {};
    let r = 6;
    const kpi = function (key, label, value, fmt, how) {
      const row = wsR.getRow(r);
      row.getCell(1).value = label;
      row.getCell(2).value = value;
      row.getCell(2).numFmt = fmt;
      row.getCell(2).alignment = { horizontal: 'right' };
      row.getCell(3).value = how || '';
      row.getCell(3).font = F({ size: 9, color: { argb: C.ink2 } });
      row.getCell(3).alignment = { indent: 1, vertical: 'middle' };
      wsR.mergeCells(r, 3, r, 7);
      refs[key] = 'B' + r;
      r++;
    };
    kpi('total', 'Total gastado', f('SUM(Gastos!G:G)', total), MONEY, 'Suma de la columna Monto (hoja Gastos)');
    kpi('count', 'Número de gastos', f('COUNT(Gastos!G:G)', list.length), '0', 'Cantidad de compras registradas');
    kpi('ticket', 'Gasto promedio por compra', f('IFERROR(AVERAGE(Gastos!G:G),0)', list.length ? total / list.length : 0), MONEY, 'Total ÷ número de gastos');
    kpi('max', 'Gasto más alto', f('IFERROR(MAX(Gastos!G:G),0)', s.maxGasto ? s.maxGasto.monto : 0), MONEY, s.maxGasto ? catName(s.maxGasto.categoria) + (s.maxGasto.nota ? ' · ' + s.maxGasto.nota : '') + ' · ' + U.fmtDMY(s.maxGasto.fecha) : '');
    kpi('days', 'Días del período', p.days, '0', '');
    kpi('elapsed', 'Días transcurridos', s.elapsed, '0',
      (s.partialStart ? 'Desde tu primer registro (' + U.fmtDMY(s.effStart) + ')' : 'Desde el ' + U.fmtDMY(p.start)) + (s.inProgress ? ' hasta hoy, ' + U.fmtDMY(today) : ' hasta el ' + U.fmtDMY(p.end)));
    kpi('daily', 'Promedio diario', f('IFERROR(' + refs.total + '/' + refs.elapsed + ',0)', s.dailyAvg || 0), MONEY, 'Total ÷ días transcurridos');
    kpi('zero', 'Días sin gastos hormiga', s.zeroDays, '0', 'Días transcurridos sin ninguna compra');
    if (s.projection != null) {
      const rest = U.diffDays(today, p.end);
      kpi('proj', 'Proyección al cierre', f(refs.total + '+' + refs.daily + '*' + rest, s.projection), MONEY, 'Total + promedio diario × ' + rest + ' días que faltan');
    }
    kpi('month', 'Equivale al mes', f(refs.daily + '*30.44', (s.dailyAvg || 0) * 30.44), MONEY, 'Promedio diario × 30.44 días');
    kpi('year', 'Equivale al año', f(refs.daily + '*365', (s.dailyAvg || 0) * 365), MONEY, 'Promedio diario × 365 días');
    if (s.budget) {
      kpi('budget', 'Presupuesto del período', s.budget.amount, MONEY, 'Presupuesto mensual de ' + U.fmtMoney(monthly) + ' prorrateado a los días del período');
      kpi('left', 'Disponible', f(refs.budget + '-' + refs.total, U.round2(s.budget.amount - total)), MONEY + ';[Red]-' + MONEY, 'Presupuesto − total gastado');
      kpi('used', '% del presupuesto usado', f('IFERROR(' + refs.total + '/' + refs.budget + ',0)', s.budget.ratio), PCT, '');
    }
    if (s.comparison) {
      kpi('prev', 'Período anterior (' + U.fmtRange(s.comparison.start, s.comparison.end) + ')', s.comparison.total, MONEY, s.comparison.partial ? 'Mismo tramo de días, para comparar justo' : '');
      kpi('var', 'Variación vs período anterior', f('IFERROR(' + refs.total + '/' + refs.prev + '-1,0)', s.comparison.delta || 0), '+0.0%;-0.0%;0.0%', 'Positivo = gastaste más');
    }
    styleBody(wsR, 6, r - 1, 2);
    for (let i = 6; i < r; i++) wsR.getRow(i).getCell(1).font = F({ bold: true });

    /* Tabla por categoría */
    r += 1;
    wsR.getCell('A' + r).value = 'Por categoría';
    wsR.getCell('A' + r).font = F({ bold: true, size: 12 });
    r++;
    const catHeadRow = r;
    wsR.getRow(r).values = ['Categoría', 'Total', 'N° gastos', 'Promedio', '% del total', 'Límite del período', 'Diferencia (+ = te sobró)'];
    styleHeader(wsR.getRow(r), 2);
    r++;
    const firstCat = r;
    cats.forEach(function (c) {
      const row = wsR.getRow(r);
      const lim = d.cat(c.id).limite > 0 ? M.budgetForRange(d.cat(c.id).limite, p.start, p.end) : null;
      row.values = [
        catName(c.id),
        f('SUMIFS(Gastos!$G:$G,Gastos!$D:$D,$A' + r + ')', c.total),
        f('COUNTIFS(Gastos!$D:$D,$A' + r + ')', c.count),
        f('IFERROR(B' + r + '/C' + r + ',0)', c.avg),
        f('IFERROR(B' + r + '/' + refs.total.replace('B', '$B$') + ',0)', c.share),
        lim,
        lim != null ? f('F' + r + '-B' + r, U.round2(lim - c.total)) : null
      ];
      row.getCell(2).numFmt = MONEY;
      row.getCell(3).numFmt = '0';
      row.getCell(4).numFmt = MONEY;
      row.getCell(5).numFmt = PCT;
      row.getCell(6).numFmt = MONEY;
      row.getCell(7).numFmt = MONEY + ';[Red]-' + MONEY;
      r++;
    });
    const lastCat = r - 1;
    if (cats.length) {
      styleBody(wsR, firstCat, lastCat, 7);
      colorScale(wsR, 'B' + firstCat + ':B' + lastCat);
    }
    const catTot = wsR.getRow(r);
    catTot.values = ['Total', f('SUM(B' + firstCat + ':B' + Math.max(firstCat, lastCat) + ')', total), f('SUM(C' + firstCat + ':C' + Math.max(firstCat, lastCat) + ')', list.length),
      f('IFERROR(B' + r + '/C' + r + ',0)', list.length ? total / list.length : 0), f('SUM(E' + firstCat + ':E' + Math.max(firstCat, lastCat) + ')', total ? 1 : 0)];
    catTot.getCell(2).numFmt = MONEY;
    catTot.getCell(4).numFmt = MONEY;
    catTot.getCell(5).numFmt = PCT;
    styleTotal(catTot, 7);
    r += 2;

    /* Por medio de pago */
    wsR.getCell('A' + r).value = 'Por medio de pago';
    wsR.getCell('A' + r).font = F({ bold: true, size: 12 });
    r++;
    wsR.getRow(r).values = ['Medio de pago', 'Total', 'N° gastos', 'Promedio', '% del total'];
    styleHeader(wsR.getRow(r), 2);
    r++;
    const firstMed = r;
    M.byMedio(list).forEach(function (e) {
      const row = wsR.getRow(r);
      row.values = [
        d.medio(e.id).nombre,
        f('SUMIFS(Gastos!$G:$G,Gastos!$F:$F,$A' + r + ')', e.total),
        f('COUNTIFS(Gastos!$F:$F,$A' + r + ')', e.count),
        f('IFERROR(B' + r + '/C' + r + ',0)', e.total / e.count),
        f('IFERROR(B' + r + '/' + refs.total.replace('B', '$B$') + ',0)', total ? e.total / total : 0)
      ];
      row.getCell(2).numFmt = MONEY;
      row.getCell(3).numFmt = '0';
      row.getCell(4).numFmt = MONEY;
      row.getCell(5).numFmt = PCT;
      r++;
    });
    if (r > firstMed) styleBody(wsR, firstMed, r - 1, 5);

    /* ----- Tabla dinámica (tal como la configuraste en la app) ----- */
    if (d.pivot && d.pivot.result && d.pivot.result.rows.length) {
      const pv = d.pivot.result;
      const wsP = wb.addWorksheet('Tabla dinámica', { views: [{ state: 'frozen', xSplit: 1, ySplit: 3 }] });
      printSetup(wsP, true);
      wsP.getCell('A1').value = 'Tabla dinámica';
      wsP.getCell('A1').font = F({ bold: true, size: 13 });
      wsP.getCell('A2').value = d.pivot.description;
      wsP.getCell('A2').font = F({ size: 9, color: { argb: C.ink2 } });
      const fmt = pv.format === 'pct' ? PCT : pv.format === 'count' ? '0' : MONEY;
      const head = [d.pivot.rowName].concat(pv.single ? [d.pivot.valueName] : pv.cols.map(function (c) { return c.label; }).concat(['Total']));
      wsP.getRow(3).values = head;
      styleHeader(wsP.getRow(3), 2);
      let pr = 4;
      pv.rows.forEach(function (row) {
        const vals = [row.label].concat(pv.single ? [row.cells[0]] : row.cells.concat([row.total]));
        wsP.getRow(pr).values = vals.map(function (v) { return v == null ? null : v; });
        for (let j = 2; j <= vals.length; j++) wsP.getRow(pr).getCell(j).numFmt = fmt;
        pr++;
      });
      styleBody(wsP, 4, pr - 1, head.length);
      const ncell = pv.single ? 1 : pv.cols.length;
      colorScale(wsP, 'B4:' + colLetter(ncell + 1) + (pr - 1));
      const totRow = wsP.getRow(pr);
      totRow.values = ['Total'].concat(pv.single ? [pv.grand] : pv.colTotals.concat([pv.grand]));
      for (let j = 2; j <= head.length; j++) totRow.getCell(j).numFmt = fmt;
      styleTotal(totRow, head.length);
      wsP.getColumn(1).width = 26;
      for (let j = 2; j <= head.length; j++) wsP.getColumn(j).width = 14;
    }

    return wb;
  }

  function fileName(p) {
    return 'gastos-hormiga_' + p.start + '_al_' + p.end + '.xlsx';
  }

  /* ---------- Importación ---------- */

  const ALIASES = {
    fecha: ['fecha', 'date', 'fecha de gasto', 'fecha gasto', 'dia y fecha'],
    hora: ['hora', 'time', 'hora de gasto'],
    monto: ['monto', 'importe', 'precio', 'valor', 'total', 'amount', 'costo', 'gasto', 'monto (s/)', 'soles'],
    categoria: ['categoria', 'category', 'tipo', 'rubro', 'clase'],
    nota: ['nota', 'descripcion', 'detalle', 'concepto', 'note', 'comentario', 'notas', 'producto'],
    medio: ['medio', 'medio de pago', 'metodo', 'metodo de pago', 'pago', 'forma de pago', 'cuenta']
  };

  function cellText(v) {
    if (v == null) return '';
    if (v instanceof Date) return v;
    if (typeof v === 'object') {
      if ('result' in v) return cellText(v.result);
      if (Array.isArray(v.richText)) return v.richText.map(function (t) { return t.text; }).join('');
      if ('text' in v) return String(v.text);
      return '';
    }
    return v;
  }

  function isoFromUTCDate(dt) {
    return dt.getUTCFullYear() + '-' + U.pad2(dt.getUTCMonth() + 1) + '-' + U.pad2(dt.getUTCDate());
  }

  function parseDateValue(v) {
    v = cellText(v);
    if (v instanceof Date) return isNaN(v) ? null : isoFromUTCDate(v);
    if (typeof v === 'number' && v > 20000 && v < 80000) return isoFromUTCDate(new Date(Math.round((Math.floor(v) - 25569) * 86400000)));
    const s = String(v).trim();
    if (!s) return null;
    let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
    if (m) { const iso = m[1] + '-' + U.pad2(+m[2]) + '-' + U.pad2(+m[3]); return U.isISODate(iso) ? iso : null; }
    m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/.exec(s);
    if (m) {
      let dd = +m[1], mm = +m[2];
      let yy = +m[3];
      if (yy < 100) yy += 2000;
      if (mm > 12 && dd <= 12) { const t = dd; dd = mm; mm = t; }
      const iso = yy + '-' + U.pad2(mm) + '-' + U.pad2(dd);
      return U.isISODate(iso) ? iso : null;
    }
    return null;
  }

  function parseTimeValue(v) {
    v = cellText(v);
    if (v instanceof Date) return isNaN(v) ? '' : U.pad2(v.getUTCHours()) + ':' + U.pad2(v.getUTCMinutes());
    if (typeof v === 'number') {
      const frac = v - Math.floor(v);
      if (frac === 0 && v !== 0) return '';
      const mins = Math.round(frac * 1440) % 1440;
      return U.pad2(Math.floor(mins / 60)) + ':' + U.pad2(mins % 60);
    }
    const m = /^(\d{1,2})[:.h](\d{2})\s*(a\.?\s*m\.?|p\.?\s*m\.?)?/i.exec(String(v).trim());
    if (!m) return '';
    let hh = +m[1];
    const pm = m[3] && /p/i.test(m[3]);
    const am = m[3] && /a/i.test(m[3]);
    if (pm && hh < 12) hh += 12;
    if (am && hh === 12) hh = 0;
    const out = U.pad2(hh) + ':' + m[2];
    return U.isHM(out) ? out : '';
  }

  function parseMedio(v) {
    const s = U.norm(cellText(v));
    if (!s) return 'otro';
    if (/yape|plin|tunki|bim|transfer/.test(s)) return 'yape';
    if (/efect|cash|sencillo/.test(s)) return 'efectivo';
    if (/tarj|credit|debit|visa|master|card/.test(s)) return 'tarjeta';
    return 'otro';
  }

  function findHeader(matrix) {
    for (let r = 0; r < Math.min(matrix.length, 15); r++) {
      const row = matrix[r] || [];
      const map = {};
      row.forEach(function (cell, ci) {
        const t = U.norm(cellText(cell)).replace(/[:*]/g, '').trim();
        if (!t) return;
        Object.keys(ALIASES).forEach(function (k) {
          if (map[k] == null && ALIASES[k].indexOf(t) >= 0) map[k] = ci;
        });
      });
      if (map.fecha != null && map.monto != null) return { row: r, map: map };
    }
    return null;
  }

  /* matrix: filas de celdas (valores de ExcelJS o texto de CSV). */
  function rowsFromMatrix(matrix) {
    const head = findHeader(matrix);
    if (!head) throw new Error('No encontré los encabezados. La primera fila debe tener al menos «Fecha» y «Monto».');
    const map = head.map;
    const rows = [];
    let skipped = 0;
    for (let r = head.row + 1; r < matrix.length; r++) {
      const row = matrix[r] || [];
      if (!row.some(function (c) { return String(cellText(c) == null ? '' : cellText(c)).trim() !== ''; })) continue;
      const fecha = parseDateValue(row[map.fecha]);
      const montoRaw = cellText(row[map.monto]);
      const monto = typeof montoRaw === 'number' ? U.round2(montoRaw) : U.parseAmount(montoRaw);
      if (!fecha || !isFinite(monto) || monto <= 0) {
        const label = U.norm(cellText(row[0]));
        if (label !== 'total') skipped++;
        continue;
      }
      rows.push({
        fecha: fecha,
        hora: map.hora != null ? parseTimeValue(row[map.hora]) : '',
        monto: monto,
        categoriaNombre: map.categoria != null ? String(cellText(row[map.categoria]) || '').replace(/^\p{Extended_Pictographic}️?\s*/u, '').trim() : '',
        nota: map.nota != null ? String(cellText(row[map.nota]) || '').trim() : '',
        medio: map.medio != null ? parseMedio(row[map.medio]) : 'otro'
      });
    }
    return { rows: rows, skipped: skipped };
  }

  function parseCSV(text) {
    const clean = text.replace(/^﻿/, '');
    const firstLine = clean.split(/\r?\n/)[0] || '';
    const count = function (ch) { return firstLine.split(ch).length - 1; };
    const delim = count(';') > count(',') ? ';' : count('\t') > count(',') ? '\t' : ',';
    const out = [];
    let row = [], cell = '', q = false;
    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      if (q) {
        if (ch === '"') {
          if (clean[i + 1] === '"') { cell += '"'; i++; } else q = false;
        } else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === delim) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && clean[i + 1] === '\n') i++;
        row.push(cell); out.push(row); row = []; cell = '';
      } else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); out.push(row); }
    return out;
  }

  async function matrixFromXlsx(ExcelJS, buffer) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    const sheets = wb.worksheets.slice();
    sheets.sort(function (a, b) { return (b.name === 'Gastos') - (a.name === 'Gastos'); });
    for (let i = 0; i < sheets.length; i++) {
      const matrix = [];
      sheets[i].eachRow({ includeEmpty: true }, function (row, n) {
        matrix[n - 1] = Array.isArray(row.values) ? row.values.slice(1) : [];
      });
      for (let k = 0; k < matrix.length; k++) if (!matrix[k]) matrix[k] = [];
      if (findHeader(matrix)) return matrix;
    }
    throw new Error('Ninguna hoja tiene columnas «Fecha» y «Monto».');
  }

  /* ---------- Solo navegador ---------- */

  let loading = null;
  function loadExcelJS() {
    if (typeof window === 'undefined') return Promise.reject(new Error('Sin navegador'));
    if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
    if (!loading) {
      loading = new Promise(function (resolve, reject) {
        const s = document.createElement('script');
        s.src = 'vendor/exceljs.min.js';
        s.onload = function () { window.ExcelJS ? resolve(window.ExcelJS) : reject(new Error('No se pudo cargar el generador de Excel.')); };
        s.onerror = function () { loading = null; reject(new Error('No se pudo cargar el generador de Excel. ¿Estás sin internet y es la primera vez?')); };
        document.head.appendChild(s);
      });
    }
    return loading;
  }

  async function exportXlsx(d) {
    const ExcelJS = await loadExcelJS();
    const wb = buildWorkbook(ExcelJS, d);
    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    U.download(blob, fileName(d.period));
    return blob.size;
  }

  async function readFile(file) {
    const nameLower = (file.name || '').toLowerCase();
    if (/\.json$/.test(nameLower)) {
      return { kind: 'json', data: JSON.parse(await file.text()) };
    }
    if (/\.(csv|txt|tsv)$/.test(nameLower)) {
      return { kind: 'rows', data: rowsFromMatrix(parseCSV(await file.text())) };
    }
    if (/\.xlsx$/.test(nameLower)) {
      const ExcelJS = await loadExcelJS();
      return { kind: 'rows', data: rowsFromMatrix(await matrixFromXlsx(ExcelJS, await file.arrayBuffer())) };
    }
    throw new Error('Formato no soportado. Usa .xlsx, .csv o el respaldo .json.');
  }

  return {
    buildWorkbook: buildWorkbook, fileName: fileName,
    parseCSV: parseCSV, rowsFromMatrix: rowsFromMatrix, matrixFromXlsx: matrixFromXlsx,
    parseDateValue: parseDateValue, parseTimeValue: parseTimeValue, parseMedio: parseMedio,
    loadExcelJS: loadExcelJS, exportXlsx: exportXlsx, readFile: readFile
  };
});
