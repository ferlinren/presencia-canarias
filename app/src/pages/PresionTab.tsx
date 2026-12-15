import { useEffect, useMemo, useState } from 'react';
import type { MapViewState } from '@deck.gl/core';
import { VectorTileLayer } from '@deck.gl/carto';
import { vectorTableSource } from '@carto/api-client';
import { PRINCIPAL_CANDIDATOS, visitantes, ISLAS, type AppData, type PresRow } from '../data/model';
import type { Filters } from '../lib/state';
import { useScope } from '../lib/scope';
import { cartoConfig, runSql } from '../lib/carto';
import SQL from '../data/sql.json';
import { hexToRgb } from '../lib/colors';
import { fmt, fmt1, pct, signedPct } from '../lib/format';
import MunicipiosMap, { CANARIAS_BOUNDS, INITIAL_VIEW, islandBounds, type FitRequest } from '../components/MunicipiosMap';
import { Card, Chart, Segmented, Skeleton } from '../components/ui';
import { downloadCsv } from '../lib/download';

type SetF = (p: Partial<Filters>) => void;

export const NIVEL_BREAKS = [10, 40, 100];
export const NIVEL_RAMP = ['#d9ead3', '#93c47d', '#e69138', '#990000'];
export const NIVELES = ['Baja', 'Media', 'Alta', 'Muy alta'];
const nivelOf = (p: number) => (p < 10 ? 0 : p < 40 ? 1 : p < 100 ? 2 : 3);

const ESTADOS: Record<string, string> = { Activa: '#6aa84f', 'Baja ocupación': '#f1c232', 'Posible vacía': '#cc0000' };
const ISLA_COLORS: Record<string, string> = {
  Lanzarote: '#8c564b', Fuerteventura: '#e0a400', 'Gran Canaria': '#1f77b4', Tenerife: '#2ca02c',
  'La Gomera': '#9467bd', 'La Palma': '#d62728', 'El Hierro': '#17becf',
};

interface VivRow { cod_ine: string; estado: string; n: number; plazas: number }
let vivPromise: Promise<VivRow[]> | null = null;

const presion = (r?: PresRow) => (r && r.residentes ? (visitantes(r) / r.residentes) * 100 : null);

