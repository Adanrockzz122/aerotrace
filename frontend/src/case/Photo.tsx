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
export const Pins = ({ regions, size }: { regions: Region[]; size: [number, number] }) => (
  <>
    {regions.map((r, i) => {
      // Small neighbours would hide each other's number, so the later one moves below its region.
      const crowded = regions.slice(0, i).some((o) => Math.abs(o.x + o.width - r.x - r.width) < size[0] / 12 && Math.abs(o.y - r.y) < size[1] / 12);
      return (
      <span
        key={r.id}
        className="num pointer-events-none absolute flex size-6 items-center justify-center rounded-full bg-[#15191a] text-xs text-white ring-2 ring-white"
        style={{
          left: `clamp(4px, calc(${(100 * (r.x + r.width)) / size[0]}% - 6px), calc(100% - 28px))`,
          top: `clamp(4px, calc(${(100 * (crowded ? r.y + r.height : r.y)) / size[1]}% - ${crowded ? 0 : 18}px), calc(100% - 28px))`,
        }}
      >
        {r.id}
      </span>
      );
    })}
  </>
);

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
