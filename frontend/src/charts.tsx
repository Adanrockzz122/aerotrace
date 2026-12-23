import { More } from "./ui/controls";
import { Scroll } from "./ui/status";
import { type ReactNode, useState } from "react";

export interface Series {
  name: string;
  color: 1 | 2;
  points: [number, number][];
}

const W = 520;
const H = 260;
const PAD = { left: 48, right: 16, top: 14, bottom: 42 };
const ticks = (max: number, count = 5) => {
  const raw = max / count;
  const base = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * base).find((s) => max / s <= count) ?? raw;
  return Array.from({ length: Math.floor(max / step + 1e-6) + 1 }, (_, i) => i * step);
};

export const Legend = ({ items }: { items: { name: string; color: number | string }[] }) => (
  <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
    {items.map((item) => (
      <li key={item.name} className="flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 " style={{ background: typeof item.color === "string" ? `var(--${item.color})` : `var(--c${item.color})` }} />
        {item.name}
      </li>
    ))}
  </ul>
);

/** Lines on one pair of axes. The pointer picks the nearest x and shows every series there. */
export function LineChart({
  title,
  series,
  x,
  y,
  xMax,
  yMax,
  diagonal,
  format = (v) => `${(v * 100).toFixed(v * 100 < 10 && v > 0 ? 1 : 0)}%`,
}: {
  title: string;
  series: Series[];
  x: string;
  y: string;
  xMax: number;
  yMax: number;
  diagonal?: string;
  format?: (value: number) => string;
}) {
  const [at, setAt] = useState<number | null>(null);
  const px = (v: number) => PAD.left + (v / xMax) * (W - PAD.left - PAD.right);
  const py = (v: number) => H - PAD.bottom - (v / yMax) * (H - PAD.top - PAD.bottom);
  const nearest = (points: [number, number][], value: number) =>
    points.reduce((a, b) => (Math.abs(b[0] - value) < Math.abs(a[0] - value) ? b : a));
  const shared = at === null ? null : nearest(series.flatMap((s) => s.points), at)[0];
  return (
    <figure>
      <figcaption className="mb-3 text-ink-2">{title}</figcaption>
      {series.length > 1 && <Legend items={series} />}
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={title}
          className="w-full"
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            const value = (((e.clientX - box.left) / box.width) * W - PAD.left) / (W - PAD.left - PAD.right);
            setAt(Math.min(1, Math.max(0, value)) * xMax);
          }}
          onPointerLeave={() => setAt(null)}
        >
          {ticks(yMax).map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={py(t)} y2={py(t)} stroke="var(--rule)" />
              <text x={PAD.left - 7} y={py(t) + 4} textAnchor="end" fontSize="12" fill="var(--ink-2)">
                {format(t)}
              </text>
            </g>
          ))}
          {ticks(xMax).map((t) => (
            <text key={t} x={px(t)} y={H - PAD.bottom + 17} textAnchor="middle" fontSize="12" fill="var(--ink-2)">
              {format(t)}
            </text>
          ))}
          <text x={(PAD.left + W - PAD.right) / 2} y={H - 6} textAnchor="middle" fontSize="12" fill="var(--ink-2)">
            {x}
          </text>
          {diagonal && (
            <>
              <line
                x1={px(0)}
                y1={py(0)}
                x2={px(Math.min(xMax, yMax))}
                y2={py(Math.min(xMax, yMax))}
                stroke="var(--rule-strong)"
                strokeWidth="1.5"
                strokeDasharray="5 4"
              />
              <text x={px(Math.min(xMax, yMax) * 0.72)} y={py(Math.min(xMax, yMax) * 0.4)} textAnchor="start" fontSize="12" fill="var(--ink-2)">
                {diagonal}
              </text>
            </>
          )}
          {shared !== null && (
            <line x1={px(shared)} x2={px(shared)} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--rule-strong)" />
          )}
          {series.map((s) => (
            <g key={s.name}>
              <polyline
                points={s.points.map(([a, b]) => `${px(a)},${py(b)}`).join(" ")}
                fill="none"
                stroke={`var(--c${s.color})`}
                strokeWidth="2"
                strokeLinejoin="round"
                strokeDasharray={s.color === 2 ? "7 4" : undefined}
              />
              {(shared !== null || s.points.length < 9) &&
                (shared !== null ? [nearest(s.points, shared)] : s.points).map(([a, b]) => (
                  <circle key={a} cx={px(a)} cy={py(b)} r="4" fill={`var(--c${s.color})`} stroke="var(--page)" strokeWidth="2" />
                ))}
            </g>
          ))}
        </svg>
        {shared !== null && (
          <div className="bg-sheet shadow-lift pointer-events-none absolute top-1 right-2 z-10 px-3 py-2 text-xs" role="status">
            <div className="text-ink-2">
              {x}: {format(shared)}
            </div>
            {series.map((s) => (
              <div key={s.name} className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 " style={{ background: `var(--c${s.color})` }} />
                {s.name}: <span className="num">{format(nearest(s.points, shared)[1])}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      <p className="text-xs text-ink-2">Vertical axis: {y}</p>
    </figure>
  );
}

/** Horizontal bars with the value at the end. Rows may hold one bar per series. */
export function Bars({
  title,
  rows,
  series,
  max,
  format,
}: {
  title: string;
  rows: { name: string; values: (number | null)[]; note?: string; main?: boolean }[];
  series: { name: string; color: 1 | 2; tone?: "flag" }[];
  max: number;
  format: (value: number) => string;
}) {
  // When one row is the subject, the others step back to grey.
  const compared = rows.some((r) => r.main);
  return (
    <figure>
      <figcaption className="mb-3 text-ink-2">{title}</figcaption>
      {series.length > 1 && <Legend items={series} />}
      <ul className="space-y-2">
        {rows.map((row) => (
          <li key={row.name} className="grid grid-cols-[minmax(90px,34%)_1fr] items-center gap-3">
            <span className={`text-xs leading-tight ${row.main ? "font-semibold" : ""}`}>{row.name}</span>
            <span className="space-y-0.5 border-l border-rule-strong">
              {row.values.map((value, i) => (
                <span
                  key={series[i].name}
                  className="flex items-center gap-2"
                  title={`${row.name}, ${series[i].name}: ${value === null ? "not measured" : format(value)}${row.note ? `. ${row.note}` : ""}`}
                >
                  <span
                    className={`block ${row.main ? "h-4" : "h-3"}`}
                    style={{ width: `${((value ?? 0) / max) * 78}%`, background: series[i].tone ? `var(--${series[i].tone})` : `var(--c${compared && !row.main ? 2 : series[i].color})` }}
                  />
                  <span className="num text-xs">{value === null ? "not measured" : format(value)}</span>
                </span>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

/** The same numbers as a table, for screen readers and for checking exact values. */
export function DataTable({ head, rows, open = false }: { head: string[]; rows: ReactNode[][]; open?: boolean }) {
  const table = (
    <Scroll label="Table of results">
      <table className="grid-table">
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={h} className={i ? "text-right!" : ""}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => (
            <tr key={r}>
              {row.map((cell, i) => (
                <td key={head[i]} className={i ? "num text-right" : "min-w-36"}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Scroll>
  );
  return open ? (
    table
  ) : (
    <More title="Show the numbers">{table}</More>
  );
}
