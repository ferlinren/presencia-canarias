import { useEffect, useMemo, useRef, useState } from 'react';
import type { MapViewState } from '@deck.gl/core';
import type { AppData, MercadoId } from '../data/model';
import { visitantes } from '../data/model';
import type { Filters } from '../lib/state';
import { useScope, popValue } from '../lib/scope';
import { CUOTA_BREAKS, RAMPS, rampFrom, volumeBreaks, POB } from '../lib/colors';
import { fmt, pct, capitalize } from '../lib/format';
import MunicipiosMap, { CANARIAS_BOUNDS, INITIAL_VIEW, islandBounds, muniBounds, type FitRequest } from '../components/MunicipiosMap';
import { Segmented } from '../components/ui';
import Legend from '../components/Legend';
import Ficha from '../components/Ficha';
import { compCats, CompTable, donutLayer, type CompId } from '../lib/composition';
import { CompareSummary, DiaSemana, Estacionalidad, Kpis, OrigenNacional, RankingMercados } from '../components/widgets';

type SetF = (p: Partial<Filters>) => void;

/** In Composición the municipalities stay a quiet backdrop for the donuts */
const COMP_BASE = Array(6).fill('#e6e1d6');

/** "4 de cada 10 visitantes de Mogán son nórdicos" */
function shareSentence(share: number, muni: string, predicado: string) {
  if (share >= 9.5) return `${Math.round(share / 10)} de cada 10 visitantes de ${muni} ${predicado}`;
  if (share >= 0.5) return `${Math.round(share)} de cada 100 visitantes de ${muni} ${predicado}`;
  return `Casi ningún visitante de ${muni} ${predicado.replace(/^son /, 'es ').replace(/^vienen /, 'viene ')}`;
}

