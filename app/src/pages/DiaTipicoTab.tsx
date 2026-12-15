import { useEffect, useMemo, useRef, useState } from 'react';
import type { MapViewState } from '@deck.gl/core';
import type { AppData } from '../data/model';
import type { Filters } from '../lib/state';
import { useScope } from '../lib/scope';
import { runSql } from '../lib/carto';
import { POB } from '../lib/colors';
import { fmt, pct, signedPct } from '../lib/format';
import MunicipiosMap, { CANARIAS_BOUNDS, INITIAL_VIEW, islandBounds, type FitRequest } from '../components/MunicipiosMap';
import { Card, Chart, Empty, Segmented, Skeleton } from '../components/ui';
import Legend from '../components/Legend';

type SetF = (p: Partial<Filters>) => void;
type TipoDia = 'Laborable' | 'Fin de semana y festivo';

interface HourRow {
  cod_ine: string; tipo_dia: TipoDia; hora: number;
  residentes: number; habituales: number; turistas: number; exc_llegados: number; exc_fuera: number; presentes: number;
}

const cache = new Map<string, Promise<HourRow[]>>();
function horaria(d0: string, d1: string) {
  const k = `${d0}|${d1}`;
  if (!cache.has(k)) cache.set(k, runSql<HourRow>('horaria', { d0, d1 }).catch((e) => { cache.delete(k); throw e; }));
  return cache.get(k)!;
}

/** Fixed diverging scale: change vs 03:00 */
const DIV_BREAKS = [-20, -10, -3, 3, 10, 20];
const DIV_RAMP = ['#2f5f8f', '#6f9cc8', '#bcd4ea', '#f3f2ee', '#f7cfa0', '#ec9350', '#b8521c'];
const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;

