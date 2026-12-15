import { useEffect, useMemo, useState } from 'react';
import type { MapViewState } from '@deck.gl/core';
import { MERCADO_IDS, type AppData, type MercadoId } from '../data/model';
import type { Filters } from '../lib/state';
import { runSql } from '../lib/carto';
import { dmy, fmt, fmt1, listY, signedPct, capitalize } from '../lib/format';
import MunicipiosMap, { CANARIAS_BOUNDS, INITIAL_VIEW, islandBounds, type Bounds, type FitRequest } from '../components/MunicipiosMap';
import { Card, Empty, Skeleton } from '../components/ui';
import Legend from '../components/Legend';
import { downloadCsv } from '../lib/download';

type SetF = (p: Partial<Filters>) => void;

export interface Campana {
  campana_id: string; campana: string; mercado_id: MercadoId; islas: string[];
  fecha_inicio: string; fecha_fin: string; nota: string;
}

/** Per-municipality daily averages: residents + the 13 markets */
type MuniVals = Map<string, { res: number; m: Record<MercadoId, number> }>;

const rangeCache = new Map<string, Promise<MuniVals>>();
function rangeVals(d0: string, d1: string): Promise<MuniVals> {
  const k = `${d0}|${d1}`;
  if (!rangeCache.has(k)) {
    rangeCache.set(k, runSql<{ cod_ine: string; cat: string; v: number }>('rango', { d0, d1 }).then((rows) => {
      const out: MuniVals = new Map();
      for (const r of rows) {
        if (!out.has(r.cod_ine)) out.set(r.cod_ine, { res: 0, m: Object.fromEntries(MERCADO_IDS.map((id) => [id, 0])) as Record<MercadoId, number> });
        const o = out.get(r.cod_ine)!;
        if (r.cat === 'residentes') o.res = r.v; else o.m[r.cat as MercadoId] = r.v;
      }
      return out;
    }).catch((e) => { rangeCache.delete(k); throw e; }));
  }
  return rangeCache.get(k)!;
}
function keyVals(data: AppData, key: string): MuniVals {
  const out: MuniVals = new Map();
  for (const [cod, r] of data.pres.get(key) ?? []) {
    out.set(cod, { res: r.residentes, m: Object.fromEntries(MERCADO_IDS.map((id) => [id, r[id]])) as Record<MercadoId, number> });
  }
  return out;
}
const yearBack = (iso: string) => `${+iso.slice(0, 4) - 1}${iso.slice(4)}`;

let campanasPromise: Promise<Campana[]> | null = null;
export const loadCampanas = () => (campanasPromise ??= runSql<Campana>('campanas'));

const DIFF_BREAKS = [-30, -15, -5, 5, 15, 30];
const DIFF_RAMP = ['#b2182b', '#e0685f', '#f6b8ad', '#f3f2ee', '#b9dfb0', '#5fae6a', '#1b7a3d'];
/** below this many visitors/day in "antes" the % change is noise */
const MIN_BASE = 30;