export default function MercadosTab({ data, f, setF, fit }: { data: AppData; f: Filters; setF: SetF; fit: FitRequest }) {
  const s = useScope(data, f);
  const [view, setView] = useState<MapViewState>(INITIAL_VIEW);
  const compare = !!(f.mercado && f.mercado2);
  const comp = f.poblacion === 'composicion' && !compare;
  const [hl, setHl] = useState<CompId | null>(null);
  const [hlLock, setHlLock] = useState<CompId | null>(null);
  const hlNow = hl ?? hlLock;
  const byCod = data.pres.get(f.periodo)!;

  // cuota only makes sense for one market of visitors
  const metrica = f.poblacion === 'visitantes' && f.mercado ? f.metrica : 'volumen';

  const valuesFor = (m: MercadoId | null) => {
    const out = new Map<string, number>();
    for (const [cod, r] of byCod) {
      if (metrica === 'cuota' && m) {
        const vis = visitantes(r);
        out.set(cod, vis ? (r[m] / vis) * 100 : 0);
      } else out.set(cod, popValue(r, f.poblacion, m));
    }
    return out;
  };
  const valuesA = useMemo(() => valuesFor(f.mercado), [byCod, f.mercado, f.poblacion, metrica]); // eslint-disable-line react-hooks/exhaustive-deps
  const valuesB = useMemo(() => (compare ? valuesFor(f.mercado2) : null), [byCod, f.mercado2, compare, f.poblacion, metrica]); // eslint-disable-line react-hooks/exhaustive-deps

  const breaks = useMemo(() => {
    if (metrica === 'cuota') return CUOTA_BREAKS;
    const vals = [...s.mapCods].flatMap((c) => [valuesA.get(c) ?? 0, ...(valuesB ? [valuesB.get(c) ?? 0] : [])]);
    return volumeBreaks(vals);
  }, [metrica, valuesA, valuesB, s.mapCods]);

  const rampOf = (m: MercadoId | null) =>
    f.poblacion === 'residentes' ? RAMPS.residentes : (f.poblacion === 'todos' || f.poblacion === 'composicion') ? RAMPS.todos : m ? rampFrom(data.mercadoById.get(m)!.color) : RAMPS.visitantes;

  const inScope = useMemo(() => (cod: string) => s.mapCods.has(cod), [s.mapCods]);
  const onSelect = (cod: string) => setF({ municipio: f.municipio === cod ? '' : cod });

  const tooltip = (m: MercadoId | null) => (cod: string) => {
    const muni = data.muniByCod.get(cod)!;
    const r = byCod.get(cod);
    if (!r) return <><b>{muni.municipio}</b><span>Sin datos en este periodo</span></>;
    const vis = visitantes(r);
    const head = <div className="tt-head"><b>{muni.municipio}</b><span>{muni.isla}</span></div>;
    const table = <CompTable data={data} r={r} />;
    if (comp) return <>{head}{table}</>;
    if (f.poblacion === 'residentes')
      return <>{head}<div className="tt-row"><span>Residentes</span><b>{fmt(r.residentes)}</b></div><div className="tt-row"><span>Visitantes regulares</span><b>{fmt(r.habituales)}</b></div><div className="tt-row"><span>Visitantes</span><b>{fmt(vis)}</b></div>{table}</>;
    if ((f.poblacion === 'todos' || f.poblacion === 'composicion')) {
      const tot = r.residentes + r.habituales + vis;
      return (
        <>{head}
          <div className="tt-row"><span>Toda la población</span><b>{fmt(tot)}</b></div>
          <div className="stack100" aria-hidden>
            <i style={{ width: `${(r.residentes / tot) * 100}%`, background: POB.residentes }} />
            <i style={{ width: `${(r.habituales / tot) * 100}%`, background: POB.regulares }} />
            <i style={{ width: `${(vis / tot) * 100}%`, background: POB.visitantes }} />
          </div>
          <div className="tt-legend"><span>Residentes {pct((r.residentes / tot) * 100)}</span><span>Regulares {pct((r.habituales / tot) * 100)}</span><span>Visitantes {pct((vis / tot) * 100)}</span></div>
          {table}
        </>
      );
    }
    if (!m) {
      const local = ((r.residentes + r.habituales) / (r.residentes + r.habituales + vis)) * 100;
      return <>{head}<div className="tt-row"><span>Visitantes al día</span><b>{fmt(vis)}</b></div><div className="tt-row"><span>Peso local</span><b>{pct(local)}</b></div><p className="tt-sent">De cada 100 personas presentes, {Math.round(100 - local)} son visitantes.</p>{table}</>;
    }
    const mk = data.mercadoById.get(m)!;
    const share = vis ? (r[m] / vis) * 100 : 0;
    return (
      <>{head}
        <div className="tt-row"><span>{capitalize(mk.gentilicio)} al día</span><b>{fmt(r[m])}</b></div>
        <div className="tt-row"><span>Cuota</span><b>{pct(share)}</b></div>
        <p className="tt-sent">{shareSentence(share, muni.municipio, mk.predicado)}.</p>
        {table}
      </>
    );
  };

  // Esc clears the selected municipality
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && f.municipio && setF({ municipio: '' });
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [f.municipio, setF]);

  const [localFit, setLocalFit] = useState<FitRequest | undefined>(undefined);
  // a new global fit (island filter, search) always wins over a local one
  useEffect(() => setLocalFit(undefined), [fit.seq]);
  const fitNow = localFit ?? fit;
  const nextSeq = () => Date.now();
  const verTodo = () => setLocalFit({ bounds: CANARIAS_BOUNDS, seq: nextSeq() });
  // entering / leaving compare changes the map width: re-frame the current scope
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    setLocalFit({ bounds: (f.isla && islandBounds(data).get(f.isla)) || CANARIAS_BOUNDS, seq: nextSeq() });
  }, [compare]); // eslint-disable-line react-hooks/exhaustive-deps

  const legendTitle = (m: MercadoId | null) =>
    metrica === 'cuota' ? `Cuota de ${data.mercadoById.get(m!)!.nombre}`
      : f.poblacion === 'residentes' ? 'Residentes medios al día'
        : (f.poblacion === 'todos' || f.poblacion === 'composicion') ? 'Población presente media al día'
          : m ? `${capitalize(data.mercadoById.get(m)!.gentilicio)} al día` : 'Visitantes medios al día';

  const mapOverlay = (m: MercadoId | null, primary: boolean) => (
    <>
      {primary && (
        <div className="map-controls tl">
          <Segmented label="Población" value={f.poblacion} onChange={(v) => setF({ poblacion: v })}
            options={[{ value: 'visitantes', label: 'Visitantes' }, { value: 'residentes', label: 'Residentes' }, { value: 'todos', label: 'Toda la población' }, { value: 'composicion', label: 'Composición' }]} />
          {f.poblacion === 'visitantes' && f.mercado && (
            <Segmented size="sm" label="Métrica" value={f.metrica} onChange={(v) => setF({ metrica: v })}
              options={[{ value: 'volumen', label: 'Volumen' }, { value: 'cuota', label: 'Cuota' }]} />
          )}
        </div>
      )}
      {compare && <div className="map-badge"><i className="dot" style={{ background: data.mercadoById.get(m!)!.color }} />{data.mercadoById.get(m!)!.nombre}</div>}
      {(compare ? !primary : primary) && <button className="map-btn tr" onClick={verTodo}>Ver todo Canarias</button>}
      {comp && primary && (
        <div className="legend comp-legend" onMouseLeave={() => setHl(null)}>
          <div className="legend-title">Quién está en cada municipio</div>
          <ul>
            {compCats(data).map((c) => (
              <li key={c.id} className={hlNow && hlNow !== c.id ? 'dim' : hlNow === c.id ? 'on' : ''}>
                <button onMouseEnter={() => setHl(c.id)} onFocus={() => setHl(c.id)} onBlur={() => setHl(null)}
                  onClick={() => setHlLock((x) => (x === c.id ? null : c.id))} aria-pressed={hlLock === c.id}>
                  <i className="round" style={{ background: c.color }} />{c.label}
                </button>
              </li>
            ))}
          </ul>
          <div className="legend-note fixed">Tamaño: personas presentes al día. Pasa el ratón por un color (o haz clic para fijarlo) y compáralo entre municipios.</div>
        </div>
      )}
      {(primary || compare) && !comp && (
        <Legend compact={compare} title={legendTitle(m)} breaks={breaks} ramp={rampOf(m)} percent={metrica === 'cuota'}
          note={metrica === 'cuota' ? 'Escala fija de 0 a 60 %' : 'Escala ajustada a la selección'} />
      )}
    </>
  );

  const mapProps = {
    data, viewState: view, onViewStateChange: setView, breaks, inScope, selected: f.municipio, onSelect,
  };

  return (
    <div className="tab-body">
      <div className={`map-area ${compare ? 'split' : ''}`}>
        <MunicipiosMap {...mapProps} fit={fitNow} values={valuesA} ramp={comp ? COMP_BASE : rampOf(f.mercado)} tooltip={tooltip(f.mercado)} idSuffix="a"
          extraLayers={comp ? [donutLayer(data, byCod, s.mapCods, hlNow, view.zoom, f.periodo)] : []}>
          {mapOverlay(f.mercado, true)}
        </MunicipiosMap>
        {compare && valuesB && (
          <MunicipiosMap {...mapProps} values={valuesB} ramp={rampOf(f.mercado2)} tooltip={tooltip(f.mercado2)} idSuffix="b">
            {mapOverlay(f.mercado2, false)}
          </MunicipiosMap>
        )}
      </div>
      <aside className="panel">
        <Headline data={data} f={f} s={s} />
        {compare ? (
          <>
            <CompareSummary data={data} f={f} s={s} />
            <Estacionalidad data={data} f={f} s={s} mercados={[f.mercado!, f.mercado2!]} />
          </>
        ) : (
          <>
            {f.municipio && <Ficha data={data} f={f} s={s} setF={setF} />}
            <Kpis data={data} f={f} s={s} />
            <RankingMercados data={data} f={f} s={s} setF={setF} />
            <Estacionalidad data={data} f={f} s={s} />
            <OrigenNacional data={data} f={f} s={s} setF={setF} />
            <DiaSemana data={data} f={f} s={s} setF={setF} />
          </>
        )}
        <footer className="sources">
          Límites municipales: IGN. Viviendas: Censo INE 2011. Presencia y vivienda vacacional: datos sintéticos de demostración.
        </footer>
      </aside>
    </div>
  );
}

