/* Gastos Hormiga · datos: guardado en el navegador (localStorage), CRUD, deshacer y respaldo. */
(function (root, name, deps, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory.apply(null, deps.map(function (d) { return require('./' + d + '.js'); }));
  } else {
    root.GH = root.GH || {};
    root.GH[name] = factory.apply(null, deps.map(function (d) { return root.GH[d]; }));
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, 'store', ['util'], function (U) {
  'use strict';

  const KEY = 'gastos-hormiga:v1';
  const UI_KEY = 'gastos-hormiga:ui';

  const MEDIOS = [
    { id: 'yape', nombre: 'Yape / Plin', emoji: '📲' },
    { id: 'efectivo', nombre: 'Efectivo', emoji: '💵' },
    { id: 'tarjeta', nombre: 'Tarjeta', emoji: '💳' },
    { id: 'otro', nombre: 'Otro', emoji: '🔁' }
  ];
  const MEDIO_IDS = new Set(MEDIOS.map(function (m) { return m.id; }));

  const DEFAULT_CATEGORIAS = [
    { id: 'cafe', nombre: 'Café', emoji: '☕' },
    { id: 'snacks', nombre: 'Snacks y dulces', emoji: '🍫' },
    { id: 'bebidas', nombre: 'Bebidas', emoji: '🥤' },
    { id: 'antojos', nombre: 'Comida al paso', emoji: '🌭' },
    { id: 'delivery', nombre: 'Delivery', emoji: '🛵' },
    { id: 'taxi', nombre: 'Taxi y apps', emoji: '🚕' },
    { id: 'bodega', nombre: 'Bodega', emoji: '🛒' },
    { id: 'suscripciones', nombre: 'Suscripciones', emoji: '📺' },
    { id: 'salidas', nombre: 'Salidas', emoji: '🍻' },
    { id: 'recargas', nombre: 'Recargas', emoji: '📶' },
    { id: 'otros', nombre: 'Otros', emoji: '📦' }
  ];

  const DEFAULT_AJUSTES = {
    moneda: 'S/',
    presupuestoMensual: 0,
    inicioSemana: 1,
    tema: 'auto',
    ultimoMedio: 'yape',
    ultimaCategoria: null,
    ultimoBackup: null,
    presupuestoDemo: false
  };

  const DEFAULT_UI = {
    periodoTipo: 'mes',
    pivot: { filas: 'categoria', columnas: 'ninguna', valor: 'suma', mostrar: 'valor' },
    hoja: { pageSize: 50, agg: 'suma' },
    calc: { monto: 4.5, veces: 5, por: 'semana', tasa: 5 },
    sim: { categoria: '__top__', recorte: 50 }
  };

  /* ---------- Saneado (todo lo que entra pasa por aquí: formulario, edición, importación) ---------- */

  function sanitizeCategoria(c) {
    if (!c || typeof c !== 'object') return null;
    const nombre = String(c.nombre || '').trim().slice(0, 40);
    if (!nombre) return null;
    const id = typeof c.id === 'string' && c.id ? c.id.slice(0, 60) : U.slug(nombre) + '-' + Math.random().toString(36).slice(2, 6);
    const limite = U.parseAmount(c.limite);
    return {
      id: id,
      nombre: nombre,
      emoji: String(c.emoji || '🏷️').trim().slice(0, 16) || '🏷️',
      limite: isFinite(limite) && limite > 0 ? limite : 0
    };
  }

  function sanitizeAjustes(a) {
    const out = {};
    if (!a || typeof a !== 'object') return out;
    if (typeof a.moneda === 'string' && a.moneda.trim()) out.moneda = a.moneda.trim().slice(0, 6);
    const p = U.parseAmount(a.presupuestoMensual);
    if (isFinite(p) && p >= 0) out.presupuestoMensual = p;
    if (a.inicioSemana === 0 || a.inicioSemana === 1) out.inicioSemana = a.inicioSemana;
    if (['auto', 'light', 'dark'].indexOf(a.tema) >= 0) out.tema = a.tema;
    if (MEDIO_IDS.has(a.ultimoMedio)) out.ultimoMedio = a.ultimoMedio;
    if (typeof a.ultimaCategoria === 'string') out.ultimaCategoria = a.ultimaCategoria;
    if (typeof a.ultimoBackup === 'number') out.ultimoBackup = a.ultimoBackup;
    if (typeof a.presupuestoDemo === 'boolean') out.presupuestoDemo = a.presupuestoDemo;
    return out;
  }

  function sanitizeGasto(g, catIds) {
    if (!g || typeof g !== 'object') return null;
    const monto = U.parseAmount(g.monto);
    if (!isFinite(monto) || monto <= 0 || monto > 1e7) return null;
    if (!U.isISODate(g.fecha)) return null;
    const out = {
      id: typeof g.id === 'string' && g.id ? g.id.slice(0, 64) : U.uid(),
      fecha: g.fecha,
      hora: U.isHM(g.hora) ? g.hora : '',
      monto: monto,
      categoria: catIds && catIds.has(g.categoria) ? g.categoria : 'otros',
      nota: String(g.nota == null ? '' : g.nota).replace(/\s+/g, ' ').trim().slice(0, 140),
      medio: MEDIO_IDS.has(g.medio) ? g.medio : 'otro',
      creado: typeof g.creado === 'number' && isFinite(g.creado) ? g.creado : Date.now()
    };
    if (g.demo === true) out.demo = true;
    return out;
  }

  function defaultState() {
    return {
      version: 1,
      gastos: [],
      categorias: DEFAULT_CATEGORIAS.map(function (c) { return Object.assign({ limite: 0 }, c); }),
      ajustes: Object.assign({}, DEFAULT_AJUSTES)
    };
  }

  function normalizeState(raw) {
    const st = defaultState();
    if (!raw || typeof raw !== 'object') return st;
    if (Array.isArray(raw.categorias)) {
      const seen = new Set();
      const cats = raw.categorias.map(sanitizeCategoria).filter(function (c) {
        if (!c || seen.has(c.id)) return false;
        seen.add(c.id);
        return true;
      });
      if (cats.length) st.categorias = cats;
    }
    if (!st.categorias.some(function (c) { return c.id === 'otros'; })) {
      st.categorias.push({ id: 'otros', nombre: 'Otros', emoji: '📦', limite: 0 });
    }
    st.ajustes = Object.assign({}, DEFAULT_AJUSTES, sanitizeAjustes(raw.ajustes));
    const ids = new Set(st.categorias.map(function (c) { return c.id; }));
    const seenG = new Set();
    st.gastos = (Array.isArray(raw.gastos) ? raw.gastos : [])
      .map(function (g) { return sanitizeGasto(g, ids); })
      .filter(function (g) {
        if (!g) return false;
        if (seenG.has(g.id)) g.id = U.uid();
        seenG.add(g.id);
        return true;
      });
    return st;
  }

  /* ---------- Almacenamiento ---------- */

  const hasLS = (function () {
    try {
      if (typeof localStorage === 'undefined') return false;
      localStorage.setItem('__gh_test', '1');
      localStorage.removeItem('__gh_test');
      return true;
    } catch (e) { return false; }
  })();

  let state = load();
  let ui = loadUI();
  const listeners = new Set();
  const undoStack = [];
  let lastError = null;
  let persistAsked = false;

  function load() {
    if (!hasLS) return defaultState();
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? normalizeState(JSON.parse(raw)) : defaultState();
    } catch (e) {
      return defaultState();
    }
  }

  function save() {
    if (!hasLS) { lastError = new Error('Este navegador no permite guardar datos.'); return false; }
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      lastError = null;
      askPersistence();
      return true;
    } catch (e) {
      lastError = e;
      emit('error');
      return false;
    }
  }

  /* Pide al navegador que no borre los datos cuando falte espacio. */
  function askPersistence() {
    if (persistAsked || !state.gastos.length) return;
    persistAsked = true;
    try {
      if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persist) {
        navigator.storage.persist().catch(function () {});
      }
    } catch (e) { /* sin soporte */ }
  }

  function loadUI() {
    let saved = {};
    if (hasLS) {
      try { saved = JSON.parse(localStorage.getItem(UI_KEY) || '{}') || {}; } catch (e) { saved = {}; }
    }
    return {
      periodoTipo: ['dia', 'semana', 'mes', 'anio', 'todo', 'rango'].indexOf(saved.periodoTipo) >= 0 ? saved.periodoTipo : DEFAULT_UI.periodoTipo,
      pivot: Object.assign({}, DEFAULT_UI.pivot, saved.pivot),
      hoja: Object.assign({}, DEFAULT_UI.hoja, saved.hoja),
      calc: Object.assign({}, DEFAULT_UI.calc, saved.calc),
      sim: Object.assign({}, DEFAULT_UI.sim, saved.sim)
    };
  }

  function saveUI() {
    if (!hasLS) return;
    try { localStorage.setItem(UI_KEY, JSON.stringify(ui)); } catch (e) { /* no es crítico */ }
  }

  function setUI(patch) {
    Object.keys(patch).forEach(function (k) {
      ui[k] = (typeof patch[k] === 'object' && patch[k] && !Array.isArray(patch[k]))
        ? Object.assign({}, ui[k], patch[k]) : patch[k];
    });
    saveUI();
  }

  /* Otra pestaña cambió los datos → recargar. */
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('storage', function (e) {
      if (e.key === KEY) {
        state = load();
        catIndex = null;
        emit('external');
      }
    });
  }

  function subscribe(fn) { listeners.add(fn); return function () { listeners.delete(fn); }; }
  function emit(reason) { listeners.forEach(function (fn) { try { fn(reason); } catch (e) { console.error(e); } }); }

  /* ---------- Deshacer ---------- */

  function checkpoint(label) {
    undoStack.push({ label: label, gastos: JSON.stringify(state.gastos), categorias: JSON.stringify(state.categorias) });
    if (undoStack.length > 40) undoStack.shift();
  }

  function undo() {
    const snap = undoStack.pop();
    if (!snap) return null;
    state.gastos = JSON.parse(snap.gastos);
    state.categorias = JSON.parse(snap.categorias);
    catIndex = null;
    save();
    emit('undo');
    return snap.label;
  }

  function canUndo() { return undoStack.length > 0; }

  /* ---------- Categorías ---------- */

  let catIndex = null;
  function catMap() {
    if (!catIndex) {
      catIndex = new Map();
      state.categorias.forEach(function (c) { catIndex.set(c.id, c); });
    }
    return catIndex;
  }
  function catIds() { return new Set(state.categorias.map(function (c) { return c.id; })); }
  function cat(id) { return catMap().get(id) || catMap().get('otros') || { id: 'otros', nombre: 'Otros', emoji: '📦', limite: 0 }; }
  function catLabel(id) { const c = cat(id); return c.emoji + ' ' + c.nombre; }
  function medio(id) { return MEDIOS.find(function (m) { return m.id === id; }) || MEDIOS[MEDIOS.length - 1]; }

  function findCategoriaByName(nombre) {
    const n = U.norm(nombre);
    if (!n) return null;
    return state.categorias.find(function (c) { return U.norm(c.nombre) === n || c.id === n; }) || null;
  }

  function addCategoria(data) {
    const c = sanitizeCategoria(Object.assign({}, data, { id: undefined }));
    if (!c) return null;
    checkpoint('crear categoría');
    const idx = state.categorias.findIndex(function (x) { return x.id === 'otros'; });
    if (idx >= 0) state.categorias.splice(idx, 0, c); else state.categorias.push(c);
    catIndex = null;
    save();
    emit('categorias');
    return c;
  }

  function updateCategoria(id, patch) {
    const c = state.categorias.find(function (x) { return x.id === id; });
    if (!c) return null;
    const next = sanitizeCategoria(Object.assign({}, c, patch, { id: id }));
    if (!next) return null;
    checkpoint('editar categoría');
    Object.assign(c, next);
    catIndex = null;
    save();
    emit('categorias');
    return c;
  }

  /* Borra la categoría y pasa sus gastos a "Otros". */
  function deleteCategoria(id) {
    if (id === 'otros') return 0;
    checkpoint('eliminar categoría');
    let moved = 0;
    state.gastos.forEach(function (g) { if (g.categoria === id) { g.categoria = 'otros'; moved++; } });
    state.categorias = state.categorias.filter(function (c) { return c.id !== id; });
    catIndex = null;
    save();
    emit('categorias');
    return moved;
  }

  /* ---------- Gastos ---------- */

  function addGasto(data) {
    const g = sanitizeGasto(Object.assign({}, data, { id: undefined, creado: Date.now() }), catIds());
    if (!g) return null;
    checkpoint('agregar');
    state.gastos.push(g);
    state.ajustes.ultimoMedio = g.medio;
    state.ajustes.ultimaCategoria = g.categoria;
    save();
    emit('gastos');
    return g;
  }

  function addMany(list, label) {
    const ids = catIds();
    const clean = list.map(function (g) { return sanitizeGasto(Object.assign({}, g, { id: undefined }), ids); }).filter(Boolean);
    if (!clean.length) return [];
    checkpoint(label || 'agregar varios');
    Array.prototype.push.apply(state.gastos, clean);
    save();
    emit('gastos');
    return clean;
  }

  function getGasto(id) { return state.gastos.find(function (g) { return g.id === id; }) || null; }

  function updateGasto(id, patch) {
    const i = state.gastos.findIndex(function (g) { return g.id === id; });
    if (i < 0) return null;
    const merged = Object.assign({}, state.gastos[i], patch, { id: id });
    const g = sanitizeGasto(merged, catIds());
    if (!g) return null;
    if (state.gastos[i].demo && patch && !('demo' in patch)) delete g.demo; // si lo editas, ya es tuyo
    checkpoint('editar');
    state.gastos[i] = g;
    save();
    emit('gastos');
    return g;
  }

  function deleteGastos(ids) {
    const set = new Set(ids);
    const before = state.gastos.length;
    if (!set.size) return 0;
    checkpoint(set.size === 1 ? 'eliminar' : 'eliminar ' + set.size);
    state.gastos = state.gastos.filter(function (g) { return !set.has(g.id); });
    save();
    emit('gastos');
    return before - state.gastos.length;
  }

  function duplicateGastos(ids, fecha) {
    const set = new Set(ids);
    const copies = state.gastos.filter(function (g) { return set.has(g.id); }).map(function (g) {
      const c = Object.assign({}, g, { id: U.uid(), creado: Date.now() });
      delete c.demo;
      if (fecha) c.fecha = fecha;
      return c;
    });
    if (!copies.length) return [];
    checkpoint('duplicar');
    Array.prototype.push.apply(state.gastos, copies);
    save();
    emit('gastos');
    return copies;
  }

  function setAjustes(patch) {
    state.ajustes = Object.assign({}, state.ajustes, sanitizeAjustes(Object.assign({}, state.ajustes, patch)));
    save();
    emit('ajustes');
  }

  /* ---------- Respaldo ---------- */

  function exportBackup() {
    return {
      app: 'gastos-hormiga',
      version: 1,
      exportado: new Date().toISOString(),
      gastos: state.gastos,
      categorias: state.categorias,
      ajustes: state.ajustes
    };
  }

  function markBackup() {
    state.ajustes.ultimoBackup = Date.now();
    save();
    emit('ajustes');
  }

  /* Firma para detectar duplicados al importar. */
  function signature(g) {
    return [g.fecha, g.hora || '', Math.round(g.monto * 100), g.categoria, U.norm(g.nota)].join('|');
  }

  function analyzeBackup(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.gastos)) {
      throw new Error('El archivo no parece un respaldo de Gastos Hormiga.');
    }
    const incoming = normalizeState(raw);
    const existing = new Set(state.gastos.map(signature));
    const nuevos = incoming.gastos.filter(function (g) { return !existing.has(signature(g)); });
    return { incoming: incoming, total: incoming.gastos.length, nuevos: nuevos.length, descartados: raw.gastos.length - incoming.gastos.length };
  }

  function restoreBackup(analysis, mode) {
    checkpoint('restaurar respaldo');
    const inc = analysis.incoming;
    if (mode === 'reemplazar') {
      state = inc;
    } else {
      // Combinar: categorías nuevas se agregan; gastos no repetidos se suman.
      const ids = catIds();
      inc.categorias.forEach(function (c) {
        if (!ids.has(c.id)) {
          const same = findCategoriaByName(c.nombre);
          if (same) {
            inc.gastos.forEach(function (g) { if (g.categoria === c.id) g.categoria = same.id; });
          } else {
            const idx = state.categorias.findIndex(function (x) { return x.id === 'otros'; });
            state.categorias.splice(idx >= 0 ? idx : state.categorias.length, 0, c);
          }
        }
      });
      const existing = new Set(state.gastos.map(signature));
      const existingIds = new Set(state.gastos.map(function (g) { return g.id; }));
      inc.gastos.forEach(function (g) {
        if (existing.has(signature(g))) return;
        if (existingIds.has(g.id)) g.id = U.uid();
        state.gastos.push(g);
        existing.add(signature(g));
      });
    }
    catIndex = null;
    save();
    emit('import');
  }

  /* Importación desde Excel/CSV ya interpretada (filas con nombre de categoría). */
  function importRows(rows) {
    checkpoint('importar');
    const existing = new Set(state.gastos.map(signature));
    let added = 0, dup = 0;
    const created = [];
    rows.forEach(function (r) {
      let c = r.categoriaNombre ? findCategoriaByName(r.categoriaNombre) : cat('otros');
      if (!c) {
        c = sanitizeCategoria({ nombre: r.categoriaNombre, emoji: '🏷️' });
        const idx = state.categorias.findIndex(function (x) { return x.id === 'otros'; });
        state.categorias.splice(idx >= 0 ? idx : state.categorias.length, 0, c);
        catIndex = null;
        created.push(c.nombre);
      }
      const g = sanitizeGasto({ fecha: r.fecha, hora: r.hora, monto: r.monto, categoria: c.id, nota: r.nota, medio: r.medio }, catIds());
      if (!g) return;
      const sig = signature(g);
      if (existing.has(sig)) { dup++; return; }
      existing.add(sig);
      state.gastos.push(g);
      added++;
    });
    catIndex = null;
    save();
    emit('import');
    return { added: added, dup: dup, created: created };
  }

  function clearAll() {
    checkpoint('borrar todo');
    const keepAjustes = state.ajustes;
    state = defaultState();
    state.ajustes = Object.assign({}, keepAjustes, { presupuestoDemo: false });
    catIndex = null;
    save();
    emit('import');
  }

  /* ---------- Datos de ejemplo (marcados con demo:true para poder quitarlos) ---------- */

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function generateDemo(today, days) {
    const rnd = mulberry32(20261206);
    const pick = function (arr) { return arr[Math.floor(rnd() * arr.length)]; };
    const hm = function (a, b) { return U.pad2(a + Math.floor(rnd() * (b - a + 1))) + ':' + U.pad2(Math.floor(rnd() * 12) * 5); };
    const out = [];
    const now = U.nowHM();
    const add = function (fecha, hora, categoria, monto, nota, medio) {
      if (fecha === today && hora > now) return;
      out.push({ fecha: fecha, hora: hora, categoria: categoria, monto: monto, nota: nota, medio: medio, demo: true });
    };
    U.eachDay(U.addDays(today, -((days || 75) - 1)), today).forEach(function (f) {
      const wd = U.weekday(f);
      const weekend = wd === 0 || wd === 6;
      const viernes = wd === 5;
      const dia = +f.slice(8, 10);
      if (!weekend && rnd() < 0.78) add(f, hm(7, 10), 'cafe', pick([4.5, 4.5, 5, 6, 8.5, 12]), pick(['Café pasado', 'Americano', 'Café con leche', 'Capuchino']), pick(['yape', 'yape', 'efectivo']));
      if (rnd() < 0.55) add(f, hm(15, 18), 'snacks', pick([1.5, 2, 2.5, 3, 3.5, 5]), pick(['Galletas', 'Chocolate', 'Papitas', 'Chicles', 'Alfajor']), pick(['efectivo', 'yape']));
      if (rnd() < 0.45) add(f, hm(11, 17), 'bebidas', pick([2.5, 3, 3.5, 4, 6]), pick(['Gaseosa', 'Agua', 'Jugo', 'Energizante']), pick(['efectivo', 'yape']));
      if (rnd() < 0.35) add(f, hm(17, 21), 'antojos', pick([6, 8, 10, 12, 15]), pick(['Salchipapa', 'Empanada', 'Sánguche', 'Picarones', 'Anticuchos']), pick(['efectivo', 'yape']));
      if ((viernes || weekend) && rnd() < 0.5) add(f, hm(19, 22), 'delivery', pick([22, 28, 32, 38.9, 45]), pick(['Pollo a la brasa', 'Pizza', 'Hamburguesa', 'Chifa', 'Sushi']), 'tarjeta');
      if (rnd() < (viernes ? 0.55 : 0.14)) add(f, hm(viernes ? 21 : 8, viernes ? 23 : 20), 'taxi', pick([8, 10, 12, 15, 18]), pick(['Taxi a casa', 'App al trabajo', 'Taxi de noche']), pick(['yape', 'tarjeta']));
      if (rnd() < 0.3) add(f, hm(7, 9), 'bodega', pick([2, 3.5, 4, 6.5, 8]), pick(['Pan', 'Pan y algo más', 'Huevos', 'Golosinas']), 'efectivo');
      if ((viernes || wd === 6) && rnd() < 0.45) add(f, hm(20, 23), 'salidas', pick([25, 30, 40, 55, 60]), pick(['Chelas con amigos', 'Cine', 'Juegos', 'Karaoke']), pick(['tarjeta', 'yape']));
      if (dia === 5) add(f, '09:00', 'suscripciones', 20.9, 'Spotify', 'tarjeta');
      if (dia === 12) add(f, '09:00', 'suscripciones', 34.9, 'Netflix', 'tarjeta');
      if (wd === 1 && rnd() < 0.8) add(f, hm(8, 12), 'recargas', pick([5, 10, 10, 15]), 'Recarga de celular', 'yape');
    });
    return out;
  }

  function loadDemo(today) {
    const list = generateDemo(today, 75).map(function (g) { return Object.assign(g, { id: U.uid(), creado: Date.now() }); });
    checkpoint('datos de ejemplo');
    const ids = catIds();
    list.forEach(function (g) {
      const clean = sanitizeGasto(g, ids);
      if (clean) state.gastos.push(clean);
    });
    if (!state.ajustes.presupuestoMensual) {
      state.ajustes.presupuestoMensual = 700;
      state.ajustes.presupuestoDemo = true;
    }
    save();
    emit('import');
    return list.length;
  }

  function demoCount() { return state.gastos.filter(function (g) { return g.demo; }).length; }

  function removeDemo() {
    const n = demoCount();
    if (!n) return 0;
    checkpoint('quitar ejemplo');
    state.gastos = state.gastos.filter(function (g) { return !g.demo; });
    if (state.ajustes.presupuestoDemo) {
      state.ajustes.presupuestoMensual = 0;
      state.ajustes.presupuestoDemo = false;
    }
    save();
    emit('import');
    return n;
  }

  function storageInfo() {
    let bytes = 0;
    try { bytes = hasLS ? (localStorage.getItem(KEY) || '').length * 2 : 0; } catch (e) { bytes = 0; }
    return { available: hasLS, bytes: bytes, lastError: lastError };
  }

  return {
    MEDIOS: MEDIOS, DEFAULT_CATEGORIAS: DEFAULT_CATEGORIAS,
    get state() { return state; },
    get ui() { return ui; },
    setUI: setUI, subscribe: subscribe,
    cat: cat, catLabel: catLabel, medio: medio, findCategoriaByName: findCategoriaByName,
    addCategoria: addCategoria, updateCategoria: updateCategoria, deleteCategoria: deleteCategoria,
    addGasto: addGasto, addMany: addMany, getGasto: getGasto, updateGasto: updateGasto,
    deleteGastos: deleteGastos, duplicateGastos: duplicateGastos, setAjustes: setAjustes,
    undo: undo, canUndo: canUndo,
    exportBackup: exportBackup, markBackup: markBackup, analyzeBackup: analyzeBackup,
    restoreBackup: restoreBackup, importRows: importRows, clearAll: clearAll,
    loadDemo: loadDemo, removeDemo: removeDemo, demoCount: demoCount, generateDemo: generateDemo,
    storageInfo: storageInfo, signature: signature,
    _sanitizeGasto: sanitizeGasto, _normalizeState: normalizeState
  };
});
