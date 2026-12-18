// Moc maksymalna i prosta skala „czy syczy”.

const fmt = new Intl.NumberFormat('pl-PL');

const LEVELS = [
  { max: 30, id: 'cool', label: 'chłodny' },
  { max: 65, id: 'warm', label: 'ciepły' },
  { max: 120, id: 'hot', label: 'grzeje' },
  { max: Infinity, id: 'sizzle', label: 'syczy' },
];

const KINDS = {
  turbo: 'limit turbo (PL2)',
  ppt: 'limit gniazda (PPT)',
  ctdp: 'górny zakres TDP, chwilowo może być więcej',
  device: 'limit mocy z testowanych urządzeń',
  phone: 'pobór całego telefonu w Geekbenchu (najwyższy z testów)',
  estimate: 'szacunek, szczegóły w notatce',
};

const level = (w) => LEVELS.find((l) => w <= l.max);

export function powerBadge(c) {
  if (c.maxPowerW == null) return '<span class="na">—</span>';
  const l = level(c.maxPowerW);
  return `<span class="power power-${l.id}" title="${KINDS[c.maxPowerKind] ?? ''}">${fmt.format(c.maxPowerW)} W <span class="heat">${l.label}</span></span>`;
}

export function powerText(c) {
  return c.maxPowerW == null ? '—' : `${powerBadge(c)}<br><span class="hint">${KINDS[c.maxPowerKind] ?? ''}</span>`;
}
