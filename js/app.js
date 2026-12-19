// CPU Bench: wczytuje data/cpus.json i renderuje filtry i tabelę.
// Bez zależności. Stan filtrów trzymany w URL hash, żeby dało się podlinkować widok.

import { renderCompare, MAX_COMPARE } from './compare.js';
import { powerBadge, powerText } from './power.js';
import { scoreCell } from './ui.js';
import { showGpu } from './gpu.js';

const $ = (sel, el = document) => el.querySelector(sel);

const state = {
  data: null,
  brands: new Set(),
  segments: new Set(),
  cpuBench: 'gb6',
  gpuBench: 'gpu_wlx',
  sortKey: 'multi',
  sortDir: 'desc',
  query: '',
  showMissing: false,
  expanded: new Set(),
  compare: [], // id procesorów w porównaniu, w kolejności dodania
  profile: 'universal',
};

// Kolumny Single / Multi / GPU pokazują benchmark wybrany u góry strony.
const CPU_BENCH = {
  gb6: { label: 'Geekbench 6', single: 'gb6_single', multi: 'gb6_multi' },
  cb2024: { label: 'Cinebench 2024', single: 'cb2024_single', multi: 'cb2024_multi' },
};
const GPU_BENCH = ['gpu_wlx', 'gpu_gb6'];
const BENCH_COLS = ['single', 'multi', 'gpu'];

function metricFor(key) {
  if (key === 'gpu') return state.gpuBench;
  return CPU_BENCH[state.cpuBench][key] ?? null;
}
// Mocniejszy pasek jest w kolumnie, po której sortujemy (albo w Multi).
const barKey = () => (BENCH_COLS.includes(state.sortKey) ? state.sortKey : 'multi');
const barMetric = () => metricFor(barKey());

const COLUMNS = [
  { key: 'pick', label: '', sortable: false },
  { key: 'rank', label: '#', sortable: false },
  { key: 'name', label: 'Procesor', type: 'text' },
  { key: 'segment', label: 'Segment', type: 'text' },
  { key: 'released', label: 'Premiera', type: 'text' },
  { key: 'cores', label: 'Rdzenie', type: 'num', num: true },
  { key: 'power', label: 'Moc maks.', type: 'num', num: true },
  { key: 'single', label: 'Single', type: 'num', num: true },
  { key: 'multi', label: 'Multi', type: 'num', num: true },
  { key: 'gpu', label: 'GPU', type: 'num', num: true },
];

const visibleColumns = () => COLUMNS;

const fmt = new Intl.NumberFormat('pl-PL');
const fmtNum = (v) => (v == null ? '—' : fmt.format(v));
const metricDef = (id) => state.data.metrics.find((m) => m.id === id);
const brandDef = (id) => state.data.brands.find((b) => b.id === id);
const segmentDef = (id) => state.data.segments.find((s) => s.id === id);
const brandColor = (id) => brandDef(id)?.color ?? 'var(--accent)';

function value(cpu, key) {
  switch (key) {
    case 'name': return cpu.name.toLowerCase();
    case 'segment': return cpu.segment;
    case 'released': return cpu.released ?? '';
    case 'cores': return cpu.cores?.total ?? null;
    case 'power': return cpu.maxPowerW ?? null;
    default: return BENCH_COLS.includes(key) ? (cpu.bench?.[metricFor(key)] ?? null) : null;
  }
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
  state.cpuBench = CPU_BENCH[p.get('cpu')] ? p.get('cpu') : 'gb6';
  state.gpuBench = GPU_BENCH.includes(p.get('gpu')) ? p.get('gpu') : 'gpu_wlx';
  // Stare linki: m=<metryka> wybierało benchmark i kolumnę z paskiem.
  const legacy = p.get('m');
  let legacySort = null;
  if (GPU_BENCH.includes(legacy)) [state.gpuBench, legacySort] = [legacy, 'gpu'];
  for (const [id, b] of Object.entries(CPU_BENCH)) {
    if (legacy === b.single || legacy === b.multi) [state.cpuBench, legacySort] = [id, legacy === b.single ? 'single' : 'multi'];
  }
  const sort = p.get('sort');
  if (sort) {
    const [k, d] = sort.split(':');
    if (COLUMNS.some((c) => c.key === k && c.sortable !== false)) {
      state.sortKey = k;
      state.sortDir = d === 'asc' ? 'asc' : 'desc';
    }
  } else {
    state.sortKey = legacySort ?? 'multi';
    state.sortDir = 'desc';
  }
  state.query = p.get('q') ?? '';
  state.showMissing = p.get('missing') === '1';
  const ids = new Set(state.data.cpus.map((c) => c.id));
  state.compare = (p.get('c') ?? '').split(',').filter((id) => ids.has(id)).slice(0, MAX_COMPARE);
  const prof = p.get('p');
  state.profile = state.data.profiles.some((x) => x.id === prof) ? prof : state.data.profiles[0].id;
}

