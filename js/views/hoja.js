/* Gastos Hormiga · vista Hoja: tabla tipo Excel con edición en celda, teclado, filtros, orden y selección. */
(function (root) {
  'use strict';
  const GH = root.GH;
  const U = GH.util, S = GH.store, M = GH.metrics;
  const h = U.h;
  GH.views = GH.views || {};

  const $ = function (id) { return document.getElementById(id); };
  const DRAFT = '__nuevo__';

  const COLS = [
    { key: 'fecha', label: 'Fecha', type: 'date' },
    { key: 'hora', label: 'Hora', type: 'time' },
    { key: 'categoria', label: 'Categoría', type: 'cat' },
    { key: 'nota', label: 'Nota', type: 'text' },
    { key: 'medio', label: 'Medio', type: 'medio' },
    { key: 'monto', label: 'Monto', type: 'money' }
  ];
  const MONTO = 5;

  const st = {
    sort: { key: 'fecha', dir: -1 },
    filters: { wd: '', franja: '', categoria: '', nota: '', medio: '', monto: '' },
    page: 0,
    selected: new Set(),
    lastClicked: null,
    active: { id: null, col: MONTO },
    editing: null,
    draft: null,
    rows: [],
    inPeriod: 0,
    periodKey: '',
    app: null
  };

  /* ---------- Datos ---------- */

  function filtersActive() {
    const f = st.filters;
    return !!(f.wd !== '' || f.franja || f.categoria || f.medio || f.nota.trim() || f.monto.trim());
  }

  function sortValue(g, k) {
    switch (k) {
      case 'categoria': return U.norm(S.cat(g.categoria).nombre);
      case 'medio': return U.norm(S.medio(g.medio).nombre);
      case 'nota': return U.norm(g.nota);
      case 'hora': return g.hora || '';
      default: return g[k];
    }
  }

  function compute() {
    const p = st.app.period();
    const key = p.start + '|' + p.end;
    if (key !== st.periodKey) {
      st.periodKey = key;
      st.page = 0;
      st.selected.clear();
    }
    const f = st.filters;
    const crit = U.parseCriteria(f.monto);
    const q = U.norm(f.nota);
    const inPeriod = M.filterRange(S.state.gastos, p.start, p.end);
    st.inPeriod = inPeriod.length;
    const list = inPeriod.filter(function (g) {
      if (f.wd !== '' && U.weekday(g.fecha) !== +f.wd) return false;
      if (f.franja) { const b = M.bandOf(g.hora); if ((b ? b.id : 'sin') !== f.franja) return false; }
      if (f.categoria && g.categoria !== f.categoria) return false;
      if (f.medio && g.medio !== f.medio) return false;
      if (q && U.norm(g.nota).indexOf(q) < 0 && U.norm(S.cat(g.categoria).nombre).indexOf(q) < 0) return false;
      if (crit && !crit.invalid && !crit.test(g.monto)) return false;
      return true;
    });
    const k = st.sort.key, dir = st.sort.dir;
    list.sort(function (a, b) {
      const va = sortValue(a, k), vb = sortValue(b, k);
      if (va < vb) return -dir;
      if (va > vb) return dir;
      const ta = a.fecha + (a.hora || ''), tb = b.fecha + (b.hora || '');
      if (ta !== tb) return ta < tb ? 1 : -1;
      return (b.creado || 0) - (a.creado || 0);
    });
    st.rows = list;
    const ids = new Set(list.map(function (g) { return g.id; }));
    st.selected.forEach(function (id) { if (!ids.has(id)) st.selected.delete(id); });
    const pages = Math.max(1, Math.ceil(list.length / pageSize()));
    if (st.page > pages - 1) st.page = pages - 1;
  }

  function pageSize() { return +S.ui.hoja.pageSize || 50; }

  function pageRows() {
    const ps = pageSize();
    return st.rows.slice(st.page * ps, st.page * ps + ps);
  }

  function visibleIds() {
    const ids = pageRows().map(function (g) { return g.id; });
    if (st.draft) ids.unshift(DRAFT);
    return ids;
  }

  function rowData(id) { return id === DRAFT ? st.draft : S.getGasto(id); }

  /* ---------- Render ---------- */

  function cellText(g, c) {
    switch (c.key) {
      case 'fecha': return U.cap(U.DIAS_CORTOS[U.weekday(g.fecha)]) + ' ' + U.fmtDMY(g.fecha);
      case 'hora': return g.hora || '—';
      case 'categoria': { const ct = S.cat(g.categoria); return ct.emoji + ' ' + ct.nombre; }
      case 'medio': { const m = S.medio(g.medio); return m.emoji + ' ' + m.nombre; }
      case 'monto': return g.monto > 0 ? U.fmtMoney(g.monto) : '—';
      default: return g.nota || '';
    }
  }

  function rowEl(g, isDraft) {
    const sel = st.selected.has(g.id);
    const tr = h('tr', { 'data-id': g.id, class: (sel ? 'is-selected' : '') + (isDraft ? ' is-draft' : '') });
    tr.appendChild(h('td', { class: 'col-sel' }, isDraft ? null : h('input', {
      type: 'checkbox', checked: sel, 'data-sel': g.id, 'aria-label': 'Seleccionar ' + (g.nota || S.cat(g.categoria).nombre) + ' ' + U.fmtMoney(g.monto)
    })));
    COLS.forEach(function (c, i) {
      const td = h('td', { class: 'cell' + (c.type === 'money' ? ' num' : ''), 'data-c': String(i), text: cellText(g, c) });
      if (c.key === 'nota' && g.demo) td.appendChild(h('span', { class: 'demo-tag', text: 'ejemplo' }));
      if (c.key === 'nota' && !g.nota && !g.demo) td.classList.add('muted');
      tr.appendChild(td);
    });
    tr.appendChild(h('td', { class: 'col-act' }, isDraft ? null : h('span', { class: 'row-actions-cell' },
      h('button', { type: 'button', class: 'icon-btn sm', title: 'Duplicar fila', 'aria-label': 'Duplicar fila', 'data-act': 'dup' }, U.svgIcon('copy', 16)),
      h('button', { type: 'button', class: 'icon-btn sm', title: 'Eliminar fila', 'aria-label': 'Eliminar fila', 'data-act': 'del' }, U.svgIcon('trash', 16)))));
    return tr;
  }

  function renderBody() {
    const tbody = $('sheet-body');
    U.clear(tbody);
    const rows = pageRows();
    if (st.draft) tbody.appendChild(rowEl(st.draft, true));
    if (!rows.length && !st.draft) {
      const msg = st.inPeriod
        ? 'Ningún gasto cumple los filtros. Prueba quitándolos.'
        : 'No hay gastos en este período. Usa «+ Fila» o cambia el período arriba.';
      tbody.appendChild(h('tr', { class: 'sheet-empty' }, h('td', { colspan: '8', text: msg })));
    }
    rows.forEach(function (g) { tbody.appendChild(rowEl(g, false)); });
    applyActive(false);
    renderSelectionUI();
  }

  function renderHeader() {
    document.querySelectorAll('#sheet th[data-sort]').forEach(function (th) {
      const k = th.getAttribute('data-sort');
      const old = th.querySelector('.sort');
      if (old) old.remove();
      th.setAttribute('aria-sort', k === st.sort.key ? (st.sort.dir > 0 ? 'ascending' : 'descending') : 'none');
      if (k === st.sort.key) th.appendChild(h('span', { class: 'sort', 'aria-hidden': 'true', text: st.sort.dir > 0 ? '▲' : '▼' }));
    });
  }

  function aggregate(list, op) {
    if (!list.length) return op === 'conteo' || op === 'suma' ? 0 : null;
    switch (op) {
      case 'conteo': return list.length;
      case 'promedio': return U.sumMoney(list, function (g) { return g.monto; }) / list.length;
      case 'min': return list.reduce(function (m, g) { return Math.min(m, g.monto); }, Infinity);
      case 'max': return list.reduce(function (m, g) { return Math.max(m, g.monto); }, -Infinity);
      default: return U.sumMoney(list, function (g) { return g.monto; });
    }
  }

  function renderFooter() {
    const op = S.ui.hoja.agg || 'suma';
    $('sheet-agg').value = op;
    const v = aggregate(st.rows, op);
    $('sheet-agg-val').textContent = op === 'conteo' ? String(v) : (v == null ? '—' : U.fmtMoney(v));
    $('sheet-foot-label').textContent = (filtersActive() ? 'Filtrado: ' : 'Total: ') + st.rows.length + (st.rows.length === 1 ? ' fila' : ' filas');
    const ps = pageSize();
    const n = st.rows.length;
    const from = n ? st.page * ps + 1 : 0, to = Math.min(n, st.page * ps + ps);
    $('sheet-page').textContent = n ? from + '–' + to + ' de ' + n : '0 de 0';
    document.querySelector('[data-page="-1"]').disabled = st.page <= 0;
    document.querySelector('[data-page="1"]').disabled = to >= n;
    document.querySelector('[data-sheet="clear-filters"]').hidden = !filtersActive();
  }

  function renderSelectionUI() {
    const sel = st.rows.filter(function (g) { return st.selected.has(g.id); });
    const box = $('sheet-selstatus');
    U.clear(box);
    if (sel.length) {
      const sum = U.sumMoney(sel, function (g) { return g.monto; });
      const add = function (label, value) { box.appendChild(h('span', null, label + ' ', h('b', { text: value }))); };
      add('Seleccionadas:', String(sel.length));
      add('Suma:', U.fmtMoney(sum));
      add('Promedio:', U.fmtMoney(sum / sel.length));
      add('Mín:', U.fmtMoney(aggregate(sel, 'min')));
      add('Máx:', U.fmtMoney(aggregate(sel, 'max')));
    } else {
      box.appendChild(h('span', { text: st.inPeriod
        ? 'Marca filas para ver su suma, promedio, mínimo y máximo (como la barra de estado de Excel).'
        : 'Sin filas en este período.' }));
    }
    const all = $('sheet-all');
    all.checked = sel.length > 0 && sel.length === st.rows.length;
    all.indeterminate = sel.length > 0 && sel.length < st.rows.length;
    const hasTarget = sel.length > 0 || (st.active.id && st.active.id !== DRAFT && S.getGasto(st.active.id));
    document.querySelector('[data-sheet="dup"]').disabled = !hasTarget;
    document.querySelector('[data-sheet="del"]').disabled = !hasTarget;
    document.querySelector('[data-sheet="undo"]').disabled = !S.canUndo();
    document.querySelectorAll('#sheet-body tr[data-id]').forEach(function (tr) {
      const on = st.selected.has(tr.getAttribute('data-id'));
      tr.classList.toggle('is-selected', on);
      const cb = tr.querySelector('input[data-sel]');
      if (cb) cb.checked = on;
    });
  }

  function activeTd() {
    if (!st.active.id) return null;
    const tr = document.querySelector('#sheet-body tr[data-id="' + cssEscape(st.active.id) + '"]');
    return tr ? tr.querySelector('td[data-c="' + st.active.col + '"]') : null;
  }

  function cssEscape(s) { return root.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/["\\]/g, '\\$&'); }

  function applyActive(scroll) {
    document.querySelectorAll('#sheet-body td.is-active').forEach(function (td) { td.classList.remove('is-active'); });
    const ids = visibleIds();
    if (!ids.length) { st.active.id = null; updateFormulaBar(); return; }
    if (ids.indexOf(st.active.id) < 0) st.active.id = ids[0];
    const td = activeTd();
    if (td) {
      td.classList.add('is-active');
      if (scroll) td.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    updateFormulaBar();
  }

  function updateFormulaBar() {
    const ref = $('fx-ref'), val = $('fx-val');
    const g = st.active.id ? rowData(st.active.id) : null;
    if (!g) { ref.textContent = '—'; val.textContent = ''; return; }
    const c = COLS[st.active.col];
    const idx = st.active.id === DRAFT ? 'Nueva' : 'Fila ' + (st.rows.indexOf(g) + 1);
    ref.textContent = idx + ' · ' + c.label;
    let text;
    switch (c.key) {
      case 'fecha': text = U.cap(U.fmtDateLong(g.fecha)); break;
      case 'monto': text = g.monto > 0 ? U.fmtMoney(g.monto) : 'Escribe el monto (puedes usar =3.5*2)'; break;
      case 'nota': text = g.nota || '(sin nota)'; break;
      default: text = cellText(g, c);
    }
    val.textContent = text;
  }

  /* ---------- Movimiento y selección ---------- */

  function setActive(id, col, scroll) {
    st.active = { id: id, col: Math.max(0, Math.min(COLS.length - 1, col)) };
    applyActive(scroll !== false);
    renderSelectionUI();
  }

  function move(dr, dc) {
    const ids = visibleIds();
    if (!ids.length) return;
    let i = Math.max(0, ids.indexOf(st.active.id));
    let col = st.active.col + dc;
    if (col > COLS.length - 1) { col = 0; dr += 1; }
    if (col < 0) { col = COLS.length - 1; dr -= 1; }
    i += dr;
    const ps = pageSize();
    if (i > ids.length - 1) {
      if ((st.page + 1) * ps < st.rows.length) { st.page++; renderBody(); renderFooter(); setActive(visibleIds()[0], col); return; }
      i = ids.length - 1;
    }
    if (i < 0) {
      if (st.page > 0) { st.page--; renderBody(); renderFooter(); const v = visibleIds(); setActive(v[v.length - 1], col); return; }
      i = 0;
    }
    setActive(ids[i], col);
  }

  function toggleSelect(id, on) {
    if (on) st.selected.add(id); else st.selected.delete(id);
    renderSelectionUI();
  }

  function selectRange(fromId, toId) {
    const ids = st.rows.map(function (g) { return g.id; });
    let a = ids.indexOf(fromId), b = ids.indexOf(toId);
    if (a < 0 || b < 0) return;
    if (a > b) { const t = a; a = b; b = t; }
    for (let i = a; i <= b; i++) st.selected.add(ids[i]);
    renderSelectionUI();
  }

  function targetIds() {
    const sel = st.rows.filter(function (g) { return st.selected.has(g.id); }).map(function (g) { return g.id; });
    if (sel.length) return sel;
    return st.active.id && st.active.id !== DRAFT && S.getGasto(st.active.id) ? [st.active.id] : [];
  }

  function focusSheet() { $('sheet-wrap').focus({ preventScroll: true }); }

  /* ---------- Edición en celda ---------- */

  function startEdit(initial) {
    if (st.editing) return;
    const td = activeTd();
    const g = st.active.id ? rowData(st.active.id) : null;
    if (!td || !g) return;
    const c = COLS[st.active.col];
    let el;
    if (c.type === 'cat') { el = h('select', { 'aria-label': 'Categoría' }); GH.ui.fillCatSelect(el, g.categoria); }
    else if (c.type === 'medio') { el = h('select', { 'aria-label': 'Medio de pago' }); GH.ui.fillMedioSelect(el, g.medio); }
    else if (c.type === 'date') el = h('input', { type: 'date', value: g.fecha, 'aria-label': 'Fecha' });
    else if (c.type === 'time') el = h('input', { type: 'time', value: g.hora || '', 'aria-label': 'Hora' });
    else if (c.type === 'money') el = h('input', { type: 'text', inputmode: 'decimal', 'aria-label': 'Monto', value: initial != null ? initial : (g.monto > 0 ? String(g.monto) : '') });
    else el = h('input', { type: 'text', maxlength: '140', list: 'notas-list', 'aria-label': 'Nota', value: initial != null ? initial : (g.nota || '') });
    st.editing = { id: g.id, col: st.active.col, el: el };
    td.classList.add('is-editing');
    U.clear(td);
    td.appendChild(el);
    el.focus({ preventScroll: true });
    if (el.tagName === 'INPUT' && el.type === 'text') {
      if (initial != null) { const n = el.value.length; el.setSelectionRange(n, n); } else el.select();
    }
    el.addEventListener('keydown', onEditKey);
    el.addEventListener('blur', function () { if (st.editing && st.editing.el === el) commitEdit({ refocus: false }); });
    if (el.tagName === 'SELECT' || el.type === 'date' || el.type === 'time') {
      el.addEventListener('change', function () { if (el.tagName === 'SELECT' && st.editing && st.editing.el === el) commitEdit({ refocus: true }); });
    }
  }

  function cancelEdit() {
    const ed = st.editing;
    if (!ed) return;
    st.editing = null;
    if (ed.id === DRAFT && !(st.draft && st.draft.monto > 0)) st.draft = null;
    renderBody();
    focusSheet();
  }

  function commitEdit(opts) {
    const o = opts || {};
    const ed = st.editing;
    if (!ed) return;
    st.editing = null;
    const c = COLS[ed.col];
    const raw = ed.el.value;
    const patch = {};
    let invalid = null;
    switch (c.type) {
      case 'money': {
        const v = U.parseAmount(raw);
        if (!isFinite(v) || v <= 0) invalid = 'El monto debe ser mayor a cero. Puedes usar fórmulas como =3.5*2.';
        else patch.monto = v;
        break;
      }
      case 'date': if (!U.isISODate(raw)) invalid = 'Fecha no válida.'; else patch.fecha = raw; break;
      case 'time': patch.hora = raw || ''; break;
      case 'cat': patch.categoria = raw; break;
      case 'medio': patch.medio = raw; break;
      default: patch.nota = raw;
    }
    if (invalid) {
      GH.ui.toast(invalid, { tone: 'bad', icon: 'alert' });
      if (ed.id === DRAFT && c.type === 'money' && raw.trim() === '') st.draft = null;
      renderBody();
      if (o.refocus !== false) focusSheet();
      return;
    }
    if (ed.id === DRAFT) {
      Object.assign(st.draft, patch);
      if (st.draft.monto > 0) {
        const data = Object.assign({}, st.draft);
        delete data.id;
        st.draft = null;
        const g = S.addGasto(data);
        if (g) {
          const idx = st.rows.findIndex(function (x) { return x.id === g.id; });
          if (idx >= 0) { st.page = Math.floor(idx / pageSize()); renderBody(); renderFooter(); }
          st.active = { id: g.id, col: 3 };
          applyActive(true);
          const ct = S.cat(g.categoria);
          GH.ui.undoToast('Fila agregada: ' + ct.emoji + ' ' + ct.nombre + ' · ' + U.fmtMoney(g.monto) + '. Completa la nota si quieres.');
        } else {
          renderBody();
        }
      } else {
        renderBody();
      }
      if (o.refocus !== false) focusSheet();
      return;
    }
    const g = S.getGasto(ed.id);
    const k = Object.keys(patch)[0];
    if (g && g[k] !== patch[k]) {
      S.updateGasto(ed.id, patch);
      if (st.active.id === ed.id) {
        const idx = st.rows.findIndex(function (x) { return x.id === ed.id; });
        if (idx >= 0 && Math.floor(idx / pageSize()) !== st.page) { st.page = Math.floor(idx / pageSize()); renderBody(); renderFooter(); }
      }
    } else {
      renderBody();
    }
    if (o.move === 'down') move(1, 0);
    else if (o.move === 'right') move(0, 1);
    else if (o.move === 'left') move(0, -1);
    else applyActive(true);
    if (o.refocus !== false) focusSheet();
  }

  function onEditKey(e) {
    if (e.key === 'Enter') { e.preventDefault(); commitEdit({ move: 'down', refocus: true }); }
    else if (e.key === 'Tab') { e.preventDefault(); commitEdit({ move: e.shiftKey ? 'left' : 'right', refocus: true }); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelEdit(); }
    e.stopPropagation();
  }

  /* ---------- Acciones ---------- */

  function addDraft() {
    if (st.editing) commitEdit({ refocus: false });
    const p = st.app.period();
    const today = st.app.today;
    const fecha = today >= p.start && today <= p.end ? today : (p.end < today ? p.end : p.start);
    const cats = S.state.categorias;
    const last = S.state.ajustes.ultimaCategoria;
    st.draft = {
      id: DRAFT, fecha: fecha, hora: fecha === today ? U.nowHM() : '',
      categoria: last && cats.some(function (c) { return c.id === last; }) ? last : cats[0].id,
      medio: S.state.ajustes.ultimoMedio || 'yape', nota: '', monto: 0
    };
    renderBody();
    $('sheet-wrap').scrollTop = 0;
    st.active = { id: DRAFT, col: MONTO };
    applyActive(true);
    startEdit();
  }

  async function deleteTargets() {
    const ids = targetIds();
    if (!ids.length) return;
    if (ids.length > 10) {
      const ok = await GH.ui.confirm({ title: '¿Eliminar ' + ids.length + ' gastos?', text: 'Podrás deshacerlo justo después.', ok: 'Eliminar', danger: true });
      if (!ok) return;
    }
    const n = S.deleteGastos(ids);
    ids.forEach(function (id) { st.selected.delete(id); });
    GH.ui.undoToast(n === 1 ? 'Fila eliminada.' : n + ' filas eliminadas.');
    focusSheet();
  }

  function duplicateTargets() {
    const ids = targetIds();
    if (!ids.length) return;
    const copies = S.duplicateGastos(ids);
    GH.ui.undoToast(copies.length === 1 ? 'Fila duplicada.' : copies.length + ' filas duplicadas.');
  }

  function copyRows() {
    const ids = new Set(targetIds());
    const rows = st.rows.filter(function (g) { return ids.has(g.id); });
    if (!rows.length) return;
    const lines = [['Fecha', 'Hora', 'Categoría', 'Nota', 'Medio de pago', 'Monto'].join('\t')];
    rows.forEach(function (g) {
      lines.push([U.fmtDMY(g.fecha), g.hora || '', S.cat(g.categoria).nombre, (g.nota || '').replace(/\t/g, ' '), S.medio(g.medio).nombre, String(g.monto)].join('\t'));
    });
    const text = lines.join('\n');
    const done = function () { GH.ui.toast(rows.length === 1 ? 'Fila copiada. Pégala en Excel.' : rows.length + ' filas copiadas. Pégalas en Excel.', { icon: 'copy' }); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); });
    } else { fallbackCopy(text); done(); }
  }

  function fallbackCopy(text) {
    const ta = h('textarea', { style: { position: 'fixed', opacity: '0', top: '0', left: '0' } });
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) { /* sin portapapeles */ }
    ta.remove();
    focusSheet();
  }

  function undo() {
    if (st.editing) cancelEdit();
    const label = S.undo();
    if (label) GH.ui.toast('Deshecho: ' + label + '.', { icon: 'undo' });
  }

  function onSheetKey(e) {
    if (st.editing) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key;
    if (mod && (k === 'z' || k === 'Z')) { e.preventDefault(); undo(); return; }
    if (mod && (k === 'c' || k === 'C')) { if (!(root.getSelection && String(root.getSelection()))) { e.preventDefault(); copyRows(); } return; }
    if (mod && (k === 'a' || k === 'A')) { e.preventDefault(); st.rows.forEach(function (g) { st.selected.add(g.id); }); renderSelectionUI(); return; }
    if (mod && (k === 'd' || k === 'D')) { e.preventDefault(); duplicateTargets(); return; }
    if (e.altKey && (k === 'n' || k === 'N')) { e.preventDefault(); addDraft(); return; }
    if (mod || e.altKey) return;
    switch (k) {
      case 'ArrowDown': e.preventDefault(); move(1, 0); return;
      case 'ArrowUp': e.preventDefault(); move(-1, 0); return;
      case 'ArrowRight': e.preventDefault(); move(0, 1); return;
      case 'ArrowLeft': e.preventDefault(); move(0, -1); return;
      case 'Tab': if (st.active.id) { e.preventDefault(); move(0, e.shiftKey ? -1 : 1); } return;
      case 'Home': e.preventDefault(); setActive(st.active.id, 0); return;
      case 'End': e.preventDefault(); setActive(st.active.id, COLS.length - 1); return;
      case 'PageDown': e.preventDefault(); goPage(1); return;
      case 'PageUp': e.preventDefault(); goPage(-1); return;
      case 'Enter': case 'F2': e.preventDefault(); startEdit(); return;
      case 'Escape': if (st.selected.size) { st.selected.clear(); renderSelectionUI(); } return;
      case ' ':
        if (st.active.id && st.active.id !== DRAFT) { e.preventDefault(); toggleSelect(st.active.id, !st.selected.has(st.active.id)); }
        return;
      case 'Delete': case 'Backspace':
        e.preventDefault();
        if (st.selected.size) { deleteTargets(); return; }
        if (COLS[st.active.col].key === 'nota' && st.active.id && st.active.id !== DRAFT) {
          const g = S.getGasto(st.active.id);
          if (g && g.nota) S.updateGasto(g.id, { nota: '' });
        } else if (st.active.id) {
          GH.ui.toast('Para borrar filas, márcalas y presiona Supr.', { icon: 'trash' });
        }
        return;
      default:
        if (k.length === 1 && st.active.id) {
          const t = COLS[st.active.col].type;
          if (t === 'money' || t === 'text') { e.preventDefault(); startEdit(k); }
          else if (k !== ' ') { e.preventDefault(); startEdit(); }
        }
    }
  }

  function goPage(dir) {
    const ps = pageSize();
    const pages = Math.max(1, Math.ceil(st.rows.length / ps));
    const next = Math.max(0, Math.min(pages - 1, st.page + dir));
    if (next === st.page) return;
    st.page = next;
    renderBody();
    renderFooter();
    $('sheet-wrap').scrollTop = 0;
  }

  /* ---------- Filtros ---------- */

  function fillFilters() {
    const wd = document.querySelector('[data-filter="wd"]');
    const vwd = st.filters.wd;
    U.clear(wd);
    wd.appendChild(h('option', { value: '', text: 'Todos' }));
    M.weekdayOrder(S.state.ajustes.inicioSemana).forEach(function (d) { wd.appendChild(h('option', { value: String(d), text: U.cap(U.DIAS[d]) })); });
    wd.value = vwd;
    const fr = document.querySelector('[data-filter="franja"]');
    if (!fr.children.length) {
      fr.appendChild(h('option', { value: '', text: 'Todas' }));
      M.BANDS.forEach(function (b) { fr.appendChild(h('option', { value: b.id, text: b.nombre + ' ' + b.rango })); });
      fr.appendChild(h('option', { value: 'sin', text: 'Sin hora' }));
    }
    fr.value = st.filters.franja;
    GH.ui.fillCatSelect(document.querySelector('[data-filter="categoria"]'), st.filters.categoria, 'Todas');
    if (st.filters.categoria && document.querySelector('[data-filter="categoria"]').value !== st.filters.categoria) st.filters.categoria = '';
    GH.ui.fillMedioSelect(document.querySelector('[data-filter="medio"]'), st.filters.medio, 'Todos');
    document.querySelector('[data-filter="nota"]').value = st.filters.nota;
    document.querySelector('[data-filter="monto"]').value = st.filters.monto;
    markFilters();
  }

  function markFilters() {
    document.querySelectorAll('[data-filter]').forEach(function (el) {
      const k = el.getAttribute('data-filter');
      const v = st.filters[k];
      el.classList.toggle('is-active', v !== '' && v != null && String(v).trim() !== '');
    });
    const crit = U.parseCriteria(st.filters.monto);
    document.querySelector('[data-filter="monto"]').classList.toggle('is-invalid', !!(crit && crit.invalid));
  }

  function refresh() {
    compute();
    renderHeader();
    renderBody();
    renderFooter();
    markFilters();
  }

  /* ---------- Vista ---------- */

  GH.views.hoja = {
    init: function (app) {
      st.app = app;
      const table = $('sheet');
      const wrap = $('sheet-wrap');
      wrap.addEventListener('keydown', onSheetKey);
      table.addEventListener('click', function (e) {
        const th = e.target.closest('th[data-sort]');
        if (th) {
          const k = th.getAttribute('data-sort');
          if (st.sort.key === k) st.sort.dir = -st.sort.dir;
          else st.sort = { key: k, dir: k === 'fecha' || k === 'hora' || k === 'monto' ? -1 : 1 };
          refresh();
          return;
        }
        const act = e.target.closest('[data-act]');
        if (act) {
          const id = act.closest('tr').getAttribute('data-id');
          if (act.getAttribute('data-act') === 'dup') { S.duplicateGastos([id]); GH.ui.undoToast('Fila duplicada.'); }
          else { S.deleteGastos([id]); st.selected.delete(id); GH.ui.undoToast('Fila eliminada.'); }
          return;
        }
        const cb = e.target.closest('input[data-sel]');
        if (cb) {
          const id = cb.getAttribute('data-sel');
          if (e.shiftKey && st.lastClicked) selectRange(st.lastClicked, id);
          else toggleSelect(id, cb.checked);
          st.lastClicked = id;
          return;
        }
        const td = e.target.closest('td.cell');
        if (!td || td.classList.contains('is-editing')) return;
        const id = td.closest('tr').getAttribute('data-id');
        const col = +td.getAttribute('data-c');
        if (st.active.id === id && st.active.col === col) { startEdit(); return; }
        setActive(id, col, false);
        focusSheet();
      });
      table.addEventListener('dblclick', function (e) {
        const td = e.target.closest('td.cell');
        if (!td || td.classList.contains('is-editing')) return;
        setActive(td.closest('tr').getAttribute('data-id'), +td.getAttribute('data-c'), false);
        startEdit();
      });
      $('sheet-all').addEventListener('change', function (e) {
        if (e.target.checked) st.rows.forEach(function (g) { st.selected.add(g.id); });
        else st.selected.clear();
        renderSelectionUI();
      });
      const onFilter = function (el) {
        st.filters[el.getAttribute('data-filter')] = el.value;
        st.page = 0;
        refresh();
      };
      const deb = U.debounce(onFilter, 180);
      document.querySelectorAll('[data-filter]').forEach(function (el) {
        el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', function () { el.tagName === 'SELECT' ? onFilter(el) : deb(el); });
        el.addEventListener('keydown', function (e) { e.stopPropagation(); });
      });
      document.querySelector('.sheet-card').addEventListener('click', function (e) {
        const b = e.target.closest('[data-sheet]');
        if (b) {
          const a = b.getAttribute('data-sheet');
          if (a === 'add') addDraft();
          else if (a === 'dup') duplicateTargets();
          else if (a === 'del') deleteTargets();
          else if (a === 'undo') undo();
          else if (a === 'clear-filters') {
            st.filters = { wd: '', franja: '', categoria: '', nota: '', medio: '', monto: '' };
            st.page = 0;
            fillFilters();
            refresh();
          }
          return;
        }
        const pg = e.target.closest('[data-page]');
        if (pg) goPage(+pg.getAttribute('data-page'));
      });
      $('sheet-agg').addEventListener('change', function (e) { S.setUI({ hoja: { agg: e.target.value } }); renderFooter(); });
      $('sheet-pagesize').addEventListener('change', function (e) { S.setUI({ hoja: { pageSize: +e.target.value } }); st.page = 0; refresh(); });
    },
    render: function (app, opts) {
      st.app = app;
      if (st.editing) {
        // Un cambio externo llegó mientras editabas: guardamos lo escrito antes de redibujar.
        const ed = st.editing;
        if (!document.body.contains(ed.el)) st.editing = null;
      }
      if (opts && opts.filter) {
        st.filters = Object.assign({ wd: '', franja: '', categoria: '', nota: '', medio: '', monto: '' }, opts.filter);
        st.page = 0;
        st.selected.clear();
      }
      $('sheet-pagesize').value = String(pageSize());
      fillFilters();
      compute();
      renderHeader();
      if (!st.editing) renderBody();
      renderFooter();
    },
    filteredIfActive: function () { return filtersActive() ? st.rows.slice() : null; }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
