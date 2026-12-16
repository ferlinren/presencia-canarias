import { useEffect } from 'react';
import { DEFAULT_FILTERS, type Filters } from '../lib/state';

export interface Slide { title: string; sub: string; f: Partial<Filters> }

/** The demo script (spec §11). The assistant step was dropped on purpose: a live LLM could break the demo. */
export const SLIDES: Slide[] = [
  {
    title: 'Dónde está cada día la población visitante',
    sub: 'Visitantes medios al día en cada municipio, octubre 2026. El mercado, el periodo y la isla se cambian con un clic.',
    f: { tab: 'mercados' },
  },
  {
    title: 'Quién está en cada municipio',
    sub: 'Cada donut reparte la población presente al día entre residentes, visitantes regulares, canarios, peninsulares y baleares, e internacionales; su tamaño indica cuánta gente hay. Al pulsar un grupo en la leyenda se resalta en todos los municipios. Gran Canaria, octubre 2026.',
    f: { tab: 'mercados', isla: 'Gran Canaria', poblacion: 'composicion' },
  },
  {
    title: 'La ficha de un municipio',
    sub: 'Al hacer clic en un municipio se abre su ficha: de qué mercados depende, cómo evoluciona día a día y cuál fue su día pico. Santa Cruz de Tenerife en febrero 2026, con el pico del Carnaval.',
    f: { tab: 'mercados', isla: 'Tenerife', periodo: '2026-02', municipio: '38038' },
  },
  {
    title: 'Dos mercados, cara a cara',
    sub: 'Reino Unido y Alemania en el invierno 2025-26, con la misma escala: dónde se concentra cada uno.',
    f: { tab: 'mercados', periodo: 'invierno_2025_26', mercado: 'reino_unido', mercado2: 'alemania' },
  },
  {
    title: 'Un día típico, hora a hora',
    sub: 'Gran Canaria en un día laborable de febrero 2026: cómo cambia la población presente en cada municipio a lo largo de las 24 horas.',
    f: { tab: 'dia', isla: 'Gran Canaria', periodo: '2026-02' },
  },
  {
    title: 'Medir el efecto de una campaña',
    sub: 'Compara la presencia de un mercado durante las fechas de una campaña con las mismas fechas del año anterior, solo en las islas donde se hizo, y municipio a municipio. Aquí, un ejemplo ficticio: campaña de invierno en Alemania para La Palma, La Gomera y El Hierro, del 15/10 al 31/12/2025.',
    f: { tab: 'antes', camp: 'camp_invierno_alemania', mercado: 'alemania' },
  },
];

export const slideFilters = (i: number): Filters => ({ ...DEFAULT_FILTERS, ...SLIDES[i].f, presentar: i });

export default function PresentBar({ i, go, exit }: { i: number; go: (i: number) => void; exit: () => void }) {
  const n = SLIDES.length;
  const s = SLIDES[i];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) return;
      if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); if (i < n - 1) go(i + 1); }
      else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); if (i > 0) go(i - 1); }
      else if (e.key === 'Escape') exit();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [i, n, go, exit]);

  return (
    <section className="present-bar" aria-live="polite">
      <div className="present-step">{i + 1}<span>/{n}</span></div>
      <div className="present-text">
        <h1>{s.title}</h1>
        <p>{s.sub}</p>
      </div>
      <div className="present-nav">
        <div className="present-dots" role="tablist" aria-label="Vistas">
          {SLIDES.map((sl, k) => (
            <button key={k} role="tab" aria-selected={k === i} aria-label={`Vista ${k + 1}: ${sl.title}`} className={k === i ? 'on' : ''} onClick={() => go(k)} />
          ))}
        </div>
        <button className="btn" onClick={() => go(i - 1)} disabled={i === 0} aria-label="Vista anterior">←</button>
        <button className="btn btn-primary" onClick={() => go(i + 1)} disabled={i === n - 1}>Siguiente →</button>
        <button className="btn-link present-exit" onClick={exit}>Salir <kbd>Esc</kbd></button>
      </div>
    </section>
  );
}
