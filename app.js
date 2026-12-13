import * as store from './store.js';

// ═════════════════════════ Utilidades ═════════════════════════
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const eurFmt = (() => {
  // useGrouping 'always' → "8.964,90 €" (en es-ES, por defecto, 4 cifras salen sin punto)
  try { return new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', useGrouping: 'always' }); }
  catch { return new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }); }
})();
const money = (n) => eurFmt.format(Math.abs(n) < 0.005 ? 0 : n || 0);
const signed = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + eurFmt.format(Math.abs(n));
const pct = (n) => { const r = Math.round(n * 100) / 100 || 0; return (r > 0 ? '+' : '') + r.toLocaleString('es-ES', { maximumFractionDigits: 2 }) + ' %'; };
const round2 = (n) => Math.round(n * 100) / 100;
const toISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parseISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const today = () => toISO(new Date());
const daysBetween = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 86400000);
const fmtDate = (s) => (s ? parseISO(s).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const fmtShort = (s) => (s ? parseISO(s).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }) : '');
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const monthLabel = (y, m) => cap(new Date(y, m, 1).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }));
const monthKey = (y, m) => `${y}-${String(m + 1).padStart(2, '0')}`;
const endOfMonth = (y, m) => toISO(new Date(y, m + 1, 0));

/** Acepta "1234,56", "1.234,56", "1234.56" */
function parseAmount(s) {
  s = String(s ?? '').trim().replace(/\s|€/g, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  return Number(s);
}
const amountInput = (n) => (n === undefined || n === null || n === '' ? '' : (Number.isInteger(+n) ? String(+n) : (+n).toFixed(2)).replace('.', ','));

function addPeriod(dateStr, freq, anchorDay) {
  const d = parseISO(dateStr);
  if (freq === 'weekly') { d.setDate(d.getDate() + 7); return toISO(d); }
  const months = { quarterly: 3, fourmonthly: 4, semiannual: 6, yearly: 12 }[freq] || 1;
  let y = d.getFullYear(), m = d.getMonth() + months;
  y += Math.floor(m / 12); m %= 12;
  const last = new Date(y, m + 1, 0).getDate();
  return toISO(new Date(y, m, Math.min(anchorDay || d.getDate(), last)));
}

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2200);
}

// ═════════════════════════ Catálogos ═════════════════════════
const KINDS = {
  corriente: { label: 'Cuenta corriente', plural: 'Cuentas corrientes', icon: '🏦', available: true },
  ahorro: { label: 'Ahorro', plural: 'Ahorro', icon: '🐷', available: true },
  deposito: { label: 'Depósito', plural: 'Depósitos', icon: '🔒', available: false },
  inversion: { label: 'Inversión', plural: 'Inversión', icon: '📈', available: false },
  robo: { label: 'Cartera automatizada', plural: 'Carteras automatizadas (robo-advisors)', icon: '🤖', available: false },
  pension: { label: 'Plan de pensiones', plural: 'Planes de pensiones', icon: '🏛️', available: false },
  efectivo: { label: 'Efectivo', plural: 'Efectivo', icon: '💶', available: true },
  otro: { label: 'Otro', plural: 'Otros', icon: '📁', available: true },
};
const TYPES = {
  expense: { label: 'Gasto', icon: '🧾' },
  income: { label: 'Ingreso', icon: '💰' },
  transfer: { label: 'Traspaso', icon: '🔁' },
  yield: { label: 'Rendimiento', icon: '✨' },
  set: { label: 'Actualizar saldo', icon: '🎯' },
};
const EXPENSE_CATS = ['Hogar y necesidades', 'Ocio y caprichos', 'Donaciones y solidaridad'];
// Categorías antiguas → nuevas (los gastos ya apuntados se reasignan solos, sin tocar los datos)
const OLD_CATS = {
  Vivienda: 'Hogar y necesidades', Suministros: 'Hogar y necesidades', 'Alimentación': 'Hogar y necesidades', Transporte: 'Hogar y necesidades',
  'Salud y seguros': 'Hogar y necesidades', Salud: 'Hogar y necesidades', Seguros: 'Hogar y necesidades', Impuestos: 'Hogar y necesidades',
  'Ocio y compras': 'Ocio y caprichos', Ocio: 'Ocio y caprichos', Compras: 'Ocio y caprichos', Suscripciones: 'Ocio y caprichos', Viajes: 'Ocio y caprichos', Otros: 'Ocio y caprichos',
  Donaciones: 'Donaciones y solidaridad',
};
const normCat = (c) => (c ? OLD_CATS[c] || (EXPENSE_CATS.includes(c) ? c : 'Ocio y caprichos') : 'Ocio y caprichos');
const EXTERNAL_CAT = 'Desde otra cuenta mía';
const INCOME_CATS = ['Nómina', 'Paga extra', 'Ingreso extra', 'Aportación empresa', 'Devoluciones', EXTERNAL_CAT, 'Otros'];
const FREQS = { weekly: 'Semanal', monthly: 'Mensual', quarterly: 'Trimestral', fourmonthly: 'Cuatrimestral', semiannual: 'Semestral', yearly: 'Anual' };
const INVEST_KINDS = ['inversion', 'robo', 'pension'];
const VAL_FREQS = { monthly: { label: 'Cada mes', days: 31 }, quarterly: { label: 'Cada trimestre', days: 92 }, semiannual: { label: 'Cada semestre', days: 183 }, yearly: { label: 'Cada año', days: 366 } };
const valFreq = (a) => VAL_FREQS[a.valuationFreq] || VAL_FREQS.quarterly;
const PENSION_LIMITS = { individual: 1500, empleo: 10000 }; // límites anuales deducibles vigentes en 2026
const isInvest = (a) => INVEST_KINDS.includes(a.kind);
const showGain = (a) => isInvest(a) || a.kind === 'deposito';
const RISK_LABEL = (r) => (r <= 3 ? 'conservador' : r <= 6 ? 'moderado' : 'dinámico');

// ═════════════════════════ Estado ═════════════════════════
let S = store.getState();
let nav = { tab: 'home' };
let summaryMonth = (() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; })();
let showArchived = false;

const acc = (id) => S.accounts.find((a) => a.id === id);
const accName = (id) => acc(id)?.name || '(cuenta borrada)';
const accountsSorted = (includeArchived = false) => S.accounts
  .filter((a) => includeArchived || !a.archived)
  .sort((a, b) => Object.keys(KINDS).indexOf(a.kind) - Object.keys(KINDS).indexOf(b.kind) || a.name.localeCompare(b.name, 'es'));

/** El saldo inicial de una cuenta ya incluye lo ocurrido antes de su fecha: esos movimientos no se vuelven a sumar en ESA cuenta. */
function applies(accountId, date) {
  const a = S.accounts.find((x) => x.id === accountId);
  return !!a && (!a.initialDate || date >= a.initialDate);
}

function sortedMovements() {
  return [...S.movements].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.createdAt || 0) - (b.createdAt || 0)));
}

/** Saldo, capital aportado y ganancia por cuenta (opcionalmente hasta una fecha). */
function computeBalances(until = null) {
  const res = {};
  for (const a of S.accounts) {
    const before = until && a.initialDate && a.initialDate > until;
    const b = before ? 0 : +a.initialBalance || 0;
    const hasContrib = a.initialContributed !== undefined && a.initialContributed !== null && a.initialContributed !== '';
    res[a.id] = { balance: b, contributed: before ? 0 : hasContrib ? +a.initialContributed : b };
  }
  for (const m of sortedMovements()) {
    if (until && m.date > until) break;
    const amt = +m.amount || 0;
    const A = applies(m.accountId, m.date) ? res[m.accountId] : null;
    const B = m.toAccountId && applies(m.toAccountId, m.date) ? res[m.toAccountId] : null;
    switch (m.type) {
      case 'income': if (A) { A.balance += amt; A.contributed += amt; } break;
      case 'expense': if (A) { A.balance -= amt; A.contributed -= amt; } break;
      case 'transfer':
        if (A) { A.balance -= amt; A.contributed -= amt; }
        if (B) { B.balance += amt; B.contributed += amt; }
        break;
      case 'yield': if (A) A.balance += amt; break;
      case 'set': if (A) A.balance = amt; break;
    }
  }
  for (const a of S.accounts) {
    const r = res[a.id];
    r.balance = round2(r.balance); r.contributed = round2(r.contributed);
    r.gain = round2(r.balance - r.contributed);
    // En carteras automatizadas el % se calcula como la entidad: sobre lo invertido, sin contar el efectivo
    const ci = a.kind === 'robo' ? cashInfo(a, r.balance) : null;
    r.cash = ci ? ci.cash : 0;
    r.pctBase = round2(r.contributed - r.cash);
    r.gainPct = r.pctBase > 0 ? (r.gain / r.pctBase) * 100 : null;
  }
  return res;
}

function totals(bal) {
  let total = 0, avail = 0;
  for (const a of S.accounts) { const b = bal[a.id]?.balance || 0; total += b; if (a.available) avail += b; }
  return { total: round2(total), avail: round2(avail), locked: round2(total - avail) };
}

function monthStats(y, m) {
  const k = monthKey(y, m);
  const r = { income: 0, fixed: 0, extra: 0, yields: 0, byCat: {} };
  for (const mv of S.movements) {
    if (!mv.date?.startsWith(k)) continue;
    const amt = +mv.amount || 0;
    if (mv.type === 'income') { if (mv.category !== EXTERNAL_CAT) r.income += amt; } // dinero propio de otra cuenta: no es ingreso
    else if (mv.type === 'yield') r.yields += amt;
    else if (mv.type === 'expense') {
      if (mv.fixed) r.fixed += amt; else r.extra += amt;
      const c = normCat(mv.category); r.byCat[c] = (r.byCat[c] || 0) + amt;
    }
  }
  r.expenses = r.fixed + r.extra;
  r.saved = r.income - r.expenses;
  r.rate = r.income > 0 && r.saved / r.income >= -1 ? (r.saved / r.income) * 100 : null; // sin sentido si los gastos superan el doble de los ingresos
  return r;
}

const pendingRecurring = () => S.recurring
  .filter((r) => r.active !== false && r.nextDate && r.nextDate <= today() && (!r.endDate || r.nextDate <= r.endDate))
  .sort((a, b) => (a.nextDate < b.nextDate ? -1 : 1));

function valueReminders() {
  const t = today();
  return S.accounts.filter((a) => isInvest(a) && !a.archived)
    .map((a) => ({ a, last: lastValueUpdate(a) }))
    .filter((x) => !x.last || daysBetween(x.last, t) > valFreq(x.a).days);
}

function depositAlerts(bal) {
  const t = today();
  return S.accounts
    .filter((a) => a.kind === 'deposito' && !a.archived && a.maturityDate)
    .map((a) => ({ a, days: daysBetween(t, a.maturityDate), bal: bal[a.id]?.balance || 0 }))
    .filter((x) => x.days <= 30)
    .sort((x, y) => x.days - y.days);
}

function estimatedInterest(a, principal) {
  if (!a.tae || !a.maturityDate) return 0;
  const start = a.startDate || a.initialDate || today();
  const days = Math.max(0, daysBetween(start, a.maturityDate));
  return round2(principal * (+a.tae / 100) * (days / 365));
}

