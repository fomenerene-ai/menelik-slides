import type { Chart as ChartData } from '../core/model';

interface Props {
  chart: ChartData;
  palette: string[];
  text: string;
  muted: string;
  grid: string;
  font: string;
  width?: number;
  height?: number;
}

export function fmtNum(n: number): string {
  if (Math.abs(n) >= 1000) return Math.round(n).toLocaleString('fr-FR');
  return String(Math.round(n * 10) / 10).replace('.', ',');
}

/** Graphique SVG sans dépendance : barres, barres horizontales, courbe, aire, secteurs, anneau. */
export function Chart({ chart, palette, text, muted, grid, font, width = 1000, height = 440 }: Props) {
  const color = (i: number) => palette[i % palette.length] ?? '#888';
  const unit = chart.unit ? ` ${chart.unit}` : '';
  const svgProps = { viewBox: `0 0 ${width} ${height}`, width: '100%', height: '100%', role: 'img' as const, style: { fontFamily: font, display: 'block' } };

  if (chart.type === 'pie' || chart.type === 'donut') {
    const values = chart.series[0]?.values ?? [];
    const total = values.reduce((a, b) => a + Math.max(0, b), 0) || 1;
    const r = height / 2 - 16;
    const cx = r + 24;
    const cy = height / 2;
    const inner = chart.type === 'donut' ? r * 0.58 : 0;
    let angle = -Math.PI / 2;
    return (
      <svg {...svgProps} aria-label="Graphique en secteurs">
        {values.map((v, i) => {
          const a = (Math.max(0, v) / total) * Math.PI * 2;
          const a0 = angle;
          angle += a;
          const large = a > Math.PI ? 1 : 0;
          const p = (rad: number, rr: number) => `${cx + rr * Math.cos(rad)} ${cy + rr * Math.sin(rad)}`;
          if (a >= Math.PI * 2 - 1e-6) return <circle key={i} cx={cx} cy={cy} r={(r + inner) / 2} fill="none" stroke={color(i)} strokeWidth={inner ? r - inner : r} />;
          const d = inner
            ? `M ${p(a0, r)} A ${r} ${r} 0 ${large} 1 ${p(angle, r)} L ${p(angle, inner)} A ${inner} ${inner} 0 ${large} 0 ${p(a0, inner)} Z`
            : `M ${cx} ${cy} L ${p(a0, r)} A ${r} ${r} 0 ${large} 1 ${p(angle, r)} Z`;
          return <path key={i} d={d} fill={color(i)} stroke={grid} strokeWidth={2} />;
        })}
        {chart.type === 'donut' && chart.unit !== '%' && (
          <text x={cx} y={cy + 14} fontSize={44} fontWeight={800} textAnchor="middle" fill={text}>
            {fmtNum(total)}
            {unit}
          </text>
        )}
        {chart.labels.map((l, i) => (
          <g key={i} transform={`translate(${cx + r + 60}, ${cy - (chart.labels.length * 46) / 2 + i * 46})`}>
            <rect width={22} height={22} rx={6} fill={color(i)} />
            <text x={36} y={18} fontSize={24} fill={text}>
              {l}
              <tspan fill={muted}> · {Math.round(((values[i] ?? 0) / total) * 100)} %</tspan>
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
  const legend = chart.series.length > 1;
  const n = chart.labels.length || 1;

  if (chart.type === 'hbar') {
    const padL = Math.min(320, 20 + Math.max(...chart.labels.map((l) => l.length)) * 13);
    const padT = legend ? 44 : 6;
    const band = (height - padT) / n;
    const bw = (band * 0.7) / chart.series.length;
    const x = (v: number) => padL + ((v - Math.min(0, min)) / span) * (width - padL - 110);
    return (
      <svg {...svgProps} aria-label="Graphique en barres horizontales">
        {chart.labels.map((l, i) => (
          <text key={i} x={padL - 14} y={padT + band * i + band / 2 + 8} fontSize={22} textAnchor="end" fill={text}>
            {l}
          </text>
        ))}
        {chart.series.map((s, si) =>
          s.values.map((v, i) => {
            const y = padT + band * i + band * 0.15 + bw * si;
            const x0 = x(0);
            const x1 = x(v);
            return (
              <g key={`${si}-${i}`}>
                <rect x={Math.min(x0, x1)} y={y} width={Math.max(2, Math.abs(x1 - x0))} height={bw - 4} rx={Math.min(8, bw / 3)} fill={color(si)} />
                <text x={Math.max(x0, x1) + 10} y={y + (bw - 4) / 2 + 8} fontSize={20} fill={text} fontWeight={700}>
                  {fmtNum(v)}
                  {unit}
                </text>
              </g>
            );
          }),
        )}
        {legend && <Legend names={chart.series.map((s) => s.name)} color={color} text={text} x={padL} />}
      </svg>
    );
  }

  const padL = 78;
  const padB = 48;
  const padT = legend ? 56 : 24;
  const w = width - padL - 12;
  const h = height - padB - padT;
  const y = (v: number) => padT + h - ((v - min) / span) * h;
  const band = w / n;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((k) => min + span * k);

  return (
    <svg {...svgProps} aria-label="Graphique">
      {ticks.map((tk, i) => (
        <g key={i}>
          <line x1={padL} x2={width - 12} y1={y(tk)} y2={y(tk)} stroke={grid} strokeWidth={1.5} />
          <text x={padL - 12} y={y(tk) + 7} fontSize={19} textAnchor="end" fill={muted}>
            {fmtNum(tk)}
          </text>
        </g>
      ))}
      {chart.labels.map((l, i) => (
        <text key={i} x={padL + band * i + band / 2} y={height - 12} fontSize={21} textAnchor="middle" fill={text}>
          {l}
        </text>
      ))}
      {chart.type === 'bar' &&
        chart.series.map((s, si) => {
          const bw = (band * 0.7) / chart.series.length;
          return s.values.map((v, i) => {
            const bx = padL + band * i + band * 0.15 + bw * si;
            const top = y(Math.max(0, v));
            const bh = Math.abs(y(v) - y(0));
            return (
              <g key={`${si}-${i}`}>
                <rect x={bx} y={top} width={bw - 6} height={Math.max(2, bh)} rx={Math.min(8, bw / 4)} fill={color(si)} />
                {chart.series.length <= 2 && (
                  <text x={bx + (bw - 6) / 2} y={top - 9} fontSize={19} fontWeight={700} textAnchor="middle" fill={text}>
                    {fmtNum(v)}
                    {unit}
                  </text>
                )}
              </g>
            );
          });
        })}
      {(chart.type === 'line' || chart.type === 'area') &&
        chart.series.map((s, si) => {
          const pts = s.values.map((v, i) => [padL + band * i + band / 2, y(v)] as const);
          const line = pts.map((p) => p.join(',')).join(' ');
          const first = pts[0];
          const last = pts[pts.length - 1];
          return (
            <g key={si}>
              {chart.type === 'area' && first && last && (
                <polygon points={`${first[0]},${y(Math.max(min, 0))} ${line} ${last[0]},${y(Math.max(min, 0))}`} fill={color(si)} opacity={0.22} />
              )}
              <polyline points={line} fill="none" stroke={color(si)} strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" />
              {pts.map((p, i) => (
                <circle key={i} cx={p[0]} cy={p[1]} r={7} fill={color(si)} stroke={grid} strokeWidth={2} />
              ))}
            </g>
          );
        })}
      {legend && <Legend names={chart.series.map((s) => s.name)} color={color} text={text} x={padL} />}
    </svg>
  );
}

function Legend({ names, color, text, x }: { names: string[]; color: (i: number) => string; text: string; x: number }) {
  return (
    <>
      {names.map((l, i) => (
        <g key={i} transform={`translate(${x + i * 230}, 6)`}>
          <rect width={20} height={20} rx={5} fill={color(i)} />
          <text x={30} y={17} fontSize={20} fill={text}>
            {l}
          </text>
        </g>
      ))}
    </>
  );
}