export default function DiaTipicoTab({ data, f, setF, fit, autoplay = false }: { data: AppData; f: Filters; setF: SetF; fit: FitRequest; autoplay?: boolean }) {
  const s = useScope(data, f);
  const per = data.periodoByKey.get(f.periodo)!;
  const [view, setView] = useState<MapViewState>(INITIAL_VIEW);
  const [tipo, setTipo] = useState<TipoDia>('Laborable');
  const [hora, setHora] = useState(11);
  const [playing, setPlaying] = useState(false);
  const [rows, setRows] = useState<HourRow[] | null>(null);
  const [err, setErr] = useState(false);

  useEffect(() => {
    let stale = false;
    setRows(null); setErr(false);
    horaria(per.d0, per.d1).then((r) => !stale && setRows(r)).catch(() => !stale && setErr(true));
    return () => { stale = true; };
  }, [per.d0, per.d1]);

  // in Presentar mode the day plays by itself, from midnight
  useEffect(() => { if (autoplay && rows) { setHora(0); setPlaying(true); } }, [autoplay, rows]);

  // player
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setHora((h) => (h + 1) % 24), 650);
    return () => clearInterval(t);
  }, [playing]);

  // Esc clears the selected municipality
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && f.municipio && setF({ municipio: '' });
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [f.municipio, setF]);

  /** cod -> 24 rows for the chosen day type */
  const byCod = useMemo(() => {
    const m = new Map<string, HourRow[]>();
    for (const r of rows ?? []) {
      if (r.tipo_dia !== tipo) continue;
      if (!m.has(r.cod_ine)) m.set(r.cod_ine, Array(24));
      m.get(r.cod_ine)![r.hora] = r;
    }
    return m;
  }, [rows, tipo]);

  const values = useMemo(() => {
    const out = new Map<string, number>();
    for (const [cod, hs] of byCod) if (hs[3]?.presentes) out.set(cod, (hs[hora].presentes / hs[3].presentes - 1) * 100);
    return out;
  }, [byCod, hora]);

  const inScope = useMemo(() => (cod: string) => s.mapCods.has(cod), [s.mapCods]);

  const totalByHour = (cods: Iterable<string>) => {
    const t = Array(24).fill(0);
    for (const c of cods) byCod.get(c)?.forEach((r, h) => { t[h] += r.presentes; });
    return t;
  };
  const scopeTotals = useMemo(() => totalByHour(s.panelCods), [byCod, s.panelCods]); // eslint-disable-line react-hooks/exhaustive-deps
  const islandScopeTotals = useMemo(() => totalByHour(s.mapCods), [byCod, s.mapCods]); // eslint-disable-line react-hooks/exhaustive-deps

  const movers = useMemo(() => {
    const list = [...s.mapCods].map((c) => {
      const hs = byCod.get(c);
      return { c, v: hs?.[3]?.presentes ? (hs[11].presentes / hs[3].presentes - 1) * 100 : 0 };
    }).sort((a, b) => b.v - a.v);
    return { up: list.slice(0, 5), down: list.slice(-5).reverse() };
  }, [byCod, s.mapCods]);

  const [localFit, setLocalFit] = useState<FitRequest | undefined>(undefined);
  // a new global fit (island filter, search) always wins over a local one
  useEffect(() => setLocalFit(undefined), [fit.seq]);
  const fitNow = localFit ?? fit;
  const verTodo = () => setLocalFit({ bounds: (f.isla && islandBounds(data).get(f.isla)) || CANARIAS_BOUNDS, seq: Date.now() });

  const tooltip = (cod: string) => {
    const m = data.muniByCod.get(cod)!;
    const hs = byCod.get(cod);
    if (!hs) return <><b>{m.municipio}</b></>;
    const ch = values.get(cod) ?? 0;
    return (
      <>
        <div className="tt-head"><b>{m.municipio}</b><span>{m.isla}</span></div>
        <div className="tt-row"><span>Personas a las {hh(hora)}</span><b>{fmt(hs[hora].presentes)}</b></div>
        <div className="tt-row"><span>A las 03:00</span><b>{fmt(hs[3].presentes)}</b></div>
        <p className="tt-sent">{hora === 3 ? 'Hora de referencia.' : `${signedPct(ch)} frente a las 03:00.`}</p>
      </>
    );
  };

  const tipoTxt = tipo === 'Laborable' ? 'un día laborable' : 'un fin de semana o festivo';
  const nowTotal = scopeTotals[hora], refTotal = scopeTotals[3];

  return (
    <div className="tab-body">
      <div className="map-area">
        <MunicipiosMap data={data} viewState={view} onViewStateChange={setView} fit={fitNow} values={values}
          ramp={DIV_RAMP} breaks={DIV_BREAKS} inScope={inScope} selected={f.municipio}
          onSelect={(cod) => setF({ municipio: f.municipio === cod ? '' : cod })} tooltip={tooltip} idSuffix="h">
          <div className="map-controls tl">
            <Segmented label="Tipo de día" value={tipo} onChange={setTipo}
              options={[{ value: 'Laborable', label: 'Laborable' }, { value: 'Fin de semana y festivo', label: 'Fin de semana y festivo' }]} />
          </div>
          <button className="map-btn tr" onClick={verTodo}>{f.isla ? `Ver ${f.isla}` : 'Ver todo Canarias'}</button>
          <div className="player">
            <button className="play" onClick={() => setPlaying((p) => !p)} aria-label={playing ? 'Pausa' : 'Reproducir'}>
              {playing
                ? <svg width="14" height="14" viewBox="0 0 14 14"><rect x="2" y="1" width="3.5" height="12" rx="1" fill="currentColor" /><rect x="8.5" y="1" width="3.5" height="12" rx="1" fill="currentColor" /></svg>
                : <svg width="14" height="14" viewBox="0 0 14 14"><path d="M3 1.5v11l9.5-5.5z" fill="currentColor" /></svg>}
            </button>
            <span className="player-hour">{hh(hora)}</span>
            <input type="range" min={0} max={23} step={1} value={hora} aria-label="Hora"
              onChange={(e) => { setPlaying(false); setHora(+e.target.value); }} />
            <div className="player-ticks" aria-hidden>{[0, 3, 6, 9, 12, 15, 18, 21].map((h) => <span key={h} style={{ left: `${(h / 23) * 100}%` }}>{hh(h)}</span>)}</div>
          </div>
          <Legend title="Cambio frente a las 03:00" breaks={DIV_BREAKS} ramp={DIV_RAMP} percent signed note="Escala fija" />
          {!rows && !err && <div className="map-loading">Cargando el día típico…</div>}
        </MunicipiosMap>
      </div>

      <aside className="panel">
        <div className="headline">
          <p className="crumbs">{s.labelLong} · {per.label} · {tipo === 'Laborable' ? 'laborable' : 'fin de semana y festivo'}</p>
          {rows && (
            <h2>
              A las {hh(hora)} hay {fmt(nowTotal)} personas en {s.label}
              {hora !== 3 ? `, ${signedPct((nowTotal / (refTotal || 1) - 1) * 100)} frente a las 03:00.` : '.'}
            </h2>
          )}
        </div>
        <p className="note top-note">Presencia por hora en un día típico del periodo. No se desglosa por mercado: incluye residentes, visitantes regulares y visitantes.</p>

        {err && <Card title="Un día típico"><Empty>No se ha podido cargar la presencia por hora. Prueba a recargar la página.</Empty></Card>}

        {f.municipio && rows && <MunicipioHoras data={data} f={f} hs={byCod.get(f.municipio)!} tipoTxt={tipoTxt} perLabel={per.label} hora={hora} />}

        <Card
          title={`¿Se vacía ${f.isla || 'Canarias'} de noche?`}
          subtitle={`Personas presentes a cada hora en ${f.isla || 'Canarias'}. El eje empieza en cero.`}
        >
          {!rows ? <Skeleton h={180} /> : <NightChart totals={islandScopeTotals} hora={hora} />}
          {rows && <FlatSentence totals={islandScopeTotals} scope={f.isla || 'Canarias'} />}
        </Card>

        <Card title="Quién gana y quién pierde gente por la mañana" subtitle={`Cambio de 03:00 a 11:00 · ${f.isla || 'Canarias'} · ${tipoTxt}`}>
          {!rows ? <Skeleton h={180} /> : (
            <div className="movers">
              {[{ t: 'Más gente', l: movers.up, cls: 'up' }, { t: 'Menos gente', l: movers.down, cls: 'down' }].map(({ t, l, cls }) => (
                <div key={t}>
                  <h4 className="ficha-h4">{t}</h4>
                  <ol>
                    {l.map((x) => (
                      <li key={x.c}>
                        <button className="mover" onClick={() => setF({ municipio: x.c })}>
                          <span>{data.muniByCod.get(x.c)!.municipio}</span>
                          <b className={cls}>{signedPct(x.v)}</b>
                        </button>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          )}
        </Card>

        {!f.municipio && (
          <Card title="Un municipio, hora a hora">
            <Empty>Haz clic en un municipio del mapa (o búscalo arriba) para ver cómo cambia su población a lo largo del día.</Empty>
          </Card>
        )}

        <footer className="sources">
          Límites municipales: IGN. Viviendas: Censo INE 2011. Presencia y vivienda vacacional: datos sintéticos de demostración.
        </footer>
      </aside>
    </div>
  );
}

function NightChart({ totals, hora }: { totals: number[]; hora: number }) {
  const option: any = {
    grid: { left: 62, right: 14, top: 14, bottom: 26 },
    tooltip: { trigger: 'axis', valueFormatter: (v: number) => fmt(v) },
    xAxis: { type: 'category', data: totals.map((_, h) => hh(h)), boundaryGap: false, axisTick: { show: false }, axisLabel: { fontSize: 10, interval: 2 } },
    yAxis: { type: 'value', min: 0, axisLabel: { fontSize: 10, formatter: (v: number) => fmt(v) }, splitLine: { lineStyle: { color: '#eef0f3' } } },
    series: [{
      type: 'line', data: totals.map(Math.round), symbol: 'none', lineStyle: { color: '#0b2a4a', width: 2.5 },
      areaStyle: { color: 'rgba(11,42,74,0.06)' },
      markLine: { symbol: 'none', silent: true, label: { show: false }, lineStyle: { color: '#f1c232', width: 2, type: 'solid' }, data: [{ xAxis: hh(hora) }] },
    }],
  };
  return <Chart option={option} height={180} />;
}

function FlatSentence({ totals, scope }: { totals: number[]; scope: string }) {
  const mx = Math.max(...totals), mn = Math.min(...totals);
  const avg = totals.reduce((a, b) => a + b, 0) / 24;
  const spread = ((mx - mn) / (avg || 1)) * 100;
  return (
    <p className="lede small">
      {spread < 1
        ? <>No: en {scope} hay unas <b>{fmt(avg)}</b> personas a todas las horas. Lo que cambia es dónde está cada una.</>
        : <>Entre la hora con menos gente y la de más hay una diferencia del {pct(spread)} en {scope}.</>}
    </p>
  );
}

function MunicipioHoras({ data, f, hs, tipoTxt, perLabel, hora }: {
  data: AppData; f: Filters; hs: HourRow[]; tipoTxt: string; perLabel: string; hora: number;
}) {
  const muni = data.muniByCod.get(f.municipio)!;
  const chartRef = useRef(null);
  if (!hs) return null;
  const tot = hs.map((r) => r.presentes);
  const hMin = tot.indexOf(Math.min(...tot)), hMax = tot.indexOf(Math.max(...tot));
  const ch = (tot[hMax] / (tot[hMin] || 1) - 1) * 100;
  const r13 = hs[13];
  const area = (name: string, color: string, vals: number[]) => ({
    name, type: 'line', stack: 'h', symbol: 'none', lineStyle: { width: 0 }, areaStyle: { color, opacity: 0.92 }, itemStyle: { color }, data: vals.map(Math.round),
  });
  const option: any = {
    grid: { left: 58, right: 14, top: 30, bottom: 26 },
    legend: { top: 0, left: 0, itemWidth: 12, itemHeight: 8, textStyle: { fontSize: 11 } },
    tooltip: { trigger: 'axis', valueFormatter: (v: number) => fmt(v) },
    xAxis: { type: 'category', data: hs.map((_, h) => hh(h)), boundaryGap: false, axisTick: { show: false }, axisLabel: { fontSize: 10, interval: 2 } },
    yAxis: { type: 'value', min: 0, axisLabel: { fontSize: 10, formatter: (v: number) => fmt(v) }, splitLine: { lineStyle: { color: '#eef0f3' } } },
    series: [
      area('Residentes', POB.residentes, hs.map((r) => r.residentes)),
      area('Visitantes regulares', POB.regulares, hs.map((r) => r.habituales)),
      { ...area('Visitantes', POB.visitantes, hs.map((r) => r.turistas)),
        markLine: { symbol: 'none', silent: true, label: { show: false }, lineStyle: { color: '#0b2a4a', width: 1.5 }, data: [{ xAxis: hh(hora) }] } },
    ],
  };
  return (
    <section className="card ficha" ref={chartRef}>
      <header className="ficha-head">
        <div>
          <p className="ficha-kicker">Hora a hora</p>
          <h3>{muni.municipio}</h3>
          <p className="card-sub">{muni.isla} · {perLabel}</p>
        </div>
      </header>
      <p className="lede">
        En {tipoTxt} de {perLabel}, {muni.municipio} pasa de <b>{fmt(tot[hMin])}</b> personas a las {hh(hMin)} a <b>{fmt(tot[hMax])}</b> a las {hh(hMax)} ({signedPct(ch)}).
      </p>
      <Chart option={option} height={200} />
      <p className="lede small">
        {r13.exc_llegados > r13.exc_fuera
          ? <>A mediodía recibe <b>{fmt(r13.exc_llegados)}</b> visitantes de excursión alojados en otros municipios de {muni.isla}.</>
          : <>A mediodía, <b>{fmt(r13.exc_fuera)}</b> de sus visitantes están de excursión en otros municipios.</>}
      </p>
    </section>
  );
}
