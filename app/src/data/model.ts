import { runSql } from '../lib/carto';
import { monthLabel } from '../lib/format';

export const MERCADO_IDS = [
  'reino_unido', 'alemania', 'nordicos', 'francia', 'paises_bajos', 'italia', 'irlanda',
  'belgica', 'polonia', 'resto_europa', 'resto_mundo', 'peninsula', 'canarias',
] as const;
export type MercadoId = (typeof MERCADO_IDS)[number];
export const INTERNACIONALES: MercadoId[] = MERCADO_IDS.filter((m) => m !== 'peninsula' && m !== 'canarias');
/** Candidates for "mercado principal": single countries/groups, not the two catch-alls. */
export const PRINCIPAL_CANDIDATOS: MercadoId[] = INTERNACIONALES.filter((m) => m !== 'resto_europa' && m !== 'resto_mundo');

export const ISLAS = ['Lanzarote', 'Fuerteventura', 'Gran Canaria', 'Tenerife', 'La Gomera', 'La Palma', 'El Hierro'];

export const ULTIMO_DIA = '2026-10-31';
export const ULTIMO_MES = '2026-10';

export interface Mercado {
  id: MercadoId;
  nombre: string;
  grupo: string;
  color: string;
  orden: number;
  /** "británicos" — plural noun for sentences */
  gentilicio: string;
  /** "son británicos" — predicate for "4 de cada 10 visitantes de X …" */
  predicado: string;
}

const GENTILICIOS: Record<MercadoId, [string, string]> = {
  reino_unido: ['británicos', 'son británicos'],
  alemania: ['alemanes', 'son alemanes'],
  nordicos: ['nórdicos', 'son nórdicos'],
  francia: ['franceses', 'son franceses'],
  paises_bajos: ['neerlandeses', 'son neerlandeses'],
  italia: ['italianos', 'son italianos'],
  irlanda: ['irlandeses', 'son irlandeses'],
  belgica: ['belgas', 'son belgas'],
  polonia: ['polacos', 'son polacos'],
  resto_europa: ['visitantes del resto de Europa', 'vienen del resto de Europa'],
  resto_mundo: ['visitantes del resto del mundo', 'vienen del resto del mundo'],
  peninsula: ['visitantes de Península y Baleares', 'vienen de Península y Baleares'],
  canarias: ['visitantes canarios', 'son canarios de otro municipio'],
};

export interface Municipio {
  cod_ine: string;
  municipio: string;
  isla: string;
  perfil_turistico: string;
  poblacion_residente: number;
  plazas_regladas: number;
  plazas_vivienda_vacacional: number;
  lon: number;
  lat: number;
  geometry: GeoJSON.Geometry;
}

export type PresRow = {
  cod_ine: string;
  periodo_key: string;
  residentes: number;
  habituales: number;
  estancia_media_noches: number;
} & Record<MercadoId, number>;

export interface Periodo {
  key: string;
  label: string;
  tipo: 'Mes' | 'Temporada' | 'Evento';
  d0: string;
  d1: string;
  /** Same period one year earlier, if it is in the data */
  prevKey: string | null;
}

export interface AppData {
  municipios: Municipio[];
  muniByCod: Map<string, Municipio>;
  mercados: Mercado[];
  mercadoById: Map<MercadoId, Mercado>;
  periodos: Periodo[];
  periodoByKey: Map<string, Periodo>;
  /** periodo_key -> cod_ine -> row */
  pres: Map<string, Map<string, PresRow>>;
  meses: string[]; // 24 month keys, ascending
}

