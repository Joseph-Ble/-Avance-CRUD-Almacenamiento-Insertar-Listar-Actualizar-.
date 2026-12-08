/* Gastos Hormiga · piezas de interfaz compartidas: avisos, diálogos, listas y exportar/importar. */
(function (root) {
  'use strict';
  const GH = root.GH;
  const U = GH.util, S = GH.store, M = GH.metrics;
  const h = U.h;

  /* ---------- Avisos (toasts) ---------- */

  function toast(msg, opts) {
    const o = opts || {};
    const box = document.getElementById('toasts');
    let timer = null;
    const el = h('div', { class: 'toast ' + (o.tone || ''), role: o.tone === 'bad' ? 'alert' : 'status' },
      o.icon ? U.svgIcon(o.icon, 18) : null,
      h('span', { class: 'toast-msg', text: msg }));
    const close = function () {
      clearTimeout(timer);
      el.classList.add('out');
      setTimeout(function () { el.remove(); }, 220);
    };
    if (o.action) {
      el.appendChild(h('button', { type: 'button', text: o.action.label, onclick: function () { close(); o.action.run(); } }));
    }
    box.appendChild(el);
    while (box.children.length > 3) box.firstChild.remove();
    timer = setTimeout(close, o.duration || (o.action ? 6500 : 3500));
    return close;
  }

  function undoToast(msg) {
    toast(msg, {
      tone: 'good', icon: 'check',
      action: { label: 'Deshacer', run: function () { if (S.undo()) toast('Listo, lo deshice.', { icon: 'undo' }); } }
    });
  }

  /* ---------- Diálogos ---------- */

  function openDialog(dlg) {
    dlg.returnValue = '';
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');
  }

  function confirm(opts) {
    const dlg = document.getElementById('dlg-confirm');
    document.getElementById('dlg-confirm-title').textContent = opts.title;
    document.getElementById('dlg-confirm-text').textContent = opts.text || '';
    const ok = document.getElementById('dlg-confirm-ok');
    ok.textContent = opts.ok || 'Aceptar';
    ok.className = 'btn ' + (opts.danger ? 'btn-danger' : 'btn-primary');
    openDialog(dlg);
    return new Promise(function (resolve) {
      dlg.addEventListener('close', function () { resolve(dlg.returnValue === 'ok'); }, { once: true });
    });
  }

  /* ---------- Opciones de select ---------- */

  function fillCatSelect(select, selected, allLabel) {
    U.clear(select);
    if (allLabel) select.appendChild(h('option', { value: '', text: allLabel }));
    S.state.categorias.forEach(function (c) {
      select.appendChild(h('option', { value: c.id, text: c.emoji + ' ' + c.nombre }));
    });
    select.value = selected != null ? selected : '';
  }

  function fillMedioSelect(select, selected, allLabel) {
    U.clear(select);
    if (allLabel) select.appendChild(h('option', { value: '', text: allLabel }));
    S.MEDIOS.forEach(function (m) { select.appendChild(h('option', { value: m.id, text: m.emoji + ' ' + m.nombre })); });
    select.value = selected != null ? selected : '';
  }

  function refreshNotas() {
    const dl = document.getElementById('notas-list');
    if (!dl) return;
    const counts = new Map();
    S.state.gastos.forEach(function (g) {
      if (!g.nota) return;
      const k = g.nota.trim();
      counts.set(k, (counts.get(k) || 0) + 1);
    });
    U.clear(dl);
    Array.from(counts.entries()).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 40)
      .forEach(function (e) { dl.appendChild(h('option', { value: e[0] })); });
  }

  /* ---------- Fila de gasto reutilizable ---------- */

  function gastoItem(g, opts) {
    const o = opts || {};
    const c = S.cat(g.categoria);
    const m = S.medio(g.medio);
    const meta = [c.nombre];
    if (o.showDate) meta.push(U.fmtDateShort(g.fecha));
    if (g.hora) meta.push(g.hora);
    meta.push(m.nombre);
    return h('li', { class: 'gasto-item' },
      h('span', { class: 'gasto-em', 'aria-hidden': 'true', text: c.emoji }),
      h('div', { class: 'gasto-main' },
        h('div', { class: 'gasto-title', text: g.nota || c.nombre }),
        h('div', { class: 'gasto-meta', text: meta.join(' · ') })),
      h('span', { class: 'gasto-amt', text: U.fmtMoney(g.monto) }),
      h('span', { class: 'gasto-actions' },
        h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': 'Editar ' + (g.nota || c.nombre), title: 'Editar', onclick: function () { openEdit(g.id); } }, U.svgIcon('edit', 18)),
        h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': 'Eliminar ' + (g.nota || c.nombre), title: 'Eliminar', onclick: function () {
          S.deleteGastos([g.id]);
          undoToast('Eliminado: ' + (g.nota || c.nombre) + ' ' + U.fmtMoney(g.monto));
        } }, U.svgIcon('trash', 18))));
  }

  /* ---------- Editar gasto ---------- */

  let editingId = null;
  function openEdit(id) {
    const g = S.getGasto(id);
    if (!g) return;
    editingId = id;
    const dlg = document.getElementById('dlg-edit');
    document.getElementById('e-monto').value = U.fmtNum(g.monto, 2).replace(/,/g, '');
    document.getElementById('e-fecha').value = g.fecha;
    document.getElementById('e-hora').value = g.hora || '';
    fillCatSelect(document.getElementById('e-cat'), g.categoria);
    fillMedioSelect(document.getElementById('e-medio'), g.medio);
    document.getElementById('e-nota').value = g.nota || '';
    document.getElementById('e-error').hidden = true;
    openDialog(dlg);
  }

  function initEditDialog() {
    const dlg = document.getElementById('dlg-edit');
    const form = document.getElementById('form-edit');
    const err = document.getElementById('e-error');
    form.addEventListener('submit', function (e) {
      const submitter = e.submitter;
      if (submitter && submitter.value === 'cancel') return;
      const monto = U.parseAmount(document.getElementById('e-monto').value);
      const fecha = document.getElementById('e-fecha').value;
      let problem = null;
      if (!isFinite(monto) || monto <= 0) problem = 'Escribe un monto mayor a cero (puedes usar operaciones como 3.5*2).';
      else if (!U.isISODate(fecha)) problem = 'Elige una fecha válida.';
      if (problem) {
        e.preventDefault();
        err.textContent = problem;
        err.hidden = false;
        return;
      }
      const ok = S.updateGasto(editingId, {
        monto: monto,
        fecha: fecha,
        hora: document.getElementById('e-hora').value || '',
        categoria: document.getElementById('e-cat').value,
        medio: document.getElementById('e-medio').value,
        nota: document.getElementById('e-nota').value
      });
      if (ok) undoToast('Cambios guardados');
    });
    document.getElementById('e-delete').addEventListener('click', function () {
      const g = S.getGasto(editingId);
      dlg.close('delete');
      if (!g) return;
      S.deleteGastos([g.id]);
      undoToast('Eliminado: ' + (g.nota || S.cat(g.categoria).nombre) + ' ' + U.fmtMoney(g.monto));
    });
  }

  /* ---------- Exportar a Excel ---------- */

  function pivotDescription(cfg) {
    const name = function (list, id) { const x = list.find(function (i) { return i.id === id; }); return x ? x.nombre : id; };
    return 'Filas: ' + name(M.PIVOT_DIMS, cfg.filas) +
      ' · Columnas: ' + (cfg.columnas === 'ninguna' ? 'ninguna' : name(M.PIVOT_DIMS, cfg.columnas)) +
      ' · Valor: ' + name(M.PIVOT_VALUES, cfg.valor) +
      ' · Mostrar como: ' + name(M.PIVOT_SHOW, cfg.mostrar);
  }

  function pivotContext(period) {
    return {
      period: period,
      weekStart: S.state.ajustes.inicioSemana,
      catLabel: function (id) { return S.catLabel(id); },
      medioLabel: function (id) { const m = S.medio(id); return m.emoji + ' ' + m.nombre; }
    };
  }

  function openExport() {
    const app = GH.app;
    const st = S.state;
    if (!st.gastos.length) {
      toast('Aún no tienes gastos para exportar.', { tone: 'bad', icon: 'alert' });
      return;
    }
    const p = app.period();
    const inPeriod = M.filterRange(st.gastos, p.start, p.end);
    const sheetRows = GH.views.hoja && GH.views.hoja.filteredIfActive ? GH.views.hoja.filteredIfActive() : null;
    const scopes = [
      { id: 'periodo', title: 'Período actual', sub: p.label + ' · ' + inPeriod.length + (inPeriod.length === 1 ? ' gasto' : ' gastos'), n: inPeriod.length },
      { id: 'todo', title: 'Todo el historial', sub: st.gastos.length + (st.gastos.length === 1 ? ' gasto' : ' gastos'), n: st.gastos.length }
    ];
    if (sheetRows) scopes.push({ id: 'hoja', title: 'Solo lo filtrado en la hoja', sub: sheetRows.length + ' gastos con tus filtros', n: sheetRows.length });
    const box = document.getElementById('export-scopes');
    U.clear(box);
    let first = scopes.find(function (s) { return s.n > 0; }) || scopes[1];
    scopes.forEach(function (sc) {
      box.appendChild(h('label', { class: 'radio-opt' },
        h('input', { type: 'radio', name: 'scope', value: sc.id, checked: sc === first, disabled: sc.n === 0 }),
        h('span', null, h('strong', { text: sc.title }), h('small', { text: sc.sub }))));
    });
    const dlg = document.getElementById('dlg-export');
    openDialog(dlg);
    dlg.addEventListener('close', function onClose() {
      if (dlg.returnValue !== 'ok') return;
      const checked = box.querySelector('input[name="scope"]:checked');
      runExport(checked ? checked.value : 'periodo', sheetRows);
    }, { once: true });
  }

  async function runExport(scope, sheetRows) {
    const app = GH.app;
    const st = S.state;
    let period = app.period();
    let list;
    let scopeLabel = period.label;
    if (scope === 'todo') {
      period = M.makePeriod('todo', app.today, { today: app.today, gastos: st.gastos });
      list = st.gastos.slice();
      scopeLabel = 'Todo el historial';
    } else if (scope === 'hoja' && sheetRows) {
      list = sheetRows.slice();
      scopeLabel = period.label + ' (filtrado en la hoja)';
    } else {
      list = M.filterRange(st.gastos, period.start, period.end);
    }
    const cfg = S.ui.pivot;
    const closeToast = toast('Generando tu Excel…', { icon: 'download', duration: 20000 });
    try {
      await GH.excel.exportXlsx({
        gastos: list,
        allGastos: st.gastos,
        period: period,
        today: app.today,
        ajustes: st.ajustes,
        cat: S.cat,
        medio: S.medio,
        weekStart: st.ajustes.inicioSemana,
        scopeLabel: scopeLabel,
        pivot: {
          result: M.pivot(list, cfg, pivotContext(period)),
          description: pivotDescription(cfg),
          rowName: (M.PIVOT_DIMS.find(function (d) { return d.id === cfg.filas; }) || { nombre: 'Filas' }).nombre,
          valueName: (M.PIVOT_VALUES.find(function (v) { return v.id === cfg.valor; }) || { nombre: 'Valor' }).nombre
        }
      });
      closeToast();
      toast('Excel descargado: ' + GH.excel.fileName(period), { tone: 'good', icon: 'check' });
    } catch (e) {
      closeToast();
      console.error(e);
      toast(e && e.message ? e.message : 'No se pudo generar el Excel.', { tone: 'bad', icon: 'alert', duration: 7000 });
    }
  }

  /* ---------- Respaldo e importación ---------- */

  function downloadBackup() {
    const data = S.exportBackup();
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
    U.download(blob, 'gastos-hormiga_respaldo_' + U.todayISO() + '.json');
    S.markBackup();
    toast('Respaldo descargado. Guárdalo en un lugar seguro.', { tone: 'good', icon: 'check' });
  }

  function pickImportFile() {
    const input = document.getElementById('file-import');
    input.value = '';
    input.click();
  }

  async function handleImportFile(file) {
    if (!file) return;
    let parsed;
    const closeToast = toast('Leyendo ' + file.name + '…', { icon: 'upload', duration: 20000 });
    try {
      parsed = await GH.excel.readFile(file);
    } catch (e) {
      closeToast();
      toast(e && e.message ? e.message : 'No pude leer el archivo.', { tone: 'bad', icon: 'alert', duration: 7000 });
      return;
    }
    closeToast();
    const body = document.getElementById('import-body');
    const go = document.getElementById('import-go');
    U.clear(body);
    const dlg = document.getElementById('dlg-import');
    let apply = null;

    if (parsed.kind === 'json') {
      let analysis;
      try { analysis = S.analyzeBackup(parsed.data); } catch (e) {
        toast(e.message, { tone: 'bad', icon: 'alert', duration: 7000 });
        return;
      }
      document.getElementById('dlg-import-title').textContent = 'Restaurar respaldo';
      body.appendChild(h('p', null, 'El respaldo trae ', h('b', { text: String(analysis.total) }), ' gastos. ',
        h('b', { text: String(analysis.nuevos) }), ' no están en este navegador.'));
      body.appendChild(h('div', { class: 'radio-list' },
        h('label', { class: 'radio-opt' }, h('input', { type: 'radio', name: 'imode', value: 'combinar', checked: true }),
          h('span', null, h('strong', { text: 'Combinar' }), h('small', { text: 'Agrega solo lo que falta. No borra nada de lo actual.' }))),
        h('label', { class: 'radio-opt' }, h('input', { type: 'radio', name: 'imode', value: 'reemplazar' }),
          h('span', null, h('strong', { text: 'Reemplazar todo' }), h('small', { text: 'Deja exactamente lo del respaldo (gastos, categorías y ajustes).' })))));
      go.textContent = 'Restaurar';
      apply = function () {
        const mode = (body.querySelector('input[name="imode"]:checked') || {}).value || 'combinar';
        S.restoreBackup(analysis, mode);
        U.setCurrency(S.state.ajustes.moneda);
        undoToast(mode === 'reemplazar' ? 'Respaldo restaurado.' : 'Listo: ' + analysis.nuevos + ' gastos agregados.');
      };
    } else {
      const rows = parsed.data.rows;
      document.getElementById('dlg-import-title').textContent = 'Importar gastos';
      if (!rows.length) {
        toast('No encontré gastos válidos (revisa que tengan fecha y monto).', { tone: 'bad', icon: 'alert', duration: 7000 });
        return;
      }
      const existing = new Set(S.state.gastos.map(S.signature));
      let dup = 0;
      const newCats = new Set();
      rows.forEach(function (r) {
        const c = r.categoriaNombre ? S.findCategoriaByName(r.categoriaNombre) : S.cat('otros');
        if (!c && r.categoriaNombre) newCats.add(r.categoriaNombre);
        const sig = S.signature({ fecha: r.fecha, hora: r.hora, monto: r.monto, categoria: c ? c.id : '?', nota: r.nota });
        if (c && existing.has(sig)) dup++;
      });
      const b = M.bounds(rows);
      const total = U.sumMoney(rows, function (r) { return r.monto; });
      body.appendChild(h('p', null, 'Encontré ', h('b', { text: String(rows.length) }), ' gastos del ',
        h('b', { text: U.fmtRange(b.min, b.max) }), ' por ', h('b', { text: U.fmtMoney(total) }), '.'));
      if (dup) body.appendChild(h('p', { text: dup + ' ya existen aquí y se omitirán.' }));
      if (parsed.data.skipped) body.appendChild(h('p', { text: parsed.data.skipped + ' filas no tenían fecha o monto válidos y se saltarán.' }));
      if (newCats.size) body.appendChild(h('p', { text: 'Se crearán estas categorías: ' + Array.from(newCats).join(', ') + '.' }));
      go.textContent = 'Importar';
      apply = function () {
        const res = S.importRows(rows);
        undoToast('Importados ' + res.added + ' gastos' + (res.dup ? ' (' + res.dup + ' repetidos omitidos)' : '') + '.');
      };
    }
    openDialog(dlg);
    dlg.addEventListener('close', function () {
      if (dlg.returnValue === 'ok' && apply) apply();
    }, { once: true });
  }

  function init() {
    initEditDialog();
    const input = document.getElementById('file-import');
    input.addEventListener('change', function () {
      const file = input.files && input.files[0];
      input.value = ''; // así elegir el mismo archivo otra vez vuelve a funcionar
      handleImportFile(file);
    });
    refreshNotas();
  }

  GH.ui = {
    init: init, toast: toast, undoToast: undoToast, confirm: confirm, openDialog: openDialog,
    fillCatSelect: fillCatSelect, fillMedioSelect: fillMedioSelect, refreshNotas: refreshNotas,
    gastoItem: gastoItem, openEdit: openEdit, openExport: openExport, runExport: runExport,
    downloadBackup: downloadBackup, pickImportFile: pickImportFile, handleImportFile: handleImportFile,
    pivotContext: pivotContext, pivotDescription: pivotDescription
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
