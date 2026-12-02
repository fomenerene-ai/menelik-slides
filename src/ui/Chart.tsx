import type { Chart as ChartData } from '../core/model';

interface Props {
  chart: ChartData;
  palette: string[];
  text: string;
  muted: string;
  grid: string;
  width?: number;
  height?: number;
}

function fmt(n: number): string {
  return Math.abs(n) >= 1000 ? n.toLocaleString('fr-FR') : String(Math.round(n * 10) / 10).replace('.', ',');
}

/** Graphique SVG sans dépendance : barres groupées, courbes ou secteurs. */
export function Chart({ chart, palette, text, muted, grid, width = 1000, height = 430 }: Props) {
  const color = (i: number) => palette[i % palette.length] ?? '#888';
  const legend = chart.type === 'pie' ? chart.labels : chart.series.map((s) => s.name);

  if (chart.type === 'pie') {
    const values = chart.series[0]?.values ?? [];
    const total = values.reduce((a, b) => a + Math.max(0, b), 0) || 1;
    const r = height / 2 - 20;
    const cx = r + 30;
    const cy = height / 2;
    let angle = -Math.PI / 2;
    return (
      <svg viewBox={`0 0 ${width} ${height}`} width="100%" height="100%" role="img" aria-label="Graphique en secteurs">
        {values.map((v, i) => {
          const a = (Math.max(0, v) / total) * Math.PI * 2;
          const x1 = cx + r * Math.cos(angle);
          const y1 = cy + r * Math.sin(angle);
          angle += a;
          const x2 = cx + r * Math.cos(angle);
          const y2 = cy + r * Math.sin(angle);
          const large = a > Math.PI ? 1 : 0;
          const d = a >= Math.PI * 2 - 1e-6
            ? `M ${cx - r} ${cy} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0`
            : `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`;
          return <path key={i} d={d} fill={color(i)} stroke={grid} strokeWidth={3} />;
        })}
        {legend.map((l, i) => (
          <g key={i} transform={`translate(${cx + r + 70}, ${cy - (legend.length * 44) / 2 + i * 44})`}>
            <rect width={22} height={22} rx={4} fill={color(i)} />
            <text x={36} y={18} fontSize={24} fill={text}>
              {l} · {Math.round(((values[i] ?? 0) / total) * 100)} %
            </text>
          </g>
        ))}
      </svg>
    );
  }

  const all = chart.series.flatMap((s) => s.values);
  const max = Math.max(0, ...all);
  const min = Math.min(0, ...all);
  const span = max - min || 1;
  const padL = 80;
  const padB = 50;
  const padT = legend.length > 1 ? 50 : 16;
  const w = width - padL - 10;
  const h = height - padB - padT;
  const y = (v: number) => padT + h - ((v - min) / span) * h;
  const n = chart.labels.length || 1;
  const band = w / n;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => min + span * t);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" height="100%" role="img" aria-label="Graphique">
      {ticks.map((t, i) => (
        <g key={i}>
          <line x1={padL} x2={width - 10} y1={y(t)} y2={y(t)} stroke={grid} strokeWidth={1.5} />
          <text x={padL - 12} y={y(t) + 7} fontSize={20} textAnchor="end" fill={muted}>
            {fmt(t)}
          </text>
        </g>
      ))}
      {chart.labels.map((l, i) => (
        <text key={i} x={padL + band * i + band / 2} y={height - 14} fontSize={22} textAnchor="middle" fill={text}>
          {l}
        </text>
      ))}
      {chart.type === 'bar' &&
        chart.series.map((s, si) => {
          const bw = (band * 0.72) / chart.series.length;
          return s.values.map((v, i) => {
            const x = padL + band * i + band * 0.14 + bw * si;
            const top = y(Math.max(0, v));
            const bh = Math.abs(y(v) - y(0));
            return (
              <g key={`${si}-${i}`}>
                <rect x={x} y={top} width={bw - 4} height={Math.max(1, bh)} rx={4} fill={color(si)} />
                {chart.series.length <= 2 && (
                  <text x={x + (bw - 4) / 2} y={top - 8} fontSize={19} textAnchor="middle" fill={text}>
                    {fmt(v)}
                    {chart.unit ? ` ${chart.unit}` : ''}
                  </text>
                )}
              </g>
            );
          });
        })}
      {chart.type === 'line' &&
        chart.series.map((s, si) => {
          const pts = s.values.map((v, i) => `${padL + band * i + band / 2},${y(v)}`).join(' ');
          return (
            <g key={si}>
              <polyline points={pts} fill="none" stroke={color(si)} strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" />
              {s.values.map((v, i) => (
                <circle key={i} cx={padL + band * i + band / 2} cy={y(v)} r={7} fill={color(si)} />
              ))}
            </g>
          );
        })}
      {legend.length > 1 &&
        legend.map((l, i) => (
          <g key={i} transform={`translate(${padL + i * 220}, 8)`}>
            <rect width={20} height={20} rx={4} fill={color(i)} />
            <text x={30} y={17} fontSize={20} fill={text}>
              {l}
            </text>
          </g>
        ))}
    </svg>
  );
}