export default function PresionTab({ data, f, setF, fit }: { data: AppData; f: Filters; setF: SetF; fit: FitRequest }) {
  const s = useScope(data, f);
  const per = data.periodoByKey.get(f.periodo)!;
  const [view, setView] = useState<MapViewState>(INITIAL_VIEW);
  const [capa, setCapa] = useState<'presion' | 'vivienda'>('presion');
  const [viv, setViv] = useState<VivRow[] | null>(null);

  useEffect(() => { (vivPromise ??= runSql<VivRow>('vivienda_mun')).then(setViv).catch(() => setViv([])); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && f.municipio && setF({ municipio: '' });
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [f.municipio, setF]);

  const byCod = data.pres.get(f.periodo)!;
  const prevByCod = per.prevKey ? data.pres.get(per.prevKey) : undefined;
  const values = useMemo(() => {
    const m = new Map<string, number>();
    for (const [c, r] of byCod) { const p = presion(r); if (p != null) m.set(c, p); }
    return m;
  }, [byCod]);

  const [localFit, setLocalFit] = useState<FitRequest | undefined>(undefined);
  // a new global fit (island filter, search) always wins over a local one
  useEffect(() => setLocalFit(undefined), [fit.seq]);
  const fitNow = localFit ?? fit;

  const points = useMemo(() => new VectorTileLayer({
    id: 'vivienda',
    data: vectorTableSource({ ...cartoConfig, tableName: SQL._tables[0], columns: ['estado'] }),
    pointRadiusUnits: 'pixels',
    getPointRadius: 2.4,
    pointRadiusMinPixels: 1.5,
    getFillColor: (ft: any) => [...hexToRgb(ESTADOS[ft.properties.estado] ?? '#999999'), 215],
    stroked: false,
    pickable: false,
  } as any), []);

  // scope aggregates
  const scopeRows = s.panelCods.map((c) => byCod.get(c)).filter(Boolean) as PresRow[];
  const local = s.cur.residentes + s.cur.habituales;
  const presentes = local + s.cur.visitantes;
  const pLocal = presentes ? (local / presentes) * 100 : 0;
  const presScope = s.cur.residentes ? (s.cur.visitantes / s.cur.residentes) * 100 : 0;
  const presPrev = s.prev && s.prev.residentes ? (s.prev.visitantes / s.prev.residentes) * 100 : null;

  const top10 = [...s.mapCods].map((c) => {
    const r = byCod.get(c);
    const p = presion(r) ?? 0;
    const pp = presion(prevByCod?.get(c));
    const main = r ? [...PRINCIPAL_CANDIDATOS].sort((a, b) => r[b] - r[a])[0] : null;
    return { c, p, y: pp ? ((p - pp) / pp) * 100 : null, main };
  }).sort((a, b) => b.p - a.p).slice(0, 10);
  const maxP = top10[0]?.p || 1;

  // vivienda aggregates
  const vivByCod = useMemo(() => {
    const m = new Map<string, Record<string, { n: number; plazas: number }>>();
    for (const r of viv ?? []) {
      if (!m.has(r.cod_ine)) m.set(r.cod_ine, {});
      m.get(r.cod_ine)![r.estado] = { n: r.n, plazas: r.plazas };
    }
    return m;
  }, [viv]);
  const vSum = (cods: string[]) => {
    const t = { total: 0, plazas: 0, baja: 0, vacia: 0, plazasVacia: 0 };
    for (const c of cods) {
      const e = vivByCod.get(c) ?? {};
      for (const [k, v] of Object.entries(e)) {
        t.total += v.n; t.plazas += v.plazas;
        if (k === 'Baja ocupación') t.baja += v.n;
        if (k === 'Posible vacía') { t.vacia += v.n; t.plazasVacia += v.plazas; }
      }
    }
    return t;
  };
  const vs = vSum(s.panelCods);

  const tooltip = (cod: string) => {
    const m = data.muniByCod.get(cod)!;
    const r = byCod.get(cod);
    const p = presion(r);
    const v = vSum([cod]);
    return (
      <>
        <div className="tt-head"><b>{m.municipio}</b><span>{m.isla}</span></div>
        <div className="tt-row"><span>Presión turística</span><b>{fmt1(p)}</b></div>
        <div className="tt-row"><span>Nivel</span><b>{p == null ? '—' : NIVELES[nivelOf(p)]}</b></div>
        <div className="tt-row"><span>Viviendas vacacionales</span><b>{fmt(v.total)}</b></div>
        <p className="tt-sent">{p == null ? '' : `${fmt(p)} visitantes por cada 100 residentes.`}</p>
      </>
    );
  };

  const scatter: any = {
    grid: { left: 44, right: 16, top: 58, bottom: 40 },
    legend: { top: 0, left: 0, itemWidth: 10, itemHeight: 10, textStyle: { fontSize: 10.5 }, data: ISLAS.filter((i) => !f.isla || i === f.isla) },
    tooltip: {
      formatter: (p: any) => `<b>${p.data[3]}</b><br/>Presión: ${fmt1(p.data[0])}<br/>Baja ocupación o posible vacía: ${pct(p.data[1])}<br/>Viviendas: ${fmt(p.data[2])}`,
    },
    xAxis: { type: 'value', name: 'Presión turística', nameLocation: 'middle', nameGap: 26, nameTextStyle: { fontSize: 11 }, axisLabel: { fontSize: 10 }, splitLine: { lineStyle: { color: '#eef0f3' } } },
    yAxis: { type: 'value', max: 100, axisLabel: { fontSize: 10, formatter: '{value} %' }, splitLine: { lineStyle: { color: '#eef0f3' } } },
    series: ISLAS.filter((i) => !f.isla || i === f.isla).map((isla) => ({
      name: isla, type: 'scatter',
      itemStyle: { color: ISLA_COLORS[isla], opacity: 0.75, borderColor: '#fff', borderWidth: 0.5 },
      symbolSize: (d: number[]) => Math.min(34, Math.max(5, Math.sqrt(d[2]) * 0.55)),
      data: data.municipios.filter((m) => m.isla === isla).map((m) => {
        const v = vSum([m.cod_ine]);
        const p = presion(byCod.get(m.cod_ine));
        return v.total && p != null ? [p, ((v.baja + v.vacia) / v.total) * 100, v.total, m.municipio] : null;
      }).filter(Boolean),
    })),
  };

  return (
    <div className="tab-body">
      <div className="map-area">
        <MunicipiosMap data={data} viewState={view} onViewStateChange={setView} fit={fitNow} values={values}
          ramp={NIVEL_RAMP} breaks={NIVEL_BREAKS} inScope={(c) => s.mapCods.has(c)} selected={f.municipio}
          onSelect={(cod) => setF({ municipio: f.municipio === cod ? '' : cod })} tooltip={tooltip} idSuffix="pr"
          extraLayers={capa === 'vivienda' ? [points] : []} fillAlpha={capa === 'vivienda' ? 70 : undefined}>
          <div className="map-controls tl">
            <Segmented label="Capa" value={capa} onChange={setCapa}
              options={[{ value: 'presion', label: 'Presión turística' }, { value: 'vivienda', label: 'Vivienda vacacional' }]} />
          </div>
          <button className="map-btn tr" onClick={() => setLocalFit({ bounds: (f.isla && islandBounds(data).get(f.isla)) || CANARIAS_BOUNDS, seq: Date.now() })}>
            {f.isla ? `Ver ${f.isla}` : 'Ver todo Canarias'}
          </button>
          {capa === 'presion' ? (
            <div className="legend">
              <div className="legend-title">Nivel de presión</div>
              <ul>{NIVELES.map((n, i) => <li key={n}><i style={{ background: NIVEL_RAMP[i] }} />{n} <span className="muted">({['< 10', '10 – 40', '40 – 100', '≥ 100'][i]})</span></li>)}</ul>
              <div className="legend-note fixed">Visitantes por cada 100 residentes · escala fija</div>
            </div>
          ) : (
            <div className="legend">
              <div className="legend-title">Viviendas vacacionales</div>
              <ul>{Object.entries(ESTADOS).map(([k, c]) => <li key={k}><i className="round" style={{ background: c }} />{k}</li>)}</ul>
              <div className="legend-note fixed">Al alejar el mapa se muestra una muestra de puntos</div>
            </div>
          )}
        </MunicipiosMap>
      </div>

      <aside className="panel">
        <div className="headline">
          <p className="crumbs">{s.labelLong} · {per.label}</p>
          <h2>En {per.label}, de cada 100 personas presentes en {s.label}, {Math.round(pLocal)} son residentes o visitantes regulares y {100 - Math.round(pLocal)} son visitantes.</h2>
        </div>

        <div className="kpis three">
          <div className="kpi"><span className="kpi-label">Peso local</span><strong>{pct(pLocal)}</strong><p>Residentes y visitantes regulares sobre el total presente.</p></div>
          <div className="kpi"><span className="kpi-label">Presión turística</span><strong>{fmt1(presScope)}</strong><p>Visitantes por cada 100 residentes · nivel {NIVELES[nivelOf(presScope)].toLowerCase()}.</p></div>
          <div className="kpi"><span className="kpi-label">Frente a hace un año</span>
            {presPrev == null ? <><strong className="muted">—</strong><p>Sin dato del año anterior.</p></> :
              <><strong className={presScope >= presPrev ? 'down' : 'up'}>{signedPct(((presScope - presPrev) / presPrev) * 100)}</strong><p>Cambio de la presión turística.</p></>}
          </div>
        </div>

        <Card
          title={`Los 10 municipios con más presión · ${f.isla || 'Canarias'}`}
          subtitle={`Visitantes por cada 100 residentes en ${per.label}, cambio frente al año anterior y mercado internacional principal.`}
          actions={<button className="btn btn-sm" onClick={() => downloadCsv(`presion_${f.isla || 'Canarias'}_${f.periodo}.csv`, [
            ['Municipio', 'Isla', 'Presión turística', 'Nivel', 'Visitantes al día', 'Residentes', 'Peso local %', 'Viviendas vacacionales', 'Posible vacía'],
            ...[...s.mapCods].map((c) => {
              const r = byCod.get(c)!; const p = presion(r) ?? 0; const v = vSum([c]);
              const vis = visitantes(r);
              return [data.muniByCod.get(c)!.municipio, data.muniByCod.get(c)!.isla, p.toFixed(1), NIVELES[nivelOf(p)], Math.round(vis), Math.round(r.residentes),
                (((r.residentes + r.habituales) / (r.residentes + r.habituales + vis)) * 100).toFixed(1), v.total, v.vacia];
            }).sort((a, b) => +b[2] - +a[2]),
          ])}>CSV</button>}
        >
          <ol className="hbars">
            {top10.map((t) => (
              <li key={t.c}>
                <button className={`hbar presion ${t.c === f.municipio ? 'sel' : ''}`} onClick={() => setF({ municipio: f.municipio === t.c ? '' : t.c })}>
                  <span className="hbar-name">{data.muniByCod.get(t.c)!.municipio}{t.main && <span className="hbar-main"><i className="dot" style={{ background: data.mercadoById.get(t.main)!.color }} />{data.mercadoById.get(t.main)!.nombre}</span>}</span>
                  <span className="hbar-track"><span className="hbar-fill" style={{ width: `${(t.p / maxP) * 100}%`, background: NIVEL_RAMP[nivelOf(t.p)] }} /></span>
                  <span className="hbar-val">{fmt1(t.p)}</span>
                  <span className={`hbar-yoy ${t.y == null ? '' : t.y > 0 ? 'down' : 'up'}`}>{t.y == null ? '—' : signedPct(t.y)}</span>
                </button>
              </li>
            ))}
          </ol>
        </Card>

        <Card title={`Vivienda vacacional · ${s.label}`} subtitle="Viviendas registradas y su ocupación en los últimos 12 meses.">
          {!viv ? <Skeleton h={90} /> : (
            <div className="viv-kpis">
              <div><span className="kpi-label">Viviendas registradas</span><strong>{fmt(vs.total)}</strong><p>{fmt(vs.plazas)} plazas</p></div>
              <div><span className="kpi-label">Baja ocupación</span><strong>{fmt(vs.baja)}</strong><p>{pct((vs.baja / (vs.total || 1)) * 100)} del total</p></div>
              <div><span className="kpi-label">Posible vacía</span><strong>{fmt(vs.vacia)}</strong><p>{pct((vs.vacia / (vs.total || 1)) * 100)} · {fmt(vs.plazasVacia)} plazas</p></div>
            </div>
          )}
          <p className="note neutral">Una vivienda con pocas noches registradas no está necesariamente vacía (puede tener uso propio).</p>
        </Card>

        <Card title="Presión y ocupación de la vivienda vacacional" subtitle="Cada burbuja es un municipio; su tamaño, el número de viviendas vacacionales. Eje vertical: % en baja ocupación o posible vacía.">
          {!viv ? <Skeleton h={260} /> : <Chart option={scatter} height={280} />}
        </Card>

        {scopeRows.length === 0 && <p className="note">No hay datos para esta selección.</p>}
        <footer className="sources">
          Límites municipales: IGN. Viviendas: Censo INE 2011. Presencia y vivienda vacacional: datos sintéticos de demostración.
        </footer>
      </aside>
    </div>
  );
}
