import { useMemo, useRef, useState } from 'react';
import type { AppData, MercadoId } from '../data/model';
import { ISLAS } from '../data/model';
import { activeFilterCount, type Filters } from '../lib/state';
import { norm } from '../lib/format';

type SetF = (p: Partial<Filters>) => void;

export default function FilterBar({ data, f, setF, onIsla, onMunicipio, onClear }: {
  data: AppData; f: Filters; setF: SetF;
  onIsla: (isla: string) => void; onMunicipio: (cod: string) => void; onClear: () => void;
}) {
  const n = activeFilterCount(f);
  const compare = !!(f.mercado && f.mercado2);
  const meses = data.periodos.filter((p) => p.tipo === 'Mes').slice().reverse();
  const temporadas = data.periodos.filter((p) => p.tipo === 'Temporada').slice().reverse();
  const eventos = data.periodos.filter((p) => p.tipo === 'Evento').slice().reverse();

  const startCompare = () => {
    const a: MercadoId = f.mercado ?? 'reino_unido';
    const b: MercadoId = (['alemania', 'reino_unido', 'nordicos'] as MercadoId[]).find((x) => x !== a)!;
    setF({ mercado: a, mercado2: b, metrica: 'cuota', poblacion: 'visitantes' });
  };

  return (
    <div className="filterbar">
      <div className="filter-row">
        <label className="field">
          <span>Isla</span>
          <select value={f.isla} onChange={(e) => onIsla(e.target.value)}>
            <option value="">Todas las islas</option>
            {ISLAS.map((i) => <option key={i} value={i}>{i}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Periodo</span>
          <select value={f.periodo} onChange={(e) => setF({ periodo: e.target.value })}>
            <optgroup label="Meses">{meses.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}</optgroup>
            <optgroup label="Temporadas">{temporadas.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}</optgroup>
            <optgroup label="Eventos">{eventos.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}</optgroup>
          </select>
        </label>
        <MunicipioSearch data={data} f={f} onPick={onMunicipio} />
        <div className="filter-spacer" />
        {f.tab !== 'mercados' ? null : compare ? (
          <button className="btn" onClick={() => setF({ mercado2: null, metrica: 'volumen' })}>Salir de comparar</button>
        ) : (
          <button className="btn" onClick={startCompare}>
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden><rect x="1.5" y="2.5" width="5.5" height="11" rx="1.5" fill="none" stroke="currentColor" /><rect x="9" y="2.5" width="5.5" height="11" rx="1.5" fill="none" stroke="currentColor" /></svg>
            Comparar 2 mercados
          </button>
        )}
        <div className={`active-filters ${n ? 'on' : ''}`}>
          <span className="count">{n}</span> {n === 1 ? 'filtro activo' : 'filtros activos'}
          <button className="btn btn-clear" onClick={onClear} disabled={!n}>Quitar filtros</button>
        </div>
      </div>

      <div className="chips-row">
        {f.tab === 'dia' ? (
          <p className="chips-note">La presencia por hora no se desglosa por mercado: esta vista muestra a toda la población presente.</p>
        ) : f.tab === 'presion' ? (
          <p className="chips-note">La presión turística cuenta a todos los visitantes, sin distinguir mercado.</p>
        ) : compare && f.tab === 'mercados' ? (
          <div className="compare-pickers">
            <MarketSelect data={data} label="Mapa izquierdo" value={f.mercado!} other={f.mercado2!} onChange={(m) => setF({ mercado: m })} />
            <MarketSelect data={data} label="Mapa derecho" value={f.mercado2!} other={f.mercado!} onChange={(m) => setF({ mercado2: m })} />
          </div>
        ) : (
          <div className="chips" role="radiogroup" aria-label="Mercado">
            <button role="radio" aria-checked={!f.mercado} className={`chip ${!f.mercado ? 'on' : ''}`} onClick={() => setF({ mercado: null })}>
              Todos los visitantes
            </button>
            {data.mercados.map((m) => (
              <button key={m.id} role="radio" aria-checked={f.mercado === m.id}
                className={`chip ${f.mercado === m.id ? 'on' : ''}`}
                style={{ ['--c' as any]: m.color }}
                onClick={() => setF({ mercado: f.mercado === m.id ? null : m.id, poblacion: 'visitantes' })}>
                <i className="dot" />{m.id === 'peninsula' ? 'Península y Baleares' : m.id === 'canarias' ? 'Canarios' : m.nombre}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function MarketSelect({ data, label, value, other, onChange }: {
  data: AppData; label: string; value: MercadoId; other: MercadoId; onChange: (m: MercadoId) => void;
}) {
  const color = data.mercadoById.get(value)!.color;
  return (
    <label className="field market-select">
      <span>{label}</span>
      <span className="select-with-dot">
        <i className="dot" style={{ background: color }} />
        <select value={value} onChange={(e) => onChange(e.target.value as MercadoId)}>
          {data.mercados.map((m) => <option key={m.id} value={m.id} disabled={m.id === other}>{m.nombre}</option>)}
        </select>
      </span>
    </label>
  );
}

function MunicipioSearch({ data, f, onPick }: { data: AppData; f: Filters; onPick: (cod: string) => void }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const sel = f.municipio ? data.muniByCod.get(f.municipio) : null;
  const matches = useMemo(() => {
    const nq = norm(q.trim());
    return data.municipios
      .filter((m) => (!f.isla || m.isla === f.isla) && (!nq || norm(m.municipio).includes(nq)))
      .slice(0, 8);
  }, [q, data, f.isla]);

  const pick = (cod: string) => { onPick(cod); setQ(''); setOpen(false); inputRef.current?.blur(); };

  return (
    <div className="field search">
      <span>Municipio</span>
      {sel ? (
        <div className="selected-pill">
          {sel.municipio}
          <button aria-label="Quitar municipio" onClick={() => onPick('')}>×</button>
        </div>
      ) : (
        <div className="search-box">
          <input
            ref={inputRef}
            value={q}
            placeholder="Busca o haz clic en el mapa"
            onChange={(e) => { setQ(e.target.value); setOpen(true); setHi(0); }}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { setHi((h) => Math.min(h + 1, matches.length - 1)); e.preventDefault(); }
              if (e.key === 'ArrowUp') { setHi((h) => Math.max(h - 1, 0)); e.preventDefault(); }
              if (e.key === 'Enter' && matches[hi]) pick(matches[hi].cod_ine);
              if (e.key === 'Escape') setOpen(false);
            }}
            aria-label="Buscar municipio"
          />
          {open && matches.length > 0 && (
            <ul className="search-list" role="listbox">
              {matches.map((m, i) => (
                <li key={m.cod_ine} role="option" aria-selected={i === hi} className={i === hi ? 'hi' : ''}
                  onMouseDown={(e) => { e.preventDefault(); pick(m.cod_ine); }}>
                  {m.municipio} <span>{m.isla}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
