import { useEffect, useState } from 'react';
import type { AppData, MercadoId } from '../data/model';
import { MERCADO_IDS, yoy, ISLAS } from '../data/model';
import type { Filters } from '../lib/state';
import { internacionales, popTotal, principal, popValue, type Scope } from '../lib/scope';
import { fmt, fmt1, pct, signedPct, monthName, listY, capitalize } from '../lib/format';
import { POB } from '../lib/colors';
import { runSql } from '../lib/carto';
import { Card, Chart, Empty, Skeleton } from './ui';

type SetF = (p: Partial<Filters>) => void;

const popColor = (data: AppData, f: Filters, m: MercadoId | null = f.mercado) =>
  f.poblacion === 'residentes' ? POB.residentes : (f.poblacion === 'todos' || f.poblacion === 'composicion') ? '#5a4796' : m ? data.mercadoById.get(m)!.color : '#e0a400';

const popNoun = (f: Filters, data: AppData) =>
  f.poblacion === 'residentes' ? 'residentes' : (f.poblacion === 'todos' || f.poblacion === 'composicion') ? 'personas presentes'
    : f.mercado ? data.mercadoById.get(f.mercado)!.gentilicio : 'visitantes';

function VisitorsOnly({ setF, what = 'visitantes' }: { setF: SetF; what?: string }) {
  return (
    <Empty action={<button className="btn-link" onClick={() => setF({ poblacion: 'visitantes' })}>Ver visitantes</button>}>
      Este gráfico solo aplica a {what}. Ahora estás viendo otra población.
    </Empty>
  );
}

/* ---------------- KPIs ---------------- */

export function Kpis({ data, f, s }: { data: AppData; f: Filters; s: Scope }) {
  const m = f.mercado ? data.mercadoById.get(f.mercado)! : null;
  const cur = s.cur;
  const vis = m ? cur.byMercado[m.id] : cur.visitantes;
  const intl = internacionales(cur);
  const [p1, p2] = principal(cur);
  const per = data.periodoByKey.get(f.periodo)!;
  const prevLabel = per.prevKey ? data.periodoByKey.get(per.prevKey)!.label : null;
  const prevVis = s.prev ? (m ? s.prev.byMercado[m.id] : s.prev.visitantes) : null;
  const v = yoy(vis, prevVis);
  const cuota = cur.visitantes ? (vis / cur.visitantes) * 100 : 0;
  const tenths = Math.round((intl / (cur.visitantes || 1)) * 10);

  return (
    <div className="kpis">
      <div className="kpi kpi-main">
        <span className="kpi-label">{m ? `${capitalize(m.gentilicio)} al día` : 'Visitantes medios al día'}</span>
        <strong>{fmt(vis)}</strong>
        <p>{m ? `El ${pct(cuota)} de los visitantes de ${s.label}.` : `Media diaria en ${s.periodoLabel}. Es un indicador de afluencia, no un censo.`}</p>
      </div>
      <div className="kpi">
        <span className="kpi-label">Internacionales</span>
        <strong>{pct((intl / (cur.visitantes || 1)) * 100)}</strong>
        <p>{tenths} de cada 10 visitantes vienen del extranjero.</p>
      </div>
      <div className="kpi">
        <span className="kpi-label">Mercado principal</span>
        <strong className="kpi-text"><i className="dot" style={{ background: data.mercadoById.get(p1)!.color }} />{data.mercadoById.get(p1)!.nombre}</strong>
        <p>{pct((cur.byMercado[p1] / (cur.visitantes || 1)) * 100)} de los visitantes. Le sigue {data.mercadoById.get(p2)!.nombre}.</p>
      </div>
      <div className="kpi">
        <span className="kpi-label">Frente a hace un año</span>
        {v == null ? (
          <><strong className="muted">—</strong><p>Sin dato del año anterior: la serie empieza en noviembre de 2024.</p></>
        ) : (
          <><strong className={v >= 0 ? 'up' : 'down'}>{signedPct(v)}</strong><p>{m ? capitalize(m.gentilicio) : 'Visitantes'} frente a {prevLabel}.</p></>
        )}
      </div>
      <div className="kpi">
        <span className="kpi-label">Estancia media</span>
        <strong>{fmt1(cur.estancia)} <small>noches</small></strong>
        <p>{m ? 'Media de todos los visitantes: no hay dato por mercado.' : 'Noches por visitante, media del periodo.'}</p>
      </div>
    </div>
  );
}