// ═════════════════════════ Render principal ═════════════════════════
function render() {
  const view = $('#view');
  const activeTab = nav.tab === 'accounts' ? (nav.back?.tab || 'home') : nav.tab;
  $$('#tabbar [data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === activeTab));
  if (!store.isReady()) { view.innerHTML = '<div class="loading">Cargando…</div>'; return; }
  let title = 'Mis Finanzas', back = false, html = '';
  if (nav.tab === 'home' && nav.group) { const g = HOME_GROUPS.find((x) => x.key === nav.group); if (!g) { nav = { tab: 'home' }; return render(); } title = g.title; back = true; html = viewGroup(g); }
  else if (nav.tab === 'home') html = viewHome();
  else if (nav.tab === 'accounts' && nav.accountId) { const a = acc(nav.accountId); if (!a) { nav = { tab: 'home' }; return render(); } title = a.name; back = true; html = withChartWidth(wideCharts() ? 680 : 340, () => viewAccount(a)); }
  else if (nav.tab === 'accounts' || (nav.tab === 'more' && nav.sub === 'accounts')) { nav = { tab: 'more', sub: 'accounts' }; title = 'Todas las cuentas'; back = true; html = viewAccounts(); }
  else if (nav.tab === 'cuentas') { const sec = ANALISIS.find((x) => x.k === nav.sub); title = sec ? sec.title : 'Análisis de datos'; back = !!sec; html = withChartWidth(wideCharts() ? 680 : 340, viewCuentas); }
  else if (nav.tab === 'inversiones') { title = 'Inversiones'; html = withChartWidth(wideCharts() ? 680 : 340, viewInversiones); }
  else if (nav.tab === 'more' && nav.sub === 'recurring') { title = 'Fijos y automáticos'; back = true; html = viewRecurring(); }
  else if (nav.tab === 'more' && nav.sub === 'movements') { title = 'Todos los movimientos'; back = true; html = viewAllMovements(); }
  else if (nav.tab === 'more') { title = 'Más'; html = viewMore(); }
  $('#title').innerHTML = (back ? `<button class="back" data-action="back"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg><span>${esc(backLabel())}</span></button>` : '') + `<span class="title-t">${esc(title)}</span>`;
  view.innerHTML = html;
  bindCharts();
}

/** Texto del botón de volver: adónde lleva. */
function backLabel() {
  if (nav.tab === 'home' && nav.group) return 'Inicio';
  if (nav.tab === 'cuentas' && nav.sub) return 'Análisis';
  if (nav.tab === 'more') return 'Más';
  const b = nav.back;
  if (!b) return 'Inicio';
  if (b.tab === 'home') return b.group ? (HOME_GROUPS.find((g) => g.key === b.group)?.title || 'Volver') : 'Inicio';
  return { cuentas: 'Análisis', inversiones: 'Inversiones', more: b.sub === 'accounts' ? 'Volver' : 'Más' }[b.tab] || 'Volver';
}

// ─── Inicio ───
const KIND_SVG = {
  corriente: '<path d="M3 21h18M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 10l9-6 9 6z"/>',
  ahorro: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/>',
  deposito: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  inversion: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>',
  robo: '<rect x="5" y="8" width="14" height="11" rx="2"/><path d="M12 4v4M9 13h.01M15 13h.01M9 16h6"/>',
  pension: '<path d="M3 12a9 9 0 0 1 18 0zM12 12v7a2 2 0 0 0 4 0"/>',
  efectivo: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>',
  otro: '<path d="M4 6h5l2 2h9v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/>',
};
const kindIcon = (k) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${KIND_SVG[k] || KIND_SVG.otro}</svg>`;

// ─── Inicio: ocultar cifras y grupos plegables (preferencias guardadas en este dispositivo) ───
const prefGet = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } };
const prefSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } };
let hideAmounts = prefGet('mf-hide-amounts', false);
let heroSplit = prefGet('mf-hero-split', false);
const hm = (v) => (hideAmounts ? '•••• €' : money(v));
const HOME_GROUPS = [
  { key: 'cuentas', title: 'Cuentas', kinds: ['corriente', 'efectivo', 'otro'] },
  { key: 'huchas', title: 'Huchas', kinds: ['ahorro'] },
  { key: 'depositos', title: 'Depósitos', kinds: ['deposito'] },
  { key: 'pensiones', title: 'Planes de pensiones', kinds: ['pension'] },
  { key: 'inversiones', title: 'Inversiones', kinds: ['inversion', 'robo'] },
];
// Colores para los botones de cada cuenta (stops 50,100,200,400,600,800,900)
const RAMPS = {
  azul: { label: 'Azul', c: ['#E6F1FB', '#B5D4F4', '#85B7EB', '#378ADD', '#185FA5', '#0C447C', '#042C53'] },
  naranja: { label: 'Naranja', c: ['#FAECE7', '#F5C4B3', '#F0997B', '#D85A30', '#993C1D', '#712B13', '#4A1B0C'] },
  rojo: { label: 'Rojo', c: ['#FCEBEB', '#F7C1C1', '#F09595', '#E24B4A', '#A32D2D', '#791F1F', '#501313'] },
  lila: { label: 'Lila', c: ['#EEEDFE', '#CECBF6', '#AFA9EC', '#7F77DD', '#534AB7', '#3C3489', '#26215C'] },
  rosa: { label: 'Rosa', c: ['#FBEAF0', '#F4C0D1', '#ED93B1', '#D4537E', '#993556', '#72243E', '#4B1528'] },
  ambar: { label: 'Ámbar', c: ['#FAEEDA', '#FAC775', '#EF9F27', '#BA7517', '#854F0B', '#633806', '#412402'] },
  verde: { label: 'Verde', c: ['#EAF3DE', '#C0DD97', '#97C459', '#639922', '#3B6D11', '#27500A', '#173404'] },
  turquesa: { label: 'Turquesa', c: ['#E1F5EE', '#9FE1CB', '#5DCAA5', '#1D9E75', '#0F6E56', '#085041', '#04342C'] },
  gris: { label: 'Gris', c: ['#F1EFE8', '#D3D1C7', '#B4B2A9', '#888780', '#5F5E5A', '#444441', '#2C2C2A'] },
};
const COLOR_LEVELS = { s: 'Suave', m: 'Media', i: 'Intensa' };
// Fondo, texto, subtítulo y porción del rosco (modo claro y oscuro) según la intensidad
function colorVars(hue, level) {
  const c = (RAMPS[hue] || RAMPS.azul).c;
  const L = { s: [c[0], c[5], c[4], c[1]], m: [c[2], c[6], c[5], c[2]], i: [c[3], '#fff', c[0], c[3]] }[level] || [c[0], c[5], c[4], c[1]];
  const D = { s: [c[5], c[1], c[2], c[2]], m: [c[4], c[0], c[1], c[3]], i: [c[3], '#fff', c[0], c[4]] }[level] || [c[5], c[1], c[2], c[2]];
  return { slice: L[3], style: `--cb:${L[0]};--cf:${L[1]};--cs:${L[2]};--cbd:${D[0]};--cfd:${D[1]};--csd:${D[2]}` };
}
const GROUP_HUE = { cuentas: 'azul', huchas: 'verde', depositos: 'ambar', pensiones: 'rosa', inversiones: 'turquesa' };
const GROUP_SLICE = { cuentas: '#378ADD', huchas: '#639922', depositos: '#BA7517', pensiones: '#D4537E', inversiones: '#1D9E75' };
const AUTO_SHADES = [5, 4, 3, 2, 1, 6];
/** Rosco SVG a partir de [{ v, color }]. */
function donutSvg(parts, size = 96, label = 'Reparto') {
  const tot = parts.reduce((s2, x) => s2 + Math.max(0, x.v), 0);
  if (tot <= 0) return '';
  const r = 38, C = 2 * Math.PI * r, live = parts.filter((x) => x.v > 0), gap = live.length > 1 ? 1.2 : 0;
  let off = 0;
  const arcs = live.map((x) => { const len = (x.v / tot) * C; const el = `<circle cx="50" cy="50" r="${r}" stroke="${x.color}" stroke-dasharray="${Math.max(0.6, len - gap).toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}"/>`; off += len; return el; }).join('');
  return `<svg class="donut" viewBox="0 0 100 100" width="${size}" height="${size}" role="img" aria-label="${esc(label)}"><g transform="rotate(-90 50 50)" fill="none" stroke-width="16">${arcs}</g></svg>`;
}
/** Rosco pequeño que al tocarlo se amplía. */
const donutButton = (src, parts, size, label) => { const svg = donutSvg(parts, size, label); return svg ? `<button class="donut-btn" data-action="donut-zoom" data-src="${src}" title="Ver porcentajes" aria-label="${esc(label)}: ver porcentajes">${svg}</button>` : ''; };

/** Datos de un rosco: título, total y partes con nombre, valor y color. */
function donutData(src) {
  const bal = computeBalances(), list = accountsSorted();
  if (src === 'home') {
    const parts = HOME_GROUPS.map((g) => ({ name: g.title, v: list.filter((a) => g.kinds.includes(a.kind)).reduce((s2, a) => s2 + (bal[a.id]?.balance || 0), 0), color: GROUP_SLICE[g.key] })).filter((x) => x.v);
    return { title: 'Reparto del patrimonio', parts };
  }
  const g = HOME_GROUPS.find((x) => `group:${x.key}` === src); if (!g) return null;
  return { title: `Reparto de ${g.title}`, parts: groupItems(g, bal).map((x) => ({ name: x.a.name, v: x.b.balance || 0, color: x.cv.slice })) };
}

/** Ventana con el rosco grande, los % fuera de cada porción y el desglose debajo. */
function openDonutZoom(src) {
  const d = donutData(src); if (!d) return;
  const parts = d.parts.filter((x) => x.v > 0).sort((x, y) => y.v - x.v);
  const tot = parts.reduce((s2, x) => s2 + x.v, 0); if (tot <= 0) return;
  const cx = 160, cy = 140, r = 80, C = 2 * Math.PI * r, gap = parts.length > 1 ? 1.5 : 0;
  let off = 0; const arcs = [], labels = [];
  for (const x of parts) {
    const frac = x.v / tot, len = frac * C;
    arcs.push(`<circle cx="${cx}" cy="${cy}" r="${r}" stroke="${x.color}" stroke-dasharray="${Math.max(0.8, len - gap).toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}"/>`);
    const mid = ((off + len / 2) / C) * 2 * Math.PI - Math.PI / 2, R = r + 40;
    labels.push({ x: cx + R * Math.cos(mid), y: cy + R * Math.sin(mid) + 5, t: `${frac >= 0.995 ? 100 : Math.max(frac < 0.01 ? 0 : 1, Math.round(frac * 100))} %`, small: frac < 0.01 });
    off += len;
  }
  // Evita que las etiquetas de porciones contiguas se monten
  for (let i = 1; i < labels.length; i++) {
    const a = labels[i - 1], b = labels[i];
    if (Math.abs(a.x - b.x) < 36 && Math.abs(a.y - b.y) < 16) b.y = a.y + (b.y >= a.y ? 16 : -16);
  }
  const txt = labels.map((l) => `<text x="${l.x.toFixed(1)}" y="${l.y.toFixed(1)}" text-anchor="middle" class="dz-l">${l.small ? '<1 %' : l.t}</text>`).join('');
  const svg = `<svg class="dz-svg" viewBox="0 0 320 280" role="img" aria-label="${esc(d.title)}"><g transform="rotate(-90 ${cx} ${cy})" fill="none" stroke-width="40">${arcs.join('')}</g>${txt}
    <text x="${cx}" y="${cy - 4}" text-anchor="middle" class="dz-c1">Total</text><text x="${cx}" y="${cy + 18}" text-anchor="middle" class="dz-c2">${hm(tot)}</text></svg>`;
  const rows = parts.map((x) => `<li><i style="background:${x.color}"></i><span class="dz-n">${esc(x.name)}</span><span class="dz-p">${pct0(x.v, tot)}</span><span class="dz-v">${hm(x.v)}</span></li>`).join('');
  openSheet(d.title, `${svg}<ul class="dz-list">${rows}</ul>`);
}
const pct0 = (v, t) => (t > 0 ? `${Math.round((v / t) * 100)} %` : '');

const GROUP_ADD_LABEL = { cuentas: 'Nuevo movimiento', huchas: 'Nueva aportación', depositos: 'Nuevo depósito', pensiones: 'Nueva aportación', inversiones: 'Nueva aportación' };

function accountTile(a, b, flag) {
  let sub = a.available ? 'Disponible' : 'Inmovilizado';
  if (a.kind === 'deposito' && a.maturityDate) sub = `Vence ${fmtDate(a.maturityDate)}`;
  else if (showGain(a) && b.gain !== 0) sub = `<span class="${b.gain >= 0 ? 'up' : 'down'}">${hideAmounts ? '' : signed(b.gain)}${b.gainPct !== null ? `${hideAmounts ? '' : ' '}(${pct(b.gainPct)})` : ''}</span>`;
  return `<button class="tile k-${a.kind}" data-action="open-account" data-id="${a.id}">
    ${flag ? `<span class="tflag">${esc(flag)}</span>` : ''}${kindIcon(a.kind)}<span class="tn">${esc(a.name)}</span><span class="tv">${hm(b.balance)}</span><span class="ts">${sub}</span></button>`;
}

function homeFlags(bal) {
  // Solo avisos de vencimiento de depósitos (sin "Toca valorar")
  const flags = {};
  for (const { a, days } of depositAlerts(bal)) flags[a.id] = days < 0 ? 'Vencido' : days === 0 ? 'Vence hoy' : `Vence en ${days} días`;
  return flags;
}

function viewHome() {
  if (!S.accounts.length) {
    return `<div class="card empty"><div class="big-emoji">👋</div>
      <h3>Bienvenido</h3><p>Empieza creando tus cuentas: la de la nómina, ahorro, depósitos, inversión…<br>Con el saldo que tengan hoy.</p>
      <button class="btn" data-action="new-account">Crear mi primera cuenta</button></div>`;
  }
  const bal = computeBalances(), t = totals(bal);
  const pend = pendingRecurring();

  const list0 = accountsSorted();
  const gTot = HOME_GROUPS.map((g) => ({ g, v: list0.filter((a) => g.kinds.includes(a.kind)).reduce((s2, a) => s2 + (bal[a.id]?.balance || 0), 0) }));
  const gSum = gTot.reduce((s2, x) => s2 + Math.max(0, x.v), 0);
  let h = `<section class="hero2">
    <div class="h2-top">
      <div class="h2-main"><div class="label">Patrimonio total</div>
        <div class="h2-big"><span class="big">${hm(t.total)}</span>
        <button class="h2-more" data-action="toggle-split" aria-expanded="${heroSplit}" aria-label="${heroSplit ? 'Ocultar desglose' : 'Ver disponible e inmovilizado'}"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${heroSplit ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'}"/></svg></button></div>
        <label class="switch"><span>Ocultar</span><input type="checkbox" data-action="toggle-hide" ${hideAmounts ? 'checked' : ''}><i aria-hidden="true"></i></label></div>
      ${donutButton('home', gTot.map((x) => ({ v: x.v, color: GROUP_SLICE[x.g.key] })), 96, 'Reparto del patrimonio por grupos')}
    </div>
    ${heroSplit ? `<div class="split">
      <div><div class="k">Disponible</div><div class="v">${hm(t.avail)}</div></div>
      <div><div class="k">Inmovilizado</div><div class="v">${hm(t.locked)}</div></div>
    </div>` : ''}</section>`;

  if (pend.length) {
    h += `<section class="card"><h2>Pendientes de confirmar (${pend.length})</h2>
      ${pend.map((r) => `<div class="pending">
        <div class="row-icon">${TYPES[r.type].icon}</div>
        <div class="grow"><div class="row-title">${esc(r.name)}</div>
        <div class="row-sub">${fmtShort(r.nextDate)} (${esc(r.type === 'transfer' ? `${accName(r.accountId)} → ${accName(r.toAccountId)}` : accName(r.accountId))})</div></div>
        <div class="row-amt ${r.type === 'income' ? 'pos' : ''}">${hm(+r.amount)}</div>
        <button class="btn small" data-action="rec-confirm" data-id="${r.id}" title="Confirmar">✓</button>
        <button class="btn small secondary" data-action="rec-edit-confirm" data-id="${r.id}" title="Cambiar importe">✎</button>
      </div>`).join('')}
      <div class="btn-row" style="margin-top:8px"><button class="link" data-action="rec-skip-all">Saltar todos</button></div></section>`;
  }

  // Una tarjeta por grupo (abre su página) con un "+" para apuntar rápido
  const flags = homeFlags(bal), list = accountsSorted();
  h += '<div class="gcards">' + HOME_GROUPS.map((g) => {
    const accs = list.filter((a) => g.kinds.includes(a.kind));
    if (!accs.length) return '';
    const total = accs.reduce((s2, a) => s2 + (bal[a.id]?.balance || 0), 0);
    const fl = accs.map((a) => flags[a.id]).filter(Boolean);
    return `<div class="gcard-row k-${g.kinds[0]}">
      <button class="gcard" data-action="open-group" data-g="${g.key}">${kindIcon(g.kinds[0])}
        <span class="gc-t">${g.title}<small>${accs.length} ${accs.length === 1 ? 'cuenta' : 'cuentas'}${total > 0 && gSum > 0 ? ` (${pct0(total, gSum)})` : ''}${fl.length ? `, ${esc(fl.length === 1 ? fl[0].toLowerCase() : `${fl.length} avisos`)}` : ''}</small></span>
        <span class="gc-v">${hm(total)}</span><span class="gc-chev" aria-hidden="true">›</span></button>
      <button class="gplus" data-action="group-add" data-g="${g.key}" aria-label="${GROUP_ADD_LABEL[g.key]}" title="${GROUP_ADD_LABEL[g.key]}">+</button></div>`;
  }).join('') + '</div>';
  h += `<div class="add-row"><button class="btn secondary" data-action="new-account">+ Nueva cuenta</button></div>`;
  return h;
}

/** Cuentas de un grupo (de más a menos dinero) con su color y su tarjeta. */
function groupItems(g, bal) {
  const flags = homeFlags(bal);
  const accs = accountsSorted().filter((a) => g.kinds.includes(a.kind)).sort((x, y) => (bal[y.id]?.balance || 0) - (bal[x.id]?.balance || 0));
  const posTot = accs.reduce((s2, a) => s2 + Math.max(0, bal[a.id]?.balance || 0), 0);
  const hue = GROUP_HUE[g.key];
  let autoIdx = 0;
  return accs.map((a) => {
    const b = bal[a.id] || { balance: 0 };
    let cv, dot = '';
    if (a.color && RAMPS[a.color]) cv = colorVars(a.color, a.colorLevel || 's');
    else {
      const shade = RAMPS[hue].c[AUTO_SHADES[autoIdx++ % AUTO_SHADES.length]];
      cv = { ...colorVars(hue, 's'), slice: shade };
      dot = `<i class="ac-dot" style="background:${shade}"></i>`;
    }
    let sub = a.available ? 'Disponible' : 'Inmovilizado';
    if (a.kind === 'deposito' && a.maturityDate) sub = flags[a.id] || `Vence ${fmtDate(a.maturityDate)}`;
    else if (showGain(a) && b.gain && !hideAmounts) sub = `${signed(b.gain)}${b.gainPct !== null ? ` (${pct(b.gainPct)})` : ''}`;
    const p = posTot > 0 && b.balance > 0 ? ` (${pct0(b.balance, posTot)})` : '';
    return { a, b, cv, html: `<button class="acard" style="${cv.style}" data-action="open-account" data-id="${a.id}">${kindIcon(a.kind)}
      <span class="gc-t"><span>${dot}${esc(a.name)}</span><small>${esc(sub)}${p}</small></span><span class="gc-v">${hm(b.balance)}</span><span class="gc-chev" aria-hidden="true">›</span></button>` };
  });
}

/** Página de un grupo de Inicio: total, rosco y una tarjeta ancha por cuenta. */
function viewGroup(g) {
  const bal = computeBalances(), items = groupItems(g, bal);
  const total = items.reduce((s2, x) => s2 + (x.b.balance || 0), 0);
  const donut = items.length > 1 ? donutButton(`group:${g.key}`, items.map((x) => ({ v: x.b.balance, color: x.cv.slice })), 96, `Reparto de ${g.title}`) : '';
  return `<section class="hero2"><div class="h2-top"><div class="h2-main"><div class="label">${items.length} ${items.length === 1 ? 'cuenta' : 'cuentas'}</div><div class="big">${hm(total)}</div></div>${donut}</div></section>
    ${items.length ? `<div class="gcards">${items.map((x) => x.html).join('')}</div>` : '<div class="card empty">No hay cuentas en este grupo.</div>'}`;
}

function movRow(m, ctxAccountId = null) {
  const T = TYPES[m.type] || TYPES.expense;
  let title, sub, cls = '', amt;
  const a = +m.amount || 0;
  switch (m.type) {
    case 'expense': title = m.note || normCat(m.category); sub = `${normCat(m.category)}${m.fixed ? ' (fijo)' : ''}`; cls = 'neg'; amt = signed(-a); break;
    case 'income': title = m.note || m.category || 'Ingreso'; sub = m.category || ''; cls = 'pos'; amt = signed(a); break;
    case 'transfer':
      title = m.note || 'Traspaso'; sub = `${accName(m.accountId)} → ${accName(m.toAccountId)}`;
      // Dentro de una cuenta, se indica claramente de dónde viene o hacia dónde va
      if (ctxAccountId === m.toAccountId) { cls = 'pos'; amt = signed(a); sub = `Desde ${accName(m.accountId)}`; }
      else if (ctxAccountId === m.accountId) { cls = 'neg'; amt = signed(-a); sub = `Hacia ${accName(m.toAccountId)}`; }
      else amt = money(a);
      break;
    case 'yield': title = m.note || 'Rendimiento'; sub = 'Intereses / rentabilidad'; cls = 'pos'; amt = signed(a); break;
    case 'set': title = m.note || 'Saldo actualizado'; sub = 'Actualización de saldo'; amt = `= ${money(a)}`; break;
  }
  const where = ctxAccountId || m.type === 'transfer' ? '' : ` (${accName(m.accountId)})`;
  let badge = '';
  if (ctxAccountId && !applies(ctxAccountId, m.date)) { badge = ' <span class="badge" title="Anterior al saldo inicial de esta cuenta: no cambia su saldo">histórico</span>'; }
  return `<li class="row" data-action="edit-mov" data-id="${m.id}">
    <div class="row-icon">${T.icon}</div>
    <div class="row-main"><div class="row-title">${esc(title)}${badge}</div><div class="row-sub">${fmtShort(m.date)}${sub ? ': ' + esc(sub) : ''}${esc(where)}</div></div>
    <div class="row-amt ${cls}">${amt}</div></li>`;
}

// ─── Cuentas ───
function viewAccounts() {
  const bal = computeBalances(), t = totals(bal);
  const list = accountsSorted(showArchived);
  if (!list.length) return `<div class="card empty"><p>No tienes cuentas todavía.</p><button class="btn" data-action="new-account">Nueva cuenta</button></div>`;
  let h = `<section class="card hero"><div class="split">
    <div><div class="k">Total</div><div class="v">${money(t.total)}</div></div>
    <div><div class="k">Disponible</div><div class="v">${money(t.avail)}</div></div></div></section>`;
  for (const kind of Object.keys(KINDS)) {
    const group = list.filter((a) => a.kind === kind);
    if (!group.length) continue;
    const sum = group.reduce((s, a) => s + (bal[a.id]?.balance || 0), 0);
    h += `<div class="group-title"><span>${KINDS[kind].plural}</span><span>${money(sum)}</span></div><section class="card"><ul class="list">`;
    for (const a of group) {
      const b = bal[a.id];
      let sub = a.available ? 'Disponible' : 'Inmovilizado';
      if (a.kind === 'deposito' && a.maturityDate) sub = `Vence ${fmtDate(a.maturityDate)}${a.tae ? ` (${String(a.tae).replace('.', ',')}% TAE)` : ''}`;
      if (a.kind === 'pension') sub = [a.entity, a.pensionType === 'empleo' ? 'de empleo' : 'individual', `${money(contributedInYear(a.id, new Date().getFullYear()))} aportados este año`].filter(Boolean).join(', ');
      if (a.kind === 'robo') sub = [a.entity, a.risk ? `perfil ${a.risk}/10` : '', a.feePct ? `${amountInput(a.feePct)}% com.` : ''].filter(Boolean).join(', ') || 'Inmovilizado';
      if (a.archived) sub = 'Archivada';
      const g = showGain(a) && b.gain !== 0 ? `<small class="${b.gain >= 0 ? 'pos' : 'neg'}">${signed(b.gain)}${b.gainPct !== null ? ` (${pct(b.gainPct)})` : ''}</small>` : '';
      h += `<li class="row" data-action="open-account" data-id="${a.id}"><div class="row-icon">${KINDS[a.kind]?.icon || '📁'}</div>
        <div class="row-main"><div class="row-title">${esc(a.name)}</div><div class="row-sub">${esc(sub)}</div></div>
        <div class="row-amt">${money(b.balance)}${g}</div></li>`;
    }
    h += '</ul></section>';
  }
  const archivedCount = S.accounts.filter((a) => a.archived).length;
  h += `<div class="btn-row" style="justify-content:space-between;margin:6px 2px 16px">
    <button class="btn" data-action="new-account">+ Nueva cuenta</button>
    ${archivedCount ? `<button class="btn ghost" data-action="toggle-archived">${showArchived ? 'Ocultar' : 'Ver'} archivadas (${archivedCount})</button>` : ''}</div>`;
  return h;
}

function viewAccount(a) {
  const bal = computeBalances(), b = bal[a.id];
  const movs = sortedMovements().filter((m) => m.accountId === a.id || m.toAccountId === a.id).reverse();
  const vi = isInvest(a) ? valuationInfo(a) : null;
  let h = `<section class="card hero"><div class="label">${esc(KINDS[a.kind]?.label || '')}, ${a.available ? 'disponible' : 'inmovilizado'}${a.archived ? ' (archivada)' : ''}${vi && vi.since ? ' (<strong>valor estimado</strong>)' : ''}</div>
    <div class="big">${money(b.balance)}</div>
    ${vi && vi.since ? `<p class="hint" style="margin:-6px 0 12px">Última valoración ${money(vi.lastValue)} (${fmtShort(vi.lastDate)}) + ${money(vi.since)} aportados desde entonces.</p>` : ''}`;
  if (showGain(a)) {
    h += `<div class="split">
      <div><div class="k">Capital aportado</div><div class="v">${money(b.contributed)}</div></div>
      <div><div class="k">Ganancia</div><div class="v ${b.gain >= 0 ? 'pos' : 'neg'}">${signed(b.gain)}${b.gainPct !== null ? `<br><small>${pct(b.gainPct)}</small>` : ''}</div></div></div>`;
  }
  if (isInvest(a)) {
    const ids = new Set([a.id]), tir = annualReturn(ids);
    h += `<div class="split" style="margin-top:10px">
      <div><div class="k">Rentabilidad anual (TIR)</div><div class="v ${tir === null ? '' : tir >= 0 ? 'pos' : 'neg'}">${tir === null ? '—' : pct(tir)}</div></div>
      <div><div class="k">Próxima valoración</div><div class="v">${vi.next ? (vi.next <= today() ? '<span class="neg">Ya toca</span>' : fmtShort(vi.next)) : '—'}</div></div></div>
      <p class="hint" style="margin:8px 0 0">La ganancia solo cambia cuando actualizas el valor (${valFreq(a).label.toLowerCase()}); las aportaciones de en medio suman al capital, no a la ganancia. ${tir === null ? 'La TIR aparece con al menos 3 meses de historial.' : 'La TIR tiene en cuenta cuándo hiciste cada aportación.'}</p>`;
  }
  h += '</section>';
  let resumen = '';
  if (a.kind === 'robo' || a.kind === 'pension') {
    const fee = a.feePct ? round2(b.balance * a.feePct / 100) : null;
    const eq = a.equityPct !== null && a.equityPct !== undefined && a.equityPct !== '' ? +a.equityPct : null;
    const ci = a.kind === 'robo' ? cashInfo(a, b.balance) : null;
    resumen += `<section class="card"><h2>Cartera</h2><div class="stats">
      <div><div class="k">Entidad</div><div class="v">${esc(a.entity || '—')}</div></div>
      <div><div class="k">${a.kind === 'pension' ? 'Tipo de plan' : 'Perfil de riesgo'}</div><div class="v">${a.kind === 'pension' ? (a.pensionType === 'empleo' ? 'De empleo' : 'Individual') : a.risk ? `${a.risk}/10 <small class="muted">${RISK_LABEL(a.risk)}</small>` : '—'}</div></div>
      <div><div class="k">Comisión anual</div><div class="v">${a.feePct ? amountInput(a.feePct) + ' %' : '—'}</div></div></div>
      ${fee !== null ? `<p class="hint" style="margin:10px 0 0">Al valor actual, las comisiones suponen unos <strong>${money(fee)} al año</strong> (${money(fee / 12)} al mes).</p>` : ''}
      ${ci ? `<div class="split" style="margin-top:12px">
        <div><div class="k">Fondos (valor actual)</div><div class="v">${money(b.balance - ci.cash)}</div></div>
        <div><div class="k">Efectivo sin invertir${ci.real ? '' : ' (estimado)'}</div><div class="v">${money(ci.cash)}</div></div></div>
        <p class="hint" style="margin:8px 0 0">${ci.real ? `Según tu última valoración (${fmtShort(ci.date)}).` : `Estimado con la regla de tu cartera: ${a.cashFixed ? money(+a.cashFixed) : ''}${a.cashFixed && a.cashPct ? ' + ' : ''}${a.cashPct ? amountInput(a.cashPct) + ' % del valor' : ''}. Al actualizar el valor puedes indicar el efectivo real.`}</p>` : ''}
      ${eq !== null ? `<div class="catbar" style="margin-top:14px"><div class="top"><span>Renta variable ${eq}%${ci ? ` (${money((b.balance - ci.cash) * eq / 100)})` : ''}</span><span>Renta fija ${100 - eq}%${ci ? ` (${money((b.balance - ci.cash) * (100 - eq) / 100)})` : ''}</span></div>
        <div class="track"><div class="fill" style="width:${eq}%"></div></div></div>${ci ? '<p class="hint" style="margin:4px 0 0">Reparto sobre la parte invertida.</p>' : ''}` : ''}</section>`;
  }
  if (a.kind === 'pension') {
    const y = new Date().getFullYear(), done = contributedInYear(a.id, y), limit = pensionLimit(a);
    resumen += `<section class="card"><h2>Aportaciones ${y}</h2>
      <div class="catbar"><div class="top"><span>${money(done)} de ${money(limit)}</span><span class="muted">${Math.min(100, Math.round((done / limit) * 100))}%</span></div>
      <div class="track"><div class="fill" style="width:${Math.min(100, (done / limit) * 100)}%"></div></div></div>
      <p class="hint" style="margin:8px 0 0">${done >= limit ? 'Has llegado al límite deducible de este año.' : `Puedes aportar ${money(limit - done)} más este año y reducirlos de tu base imponible del IRPF.`}
      Límite general: 1.500 € al año entre todos tus planes individuales; hasta 10.000 € con un plan de empleo de tu empresa. La aportación de la empresa regístrala como <em>Ingreso → Aportación empresa</em> en esta cuenta.</p>
      <div class="btn-row" style="margin-top:10px"><button class="btn small secondary" data-action="new-mov-pension" data-id="${a.id}">Hacer aportación</button></div></section>`;
  }
  if (a.kind === 'inversion' || a.kind === 'robo') {
    const y = new Date().getFullYear();
    const n = S.movements.filter((m) => (m.type === 'transfer' && m.toAccountId === a.id) || (m.type === 'income' && m.accountId === a.id)).length;
    resumen += `<section class="card"><h2>Aportaciones</h2><div class="stats">
      <div><div class="k">Este año</div><div class="v">${money(contributedInYear(a.id, y))}</div></div>
      <div><div class="k">Total aportado</div><div class="v">${money(b.contributed)}</div></div>
      <div><div class="k">Nº aportaciones</div><div class="v">${n}</div></div></div></section>`;
  }
  if (isInvest(a)) resumen += `<section class="card"><h2>Evolución</h2>${chartValueVsContributed('chart-acc', investSeries(new Set([a.id])))}</section>`;
  if (a.kind === 'deposito') {
    const days = a.maturityDate ? daysBetween(today(), a.maturityDate) : null;
    const est = estimatedInterest(a, b.contributed > 0 ? b.contributed : b.balance);
    resumen += `<section class="card"><h2>Depósito</h2><div class="stats">
      <div><div class="k">TAE</div><div class="v">${a.tae ? String(a.tae).replace('.', ',') + ' %' : '—'}</div></div>
      <div><div class="k">Vencimiento</div><div class="v">${a.maturityDate ? fmtShort(a.maturityDate) : '—'}</div></div>
      <div><div class="k">${days !== null && days < 0 ? 'Vencido' : 'Quedan'}</div><div class="v">${days === null ? '—' : Math.abs(days) + ' días'}</div></div></div>
      ${est ? `<p class="hint" style="margin:10px 0 0">Intereses brutos estimados al vencimiento: <strong>${money(est)}</strong> (antes de la retención de IRPF).</p>` : ''}
      ${a.maturityDate && !a.archived ? `<div class="btn-row" style="margin-top:10px"><button class="btn small secondary" data-action="maturity" data-id="${a.id}">Gestionar vencimiento</button></div>` : ''}</section>`;
  }
  h += `<div class="btn-row" style="margin:0 0 12px">
    ${isInvest(a) ? `<button class="btn" data-action="new-contribution" data-id="${a.id}">+ Aportación</button>` : `<button class="btn" data-action="new-mov-account" data-id="${a.id}">+ Movimiento</button>`}
    <button class="btn secondary" data-action="set-balance" data-id="${a.id}">${isInvest(a) ? 'Actualizar valor' : 'Ajustar saldo'}</button>
    <button class="btn ghost" data-action="edit-account" data-id="${a.id}">Editar</button></div>`;
  // Pestañas pequeñas: solo se ve una sección cada vez
  const first = isSavingsAcc(a) ? 'resumen' : 'mes';
  const tabs = [[first, first === 'mes' ? 'Mes' : 'Resumen'], ['traspasos', 'Traspasos'], ['movs', 'Movimientos']];
  if (!tabs.some(([k]) => k === accTab)) accTab = first;
  h += `<div class="seg acc-tabs">${tabs.map(([k, l]) => `<button type="button" class="${accTab === k ? 'on' : ''}" data-action="acc-tab" data-k="${k}">${l}</button>`).join('')}</div>`;
  if (accTab === 'resumen') h += resumen || '<div class="card empty">Sin datos todavía.</div>';
  else if (accTab === 'mes') h += accountMonthCard(a);
  else if (accTab === 'traspasos') h += flowsCard(a) || '<div class="card empty">Esta cuenta no tiene traspasos.</div>';
  else {
    h += `<div class="init-bal">Saldo inicial: <strong>${money(+a.initialBalance || 0)}</strong>${a.initialDate ? ` el ${fmtDate(a.initialDate)}` : ''}</div>`;
    const recs = S.recurring.filter((r) => r.accountId === a.id || r.toAccountId === a.id);
    if (recs.length) h += `<section class="card"><h2>Fijos y automáticos</h2><ul class="list">${recs.map(recRow).join('')}</ul></section>`;
    h += `<section class="card"><h2>Movimientos</h2>${movs.length ? `<ul class="list">${movs.slice(0, nav.showAll ? undefined : 25).map((m) => movRow(m, a.id)).join('')}</ul>${!nav.showAll && movs.length > 25 ? `<button class="link" data-action="show-all-acc" style="margin-top:8px">Ver los ${movs.length} movimientos</button>` : ''}` : '<div class="empty">Sin movimientos todavía.</div>'}
      ${movs.some((m) => !applies(a.id, m.date)) ? '<p class="hint" style="margin:10px 0 0">Los marcados como <span class="badge">histórico</span> son anteriores al saldo inicial: ya están incluidos en él y no lo cambian.</p>' : ''}</section>`;
  }
  return h;
}

let accTab = null;
// ─── Resumen mensual de aportaciones / traspasos (botones de Inicio) ───
const isSavingsAcc = (a) => !!a && (INVEST_KINDS.includes(a.kind) || a.kind === 'deposito');
/** kind 'contrib': dinero que entra en inversiones/depósitos desde cuentas normales. 'moves': el resto de traspasos. */
function monthTransfers(y, m, kind) {
  const k = monthKey(y, m);
  return S.movements.filter((mv) => {
    if (mv.type !== 'transfer' || !mv.date?.startsWith(k)) return false;
    const isContrib = isSavingsAcc(acc(mv.toAccountId)) && !isSavingsAcc(acc(mv.accountId));
    return kind === 'contrib' ? isContrib : !isContrib;
  }).sort((a, b) => (a.date < b.date ? 1 : -1));
}
let flowSheet = null;
function openFlowSheet() {
  const { k, y, m } = flowSheet;
  const list = monthTransfers(y, m, k);
  const total = list.reduce((x, mv) => x + (+mv.amount || 0), 0);
  const groups = {};
  for (const mv of list) {
    const key = k === 'contrib' ? mv.toAccountId : `${mv.accountId}>${mv.toAccountId}`;
    (groups[key] ||= { total: 0, items: [] });
    groups[key].total += +mv.amount || 0; groups[key].items.push(mv);
  }
  const body = Object.entries(groups).sort((a, b) => b[1].total - a[1].total).map(([key, g]) => {
    const [from, to] = k === 'contrib' ? [null, key] : key.split('>');
    const title = k === 'contrib' ? accName(to) : `${accName(from)} → ${accName(to)}`;
    const icon = KINDS[acc(to)?.kind]?.icon || '📁';
    return `<div class="fs-group"><div class="row" style="cursor:default"><div class="row-icon">${icon}</div>
        <div class="row-main"><div class="row-title">${esc(title)}</div><div class="row-sub">${g.items.length} ${k === 'contrib' ? (g.items.length === 1 ? 'aportación' : 'aportaciones') : (g.items.length === 1 ? 'traspaso' : 'traspasos')}</div></div>
        <div class="row-amt">${money(g.total)}</div></div>
      <ul class="fs-items">${g.items.map((mv) => `<li><span>${fmtShort(mv.date)}${k === 'contrib' ? `: desde ${esc(accName(mv.accountId))}` : ''}${mv.note ? ` (${esc(mv.note)})` : ''}</span><span>${money(+mv.amount)}</span></li>`).join('')}</ul></div>`;
  }).join('');
  openSheet(k === 'contrib' ? 'Aportaciones' : 'Traspasos', `
    <div class="month-nav"><button data-action="fs-prev" aria-label="Mes anterior">‹</button><strong>${monthLabel(y, m)}</strong><button data-action="fs-next" aria-label="Mes siguiente">›</button></div>
    <div class="card" style="background:var(--bg);box-shadow:none"><div class="k muted" style="font-size:13px">${k === 'contrib' ? 'Total aportado a inversiones y depósitos' : 'Total movido entre tus cuentas'}</div>
      <div style="font-size:26px;font-weight:700">${money(total)}</div></div>
    ${body || `<div class="empty">${k === 'contrib' ? 'No hay aportaciones' : 'No hay traspasos'} en este mes.</div>`}
    <p class="hint" style="margin-top:10px">${k === 'contrib' ? 'Cuenta el dinero que pasa de tus cuentas normales a carteras, ETFs, planes de pensiones y depósitos.' : 'Cuenta los traspasos entre tus cuentas normales y lo que vuelve de inversiones o depósitos.'}</p>`);
}

// ─── Bloque "Este mes" de una cuenta (como una hoja de Excel por cuenta) ───
let accMonth = (() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; })();
function accountMonthCard(a) {
  const { y, m } = accMonth, k = monthKey(y, m);
  const first = `${k}-01`, last = endOfMonth(y, m);
  const prevDay = toISO(new Date(y, m, 0));
  const startsHere = a.initialDate && a.initialDate >= first && a.initialDate <= last;
  const startBal = startsHere ? +a.initialBalance || 0 : computeBalances(prevDay)[a.id]?.balance || 0;
  const endBal = computeBalances(last < today() ? last : today())[a.id]?.balance || 0;
  const movs = sortedMovements().filter((x) => x.date.startsWith(k) && (x.accountId === a.id || x.toAccountId === a.id) && applies(a.id, x.date));
  const groups = { in: [], h: [], c: [], d: [], out: [] };
  let adjust = false;
  for (const x of movs) {
    if (x.type === 'income' || x.type === 'yield' || (x.type === 'transfer' && x.toAccountId === a.id)) groups.in.push(x);
    // Mismas categorías que las metas
    else if (x.type === 'expense') groups[catGroup(normCat(x.category))].push(x);
    else if (x.type === 'transfer') groups.out.push(x);
    else if (x.type === 'set') adjust = true;
  }
  const sum = (arr) => arr.reduce((s2, x) => s2 + (+x.amount || 0), 0);
  const tIn = sum(groups.in), tH = sum(groups.h), tC = sum(groups.c), tD = sum(groups.d), tOut = sum(groups.out);
  const base = startBal + tIn, spent = tH + tC + tD + tOut;
  const p = (v) => (base > 0 ? `${((v / base) * 100).toLocaleString('es-ES', { maximumFractionDigits: 2 })} %` : '');
  const label = (x) => {
    if (x.type === 'transfer') return x.toAccountId === a.id ? `${x.note || 'Traspaso'} (desde ${accName(x.accountId)})` : `${x.note || 'Traspaso'} (a ${accName(x.toAccountId)})`;
    if (x.type === 'yield') return x.note || 'Rendimiento';
    return x.note || x.category || TYPES[x.type].label;
  };
  // Entradas en positivo (+) y salidas en negativo (−)
  const block = (title, arr, total, cls, showPct, sg = -1) => arr.length ? `<div class="am-group">
      <div class="am-head ${cls}"><span>${title}</span><span>${signed(sg * total)}${showPct ? ` <small>${p(total)}</small>` : ''}</span></div>
      <ul class="fs-items am-items">${arr.map((x) => `<li data-action="edit-mov" data-id="${x.id}"><span>${fmtShort(x.date)}: ${esc(label(x))}</span><span class="${sg > 0 ? 'pos' : ''}">${signed(sg * (+x.amount || 0))}</span></li>`).join('')}</ul></div>` : '';
  return `<section class="card"><div class="month-nav"><button data-action="am-prev" aria-label="Mes anterior">‹</button><strong>${monthLabel(y, m)}</strong><button data-action="am-next" aria-label="Mes siguiente">›</button></div>
    <div class="stats">
      <div><div class="k">${startsHere ? `Saldo inicial (${fmtShort(a.initialDate)})` : 'Saldo a 1 de mes'}</div><div class="v">${money(startBal)}</div></div>
      <div><div class="k">Entradas</div><div class="v pos">${signed(tIn)}</div></div>
      <div><div class="k">${last < today() ? 'Saldo a fin de mes' : 'Saldo hoy'}</div><div class="v">${money(endBal)}</div></div></div>
    ${movs.length ? `${block('Entradas', groups.in, tIn, 'in', false, 1)}
    ${block(META_GROUPS.h, groups.h, tH, 'fix', true)}
    ${block(META_GROUPS.c, groups.c, tC, 'ext', true)}
    ${block(META_GROUPS.d, groups.d, tD, 'don', true)}
    ${block('Traspasos', groups.out, tOut, 'out', true)}
    <div class="am-total"><span>Total salidas</span><span>${signed(-spent)}${base > 0 ? ` <small>${p(spent)}</small>` : ''}</span></div>
    <p class="hint" style="margin:6px 0 0">Los % se calculan sobre el saldo a 1 de mes más las entradas (${money(base)}).${adjust ? ' Este mes incluye un ajuste de saldo.' : ''}</p>`
    : '<div class="empty">Sin movimientos este mes.</div>'}</section>`;
}

// ─── Entradas y salidas por traspasos de una cuenta ───
let flowPeriod = 'all';
function flowsCard(a) {
  const all = S.movements.filter((m) => m.type === 'transfer' && (m.accountId === a.id || m.toAccountId === a.id));
  if (!all.length) return '';
  const y = String(new Date().getFullYear()), mk = today().slice(0, 7);
  const inPeriod = (m) => flowPeriod === 'all' || (flowPeriod === 'year' ? m.date.startsWith(y) : m.date.startsWith(mk));
  const movs = all.filter(inPeriod);
  const group = (list, key) => {
    const g = {};
    for (const m of list) { const id = m[key]; (g[id] ||= { total: 0, n: 0 }); g[id].total += +m.amount || 0; g[id].n++; }
    return Object.entries(g).sort((x, z) => z[1].total - x[1].total);
  };
  const ins = group(movs.filter((m) => m.toAccountId === a.id), 'accountId');
  const outs = group(movs.filter((m) => m.accountId === a.id), 'toAccountId');
  const sum = (arr) => arr.reduce((s2, [, v]) => s2 + v.total, 0);
  const rows = (arr, sign) => arr.map(([id, v]) => `<li class="row" data-action="open-account" data-id="${id}"><div class="row-icon">${KINDS[acc(id)?.kind]?.icon || '📁'}</div>
      <div class="row-main"><div class="row-title">${esc(accName(id))}</div><div class="row-sub">${v.n} ${v.n === 1 ? 'traspaso' : 'traspasos'}</div></div>
      <div class="row-amt ${sign > 0 ? 'pos' : 'neg'}">${signed(sign * v.total)}</div></li>`).join('');
  const tIn = sum(ins), tOut = sum(outs);
  const chip = (k, l) => `<button type="button" class="${flowPeriod === k ? 'on' : ''}" data-action="flow-period" data-p="${k}">${l}</button>`;
  return `<section class="card"><h2>Traspasos</h2>
    <div class="seg" style="margin-bottom:10px">${chip('all', 'Todo')}${chip('year', 'Este año')}${chip('month', 'Este mes')}</div>
    <div class="stats"><div><div class="k">Entradas</div><div class="v pos">${signed(tIn)}</div></div>
      <div><div class="k">Salidas</div><div class="v neg">${signed(-tOut)}</div></div>
      <div><div class="k">Neto</div><div class="v">${signed(tIn - tOut)}</div></div></div>
    ${ins.length ? `<div class="group-title" style="margin:14px 0 2px"><span>Recibido de</span></div><ul class="list">${rows(ins, 1)}</ul>` : ''}
    ${outs.length ? `<div class="group-title" style="margin:14px 0 2px"><span>Enviado a</span></div><ul class="list">${rows(outs, -1)}</ul>` : ''}
    ${!ins.length && !outs.length ? '<div class="empty">Sin traspasos en este periodo.</div>' : ''}
    <p class="hint" style="margin:8px 0 0">Incluye todo el historial de traspasos que hayas apuntado, también los anteriores al saldo inicial.</p></section>`;
}

function patrimonioSeries() {
  const now = new Date(); const pts = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const y = d.getFullYear(), m = d.getMonth();
    const until = i === 0 ? today() : endOfMonth(y, m);
    const t = totals(computeBalances(until));
    pts.push({ label: d.toLocaleDateString('es-ES', { month: 'short' }).replace('.', ''), full: monthLabel(y, m), v: t.total, a: t.avail, l: t.locked });
  }
  // Descarta los meses anteriores a la primera cuenta
  const first = S.accounts.reduce((min, a) => (a.initialDate && a.initialDate < min ? a.initialDate : min), today());
  const firstKey = first.slice(0, 7);
  return pts.filter((p, idx) => { const d = new Date(now.getFullYear(), now.getMonth() - (11 - idx), 1); return monthKey(d.getFullYear(), d.getMonth()) >= firstKey; });
}

// ─── Gráficos (SVG propio, sin librerías) ───
const CHARTS = {};
const niceCeil = (v) => { if (v <= 0) return 0; const p = Math.pow(10, Math.floor(Math.log10(v))); const n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; };
const shortNum = (v) => (Math.abs(v) >= 1000 ? (v / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 }) + 'k' : String(Math.round(v)));
let CW = 340; const CH = 170, PL = 44, PB = 22, PT = 8;
/** Ancho del lienzo de los gráficos: en pantallas anchas, más ancho para que no salgan gigantes. */
const wideCharts = () => window.innerWidth >= 900;
function withChartWidth(w, fn) { const prev = CW; CW = w; try { return fn(); } finally { CW = prev; } }

/** Barra con extremo superior redondeado (4px), anclada a la base. */
function barPath(x, w, yBase, yTop, round) {
  const h = Math.max(0, yBase - yTop); if (h <= 0) return '';
  const r = round ? Math.min(4, h, w / 2) : 0;
  return `M${x},${yBase} V${yTop + r} Q${x},${yTop} ${x + r},${yTop} H${x + w - r} Q${x + w},${yTop} ${x + w},${yTop + r} V${yBase} Z`;
}

/**
 * Gráfico de barras mensual. series: [{ key, label, cls }]
 * mode: 'single' | 'stack' (apiladas, la última arriba) | 'group' (una al lado de otra)
 */
function chartBars(id, pts, series, mode, aria, tipFmt) {
  if (!pts.length) return '<div class="empty">Aún no hay datos.</div>';
  const tot = (p) => (mode === 'stack' ? series.reduce((s, se) => s + Math.max(0, p[se.key]), 0) : Math.max(...series.map((se) => p[se.key])));
  if (!pts.some((p) => tot(p) > 0)) return '<div class="empty">Sin movimientos en este periodo.</div>';
  const top = niceCeil(Math.max(...pts.map(tot), 0)) || 1;
  const yS = (v) => PT + (CH - PT - PB) * (1 - v / top);
  const n = pts.length, slot = (CW - PL) / n;
  const groupW = Math.min(mode === 'group' ? 26 : 22, slot * 0.66);
  let svg = `<svg viewBox="0 0 ${CW} ${CH}" role="img" aria-label="${esc(aria)}">`;
  for (const tv of [0, top / 2, top]) svg += `<line class="grid" x1="${PL}" x2="${CW}" y1="${yS(tv)}" y2="${yS(tv)}"/><text class="axis" x="${PL - 6}" y="${yS(tv) + 4}" text-anchor="end">${shortNum(tv)}</text>`;
  const step = n > 6 ? 2 : 1;
  pts.forEach((p, i) => {
    const x0 = PL + slot * i + (slot - groupW) / 2;
    if (mode === 'group') {
      const bw = (groupW - 2 * (series.length - 1)) / series.length;
      series.forEach((se, k) => { svg += `<path class="bar ${se.cls}" data-i="${i}" d="${barPath(x0 + k * (bw + 2), bw, yS(0), yS(Math.max(0, p[se.key])), true)}"/>`; });
    } else {
      let acc0 = 0;
      const vis = series.filter((se) => Math.max(0, p[se.key]) > 0);
      series.forEach((se) => {
        const v = Math.max(0, p[se.key]); if (!v) return;
        const isTop = se === vis[vis.length - 1];
        // 2px de separación entre segmentos apilados
        const yb = yS(acc0) - (acc0 > 0 ? 2 : 0), yt = yS(acc0 + v);
        svg += `<path class="bar ${se.cls}" data-i="${i}" d="${barPath(x0, groupW, yb, Math.min(yt, yb), isTop)}"/>`;
        acc0 += v;
      });
    }
    svg += `<rect class="hit" data-i="${i}" data-x="${x0 + groupW / 2}" x="${PL + slot * i}" y="${PT}" width="${slot}" height="${CH - PT - PB}"/>`;
    if (i % step === (n - 1) % step) svg += `<text class="axis" x="${x0 + groupW / 2}" y="${CH - 6}" text-anchor="middle">${esc(p.label)}</text>`;
  });
  svg += '</svg>';
  CHARTS[id] = { type: 'bar', pts, tip: tipFmt, w: CW };
  const legend = series.length > 1 ? `<div class="legend">${series.map((se) => `<span><i class="sw ${se.cls}"></i>${esc(se.label)}</span>`).join('')}</div>` : '';
  const table = `<details><summary>Ver como tabla</summary><table class="data"><tr><td></td>${series.map((se) => `<td>${esc(se.label)}</td>`).join('')}</tr>${pts.map((p) => `<tr><td>${esc(p.full)}</td>${series.map((se) => `<td>${money(p[se.key])}</td>`).join('')}</tr>`).join('')}</table></details>`;
  return `${legend}<div class="chart" data-chart="${id}">${svg}<div class="tip" hidden></div></div>${table}`;
}

function chartPatrimonio() {
  const pts = patrimonioSeries();
  if (!pts.length || !S.accounts.length) return '<div class="empty">Aún no hay datos.</div>';
  return chartBars('chart-pat', pts, [{ key: 'a', label: 'Disponible', cls: 's1' }, { key: 'l', label: 'Inmovilizado', cls: 's2' }], 'stack',
    'Patrimonio total a fin de cada mes, separado en disponible e inmovilizado',
    (p) => `${esc(p.full)}<br>Total: <strong>${money(p.v)}</strong><br>Disponible: ${money(p.a)}<br>Inmovilizado: ${money(p.l)}`);
}

/** Línea de valor (azul) frente a capital aportado (gris discontinua). pts: [{label, full, v, c}] */
function chartValueVsContributed(id, pts, showC = true) {
  if (pts.length < 2) return '<div class="empty">El gráfico aparecerá cuando haya al menos dos meses de datos.</div>';
  const maxV = Math.max(...pts.flatMap((p) => (showC ? [p.v, p.c] : [p.v])), 0);
  const top = niceCeil(maxV) || 1;
  const yS = (v) => PT + (CH - PT - PB) * (1 - v / top);
  const n = pts.length, xS = (i) => PL + 6 + ((CW - PL - 12) * i) / (n - 1);
  const line = (key) => pts.map((p, i) => `${i ? 'L' : 'M'}${xS(i).toFixed(1)},${yS(Math.max(0, p[key])).toFixed(1)}`).join(' ');
  let svg = `<svg viewBox="0 0 ${CW} ${CH}" role="img" aria-label="Valor de la inversión frente al capital aportado">`;
  for (const tv of [0, top / 2, top]) svg += `<line class="grid" x1="${PL}" x2="${CW}" y1="${yS(tv)}" y2="${yS(tv)}"/><text class="axis" x="${PL - 6}" y="${yS(tv) + 4}" text-anchor="end">${shortNum(tv)}</text>`;
  svg += `<line class="xh" x1="0" x2="0" y1="${PT}" y2="${CH - PB}" visibility="hidden"/>`;
  svg += `${showC ? `<path class="ln-c" d="${line('c')}"/>` : ''}<path class="ln-v" d="${line('v')}"/>`;
  const last = pts[n - 1];
  svg += `<circle class="dot" cx="${xS(n - 1)}" cy="${yS(Math.max(0, last.v))}" r="4"/>`;
  svg += `<circle class="dot hov" cx="0" cy="0" r="4" visibility="hidden"/>`;
  const every = Math.ceil(n / 6);
  pts.forEach((p, i) => {
    const w = (CW - PL) / n;
    svg += `<rect class="hit" data-i="${i}" data-x="${xS(i)}" data-y="${yS(Math.max(0, p.v))}" x="${xS(i) - w / 2}" y="${PT}" width="${w}" height="${CH - PT - PB}"/>`;
    if ((n - 1 - i) % every === 0) svg += `<text class="axis" x="${xS(i)}" y="${CH - 6}" text-anchor="middle">${esc(p.label)}</text>`;
  });
  svg += '</svg>';
  CHARTS[id] = { type: 'line', w: CW, pts, tip: (p) => (showC ? `${esc(p.full)}<br>Valor: <strong>${money(p.v)}</strong><br>Aportado: ${money(p.c)}<br>Ganancia: ${signed(p.v - p.c)}` : `${esc(p.full)}<br>Saldo: <strong>${money(p.v)}</strong>`) };
  const legend = showC ? '<div class="legend"><span><i class="lg-v"></i>Valor</span><span><i class="lg-c"></i>Capital aportado</span></div>' : '';
  const table = `<details><summary>Ver como tabla</summary><table class="data"><tr><td></td><td>${showC ? 'Valor' : 'Saldo'}</td>${showC ? '<td>Aportado</td>' : ''}</tr>${pts.map((p) => `<tr><td>${esc(p.full)}</td><td>${money(p.v)}</td>${showC ? `<td>${money(p.c)}</td>` : ''}</tr>`).join('')}</table></details>`;
  return `${legend}<div class="chart" data-chart="${id}">${svg}<div class="tip" hidden></div></div>${table}`;
}

/** Área rellena de un color (saldo a fin de mes). pts: [{label, full, v}] */
function chartArea(id, pts, color, aria, tipFmt) {
  if (pts.length < 2) return '<div class="empty">El gráfico aparecerá cuando haya al menos dos meses de datos.</div>';
  const maxV = Math.max(...pts.map((p) => p.v), 0), minV = Math.min(...pts.map((p) => p.v), 0);
  const top = niceCeil(maxV) || 1, bottom = minV < 0 ? -niceCeil(-minV) : 0;
  const yS = (v) => PT + (CH - PT - PB) * (1 - (v - bottom) / ((top - bottom) || 1));
  const n = pts.length, xS = (i) => PL + 6 + ((CW - PL - 12) * i) / (n - 1);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${xS(i).toFixed(1)},${yS(p.v).toFixed(1)}`).join(' ');
  let svg = `<svg viewBox="0 0 ${CW} ${CH}" role="img" aria-label="${esc(aria)}">`;
  for (const tv of [...new Set([bottom, (top + bottom) / 2, top])]) svg += `<line class="grid" x1="${PL}" x2="${CW}" y1="${yS(tv)}" y2="${yS(tv)}"/><text class="axis" x="${PL - 6}" y="${yS(tv) + 4}" text-anchor="end">${shortNum(tv)}</text>`;
  svg += `<path d="${line} L${xS(n - 1).toFixed(1)},${yS(Math.max(0, bottom)).toFixed(1)} L${xS(0).toFixed(1)},${yS(Math.max(0, bottom)).toFixed(1)} Z" fill="${color}" opacity=".16"/>`;
  svg += `<line class="xh" x1="0" x2="0" y1="${PT}" y2="${CH - PB}" visibility="hidden"/>`;
  svg += `<path d="${line}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`;
  svg += `<circle cx="${xS(n - 1)}" cy="${yS(pts[n - 1].v)}" r="4.5" fill="${color}" stroke="var(--card)" stroke-width="2"/>`;
  svg += `<circle class="dot hov" cx="0" cy="0" r="4.5" visibility="hidden" style="fill:${color}"/>`;
  const every = Math.ceil(n / 6);
  pts.forEach((p, i) => {
    const w = (CW - PL) / n;
    svg += `<rect class="hit" data-i="${i}" data-x="${xS(i)}" data-y="${yS(p.v)}" x="${xS(i) - w / 2}" y="${PT}" width="${w}" height="${CH - PT - PB}"/>`;
    if ((n - 1 - i) % every === 0) svg += `<text class="axis" x="${xS(i)}" y="${CH - 6}" text-anchor="middle">${esc(p.label)}</text>`;
  });
  svg += '</svg>';
  CHARTS[id] = { type: 'line', w: CW, pts, tip: tipFmt || ((p) => `${esc(p.full)}<br><strong>${money(p.v)}</strong>`) };
  const table = `<details><summary>Ver como tabla</summary><table class="data">${pts.map((p) => `<tr><td>${esc(p.full)}</td><td>${money(p.v)}</td></tr>`).join('')}</table></details>`;
  return `<div class="chart" data-chart="${id}">${svg}<div class="tip" hidden></div></div>${table}`;
}

