export type RGB = [number, number, number];

export const hexToRgb = (hex: string): RGB => {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};
const toHex = (c: RGB) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** 6-step sequential ramp: near-white -> base colour -> darker base. */
export function rampFrom(hex: string): string[] {
  const base = hexToRgb(hex);
  const light: RGB = [250, 248, 243];
  const dark = mix(base, [20, 24, 40], 0.55);
  return [0.1, 0.3, 0.55, 0.8, 1].map((t) => toHex(mix(light, base, t))).concat(toHex(dark));
}

/** Fixed population colours from the spec */
export const POB = {
  residentes: '#1f4e79',
  regulares: '#6fa8dc',
  visitantes: '#f1c232',
};

export const RAMPS = {
  visitantes: ['#fff4cc', '#fdd98a', '#f8b44c', '#ea8a2e', '#c9601e', '#8a3a14'],
  residentes: ['#eaf1f8', '#c5d9ec', '#8db5d9', '#4f87bb', '#255f93', '#123a5e'],
  todos: ['#f0eef6', '#d6d1e8', '#ada4d0', '#8172b3', '#5a4796', '#352663'],
};

export const NO_DATA: RGB = [226, 229, 233];
export const OUT_OF_SCOPE: RGB = [236, 238, 241];

/** Fixed share (cuota) breaks, 0–60 %: never rescales with the filters */
export const CUOTA_BREAKS = [5, 10, 20, 30, 45];

/** Volume breaks adjusted to the selection: quantiles of the values in scope, rounded to nice numbers. */
export function volumeBreaks(values: number[]): number[] {
  const v = values.filter((x) => x > 0).sort((a, b) => a - b);
  if (v.length < 6) return [1, 10, 100, 1000, 10000];
  const q = [1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6].map((p) => v[Math.floor(p * (v.length - 1))]);
  const nice = q.map((x) => {
    if (x < 10) return Math.max(1, Math.round(x));
    const mag = Math.pow(10, Math.floor(Math.log10(x)));
    const steps = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 8, 10];
    const s = steps.reduce((best, st) => (Math.abs(st * mag - x) < Math.abs(best * mag - x) ? st : best), 1);
    return s * mag;
  });
  // keep strictly increasing
  for (let i = 1; i < nice.length; i++) if (nice[i] <= nice[i - 1]) nice[i] = nice[i - 1] * 1.25;
  return nice;
}

export const classify = (v: number, breaks: number[]) => {
  let i = 0;
  while (i < breaks.length && v >= breaks[i]) i++;
  return i; // 0..breaks.length
};