/* ---------------- Ranking de mercados ---------------- */

export function RankingMercados({ data, f, s, setF }: { data: AppData; f: Filters; s: Scope; setF: SetF }) {
  if (f.poblacion === 'residentes') return <Card title="Mercados"><VisitorsOnly setF={setF} /></Card>;
  const items = MERCADO_IDS.map((id) => ({
    m: data.mercadoById.get(id)!,
    v: s.cur.byMercado[id],
    y: s.prev ? yoy(s.cur.byMercado[id], s.prev.byMercado[id]) : null,
  })).sort((a, b) => b.v - a.v);
  const max = items[0]?.v || 1;
  return (
    <Card title="Mercados" subtitle={`Visitantes medios al día · ${s.label} · ${s.periodoLabel}. Haz clic en un mercado para verlo en el mapa.`}>
      <ol className="hbars">
        {items.map(({ m, v, y }) => (
          <li key={m.id}>
            <button className={`hbar ${f.mercado === m.id ? 'sel' : ''} ${f.mercado && f.mercado !== m.id ? 'dim' : ''}`}
              onClick={() => setF({ mercado: f.mercado === m.id ? null : m.id, poblacion: 'visitantes' })}>
              <span className="hbar-name">{m.nombre}</span>
              <span className="hbar-track"><span className="hbar-fill" style={{ width: `${(v / max) * 100}%`, background: m.color }} /></span>
              <span className="hbar-val">{fmt(v)}</span>
              <span className={`hbar-yoy ${y == null ? '' : y >= 0 ? 'up' : 'down'}`}>{y == null ? '—' : signedPct(y)}</span>
            </button>
          </li>
        ))}
      </ol>
      {!s.prev && <p className="note">La variación interanual aparece a partir de noviembre de 2025.</p>}
    </Card>
  );
}

/* ---------------- Estacionalidad (24 meses) ---------------- */

export function Estacionalidad({ data, f, s, mercados }: { data: AppData; f: Filters; s: Scope; mercados?: MercadoId[] }) {
  const cats = data.meses.slice(12).map((k) => monthName(+k.slice(5)).slice(0, 3));
  const series = (key: string, m: MercadoId | null) =>
    s.rows(key).reduce((acc, r) => acc + popValue(r, f.poblacion, m), 0);
  const compare = mercados && mercados.length === 2;
  let option: any;
  if (compare) {
    option = {
      grid: { left: 52, right: 12, top: 28, bottom: 24 },
      legend: { top: 0, left: 0, itemWidth: 12, itemHeight: 8, textStyle: { fontSize: 11 } },
      tooltip: { trigger: 'axis', valueFormatter: (v: number) => fmt(v) },
      xAxis: { type: 'category', data: cats, axisTick: { show: false }, axisLabel: { fontSize: 11, interval: 0 } },
      yAxis: { type: 'value', axisLabel: { fontSize: 10, formatter: (v: number) => fmt(v) }, splitLine: { lineStyle: { color: '#eef0f3' } } },
      series: mercados!.map((m) => ({
        name: data.mercadoById.get(m)!.nombre, type: 'bar', barGap: '10%',
        itemStyle: { color: data.mercadoById.get(m)!.color, borderRadius: [2, 2, 0, 0] },
        data: data.meses.slice(12).map((k) => Math.round(series(k, m))),
      })),
    };
  } else {
    const cur = data.meses.slice(12).map((k) => series(k, f.mercado));
    const prev = data.meses.slice(0, 12).map((k) => series(k, f.mercado));
    const top3 = [...cur].map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]).slice(0, 3).map((x) => x[1]);
    const color = popColor(data, f);
    const selIdx = data.meses.slice(12).indexOf(f.periodo);
    option = {
      grid: { left: 52, right: 12, top: 28, bottom: 24 },
      legend: { top: 0, left: 0, itemWidth: 12, itemHeight: 8, textStyle: { fontSize: 11 }, data: ['nov 25 – oct 26', 'nov 24 – oct 25'] },
      tooltip: { trigger: 'axis', valueFormatter: (v: number) => fmt(v) },
      xAxis: { type: 'category', data: cats, axisTick: { show: false }, axisLabel: { fontSize: 11, interval: 0 } },
      yAxis: { type: 'value', axisLabel: { fontSize: 10, formatter: (v: number) => fmt(v) }, splitLine: { lineStyle: { color: '#eef0f3' } } },
      series: [
        {
          name: 'nov 25 – oct 26', type: 'bar', barWidth: '62%',
          data: cur.map((v, i) => ({
            value: Math.round(v),
            itemStyle: {
              color, opacity: top3.includes(i) ? 1 : 0.42, borderRadius: [2, 2, 0, 0],
              borderColor: i === selIdx ? '#0b2a4a' : undefined, borderWidth: i === selIdx ? 1.5 : 0,
            },
          })),
        },
        { name: 'nov 24 – oct 25', type: 'line', data: prev.map(Math.round), symbol: 'circle', symbolSize: 4, lineStyle: { color: '#6b7684', width: 1.5 }, itemStyle: { color: '#6b7684' } },
      ],
    };
  }
  const what = compare ? 'Visitantes medios al día por mes' : `${capitalize(popNoun(f, data))} medios al día por mes`;
  return (
    <Card title="Estacionalidad · últimos 24 meses" subtitle={`${what} en ${s.label}. No depende del periodo elegido.${compare ? '' : ' En color intenso, los 3 meses más altos.'}`}>
      <Chart option={option} height={210} />
    </Card>
  );
}

