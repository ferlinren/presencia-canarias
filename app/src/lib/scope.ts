import { useMemo } from 'react';
import {
  MERCADO_IDS, PRINCIPAL_CANDIDATOS, INTERNACIONALES, totals, visitantes,
  type AppData, type MercadoId, type PresRow, type Totals,
} from '../data/model';
import type { Filters, Poblacion } from './state';

export interface Scope {
  /** municipalities coloured on the map (island filter) */
  mapCods: Set<string>;
  /** municipalities the panel describes (island + municipio) */
  panelCods: string[];
  label: string; // "Canarias", "Gran Canaria", "Mogán"
  labelLong: string; // "Mogán (Gran Canaria)"
  periodoLabel: string;
  cur: Totals;
  prev: Totals | null;
  rows: (key: string) => PresRow[];
}

export function useScope(data: AppData, f: Filters): Scope {
  return useMemo(() => {
    const mapCods = new Set(data.municipios.filter((m) => !f.isla || m.isla === f.isla).map((m) => m.cod_ine));
    const muni = f.municipio ? data.muniByCod.get(f.municipio) : null;
    const panelCods = muni ? [muni.cod_ine] : [...mapCods];
    const rows = (key: string) => {
      const byCod = data.pres.get(key);
      return byCod ? (panelCods.map((c) => byCod.get(c)).filter(Boolean) as PresRow[]) : [];
    };
    const per = data.periodoByKey.get(f.periodo);
    const cur = totals(rows(f.periodo));
    const prev = per?.prevKey ? totals(rows(per.prevKey)) : null;
    const label = muni ? muni.municipio : f.isla || 'Canarias';
    return {
      mapCods, panelCods, label,
      labelLong: muni ? `${muni.municipio} (${muni.isla})` : label,
      periodoLabel: per?.label ?? f.periodo,
      cur, prev, rows,
    };
  }, [data, f.isla, f.municipio, f.periodo]);
}

/** Value of the selected population (and market) in a row */
export function popValue(r: PresRow, pob: Poblacion, mercado: MercadoId | null) {
  if (pob === 'residentes') return r.residentes;
  if (pob === 'todos' || pob === 'composicion') return r.residentes + r.habituales + visitantes(r);
  return visitantes(r, mercado);
}
export function popTotal(t: Totals, pob: Poblacion, mercado: MercadoId | null) {
  if (pob === 'residentes') return t.residentes;
  if (pob === 'todos' || pob === 'composicion') return t.residentes + t.habituales + t.visitantes;
  return mercado ? t.byMercado[mercado] : t.visitantes;
}

export const internacionales = (t: Totals) => INTERNACIONALES.reduce((s, m) => s + t.byMercado[m], 0);

export function principal(t: Totals): [MercadoId, MercadoId] {
  const s = [...PRINCIPAL_CANDIDATOS].sort((a, b) => t.byMercado[b] - t.byMercado[a]);
  return [s[0], s[1]];
}

/** Top municipalities of a market by VOLUME (share rewards tiny municipalities) */
export function topMunicipios(data: AppData, key: string, cods: Iterable<string>, mercado: MercadoId | null, n = 3) {
  const byCod = data.pres.get(key);
  if (!byCod) return [];
  return [...cods]
    .map((c) => ({ cod: c, v: byCod.get(c) ? visitantes(byCod.get(c)!, mercado) : 0 }))
    .sort((a, b) => b.v - a.v)
    .slice(0, n)
    .map((x) => ({ ...x, nombre: data.muniByCod.get(x.cod)!.municipio }));
}

export { MERCADO_IDS };
