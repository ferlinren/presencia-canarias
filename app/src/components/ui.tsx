import type { ReactNode } from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';

export function Card({ title, subtitle, children, actions, className }: {
  title: ReactNode; subtitle?: ReactNode; children: ReactNode; actions?: ReactNode; className?: string;
}) {
  return (
    <section className={`card ${className ?? ''}`}>
      <header className="card-head">
        <div>
          <h3>{title}</h3>
          {subtitle && <p className="card-sub">{subtitle}</p>}
        </div>
        {actions}
      </header>
      {children}
    </section>
  );
}

export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <span className="empty-icon" aria-hidden>i</span>
      <p>{children}</p>
      {action}
    </div>
  );
}

export function Skeleton({ h = 160 }: { h?: number }) {
  return <div className="skeleton" style={{ height: h }} aria-label="Cargando" />;
}

export function Chart({ option, height = 200 }: { option: EChartsOption; height?: number }) {
  return (
    <ReactECharts
      option={{ textStyle: { fontFamily: 'Inter, system-ui, sans-serif' }, animationDuration: 400, ...option }}
      style={{ height, width: '100%' }}
      opts={{ renderer: 'svg' }}
      notMerge
    />
  );
}

export function Segmented<T extends string>({ value, options, onChange, size = 'md', label }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; size?: 'sm' | 'md'; label: string;
}) {
  return (
    <div className={`segmented ${size}`} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} role="radio" aria-checked={value === o.value} className={value === o.value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
