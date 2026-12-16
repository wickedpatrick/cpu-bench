// Porównanie 2–4 procesorów i prosta, jawna rekomendacja oparta o wagi profilu z data/cpus.json.

import { powerBadge } from './power.js';

const fmt = new Intl.NumberFormat('pl-PL');
const fmtNum = (v) => (v == null ? '—' : fmt.format(v));
const pct = (v) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`;

export const MAX_COMPARE = 4;

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
}

const short = (c) => c.name.replace(/^(Apple|Intel Core|Intel|AMD|Qualcomm|MediaTek|Samsung|Google)\s+/, '');
const plYears = (n) => (n === 1 ? 'rok' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'lata' : 'lat');
const has2 = (cpus, m) => cpus.filter((c) => c.bench?.[m] != null).length >= 2;

// Gdy 3DMark WLE jest u mniej niż dwóch procesorów, waga GPU przechodzi na Geekbench 6 GPU.
export function effectiveWeights(cpus, weights) {
  if (weights.gpu_wlx && !has2(cpus, 'gpu_wlx') && has2(cpus, 'gpu_gb6')) {
    const { gpu_wlx: w, ...rest } = weights;
    return { weights: { ...rest, gpu_gb6: (rest.gpu_gb6 ?? 0) + w }, gpuFallback: true };
  }
  return { weights, gpuFallback: false };
}

const year = (c) => Number(c.released?.slice(0, 4)) || null;

// Wynik ważony: każda metryka znormalizowana do najlepszego w porównaniu (1.0 = najlepszy).
// Metryki, których nie ma u nikogo albo jest tylko u jednego procesora, są pomijane.
export function score(cpus, weights) {
  const usable = Object.keys(weights).filter((m) => cpus.filter((c) => c.bench?.[m] != null).length >= 2);
  const best = Object.fromEntries(usable.map((m) => [m, Math.max(...cpus.map((c) => c.bench?.[m] ?? 0))]));
  return cpus
    .map((c) => {
      let sum = 0;
      let wsum = 0;
      const missing = [];
      for (const m of usable) {
        const v = c.bench?.[m];
        if (v == null) {
          missing.push(m);
          continue;
        }
        sum += weights[m] * (v / best[m]);
        wsum += weights[m];
      }
      return { cpu: c, score: wsum ? sum / wsum : 0, missing };
    })
    .sort((a, b) => b.score - a.score);
}

function leaders(cpus, metric) {
  const withV = cpus.filter((c) => c.bench?.[metric] != null).sort((a, b) => b.bench[metric] - a.bench[metric]);
  if (withV.length < 2) return null;
  const [a, b] = withV;
  return { winner: a, runnerUp: b, lead: a.bench[metric] / b.bench[metric] - 1 };
}

function verdictText(margin) {
  if (margin < 0.03) return { level: 'tie', text: 'praktycznie remis' };
  if (margin < 0.1) return { level: 'small', text: 'minimalnie lepszy' };
  if (margin < 0.25) return { level: 'clear', text: 'odczuwalnie lepszy' };
  return { level: 'big', text: 'wyraźnie lepszy' };
}

export function recommend(cpus, profile, metricLabel) {
  const { weights, gpuFallback } = effectiveWeights(cpus, profile.weights);
  const ranked = score(cpus, weights);
  const [first, second] = ranked;
  const margin = second.score ? first.score / second.score - 1 : 1;
  const v = verdictText(margin);
  const out = { ranked, weights, headline: '', points: [], caveats: [], level: v.level };

  if (v.level === 'tie') {
    out.headline = `Remis. ${esc(short(first.cpu))} i ${esc(short(second.cpu))} różnią się o mniej niż 3%, czyli w granicach rozrzutu pomiarów. Wybieraj po cenie, ekranie, baterii i kulturze pracy laptopa.`;
  } else {
    out.headline = `Do profilu „${esc(profile.label)}” wybierz <b>${esc(short(first.cpu))}</b>: ${v.text} od ${esc(short(second.cpu))} (${pct(margin)} w wyniku ważonym).`;
    if (v.level === 'small') out.headline += ' W codziennym użyciu różnicę trudno będzie zauważyć.';
  }

  // Zwycięzcy w poszczególnych kategoriach.
  const cats = [
    ['gb6_single', 'jeden rdzeń (responsywność systemu, przeglądarka, IDE)'],
    ['gb6_multi', 'wiele rdzeni (kompilacja, eksport, wirtualizacja)'],
    ['cb2024_multi', 'długie obciążenie wszystkich rdzeni (Cinebench 2024)'],
    ['gpu_wlx', 'grafika zintegrowana (3DMark Wild Life Extreme)'],
  ];
  if (gpuFallback) cats.push(['gpu_gb6', 'grafika (Geekbench 6 GPU, orientacyjnie)']);
  for (const [m, label] of cats) {
    const l = leaders(cpus, m);
    if (!l) continue;
    const tag = l.lead < 0.03 ? 'remis' : `${esc(short(l.winner))} ${pct(l.lead)}`;
    out.points.push(`<b>${label}:</b> ${tag}${l.lead < 0.03 ? ` (${esc(short(l.winner))} i ${esc(short(l.runnerUp))})` : ''}`);
  }

  // Rozjazd: jeden lepszy na jednym rdzeniu, inny na wielu.
  const s = leaders(cpus, 'gb6_single');
  const m = leaders(cpus, 'gb6_multi');
  if (s && m && s.winner.id !== m.winner.id && s.lead >= 0.05 && m.lead >= 0.05) {
    out.caveats.push(`${esc(short(s.winner))} jest szybszy w zadaniach jednowątkowych, a ${esc(short(m.winner))} w wielowątkowych. Jeśli rzadko kompilujesz lub renderujesz, ważniejszy jest jeden rdzeń.`);
  }

  // Różne klasy urządzeń.
  const segs = new Set(cpus.map((c) => c.segment));
  if (segs.has('phone') && segs.size > 1) {
    out.caveats.push('Porównujesz chip z telefonu z procesorem do komputera. Wyniki są porównywalne liczbowo, ale telefon nie utrzyma takiej wydajności długo, bo szybko się nagrzewa.');
  } else if (segs.has('desktop') && segs.has('laptop')) {
    out.caveats.push('Porównujesz procesor desktopowy z laptopowym. Desktop ma dużo większy budżet mocy i chłodzenia, więc wynik laptopa mocno zależy od konkretnej obudowy.');
  }

  // Moc maksymalna.
  const powered = cpus.filter((c) => c.maxPowerW);
  if (powered.length >= 2) {
    const hi = powered.reduce((a, b) => (b.maxPowerW > a.maxPowerW ? b : a));
    const lo = powered.reduce((a, b) => (b.maxPowerW < a.maxPowerW ? b : a));
    if (hi.maxPowerW >= lo.maxPowerW * 1.8) {
      out.caveats.push(`${esc(short(hi))} może pobierać dużo więcej mocy (${fmtNum(hi.maxPowerW)} W vs ${fmtNum(lo.maxPowerW)} W u ${esc(short(lo))}). W cienkim laptopie może grzać się mocniej, być głośniejszy i nie osiągnąć pełnej wydajności.`);
    }
  }

  // Wiek.
  const years = cpus.map(year).filter(Boolean);
  if (years.length >= 2 && Math.max(...years) - Math.min(...years) >= 2) {
    const oldest = cpus.reduce((a, b) => ((year(b) ?? 9999) < (year(a) ?? 9999) ? b : a));
    out.caveats.push(`${esc(short(oldest))} jest o ${Math.max(...years) - Math.min(...years)} ${plYears(Math.max(...years) - Math.min(...years))} starszy. Nowsze generacje zwykle mają też lepszą efektywność energetyczną i nowsze funkcje (NPU, kodeki wideo, Wi-Fi), czego te benchmarki nie mierzą.`);
  }

  if (gpuFallback) {
    const mixedApi = cpus.some((c) => c.brand === 'apple') && cpus.some((c) => c.brand !== 'apple');
    out.caveats.push(`Brak wyników 3DMark Wild Life Extreme, więc grafikę oceniono na podstawie Geekbench 6 GPU.${mixedApi ? ' Apple jest tam mierzony przez Metal, a reszta przez OpenCL lub Vulkan, więc to porównanie jest tylko orientacyjne.' : ''} Wynik GPU jest przypisany do modelu grafiki, więc procesory z tym samym GPU mają identyczny wynik.`);
  }

  // Braki danych.
  for (const r of ranked) {
    if (r.missing.length) {
      out.caveats.push(`${esc(short(r.cpu))}: brak wyniku ${r.missing.map(metricLabel).join(', ')}. Ta metryka nie liczy się do jego oceny.`);
    }
  }

  out.caveats.push('Rekomendacja bierze pod uwagę tylko benchmarki. Nie uwzględnia ceny, baterii, ekranu ani głośności konkretnego laptopa.');
  return out;
}

// ---------- Render ----------
export function renderCompare(box, cpus, ctx) {
  const { data, profileId, brandColor, segmentLabel, onRemove, onClear, onProfile } = ctx;
  if (!cpus.length) {
    box.hidden = true;
    return;
  }
  box.hidden = false;

  const metricLabel = (id) => data.metrics.find((m) => m.id === id)?.short ?? id;
  const head = `<div class="cmp-head">
      <h2>Porównanie <span class="hint">${cpus.length} / ${MAX_COMPARE}</span></h2>
      <button type="button" class="link-btn" data-act="clear">Wyczyść</button>
    </div>`;

  if (cpus.length < 2) {
    box.innerHTML = `${head}<p class="hint">Zaznacz jeszcze 1–3 procesory w tabeli (pole wyboru po lewej), żeby zobaczyć porównanie i rekomendację.</p>
      <div class="cmp-picked">${pill(cpus[0])}</div>`;
    bind();
    return;
  }

  const cores = (c) => (c.cores ? `${c.cores.total} (${c.cores.p ?? '?'}P+${c.cores.e ?? '?'}E)${c.cores.threads && c.cores.threads !== c.cores.total ? ` · ${c.cores.threads}T` : ''}` : '—');
  const specRows = [
    ['Segment', (c) => esc(segmentLabel(c.segment))],
    ['Premiera', (c) => esc(c.released ?? '—')],
    ['Proces', (c) => esc(c.process ?? '—')],
    ['Rdzenie', cores],
    ['Maks. zegar', (c) => (c.maxClockGHz ? `${c.maxClockGHz} GHz` : '—')],
    ['Moc maks.', powerBadge],
    ['Moc bazowa (TDP)', (c) => (c.tdpW ? `${c.tdpW} W` : '—')],
    ['GPU', (c) => esc(c.gpu ?? '—')],
  ];

  const benchRows = data.metrics
    .filter((m) => cpus.some((c) => c.bench?.[m.id] != null))
    .map((m) => {
      const best = Math.max(...cpus.map((c) => c.bench?.[m.id] ?? 0));
      const cells = cpus
        .map((c) => {
          const v = c.bench?.[m.id];
          if (v == null) return '<td class="na">—</td>';
          const ratio = v / best;
          const isBest = v === best;
          return `<td class="${isBest ? 'best' : ''}">
            <div class="cmp-val"><span>${fmtNum(v)}</span><span class="rel">${isBest ? 'najlepszy' : `${Math.round((ratio - 1) * 100)}%`}</span></div>
            <div class="track"><div class="fill" style="width:${(ratio * 100).toFixed(1)}%;background:${brandColor(c.brand)}"></div></div>
          </td>`;
        })
        .join('');
      return `<tr><th scope="row">${esc(m.label)}</th>${cells}</tr>`;
    })
    .join('');

  const profile = data.profiles.find((p) => p.id === profileId) ?? data.profiles[0];
  const rec = recommend(cpus, profile, metricLabel);
  const scoreRows = rec.ranked
    .map(
      (r, i) => `<li><span class="brand-dot" style="background:${brandColor(r.cpu.brand)}"></span>
        <span class="cmp-rank">${i + 1}.</span> ${esc(r.cpu.name)}
        <span class="track"><span class="fill" style="width:${(r.score * 100).toFixed(1)}%;background:${brandColor(r.cpu.brand)}"></span></span>
        <span class="score">${Math.round(r.score * 100)}</span></li>`,
    )
    .join('');

  box.innerHTML = `${head}
    <div class="table-wrap">
      <table class="cmp-table">
        <thead><tr><th></th>${cpus
          .map(
            (c) => `<th scope="col"><div class="cmp-col">
              <span><span class="brand-dot" style="background:${brandColor(c.brand)}"></span>${esc(c.name)}</span>
              <button type="button" class="x" data-act="remove" data-id="${esc(c.id)}" aria-label="Usuń ${esc(c.name)} z porównania">×</button>
            </div></th>`,
          )
          .join('')}</tr></thead>
        <tbody>
          ${specRows.map(([label, f]) => `<tr class="spec"><th scope="row">${label}</th>${cpus.map((c) => `<td>${f(c)}</td>`).join('')}</tr>`).join('')}
          ${benchRows}
        </tbody>
      </table>
    </div>

    <div class="rec rec-${rec.level}">
      <div class="rec-top">
        <h3>Rekomendacja</h3>
        <label class="rec-profile">Do czego:
          <select data-act="profile">${data.profiles
            .map((p) => `<option value="${esc(p.id)}" ${p.id === profile.id ? 'selected' : ''}>${esc(p.label)}</option>`)
            .join('')}</select>
        </label>
      </div>
      <p class="rec-headline">${rec.headline}</p>
      <div class="rec-grid">
        <div>
          <h4>Wynik ważony <span class="hint">(100 = najlepszy w każdej metryce)</span></h4>
          <ol class="rec-scores">${scoreRows}</ol>
          <p class="hint">Wagi: ${Object.entries(rec.weights)
            .map(([m, w]) => `${esc(metricLabel(m))} ${Math.round(w * 100)}%`)
            .join(' · ')}. ${esc(profile.description ?? '')}</p>
        </div>
        <div>
          <h4>Kto wygrywa w czym</h4>
          <ul class="rec-points">${rec.points.map((p) => `<li>${p}</li>`).join('')}</ul>
        </div>
      </div>
      ${rec.caveats.length ? `<h4>Na co uważać</h4><ul class="rec-caveats">${rec.caveats.map((c) => `<li>${c}</li>`).join('')}</ul>` : ''}
    </div>`;
  bind();

  function pill(c) {
    return `<span class="pill"><span class="brand-dot" style="background:${brandColor(c.brand)}"></span>${esc(c.name)}
      <button type="button" class="x" data-act="remove" data-id="${esc(c.id)}" aria-label="Usuń ${esc(c.name)} z porównania">×</button></span>`;
  }

  function bind() {
    box.querySelectorAll('[data-act="remove"]').forEach((b) => b.addEventListener('click', () => onRemove(b.dataset.id)));
    box.querySelector('[data-act="clear"]')?.addEventListener('click', onClear);
    box.querySelector('[data-act="profile"]')?.addEventListener('change', (e) => onProfile(e.target.value));
  }
}
