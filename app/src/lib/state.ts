import { useCallback, useEffect, useState } from 'react';
import type { MercadoId } from '../data/model';
import { ULTIMO_MES } from '../data/model';

export type Page = 'presencia' | 'movilidad';
export type Tab = 'mercados' | 'dia' | 'antes' | 'presion';
export type Poblacion = 'visitantes' | 'residentes' | 'todos' | 'composicion';
export type Metrica = 'volumen' | 'cuota';

export interface Filters {
  isla: string; // '' = todas
  periodo: string;
  mercado: MercadoId | null; // null = todos los visitantes
  mercado2: MercadoId | null; // set => compare mode
  municipio: string; // cod_ine or ''
  poblacion: Poblacion;
  metrica: Metrica;
  tab: Tab;
  /** Antes y después: 'before' period key ('' = same period last year) and campaign id */
  antes: string;
  camp: string;
  /** Presentar mode: index of the script view, -1 = off */
  presentar: number;
}

export const DEFAULT_FILTERS: Filters = {
  isla: '',
  periodo: ULTIMO_MES,
  mercado: null,
  mercado2: null,
  municipio: '',
  poblacion: 'visitantes',
  metrica: 'volumen',
  tab: 'mercados',
  antes: '',
  camp: '',
  presentar: -1,
};

interface Route { page: Page; filters: Filters }

function parseHash(): Route {
  const h = window.location.hash.replace(/^#\/?/, '');
  const [path, qs] = h.split('?');
  const page: Page = path === 'movilidad' ? 'movilidad' : 'presencia';
  const p = new URLSearchParams(qs || '');
  const f: Filters = { ...DEFAULT_FILTERS };
  if (p.get('isla')) f.isla = p.get('isla')!;
  if (p.get('periodo')) f.periodo = p.get('periodo')!;
  if (p.get('mercado')) f.mercado = p.get('mercado') as MercadoId;
  if (p.get('vs')) f.mercado2 = p.get('vs') as MercadoId;
  if (p.get('municipio')) f.municipio = p.get('municipio')!;
  if (p.get('poblacion')) f.poblacion = p.get('poblacion') as Poblacion;
  if (p.get('metrica')) f.metrica = p.get('metrica') as Metrica;
  if (p.get('tab')) f.tab = p.get('tab') as Tab;
  if (p.get('antes')) f.antes = p.get('antes')!;
  if (p.get('camp')) f.camp = p.get('camp')!;
  if (p.get('presentar')) f.presentar = +p.get('presentar')! - 1;
  return { page, filters: f };
}

function toHash({ page, filters: f }: Route) {
  const p = new URLSearchParams();
  if (f.tab !== DEFAULT_FILTERS.tab) p.set('tab', f.tab);
  if (f.isla) p.set('isla', f.isla);
  if (f.periodo !== DEFAULT_FILTERS.periodo) p.set('periodo', f.periodo);
  if (f.mercado) p.set('mercado', f.mercado);
  if (f.mercado2) p.set('vs', f.mercado2);
  if (f.municipio) p.set('municipio', f.municipio);
  if (f.poblacion !== 'visitantes') p.set('poblacion', f.poblacion);
  if (f.metrica !== 'volumen') p.set('metrica', f.metrica);
  if (f.antes) p.set('antes', f.antes);
  if (f.camp) p.set('camp', f.camp);
  if (f.presentar >= 0) p.set('presentar', String(f.presentar + 1));
  const qs = p.toString();
  return `#/${page}${qs ? `?${qs}` : ''}`;
}

/** App state lives in the URL hash, so every view can be shared or bookmarked (and works on GitHub Pages). */
export function useRoute() {
  const [route, setRoute] = useState<Route>(parseHash);

  useEffect(() => {
    const onHash = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const navigate = useCallback((next: Route) => {
    const h = toHash(next);
    if (h !== window.location.hash) window.history.replaceState(null, '', h);
    setRoute(next);
  }, []);

  const setPage = useCallback((page: Page) => navigate({ ...route, page }), [navigate, route]);
  const setFilters = useCallback(
    (patch: Partial<Filters> | ((f: Filters) => Partial<Filters>)) => {
      setRoute((r) => {
        const p = typeof patch === 'function' ? patch(r.filters) : patch;
        const next = { ...r, filters: { ...r.filters, ...p } };
        const h = toHash(next);
        if (h !== window.location.hash) window.history.replaceState(null, '', h);
        return next;
      });
    },
    [],
  );
  return { page: route.page, filters: route.filters, setPage, setFilters };
}

export function activeFilterCount(f: Filters) {
  let n = 0;
  if (f.isla) n++;
  if (f.municipio) n++;
  if (f.mercado) n++;
  if (f.mercado2) n++;
  if (f.periodo !== DEFAULT_FILTERS.periodo) n++;
  if (f.poblacion !== 'visitantes') n++;
  if (f.camp) n++;
  return n;
}
