const nf0 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0, useGrouping: 'always' } as unknown as Intl.NumberFormatOptions);
const nf1 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: 'always' } as unknown as Intl.NumberFormatOptions);

export const fmt = (n: number | null | undefined) => (n == null || !isFinite(n) ? '—' : nf0.format(Math.round(n)));
export const fmt1 = (n: number | null | undefined) => (n == null || !isFinite(n) ? '—' : nf1.format(n));
export const pct = (n: number | null | undefined) => (n == null || !isFinite(n) ? '—' : `${nf1.format(n)} %`);
export const signedPct = (n: number | null | undefined) =>
  n == null || !isFinite(n) ? '—' : `${n > 0 ? '+' : n < 0 ? '−' : ''}${nf1.format(Math.abs(n))} %`;

/** Compact: 680.023 -> "680.000"; 12.345 -> "12.300". Used on legends. */
export function niceRound(n: number) {
  if (n <= 0) return 0;
  const mag = Math.pow(10, Math.max(0, Math.floor(Math.log10(n)) - 1));
  return Math.round(n / mag) * mag;
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const monthLabel = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  return `${MESES[m - 1]} ${y}`;
};
export const monthShort = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  return `${MESES_CORTOS[m - 1]} ${String(y).slice(2)}`;
};
export const monthName = (m: number) => MESES[m - 1];
/** "2026-02-13" -> "13/02/2026" */
export const dmy = (iso: string) => {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};
export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** "A, B y C" */
export const listY = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`);