function monthKeys() {
  const out: string[] = [];
  for (let y = 2024, m = 11; y < 2026 || (y === 2026 && m <= 10); m++) {
    if (m > 12) { m = 1; y++; }
    out.push(`${y}-${String(m).padStart(2, '0')}`);
  }
  return out;
}
const lastDay = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  return `${key}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
};
const prevMonthKey = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  return `${y - 1}-${String(m).padStart(2, '0')}`;
};
/** invierno_2025_26 -> invierno_2024_25 ; carnaval_2026 -> carnaval_2025 */
const prevNamedKey = (id: string) =>
  id.replace(/(\d{4})_(\d{2})$/, (_, a, b) => `${+a - 1}_${String(+b - 1).padStart(2, '0')}`)
    .replace(/_(\d{4})$/, (_, a) => `_${+a - 1}`);

export async function loadAppData(): Promise<AppData> {
  const [munis, mercados, periodos, pres] = await Promise.all([
    runSql<any>('municipios'),
    runSql<any>('mercados'),
    runSql<any>('periodos'),
    runSql<PresRow>('presencia'),
  ]);

  const municipios: Municipio[] = munis
    .map((r) => ({ ...r, geometry: JSON.parse(r.geojson), geojson: undefined }))
    .sort((a, b) => a.municipio.localeCompare(b.municipio, 'es'));

  const mercadoList: Mercado[] = mercados.map((r) => ({
    id: r.mercado_id,
    nombre: r.mercado,
    grupo: r.grupo,
    color: r.color_hex,
    orden: r.orden,
    gentilicio: GENTILICIOS[r.mercado_id as MercadoId][0],
    predicado: GENTILICIOS[r.mercado_id as MercadoId][1],
  }));

  const meses = monthKeys();
  const mesSet = new Set(meses);
  const per: Periodo[] = meses.map((k) => ({
    key: k, label: monthLabel(k), tipo: 'Mes', d0: `${k}-01`, d1: lastDay(k),
    prevKey: mesSet.has(prevMonthKey(k)) ? prevMonthKey(k) : null,
  }));
  const namedIds = new Set(periodos.map((p) => p.periodo_id));
  for (const p of periodos) {
    const prev = prevNamedKey(p.periodo_id);
    per.push({
      key: p.periodo_id, label: p.periodo, tipo: p.tipo, d0: p.fecha_inicio, d1: p.fecha_fin,
      prevKey: namedIds.has(prev) ? prev : null,
    });
  }

  const presMap = new Map<string, Map<string, PresRow>>();
  for (const r of pres) {
    if (!presMap.has(r.periodo_key)) presMap.set(r.periodo_key, new Map());
    presMap.get(r.periodo_key)!.set(r.cod_ine, r);
  }

  return {
    municipios,
    muniByCod: new Map(municipios.map((m) => [m.cod_ine, m])),
    mercados: mercadoList,
    mercadoById: new Map(mercadoList.map((m) => [m.id, m])),
    periodos: per,
    periodoByKey: new Map(per.map((p) => [p.key, p])),
    pres: presMap,
    meses,
  };
}

/* ---------- aggregation helpers ---------- */

export const visitantes = (r: PresRow, m?: MercadoId | null) =>
  m ? r[m] : MERCADO_IDS.reduce((s, id) => s + r[id], 0);

export interface Totals {
  residentes: number;
  habituales: number;
  visitantes: number;
  estancia: number; // weighted by visitors
  byMercado: Record<MercadoId, number>;
}

export function totals(rows: PresRow[]): Totals {
  const byMercado = Object.fromEntries(MERCADO_IDS.map((m) => [m, 0])) as Record<MercadoId, number>;
  let residentes = 0, habituales = 0, vis = 0, estW = 0;
  for (const r of rows) {
    residentes += r.residentes;
    habituales += r.habituales;
    const v = visitantes(r);
    vis += v;
    estW += (r.estancia_media_noches || 0) * v;
    for (const m of MERCADO_IDS) byMercado[m] += r[m];
  }
  return { residentes, habituales, visitantes: vis, estancia: vis ? estW / vis : 0, byMercado };
}

export const yoy = (cur: number, prev: number | null | undefined) =>
  prev == null || prev === 0 ? null : ((cur - prev) / prev) * 100;
