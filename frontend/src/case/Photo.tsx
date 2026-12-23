import type { ReactNode } from "react";
import { type Outline, type Region } from "../api";

/** The outline of the marked regions: a white scribed line with a dark edge, readable on any photo. */
export function OutlineLayer({ outline, draw = false }: { outline: Outline; draw?: boolean }) {
  return (
    <svg
      viewBox={`0 0 ${outline.width} ${outline.height}`}
      className="pointer-events-none absolute inset-0 size-full"
      preserveAspectRatio="none"
      aria-hidden
    >
      {outline.paths.map((d, i) => (
        <g key={i}>
          <path d={d} pathLength={1} className={`outline-path ${draw ? "draw" : ""}`} stroke="#15191a" strokeWidth="5" />
          <path d={d} pathLength={1} className={`outline-path ${draw ? "draw" : ""}`} stroke="#fff" strokeWidth="2" />
        </g>
      ))}
    </svg>
  );
}

/** Numbered pins at the corner of each region. */
export function Pins({ regions, outline }: { regions: Region[]; outline: Outline }) {
  const shapes = outline.paths.map((d) => {
    const n = (d.match(/-?[\d.]+/g) ?? []).map(Number);
    return n.flatMap((x, i) => (i % 2 ? [] : [[x, n[i + 1]]]));
  });
  const middle = (points: number[][], axis: number) => {
    const all = points.map((p) => p[axis]);
    return (Math.min(...all) + Math.max(...all)) / 2;
  };
  const taken: number[][] = [];
  return regions.map((r) => {
    const off = (points: number[][]) => Math.hypot(middle(points, 0) - r.x - r.width / 2, middle(points, 1) - r.y - r.height / 2);
    const shape = shapes.filter((s) => s.length).sort((a, b) => off(a) - off(b))[0] ?? [[r.x + r.width, r.y]];
    // Each number sits on the edge of its region, at the corner where no other number is.
    const corners = [[1, -1], [-1, -1], [1, 1], [-1, 1]].map(([dx, dy]) => ({
      dx,
      dy,
      at: shape.reduce((best, p) => (p[0] * dx + p[1] * dy > best[0] * dx + best[1] * dy ? p : best)),
    }));
    const free = corners.find(({ at }) => taken.every((t) => Math.hypot(t[0] - at[0], t[1] - at[1]) > outline.width / 11)) ?? corners[3];
    taken.push(free.at);
    return (
      <span
        key={r.id}
        className="num pointer-events-none absolute flex size-6 items-center justify-center rounded-full bg-[#15191a] text-xs text-white ring-2 ring-white"
        style={{
          left: `clamp(4px, calc(${(100 * free.at[0]) / outline.width}% - ${12 - 10 * free.dx}px), calc(100% - 28px))`,
          top: `clamp(4px, calc(${(100 * free.at[1]) / outline.height}% - ${12 - 10 * free.dy}px), calc(100% - 28px))`,
        }}
      >
        {r.id}
      </span>
    );
  });
}

/** The inspected photo with its layers. The photo is always the brightest thing on the page. */
export function PartPhoto({
  src,
  srcSet,
  sizes,
  alt,
  heat,
  heatOpacity = 0.65,
  outline,
  draw,
  children,
  className = "",
  eager = false,
  ratio = 1,
  name,
}: {
  src: string;
  srcSet?: string;
  sizes?: string;
  alt: string;
  heat?: string;
  heatOpacity?: number;
  outline?: Outline | null;
  draw?: boolean;
  children?: ReactNode;
  className?: string;
  eager?: boolean;
  ratio?: number;
  name?: string;
}) {
  return (
    <div
      className={`relative w-full overflow-hidden bg-plate ${className}`}
      style={{ aspectRatio: ratio, viewTransitionName: name }}
    >
      <img
        src={src}
        srcSet={srcSet}
        sizes={sizes}
        alt={alt}
        width={700}
        height={Math.round(700 / ratio)}
        fetchPriority={eager ? "high" : undefined}
        loading={eager ? "eager" : "lazy"}
        className="absolute inset-0 size-full"
        draggable={false}
      />
      {heat && (
        <img
          src={heat}
          fetchPriority="low"
          alt=""
          width={350}
          height={Math.round(350 / ratio)}
          loading={eager ? "eager" : "lazy"}
          className="absolute inset-0 size-full"
          style={{ opacity: heatOpacity }}
          draggable={false}
        />
      )}
      {outline && <OutlineLayer outline={outline} draw={draw} />}
      {children}
    </div>
  );
}
