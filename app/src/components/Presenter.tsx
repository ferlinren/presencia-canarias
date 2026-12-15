import { useEffect } from 'react';
import { DEFAULT_FILTERS, type Filters } from '../lib/state';

export interface Slide { title: string; sub: string; f: Partial<Filters> }

/** The demo script (spec §11). The assistant step was dropped on purpose: a live LLM could break the demo. */
export const SLIDES: Slide[] = [
  {
    title: 'Su mapa enseña dónde vive la gente; el nuestro, dónde está el visitante.',
    sub: 'Mercados · todas las islas · último mes. Visitantes medios al día en cada municipio.',
    f: { tab: 'mercados' },
  },
  {
    title: 'Un clic por mercado, y dos a la vez.',
    sub: 'Reino Unido frente a Alemania en el invierno 2025-26: misma escala, dónde se reparte cada uno.',
    f: { tab: 'mercados', periodo: 'invierno_2025_26', mercado: 'reino_unido', mercado2: 'alemania' },
  },
  {
    title: 'Lo que su pestaña de 30 minutos prometía.',
    sub: 'Un día típico en Gran Canaria: el interior se llena a mediodía y el sur turístico se vacía.',
    f: { tab: 'dia', isla: 'Gran Canaria', periodo: '2026-02' },
  },
  {
    title: '¿Funcionó la campaña?',
    sub: 'Alemanes en La Palma, La Gomera y El Hierro durante la campaña, frente a las mismas fechas del año anterior.',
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
