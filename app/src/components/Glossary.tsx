import { useEffect } from 'react';
export default function Glossary({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer" role="dialog" aria-label="Cómo leer estos datos" onClick={(e) => e.stopPropagation()}>
        <header>
          <h2>Cómo leer estos datos</h2>
          <button className="icon-btn" aria-label="Cerrar" onClick={onClose}>×</button>
        </header>
        <dl>
          <dt>Afluencia</dt>
          <dd>Personas distintas que han estado en el municipio un día cualquiera. Quien pasa por dos municipios ese día cuenta en ambos. Por eso <b>no es un censo de personas</b>, sino un indicador del nivel de afluencia.</dd>
          <dt>Residente</dt>
          <dd>Su ubicación nocturna habitual (de 22:00 a 08:00) está en el municipio, calculada con una media móvil de 30 días.</dd>
          <dt>Visitante regular</dt>
          <dd>No vive en el municipio, pero su ubicación más frecuente en horario laboral (de 10:00 a 17:00) sí está en él. Son trabajadores y estudiantes.</dd>
          <dt>Visitante</dt>
          <dd>Ni residente ni regular. Se desglosa en internacional (por país), Península y Baleares (por provincia) y canario (vive en otra isla o en otro municipio de Canarias).</dd>
          <dt>Cuota de mercado en un municipio</dt>
          <dd>El porcentaje de los visitantes del municipio que vienen de ese mercado. Usa siempre la misma escala, de 0 a 60 %.</dd>
          <dt>Presión turística</dt>
          <dd>Visitantes presentes por cada 100 residentes, como media diaria del periodo.</dd>
          <dt>Peso local</dt>
          <dd>El porcentaje de la afluencia que corresponde a residentes y visitantes regulares.</dd>
          <dt>Presencia por hora</dt>
          <dd>Cuánta gente hay en el municipio a una hora de un día típico. Siempre es menor que la afluencia diaria. El total de Canarias es el mismo a todas las horas; lo que cambia es dónde está cada persona.</dd>
          <dt>Periodos</dt>
          <dd>Los indicadores de un periodo (mes, temporada o evento) son la media diaria de sus días.</dd>
        </dl>
        <p className="drawer-foot">Demo con datos sintéticos. Límites municipales: IGN. Viviendas: Censo INE 2011.</p>
      </aside>
    </div>
  );
}
