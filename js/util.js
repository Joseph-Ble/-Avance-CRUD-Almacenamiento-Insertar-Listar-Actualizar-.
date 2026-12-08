/* Gastos Hormiga · utilidades: fechas, dinero, fórmulas y DOM.
 * Funciona en el navegador (window.GH.util) y en Node (require) para los tests. */
(function (root, name, deps, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory.apply(null, deps.map(function (d) { return require('./' + d + '.js'); }));
  } else {
    root.GH = root.GH || {};
    root.GH[name] = factory.apply(null, deps.map(function (d) { return root.GH[d]; }));
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, 'util', [], function () {
  'use strict';

  /* ---------- Fechas (siempre en hora local, formato ISO 'YYYY-MM-DD') ---------- */

  const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const DIAS_CORTOS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
    'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

  function pad2(n) { return String(n).padStart(2, '0'); }

  function toISO(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  /* Se construye al mediodía para que ningún cambio de horario mueva el día. */
  function parseISO(iso) {
    const y = +iso.slice(0, 4), m = +iso.slice(5, 7), d = +iso.slice(8, 10);
    return new Date(y, m - 1, d, 12, 0, 0, 0);
  }

  function isISODate(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const d = parseISO(s);
    return toISO(d) === s;
  }

  function isHM(s) { return typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s); }

  function todayISO() { return toISO(new Date()); }

  function nowHM() {
    const d = new Date();
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function addDays(iso, n) {
    const d = parseISO(iso);
    d.setDate(d.getDate() + n);
    return toISO(d);
  }

  function utcDay(iso) { return Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)); }

  /* Días de a hasta b (b - a). */
  function diffDays(a, b) { return Math.round((utcDay(b) - utcDay(a)) / 86400000); }

  /* Cantidad de días del rango [a, b], ambos incluidos. */
  function dayCount(a, b) { return diffDays(a, b) + 1; }

  function weekday(iso) { return new Date(utcDay(iso)).getUTCDay(); } // 0 = domingo

  function startOfWeek(iso, weekStart) {
    const ws = weekStart == null ? 1 : weekStart;
    return addDays(iso, -((weekday(iso) - ws + 7) % 7));
  }

  function daysInMonth(y, m) { return new Date(y, m, 0).getDate(); } // m: 1..12

  function startOfMonth(iso) { return iso.slice(0, 7) + '-01'; }

  function endOfMonth(iso) {
    return iso.slice(0, 7) + '-' + pad2(daysInMonth(+iso.slice(0, 4), +iso.slice(5, 7)));
  }

  function startOfYear(iso) { return iso.slice(0, 4) + '-01-01'; }
  function endOfYear(iso) { return iso.slice(0, 4) + '-12-31'; }

  function addMonths(iso, n) {
    let y = +iso.slice(0, 4);
    let m = +iso.slice(5, 7) - 1 + n;
    y += Math.floor(m / 12);
    m = ((m % 12) + 12) % 12;
    const d = Math.min(+iso.slice(8, 10), daysInMonth(y, m + 1));
    return y + '-' + pad2(m + 1) + '-' + pad2(d);
  }

  function eachDay(a, b) {
    const out = [];
    if (!a || !b || a > b) return out;
    let cur = a;
    while (cur <= b) { out.push(cur); cur = addDays(cur, 1); }
    return out;
  }

  function minISO(a, b) { return a < b ? a : b; }
  function maxISO(a, b) { return a > b ? a : b; }

  /* Semana ISO-8601 (la que usa Excel con ISOWEEKNUM). */
  function isoWeek(iso) {
    const t = new Date(utcDay(iso));
    const dayNr = (t.getUTCDay() + 6) % 7;
    t.setUTCDate(t.getUTCDate() - dayNr + 3);
    const year = t.getUTCFullYear();
    const firstThu = new Date(Date.UTC(year, 0, 4));
    const week = 1 + Math.round(((t - firstThu) / 86400000 - 3 + ((firstThu.getUTCDay() + 6) % 7)) / 7);
    return { year: year, week: week };
  }

  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

  function fmtDayMonth(iso) { return (+iso.slice(8, 10)) + ' ' + MESES_CORTOS[+iso.slice(5, 7) - 1]; }

  function fmtDateShort(iso) { return DIAS_CORTOS[weekday(iso)] + ' ' + fmtDayMonth(iso); }

  function fmtDateMedium(iso) { return fmtDateShort(iso) + ' ' + iso.slice(0, 4); }

  function fmtDateLong(iso) {
    return DIAS[weekday(iso)] + ' ' + (+iso.slice(8, 10)) + ' de ' + MESES[+iso.slice(5, 7) - 1] + ' de ' + iso.slice(0, 4);
  }

  function fmtDMY(iso) { return iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4); }

  function fmtMonth(iso) { return cap(MESES[+iso.slice(5, 7) - 1]) + ' ' + iso.slice(0, 4); }

  function fmtMonthShort(iso) { return MESES_CORTOS[+iso.slice(5, 7) - 1] + ' ' + iso.slice(2, 4); }

  function fmtRange(a, b) {
    if (a === b) return fmtDateMedium(a);
    const ya = a.slice(0, 4), yb = b.slice(0, 4);
    if (a.slice(0, 7) === b.slice(0, 7)) {
      return (+a.slice(8, 10)) + '–' + (+b.slice(8, 10)) + ' ' + MESES_CORTOS[+a.slice(5, 7) - 1] + ' ' + ya;
    }
    if (ya === yb) return fmtDayMonth(a) + ' – ' + fmtDayMonth(b) + ' ' + ya;
    return fmtDayMonth(a) + ' ' + ya + ' – ' + fmtDayMonth(b) + ' ' + yb;
  }

  /* ---------- Dinero ---------- */

  const money = { symbol: 'S/' };
  const nf = {};
  function numberFormat(dec) {
    if (!nf[dec]) nf[dec] = new Intl.NumberFormat('es-PE', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    return nf[dec];
  }

  function setCurrency(symbol) { money.symbol = (symbol || 'S/').trim() || 'S/'; }
  function currency() { return money.symbol; }

  function round2(n) { return Math.round((n + (n >= 0 ? 1 : -1) * Number.EPSILON) * 100) / 100; }

  /* Suma exacta en céntimos para que 0.1 + 0.2 no dé 0.30000000000000004. */
  function sumMoney(list, pick) {
    let cents = 0;
    for (let i = 0; i < list.length; i++) cents += Math.round((pick ? pick(list[i]) : list[i]) * 100);
    return cents / 100;
  }

  function fmtNum(n, dec) { return numberFormat(dec == null ? 2 : dec).format(n); }

  function fmtMoney(n, opts) {
    const o = opts || {};
    if (n == null || !isFinite(n)) return '—';
    const dec = o.decimals == null ? 2 : o.decimals;
    const abs = Math.abs(n);
    const sign = n < 0 ? '−' : (o.sign && n > 0 ? '+' : '');
    return sign + money.symbol + ' ' + numberFormat(dec).format(abs);
  }

  /* Dinero redondeado para lugares con poco espacio: S/ 1,234 · S/ 12.5K */
  function fmtMoneyShort(n) {
    if (n == null || !isFinite(n)) return '—';
    const abs = Math.abs(n);
    const sign = n < 0 ? '−' : '';
    if (abs >= 1e6) return sign + money.symbol + ' ' + numberFormat(1).format(abs / 1e6) + 'M';
    if (abs >= 1e4) return sign + money.symbol + ' ' + numberFormat(1).format(abs / 1e3) + 'K';
    if (abs >= 100) return sign + money.symbol + ' ' + numberFormat(0).format(abs);
    return sign + money.symbol + ' ' + numberFormat(abs % 1 === 0 ? 0 : 2).format(abs);
  }

  /* Ticks de eje: completos bajo 10,000; compactos desde ahí. */
  function fmtAxisMoney(n) {
    const abs = Math.abs(n);
    if (abs >= 1e4) return money.symbol + ' ' + numberFormat(0).format(abs / 1e3) + 'K';
    return money.symbol + ' ' + numberFormat(abs % 1 === 0 ? 0 : 1).format(abs);
  }

  function fmtPct(x, dec) {
    if (x == null || !isFinite(x)) return '—';
    return numberFormat(dec == null ? 0 : dec).format(x * 100) + '%';
  }

  function fmtSignedPct(x) {
    if (x == null || !isFinite(x)) return '—';
    const v = Math.round(x * 100);
    return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v) + '%';
  }

  /* ---------- Fórmulas tipo Excel: "=3.5*2", "12+4,50", "(3+2)*4", "50*10%" ---------- */

  function evalExpr(src) {
    const s = String(src == null ? '' : src).replace(/[×xX]/g, '*').replace(/÷/g, '/').replace(/\s+/g, '');
    if (!s) return NaN;
    let i = 0;
    function post(v) {
      while (s[i] === '%') { i++; v = v / 100; }
      return v;
    }
    function factor() {
      const c = s[i];
      if (c === '+') { i++; return factor(); }
      if (c === '-') { i++; return -factor(); }
      if (c === '(') {
        i++;
        const v = expr();
        if (s[i] !== ')') throw new Error('paréntesis');
        i++;
        return post(v);
      }
      const m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
      if (!m) throw new Error('número');
      i += m[0].length;
      return post(parseFloat(m[0]));
    }
    function term() {
      let v = factor();
      while (s[i] === '*' || s[i] === '/') {
        const op = s[i++];
        const r = factor();
        v = op === '*' ? v * r : v / r;
      }
      return v;
    }
    function expr() {
      let v = term();
      while (s[i] === '+' || s[i] === '-') {
        const op = s[i++];
        const r = term();
        v = op === '+' ? v + r : v - r;
      }
      return v;
    }
    try {
      const v = expr();
      return i === s.length && isFinite(v) ? v : NaN;
    } catch (e) {
      return NaN;
    }
  }

  /* Normaliza separadores: "3,50" → 3.50 · "1,234.50" → 1234.50 · "1.234,50" → 1234.50 */
  function normalizeNumberTokens(s) {
    return s.replace(/\d[\d.,]*|[.,]\d+/g, function (tok) {
      const hasC = tok.indexOf(',') >= 0, hasD = tok.indexOf('.') >= 0;
      if (hasC && hasD) {
        return tok.lastIndexOf(',') > tok.lastIndexOf('.')
          ? tok.replace(/\./g, '').replace(',', '.')
          : tok.replace(/,/g, '');
      }
      if (hasC) {
        const parts = tok.split(',');
        if (parts.length === 2 && (parts[1].length !== 3 || parts[0] === '0' || parts[0] === '')) {
          return (parts[0] || '0') + '.' + parts[1];
        }
        return parts.join('');
      }
      if (hasD) {
        const parts = tok.split('.');
        if (parts.length > 2) return parts.join('');
      }
      return tok;
    });
  }

  function cleanAmountText(input) {
    return String(input == null ? '' : input)
      .trim()
      .replace(/^=/, '')
      .replace(/s\/\.?|us\$|pen|soles?|sol|\$|€/gi, '')
      .replace(/\s+/g, '');
  }

  /* Devuelve el monto como número (2 decimales) o NaN si no se entiende. */
  function parseAmount(input) {
    if (typeof input === 'number') return isFinite(input) ? round2(input) : NaN;
    const s = cleanAmountText(input);
    if (!s) return NaN;
    const v = evalExpr(normalizeNumberTokens(s));
    return isFinite(v) ? round2(v) : NaN;
  }

  /* ¿El texto es una operación (para mostrar el resultado en vivo)? */
  function isFormula(input) {
    if (/^=/.test(String(input == null ? '' : input).trim())) return true;
    const t = cleanAmountText(input).replace(/^[-+]/, '');
    return /[-+*/x×÷%()]/i.test(t);
  }

  /* ---------- Texto ---------- */

  function norm(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  }

  function uid() {
    try {
      if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    } catch (e) { /* contexto no seguro */ }
    return 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }

  /* Color de texto legible encima de un relleno (blanco o casi negro). */
  function relLum(hex) {
    const h = hex.replace('#', '');
    const c = [0, 2, 4].map(function (i) {
      const v = parseInt(h.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function contrast(a, b) {
    const la = relLum(a), lb = relLum(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }
  function textOn(hex) {
    return contrast('#ffffff', hex) >= contrast('#0b0b0b', hex) ? '#ffffff' : '#0b0b0b';
  }

  /* ---------- Criterios tipo Excel para filtrar montos: ">5", "<=10", "3-8", "<>4.5" ---------- */

  function parseCriteria(text) {
    const s = String(text == null ? '' : text).trim();
    if (!s) return null;
    let m = /^(>=|<=|<>|!=|>|<|=)\s*(.+)$/.exec(s);
    if (m) {
      const v = parseAmount(m[2]);
      if (!isFinite(v)) return { invalid: true };
      const op = m[1] === '!=' ? '<>' : m[1];
      return { test: function (x) {
        switch (op) {
          case '>': return x > v;
          case '<': return x < v;
          case '>=': return x >= v;
          case '<=': return x <= v;
          case '<>': return Math.abs(x - v) > 0.004;
          default: return Math.abs(x - v) < 0.005;
        }
      } };
    }
    m = /^(.+?)\s*(?:\.\.|–|—|\s-\s|-|a)\s*(.+)$/.exec(s);
    if (m) {
      const a = parseAmount(m[1]), b = parseAmount(m[2]);
      if (isFinite(a) && isFinite(b)) {
        const lo = Math.min(a, b), hi = Math.max(a, b);
        return { test: function (x) { return x >= lo - 0.004 && x <= hi + 0.004; } };
      }
    }
    const v = parseAmount(s);
    if (!isFinite(v)) return { invalid: true };
    return { test: function (x) { return Math.abs(x - v) < 0.005; } };
  }

  /* ---------- DOM ---------- */

  function h(tag, attrs) {
    const el = document.createElement(tag);
    const a = attrs || {};
    Object.keys(a).forEach(function (k) {
      const v = a[k];
      if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    });
    for (let i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }

  function append(el, child) {
    if (child == null || child === false) return;
    if (Array.isArray(child)) { child.forEach(function (c) { append(el, c); }); return; }
    el.appendChild(typeof child === 'object' ? child : document.createTextNode(String(child)));
  }

  function svgIcon(name, size) {
    const s = size || 20;
    const paths = ICONS[name] || '';
    const span = document.createElement('span');
    span.className = 'ico';
    span.setAttribute('aria-hidden', 'true');
    span.innerHTML = '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + paths + '</svg>';
    return span;
  }

  const ICONS = {
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    upload: '<path d="M12 20V9M7 14l5-5 5 5M5 4h14"/>',
    table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16"/>',
    chart: '<path d="M4 20V11M10 20V5M16 20v-6M3 20h18"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.5v.01"/>',
    stop: '<circle cx="12" cy="12" r="9"/><path d="M8.5 8.5l7 7M15.5 8.5l-7 7"/>',
    bolt: '<path d="M13 3L5 13h6l-1 8 8-10h-6z"/>',
    filter: '<path d="M4 5h16l-6 8v6l-4-2v-4z"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'
  };

  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

  function debounce(fn, ms) {
    let t = null;
    return function () {
      const args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  }

  function download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  function slug(s) {
    return norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'cat';
  }

  return {
    DIAS: DIAS, DIAS_CORTOS: DIAS_CORTOS, MESES: MESES, MESES_CORTOS: MESES_CORTOS,
    pad2: pad2, toISO: toISO, parseISO: parseISO, isISODate: isISODate, isHM: isHM,
    todayISO: todayISO, nowHM: nowHM, addDays: addDays, diffDays: diffDays, dayCount: dayCount,
    weekday: weekday, startOfWeek: startOfWeek, daysInMonth: daysInMonth, startOfMonth: startOfMonth,
    endOfMonth: endOfMonth, startOfYear: startOfYear, endOfYear: endOfYear, addMonths: addMonths,
    eachDay: eachDay, minISO: minISO, maxISO: maxISO, isoWeek: isoWeek, cap: cap,
    fmtDayMonth: fmtDayMonth, fmtDateShort: fmtDateShort, fmtDateMedium: fmtDateMedium,
    fmtDateLong: fmtDateLong, fmtDMY: fmtDMY, fmtMonth: fmtMonth, fmtMonthShort: fmtMonthShort,
    fmtRange: fmtRange,
    setCurrency: setCurrency, currency: currency, round2: round2, sumMoney: sumMoney, fmtNum: fmtNum,
    fmtMoney: fmtMoney, fmtMoneyShort: fmtMoneyShort, fmtAxisMoney: fmtAxisMoney, fmtPct: fmtPct,
    fmtSignedPct: fmtSignedPct,
    evalExpr: evalExpr, parseAmount: parseAmount, isFormula: isFormula, parseCriteria: parseCriteria,
    norm: norm, uid: uid, contrast: contrast, textOn: textOn, slug: slug,
    h: h, append: append, svgIcon: svgIcon, clear: clear, debounce: debounce, download: download
  };
});
