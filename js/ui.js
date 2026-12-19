// Wspólne kawałki tabel (procesory i karty graficzne).

const fmt = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 1 });
export const fmtNum = (v) => (v == null ? '—' : fmt.format(v));

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
}

// Komórka z wynikiem: pasek jako tło pod liczbą, długość względem `max`.
// `active` = kolumna, po której sortujemy (pasek mocniejszy).
export function scoreCell(v, max, color, active) {
  if (v == null) return `<td class="num score"><span class="na">—</span></td>`;
  const w = Math.max(0, Math.min(100, (v / max) * 100)).toFixed(1);
  return `<td class="num score${active ? ' on' : ''}" style="--w:${w}%;--c:${color}">${fmtNum(v)}</td>`;
}
