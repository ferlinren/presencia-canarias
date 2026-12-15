import { useEffect, useState } from 'react';
import type { AppData, MercadoId } from '../data/model';
import { MERCADO_IDS, visitantes } from '../data/model';
import type { Filters } from '../lib/state';
import type { Scope } from '../lib/scope';
import { runSql } from '../lib/carto';
import { POB } from '../lib/colors';
import { dmy, fmt, fmt1, pct } from '../lib/format';
import { Chart, Skeleton } from './ui';

type SetF = (p: Partial<Filters>) => void;

interface DayRow {
  fecha: string; es_festivo: boolean; residentes: number; habituales: number;
  turistas_total: number; turistas_canarias: number; poblacion_presente: number;
}

const cache = new Map<string, Promise<DayRow[]>>();
function diariaMuni(cod: string, d0: string, d1: string) {
  const k = `${cod}|${d0}|${d1}`;
  if (!cache.has(k)) cache.set(k, runSql<DayRow>('diaria_muni', { cod_ine: cod, d0, d1 }).catch((e) => { cache.delete(k); throw e; }));
  return cache.get(k)!;
}

/** Biggest single market, without the two catch-alls ("resto de Europa / del mundo") */
const DEPENDE: MercadoId[] = MERCADO_IDS.filter((m) => m !== 'resto_europa' && m !== 'resto_mundo');

export default function Ficha({ data, f, s, setF }: { data: AppData; f: Filters; s: Scope; setF: SetF }) {
  const muni = data.muniByCod.get(f.municipio)!;
  const per = data.periodoByKey.get(f.periodo)!;
  const [days, setDays] = useState<DayRow[] | null>(null);
  const [err, setErr] = useState(false);

  useEffect(() => {
    let stale = false;
    setDays(null); setErr(false);
    diariaMuni(muni.cod_ine, per.d0, per.d1).then((r) => !stale && setDays(r)).catch(() => !stale && setErr(true));
    return () => { stale = true; };
  }, [muni.cod_ine, per.d0, per.d1]);

  // dependence on the main market vs the island average
  const row = data.pres.get(f.periodo)?.get(muni.cod_ine);
  const islaCods = data.municipios.filter((m) => m.isla === muni.isla).map((m) => m.cod_ine);
  const islaRows = islaCods.map((c) => data.pres.get(f.periodo)?.get(c)).filter(Boolean) as NonNullable<typeof row>[];
  const visMuni = row ? visitantes(row) : 0;
  const top = row ? [...DEPENDE].sort((a, b) => row[b] - row[a])[0] : null;
  const islaVis = islaRows.reduce((a, r) => a + visitantes(r), 0);
  const islaTop = top ? islaRows.reduce((a, r) => a + r[top], 0) : 0;
  const rank = [...islaRows].sort((a, b) => visitantes(b) - visitantes(a)).findIndex((r) => r.cod_ine === muni.cod_ine) + 1;

  const peak = days?.length ? days.reduce((a, d) => (d.turistas_total > a.turistas_total ? d : a)) : null;

  return (
    <section className="card ficha">
      <header className="ficha-head">
        <div>
          <p className="ficha-kicker">Ficha de municipio</p>
          <h3>{muni.municipio}</h3>
          <p className="card-sub">{muni.isla} · perfil {muni.perfil_turistico.toLowerCase()}</p>
        </div>
        <button className="icon-btn" aria-label="Cerrar ficha (Esc)" title="Cerrar (Esc)" onClick={() => setF({ municipio: '' })}>×</button>
      </header>

      <dl className="ficha-facts">
        <div><dt>Población residente</dt><dd>{fmt(muni.poblacion_residente)}</dd></div>
        <div><dt>Plazas regladas</dt><dd>{fmt(muni.plazas_regladas)}</dd></div>
        <div><dt>Plazas en vivienda vacacional</dt><dd>{fmt(muni.plazas_vivienda_vacacional)}</dd></div>
      </dl>

      {top && row && (
        <p className="lede">
          {muni.municipio} depende en un <b>{pct((row[top] / (visMuni || 1)) * 100)}</b> de {data.mercadoById.get(top)!.nombre}, frente al {pct((islaTop / (islaVis || 1)) * 100)} de media en {muni.isla}.
        </p>
      )}

      <h4 className="ficha-h4">Composición día a día · {per.label}</h4>
      {err ? (
        <p className="note">No se ha podido cargar el detalle diario.</p>
      ) : !days ? (
        <Skeleton h={190} />
      ) : (
        <DailyChart days={days} />
      )}

      <div className="ficha-trio">
        <div>
          <span className="kpi-label">Estancia media</span>
          <strong>{fmt1(row?.estancia_media_noches)} <small>noches</small></strong>
          <p>Noches por visitante en {per.label}.</p>
        </div>
        <div>
          <span className="kpi-label">Día pico</span>
          <strong>{peak ? dmy(peak.fecha) : '—'}</strong>
          <p>{peak ? `Hubo ${fmt(peak.turistas_total)} visitantes, ${fmt(peak.turistas_total / (peak.residentes || 1) * 100)} por cada 100 residentes.` : 'Cargando…'}</p>
        </div>
        <div>
          <span className="kpi-label">Puesto en la isla</span>
          <strong>{rank ? `${rank}.º` : '—'} <small>de {islaRows.length}</small></strong>
          <p>Por visitantes medios al día en {muni.isla}.</p>
        </div>
      </div>
      <p className="note">El resto del panel ya muestra solo {s.label}. Pulsa Esc o vuelve a hacer clic en el municipio para quitarlo.</p>
    </section>
  );
}

