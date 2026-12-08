/* Gastos Hormiga · vista Registrar: formulario rápido, atajos de un toque y gastos del día. */
(function (root) {
  'use strict';
  const GH = root.GH;
  const U = GH.util, S = GH.store, M = GH.metrics;
  const h = U.h;
  GH.views = GH.views || {};

  const $ = function (id) { return document.getElementById(id); };
  const form = { categoria: null, medio: null, horaTouched: false };
  let catsKey = '';

  function selectChip(container, value) {
    container.querySelectorAll('[role="radio"]').forEach(function (b) {
      const on = b.getAttribute('data-value') === value;
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
  }

  /* Flechas dentro de un grupo de chips (radiogroup accesible). */
  function arrowNav(container, onPick) {
    container.addEventListener('keydown', function (e) {
      const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
      if (!(e.key in keys)) return;
      const items = Array.prototype.slice.call(container.querySelectorAll('[role="radio"]'));
      const i = items.indexOf(document.activeElement);
      if (i < 0) return;
      const next = items[(i + keys[e.key] + items.length) % items.length];
      next.focus();
      onPick(next.getAttribute('data-value'));
      e.preventDefault();
    });
  }

  function renderCats() {
    const box = $('f-cats');
    const key = S.state.categorias.map(function (c) { return c.id + c.emoji + c.nombre; }).join('|');
    if (key !== catsKey) {
      catsKey = key;
      U.clear(box);
      S.state.categorias.forEach(function (c) {
        box.appendChild(h('button', {
          type: 'button', class: 'cat-chip', role: 'radio', 'data-value': c.id, 'aria-checked': 'false',
          onclick: function () { form.categoria = c.id; selectChip(box, c.id); }
        }, h('span', { class: 'em', 'aria-hidden': 'true', text: c.emoji }), h('span', { text: c.nombre })));
      });
    }
    if (!form.categoria || !S.state.categorias.some(function (c) { return c.id === form.categoria; })) {
      const last = S.state.ajustes.ultimaCategoria;
      form.categoria = last && S.state.categorias.some(function (c) { return c.id === last; }) ? last : S.state.categorias[0].id;
    }
    selectChip(box, form.categoria);
  }

  function renderMedios() {
    const box = $('f-medios');
    if (!box.children.length) {
      S.MEDIOS.forEach(function (m) {
        box.appendChild(h('button', {
          type: 'button', class: 'chip', role: 'radio', 'data-value': m.id, 'aria-checked': 'false',
          onclick: function () { form.medio = m.id; selectChip(box, m.id); }
        }, h('span', { 'aria-hidden': 'true', text: m.emoji }), m.nombre));
      });
    }
    if (!form.medio) form.medio = S.state.ajustes.ultimoMedio || 'yape';
    selectChip(box, form.medio);
  }

  function updateHint() {
    const input = $('f-monto');
    const hint = $('amount-hint');
    const v = input.value.trim();
    hint.className = 'amount-hint';
    if (v && U.isFormula(v)) {
      const n = U.parseAmount(v);
      if (isFinite(n) && n > 0) {
        hint.classList.add('is-result');
        hint.textContent = '= ' + U.fmtMoney(n);
      } else {
        hint.classList.add('is-error');
        hint.textContent = 'No entiendo esa operación todavía…';
      }
      return;
    }
    U.clear(hint);
    hint.append('Tip: puedes escribir operaciones como ', h('code', { text: '3.5*2' }), ' o ', h('code', { text: '=12+4.50' }));
  }

  function setError(msg) {
    const el = $('form-error');
    el.textContent = msg || '';
    el.hidden = !msg;
  }

  function submit(e) {
    e.preventDefault();
    const monto = U.parseAmount($('f-monto').value);
    const fecha = $('f-fecha').value;
    if (!isFinite(monto) || monto <= 0) {
      setError('Escribe cuánto gastaste (mayor a cero).');
      $('f-monto').focus();
      return;
    }
    if (monto > 100000) {
      setError('Ese monto es muy alto para un gasto hormiga. Revisa que esté bien escrito.');
      $('f-monto').focus();
      return;
    }
    if (!U.isISODate(fecha)) {
      setError('Elige una fecha válida.');
      $('f-fecha').focus();
      return;
    }
    setError(null);
    const g = S.addGasto({
      monto: monto,
      fecha: fecha,
      hora: $('f-hora').value || '',
      categoria: form.categoria,
      medio: form.medio,
      nota: $('f-nota').value
    });
    if (!g) { setError('No se pudo guardar. Revisa los datos.'); return; }
    const c = S.cat(g.categoria);
    GH.ui.undoToast('Agregado: ' + c.emoji + ' ' + (g.nota || c.nombre) + ' · ' + U.fmtMoney(g.monto));
    $('f-monto').value = '';
    $('f-nota').value = '';
    updateHint();
    form.horaTouched = false;
    $('f-hora').value = fecha === GH.app.today ? U.nowHM() : '';
    $('f-monto').focus({ preventScroll: true });
  }

  function setFecha(iso) {
    $('f-fecha').value = iso;
    if (!form.horaTouched) $('f-hora').value = iso === GH.app.today ? U.nowHM() : '';
    renderDay();
  }

  function renderShortcuts() {
    const box = $('shortcuts');
    U.clear(box);
    const today = GH.app.today;
    const freq = M.frequent(S.state.gastos, { since: U.addDays(today, -60), limit: 8, min: 2 });
    $('card-atajos').classList.toggle('has-items', freq.length > 0);
    if (!freq.length) {
      box.appendChild(h('p', { class: 'empty-small', text: 'Cuando repitas una compra (misma categoría, monto y nota), aparecerá aquí para registrarla con un toque.' }));
      return;
    }
    freq.forEach(function (f) {
      const c = S.cat(f.categoria);
      box.appendChild(h('button', {
        type: 'button', class: 'shortcut', title: 'Registrar ahora: ' + (f.nota || c.nombre) + ' ' + U.fmtMoney(f.monto),
        onclick: function () {
          const g = S.addGasto({ monto: f.monto, fecha: GH.app.today, hora: U.nowHM(), categoria: f.categoria, medio: f.medio, nota: f.nota });
          if (g) GH.ui.undoToast('Agregado: ' + c.emoji + ' ' + (g.nota || c.nombre) + ' · ' + U.fmtMoney(g.monto));
        }
      },
      h('span', { class: 'em', 'aria-hidden': 'true', text: c.emoji }),
      h('span', null, h('strong', { text: U.fmtMoney(f.monto) }), h('small', { text: (f.nota || c.nombre) + ' · ' + f.count + ' veces' }))));
    });
  }

  function renderDay() {
    const today = GH.app.today;
    const fecha = U.isISODate($('f-fecha').value) ? $('f-fecha').value : today;
    const list = S.state.gastos.filter(function (g) { return g.fecha === fecha; })
      .sort(function (a, b) { return (b.hora || '').localeCompare(a.hora || '') || b.creado - a.creado; });
    const title = fecha === today ? 'Hoy' : fecha === U.addDays(today, -1) ? 'Ayer' : U.cap(U.fmtDateShort(fecha));
    $('dia-title').textContent = title;
    $('dia-sub').textContent = U.cap(U.fmtDateLong(fecha)) + ' · ' + list.length + (list.length === 1 ? ' gasto' : ' gastos');
    $('dia-total').textContent = U.fmtMoney(U.sumMoney(list, function (g) { return g.monto; }));
    const ul = $('dia-list');
    U.clear(ul);
    if (!list.length) {
      ul.appendChild(h('li', { class: 'empty-small', text: fecha === today ? 'Nada todavía hoy. ¡Así se hace! 🌱' : 'Sin gastos ese día.' }));
      return;
    }
    list.forEach(function (g) { ul.appendChild(GH.ui.gastoItem(g)); });
  }

  GH.views.registrar = {
    init: function () {
      $('form-gasto').addEventListener('submit', submit);
      $('f-monto').addEventListener('input', function () { updateHint(); setError(null); });
      $('f-fecha').addEventListener('change', function () { setFecha($('f-fecha').value); });
      $('f-hora').addEventListener('change', function () { form.horaTouched = true; });
      document.querySelectorAll('[data-qd]').forEach(function (b) {
        b.addEventListener('click', function () { setFecha(U.addDays(GH.app.today, +b.getAttribute('data-qd'))); });
      });
      arrowNav($('f-cats'), function (v) { form.categoria = v; selectChip($('f-cats'), v); });
      arrowNav($('f-medios'), function (v) { form.medio = v; selectChip($('f-medios'), v); });
      $('f-fecha').value = GH.app.today;
      $('f-hora').value = U.nowHM();
    },
    render: function (app, opts) {
      $('amount-cur').textContent = U.currency();
      $('f-fecha').max = U.addDays(app.today, 365);
      if (opts.entering && !form.horaTouched && $('f-fecha').value === app.today) $('f-hora').value = U.nowHM();
      if (!U.isISODate($('f-fecha').value)) $('f-fecha').value = app.today;
      renderCats();
      renderMedios();
      renderShortcuts();
      renderDay();
      updateHint();
      const fine = root.matchMedia && root.matchMedia('(pointer: fine)').matches;
      if (opts.entering && (opts.focus || fine)) setTimeout(function () { $('f-monto').focus({ preventScroll: true }); }, 30);
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
