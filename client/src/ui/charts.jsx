// Small SVG/HTML chart kit for the dashboard. Rules (see the dataviz method): thin marks with 4px rounded data
// ends on a single baseline, 2px surface gaps between touching marks, hairline recessive grid, text in ink tokens
// (never the series colour), a legend for 2+ series, hover tooltips, and a table view on every chart card.
import { createContext, useContext, useState } from 'react';

const fmt = new Intl.NumberFormat();
export const num = n => fmt.format(Math.round(n));
export const compact = n => (Math.abs(n) >= 10_000 ? new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(n) : num(n));
export const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);

// ------------------------------------------------------------------ tooltip

const TipCtx = createContext(() => {});
export function TipLayer({ children }) {
  const [tip, setTip] = useState(null);
  return (
    <TipCtx.Provider value={setTip}>
      {children}
      {tip && (
        <div className="viz-tip" role="status" style={{ left: tip.x + 14, top: tip.y + 14 }}>
          {tip.lines.map((l, i) => <div key={i} className={i === 0 ? 'viz-tip-title' : ''}>{l}</div>)}
        </div>
      )}
    </TipCtx.Provider>
  );
}
/** Spread on any mark: shows `lines` (first line bold) next to the pointer. */
export function useTip() {
  const set = useContext(TipCtx);
  return lines => ({
    onPointerEnter: e => set({ x: e.clientX, y: e.clientY, lines }),
    onPointerMove: e => set({ x: e.clientX, y: e.clientY, lines }),
    onPointerLeave: () => set(null),
  });
}

// ------------------------------------------------------------------ containers

/** A card with a title, optional subtitle, and a Chart ⇄ Table toggle when `table` is given. */
export function Card({ title, sub, children, table, span = 1, className = '' }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className={`viz-card span-${span} ${className}`}>
      <header className="viz-card-head">
        <div>
          <h3>{title}</h3>
          {sub && <p className="viz-sub">{sub}</p>}
        </div>
        {table && (
          <button className="viz-toggle" onClick={() => setAsTable(v => !v)} aria-pressed={asTable}>
            {asTable ? 'Chart' : 'Table'}
          </button>
        )}
      </header>
      {asTable && table ? <DataTable {...table} /> : children}
    </section>
  );
}