/** Meses del periodo elegido (6, 12 o todos desde la fecha indicada, máx. 36). */
let evoRange = '12';
function rangeMonths(firstISO) {
  const now = new Date();
  let n = evoRange === '6' ? 6 : evoRange === '12' ? 12 : 36;
  if (evoRange === 'all' && firstISO) { const f = parseISO(firstISO); n = Math.min(36, (now.getFullYear() - f.getFullYear()) * 12 + now.getMonth() - f.getMonth() + 1); }
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1), y = d.getFullYear(), m = d.getMonth();
    out.push({ y, m, start: toISO(new Date(y, m, 1)), end: i === 0 ? today() : endOfMonth(y, m), label: d.toLocaleDateString('es-ES', { month: 'short' }).replace('.', ''), full: monthLabel(y, m) });
  }
  return out;
}
const rangeSeg = () => `<div class="seg range-seg">${[['6', '6 meses'], ['12', '1 año'], ['all', 'Todo']].map(([k, l]) => `<button type="button" class="${evoRange === k ? 'on' : ''}" data-action="evo-range" data-k="${k}">${l}</button>`).join('')}</div>`;

/** Serie mensual de una cuenta: saldo, entradas, salidas y salidas por grupo. */
function accountMonthly(a) {
  const months = rangeMonths(a.initialDate).filter((mo) => !a.initialDate || mo.end >= a.initialDate.slice(0, 8) + '01');
  return months.map((mo) => {
    const bal = computeBalances(mo.end)[a.id]?.balance || 0;
    let inn = 0, h = 0, c = 0, d = 0, t = 0;
    for (const m of S.movements) {
      if (m.date < mo.start || m.date > mo.end) continue;
      const amt = +m.amount || 0;
      if (m.type === 'expense' && m.accountId === a.id && applies(a.id, m.date)) { const g = catGroup(m.category); if (g === 'h') h += amt; else if (g === 'd') d += amt; else c += amt; }
      else if (m.type === 'transfer' && m.accountId === a.id && applies(a.id, m.date)) t += amt;
      else if (((m.type === 'income' || m.type === 'yield') && m.accountId === a.id) || (m.type === 'transfer' && m.toAccountId === a.id)) { if (applies(a.id, m.date)) inn += amt; }
    }
    return { label: mo.label, full: mo.full, v: round2(bal), inn: round2(inn), out: round2(h + c + d + t), h: round2(h), c: round2(c), d: round2(d), t: round2(t) };
  });
}