function writeHash() {
  const p = new URLSearchParams();
  const d = state.data;
  if (state.brands.size !== d.brands.length) p.set('b', [...state.brands].join(','));
  if (state.segments.size !== d.segments.length) p.set('s', [...state.segments].join(','));
  if (state.cpuBench !== 'gb6') p.set('cpu', state.cpuBench);
  if (state.gpuBench !== 'gpu_wlx') p.set('gpu', state.gpuBench);
  if (!(state.sortKey === 'multi' && state.sortDir === 'desc')) p.set('sort', `${state.sortKey}:${state.sortDir}`);
  if (state.query) p.set('q', state.query);
  if (state.showMissing) p.set('missing', '1');
  if (state.compare.length) p.set('c', state.compare.join(','));
  if (state.profile !== d.profiles[0].id) p.set('p', state.profile);
  const h = p.toString().replace(/%2C/gi, ',');
  history.replaceState(null, '', h ? `#${h}` : location.pathname + location.search);
}

// ---------- Filtering & sorting ----------
const terms = () => state.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
const haystack = (c) => `${c.name} ${c.vendor} ${c.family} ${c.gpu ?? ''}`.toLowerCase();
const matches = (hay, ts) => ts.every((t) => hay.includes(t));

// Urządzenia, dzięki którym procesor pasuje do zapytania (puste, gdy pasuje sama nazwa).
// Wszystkie słowa muszą pasować do jednego urządzenia, żeby „ipad pro” nie łapało „iPad Air” + „MacBook Pro”.
function matchedDevices(c) {
  const ts = terms();
  const hay = haystack(c);
  if (!ts.length || matches(hay, ts)) return [];
  return (c.devices ?? []).filter((d) => matches(`${hay} ${d.toLowerCase()}`, ts));
}

function filtered() {
  const ts = terms();
  return state.data.cpus.filter((c) => {
    if (!state.brands.has(c.brand)) return false;
    if (!state.segments.has(c.segment)) return false;
    if (!state.showMissing && c.bench?.[barMetric()] == null) return false;
    if (ts.length && !matches(haystack(c), ts) && !matchedDevices(c).length) return false;
    return true;
  });
}

function sorted(rows) {
  const k = state.sortKey;
  const dir = state.sortDir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const va = value(a, k);
    const vb = value(b, k);
    // Brak wartości zawsze na dole, niezależnie od kierunku.
    if (va == null && vb == null) return 0;
    if (va == null) return 1;
    if (vb == null) return -1;
    if (typeof va === 'string') return va.localeCompare(vb) * dir;
    return (va - vb) * dir;
  });
}

// ---------- Controls ----------
function renderChips() {
  const counts = (field) => state.data.cpus.reduce((acc, c) => ((acc[c[field]] = (acc[c[field]] ?? 0) + 1), acc), {});
  const bc = counts('brand');
  const sc = counts('segment');

  const build = (container, defs, set, cnt, withDot) => {
    container.replaceChildren(
      ...defs.map((d) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip';
        b.setAttribute('aria-pressed', set.has(d.id));
        if (withDot) b.style.setProperty('--c', d.color);
        b.innerHTML = `${withDot ? '<span class="dot"></span>' : ''}${d.label} <span class="n">${cnt[d.id] ?? 0}</span>`;
        b.title = d.description ?? 'Klik: włącz/wyłącz · Alt+klik: tylko to';
        b.addEventListener('click', (e) => {
          if (e.altKey || e.metaKey) {
            set.clear();
            set.add(d.id);
          } else if (set.has(d.id)) {
            set.delete(d.id);
          } else {
            set.add(d.id);
          }
          update();
        });
        return b;
      }),
    );
  };
  build($('#brandChips'), state.data.brands, state.brands, bc, true);
  build($('#segmentChips'), state.data.segments, state.segments, sc, false);
}