/* ---------------- Origen nacional ---------------- */

export function OrigenNacional({ data, f, s, setF }: { data: AppData; f: Filters; s: Scope; setF: SetF }) {
  const [rows, setRows] = useState<{ isla: string; provincia: string; turistas_medios: number }[] | null>(null);
  useEffect(() => {
    let stale = false;
    setRows(null);
    runSql<any>('origen', { periodo: f.periodo }).then((r) => !stale && setRows(r)).catch(() => !stale && setRows([]));
    return () => { stale = true; };
  }, [f.periodo]);

  const applies = f.poblacion === 'visitantes' && (!f.mercado || f.mercado === 'peninsula');
  const isla = f.municipio ? data.muniByCod.get(f.municipio)!.isla : f.isla;
  const title = 'Origen nacional';
  if (f.poblacion !== 'visitantes') return <Card title={title}><VisitorsOnly setF={setF} what="visitantes de Península y Baleares" /></Card>;
  if (!applies)
    return (
      <Card title={title}>
        <Empty action={<button className="btn-link" onClick={() => setF({ mercado: 'peninsula' })}>Ver Península y Baleares</button>}>
          Este gráfico solo aplica a visitantes de Península y Baleares.
        </Empty>
      </Card>
    );
  if (!rows) return <Card title={title}><Skeleton h={190} /></Card>;
  const agg = new Map<string, number>();
  for (const r of rows) if (!isla || r.isla === isla) agg.set(r.provincia, (agg.get(r.provincia) ?? 0) + r.turistas_medios);
  const items = [...agg].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const total = [...agg.values()].reduce((a, b) => a + b, 0);
  const max = items[0]?.[1] || 1;
  const color = data.mercadoById.get('peninsula')!.color;
  return (
    <Card title={title} subtitle={`Las 8 primeras provincias · ${isla || 'Canarias'} · ${s.periodoLabel}${f.municipio ? ' (dato por isla)' : ''}`}>
      <ol className="hbars compact">
        {items.map(([p, v]) => (
          <li key={p} className="hbar static">
            <span className="hbar-name">{p}</span>
            <span className="hbar-track"><span className="hbar-fill" style={{ width: `${(v / max) * 100}%`, background: color }} /></span>
            <span className="hbar-val">{fmt(v)}</span>
            <span className="hbar-yoy">{pct((v / total) * 100)}</span>
          </li>
        ))}
      </ol>
    </Card>
  );
}

/* ---------------- Día de la semana ---------------- */

const DOW = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const bqDowToIdx = (d: number) => (d + 5) % 7; // BigQuery: 1=domingo … 7=sábado