function bindCharts() {
  $$('.chart[data-chart]').forEach((box) => {
    const cfg = CHARTS[box.dataset.chart]; if (!cfg) return;
    const tip = $('.tip', box), svg = $('svg', box);
    const show = (hit) => {
      const i = +hit.dataset.i, p = cfg.pts[i];
      const scale = svg.getBoundingClientRect().width / (cfg.w || CW);
      let anchorY = PT;
      if (cfg.type === 'bar') $$('.bar', box).forEach((b) => b.classList.toggle('hl', +b.dataset.i === i));
      else {
        const xh = $('.xh', box), dot = $('.dot.hov', box);
        xh.setAttribute('x1', hit.dataset.x); xh.setAttribute('x2', hit.dataset.x); xh.setAttribute('visibility', 'visible');
        dot.setAttribute('cx', hit.dataset.x); dot.setAttribute('cy', hit.dataset.y); dot.setAttribute('visibility', 'visible');
        anchorY = +hit.dataset.y;
      }
      tip.innerHTML = cfg.tip(p);
      const left = Math.min(Math.max(+hit.dataset.x * scale, 70), svg.getBoundingClientRect().width - 70);
      tip.style.left = `${left}px`; tip.style.top = `${anchorY * scale - 6}px`; tip.hidden = false;
    };
    const hide = () => {
      tip.hidden = true; $$('.bar', box).forEach((b) => b.classList.remove('hl'));
      $$('.xh, .dot.hov', box).forEach((e) => e.setAttribute('visibility', 'hidden'));
    };
    $$('.hit', box).forEach((h) => { h.addEventListener('pointerenter', () => show(h)); h.addEventListener('click', () => show(h)); });
    box.addEventListener('pointerleave', hide);
  });
}

/** Serie mensual de valor y aportado para un conjunto de cuentas. */
function investSeries(ids) {
  const accs = S.accounts.filter((a) => ids.has(a.id));
  const dates = [...accs.map((a) => a.initialDate || today()), ...S.movements.filter((m) => ids.has(m.accountId) || ids.has(m.toAccountId)).map((m) => m.date)];
  if (!dates.length) return [];
  const first = parseISO(dates.sort()[0]); const now = new Date();
  const pts = [];
  for (let d = new Date(first.getFullYear(), first.getMonth(), 1); d <= now; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    const y = d.getFullYear(), m = d.getMonth();
    const isCurrent = y === now.getFullYear() && m === now.getMonth();
    const bal = computeBalances(isCurrent ? today() : endOfMonth(y, m));
    let v = 0, c = 0; for (const a of accs) { v += bal[a.id].balance; c += bal[a.id].contributed; }
    pts.push({ label: d.toLocaleDateString('es-ES', { month: 'short' }).replace('.', ''), full: monthLabel(y, m), v: round2(v), c: round2(c) });
  }
  return pts.slice(-24);
}

// ─── Rentabilidad anualizada (TIR / XIRR) ───
/** Flujos desde el punto de vista del inversor: negativo = dinero que entra en la cartera. */
function investFlows(ids) {
  const flows = [];
  for (const a of S.accounts) if (ids.has(a.id) && +a.initialBalance) flows.push({ date: a.initialDate || today(), amount: -(+a.initialBalance) });
  for (const m of S.movements) {
    const amt = +m.amount || 0;
    const inFrom = ids.has(m.accountId) && applies(m.accountId, m.date), inTo = ids.has(m.toAccountId) && applies(m.toAccountId, m.date);
    if (m.type === 'transfer') { if (inTo && !inFrom) flows.push({ date: m.date, amount: -amt }); else if (inFrom && !inTo) flows.push({ date: m.date, amount: amt }); }
    else if (m.type === 'income' && inFrom) flows.push({ date: m.date, amount: -amt });
    else if (m.type === 'expense' && inFrom) flows.push({ date: m.date, amount: amt });
  }
  const bal = computeBalances();
  let final = 0; for (const id of ids) final += bal[id]?.balance || 0;
  flows.push({ date: today(), amount: final });
  return flows.sort((x, y) => (x.date < y.date ? -1 : 1));
}
function xirr(flows) {
  if (flows.length < 2 || !flows.some((f) => f.amount < 0) || !flows.some((f) => f.amount > 0)) return null;
  const t0 = parseISO(flows[0].date);
  const yrs = flows.map((f) => (parseISO(f.date) - t0) / (365 * 86400000));
  const npv = (r) => flows.reduce((s, f, i) => s + f.amount / Math.pow(1 + r, yrs[i]), 0);
  let lo = -0.99, hi = 10, flo = npv(lo);
  if (flo * npv(hi) > 0) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2, fm = npv(mid);
    if (Math.abs(fm) < 1e-6) return mid;
    if (flo * fm < 0) hi = mid; else { lo = mid; flo = fm; }
  }
  return (lo + hi) / 2;
}
/** TIR anual en %, o null si hay menos de 3 meses de historial. */
function annualReturn(ids) {
  const flows = investFlows(ids);
  if (!flows.length || daysBetween(flows[0].date, today()) < 90) return null;
  const r = xirr(flows);
  return r === null ? null : r * 100;
}
/** Aportado a una cuenta en un año natural (traspasos de entrada + ingresos, p. ej. aportación de la empresa). */
function contributedInYear(id, year) {
  const y = String(year);
  return round2(S.movements.filter((m) => m.date.startsWith(y) && applies(id, m.date) && ((m.type === 'transfer' && m.toAccountId === id && m.accountId !== id) || (m.type === 'income' && m.accountId === id)))
    .reduce((s, m) => s + (+m.amount || 0), 0));
}
const pensionLimit = (a) => +a.annualLimit || PENSION_LIMITS[a.pensionType || 'individual'];
function pensionAlerts() {
  const now = new Date(); if (now.getMonth() < 9) return []; // de octubre a diciembre
  const y = now.getFullYear();
  return S.accounts.filter((a) => a.kind === 'pension' && !a.archived)
    .map((a) => ({ a, done: contributedInYear(a.id, y), limit: pensionLimit(a) }))
    .filter((x) => x.done < x.limit);
}
/** Efectivo sin invertir dentro de una cartera automatizada: el real de la última valoración o la estimación fijo + % del valor. */
function cashInfo(a, balance) {
  const sets = S.movements.filter((m) => m.accountId === a.id && m.type === 'set').sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : (x.createdAt || 0) - (y.createdAt || 0)));
  const last = sets[sets.length - 1];
  if (last && last.cash !== null && last.cash !== undefined && last.cash !== '') return { cash: round2(Math.min(+last.cash, balance)), real: true, date: last.date };
  const hasRule = (+a.cashFixed || 0) > 0 || (+a.cashPct || 0) > 0;
  if (!hasRule) return null;
  return { cash: round2(Math.max(0, Math.min(balance, (+a.cashFixed || 0) + balance * (+a.cashPct || 0) / 100))), real: false };
}
/** Datos de la última valoración real y lo aportado (neto) después de ella. */
function valuationInfo(a) {
  const sets = S.movements.filter((m) => m.accountId === a.id && m.type === 'set').sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : (x.createdAt || 0) - (y.createdAt || 0)));
  const lastSet = sets[sets.length - 1];
  const lastDate = lastSet ? lastSet.date : a.initialDate || '';
  const lastValue = lastSet ? +lastSet.amount : +a.initialBalance || 0;
  let since = 0;
  for (const m of S.movements) {
    if (!(m.date > lastDate || (m.date === lastDate && lastSet && (m.createdAt || 0) > (lastSet.createdAt || 0)))) continue;
    const amt = +m.amount || 0;
    if (m.type === 'transfer') { if (m.toAccountId === a.id) since += amt; else if (m.accountId === a.id) since -= amt; }
    else if (m.type === 'income' && m.accountId === a.id) since += amt;
    else if (m.type === 'expense' && m.accountId === a.id) since -= amt;
  }
  const next = lastDate ? toISO(new Date(parseISO(lastDate).getTime() + valFreq(a).days * 86400000)) : null;
  return { lastDate, lastValue: round2(lastValue), since: round2(since), next };
}
const lastValueUpdate = (a) => S.movements.filter((m) => m.accountId === a.id && m.type === 'set').reduce((d, m) => (m.date > d ? m.date : d), a.initialDate || '');