function setupControls() {
  const option = (value, text) => Object.assign(document.createElement('option'), { value, textContent: text });
  const cpuSel = $('#cpuBench');
  cpuSel.replaceChildren(...Object.entries(CPU_BENCH).map(([id, b]) => option(id, b.label)));
  const gpuSel = $('#gpuBench');
  gpuSel.replaceChildren(...GPU_BENCH.map((id) => option(id, metricDef(id).label.replace(/^GPU · /, ''))));
  cpuSel.value = state.cpuBench;
  gpuSel.value = state.gpuBench;
  cpuSel.addEventListener('change', () => {
    state.cpuBench = cpuSel.value;
    update();
  });
  gpuSel.addEventListener('change', () => {
    state.gpuBench = gpuSel.value;
    update();
  });

  const search = $('#search');
  search.value = state.query;
  search.addEventListener('input', () => {
    state.query = search.value;
    update();
  });

  const miss = $('#showMissing');
  miss.checked = state.showMissing;
  miss.addEventListener('change', () => {
    state.showMissing = miss.checked;
    update();
  });
}

function syncCpuControls() {
  $('#cpuBench').value = state.cpuBench;
  $('#gpuBench').value = state.gpuBench;
  $('#search').value = state.query;
  $('#showMissing').checked = state.showMissing;
}

// ---------- Table ----------
function renderTable(rows) {
  const bar = barKey();
  const thead = $('#table thead');
  const tr = document.createElement('tr');
  const cols = visibleColumns();
  for (const col of cols) {
    const th = document.createElement('th');
    th.textContent = col.label;
    if (col.num && !BENCH_COLS.includes(col.key)) th.classList.add('num');
    if (BENCH_COLS.includes(col.key)) th.title = metricDef(metricFor(col.key)).label;
    if (col.sortable !== false) {
      th.tabIndex = 0;
      const active = state.sortKey === col.key;
      if (active) {
        th.setAttribute('aria-sort', state.sortDir === 'asc' ? 'ascending' : 'descending');
        th.classList.add('active');
      }
      const onSort = () => {
        const key = col.key;
        if (state.sortKey === key) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
        else {
          state.sortKey = key;
          state.sortDir = col.type === 'text' && key !== 'released' ? 'asc' : 'desc';
        }
        update();
      };
      th.addEventListener('click', onSort);
      th.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSort()));
    }
    tr.appendChild(th);
  }
  thead.replaceChildren(tr);

  // Pasek w tle liczby: długość względem najlepszego wyniku w kolumnie (wśród widocznych wierszy).
  const maxes = Object.fromEntries(
    BENCH_COLS.map((k) => [k, Math.max(1, ...rows.map((r) => r.bench?.[metricFor(k)] ?? 0))]),
  );
  const tbody = $('#table tbody');
  const frag = document.createDocumentFragment();

  rows.forEach((c, i) => {
    const row = document.createElement('tr');
    row.className = 'main';
    row.dataset.id = c.id;
    const v = c.bench?.[barMetric()];
    const color = brandColor(c.brand);
    const cores = c.cores
      ? `${c.cores.total}${c.cores.threads && c.cores.threads !== c.cores.total ? ` / ${c.cores.threads}T` : ''}`
      : '—';
    const devices = matchedDevices(c).join(', ');
    const picked = state.compare.includes(c.id);
    const full = state.compare.length >= MAX_COMPARE;
    const cells = {
      pick: `<td class="pick"><input type="checkbox" aria-label="Porównaj ${esc(c.name)}" ${picked ? 'checked' : ''} ${!picked && full ? 'disabled title="Maksymalnie 4 procesory"' : ''}></td>`,
      rank: `<td class="rank">${v == null ? '' : i + 1}</td>`,
      name: `<td class="name"><span class="brand-dot" style="background:${color}"></span>${esc(c.name)}${devices ? `<div class="dev">${esc(devices)}</div>` : ''}</td>`,
      segment: `<td><span class="seg">${esc(segmentDef(c.segment)?.label ?? c.segment)}</span></td>`,
      released: `<td class="muted">${esc(c.released ?? '—')}</td>`,
      cores: `<td class="num muted">${cores}</td>`,
      power: `<td class="num">${powerBadge(c)}</td>`,
      ...Object.fromEntries(
        BENCH_COLS.map((k) => [k, scoreCell(c.bench?.[metricFor(k)], maxes[k], k === bar)]),
      ),
    };
    row.innerHTML = cols.map((col) => cells[col.key] ?? `<td class="num">${fmtNum(value(c, col.key))}</td>`).join('');
    if (picked) row.classList.add('picked');
    const box = row.querySelector('.pick input');
    box.addEventListener('click', (e) => e.stopPropagation());
    box.addEventListener('change', () => togglePick(c.id));
    row.querySelector('td.pick').addEventListener('click', (e) => {
      e.stopPropagation();
      if (e.target === e.currentTarget && !box.disabled) togglePick(c.id);
    });
    row.addEventListener('click', () => {
      state.expanded.has(c.id) ? state.expanded.delete(c.id) : state.expanded.add(c.id);
      renderTable(rows);
    });
    frag.appendChild(row);
    if (state.expanded.has(c.id)) frag.appendChild(detailRow(c));
  });
  tbody.replaceChildren(frag);

  const total = state.data.cpus.length;
  $('#count').textContent = `${rows.length} z ${total} procesorów · klik w wiersz = szczegóły · pole po lewej = porównanie`;
}