export default function AntesDespuesTab({ data, f, setF, fit }: { data: AppData; f: Filters; setF: SetF; fit: FitRequest }) {
  const [view, setView] = useState<MapViewState>(INITIAL_VIEW);
  const [campanas, setCampanas] = useState<Campana[]>([]);
  const [A, setA] = useState<MuniVals | null>(null);
  const [B, setB] = useState<MuniVals | null>(null);
  const [err, setErr] = useState(false);
  const [sort, setSort] = useState<{ k: 'nombre' | 'a' | 'b' | 'd' | 'pa' | 'pb'; desc: boolean }>({ k: 'b', desc: true });
  const [all, setAll] = useState(false);

  useEffect(() => { loadCampanas().then(setCampanas).catch(() => setCampanas([])); }, []);
  const camp = campanas.find((c) => c.campana_id === f.camp) ?? null;
  const per = data.periodoByKey.get(f.periodo)!;
  const antesKey = f.antes || per.prevKey || '';
  const antesPer = antesKey ? data.periodoByKey.get(antesKey)! : null;

  // labels and date ranges of the two sides
  const labelA = camp ? `${dmy(yearBack(camp.fecha_inicio))} – ${dmy(yearBack(camp.fecha_fin))}` : antesPer?.label ?? '';
  const labelB = camp ? `${dmy(camp.fecha_inicio)} – ${dmy(camp.fecha_fin)}` : per.label;

  useEffect(() => {
    let stale = false;
    setErr(false);
    if (f.camp && !camp) return; // campaigns still loading
    if (camp) {
      setA(null); setB(null);
      Promise.all([rangeVals(yearBack(camp.fecha_inicio), yearBack(camp.fecha_fin)), rangeVals(camp.fecha_inicio, camp.fecha_fin)])
        .then(([a, b]) => { if (!stale) { setA(a); setB(b); } })
        .catch(() => !stale && setErr(true));
    } else {
      setA(antesKey ? keyVals(data, antesKey) : null);
      setB(keyVals(data, f.periodo));
    }
    return () => { stale = true; };
  }, [data, camp, f.camp, antesKey, f.periodo]);

  // scope: campaign islands, or the island filter
  const islas = camp ? camp.islas : f.isla ? [f.isla] : null;
  const mapCods = useMemo(() => new Set(data.municipios.filter((m) => !islas || islas.includes(m.isla)).map((m) => m.cod_ine)), [data, islas?.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const panelCods = f.municipio && mapCods.has(f.municipio) ? [f.municipio] : [...mapCods];
  const scopeName = f.municipio && mapCods.has(f.municipio) ? data.muniByCod.get(f.municipio)!.municipio : islas ? listY(islas) : 'Canarias';
  const mercado = f.mercado;
  const mk = mercado ? data.mercadoById.get(mercado)! : null;
  const val = (o?: { m: Record<MercadoId, number> }) => (o ? (mercado ? o.m[mercado] : MERCADO_IDS.reduce((s, id) => s + o.m[id], 0)) : 0);
  const allVis = (o?: { m: Record<MercadoId, number> }) => (o ? MERCADO_IDS.reduce((s, id) => s + o.m[id], 0) : 0);

  // frame the campaign islands; picking an island in the filter bar leaves campaign mode
  const [localFit, setLocalFit] = useState<FitRequest | undefined>(undefined);
  // a new global fit (island filter, search) always wins over a local one
  useEffect(() => setLocalFit(undefined), [fit.seq]);
  useEffect(() => { if (f.isla && f.camp) setF({ camp: '' }); }, [f.isla]); // eslint-disable-line react-hooks/exhaustive-deps
  const campFit = useMemo<FitRequest | undefined>(() => {
    if (!camp) return undefined;
    const bs = camp.islas.map((i) => islandBounds(data).get(i)!).filter(Boolean);
    const b: Bounds = [[Math.min(...bs.map((x) => x[0][0])), Math.min(...bs.map((x) => x[0][1]))], [Math.max(...bs.map((x) => x[1][0])), Math.max(...bs.map((x) => x[1][1]))]];
    return { bounds: b, seq: Date.now() };
  }, [camp, data]);
  const fitNow = localFit ?? campFit ?? fit;

  const diffs = useMemo(() => {
    const out = new Map<string, number>();
    if (!A || !B) return out;
    for (const c of mapCods) {
      const a = val(A.get(c)), b = val(B.get(c));
      if (a >= MIN_BASE) out.set(c, (b / a - 1) * 100);
    }
    return out;
  }, [A, B, mapCods, mercado]); // eslint-disable-line react-hooks/exhaustive-deps

  const totA = panelCods.reduce((s, c) => s + val(A?.get(c)), 0);
  const totB = panelCods.reduce((s, c) => s + val(B?.get(c)), 0);
  const tot = totA ? (totB / totA - 1) * 100 : null;
  const ranked = [...diffs].filter(([c]) => panelCods.includes(c)).sort((x, y) => y[1] - x[1]);
  const best = ranked[0], worst = ranked[ranked.length - 1];

  const rows = panelCods.map((c) => {
    const a = val(A?.get(c)), b = val(B?.get(c));
    const ra = A?.get(c)?.res || 0, rb = B?.get(c)?.res || 0;
    return {
      c, nombre: data.muniByCod.get(c)!.municipio, a, b, d: a >= MIN_BASE ? (b / a - 1) * 100 : null,
      pa: ra ? (allVis(A?.get(c)) / ra) * 100 : null, pb: rb ? (allVis(B?.get(c)) / rb) * 100 : null,
    };
  });
  rows.sort((x, y) => {
    const k = sort.k;
    const vx = x[k] ?? -Infinity, vy = y[k] ?? -Infinity;
    const r = typeof vx === 'string' ? (vx as string).localeCompare(vy as string, 'es') : (vx as number) - (vy as number);
    return sort.desc ? -r : r;
  });
  const shown = all ? rows : rows.slice(0, 10);
  const th = (k: typeof sort.k, label: string) => (
    <th aria-sort={sort.k === k ? (sort.desc ? 'descending' : 'ascending') : 'none'}>
      <button onClick={() => setSort((s) => ({ k, desc: s.k === k ? !s.desc : k !== 'nombre' }))}>{label}{sort.k === k ? (sort.desc ? ' ↓' : ' ↑') : ''}</button>
    </th>
  );

  const tooltip = (cod: string) => {
    const m = data.muniByCod.get(cod)!;
    const a = val(A?.get(cod)), b = val(B?.get(cod));
    const d = diffs.get(cod);
    return (
      <>
        <div className="tt-head"><b>{m.municipio}</b><span>{m.isla}</span></div>
        <div className="tt-row"><span>Antes</span><b>{fmt(a)}</b></div>
        <div className="tt-row"><span>Después</span><b>{fmt(b)}</b></div>
        <p className="tt-sent">{d == null ? 'Muy pocos visitantes para comparar.' : `${signedPct(d)} ${mk ? mk.gentilicio : 'visitantes'}.`}</p>
      </>
    );
  };

  const periodOptions = (
    <>
      <optgroup label="Meses">{data.periodos.filter((p) => p.tipo === 'Mes').slice().reverse().map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}</optgroup>
      <optgroup label="Temporadas y eventos">{data.periodos.filter((p) => p.tipo !== 'Mes').slice().reverse().map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}</optgroup>
    </>
  );

  const what = mk ? mk.gentilicio : 'visitantes';
  return (
    <div className="tab-body">
      <div className="map-area">
        <MunicipiosMap data={data} viewState={view} onViewStateChange={setView} fit={fitNow} values={diffs}
          ramp={DIFF_RAMP} breaks={DIFF_BREAKS} inScope={(c) => mapCods.has(c)} selected={f.municipio}
          onSelect={(cod) => setF({ municipio: f.municipio === cod ? '' : cod })} tooltip={tooltip} idSuffix="ad">
          <Legend title={`Cambio en ${what}`} breaks={DIFF_BREAKS} ramp={DIFF_RAMP} percent signed note="Escala fija de −30 % a +30 %" />
          <button className="map-btn tr" onClick={() => setLocalFit({ bounds: CANARIAS_BOUNDS, seq: Date.now() })}>Ver todo Canarias</button>
          {!A && !err && (antesKey || camp) && <div className="map-loading">Calculando la comparación…</div>}
        </MunicipiosMap>
      </div>

      <aside className="panel">
        <div className="headline">
          <p className="crumbs">{scopeName} · {mk?.nombre ?? 'Todos los visitantes'} · {labelB} frente a {labelA || '—'}</p>
          {tot != null && A && B && (
            <>
              <h2>
                {camp
                  ? <>{mk?.nombre} en {listY(camp.islas)}: <span className={tot >= 0 ? 'up' : 'down'}>{signedPct(tot)}</span> durante la campaña, frente a las mismas fechas de {+camp.fecha_inicio.slice(0, 4) - 1}.</>
                  : <>{scopeName}: <span className={tot >= 0 ? 'up' : 'down'}>{signedPct(tot)}</span> {what} en {labelB} frente a {labelA}.</>}
              </h2>
              {best && worst && panelCods.length > 1 && (
                <p className="lede small">Donde más sube: <b>{data.muniByCod.get(best[0])!.municipio}</b> ({signedPct(best[1])}). Donde más baja: <b>{data.muniByCod.get(worst[0])!.municipio}</b> ({signedPct(worst[1])}).</p>
              )}
            </>
          )}
        </div>

        <Card title="Qué comparamos">
          <div className="ad-pickers">
            <label className="field">
              <span>Campaña</span>
              <select value={f.camp} onChange={(e) => {
                const c = campanas.find((x) => x.campana_id === e.target.value);
                setF(c ? { camp: c.campana_id, mercado: c.mercado_id, isla: '', municipio: '' } : { camp: '' });
              }}>
                <option value="">Sin campaña: elegir periodos</option>
                {campanas.map((c) => <option key={c.campana_id} value={c.campana_id}>{c.campana}</option>)}
              </select>
            </label>
            {!camp && (
              <div className="ad-row">
                <label className="field">
                  <span>Antes</span>
                  <select value={antesKey} onChange={(e) => setF({ antes: e.target.value })}>
                    {!antesKey && <option value="">Elige un periodo</option>}
                    {periodOptions}
                  </select>
                </label>
                <span className="ad-arrow" aria-hidden>→</span>
                <label className="field">
                  <span>Después</span>
                  <select value={f.periodo} onChange={(e) => setF({ periodo: e.target.value, antes: '' })}>{periodOptions}</select>
                </label>
              </div>
            )}
          </div>
          {camp ? (
            <p className="note">
              {camp.campana}: {mk?.nombre} en {listY(camp.islas)}, del {dmy(camp.fecha_inicio)} al {dmy(camp.fecha_fin)}, frente a las mismas fechas del año anterior. {camp.nota}.
            </p>
          ) : (
            <p className="note">Por defecto, "Antes" es el mismo periodo del año anterior. Se respetan el mercado y la isla elegidos arriba.</p>
          )}
        </Card>

        {err && <Card title="Comparación"><Empty>No se ha podido calcular la comparación. Prueba a recargar la página.</Empty></Card>}
        {!antesKey && !camp && (
          <Card title="Comparación"><Empty>No hay datos del año anterior para {per.label}: la serie empieza en noviembre de 2024. Elige otro periodo en "Antes".</Empty></Card>
        )}

        {(antesKey || camp) && !err && (
          <div className="kpis three">
            <div className="kpi"><span className="kpi-label">Antes</span><strong>{A ? fmt(totA) : '…'}</strong><p>{capitalize(what)} al día · {labelA}</p></div>
            <div className="kpi"><span className="kpi-label">Después</span><strong>{B && A ? fmt(totB) : '…'}</strong><p>{capitalize(what)} al día · {labelB}</p></div>
            <div className="kpi"><span className="kpi-label">Diferencia</span><strong className={tot == null ? 'muted' : tot >= 0 ? 'up' : 'down'}>{A && B ? signedPct(tot) : '…'}</strong><p>{tot == null ? '' : tot >= 0 ? 'Más' : 'Menos'} {what} que antes.</p></div>
          </div>
        )}

        {(antesKey || camp) && !err && (
          <Card
            title="Municipio a municipio"
            subtitle={`${capitalize(what)} medios al día. Presión: visitantes por cada 100 residentes en el periodo de después. Haz clic en una columna para ordenar; el CSV incluye también la presión de antes.`}
            actions={A && B ? (
              <button className="btn btn-sm" onClick={() => downloadCsv(`antes-despues_${scopeName}.csv`, [
                ['Municipio', 'Isla', `Antes (${labelA})`, `Después (${labelB})`, 'Diferencia %', 'Presión antes', 'Presión después'],
                ...rows.map((r) => [r.nombre, data.muniByCod.get(r.c)!.isla, Math.round(r.a), Math.round(r.b), r.d == null ? '' : r.d.toFixed(1), r.pa == null ? '' : r.pa.toFixed(1), r.pb == null ? '' : r.pb.toFixed(1)]),
              ])}>CSV</button>
            ) : undefined}
          >
            {!A || !B ? <Skeleton h={260} /> : (
              <>
                <table className="data-table">
                  <thead><tr>{th('nombre', 'Municipio')}{th('a', 'Antes')}{th('b', 'Después')}{th('d', 'Dif.')}{th('pb', 'Presión')}</tr></thead>
                  <tbody>
                    {shown.map((r) => (
                      <tr key={r.c} className={r.c === f.municipio ? 'sel' : ''} onClick={() => setF({ municipio: f.municipio === r.c ? '' : r.c })}>
                        <td>{r.nombre}</td><td>{fmt(r.a)}</td><td>{fmt(r.b)}</td>
                        <td className={r.d == null ? 'muted' : r.d >= 0 ? 'up cell-up' : 'down cell-down'}>{r.d == null ? '—' : signedPct(r.d)}</td>
                        <td title={`Antes: ${fmt1(r.pa)}`}>{fmt1(r.pb)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {rows.length > 10 && <button className="btn-link see-all" onClick={() => setAll((x) => !x)}>{all ? 'Ver solo los 10 primeros' : `Ver los ${rows.length}`}</button>}
                <p className="note">"—": menos de {MIN_BASE} {what} al día antes; el porcentaje no sería fiable.</p>
              </>
            )}
          </Card>
        )}
        <footer className="sources">
          Límites municipales: IGN. Viviendas: Censo INE 2011. Presencia y vivienda vacacional: datos sintéticos de demostración.
        </footer>
      </aside>
    </div>
  );
}
