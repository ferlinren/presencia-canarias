import { IconLayer } from '@deck.gl/layers';
import { INTERNACIONALES, type AppData, type PresRow } from '../data/model';
import { POB } from './colors';
import { fmt, pct } from './format';

/** The five groups of the population present, as in the dashboard they already know */
export type CompId = 'internacionales' | 'canarios' | 'peninsula' | 'residentes' | 'regulares';
export interface CompCat { id: CompId; label: string; color: string; get: (r: PresRow) => number }

export function compCats(data: AppData): CompCat[] {
  return [
    { id: 'residentes', label: 'Residentes', color: POB.residentes, get: (r) => r.residentes },
    { id: 'regulares', label: 'Visitantes regulares', color: POB.regulares, get: (r) => r.habituales },
    { id: 'canarios', label: 'Visitantes canarios', color: data.mercadoById.get('canarias')!.color, get: (r) => r.canarias },
    { id: 'peninsula', label: 'Visitantes de Península y Baleares', color: data.mercadoById.get('peninsula')!.color, get: (r) => r.peninsula },
    { id: 'internacionales', label: 'Visitantes internacionales', color: '#e8684a', get: (r) => INTERNACIONALES.reduce((s, m) => s + r[m], 0) },
  ];
}

export const compTotal = (cats: CompCat[], r: PresRow) => cats.reduce((s, c) => s + c.get(r), 0);

/** Donut as an SVG data URL; slices start at 12 o'clock, clockwise */
function donutSvg(vals: number[], colors: string[], hl: CompId | null, ids: CompId[]) {
  const R = 30, r0 = 15, C = 32;
  const tot = vals.reduce((a, b) => a + b, 0) || 1;
  let a0 = -Math.PI / 2;
  const paths = vals.map((v, i) => {
    const frac = v / tot;
    if (frac <= 0) return '';
    const a1 = a0 + frac * Math.PI * 2 - (frac >= 1 ? 1e-4 : 0);
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const p = (rad: number, a: number) => `${(C + rad * Math.cos(a)).toFixed(2)},${(C + rad * Math.sin(a)).toFixed(2)}`;
    const d = `M${p(R, a0)}A${R},${R} 0 ${large} 1 ${p(R, a1)}L${p(r0, a1)}A${r0},${r0} 0 ${large} 0 ${p(r0, a0)}Z`;
    a0 = a1;
    const op = hl && hl !== ids[i] ? 0.18 : 1;
    return `<path d="${d}" fill="${colors[i]}" fill-opacity="${op}" stroke="#fff" stroke-width="1.2"/>`;
  }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><circle cx="32" cy="32" r="31" fill="#fff" fill-opacity="0.9"/>${paths}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Icon size grows with zoom so donuts don't pile up at archipelago scale */
export const donutScale = (zoom: number) => Math.min(2.4, Math.max(0.8, 2 ** (zoom - 7.7)));

export function donutLayer(data: AppData, byCod: Map<string, PresRow>, cods: Set<string>, hl: CompId | null, zoom: number, key: string) {
  const cats = compCats(data);
  const items = [...cods].flatMap((cod) => {
    const r = byCod.get(cod);
    const m = data.muniByCod.get(cod);
    if (!r || !m) return [];
    const vals = cats.map((c) => c.get(r));
    return [{ properties: { cod }, position: [m.lon, m.lat] as [number, number], tot: vals.reduce((a, b) => a + b, 0), vals }];
  });
  const max = Math.max(1, ...items.map((d) => d.tot));
  const ids = cats.map((c) => c.id);
  const colors = cats.map((c) => c.color);
  return new IconLayer({
    id: `donuts-${key}`,
    data: items.sort((a, b) => b.tot - a.tot), // big ones underneath
    getPosition: (d) => d.position,
    getIcon: (d) => ({ id: `${d.properties.cod}-${key}-${hl ?? ''}`, url: donutSvg(d.vals, colors, hl, ids), width: 64, height: 64 }),
    getSize: (d) => 12 + 46 * Math.sqrt(d.tot / max),
    sizeScale: donutScale(zoom),
    sizeUnits: 'pixels',
    pickable: true,
    updateTriggers: { getIcon: [key, hl], getSize: [key] },
  });
}

/** The composition table of their tooltip: one row per group, value and share */
export function CompTable({ data, r }: { data: AppData; r: PresRow }) {
  const cats = compCats(data);
  const tot = compTotal(cats, r);
  return (
    <table className="tt-comp">
      <thead><tr><th>Población presente</th><th>Al día</th><th>Cuota</th></tr></thead>
      <tbody>
        {cats.slice().sort((a, b) => b.get(r) - a.get(r)).map((c) => (
          <tr key={c.id}>
            <td><i className="dot" style={{ background: c.color }} />{c.label}</td>
            <td>{fmt(c.get(r))}</td>
            <td>{pct((c.get(r) / (tot || 1)) * 100)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot><tr><td>Total</td><td>{fmt(tot)}</td><td /></tr></tfoot>
    </table>
  );
}
