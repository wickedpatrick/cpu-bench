// Karty graficzne i AI: wczytuje data/gpus.json, renderuje filtry i tabelę.
// Stan w URL hash (zawsze z v=gpu), tak jak w widoku procesorów.

import { badge, kindText } from './power.js';
import { esc, fmtNum, scoreCell } from './ui.js';

const $ = (sel, el = document) => el.querySelector(sel);

const state = {
  data: null,
  brands: new Set(),
  segments: new Set(),
  gfx: 'sn',
  ai: 'llm_tg',
  sortKey: 'gfx',
  sortDir: 'desc',
  query: '',
  showMissing: false,
  expanded: new Set(),
};

const GFX = ['sn', 'ts'];
const AI = ['llm_tg', 'llm_pp', 'mlperf'];
const BENCH_COLS = ['gfx', 'ai'];

const COLUMNS = [
  { key: 'rank', label: '#', sortable: false },
  { key: 'name', label: 'Karta / GPU', type: 'text' },
  { key: 'segment', label: 'Rodzaj', type: 'text' },
  { key: 'released', label: 'Premiera', type: 'text' },
  { key: 'memory', label: 'Pamięć', type: 'num', num: true },
  { key: 'power', label: 'Moc', type: 'num', num: true },
  { key: 'price', label: 'Cena', type: 'num', num: true },
  { key: 'gfx', label: 'Grafika', type: 'num', num: true },
  { key: 'ai', label: 'AI', type: 'num', num: true },
];

const metricFor = (key) => (key === 'gfx' ? state.gfx : key === 'ai' ? state.ai : null);
const barKey = () => (BENCH_COLS.includes(state.sortKey) ? state.sortKey : 'gfx');
const metricDef = (id) => state.data.metrics.find((m) => m.id === id);
const brandDef = (id) => state.data.brands.find((b) => b.id === id);
const segmentDef = (id) => state.data.segments.find((s) => s.id === id);
const brandColor = (id) => brandDef(id)?.color ?? 'var(--accent)';

function value(g, key) {
  switch (key) {
    case 'name': return g.name.toLowerCase();
    case 'segment': return g.segment;
    case 'released': return g.released ?? '';
    case 'memory': return g.memory?.gb ?? null;
    case 'power': return g.powerW ?? null;
    case 'price': return g.msrpUSD ?? null;
    default: return BENCH_COLS.includes(key) ? (g.bench?.[metricFor(key)] ?? null) : null;
  }
}

// Apple: zakres RAM-u (wspólnego z GPU), np. „48–128 GB”; karty: pojemność i typ.
function memoryGB(m) {
  if (!m.gb) return '?';
  if (m.gbMin && m.gbMin !== m.gb) return `${m.gbMin}–${m.gb} GB`;
  return `${m.gbMin === undefined || m.gbMin ? '' : 'do '}${m.gb} GB`;
}

function memoryText(g) {
  const m = g.memory ?? {};
  if (g.brand === 'apple') return `${memoryGB(m)}${m.bwGBs ? ` · ${fmtNum(m.bwGBs)} GB/s` : ''}`;
  return m.gb ? `${m.gb} GB ${m.type ?? ''}` : '—';
}

// ---------- URL state ----------
function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  const all = (key, defs) => {
    const raw = p.get(key);
    if (raw == null) return new Set(defs.map((d) => d.id));
    return new Set(raw.split(',').filter((id) => defs.some((d) => d.id === id)));
  };
  state.brands = all('b', state.data.brands);
  state.segments = all('s', state.data.segments);
  state.gfx = GFX.includes(p.get('gfx')) ? p.get('gfx') : 'sn';
  state.ai = AI.includes(p.get('ai')) ? p.get('ai') : 'llm_tg';
  const [k, d] = (p.get('sort') ?? '').split(':');
  if (COLUMNS.some((c) => c.key === k && c.sortable !== false)) {
    state.sortKey = k;
    state.sortDir = d === 'asc' ? 'asc' : 'desc';
  } else {
    state.sortKey = 'gfx';
    state.sortDir = 'desc';
  }
  state.query = p.get('q') ?? '';
  state.showMissing = p.get('missing') === '1';
}

function writeHash() {
  const p = new URLSearchParams();
  const d = state.data;
  p.set('v', 'gpu');
  if (state.brands.size !== d.brands.length) p.set('b', [...state.brands].join(','));
  if (state.segments.size !== d.segments.length) p.set('s', [...state.segments].join(','));
  if (state.gfx !== 'sn') p.set('gfx', state.gfx);
  if (state.ai !== 'llm_tg') p.set('ai', state.ai);
  if (!(state.sortKey === 'gfx' && state.sortDir === 'desc')) p.set('sort', `${state.sortKey}:${state.sortDir}`);
  if (state.query) p.set('q', state.query);
  if (state.showMissing) p.set('missing', '1');
  history.replaceState(null, '', `#${p.toString().replace(/%2C/gi, ',')}`);
}

