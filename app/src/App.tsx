import { useCallback, useEffect, useRef, useState } from 'react';
import { loadAppData, type AppData } from './data/model';
import { DEFAULT_FILTERS, useRoute, type Tab, type Page } from './lib/state';
import FilterBar from './components/FilterBar';
import Glossary from './components/Glossary';
import MercadosTab from './pages/MercadosTab';
import DiaTipicoTab from './pages/DiaTipicoTab';
import AntesDespuesTab from './pages/AntesDespuesTab';
import PresionTab from './pages/PresionTab';
import PresentBar, { SLIDES, slideFilters } from './components/Presenter';
import { CANARIAS_BOUNDS, islandBounds, muniBounds, type FitRequest } from './components/MunicipiosMap';

const TABS: { id: Tab; label: string; ready: boolean }[] = [
  { id: 'mercados', label: 'Mercados', ready: true },
  { id: 'dia', label: 'Un día típico', ready: true },
  { id: 'antes', label: 'Antes y después', ready: true },
  { id: 'presion', label: 'Presión y vivienda', ready: true },
];

export default function App() {
  const { page, filters: f, setPage, setFilters } = useRoute();
  const [data, setData] = useState<AppData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [glossary, setGlossary] = useState(() => !localStorage.getItem('pc-glossary-seen'));
  const [fit, setFit] = useState<FitRequest>({ bounds: CANARIAS_BOUNDS, seq: 1 });

  useEffect(() => {
    loadAppData().then(setData).catch((e) => setError(String(e?.message ?? e)));
  }, []);

  // first load with island / municipality in the URL: frame it
  useEffect(() => {
    if (!data) return;
    const b = f.municipio ? muniBounds(data, f.municipio) : f.isla ? islandBounds(data).get(f.isla) : null;
    if (b) setFit({ bounds: b, seq: 2, maxZoom: 10.5 });
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  const closeGlossary = () => { localStorage.setItem('pc-glossary-seen', '1'); setGlossary(false); };

  const onIsla = useCallback((isla: string) => {
    if (!data) return;
    const keepMuni = f.municipio && data.muniByCod.get(f.municipio)?.isla === isla;
    setFilters({ isla, municipio: keepMuni ? f.municipio : '' });
  }, [data, f.municipio, setFilters]);

  // whatever changes the island (selector, shared link, back button), frame it
  const prevIsla = useRef(f.isla);
  useEffect(() => {
    if (!data || prevIsla.current === f.isla) return;
    prevIsla.current = f.isla;
    setFit((p) => ({ bounds: (f.isla && islandBounds(data).get(f.isla)) || CANARIAS_BOUNDS, seq: p.seq + 1 }));
  }, [data, f.isla]);

  const onMunicipio = useCallback((cod: string) => {
    if (!data) return;
    setFilters({ municipio: cod });
    if (cod) setFit((p) => ({ bounds: muniBounds(data, cod)!, seq: p.seq + 1, maxZoom: 10.5 }));
  }, [data, setFilters]);

  const presenting = page === 'presencia' && f.presentar >= 0 && f.presentar < SLIDES.length;
  const goSlide = useCallback((i: number) => {
    if (i < 0 || i >= SLIDES.length) return;
    setFilters(slideFilters(i));
  }, [setFilters]);
  const exitPresent = useCallback(() => setFilters({ presentar: -1 }), [setFilters]);

  const onClear = () => {
    setFilters({ ...DEFAULT_FILTERS, tab: f.tab });
    if (!f.isla) setFit((p) => ({ bounds: CANARIAS_BOUNDS, seq: p.seq + 1 }));
  };

  return (
    <div className={`app ${presenting ? 'presenting' : ''}`}>
      <Header page={page} setPage={setPage} onInfo={() => setGlossary(true)} presenting={presenting}
        onPresent={() => { setPage('presencia'); goSlide(0); }} onExit={exitPresent} />
      {page === 'movilidad' ? (
        <Movilidad />
      ) : (
        <>
          {presenting ? <PresentBar i={f.presentar} go={goSlide} exit={exitPresent} /> : (
          <nav className="tabs" aria-label="Vistas de Presencia">
            {TABS.map((t) => (
              <button key={t.id} className={`tab ${f.tab === t.id ? 'on' : ''}`} onClick={() => setFilters({ tab: t.id })}>
                {t.label}{!t.ready && <span className="soon">pronto</span>}
              </button>
            ))}
          </nav>
          )}
          {error ? (
            <div className="state-msg error">
              <h2>No se han podido cargar los datos</h2>
              <p>{error}</p>
              <button className="btn" onClick={() => window.location.reload()}>Reintentar</button>
            </div>
          ) : !data ? (
            <div className="state-msg">
              <div className="spinner" aria-hidden />
              <p>Cargando 88 municipios y 24 meses de presencia…</p>
            </div>
          ) : (
            <>
              {!presenting && <FilterBar data={data} f={f} setF={setFilters} onIsla={onIsla} onMunicipio={onMunicipio} onClear={onClear} />}
              {f.tab === 'mercados' ? (
                <MercadosTab data={data} f={f} setF={setFilters} fit={fit} />
              ) : f.tab === 'dia' ? (
                <DiaTipicoTab data={data} f={f} setF={setFilters} fit={fit} autoplay={presenting} />
              ) : f.tab === 'antes' ? (
                <AntesDespuesTab data={data} f={f} setF={setFilters} fit={fit} />
              ) : f.tab === 'presion' ? (
                <PresionTab data={data} f={f} setF={setFilters} fit={fit} />
              ) : (
                <Soon tab={TABS.find((t) => t.id === f.tab)!.label} back={() => setFilters({ tab: 'mercados' })} />
              )}
            </>
          )}
        </>
      )}
      {glossary && !presenting && <Glossary onClose={closeGlossary} />}
    </div>
  );
}

function Header({ page, setPage, onInfo, presenting, onPresent, onExit }: {
  page: Page; setPage: (p: Page) => void; onInfo: () => void; presenting: boolean; onPresent: () => void; onExit: () => void;
}) {
  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-mark" aria-hidden />
        <span className="brand-name">Presencia Canarias</span>
      </div>
      <nav className="pages" aria-label="Páginas">
        <button className={`page-link ${page === 'presencia' ? 'on' : ''}`} onClick={() => setPage('presencia')}>Presencia</button>
        <button className={`page-link ${page === 'movilidad' ? 'on' : ''}`} onClick={() => setPage('movilidad')}>
          Movilidad <span className="soon">pronto</span>
        </button>
      </nav>
      <div className="topbar-right">
        <span className="data-date">Datos hasta el 31/10/2026</span>
        <span className="demo-badge">DEMO · datos sintéticos</span>
        {presenting ? (
          <button className="btn" onClick={onExit}>Salir de la presentación</button>
        ) : (
          <>
            <button className="info-btn" onClick={onInfo}>
              <span aria-hidden>i</span> Cómo leer estos datos
            </button>
            <button className="btn btn-present" onClick={onPresent}><span aria-hidden>▶</span> Presentar</button>
          </>
        )}
      </div>
    </header>
  );
}

function Soon({ tab, back }: { tab: string; back: () => void }) {
  return (
    <div className="state-msg soon-page">
      <h2>{tab}</h2>
      <p>Esta vista llega en la siguiente fase de la demo.</p>
      <button className="btn" onClick={back}>Volver a Mercados</button>
    </div>
  );
}

function Movilidad() {
  return (
    <div className="state-msg soon-page">
      <h2>Movilidad</h2>
      <p>Flujos entre municipios: de dónde vienen y adónde van los visitantes cada día.</p>
      <p className="muted">Esta página se añadirá con sus propios datos. Usará los mismos filtros de isla y periodo que Presencia.</p>
    </div>
  );
}