function DailyChart({ days }: { days: DayRow[] }) {
  const x = days.map((d) => d.fecha);
  const peak = days.reduce((a, d) => (d.turistas_total > a.turistas_total ? d : a));
  const long = days.length > 62;
  const area = (name: string, color: string, vals: number[]) => ({
    name, type: 'line', stack: 'p', symbol: 'none', smooth: false, sampling: 'lttb',
    lineStyle: { width: 0 }, areaStyle: { color, opacity: 0.92 }, itemStyle: { color }, data: vals,
    emphasis: { disabled: true },
  });
  const option: any = {
    grid: { left: 58, right: 14, top: 30, bottom: 28 },
    legend: { top: 0, left: 0, itemWidth: 12, itemHeight: 8, textStyle: { fontSize: 11 }, data: ['Residentes', 'Visitantes regulares', 'Visitantes', 'Festivo'] },
    tooltip: {
      trigger: 'axis',
      formatter: (ps: any[]) => {
        const d = days[ps[0].dataIndex];
        return `<b>${dmy(d.fecha)}</b>${d.es_festivo ? ' · festivo' : ''}<br/>Residentes: ${fmt(d.residentes)}<br/>Visitantes regulares: ${fmt(d.habituales)}<br/>Visitantes: ${fmt(d.turistas_total)}<br/>Total: ${fmt(d.poblacion_presente)}`;
      },
    },
    xAxis: {
      type: 'category', data: x, boundaryGap: false, axisTick: { show: false },
      axisLabel: { fontSize: 10, formatter: (v: string) => (long ? `${v.slice(8)}/${v.slice(5, 7)}` : v.slice(8)) },
    },
    yAxis: { type: 'value', min: 0, axisLabel: { fontSize: 10, formatter: (v: number) => fmt(v) }, splitLine: { lineStyle: { color: '#eef0f3' } } },
    series: [
      area('Residentes', POB.residentes, days.map((d) => d.residentes)),
      area('Visitantes regulares', POB.regulares, days.map((d) => d.habituales)),
      area('Visitantes', POB.visitantes, days.map((d) => d.turistas_total)),
      {
        name: 'Festivo', type: 'scatter', symbolSize: 6, itemStyle: { color: '#0b2a4a' }, z: 5,
        data: days.map((d) => (d.es_festivo ? d.residentes + d.habituales + d.turistas_total : null)),
      },
      {
        name: 'Día pico', type: 'scatter', symbolSize: 1, z: 6, itemStyle: { color: 'transparent' },
        data: days.map((d) => (d === peak ? d.residentes + d.habituales + d.turistas_total : null)),
        label: { show: true, position: 'top', formatter: () => `Pico ${dmy(peak.fecha).slice(0, 5)}`, fontSize: 10.5, fontWeight: 600, color: '#0b2a4a', backgroundColor: 'rgba(255,255,255,.85)', padding: [1, 3] },
      },
    ],
  };
  return <Chart option={option} height={200} />;
}