// ---------- Filtering & sorting ----------
const terms = () => state.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
const haystack = (g) => `${g.name} ${g.vendor} ${g.arch ?? ''}`.toLowerCase();
const matches = (hay, ts) => ts.every((t) => hay.includes(t));

// Maki, dzięki którym GPU Apple pasuje do zapytania (np. „macbook air”).
function matchedDevices(g) {
  const ts = terms();
  const hay = haystack(g);
  if (!ts.length || matches(hay, ts)) return [];
  return (g.devices ?? []).filter((d) => matches(`${hay} ${d.toLowerCase()}`, ts));
}

function filtered() {
  const ts = terms();
  return state.data.gpus.filter((g) => {
    if (!state.brands.has(g.brand)) return false;
    if (!state.segments.has(g.segment)) return false;
    // Bez wyniku = brak obu pokazywanych liczb (grafiki i AI). Np. H100 nie ma grafiki, ale ma AI.
    if (!state.showMissing && g.bench?.[state.gfx] == null && g.bench?.[state.ai] == null) return false;
    if (ts.length && !matches(haystack(g), ts) && !matchedDevices(g).length) return false;
    return true;
  });
}

function sorted(rows) {
  const k = state.sortKey;
  const dir = state.sortDir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const va = value(a, k);
    const vb = value(b, k);
    if (va == null && vb == null) return 0;
    if (va == null) return 1;
    if (vb == null) return -1;
    if (typeof va === 'string') return va.localeCompare(vb) * dir;
    return (va - vb) * dir;
  });
}

// ---------- Controls ----------
function renderChips() {
  const counts = (field) => state.data.gpus.reduce((acc, g) => ((acc[g[field]] = (acc[g[field]] ?? 0) + 1), acc), {});
  const build = (container, defs, set, cnt, withDot) => {
    container.replaceChildren(
      ...defs.map((d) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip';
        b.setAttribute('aria-pressed', set.has(d.id));
        if (withDot) b.style.setProperty('--c', d.color);
        b.innerHTML = `${withDot ? '<span class="dot"></span>' : ''}${d.label} <span class="n">${cnt[d.id] ?? 0}</span>`;
        b.title = 'Klik: włącz/wyłącz · Alt+klik: tylko to';
        b.addEventListener('click', (e) => {
          if (e.altKey || e.metaKey) {
            set.clear();
            set.add(d.id);
          } else if (set.has(d.id)) set.delete(d.id);
          else set.add(d.id);
          update();
        });
        return b;
      }),
    );
  };
  build($('#gBrandChips'), state.data.brands, state.brands, counts('brand'), true);
  build($('#gSegmentChips'), state.data.segments, state.segments, counts('segment'), false);
}

function syncControls() {
  $('#gGfx').value = state.gfx;
  $('#gAi').value = state.ai;
  $('#gSearch').value = state.query;
  $('#gShowMissing').checked = state.showMissing;
}

function setupControls() {
  const option = (id) => Object.assign(document.createElement('option'), { value: id, textContent: metricDef(id).label.replace(/^AI · /, '') });
  const gfx = $('#gGfx');
  const ai = $('#gAi');
  gfx.replaceChildren(...GFX.map(option));
  ai.replaceChildren(...AI.map(option));
  gfx.addEventListener('change', () => ((state.gfx = gfx.value), update()));
  ai.addEventListener('change', () => ((state.ai = ai.value), update()));
  const search = $('#gSearch');
  search.addEventListener('input', () => ((state.query = search.value), update()));
  const miss = $('#gShowMissing');
  miss.addEventListener('change', () => ((state.showMissing = miss.checked), update()));
}