// ─── Pestaña Cuentas: patrimonio, el mes, ingresos/gastos y cada cuenta ───
let cuentaEvo = null;
// ─── Metas 50/30/20 sobre la cuenta nómina ───
const META_GROUPS = { h: 'Hogar y necesidades', c: 'Ocio y caprichos', d: 'Donaciones y solidaridad', a: 'Ahorro', i: 'Inversión' };
const META_KEYS = Object.keys(META_GROUPS);
const META_BLOCKS = [
  { title: 'Vida y gastos', keys: ['h', 'c'], cls: 'b-vida' },
  { title: 'Generosidad y propósito', keys: ['d'], cls: 'b-gen' },
  { title: 'Construcción de futuro', keys: ['a', 'i'], cls: 'b-fut' },
];
const META_DEFAULT = { h: 40, c: 20, d: 10, a: 10, i: 20 };
const metasAccount = () => S.accounts.find((a) => a.metasAccount && !a.archived);
const metasPct = (a) => ({ ...META_DEFAULT, ...(a.metas5 || {}) });
const sumKeys = (o, keys = META_KEYS) => keys.reduce((s2, k) => s2 + (o[k] || 0), 0);
/** Grupo de las metas de una categoría de gasto. */
const catGroup = (cat) => ({ 'Hogar y necesidades': 'h', 'Donaciones y solidaridad': 'd' })[normCat(cat)] || 'c';
/** Grupo por defecto de una cuenta destino: depósitos y cuentas de ahorro → Ahorro; inversiones → Inversión; el resto → Hogar. */
function defaultTransferGroup(dest) {
  if (INVEST_KINDS.includes(dest.kind)) return 'i';
  if (dest.kind === 'deposito' || dest.kind === 'ahorro') return 'a';
  return 'h';
}
/** Grupo al que cuenta un traspaso que sale de la cuenta nómina hacia otra cuenta. */
function transferGroup(dest) {
  if (!dest) return 'c';
  return META_GROUPS[dest.metasGroup] ? dest.metasGroup : defaultTransferGroup(dest);
}
/** Periodos de nómina a nómina. Nóminas a menos de 10 días se tratan como un mismo cobro. */
function metasPeriods(ma) {
  const nom = S.movements.filter((m) => m.type === 'income' && m.accountId === ma.id && m.category === 'Nómina').map((m) => m.date).sort();
  const starts = [];
  for (const d of nom) if (!starts.length || daysBetween(starts[starts.length - 1], d) > 10) starts.push(d);
  return starts.map((s, i) => {
    const next = starts[i + 1];
    const end = next ? toISO(new Date(parseISO(next).getTime() - 86400000)) : null;
    const lab = new Date(parseISO(s).getTime() + 10 * 86400000); // cobro a fin de mes → cuenta para el mes siguiente
    return { start: s, end, labelY: lab.getFullYear(), labelM: lab.getMonth() };
  });
}
function metasPeriodData(ma, p) {
  const endDate = p.end || today();
  const inP = (m) => m.date >= p.start && m.date <= endDate && applies(ma.id, m.date);
  const movs = sortedMovements().filter((m) => (m.accountId === ma.id || m.toAccountId === ma.id) && inP(m));
  let nomina = 0, extra = 0, otherIn = 0;
  const real = Object.fromEntries(META_KEYS.map((k) => [k, []]));
  for (const m of movs) {
    const amt = +m.amount || 0;
    if (m.type === 'income' && m.accountId === ma.id) { if (m.category === 'Nómina') nomina += amt; else if (m.category === 'Paga extra') extra += amt; else otherIn += amt; }
    else if ((m.type === 'transfer' && m.toAccountId === ma.id) || (m.type === 'yield' && m.accountId === ma.id)) otherIn += amt;
    else if (m.type === 'expense' && m.accountId === ma.id) real[catGroup(m.category)].push(m);
    else if (m.type === 'transfer' && m.accountId === ma.id) real[transferGroup(acc(m.toAccountId))].push(m);
  }
  const pc = metasPct(ma);
  const base = ma.metasExtraToInvest ? nomina : nomina + extra;
  const meta = Object.fromEntries(META_KEYS.map((k) => [k, base * pc[k] / 100]));
  if (ma.metasExtraToInvest) meta.i += extra;
  const sum = (arr) => arr.reduce((s2, m) => s2 + (+m.amount || 0), 0);
  const r = Object.fromEntries(META_KEYS.map((k) => [k, sum(real[k])]));
  const prevDay = toISO(new Date(parseISO(p.start).getTime() - 86400000));
  // Si la cuenta empieza dentro del periodo, su saldo inicial es lo que había antes de la nómina
  const before = ma.initialDate && ma.initialDate > prevDay ? +ma.initialBalance || 0 : computeBalances(prevDay)[ma.id]?.balance || 0;
  const salidas = sumKeys(r), metaTotal = sumKeys(meta);
  return { nomina, extra, otherIn, base: nomina + extra, meta, metaTotal, real, r, before, salidas, rem: metaTotal - salidas, sobrante: round2(nomina + extra + otherIn - salidas), endDate };
}

let metasIdx = null;
// Estado de la página de metas (tarjetas abiertas, listas completas, desgloses)
const metasUI = { open: new Set(), all: new Set(), cash: false, hist: false };
const META_STYLE = {
  h: { color: '#BA7517', icon: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>' },
  c: { color: '#E24B4A', icon: '<path d="M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.9z"/>' },
  d: { color: '#7F77DD', icon: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>' },
  a: { color: '#639922', icon: '<ellipse cx="12" cy="7" rx="7" ry="3"/><path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/>' },
  i: { color: '#378ADD', icon: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>' },
};
const metaIcon = (k) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="${META_STYLE[k].color}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${META_STYLE[k].icon}</svg>`;

function metasSection() {
  const ma = metasAccount();
  if (!ma) return `<div class="card empty">Aún no has elegido tu cuenta de nómina.<br>Entra en la cuenta (por ejemplo, <strong>Cuenta Nómina Bankinter</strong>) → <strong>Editar</strong> → marca <strong>"Es mi cuenta de nómina"</strong>.</div>`;
  const periods = metasPeriods(ma);
  if (!periods.length) return `<div class="card empty">Para calcular las metas, apunta tu nómina en <strong>${esc(ma.name)}</strong> como <strong>Ingreso</strong> con la categoría <strong>Nómina</strong>.</div>`;
  if (metasIdx === null || metasIdx >= periods.length) metasIdx = periods.length - 1;
  const p = periods[metasIdx], d = metasPeriodData(ma, p), pc = metasPct(ma);
  const current = !p.end;
  // Día del periodo: la duración se estima con la media de los periodos anteriores (30 si no hay)
  const lens = periods.filter((x) => x.end).map((x) => daysBetween(x.start, x.end) + 1);
  const total = current ? Math.max(28, Math.round(lens.length ? lens.reduce((s2, v) => s2 + v, 0) / lens.length : 30)) : daysBetween(p.start, p.end) + 1;
  const dayN = current ? Math.min(total, daysBetween(p.start, today()) + 1) : total;
  const dayFrac = dayN / total, daysLeft = Math.max(1, total - dayN + 1);
  const GIVE = ['d', 'a', 'i'];
  const used = d.salidas;
  const avail = d.nomina + d.extra + d.before + d.otherIn, cash = avail - used, usedPct = avail > 0 ? used / avail : 0;
  // Rosco del mes: gastos, ahorro e inversión y lo que queda en la cuenta
  const cashLabel = current ? 'Te quedan este mes' : 'Ahorros este mes';
  const mesParts = [
    { name: 'Gastos', v: round2(d.r.h + d.r.c + d.r.d), color: '#E24B4A' },
    { name: 'Ahorro e inversión', v: round2(d.r.a + d.r.i), color: '#639922' },
    { name: cashLabel, v: round2(cash), color: '#B4B2A9' },
  ];
  const mesDonut = (() => {
    const tot = mesParts.reduce((s2, x) => s2 + Math.max(0, x.v), 0);
    const r = 78, C = 2 * Math.PI * r, live = mesParts.filter((x) => x.v > 0), gap = live.length > 1 ? 2 : 0;
    let off = 0;
    const arcs = tot > 0 ? live.map((x) => { const len = (x.v / tot) * C; const el = `<circle cx="100" cy="100" r="${r}" stroke="${x.color}" stroke-dasharray="${Math.max(0.8, len - gap).toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}"/>`; off += len; return el; }).join('') : `<circle cx="100" cy="100" r="${r}" stroke="var(--line)"/>`;
    return `<svg class="mt-donut" viewBox="0 0 200 200" role="img" aria-label="Reparto del dinero del mes"><g transform="rotate(-90 100 100)" fill="none" stroke-width="26">${arcs}</g>
      <text x="100" y="93" text-anchor="middle" class="dz-c1">${cashLabel}</text><text x="100" y="117" text-anchor="middle" class="dz-c2 big${cash < -0.005 ? ' neg' : ''}">${money(cash)}</text></svg>`;
  })();
  const marker = (on) => (on ? `<i class="mk" style="left:${(dayFrac * 100).toFixed(1)}%"></i>` : '');
  const label = (m) => (m.type === 'transfer' ? `${m.note || 'Traspaso'} (a ${accName(m.toAccountId)})` : m.note || normCat(m.category));

  const card = (k) => {
    const meta = d.meta[k], real = d.r[k], rem = meta - real, give = GIVE.includes(k);
    const frac = meta > 0 ? real / meta : real > 0 ? 1 : 0;
    // Mismo criterio en todas: hasta el objetivo (verde), objetivo cumplido (azul), te pasas (rojo)
    let st, cls;
    if (rem > 0.005) { st = `Hasta el objetivo: ${money(rem)}`; cls = 'pos'; }
    else if (rem >= -0.005) { st = '✓ Objetivo cumplido'; cls = 'ok'; }
    else { st = `Te pasas en ${money(-rem)}`; cls = 'neg'; }
    const open = metasUI.open.has(k), movs = d.real[k], showAll = metasUI.all.has(k);
    const extra = '';
    const perDay = k === 'c' && current && rem > 0.005 ? `<span>~${money(rem / daysLeft)}/día hasta la nómina</span>` : '';
    const list = open ? `<div class="mc-movs">${movs.length ? (showAll ? movs : movs.slice(0, 3)).map((m) => `<div class="mc-mov" data-action="edit-mov" data-id="${m.id}"><span>${fmtShort(m.date)}: ${esc(label(m))}</span><span>${signed(-(+m.amount || 0))}</span></div>`).join('')
      + (!showAll && movs.length > 3 ? `<button class="mc-more" data-action="mc-more" data-k="${k}">+ ${movs.length - 3} ${movs.length - 3 === 1 ? 'movimiento más' : 'movimientos más'}</button>` : '')
      : '<div class="mc-mov muted">Sin movimientos en este periodo.</div>'}</div>` : '';
    return `<div class="mcard${open ? ' open' : ''}">
      <button class="mc-head" data-action="mc-toggle" data-k="${k}" aria-expanded="${open}">
        <span class="mc-top">${metaIcon(k)}<span class="mc-name">${META_GROUPS[k]}</span><span class="mc-st ${cls}">${st}</span></span>
        <span class="mc-bar"><i style="width:${Math.min(100, Math.max(real > 0 ? 2 : 0, frac * 100)).toFixed(1)}%;background:${rem < -0.005 ? 'var(--neg)' : META_STYLE[k].color}"></i>${marker(current && !give)}</span>
        <span class="mc-sub"><span>${give ? 'Has puesto' : 'Has gastado'} ${money(real)} de ${money(meta)}${extra}</span>${perDay}</span>
      </button>${list}</div>`;
  };
  const blocks = META_BLOCKS.map((b) => `<div class="mc-block">${b.title} (${sumKeys(pc, b.keys)} %)</div>${b.keys.map(card).join('')}`).join('');

  return `<div class="mt-nav"><button class="mt-arrow" data-action="mt-prev" aria-label="Periodo anterior" ${metasIdx === 0 ? 'disabled' : ''}>‹</button>
      <div class="mt-when"><strong>${monthLabel(p.labelY, p.labelM)}</strong><small>${fmtShort(p.start)} – ${p.end ? fmtShort(p.end) : 'hoy'}${current ? ` (día ${dayN} de ${total})` : ''}</small></div>
      <button class="mt-arrow" data-action="mt-next" aria-label="Periodo siguiente" ${metasIdx === periods.length - 1 ? 'disabled' : ''}>›</button></div>
    <section class="mt-head">
      <div class="mt-formula">
        <div class="pill p-nom"><small>Nómina</small><b>${money(d.nomina)}</b></div>
        ${d.extra ? `<span class="op">+</span><div class="pill p-nom"><small>Paga extra</small><b>${money(d.extra)}</b></div>` : ''}
        ${d.otherIn ? `<span class="op">+</span><div class="pill p-nom"><small>Otras entradas</small><b>${money(d.otherIn)}</b></div>` : ''}
        <span class="op">+</span><div class="pill p-rem"><small>Remanentes</small><b>${money(d.before)}</b></div>
        <span class="op">=</span><div class="pill p-tot"><small>Dinero del mes</small><b>${money(avail)}</b></div>
      </div>
      ${mesDonut}
      <ul class="dz-list mt-legend">${mesParts.map((x) => `<li><i style="background:${x.color}"></i><span class="dz-n">${x.name}</span><span class="dz-p">${avail > 0 ? `${Math.round((Math.max(0, x.v) / avail) * 100)} %` : ''}</span><span class="dz-v">${money(x.v)}</span></li>`).join('')}</ul>
    </section>
    ${blocks}
    <div class="mt-actions">${periods.length > 1 ? `<button class="btn secondary" data-action="mt-hist" aria-expanded="${metasUI.hist}">Histórico</button>` : ''}<button class="btn secondary" data-action="mt-config">Configurar metas</button></div>
    ${metasUI.hist && periods.length > 1 ? `<section class="card" style="margin-top:12px"><h2>Histórico de remanentes</h2>${sobranteSection()}</section>` : ''}`;
}

/** Gráfico de barras con valores positivos y negativos (lo que sobra cada periodo). */
function chartSigned(id, pts, aria, tipFmt) {
  if (!pts.length) return '<div class="empty">Aún no hay datos.</div>';
  const maxV = Math.max(...pts.map((p) => p.v), 0), minV = Math.min(...pts.map((p) => p.v), 0);
  const top = niceCeil(maxV) || (minV < 0 ? 0 : 1), bottom = minV < 0 ? -niceCeil(-minV) : 0;
  const yS = (v) => PT + (CH - PT - PB) * (1 - (v - bottom) / ((top - bottom) || 1));
  const n = pts.length, slot = (CW - PL) / n, bw = Math.min(22, slot * 0.6);
  let svg = `<svg viewBox="0 0 ${CW} ${CH}" role="img" aria-label="${esc(aria)}">`;
  const ticks = [...new Set([bottom, 0, top])];
  for (const tv of ticks) svg += `<line class="grid" x1="${PL}" x2="${CW}" y1="${yS(tv)}" y2="${yS(tv)}"/><text class="axis" x="${PL - 6}" y="${yS(tv) + 4}" text-anchor="end">${shortNum(tv)}</text>`;
  pts.forEach((p, i) => {
    const x = PL + slot * i + (slot - bw) / 2, y0 = yS(0), y1 = yS(p.v);
    const r = Math.min(4, Math.abs(y1 - y0), bw / 2);
    const path = p.v >= 0 ? barPath(x, bw, y0, y1, true)
      : `M${x},${y0} V${y1 - r} Q${x},${y1} ${x + r},${y1} H${x + bw - r} Q${x + bw},${y1} ${x + bw},${y1 - r} V${y0} Z`;
    if (Math.abs(y1 - y0) > 0.5) svg += `<path class="bar s1" data-i="${i}" d="${path}"/>`;
    svg += `<rect class="hit" data-i="${i}" data-x="${x + bw / 2}" x="${PL + slot * i}" y="${PT}" width="${slot}" height="${CH - PT - PB}"/>`;
    svg += `<text class="axis" x="${x + bw / 2}" y="${CH - 6}" text-anchor="middle">${esc(p.label)}</text>`;
  });
  svg += '</svg>';
  CHARTS[id] = { type: 'bar', pts, tip: tipFmt, w: CW };
  const table = `<details><summary>Ver como tabla</summary><table class="data">${pts.map((p) => `<tr><td>${esc(p.full)}</td><td>${signed(p.v)}</td></tr>`).join('')}</table></details>`;
  return `<div class="chart" data-chart="${id}">${svg}<div class="tip" hidden></div></div>${table}`;
}

function sobranteSection() {
  const ma = metasAccount();
  if (!ma) return '<div class="empty">Elige tu cuenta de nómina (Editar cuenta → "Es mi cuenta de nómina") para ver lo que te sobra cada mes.</div>';
  const periods = metasPeriods(ma).slice(-12);
  if (!periods.length) return '<div class="empty">Apunta tu nómina (Ingreso, categoría Nómina) para ver lo que te sobra cada mes.</div>';
  const pts = periods.map((p) => {
    const d = metasPeriodData(ma, p);
    return { label: new Date(p.labelY, p.labelM, 1).toLocaleDateString('es-ES', { month: 'short' }).replace('.', ''), full: `${monthLabel(p.labelY, p.labelM)} (${fmtShort(p.start)} – ${p.end ? fmtShort(p.end) : 'hoy'})`, v: round2(d.rem), d };
  });
  return `${chartSigned('chart-sob', pts, 'Remanente de cada periodo de nómina a nómina',
    (p) => `${esc(p.full)}<br>Nómina: ${money(p.d.base)}<br>Salió: ${money(p.d.salidas)}<br>Remanente: <strong>${signed(p.v)}</strong>`)}
    <p class="hint" style="margin:8px 0 0">Remanente de cada mes: nómina (y paga extra) menos todo lo que salió de la cuenta. Por debajo de 0: salió más de lo que cobraste.</p>`;
}

function openMetasConfig() {
  const ma = metasAccount(); if (!ma) return;
  const pc = metasPct(ma);
  const body = `<form id="f-mt">
    <p class="hint" style="margin:0 0 10px">Reparto de la nómina de <strong>${esc(ma.name)}</strong>. Los porcentajes deben sumar 100.</p>
    ${META_BLOCKS.map((b) => `<h4 style="margin:12px 0 6px">${b.title}</h4>
      ${b.keys.map((k) => `<div class="two" style="align-items:center;margin-bottom:6px"><span>${META_GROUPS[k]}</span><label style="margin:0"><input name="${k}" type="number" min="0" max="100" step="1" value="${pc[k]}" aria-label="${META_GROUPS[k]} (%)"></label></div>`).join('')}`).join('')}
    <p class="hint" data-mt-sum style="font-weight:600"></p>
    <label class="check"><input type="checkbox" name="extra" ${ma.metasExtraToInvest ? 'checked' : ''}> La paga extra va entera a Inversión</label>
    <p class="hint">Gastos: cada categoría va a su meta (Hogar y necesidades, Ocio y caprichos, Donaciones y solidaridad).<br>
    Traspasos: a depósitos y cuentas de ahorro cuentan como <strong>Ahorro</strong>; a inversiones, robo-advisors y planes de pensiones, como <strong>Inversión</strong>. Para las demás cuentas (p. ej. Santander) se elige en Editar de cada cuenta.</p>
    <p class="err" hidden></p>
    <div class="actions"><span class="spacer"></span><button type="button" class="btn ghost" data-close>Cancelar</button><button class="btn">Guardar</button></div></form>`;
  openSheet('Configurar metas', body, (root) => {
    const f = $('#f-mt', root);
    const vals = () => Object.fromEntries(META_KEYS.map((k) => [k, parseInt(f.elements.namedItem(k).value, 10) || 0]));
    const showSum = () => { const t = sumKeys(vals()); const el = $('[data-mt-sum]', f); el.textContent = `Total: ${t} %${t === 100 ? ' ✓' : ' (debe ser 100)'}`; el.style.color = t === 100 ? '' : 'var(--neg)'; };
    f.addEventListener('input', showSum); showSum();
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = vals(), t = sumKeys(v);
      if (t !== 100) { const err = $('.err', f); err.textContent = `Los porcentajes suman ${t}: deben sumar 100.`; err.hidden = false; return; }
      store.update('accounts', ma.id, { metas5: v, metasExtraToInvest: f.extra.checked });
      closeSheet(); toast('Metas guardadas');
    });
  });
}

const CT_SVG = {
  metas: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
  pat: '<path d="M5 20V12M10 20V6M15 20v-9M20 20V9"/>',
  sob: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/>',
  evo: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>',
};
let cuentasView = 'metas';
const ANALISIS = [
  { k: 'metas', title: 'Presupuestos y metas', hue: 'lila' },
  { k: 'pat', title: 'Evolución del patrimonio', hue: 'azul' },
  { k: 'evo', title: 'Evolución de cuentas', hue: 'turquesa' },
  { k: 'huchas', title: 'Evolución de huchas', hue: 'verde' },
];
const AN_ICON = {
  metas: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
  pat: '<path d="M3 20h18"/><path d="M4 16l5-6 4 3 7-8"/><path d="M4 16v4M9 10v10M13 13v7M20 5v15" opacity=".35"/>',
  evo: '<path d="M3 21h18M5 10h14M12 3l8 5H4z"/><path d="M6 10v8M10 10v8M14 10v8M18 10v8"/>',
  huchas: '<path d="M18 9.5c1.3.6 2 1.6 2 3.5v1h-2l-1 3h-3v-1.5h-4V18H7l-1-3c-1.6-1-2.5-2.6-2.5-4.5C3.5 7.4 6.6 5 10.5 5c2.1 0 4 .7 5.3 1.9L18 6z"/><circle cx="15" cy="10" r=".6" fill="currentColor"/>',
};
function viewCuentas() {
  if (!S.accounts.length) return '<div class="card empty"><p>Crea tus cuentas en Inicio para ver aquí su evolución.</p></div>';
  const sec = ANALISIS.find((x) => x.k === nav.sub);
  // Pantalla inicial: 4 bloques en cuadrícula con un círculo decorativo en el centro
  if (!sec) {
    // Anillo en el sentido de las agujas del reloj desde arriba: arriba-dcha, abajo-dcha, abajo-izda, arriba-izda
    const ring = [1, 3, 2, 0].map((j) => ANALISIS[j]).map((x, i) => `<circle cx="50" cy="50" r="34" stroke="${RAMPS[x.hue].c[2]}" stroke-dasharray="51.4 213.6" stroke-dashoffset="${(-(1.5 + i * 53.4)).toFixed(1)}"/>`).join('');
    return `<div class="an-grid">${ANALISIS.map((x, i) => `<button class="an-tile an-${i}" style="${colorVars(x.hue, 's').style}" data-action="analisis-open" data-k="${x.k}"><svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${AN_ICON[x.k]}</svg><span>${x.title}</span></button>`).join('')}
      <svg class="an-ring" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="47" class="an-ring-bg"/><g transform="rotate(-90 50 50)" fill="none" stroke-width="14">${ring}</g></svg></div>`;
  }
  if (sec.k === 'metas') return metasSection();
  if (sec.k === 'pat') return viewEvoPatrimonio();
  return viewEvoCuentas(sec.k === 'huchas');
}

const kpi = (label, value, sub = '', cls = '') => `<div class="kpi"><span>${label}</span><strong class="${cls}">${value}</strong>${sub ? `<small>${sub}</small>` : ''}</div>`;
const chg = (v) => `<span class="${v >= 0 ? 'pos' : 'neg'}">${signed(v)}</span>`;
const RANGE_TXT = () => ({ '6': 'en 6 meses', '12': 'en el año', all: 'desde el inicio' })[evoRange];

/** Evolución de cuentas corrientes o de huchas: selector, cifras y gráficos. */
function viewEvoCuentas(huchas) {
  const list = accountsSorted().filter((a) => (huchas ? a.kind === 'ahorro' : !isSavingsAcc(a) && a.kind !== 'ahorro'));
  if (!list.length) return `<div class="card empty"><p>No hay ${huchas ? 'huchas' : 'cuentas'} para mostrar.</p></div>`;
  if (!cuentaEvo || !list.some((a) => a.id === cuentaEvo)) cuentaEvo = list[0].id;
  const bal = computeBalances(), secHue = huchas ? 'verde' : 'turquesa';
  const hueOf = (a) => (a.color && RAMPS[a.color] ? a.color : secHue);
  const tiles = list.map((a, i) => {
    const hue = hueOf(a), cv = colorVars(hue, 's');
    return `<button class="sel-tile sel-${i % 4}${a.id === cuentaEvo ? ' on' : ''}" style="${cv.style};--sel:${RAMPS[hue].c[3]}" data-action="cuenta-evo" data-id="${a.id}" aria-pressed="${a.id === cuentaEvo}">${kindIcon(a.kind)}<span class="st-t"><b>${esc(a.name)}</b><small>${hm(bal[a.id]?.balance || 0)}</small></span></button>`;
  }).join('');
  const a = acc(cuentaEvo), color = RAMPS[hueOf(a)].c[3];
  const pts = accountMonthly(a), last = pts[pts.length - 1] || { v: 0, inn: 0, out: 0 };
  const delta = pts.length ? last.v - (pts.length > 1 ? pts[0].v : 0) : 0;
  let h = `<div class="sel-grid" style="--n:${Math.min(list.length, 4)}">${tiles}</div>${rangeSeg()}
    <div class="kpis">${kpi('Saldo hoy', hm(last.v), pts.length > 1 ? `${chg(delta)} ${RANGE_TXT()}` : '')}${kpi(huchas ? 'Aportado este mes' : 'Entradas este mes', hm(last.inn), '', 'pos')}${kpi(huchas ? 'Sacado este mes' : 'Salidas este mes', hm(-last.out ? -last.out : 0), '', last.out ? 'neg' : '')}</div>
    <section class="card"><h2>Saldo a fin de mes</h2>${chartArea('chart-saldo', pts, color, `Saldo de ${a.name} a fin de cada mes`)}</section>`;
  if (huchas) {
    h += `<section class="card"><h2>Aportaciones de cada mes</h2>${chartBars('chart-ins', pts, [{ key: 'inn', label: 'Aportado', cls: 'c-in' }], 'stack', 'Aportaciones de cada mes',
      (p) => `${esc(p.full)}<br>Aportado: <strong>${money(p.inn)}</strong>${p.out ? `<br>Sacado: ${money(p.out)}` : ''}`)}</section>`;
  } else {
    h += `<section class="card"><h2>Entradas y salidas por mes</h2>${chartBars('chart-io', pts, [{ key: 'inn', label: 'Entradas', cls: 'c-in' }, { key: 'out', label: 'Salidas', cls: 'c-out' }], 'group', 'Entradas y salidas de cada mes',
      (p) => `${esc(p.full)}<br>Entradas: <strong>${money(p.inn)}</strong><br>Salidas: <strong>${money(p.out)}</strong><br>Diferencia: ${signed(p.inn - p.out)}`)}</section>
    <section class="card"><h2>En qué sale el dinero cada mes</h2>${chartBars('chart-cat', pts, [{ key: 'h', label: 'Hogar', cls: 'c-h' }, { key: 'c', label: 'Ocio', cls: 'c-c' }, { key: 'd', label: 'Donaciones', cls: 'c-d' }, { key: 't', label: 'Traspasos', cls: 'c-t' }], 'stack', 'Salidas de cada mes por categoría',
      (p) => `${esc(p.full)}<br>Hogar: ${money(p.h)}<br>Ocio: ${money(p.c)}<br>Donaciones: ${money(p.d)}<br>Traspasos: ${money(p.t)}<br>Total: <strong>${money(p.out)}</strong>`)}</section>`;
  }
  return h;
}

/** Evolución del patrimonio: cifras, área del total y reparto por grupos de cada mes. */
function viewEvoPatrimonio() {
  const first = S.accounts.reduce((min, a) => (a.initialDate && a.initialDate < min ? a.initialDate : min), today());
  const months = rangeMonths(first).filter((mo) => mo.end >= first.slice(0, 8) + '01');
  const pts = months.map((mo) => {
    const bal = computeBalances(mo.end), p = { label: mo.label, full: mo.full, v: 0 };
    for (const g of HOME_GROUPS) { p[g.key] = round2(S.accounts.filter((a) => !a.archived && g.kinds.includes(a.kind)).reduce((s2, a) => s2 + (bal[a.id]?.balance || 0), 0)); p.v += p[g.key]; }
    p.v = round2(p.v); return p;
  });
  const last = pts[pts.length - 1] || { v: 0 }, prev = pts.length > 1 ? pts[pts.length - 2].v : last.v, firstV = pts.length > 1 ? pts[0].v : last.v;
  return `${rangeSeg()}
    <div class="kpis">${kpi('Patrimonio hoy', hm(last.v))}${kpi('Este mes', hideAmounts ? '•••• €' : chg(last.v - prev))}${kpi(RANGE_TXT()[0].toUpperCase() + RANGE_TXT().slice(1), hideAmounts ? '•••• €' : chg(last.v - firstV))}</div>
    <section class="card"><h2>Patrimonio a fin de mes</h2>${chartArea('chart-pat', pts, '#378ADD', 'Patrimonio total a fin de cada mes')}</section>
    <section class="card"><h2>Reparto por grupos cada mes</h2>${chartBars('chart-pgr', pts, HOME_GROUPS.map((g) => ({ key: g.key, label: g.title, cls: `g-${g.key}` })), 'stack', 'Patrimonio de cada mes repartido por grupos',
      (p) => `${esc(p.full)}<br>${HOME_GROUPS.filter((g) => p[g.key]).map((g) => `${g.title}: ${money(p[g.key])}`).join('<br>')}<br>Total: <strong>${money(p.v)}</strong>`)}</section>`;
}

// ─── Pestaña Inversiones ───
function contribSeries() {
  const now = new Date(), pts = [];
  const firstInv = S.movements.filter((m) => m.type === 'transfer' && isSavingsAcc(acc(m.toAccountId))).reduce((min, m) => (m.date < min ? m.date : min), today()).slice(0, 7);
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1), y = d.getFullYear(), m = d.getMonth();
    if (monthKey(y, m) < firstInv) continue;
    pts.push({ label: d.toLocaleDateString('es-ES', { month: 'short' }).replace('.', ''), full: monthLabel(y, m), v: round2(monthTransfers(y, m, 'contrib').reduce((s2, x) => s2 + (+x.amount || 0), 0)) });
  }
  return pts;
}