function detailRow(c) {
  const tr = document.createElement('tr');
  tr.className = 'detail';
  const cores = c.cores
    ? `${c.cores.total} (${c.cores.p ?? '?'}P + ${c.cores.e ?? '?'}E)${c.cores.threads ? `, ${c.cores.threads} wątków` : ''}`
    : '—';
  const benches = state.data.metrics
    .map((m) => `<div><dt>${esc(m.label)}</dt><dd>${fmtNum(c.bench?.[m.id])}</dd></div>`)
    .join('');
  const src = (c.sources ?? []).map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(u)}</a>`).join('<br>');
  tr.innerHTML = `<td colspan="${visibleColumns().length}">
    <dl class="detail-grid">
      <div><dt>Producent</dt><dd>${esc(c.vendor)}</dd></div>
      <div><dt>Rodzina</dt><dd>${esc(c.family ?? '—')}</dd></div>
      <div><dt>Proces</dt><dd>${esc(c.process ?? '—')}</dd></div>
      <div><dt>Rdzenie</dt><dd>${cores}</dd></div>
      <div><dt>Maks. zegar</dt><dd>${c.maxClockGHz ? `${c.maxClockGHz} GHz` : '—'}</dd></div>
      <div><dt>Moc bazowa (TDP)</dt><dd>${c.tdpW ? `${c.tdpW} W` : '—'}</dd></div>
      <div><dt>Moc maksymalna</dt><dd>${powerText(c)}</dd></div>
      <div><dt>GPU</dt><dd>${esc(c.gpu ?? '—')}</dd></div>
      ${c.devices ? `<div><dt>Urządzenia</dt><dd>${esc(c.devices.join(', '))}</dd></div>` : ''}
      ${benches}
    </dl>
    ${c.notes ? `<div class="notes">${esc(c.notes)}</div>` : ''}
    ${src ? `<div class="src">Źródła:<br>${src}</div>` : ''}
  </td>`;
  return tr;
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
}

// ---------- Porównanie ----------
function togglePick(id) {
  const i = state.compare.indexOf(id);
  if (i >= 0) state.compare.splice(i, 1);
  else if (state.compare.length < MAX_COMPARE) state.compare.push(id);
  update();
}

function renderComparison() {
  const byId = new Map(state.data.cpus.map((c) => [c.id, c]));
  const cpus = state.compare.map((id) => byId.get(id)).filter(Boolean);
  renderCompare($('#compare'), cpus, {
    data: state.data,
    profileId: state.profile,
    brandColor,
    segmentLabel: (id) => segmentDef(id)?.label ?? id,
    onRemove: (id) => togglePick(id),
    onClear: () => {
      state.compare = [];
      update();
    },
    onProfile: (id) => {
      state.profile = id;
      update();
    },
  });

  // Pasek na dole ekranu, gdy sekcja porównania jest poza widokiem.
  const bar = $('#cmpBar');
  if (!cpus.length) {
    bar.hidden = true;
    return;
  }
  bar.hidden = false;
  bar.innerHTML = `<span class="cmp-bar-names">${cpus
    .map((c) => `<span><span class="brand-dot" style="background:${brandColor(c.brand)}"></span>${esc(c.name)}</span>`)
    .join('')}</span>
    <button type="button" class="btn" ${cpus.length < 2 ? 'disabled' : ''}>${cpus.length < 2 ? 'Wybierz jeszcze 1–3' : `Porównaj (${cpus.length})`}</button>`;
  bar.querySelector('button').addEventListener('click', () => $('#compare').scrollIntoView({ behavior: 'smooth', block: 'start' }));
}

const compareObserver = new IntersectionObserver(([e]) => document.body.classList.toggle('cmp-visible', e.isIntersecting));

// ---------- Motyw ----------
function setupTheme() {
  const buttons = document.querySelectorAll('[data-theme-set]');
  const apply = (t) => {
    if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
    else delete document.documentElement.dataset.theme;
    buttons.forEach((b) => b.setAttribute('aria-pressed', b.dataset.themeSet === t));
  };
  let current = 'auto';
  try {
    current = localStorage.getItem('theme') ?? 'auto';
  } catch {}
  apply(current);
  buttons.forEach((b) =>
    b.addEventListener('click', () => {
      const t = b.dataset.themeSet;
      try {
        t === 'auto' ? localStorage.removeItem('theme') : localStorage.setItem('theme', t);
      } catch {}
      apply(t);
    }),
  );
}

// ---------- Main ----------
function update(syncHash = true) {
  if (syncHash) writeHash();
  renderChips();
  const rows = sorted(filtered());
  renderTable(rows);
  renderComparison();
}

async function main() {
  setupTheme();
  try {
    const res = await fetch('data/cpus.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.data = await res.json();
  } catch (err) {
    $('main').innerHTML = `<div class="card error">Nie udało się wczytać <code>data/cpus.json</code> (${esc(err.message)}).<br>
      Otwórz stronę przez serwer HTTP, np. <code>python3 -m http.server 8000</code> w katalogu repo.</div>`;
    return;
  }
  readHash();
  setupControls();
  compareObserver.observe($('#compare'));
  setupTabs();
  window.addEventListener('hashchange', route);
  route();
}

// ---------- Widoki: procesory / karty graficzne ----------
const isGpu = () => new URLSearchParams(location.hash.slice(1)).get('v') === 'gpu';
const lastHash = { cpu: '#', gpu: '#v=gpu' };

function setupTabs() {
  document.querySelectorAll('.tabs a').forEach((a) =>
    a.addEventListener('click', (e) => {
      e.preventDefault();
      const target = a.dataset.view;
      const current = isGpu() ? 'gpu' : 'cpu';
      if (target === current) return;
      // Zapamiętaj filtry bieżącego widoku, żeby powrót na zakładkę ich nie gubił.
      lastHash[current] = location.hash || '#';
      location.hash = lastHash[target];
    }),
  );
}

async function route() {
  const gpu = isGpu();
  $('#cpuView').hidden = gpu;
  $('#gpuView').hidden = !gpu;
  document.body.classList.toggle('view-gpu', gpu);
  document.querySelectorAll('.tabs a').forEach((a) => a.setAttribute('aria-current', a.dataset.view === (gpu ? 'gpu' : 'cpu') ? 'page' : 'false'));
  $('#vs').textContent = gpu ? 'NVIDIA · AMD · Apple · serwerownia' : 'Apple · Intel · AMD · Snapdragon · Android';
  $('#sub').textContent = gpu
    ? 'Karty od GTX 660 i HD 7870 (2012) do RTX 5090, GPU Apple od M1 i akceleratory z serwerowni (H100, B200, MI355X). Grafika i AI.'
    : 'Od Apple M1 (2020) do dziś. Laptopy, desktopy i telefony w jednym rankingu.';
  if (gpu) {
    const d = await showGpu();
    if (d) $('#meta').textContent = `${d.gpus.length} kart i GPU · dane z ${d.updated}`;
    return;
  }
  $('#meta').textContent = `${state.data.cpus.length} procesorów · dane z ${state.data.updated}`;
  readHash();
  syncCpuControls();
  update(false);
}

main();