export function DiaSemana({ data, f, s, setF }: { data: AppData; f: Filters; s: Scope; setF: SetF }) {
  const per = data.periodoByKey.get(f.periodo)!;
  const prev = per.prevKey ? data.periodoByKey.get(per.prevKey)! : null;
  const [rows, setRows] = useState<{ dow: number; serie: string; visitantes: number }[] | null>(null);
  useEffect(() => {
    if (f.poblacion !== 'visitantes') return;
    let stale = false;
    setRows(null);
    runSql<any>('dia_semana', {
      a0: per.d0, a1: per.d1, b0: prev?.d0 ?? '1900-01-01', b1: prev?.d1 ?? '1900-01-01',
      isla: f.isla, cod_ine: f.municipio, mercado: f.mercado ?? '',
    }).then((r) => !stale && setRows(r)).catch(() => !stale && setRows([]));
    return () => { stale = true; };
  }, [per, prev, f.isla, f.municipio, f.mercado, f.poblacion]);

  const title = 'Día de la semana';
  if (f.poblacion !== 'visitantes') return <Card title={title}><VisitorsOnly setF={setF} /></Card>;
  if (!rows) return <Card title={title}><Skeleton h={200} /></Card>;
  const a = Array(7).fill(0), b = Array(7).fill(null);
  for (const r of rows) (r.serie === 'actual' ? a : b)[bqDowToIdx(r.dow)] = Math.round(r.visitantes);
  const color = popColor(data, f);
  const option: any = {
    grid: { left: 52, right: 12, top: 28, bottom: 24 },
    legend: { top: 0, left: 0, itemWidth: 12, itemHeight: 8, textStyle: { fontSize: 11 } },
    tooltip: { trigger: 'axis', valueFormatter: (v: number) => fmt(v) },
    xAxis: { type: 'category', data: DOW.map((d) => d.slice(0, 3)), axisTick: { show: false }, axisLabel: { fontSize: 11 } },
    yAxis: { type: 'value', axisLabel: { fontSize: 10, formatter: (v: number) => fmt(v) }, splitLine: { lineStyle: { color: '#eef0f3' } } },
    series: [
      { name: per.label, type: 'bar', data: a, itemStyle: { color, borderRadius: [2, 2, 0, 0] }, barGap: '8%' },
      ...(prev ? [{ name: prev.label, type: 'bar', data: b, itemStyle: { color: '#c3c9d1', borderRadius: [2, 2, 0, 0] } }] : []),
    ],
  };
  return (
    <Card title={title} subtitle={`${capitalize(popNoun(f, data))} medios por día de la semana · ${s.label}${prev ? ', frente al mismo periodo del año anterior' : ''}`}>
      <Chart option={option} height={200} />
      {!prev && <p className="note">Sin periodo del año anterior para comparar: la serie empieza en noviembre de 2024.</p>}
    </Card>
  );
}

/* ---------------- Comparar 2 mercados ---------------- */

export function CompareSummary({ data, f, s }: { data: AppData; f: Filters; s: Scope }) {
  const [a, b] = [f.mercado!, f.mercado2!].map((id) => data.mercadoById.get(id)!);
  const byCod = data.pres.get(f.periodo)!;
  const top = (m: MercadoId) =>
    [...s.mapCods].map((c) => ({ c, v: byCod.get(c)?.[m] ?? 0, vis: byCod.get(c) ? MERCADO_IDS.reduce((x, id) => x + byCod.get(c)![id], 0) : 0 }))
      .sort((x, y) => y.v - x.v).slice(0, 5);
  const ta = top(a.id), tb = top(b.id);
  const name = (c: string) => data.muniByCod.get(c)!.municipio;
  const scopeTxt = f.isla || 'Canarias';
  return (
    <Card title={`${a.nombre} frente a ${b.nombre}`} subtitle={`${scopeTxt} · ${s.periodoLabel}`}>
      <p className="lede">
        Los {a.gentilicio} se concentran en {listY(ta.slice(0, 3).map((x) => name(x.c)))}; los {b.gentilicio}, en {listY(tb.slice(0, 3).map((x) => name(x.c)))}.
      </p>
      <div className="compare-tables">
        {[{ m: a, t: ta }, { m: b, t: tb }].map(({ m, t }) => (
          <table key={m.id} className="mini-table">
            <thead><tr><th><i className="dot" style={{ background: m.color }} />{m.nombre}</th><th>Al día</th><th>Cuota</th></tr></thead>
            <tbody>
              {t.map((x) => (
                <tr key={x.c}><td>{name(x.c)}</td><td>{fmt(x.v)}</td><td>{pct((x.v / (x.vis || 1)) * 100)}</td></tr>
              ))}
            </tbody>
          </table>
        ))}
      </div>
    </Card>
  );
}

export { ISLAS, popTotal };