/** En lugar de gráfico (un depósito no varía): plazo, días restantes e intereses estimados. */
function depositSummary(a, b) {
  const days = a.maturityDate ? daysBetween(today(), a.maturityDate) : null;
  const est = estimatedInterest(a, b.contributed > 0 ? b.contributed : b.balance);
  const start = a.startDate || a.initialDate;
  const total = start && a.maturityDate ? Math.max(1, daysBetween(start, a.maturityDate)) : null;
  const done = total ? Math.min(100, Math.max(0, ((total - Math.max(0, days)) / total) * 100)) : null;
  return `<div class="stats" style="margin-top:4px">
      <div><div class="k">TAE</div><div class="v">${a.tae ? amountInput(a.tae) + ' %' : '—'}</div></div>
      <div><div class="k">${days !== null && days < 0 ? 'Vencido hace' : 'Quedan'}</div><div class="v">${days === null ? '—' : Math.abs(days) + ' días'}</div></div>
      <div><div class="k">Intereses estimados</div><div class="v pos">${est ? money(est) : '—'}</div></div></div>
    ${done !== null ? `<div class="catbar" style="margin-top:14px"><div class="top"><span>${fmtShort(start)}</span><span>${fmtDate(a.maturityDate)}</span></div>
      <div class="track"><div class="fill" style="width:${done}%"></div></div></div><p class="hint" style="margin:4px 0 0">Plazo transcurrido: ${Math.round(done)} %. Intereses brutos, antes de la retención de IRPF.</p>` : ''}`;
}