function Headline({ data, f, s }: { data: AppData; f: Filters; s: ReturnType<typeof useScope> }) {
  const m = f.mercado ? data.mercadoById.get(f.mercado)! : null;
  const parts = [s.labelLong, f.mercado2 ? `${m!.nombre} y ${data.mercadoById.get(f.mercado2)!.nombre}` : m?.nombre ?? (f.poblacion === 'residentes' ? 'Residentes' : f.poblacion === 'composicion' ? 'Composición de la población' : f.poblacion === 'todos' ? 'Toda la población' : 'Todos los visitantes'), s.periodoLabel];
  let sentence = '';
  if (!f.mercado2) {
    if (f.poblacion === 'residentes') sentence = `${s.label} tiene ${fmt(s.cur.residentes)} residentes y ${fmt(s.cur.habituales)} visitantes regulares de media al día.`;
    else if (f.poblacion === 'composicion') {
      const tot = s.cur.residentes + s.cur.habituales + s.cur.visitantes;
      sentence = `En ${s.label} hay de media ${fmt(tot)} personas al día: de cada 100, ${Math.round((s.cur.residentes / tot) * 100)} son residentes, ${Math.round((s.cur.habituales / tot) * 100)} visitantes regulares y ${Math.round((s.cur.visitantes / tot) * 100)} visitantes.`;
    } else if (f.poblacion === 'todos') {
      const tot = s.cur.residentes + s.cur.habituales + s.cur.visitantes;
      sentence = `De cada 100 personas presentes en ${s.label}, ${Math.round(((s.cur.residentes + s.cur.habituales) / tot) * 100)} son residentes o visitantes regulares y ${Math.round((s.cur.visitantes / tot) * 100)} son visitantes.`;
    } else if (m) {
      sentence = `${s.label} recibe ${fmt(s.cur.byMercado[m.id])} ${m.gentilicio} al día de media, el ${pct((s.cur.byMercado[m.id] / (s.cur.visitantes || 1)) * 100)} de sus visitantes.`;
    } else sentence = `${s.label} recibe ${fmt(s.cur.visitantes)} visitantes al día de media.`;
  }
  return (
    <div className="headline">
      <p className="crumbs">{parts.join(' · ')}</p>
      {sentence && <h2>{sentence}</h2>}
    </div>
  );
}

export { islandBounds, muniBounds };
