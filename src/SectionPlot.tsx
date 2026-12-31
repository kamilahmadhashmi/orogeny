import type { ErosionEngine } from './sim/erosionEngine';
import { profile } from './sim/lab';

interface Props {
  engine: ErosionEngine;
  row: number | null;
  select: (row: number | null) => void;
  sea: number;
  name: string;
}

export function SectionPlot({ engine, row, select, sea, name }: Props) {
  const points = row === null ? [] : profile(engine, row);
  const high = Math.max(1, ...points.map(p => Math.max(p.original, p.current)));
  const low = Math.min(0, ...points.map(p => Math.min(p.original, p.current)));
  const y = (h: number) => 76 - 72 * (h - low) / (high - low);
  const path = (key: 'current' | 'original') =>
    points.map(p => [240 * p.x / (engine.size - 1), y(p[key])].join(',')).join(' ');
  const depth = Math.max(0, ...points.map(p => -p.change));
  const iteration = engine.iteration;

  function download() {
    const csv = ['column,row,iteration,original,current,change',
      ...points.map(p => [p.x, row, iteration, p.original, p.current, p.change].join(','))].join('\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    link.download = ['orogeny', name, 'row', row, iteration].join('-') + '.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  return (
    <section className="drawer-section">
      <button type="button" className="chip-btn section-toggle" aria-expanded={row !== null}
        onClick={() => select(row === null ? Math.floor(engine.size / 2) : null)}>
        Elevation profile <span>{row === null ? '+' : '−'}</span>
      </button>
      {row !== null && <div className="profile">
        <label>Grid row {row} of {engine.size - 1}
          <input type="range" min={0} max={engine.size - 1} value={row}
            onChange={e => select(Number(e.target.value))} />
        </label>
        <svg viewBox="0 0 240 80" role="img" aria-label={'Profile at row ' + row + ', largest elevation loss ' + depth.toFixed(4)}>
          <rect y={y(sea)} width="240" height={80 - y(sea)} fill="#48c9cf20" />
          <line x2="240" y1={y(sea)} y2={y(sea)} stroke="var(--accent-water)" />
          <polyline points={path('original')} fill="none" stroke="#eee" strokeDasharray="3 3" />
          <polyline points={path('current')} fill="none" stroke="var(--accent-brass)" strokeWidth="1.6" />
        </svg>
        <div>Dashed original · <b>Current</b> · <i>Sea</i></div>
        <div className="slider-head">
          <span>Max drop {depth.toFixed(4)}</span>
          <button type="button" className="chip-btn" onClick={download}>Save CSV</button>
        </div>
      </div>}
    </section>
  );
}