const INV_SVG = {
  evo: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>',
  mis: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/>',
  comp: '<path d="M12 3v18M5 7h14M5 7l-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0zM8 21h8"/>',
  ap: '<path d="M12 3v11M8 10l4 4 4-4M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
};
let invView = 'mis';
function viewInversiones() {
  const invs = accountsSorted().filter(isSavingsAcc);
  if (!invs.length) return '<div class="card empty"><p>Aún no tienes carteras, fondos, planes de pensiones ni depósitos.</p><button class="btn" data-action="new-account">Nueva cuenta</button></div>';
  const bal = computeBalances();
  let v = 0, c = 0, fees = 0;
  for (const a of invs) { v += bal[a.id].balance; c += bal[a.id].contributed; if (a.feePct) fees += bal[a.id].balance * a.feePct / 100; }
  const gain = v - c, ids = new Set(invs.map((a) => a.id)), tir = annualReturn(ids);
  const pctBase = invs.reduce((sum, a) => sum + bal[a.id].pctBase, 0);
  let h = `<section class="card"><h2>Tus inversiones hoy</h2><div class="stats">
      <div><div class="k">Valor</div><div class="v">${money(v)}</div></div>
      <div><div class="k">Aportado</div><div class="v">${money(c)}</div></div>
      <div><div class="k">Ganancia</div><div class="v ${gain >= 0 ? 'pos' : 'neg'}">${signed(gain)}</div></div></div>
    <div class="stats" style="margin-top:12px">
      <div><div class="k">Rentabilidad</div><div class="v">${pctBase > 0 ? pct((gain / pctBase) * 100) : '—'}</div></div>
      <div><div class="k">TIR anual</div><div class="v">${tir === null ? '—' : pct(tir)}</div></div>
      <div><div class="k">Comisiones/año</div><div class="v">${fees ? money(fees) : '—'}</div></div></div>
    ${v > 0 ? `<div class="reparto" role="img" aria-label="Reparto de lo invertido">${invs.map((x, i) => `<i class="r${i % 8}" style="flex:${Math.max(0.0001, bal[x.id].balance)}" title="${esc(x.name)}: ${money(bal[x.id].balance)}"></i>`).join('')}</div>
      <div class="reparto-legend">${invs.map((x, i) => `<span><i class="r${i % 8}"></i>${esc(x.name)} <b>${(bal[x.id].balance / v * 100).toLocaleString('es-ES', { maximumFractionDigits: 1 })} %</b></span>`).join('')}</div>` : ''}</section>`;
  // Botones: solo se muestra la sección elegida
  const now = new Date();
  const apMes = monthTransfers(now.getFullYear(), now.getMonth(), 'contrib').reduce((x, m) => x + (+m.amount || 0), 0);
  const icon = (k) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${INV_SVG[k]}</svg>`;
  const tile = (k, title, val) => `<button class="ctile ${invView === k ? 'on' : ''}" data-action="iv" data-k="${k}">${icon(k)}<span class="ct">${title}</span><span class="cv">${val}</span></button>`;
  if (invView === 'comp') invView = 'mis';
  h += `<div class="ctiles three">${tile('mis', 'Mis inversiones', `${invs.length} ${invs.length === 1 ? 'inversión' : 'inversiones'}`)}${tile('evo', 'Evolución', signed(gain))}${tile('ap', 'Aportaciones', `${money(apMes)} este mes`)}</div>`;
  if (invView === 'evo') return h + `<section class="card"><h2>Todas juntas: valor y capital aportado</h2>${chartValueVsContributed('chart-inv', investSeries(ids))}</section>`;
  if (invView === 'ap') return h + `<section class="card"><h2>Aportaciones de cada mes</h2>${chartBars('chart-ap', contribSeries(), [{ key: 'v', label: 'Aportado', cls: 's1' }], 'single',
    'Dinero aportado a inversiones y depósitos cada mes', (p) => `${esc(p.full)}<br>Aportado: <strong>${money(p.v)}</strong>`)}
    <p class="hint" style="margin:8px 0 0">Dinero que pasa de tus cuentas normales a carteras, fondos, planes y depósitos.</p></section>`;
  if (invView === 'mis') {
    // Un recuadro por inversión, como en Inicio; al pulsarlo se abre su detalle con el gráfico
    return h + `<div class="tiles">${invs.map((x) => accountTile(x, bal[x.id])).join('')}</div>`;
  }
  return h;
}

// ─── Más ───
function viewMore() {
  const email = store.hasCloud ? store.currentEmail() : null;
  return `<section class="card"><ul class="list">
      <li class="row" data-action="go-accounts"><div class="row-icon">🏦</div><div class="row-main"><div class="row-title">Todas las cuentas</div><div class="row-sub">Lista completa, incluidas las archivadas (${S.accounts.length})</div></div><div class="row-amt muted">›</div></li>
      <li class="row" data-action="go-recurring"><div class="row-icon">🔄</div><div class="row-main"><div class="row-title">Fijos y automáticos</div><div class="row-sub">Nómina, gastos fijos, aportaciones periódicas (${S.recurring.length})</div></div><div class="row-amt muted">›</div></li>
      <li class="row" data-action="all-movs"><div class="row-icon">📜</div><div class="row-main"><div class="row-title">Todos los movimientos</div><div class="row-sub">${S.movements.length} registrados</div></div><div class="row-amt muted">›</div></li>
    </ul></section>
    <section class="card"><h2>Copia de seguridad</h2>
      <p class="hint" style="margin:0 0 10px">Descarga todos tus datos en un archivo, o restaura uno anterior.</p>
      <div class="btn-row"><button class="btn secondary" data-action="export">Descargar copia</button>
      <button class="btn secondary" data-action="import">Restaurar copia</button>
      <button class="btn ghost" data-action="export-csv">Movimientos en CSV</button></div>
      <input type="file" id="import-file" accept="application/json,.json" hidden></section>
    <section class="card"><h2>Sincronización</h2>
      ${store.hasCloud
        ? `<p style="margin:0 0 10px">☁️ Sincronizado con la nube como <strong>${esc(email || '')}</strong>.</p>
           ${store.localDataExists() ? '<button class="btn secondary small" data-action="migrate-local">Subir datos del modo local a la nube</button> ' : ''}
           <button class="btn danger small" data-action="logout">Cerrar sesión</button>`
        : `<p style="margin:0">📱 <strong>Modo local</strong>: los datos solo se guardan en este navegador. Para sincronizar móvil y ordenador, configura Firebase siguiendo el README.</p>`}
    </section>
    <p class="hint" style="text-align:center">Mis Finanzas v3.28</p>`;
}

function recRow(r) {
  const T = TYPES[r.type];
  const where = r.type === 'transfer' ? `${accName(r.accountId)} → ${accName(r.toAccountId)}` : accName(r.accountId);
  return `<li class="row" data-action="edit-rec" data-id="${r.id}"><div class="row-icon">${T.icon}</div>
    <div class="row-main"><div class="row-title">${esc(r.name)} ${r.finished ? '<span class="badge">terminado</span>' : r.active === false ? '<span class="badge">pausado</span>' : ''}</div>
    <div class="row-sub">${FREQS[r.frequency] || ''}${r.finished ? '' : `, próximo ${fmtShort(r.nextDate)}`}${r.endDate && !r.finished ? `, hasta ${fmtShort(r.endDate)} (quedan ${remainingTimes(r)})` : ''} (${esc(where)})</div></div>
    <div class="row-amt ${r.type === 'income' ? 'pos' : r.type === 'expense' ? 'neg' : ''}">${money(+r.amount)}</div></li>`;
}

function viewRecurring() {
  const list = [...S.recurring].sort((a, b) => (a.nextDate < b.nextDate ? -1 : 1));
  const monthly = (r) => (+r.amount || 0) * ({ weekly: 52 / 12, monthly: 1, quarterly: 1 / 3, fourmonthly: 1 / 4, semiannual: 1 / 6, yearly: 1 / 12 }[r.frequency] || 1);
  const act = list.filter((r) => r.active !== false);
  const inc = act.filter((r) => r.type === 'income').reduce((s, r) => s + monthly(r), 0);
  const exp = act.filter((r) => r.type === 'expense').reduce((s, r) => s + monthly(r), 0);
  const tr = act.filter((r) => r.type === 'transfer').reduce((s, r) => s + monthly(r), 0);
  return `<section class="card"><h2>Media mensual</h2><div class="stats">
      <div><div class="k">Ingresos fijos</div><div class="v pos">${money(inc)}</div></div>
      <div><div class="k">Gastos fijos</div><div class="v neg">${money(exp)}</div></div>
      <div><div class="k">Aportaciones</div><div class="v">${money(tr)}</div></div></div></section>
    <section class="card">${list.length ? `<ul class="list">${list.map(recRow).join('')}</ul>` : '<div class="empty">Añade tu nómina, el alquiler, los recibos o tus aportaciones automáticas. Cuando les toque, aparecerán en Inicio para confirmarlos con un toque.</div>'}</section>
    <button class="btn" data-action="new-rec">+ Nuevo fijo / automático</button>`;
}

function viewAllMovements() {
  const movs = sortedMovements().reverse();
  if (!movs.length) return '<div class="card empty">Sin movimientos.</div>';
  let h = '', cur = '';
  for (const m of movs) {
    const k = m.date.slice(0, 7);
    if (k !== cur) { if (cur) h += '</ul></section>'; cur = k; const [y, mm] = k.split('-').map(Number); h += `<div class="group-title"><span>${monthLabel(y, mm - 1)}</span></div><section class="card"><ul class="list">`; }
    h += movRow(m);
  }
  return h + '</ul></section>';
}

// ═════════════════════════ Hoja modal ═════════════════════════
const sheet = $('#sheet');
function openSheet(title, body, onMount) {
  $('#sheet-body').innerHTML = `<div class="sheet-head"><h3>${esc(title)}</h3><button class="x" data-close aria-label="Cerrar">✕</button></div>${body}`;
  if (!sheet.open) sheet.showModal();
  onMount?.($('#sheet-body'));
}
function closeSheet() { if (sheet.open) sheet.close(); }
sheet.addEventListener('click', (e) => { if (e.target === sheet || e.target.closest('[data-close]')) closeSheet(); });

const accountOptions = (sel, { exclude, includeArchived } = {}) => accountsSorted(includeArchived)
  .filter((a) => a.id !== exclude || a.id === sel)
  .map((a) => `<option value="${a.id}" ${a.id === sel ? 'selected' : ''}>${esc(a.name)}</option>`).join('');
const catOptions = (list, sel) => list.map((c) => `<option ${c === sel ? 'selected' : ''}>${esc(c)}</option>`).join('');

// ─── Movimiento ───
function openMovementForm({ movement = null, preset = {}, fromRecurring = null } = {}) {
  if (!S.accounts.length) { toast('Primero crea una cuenta'); openAccountForm(); return; }
  const m = movement || { type: 'expense', date: today(), ...preset };
  const editing = !!movement;
  const defAcc = m.accountId || accountsSorted().find((a) => a.kind === 'corriente')?.id || accountsSorted()[0]?.id;
  const bal = computeBalances();
  const body = `<form id="f-mov" autocomplete="off">
    <div class="seg">${Object.entries(TYPES).map(([k, t]) => `<button type="button" data-type="${k}" class="${m.type === k ? 'on' : ''}">${t.label}</button>`).join('')}</div>
    <input type="hidden" name="type" value="${m.type}">
    <label class="amount"><span data-amount-label>Importe (€)</span><input name="amount" inputmode="decimal" placeholder="0,00" value="${amountInput(m.amount)}" required></label>
    <label><span data-acc-label>Cuenta</span><select name="accountId">${accountOptions(defAcc, { includeArchived: editing })}</select></label>
    <p class="hint" data-show="set" data-current></p>
    <label data-show="set" data-only-robo><span>De ello, efectivo sin invertir (€, opcional)</span><input name="cash" inputmode="decimal" placeholder="Si lo dejas vacío, se estima" value="${amountInput(m.cash)}"></label>
    <label data-show="transfer"><span>Cuenta destino</span><select name="toAccountId">${accountOptions(m.toAccountId || accountsSorted().find((a) => a.id !== defAcc)?.id, { includeArchived: editing })}</select></label>
    <label data-show="expense"><span>Categoría</span><select name="catExpense">${catOptions(EXPENSE_CATS, m.type === 'expense' ? normCat(m.category) : '')}</select></label>
    <label data-show="income"><span>Categoría</span><select name="catIncome">${catOptions(INCOME_CATS, m.type === 'income' ? m.category : 'Nómina')}</select></label>
    <label class="check" data-show="expense"><input type="checkbox" name="fixed" ${m.fixed ? 'checked' : ''}> Es un gasto fijo (recibo, cuota…)</label>
    <div class="two"><label><span>Fecha</span><input type="date" name="date" value="${m.date}" required></label>
    <label><span>Concepto</span><input name="note" value="${esc(m.note || '')}" placeholder="Opcional"></label></div>
    <p class="err" hidden></p>
    <div class="actions">${editing ? '<button type="button" class="btn danger" data-del>Eliminar</button>' : ''}<span class="spacer"></span>
      <button type="button" class="btn ghost" data-close>Cancelar</button><button class="btn">Guardar</button></div></form>`;
  openSheet(editing ? 'Editar movimiento' : fromRecurring ? `Confirmar: ${fromRecurring.name}` : m.type === 'set' ? (acc(m.accountId) && isInvest(acc(m.accountId)) ? 'Actualizar valor' : 'Ajustar saldo') : m.type === 'transfer' && m.toAccountId && isInvest(acc(m.toAccountId) || {}) ? 'Nueva aportación' : 'Nuevo movimiento', body, (root) => {
    const f = $('#f-mov', root);
    const sync = () => {
      const t = f.type.value;
      $$('[data-show]', f).forEach((el) => { el.hidden = !el.dataset.show.split(' ').includes(t); });
      if (acc(f.accountId.value)?.kind !== 'robo') $('[data-only-robo]', f).hidden = true;
      $$('.seg button', f).forEach((b) => b.classList.toggle('on', b.dataset.type === t));
      $('[data-amount-label]', f).textContent = t === 'set' ? (isInvest(acc(f.accountId.value) || {}) ? 'Valor total actual (€)' : 'Saldo actual real (€)') : 'Importe (€)';
      $('[data-acc-label]', f).textContent = t === 'transfer' ? 'Desde' : 'Cuenta';
      if (t === 'set') {
        const ca = acc(f.accountId.value);
        $('[data-current]', f).textContent = ca && isInvest(ca)
          ? `Valor estimado ahora: ${money(bal[ca.id]?.balance || 0)} (última valoración + aportaciones). Escribe el valor real que te indique tu entidad: la diferencia es tu ganancia o pérdida del periodo.`
          : `Saldo que calcula la app: ${money(bal[f.accountId.value]?.balance || 0)}. Escribe el saldo real y la diferencia se registrará como ajuste.`;
      }
    };
    $$('.seg button', f).forEach((b) => b.addEventListener('click', () => { f.type.value = b.dataset.type; sync(); f.amount.focus(); }));
    f.accountId.addEventListener('change', sync);
    sync();
    if (!editing) setTimeout(() => f.amount.focus(), 50);
    $('[data-del]', f)?.addEventListener('click', () => {
      if (confirm('¿Eliminar este movimiento?')) { store.remove('movements', movement.id); closeSheet(); toast('Movimiento eliminado'); }
    });
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const err = $('.err', f);
      const type = f.type.value, amount = parseAmount(f.amount.value);
      if (!Number.isFinite(amount) || (type !== 'set' && amount <= 0)) { err.textContent = 'Introduce un importe válido.'; err.hidden = false; return; }
      if (type === 'transfer' && f.accountId.value === f.toAccountId.value) { err.textContent = 'Las cuentas de origen y destino deben ser distintas.'; err.hidden = false; return; }
      const data = {
        type, amount: round2(amount), date: f.date.value, accountId: f.accountId.value,
        toAccountId: type === 'transfer' ? f.toAccountId.value : null,
        category: type === 'expense' ? f.catExpense.value : type === 'income' ? f.catIncome.value : null,
        fixed: type === 'expense' ? f.fixed.checked : false,
        note: f.note.value.trim(),
      };
      const cashTxt = f.cash.value.trim();
      data.cash = type === 'set' && acc(data.accountId)?.kind === 'robo' && cashTxt && Number.isFinite(parseAmount(cashTxt)) ? round2(parseAmount(cashTxt)) : null;
      if (editing) store.update('movements', movement.id, data);
      else {
        if (fromRecurring) data.recurringId = fromRecurring.id;
        store.add('movements', data);
        if (fromRecurring) advanceRecurring(fromRecurring);
      }
      closeSheet(); toast(editing ? 'Cambios guardados' : 'Movimiento añadido');
    });
  });
}

// ─── Cuenta ───
function openAccountForm(a = null, preset = {}) {
  const editing = !!a;
  const x = a || { kind: 'corriente', available: true, initialDate: today(), ...preset };
  const hasMovs = editing && S.movements.some((m) => m.accountId === a.id || m.toAccountId === a.id);
  const body = `<form id="f-acc" autocomplete="off">
    <label><span>Nombre</span><input name="name" value="${esc(x.name || '')}" placeholder="Ej. Nómina BBVA, Depósito 12m…" required></label>
    <label><span>Tipo</span><select name="kind">${Object.entries(KINDS).map(([k, v]) => `<option value="${k}" ${x.kind === k ? 'selected' : ''}>${v.icon} ${v.label}</option>`).join('')}</select></label>
    <label class="check"><input type="checkbox" name="available" ${x.available ? 'checked' : ''}> Dinero disponible (puedo usarlo ya)</label>
    <div class="two"><label class="amount"><span data-ib-label>Saldo inicial (€)</span><input name="initialBalance" inputmode="decimal" placeholder="0,00" value="${amountInput(x.initialBalance)}"></label>
    <label><span>A fecha de</span><input type="date" name="initialDate" value="${x.initialDate || today()}"></label></div>
    <div data-kind="corriente ahorro efectivo otro">
      <label class="check"><input type="checkbox" name="metasAccount" ${x.metasAccount ? 'checked' : ''}> Es mi cuenta de nómina (para calcular las metas)</label>
      <label data-not-metas><span>Lo que le envíe desde la cuenta nómina cuenta en las metas como</span><select name="metasGroup">${Object.entries(META_GROUPS).map(([k, v]) => `<option value="${k}" ${transferGroup({ kind: x.kind, metasGroup: x.metasGroup }) === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label></div>
    <div data-kind="pension">
      <div class="two"><label><span>Tipo de plan</span><select name="pensionType"><option value="individual" ${x.pensionType !== 'empleo' ? 'selected' : ''}>Individual</option><option value="empleo" ${x.pensionType === 'empleo' ? 'selected' : ''}>De empleo (empresa)</option></select></label>
      <label><span>Límite anual deducible (€)</span><input name="annualLimit" inputmode="decimal" placeholder="1.500" value="${amountInput(x.annualLimit)}"></label></div>
      <p class="hint">Si lo dejas vacío: 1.500 € (individual) o 10.000 € (empleo).</p></div>
    <div data-kind="robo pension">
      <label><span>Entidad / gestora</span><input name="entity" value="${esc(x.entity || '')}" placeholder="Ej. Indexa Capital, MyInvestor, Indexa Más Rentabilidad…"></label>
      <div class="two"><label data-kind="robo"><span>Perfil de riesgo (1–10)</span><input name="risk" type="number" min="1" max="10" step="1" value="${x.risk || ''}"></label>
      <label><span>Comisión total anual (%)</span><input name="feePct" inputmode="decimal" placeholder="0,6" value="${amountInput(x.feePct)}"></label></div>
      <label><span>% en renta variable (el resto, renta fija)</span><input name="equityPct" type="number" min="0" max="100" step="1" placeholder="Ej. 75" value="${x.equityPct ?? ''}"></label>
      <div data-kind="robo"><span class="hint" style="display:block;margin:0 0 4px">Efectivo que la cartera mantiene sin invertir</span>
      <div class="two"><label><span>Cantidad fija (€)</span><input name="cashFixed" inputmode="decimal" value="${amountInput(x.cashFixed === 0 ? '' : x.cashFixed ?? 150)}"></label>
      <label><span>+ % del valor</span><input name="cashPct" inputmode="decimal" value="${amountInput(x.cashPct === 0 ? '' : x.cashPct ?? 0.5)}"></label></div>
      <p class="hint">Por ejemplo 150 € + 0,5 %. Sirve para saber cuánto está realmente invertido. Déjalo vacío si tu cartera no guarda efectivo.</p></div>
      <p class="hint">Consejo: crea también la aportación automática en Más → Fijos y automáticos.</p></div>
    <div data-kind="inversion robo pension">
      <label><span>Actualizar el valor</span><select name="valuationFreq">${Object.entries(VAL_FREQS).map(([k, v]) => `<option value="${k}" ${(x.valuationFreq || 'quarterly') === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
      <p class="hint">Solo te avisaré cuando toque. Entre valoraciones, basta con apuntar las aportaciones.</p>
      <label><span>Capital aportado hasta ahora (€, opcional)</span><input name="initialContributed" inputmode="decimal" placeholder="Si lo dejas vacío, = saldo inicial" value="${amountInput(x.initialContributed)}"></label>
      <p class="hint">Sirve para calcular la rentabilidad: si tu fondo vale 5.200 € pero metiste 5.000 €, pon 5.000.</p></div>
    <div data-kind="deposito">
      <div class="two"><label><span>TAE (%)</span><input name="tae" inputmode="decimal" placeholder="2,5" value="${amountInput(x.tae)}"></label>
      <label><span>Fecha de inicio</span><input type="date" name="startDate" value="${x.startDate || x.initialDate || today()}"></label></div>
      <label><span>Fecha de vencimiento</span><input type="date" name="maturityDate" value="${x.maturityDate || ''}"></label>
      <p class="hint">Te avisaré 30 días antes del vencimiento.</p></div>
    <div class="colorpick"><span class="cp-label">Color del botón</span>
      <div class="cp-swatches" role="radiogroup" aria-label="Color del botón">
        <label class="cp-sw cp-auto" title="Automático (tonos del grupo)"><input type="radio" name="color" value="" ${!x.color ? 'checked' : ''}><span>Auto</span></label>
        ${Object.entries(RAMPS).map(([k, r]) => `<label class="cp-sw" title="${r.label}"><input type="radio" name="color" value="${k}" ${x.color === k ? 'checked' : ''}><span style="background:${r.c[3]}" aria-label="${r.label}"></span></label>`).join('')}
      </div>
      <div class="cp-levels" data-cp-levels>${Object.entries(COLOR_LEVELS).map(([k, l]) => `<label><input type="radio" name="colorLevel" value="${k}" ${(x.colorLevel || 's') === k ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
      <div class="cp-preview" data-cp-preview></div></div>
    ${editing ? `<label class="check"><input type="checkbox" name="archived" ${x.archived ? 'checked' : ''}> Archivada (oculta, p. ej. depósito cancelado)</label>` : ''}
    <p class="err" hidden></p>
    <div class="actions">${editing ? '<button type="button" class="btn danger" data-del>Eliminar</button>' : ''}<span class="spacer"></span>
      <button type="button" class="btn ghost" data-close>Cancelar</button><button class="btn">Guardar</button></div></form>`;
  openSheet(editing ? 'Editar cuenta' : 'Nueva cuenta', body, (root) => {
    const f = $('#f-acc', root);
    const sync = (fromKindChange) => {
      $$('[data-kind]', f).forEach((el) => { el.hidden = !el.dataset.kind.split(' ').includes(f.kind.value); });
      $('[data-ib-label]', f).textContent = INVEST_KINDS.includes(f.kind.value) ? (f.kind.value === 'robo' ? 'Valor total actual, con efectivo (€)' : 'Valor actual (€)') : 'Saldo inicial (€)';
      if (fromKindChange) f.available.checked = KINDS[f.kind.value].available;
      $('[data-not-metas]', f).hidden = f.metasAccount.checked;
    };
    f.metasAccount.addEventListener('change', () => sync(false));
    f.kind.addEventListener('change', () => sync(true)); sync(false);
    // Vista previa del color elegido
    const syncColor = () => {
      const hue = f.querySelector('[name=color]:checked')?.value || '', lvl = f.querySelector('[name=colorLevel]:checked')?.value || 's';
      $('[data-cp-levels]', f).hidden = !hue;
      const grp = HOME_GROUPS.find((gg) => gg.kinds.includes(f.kind.value));
      const cv = colorVars(hue || GROUP_HUE[grp?.key] || 'azul', hue ? lvl : 's');
      $$('[data-cp-levels] span', f).forEach((sp, i) => { const v = colorVars(hue || 'azul', ['s', 'm', 'i'][i]); sp.setAttribute('style', v.style); });
      $('[data-cp-preview]', f).innerHTML = `<div class="acard" style="${cv.style}">${kindIcon(f.kind.value)}<span class="gc-t">${esc(f.name.value || 'Nombre de la cuenta')}<small>Vista previa</small></span></div>`;
    };
    f.addEventListener('change', (ev) => { if (['color', 'colorLevel', 'kind'].includes(ev.target.name)) syncColor(); });
    f.name.addEventListener('input', syncColor); syncColor();
    $('[data-del]', f)?.addEventListener('click', () => {
      if (hasMovs) { alert('Esta cuenta tiene movimientos. Puedes marcarla como "Archivada" para ocultarla sin perder el historial.'); return; }
      if (confirm(`¿Eliminar la cuenta "${a.name}"?`)) { store.remove('accounts', a.id); closeSheet(); nav = { tab: 'home' }; render(); toast('Cuenta eliminada'); }
    });
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const err = $('.err', f);
      const ib = f.initialBalance.value.trim() ? parseAmount(f.initialBalance.value) : 0;
      if (!Number.isFinite(ib)) { err.textContent = 'Saldo inicial no válido.'; err.hidden = false; return; }
      const kind = f.kind.value;
      const data = { name: f.name.value.trim(), kind, available: f.available.checked, initialBalance: round2(ib), initialDate: f.initialDate.value || today() };
      const col = f.querySelector('[name=color]:checked')?.value || '';
      data.color = col || null; data.colorLevel = col ? (f.querySelector('[name=colorLevel]:checked')?.value || 's') : null;
      const ic = f.initialContributed.value.trim();
      data.initialContributed = INVEST_KINDS.includes(kind) && ic ? round2(parseAmount(ic)) : null;
      data.valuationFreq = INVEST_KINDS.includes(kind) ? f.valuationFreq.value : null;
      const normal = ['corriente', 'ahorro', 'efectivo', 'otro'].includes(kind);
      data.metasAccount = normal && f.metasAccount.checked;
      data.metasGroup = normal && !data.metasAccount ? f.metasGroup.value : null;
      // Solo puede haber una cuenta de nómina para las metas
      if (data.metasAccount) S.accounts.filter((o) => o.metasAccount && o.id !== a?.id).forEach((o) => store.update('accounts', o.id, { metasAccount: false }));
      if (kind === 'pension') {
        const lim = f.annualLimit.value.trim() ? parseAmount(f.annualLimit.value) : null;
        Object.assign(data, { pensionType: f.pensionType.value, annualLimit: Number.isFinite(lim) && lim > 0 ? lim : null });
      } else Object.assign(data, { pensionType: null, annualLimit: null });
      if (kind === 'robo' || kind === 'pension') {
        const fee = f.feePct.value.trim() ? parseAmount(f.feePct.value) : null;
        const risk = parseInt(f.risk.value, 10), eq = parseInt(f.equityPct.value, 10);
        Object.assign(data, { entity: f.entity.value.trim(), feePct: Number.isFinite(fee) ? fee : null,
          risk: kind === 'robo' && risk >= 1 && risk <= 10 ? risk : null, equityPct: eq >= 0 && eq <= 100 ? eq : null });
      } else Object.assign(data, { entity: null, feePct: null, risk: null, equityPct: null });
      if (kind === 'robo') {
        const cf = f.cashFixed.value.trim() ? parseAmount(f.cashFixed.value) : null, cp = f.cashPct.value.trim() ? parseAmount(f.cashPct.value) : null;
        Object.assign(data, { cashFixed: Number.isFinite(cf) ? cf : 0, cashPct: Number.isFinite(cp) ? cp : 0 }); // 0 = sin efectivo (vacío a propósito)
      } else Object.assign(data, { cashFixed: null, cashPct: null });
      if (kind === 'deposito') {
        data.tae = f.tae.value.trim() ? parseAmount(f.tae.value) : null;
        data.startDate = f.startDate.value || null; data.maturityDate = f.maturityDate.value || null;
      } else { data.tae = null; data.startDate = null; data.maturityDate = null; }
      if (editing) { data.archived = f.archived.checked; store.update('accounts', a.id, data); }
      else { data.archived = false; const id = store.add('accounts', data); nav = { tab: 'accounts', accountId: id, back: { tab: 'home' } }; }
      closeSheet(); render(); toast(editing ? 'Cuenta guardada' : 'Cuenta creada');
    });
  });
}

// ─── Recurrentes ───
function advanceRecurring(r) {
  const next = addPeriod(r.nextDate, r.frequency, r.anchorDay);
  const patch = { nextDate: next, lastDone: r.nextDate };
  if (r.endDate && next > r.endDate) { patch.active = false; patch.finished = true; } // ya no quedan más
  store.update('recurring', r.id, patch);
}
/** Cuántas veces quedan desde la próxima fecha hasta la fecha de fin (incluidas). */
function remainingTimes(r) {
  if (!r.endDate || !r.nextDate || r.nextDate > r.endDate) return 0;
  let n = 0, d = r.nextDate;
  while (d <= r.endDate && n < 600) { n++; d = addPeriod(d, r.frequency, r.anchorDay); }
  return n;
}
function confirmRecurring(r) {
  store.add('movements', {
    type: r.type, amount: +r.amount, date: r.nextDate, accountId: r.accountId,
    toAccountId: r.type === 'transfer' ? r.toAccountId : null, category: r.type === 'expense' ? normCat(r.category) : r.category || null,
    fixed: r.type === 'expense', note: r.name, recurringId: r.id,
  });
  advanceRecurring(r);
}

function openRecurringForm(r = null) {
  if (!S.accounts.length) { toast('Primero crea una cuenta'); openAccountForm(); return; }
  const editing = !!r;
  const x = r || { type: 'expense', frequency: 'monthly', nextDate: today(), active: true };
  const defAcc = x.accountId || accountsSorted().find((a) => a.kind === 'corriente')?.id;
  const body = `<form id="f-rec" autocomplete="off">
    <div class="seg">${['expense', 'income', 'transfer'].map((k) => `<button type="button" data-type="${k}" class="${x.type === k ? 'on' : ''}">${k === 'transfer' ? 'Aportación / traspaso' : TYPES[k].label}</button>`).join('')}</div>
    <input type="hidden" name="type" value="${x.type}">
    <label><span>Nombre</span><input name="name" value="${esc(x.name || '')}" placeholder="Ej. Nómina, Alquiler, Aportación fondo" required></label>
    <label class="amount"><span>Importe (€)</span><input name="amount" inputmode="decimal" placeholder="0,00" value="${amountInput(x.amount)}" required></label>
    <p class="hint">Si el importe varía (luz, agua), pon el habitual: podrás cambiarlo al confirmarlo.</p>
    <label><span data-acc-label>Cuenta</span><select name="accountId">${accountOptions(defAcc)}</select></label>
    <label data-show="transfer"><span>Cuenta destino</span><select name="toAccountId">${accountOptions(x.toAccountId || accountsSorted().find((a) => a.id !== defAcc)?.id)}</select></label>
    <label data-show="expense"><span>Categoría</span><select name="catExpense">${catOptions(EXPENSE_CATS, x.type === 'expense' ? normCat(x.category) : '')}</select></label>
    <label data-show="income"><span>Categoría</span><select name="catIncome">${catOptions(INCOME_CATS, x.type === 'income' ? x.category : 'Nómina')}</select></label>
    <div class="two"><label><span>Frecuencia</span><select name="frequency">${Object.entries(FREQS).map(([k, v]) => `<option value="${k}" ${x.frequency === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label><span>Próxima fecha</span><input type="date" name="nextDate" value="${x.nextDate}" required></label></div>
    <div class="two"><label><span>Hasta (opcional)</span><input type="date" name="endDate" value="${x.endDate || ''}"></label>
    <label><span>…o número de veces</span><input name="times" type="number" min="1" step="1" inputmode="numeric" placeholder="Ej. 5"></label></div>
    <p class="hint">Déjalo vacío si no tiene fin. Si pones cuántas veces quedan, calculo la fecha final.</p>
    <label class="check"><input type="checkbox" name="active" ${x.active !== false ? 'checked' : ''}> Activo</label>
    <p class="err" hidden></p>
    <div class="actions">${editing ? '<button type="button" class="btn danger" data-del>Eliminar</button>' : ''}<span class="spacer"></span>
      <button type="button" class="btn ghost" data-close>Cancelar</button><button class="btn">Guardar</button></div></form>`;
  openSheet(editing ? 'Editar fijo / automático' : 'Nuevo fijo / automático', body, (root) => {
    const f = $('#f-rec', root);
    const sync = () => {
      const t = f.type.value;
      $$('[data-show]', f).forEach((el) => { el.hidden = el.dataset.show !== t; });
      $$('.seg button', f).forEach((b) => b.classList.toggle('on', b.dataset.type === t));
      $('[data-acc-label]', f).textContent = t === 'transfer' ? 'Desde' : 'Cuenta';
    };
    $$('.seg button', f).forEach((b) => b.addEventListener('click', () => { f.type.value = b.dataset.type; sync(); }));
    sync();
    const fromTimes = () => {
      const n = parseInt(f.times.value, 10);
      if (!(n >= 1) || !f.nextDate.value) return;
      let d = f.nextDate.value; const anchor = parseISO(d).getDate();
      for (let i = 1; i < n; i++) d = addPeriod(d, f.frequency.value, anchor);
      f.endDate.value = d;
    };
    f.times.addEventListener('input', fromTimes); f.frequency.addEventListener('change', fromTimes); f.nextDate.addEventListener('change', fromTimes);
    f.endDate.addEventListener('input', () => { f.times.value = ''; });
    $('[data-del]', f)?.addEventListener('click', () => {
      if (confirm(`¿Eliminar "${r.name}"? Los movimientos ya registrados se mantienen.`)) { store.remove('recurring', r.id); closeSheet(); toast('Eliminado'); }
    });
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const err = $('.err', f), type = f.type.value, amount = parseAmount(f.amount.value);
      if (!Number.isFinite(amount) || amount <= 0) { err.textContent = 'Introduce un importe válido.'; err.hidden = false; return; }
      if (type === 'transfer' && f.accountId.value === f.toAccountId.value) { err.textContent = 'Las cuentas deben ser distintas.'; err.hidden = false; return; }
      if (f.endDate.value && f.endDate.value < f.nextDate.value) { err.textContent = 'La fecha "hasta" no puede ser anterior a la próxima fecha.'; err.hidden = false; return; }
      const data = {
        type, name: f.name.value.trim(), amount: round2(amount), accountId: f.accountId.value,
        toAccountId: type === 'transfer' ? f.toAccountId.value : null,
        category: type === 'expense' ? f.catExpense.value : type === 'income' ? f.catIncome.value : null,
        frequency: f.frequency.value, nextDate: f.nextDate.value, anchorDay: parseISO(f.nextDate.value).getDate(),
        active: f.active.checked, endDate: f.endDate.value || null,
        finished: f.endDate.value && f.nextDate.value > f.endDate.value ? true : false,
      };
      if (editing) store.update('recurring', r.id, data); else store.add('recurring', data);
      closeSheet(); toast('Guardado');
    });
  });
}

// ─── Vencimiento de depósito ───
function openMaturityForm(a) {
  const b = computeBalances()[a.id];
  const principal = b.contributed > 0 ? b.contributed : b.balance;
  const gross = estimatedInterest(a, principal);
  const net = round2(gross * 0.81);
  const others = accountsSorted().filter((x) => x.id !== a.id);
  const body = `<form id="f-mat">
    <p class="hint" style="margin:0 0 12px">Saldo actual del depósito: <strong>${money(b.balance)}</strong>. Vencimiento: ${fmtDate(a.maturityDate)}.</p>
    <label class="amount"><span>Intereses netos cobrados (€)</span><input name="interest" inputmode="decimal" value="${amountInput(net)}"></label>
    <p class="hint">Estimación: ${money(gross)} brutos − 19% de retención ≈ ${money(net)}. Corrígelo con lo que diga tu banco.</p>
    <div class="seg"><button type="button" data-opt="transfer" class="on">Cancelar y traspasar</button><button type="button" data-opt="renew">Renovar</button></div>
    <input type="hidden" name="opt" value="transfer">
    <div data-opt-show="transfer"><label><span>Traspasar todo a</span><select name="to">${others.map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></label>
      <label class="check"><input type="checkbox" name="archive" checked> Archivar el depósito después</label></div>
    <div data-opt-show="renew"><div class="two"><label><span>Nueva TAE (%)</span><input name="tae" inputmode="decimal" value="${amountInput(a.tae)}"></label>
      <label><span>Nuevo vencimiento</span><input type="date" name="maturity" value="${a.maturityDate ? addPeriod(a.maturityDate, 'yearly') : ''}"></label></div>
      <p class="hint">Los intereses se suman al depósito.</p></div>
    <div class="actions"><button type="button" class="btn ghost" data-close>Cancelar</button><button class="btn">Confirmar</button></div></form>`;
  openSheet(`Vencimiento: ${a.name}`, body, (root) => {
    const f = $('#f-mat', root);
    const sync = () => { $$('[data-opt-show]', f).forEach((el) => { el.hidden = el.dataset.optShow !== f.opt.value; }); $$('[data-opt]', f).forEach((bt) => bt.classList.toggle('on', bt.dataset.opt === f.opt.value)); };
    $$('[data-opt]', f).forEach((bt) => bt.addEventListener('click', () => { f.opt.value = bt.dataset.opt; sync(); }));
    sync();
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const interest = f.interest.value.trim() ? parseAmount(f.interest.value) : 0;
      const date = a.maturityDate && a.maturityDate <= today() ? a.maturityDate : today();
      if (Number.isFinite(interest) && interest > 0) store.add('movements', { type: 'yield', amount: round2(interest), date, accountId: a.id, note: 'Intereses al vencimiento' });
      const total = round2(b.balance + (Number.isFinite(interest) ? interest : 0));
      if (f.opt.value === 'transfer') {
        if (!f.to.value) { alert('Necesitas otra cuenta a la que traspasar.'); return; }
        if (total > 0) store.add('movements', { type: 'transfer', amount: total, date, accountId: a.id, toAccountId: f.to.value, note: `Vencimiento ${a.name}` });
        store.update('accounts', a.id, { archived: f.archive.checked, maturityDate: f.archive.checked ? a.maturityDate : null });
      } else {
        store.update('accounts', a.id, { tae: f.tae.value.trim() ? parseAmount(f.tae.value) : a.tae, startDate: date, maturityDate: f.maturity.value || null });
      }
      closeSheet(); toast('Vencimiento registrado');
    });
  });
}

// ─── Copias ───
function download(name, text, type) {
  const blob = new Blob([text], { type }); const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function exportCSV() {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['Fecha', 'Tipo', 'Importe', 'Cuenta', 'Cuenta destino', 'Categoría', 'Fijo', 'Concepto']];
  for (const m of sortedMovements()) rows.push([m.date, TYPES[m.type]?.label, String(m.amount).replace('.', ','), accName(m.accountId), m.toAccountId ? accName(m.toAccountId) : '', m.type === 'expense' ? normCat(m.category) : m.category || '', m.fixed ? 'Sí' : '', m.note || '']);
  download(`movimientos-${today()}.csv`, '﻿' + rows.map((r) => r.map(q).join(';')).join('\n'), 'text/csv');
}

// ═════════════════════════ Eventos ═════════════════════════
document.addEventListener('click', async (e) => {
  const tab = e.target.closest('[data-tab]');
  if (tab) { nav = { tab: tab.dataset.tab }; render(); window.scrollTo(0, 0); return; }
  const el = e.target.closest('[data-action]'); if (!el) return;
  const id = el.dataset.id;
  switch (el.dataset.action) {
    case 'back': nav = nav.back || (nav.tab === 'accounts' ? { tab: 'home' } : { tab: nav.tab }); render(); break;
    case 'new-mov': openMovementForm({ preset: nav.accountId ? { accountId: nav.accountId } : {} }); break;
    case 'new-mov-account': openMovementForm({ preset: { accountId: id } }); break;
    case 'new-contribution': openMovementForm({ preset: { type: 'transfer', toAccountId: id, accountId: accountsSorted().find((a) => a.kind === 'corriente')?.id, note: `Aportación ${acc(id)?.name || ''}`.trim() } }); break;
    case 'new-mov-pension': openMovementForm({ preset: { type: 'transfer', toAccountId: id, accountId: accountsSorted().find((a) => a.kind === 'corriente')?.id, note: 'Aportación plan de pensiones' } }); break;
    case 'set-balance': openMovementForm({ preset: { accountId: id, type: 'set' } }); break;
    case 'edit-mov': { const m = S.movements.find((x) => x.id === id); if (m) openMovementForm({ movement: m }); break; }
    case 'new-account': openAccountForm(); break;
    case 'edit-account': openAccountForm(acc(id)); break;
    case 'open-account': { const d = new Date(); accMonth = { y: d.getFullYear(), m: d.getMonth() }; accTab = null; }
      nav = { tab: 'accounts', accountId: id, back: nav.tab === 'accounts' ? nav.back : { ...nav } }; render(); window.scrollTo(0, 0); break;
    case 'go-accounts': nav = { tab: 'more', sub: 'accounts' }; render(); break;
    case 'am-prev': accMonth = accMonth.m === 0 ? { y: accMonth.y - 1, m: 11 } : { y: accMonth.y, m: accMonth.m - 1 }; render(); break;
    case 'am-next': accMonth = accMonth.m === 11 ? { y: accMonth.y + 1, m: 0 } : { y: accMonth.y, m: accMonth.m + 1 }; render(); break;
    case 'acc-tab': accTab = el.dataset.k; render(); break;
    case 'toggle-hide': hideAmounts = !hideAmounts; prefSet('mf-hide-amounts', hideAmounts); render(); break;
    case 'donut-zoom': openDonutZoom(el.dataset.src); break;
    case 'toggle-split': heroSplit = !heroSplit; prefSet('mf-hero-split', heroSplit); render(); break;
    case 'open-group': nav = { tab: 'home', group: el.dataset.g }; render(); window.scrollTo(0, 0); break;
    case 'group-add': {
      const g = HOME_GROUPS.find((x) => x.key === el.dataset.g); if (!g) break;
      if (g.key === 'cuentas') { openMovementForm({ preset: {} }); break; }
      if (g.key === 'depositos') { openAccountForm(null, { kind: 'deposito', available: false }); break; }
      const dest = accountsSorted().find((a) => g.kinds.includes(a.kind));
      const from = metasAccount() || accountsSorted().find((a) => a.kind === 'corriente');
      openMovementForm({ preset: { type: 'transfer', toAccountId: dest?.id, accountId: from?.id, note: g.key === 'pensiones' ? 'Aportación plan de pensiones' : 'Aportación' } });
      break;
    }
    case 'iv': invView = el.dataset.k; render(); break;
    case 'cv': cuentasView = el.dataset.k; render(); break;
    case 'analisis-open': nav = { tab: 'cuentas', sub: el.dataset.k }; render(); window.scrollTo(0, 0); break;
    case 'mt-prev': metasIdx = Math.max(0, (metasIdx ?? 0) - 1); render(); break;
    case 'mt-next': metasIdx = (metasIdx ?? 0) + 1; render(); break;
    case 'mc-toggle': { const k = el.dataset.k; if (metasUI.open.has(k)) metasUI.open.delete(k); else metasUI.open.add(k); render(); break; }
    case 'mc-more': metasUI.all.add(el.dataset.k); render(); break;
    case 'mt-hist': metasUI.hist = !metasUI.hist; render(); break;
    case 'mt-config': openMetasConfig(); break;
    case 'cuenta-evo': cuentaEvo = id; render(); break;
    case 'evo-range': evoRange = el.dataset.k; render(); break;
    case 'show-all-acc': nav = { ...nav, showAll: true }; render(); break;
    case 'fs-open': { const d = new Date(); flowSheet = { k: el.dataset.k, y: d.getFullYear(), m: d.getMonth() }; openFlowSheet(); break; }
    case 'fs-prev': flowSheet = flowSheet.m === 0 ? { ...flowSheet, y: flowSheet.y - 1, m: 11 } : { ...flowSheet, m: flowSheet.m - 1 }; openFlowSheet(); break;
    case 'fs-next': flowSheet = flowSheet.m === 11 ? { ...flowSheet, y: flowSheet.y + 1, m: 0 } : { ...flowSheet, m: flowSheet.m + 1 }; openFlowSheet(); break;
    case 'flow-period': flowPeriod = el.dataset.p; render(); break;
    case 'toggle-archived': showArchived = !showArchived; render(); break;
    case 'go-summary': nav = { tab: 'cuentas' }; render(); break;
    case 'go-recurring': nav = { tab: 'more', sub: 'recurring' }; render(); break;
    case 'all-movs': nav = { tab: 'more', sub: 'movements' }; render(); window.scrollTo(0, 0); break;
    case 'new-rec': openRecurringForm(); break;
    case 'edit-rec': openRecurringForm(S.recurring.find((x) => x.id === id)); break;
    case 'rec-confirm': { const r = S.recurring.find((x) => x.id === id); if (r) { confirmRecurring(r); toast(`${r.name} registrado`); } break; }
    case 'rec-edit-confirm': {
      const r = S.recurring.find((x) => x.id === id);
      if (r) openMovementForm({ fromRecurring: r, preset: { type: r.type, amount: r.amount, accountId: r.accountId, toAccountId: r.toAccountId, category: r.type === 'expense' ? normCat(r.category) : r.category, fixed: r.type === 'expense', note: r.name, date: r.nextDate } });
      break;
    }
    case 'rec-skip-all': if (confirm('¿Saltar todos los pendientes sin registrarlos?')) { pendingRecurring().forEach(advanceRecurring); toast('Saltados'); } break;
    case 'maturity': openMaturityForm(acc(id)); break;
    case 'month-prev': summaryMonth = summaryMonth.m === 0 ? { y: summaryMonth.y - 1, m: 11 } : { y: summaryMonth.y, m: summaryMonth.m - 1 }; render(); break;
    case 'month-next': summaryMonth = summaryMonth.m === 11 ? { y: summaryMonth.y + 1, m: 0 } : { y: summaryMonth.y, m: summaryMonth.m + 1 }; render(); break;
    case 'export': download(`mis-finanzas-${today()}.json`, JSON.stringify(store.exportData(), null, 2), 'application/json'); break;
    case 'export-csv': exportCSV(); break;
    case 'import': $('#import-file').click(); break;
    case 'migrate-local':
      if (confirm('¿Subir a la nube los datos que tenías en modo local en este navegador? Se añadirán a los actuales.')) {
        await store.importData(store.readLocalData(), { replace: false }); toast('Datos subidos');
      }
      break;
    case 'logout': if (confirm('¿Cerrar sesión?')) store.signOut(); break;
  }
});

document.addEventListener('change', async (e) => {
  if (e.target.id !== 'import-file') return;
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.accounts) || !Array.isArray(data.movements)) throw new Error('formato');
    if (!confirm(`Se reemplazarán TODOS tus datos actuales por la copia (${data.accounts.length} cuentas, ${data.movements.length} movimientos). ¿Continuar?`)) return;
    await store.importData(data, { replace: true }); toast('Copia restaurada');
  } catch { alert('El archivo no es una copia válida de Mis Finanzas.'); }
});

// ═════════════════════════ Login (modo nube) ═════════════════════════
const AUTH_ERRORS = {
  'auth/invalid-credential': 'Email o contraseña incorrectos.', 'auth/wrong-password': 'Contraseña incorrecta.',
  'auth/user-not-found': 'No existe una cuenta con ese email.', 'auth/email-already-in-use': 'Ya existe una cuenta con ese email.',
  'auth/weak-password': 'La contraseña debe tener al menos 6 caracteres.', 'auth/invalid-email': 'Email no válido.',
  'auth/too-many-requests': 'Demasiados intentos. Espera un poco.', 'auth/network-request-failed': 'Sin conexión.',
  'auth/operation-not-allowed': 'Activa "Correo electrónico/contraseña" en Firebase → Authentication.',
};
function viewLogin() {
  $('#tabbar').hidden = true; $('#title').textContent = 'Mis Finanzas';
  $('#view').innerHTML = `<div class="login card"><div class="logo">💶</div><p>Inicia sesión para sincronizar tus datos entre dispositivos.</p>
    <form id="f-login"><label><span>Email</span><input type="email" name="email" autocomplete="username" required></label>
    <label><span>Contraseña</span><input type="password" name="pw" autocomplete="current-password" required minlength="6"></label>
    <p class="err" hidden></p><button class="btn block">Entrar</button></form>
    <div class="btn-row" style="justify-content:space-between;margin-top:12px"><button class="link" id="b-signup">Crear cuenta</button><button class="link" id="b-reset">He olvidado la contraseña</button></div></div>`;
  const f = $('#f-login'), err = $('.err', f);
  const fail = (e) => { err.textContent = AUTH_ERRORS[e.code] || e.message; err.hidden = false; };
  f.addEventListener('submit', (e) => { e.preventDefault(); err.hidden = true; store.signIn(f.email.value.trim(), f.pw.value).catch(fail); });
  $('#b-signup').addEventListener('click', () => { if (!f.reportValidity()) return; store.signUp(f.email.value.trim(), f.pw.value).catch(fail); });
  $('#b-reset').addEventListener('click', () => {
    if (!f.email.value) { fail({ message: 'Escribe tu email arriba.' }); return; }
    store.resetPassword(f.email.value.trim()).then(() => toast('Te he enviado un email')).catch(fail);
  });
}

// ═════════════════════════ Arranque ═════════════════════════
let loggedIn = false;
store.onChange((s) => { S = s; if (loggedIn) render(); });
store.onError((e) => { console.error(e); toast('Error al guardar: ' + (e.code || e.message)); });

function updateOnline() {
  const el = $('#sync'); el.hidden = navigator.onLine; el.textContent = 'Sin conexión: se sincronizará luego';
}
window.addEventListener('online', updateOnline); window.addEventListener('offline', updateOnline);

store.init((user) => {
  loggedIn = !!user;
  if (!user) { viewLogin(); return; }
  $('#tabbar').hidden = false; updateOnline(); render();
}).catch((e) => {
  console.error(e);
  $('#view').innerHTML = `<div class="card empty"><p>No se pudo cargar Firebase. Comprueba tu conexión o la configuración en <code>firebase-config.js</code>.</p><p class="err">${esc(e.message)}</p></div>`;
});

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