export function DataTable({ head, rows }) {
  return (
    <div className="viz-table-wrap">
      <table className="viz-table">
        <thead><tr>{head.map(h => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

/** Stat tile: label · value · optional sub line. */
export function Stat({ label, value, sub, icon, accent }) {
  return (
    <div className={`viz-stat ${accent ? 'accent' : ''}`}>
      <div className="viz-stat-label">{icon && <span aria-hidden="true">{icon} </span>}{label}</div>
      <div className="viz-stat-value">{value}</div>
      {sub && <div className="viz-stat-sub">{sub}</div>}
    </div>
  );
}

export function Empty({ children }) {
  return <p className="viz-empty">{children}</p>;
}

// ------------------------------------------------------------------ marks

/** Horizontal bars, one series. rows: [{label, n, title?, color?}] */
export function HBars({ rows, unit = '', format = num, color = 'var(--viz-one)', empty = 'Nothing yet.' }) {
  const tip = useTip();
  const max = Math.max(1, ...rows.map(r => r.n));
  if (!rows.length || rows.every(r => !r.n)) return <Empty>{empty}</Empty>;
  return (
    <div className="viz-hbars">
      {rows.map(r => (
        <div className="viz-hbar" key={r.key ?? r.label} {...tip([r.title ?? r.label, `${format(r.n)}${unit}`])}>
          <span className="viz-hbar-label" title={r.label}>{r.icon}{r.label}</span>
          <span className="viz-hbar-track">
            {r.n > 0 && <span className={`viz-hbar-fill ${r.literal ? 'literal' : ''}`} style={{ width: `max(3px, ${(r.n / max) * 100}%)`, background: r.color ?? color }} />}
          </span>
          <span className="viz-hbar-value">{format(r.n)}{unit}</span>
        </div>
      ))}
    </div>
  );
}

/** Progress meter: value of max, with the percentage at the end. */
export function Meter({ value, max, label, color = 'var(--viz-one)' }) {
  const p = pct(value, max);
  const tip = useTip();
  return (
    <div className="viz-meter" {...tip([label, `${num(value)} of ${num(max)} (${p}%)`])}>
      <div className="viz-meter-top"><span>{label}</span><strong>{p}%</strong></div>
      <div className="viz-meter-track" role="meter" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-label={label}>
        <span style={{ width: `${Math.min(100, p)}%`, background: color }} />
      </div>
      <div className="viz-meter-sub">{num(value)} / {num(max)}</div>
    </div>
  );
}

/** One horizontal 100% bar split into parts, with a legend (2px surface gaps between segments). */
export function SplitBar({ parts, total: totalIn }) {
  const tip = useTip();
  const total = totalIn ?? parts.reduce((a, p) => a + p.n, 0);
  if (!total) return <Empty>Nothing to split yet.</Empty>;
  return (
    <div>
      <div className="viz-split" role="img" aria-label={parts.map(p => `${p.label}: ${p.n}`).join(', ')}>
        {parts.filter(p => p.n > 0).map(p => (
          <span key={p.label} style={{ flexGrow: p.n, background: p.color }} {...tip([p.label, `${num(p.n)} (${pct(p.n, total)}%)`])} />
        ))}
      </div>
      <Legend items={parts.map(p => ({ label: `${p.icon ? `${p.icon} ` : ''}${p.label} · ${num(p.n)}`, color: p.color }))} />
    </div>
  );
}

export function Legend({ items }) {
  return (
    <ul className="viz-legend">
      {items.map(i => <li key={i.label}><span className="viz-swatch" style={{ background: i.color }} />{i.label}</li>)}
    </ul>
  );
}

/** Donut for a 2–4 part whole; the centre shows the total. */
export function Donut({ parts, centre, size = 150 }) {
  const tip = useTip();
  const total = parts.reduce((a, p) => a + p.n, 0);
  if (!total) return <Empty>Nothing hung yet.</Empty>;
  const r = size / 2 - 12, c = 2 * Math.PI * r, gap = parts.filter(p => p.n).length > 1 ? 3 : 0;
  let off = 0;
  return (
    <div className="viz-donut">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={parts.map(p => `${p.label} ${p.n}`).join(', ')}>
        <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
          {parts.filter(p => p.n).map(p => {
            const len = (p.n / total) * c;
            const el = (
              <circle key={p.label} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={p.color} strokeWidth="18"
                strokeDasharray={`${Math.max(0, len - gap)} ${c}`} strokeDashoffset={-off} {...tip([p.label, `${num(p.n)} (${pct(p.n, total)}%)`])} />
            );
            off += len;
            return el;
          })}
        </g>
        <text x="50%" y="48%" textAnchor="middle" className="viz-donut-n">{num(total)}</text>
        <text x="50%" y="62%" textAnchor="middle" className="viz-donut-l">{centre}</text>
      </svg>
      <Legend items={parts.map(p => ({ label: `${p.label} · ${pct(p.n, total)}%`, color: p.color }))} />
    </div>
  );
}

/** Stacked columns over time. data: [{label, [series]: n}], series: [{key, label, color}] */
export function StackedColumns({ data, series, height = 190, width = 640 }) {
  const tip = useTip();
  const totals = data.map(d => series.reduce((a, s) => a + (d[s.key] ?? 0), 0));
  const max = Math.max(1, ...totals);
  const step = niceStep(max);
  const top = Math.ceil(max / step) * step;
  const W = width, H = height, L = 34, B = 22, T = 8;
  const bw = Math.min(24, ((W - L) / data.length) * 0.62);
  const x = i => L + ((W - L) / data.length) * (i + 0.5);
  const y = v => T + (H - T - B) * (1 - v / top);
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  return (
    <div>
      <svg className="viz-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Activity per day">
        {ticks.map(v => (
          <g key={v}>
            <line x1={L} x2={W} y1={y(v)} y2={y(v)} className="viz-grid" />
            <text x={L - 6} y={y(v) + 4} textAnchor="end" className="viz-axis">{compact(v)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          let acc = 0;
          const segs = series.filter(s => d[s.key]).map((s, k, arr) => {
            const y0 = y(acc), y1 = y(acc + d[s.key]);
            acc += d[s.key];
            const isTop = k === arr.length - 1;
            const h = Math.max(0, y0 - y1 - (isTop ? 0 : 2));
            return isTop
              ? <path key={s.key} d={roundTop(x(i) - bw / 2, y1, bw, h, 4)} fill={s.color} />
              : <rect key={s.key} x={x(i) - bw / 2} y={y1 + 2} width={bw} height={h} fill={s.color} />;
          });
          return (
            <g key={d.label}>
              {segs}
              <rect x={x(i) - (W - L) / data.length / 2} y={T} width={(W - L) / data.length} height={H - T - B} fill="transparent"
                {...tip([d.label, ...series.map(s => `${s.label}: ${num(d[s.key] ?? 0)}`), `Total: ${num(totals[i])}`])} />
              {(i % 2 === data.length % 2 || data.length <= 8) && <text x={x(i)} y={H - 6} textAnchor="middle" className="viz-axis">{d.label}</text>}
            </g>
          );
        })}
        <line x1={L} x2={W} y1={y(0)} y2={y(0)} className="viz-baseline" />
      </svg>
      <Legend items={series} />
    </div>
  );
}

/** Weekday × hour heatmap on a one-hue sequential ramp. */
export function Heatmap({ grid, ramp }) {
  const tip = useTip();
  const max = Math.max(0, ...grid.flat());
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const colorOf = v => (v === 0 ? 'var(--viz-empty)' : ramp[Math.min(ramp.length - 1, Math.floor((v / max) * ramp.length - 1e-9))]);
  return (
    <div className="viz-heat-wrap">
      <div className="viz-heat" role="img" aria-label="Activity by weekday and hour">
        <span />
        {Array.from({ length: 24 }, (_, h) => <span key={h} className="viz-axis viz-heat-h">{h % 3 === 0 ? h : ''}</span>)}
        {grid.map((row, d) => [
          <span key={`l${d}`} className="viz-axis viz-heat-d">{days[d]}</span>,
          ...row.map((v, h) => (
            <span key={`${d}-${h}`} className="viz-heat-cell" style={{ background: colorOf(v) }}
              {...tip([`${days[d]} ${String(h).padStart(2, '0')}:00–${String(h + 1).padStart(2, '0')}:00`, `${num(v)} things happened`])} />
          )),
        ])}
      </div>
      <div className="viz-ramp">
        <span className="viz-axis">less</span>
        <span className="viz-heat-cell" style={{ background: 'var(--viz-empty)' }} />
        {ramp.map(c => <span key={c} className="viz-heat-cell" style={{ background: c }} />)}
        <span className="viz-axis">more{max ? ` (max ${num(max)})` : ''}</span>
      </div>
    </div>
  );
}

function niceStep(max) {
  const raw = max / 4;
  const p = 10 ** Math.floor(Math.log10(Math.max(1, raw)));
  return [1, 2, 5, 10].map(m => m * p).find(s => s >= raw) ?? p * 10;
}

/** Column with a rounded data end (top) and a square baseline. */
function roundTop(x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h} Z`;
}