// ---------- Table ----------
function renderTable(rows) {
  const bar = barKey();
  const tr = document.createElement('tr');
  for (const col of COLUMNS) {
    const th = document.createElement('th');
    th.textContent = col.label;
    if (col.num && !BENCH_COLS.includes(col.key)) th.classList.add('num');
    if (BENCH_COLS.includes(col.key)) th.title = metricDef(metricFor(col.key)).label;
    if (col.sortable !== false) {
      th.tabIndex = 0;
      if (state.sortKey === col.key) {
        th.setAttribute('aria-sort', state.sortDir === 'asc' ? 'ascending' : 'descending');
        th.classList.add('active');
      }
      const onSort = () => {
        if (state.sortKey === col.key) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
        else {
          state.sortKey = col.key;
          state.sortDir = col.type === 'text' && col.key !== 'released' ? 'asc' : 'desc';
        }
        update();
      };
      th.addEventListener('click', onSort);
      th.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSort()));
    }
    tr.appendChild(th);
  }
  $('#gTable thead').replaceChildren(tr);

  const maxes = Object.fromEntries(
    BENCH_COLS.map((k) => [k, Math.max(1, ...rows.map((r) => r.bench?.[metricFor(k)] ?? 0))]),
  );
  const frag = document.createDocumentFragment();
  rows.forEach((g, i) => {
    const row = document.createElement('tr');
    row.className = 'main';
    const color = brandColor(g.brand);
    const ranked = g.bench?.[metricFor(bar)] != null;
    const devices = matchedDevices(g).join(', ');
    const cells = {
      rank: `<td class="rank">${ranked ? i + 1 : ''}</td>`,
      name: `<td class="name"><span class="brand-dot" style="background:${color}"></span>${esc(g.name)}${devices ? `<div class="dev">${esc(devices)}</div>` : ''}</td>`,
      segment: `<td><span class="seg">${esc(segmentDef(g.segment)?.label ?? g.segment)}</span></td>`,
      released: `<td class="muted">${esc(g.released ?? '—')}</td>`,
      memory: `<td class="num muted">${esc(memoryText(g))}</td>`,
      power: `<td class="num">${badge(g.powerW, g.powerKind, 'gpu')}</td>`,
      price: `<td class="num muted">${g.msrpUSD ? `$${fmtNum(g.msrpUSD)}` : '—'}</td>`,
      gfx: scoreCell(g.bench?.[state.gfx], maxes.gfx, bar === 'gfx'),
      ai: scoreCell(g.bench?.[state.ai], maxes.ai, bar === 'ai'),
    };
    row.innerHTML = COLUMNS.map((c) => cells[c.key]).join('');
    row.addEventListener('click', () => {
      state.expanded.has(g.id) ? state.expanded.delete(g.id) : state.expanded.add(g.id);
      renderTable(rows);
    });
    frag.appendChild(row);
    if (state.expanded.has(g.id)) frag.appendChild(detailRow(g));
  });
  $('#gTable tbody').replaceChildren(frag);
  $('#gCount').textContent = `${rows.length} z ${state.data.gpus.length} · klik w wiersz = szczegóły`;
}

function detailRow(g) {
  const tr = document.createElement('tr');
  tr.className = 'detail';
  const m = g.memory ?? {};
  const benches = state.data.metrics
    .map((x) => `<div><dt>${esc(x.label)}</dt><dd>${fmtNum(g.bench?.[x.id])}</dd></div>`)
    .join('');
  const src = (g.sources ?? []).map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(decodeURI(u))}</a>`).join('<br>');
  tr.innerHTML = `<td colspan="${COLUMNS.length}">
    <dl class="detail-grid">
      <div><dt>Producent</dt><dd>${esc(g.vendor)}</dd></div>
      <div><dt>Architektura</dt><dd>${esc(g.arch ?? '—')}</dd></div>
      <div><dt>Pamięć</dt><dd>${esc(
        [
          m.shared ? `${memoryGB(m)} wspólnej z CPU${m.type && m.type !== 'wspólna' ? ` (${m.type})` : ''}` : `${m.gb ?? '?'} GB ${m.type ?? ''}`,
          m.busBits ? `szyna ${m.busBits} bit` : null,
          m.bwGBs ? `${fmtNum(m.bwGBs)} GB/s` : null,
        ].filter(Boolean).join(', '),
      )}</dd></div>
      <div><dt>Moc</dt><dd>${g.powerW ? `${badge(g.powerW, g.powerKind, 'gpu')}<br><span class="hint">${kindText(g.powerKind)}</span>` : '—'}</dd></div>
      <div><dt>Cena premierowa</dt><dd>${g.msrpUSD ? `$${fmtNum(g.msrpUSD)}` : '—'}</dd></div>
      ${g.devices ? `<div><dt>Komputery</dt><dd>${esc(g.devices.join(', '))}</dd></div>` : ''}
      ${benches}
    </dl>
    ${g.notes ? `<div class="notes">${esc(g.notes)}</div>` : ''}
    ${src ? `<div class="src">Źródła:<br>${src}</div>` : ''}
  </td>`;
  return tr;
}

function update(syncHash = true) {
  if (syncHash) writeHash();
  renderChips();
  renderTable(sorted(filtered()));
}

// ---------- API dla app.js ----------
let ready = null;

async function load() {
  const res = await fetch('data/gpus.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  state.data = await res.json();
  setupControls();
}

// Pokaż widok kart (wołane przy wejściu na #v=gpu i przy każdej zmianie hasha w tym widoku).
export async function showGpu() {
  try {
    ready ??= load();
    await ready;
  } catch (err) {
    ready = null;
    $('#gTable tbody').innerHTML = `<tr><td>Nie udało się wczytać <code>data/gpus.json</code> (${esc(err.message)}).</td></tr>`;
    return null;
  }
  readHash();
  syncControls();
  update(false);
  return state.data;
}
