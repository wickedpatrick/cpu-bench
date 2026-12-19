// Moc maksymalna i prosta skala „czy syczy”.

const fmt = new Intl.NumberFormat('pl-PL');

const LABELS = ['chłodny', 'ciepły', 'grzeje', 'syczy'];
const IDS = ['cool', 'warm', 'hot', 'sizzle'];
// Progi w watach: procesory i karty graficzne mają inne skale.
// Karta do 75 W nie potrzebuje nawet wtyczki zasilania, 300 W+ to już flagowce.
const SCALES = { cpu: [30, 65, 120], gpu: [75, 175, 300] };

const KINDS = {
  turbo: 'limit turbo (PL2)',
  ppt: 'limit gniazda (PPT)',
  ctdp: 'górny zakres TDP, chwilowo może być więcej',
  device: 'limit mocy z testowanych urządzeń',
  phone: 'pobór całego telefonu w Geekbenchu (najwyższy z testów)',
  estimate: 'szacunek, szczegóły w notatce',
  board: 'moc całej karty według producenta (TBP/TGP)',
};

function level(w, scale) {
  const i = SCALES[scale].findIndex((max) => w <= max);
  const n = i < 0 ? 3 : i;
  return { id: IDS[n], label: LABELS[n] };
}

export function badge(w, kind, scale = 'cpu') {
  if (w == null) return '<span class="na">—</span>';
  const l = level(w, scale);
  return `<span class="power power-${l.id}" title="${KINDS[kind] ?? ''}">${fmt.format(w)} W <span class="heat">${l.label}</span></span>`;
}

export const kindText = (kind) => KINDS[kind] ?? '';

export const powerBadge = (c) => badge(c.maxPowerW, c.maxPowerKind);

export function powerText(c) {
  return c.maxPowerW == null ? '—' : `${powerBadge(c)}<br><span class="hint">${kindText(c.maxPowerKind)}</span>`;
}
