import { fmt } from '../lib/format';

export default function Legend({ title, breaks, ramp, percent, note, compact, signed }: {
  title: string; breaks: number[]; ramp: string[]; percent?: boolean; note?: string; compact?: boolean; signed?: boolean;
}) {
  const f = (v: number) => (percent ? `${signed && v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)} %` : fmt(v));
  const labels = ramp.map((_, i) =>
    i === 0 ? `< ${f(breaks[0])}` : i === ramp.length - 1 ? `≥ ${f(breaks[i - 1])}` : `${f(breaks[i - 1])} – ${f(breaks[i])}`,
  );
  if (compact)
    return (
      <div className="legend compact">
        <div className="legend-title">{title}</div>
        <div className="legend-bar">{ramp.map((c, i) => <i key={i} style={{ background: c }} />)}</div>
        <div className="legend-ticks">{breaks.map((b) => <span key={b}>{f(b)}</span>)}</div>
        {note && <div className={`legend-note ${percent ? 'fixed' : ''}`}>{note}</div>}
      </div>
    );
  return (
    <div className="legend">
      <div className="legend-title">{title}</div>
      <ul>
        {ramp.map((c, i) => (
          <li key={i}><i style={{ background: c }} />{labels[i]}</li>
        ))}
      </ul>
      {note && <div className={`legend-note ${percent ? 'fixed' : ''}`}>{note}</div>}
    </div>
  );
}
