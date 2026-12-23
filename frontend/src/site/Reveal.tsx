import { type PointerEvent, useRef, useState } from "react";
import type { Region } from "../api";
import { OutlineLayer, PartPhoto } from "../case/Photo";
import { Icon } from "../ui/icons";
import { type HomeCase, photo } from "./data";

/** The photo with a line to drag: plain on the left, what the detector sees on the right. */
export function Reveal({ item }: { item: HomeCase }) {
  const box = useRef<HTMLDivElement>(null);
  const [cut, setCut] = useState(50);
  const [touched, setTouched] = useState(false);
  const image = photo(item.slug);
  const { width, height } = item.outline!;
  const main = item.finding.regions[0];

  const follow = (event: PointerEvent) => {
    const { left, width } = box.current!.getBoundingClientRect();
    setCut(Math.round(Math.min(100, Math.max(0, (100 * (event.clientX - left)) / width)) * 10) / 10);
  };
  const seen = cut < (100 * (main.x + main.width / 2)) / width;

  return (
    <figure>
      <div className="grid grid-cols-[minmax(0,1fr)_44px]">
        <div
          ref={box}
          className={`reveal relative ${touched ? "" : "reveal-intro"}`}
          style={{ "--cut": `${cut}%` } as React.CSSProperties}
          onPointerDown={(e) => {
            if (e.button) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            setTouched(true);
            follow(e);
          }}
          onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && follow(e)}
        >
          <PartPhoto
            {...image}
            heat={undefined}
            sizes="(min-width: 1360px) 660px, (min-width: 1024px) 50vw, 92vw"
            alt="Lobed metal nut with a scratched patch at the lower right, photographed from above"
            eager
          >
            <div className="reveal-top absolute inset-0">
              <img src={image.heat} fetchPriority="low" alt="" width={350} height={350} className="absolute inset-0 size-full" style={{ opacity: 0.8 }} draggable={false} />
              <OutlineLayer outline={item.outline!} />
            </div>
          </PartPhoto>
          <div className="reveal-line pointer-events-none absolute inset-y-0">
            <span className="absolute inset-y-0 -left-px w-0.5 bg-white shadow-[0_0_0_1px_#15191a80]" />
            <label className="pointer-events-auto absolute top-1/2 left-0 flex size-12 -translate-1/2 items-center justify-center rounded-full bg-white text-[#15191a] shadow-[0_0_0_1px_#15191a80] has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent">
              <Icon name="drag" className="size-5" />
              <input
                type="range"
                className="sr-only"
                min={0}
                max={100}
                value={cut}
                aria-label="Uncover the heatmap and the outline"
                aria-valuetext={`${Math.round(100 - cut)}% of the photo shows the heatmap`}
                onChange={(e) => {
                  setTouched(true);
                  setCut(Number(e.target.value));
                }}
              />
            </label>
          </div>
        </div>
        <Dimension region={main} size={[width, height]} axis="y" shown={seen} />
        <Dimension region={main} size={[width, height]} axis="x" shown={seen} />
      </div>
      <figcaption className="mt-1 text-ink-2">
        Drag the line. Right of it, the photo shows what the detector found: a {item.finding.defect_type?.label} in{" "}
        {item.finding.regions.length} marked regions, <span className="num text-ink">{total(item).toFixed(2)}%</span> of the photo.
      </figcaption>
    </figure>
  );
}

export const total = (item: { finding: { regions: Region[] } }) =>
  item.finding.regions.reduce((sum, r) => sum + r.area_percent, 0);

/** A dimension line as on a technical drawing. Pixels, because the photo has no physical scale. */
function Dimension({ region, size, axis, shown }: { region: Region; size: [number, number]; axis: "x" | "y"; shown: boolean }) {
  const [start, length, full] = axis === "x" ? [region.x, region.width, size[0]] : [region.y, region.height, size[1]];
  const style = { [axis === "x" ? "left" : "top"]: `${(100 * start) / full}%`, [axis === "x" ? "width" : "height"]: `${(100 * length) / full}%` };
  return (
    <div className={`relative transition-opacity duration-200 ${axis === "x" ? "h-9" : ""} ${shown ? "" : "opacity-0"}`} aria-hidden>
      {axis === "x" ? (
        <div className="absolute top-2 h-3 border-x border-ink-2" style={style}>
          <span className="absolute inset-x-0 top-1/2 border-t border-ink-2" />
          <span className="num absolute top-1/2 left-1/2 -translate-1/2 bg-page px-2 text-xs whitespace-nowrap text-ink-2">{length} px</span>
        </div>
      ) : (
        <div className="absolute left-2 w-3 border-y border-ink-2" style={style}>
          <span className="absolute inset-y-0 left-1/2 border-l border-ink-2" />
          <span className="num absolute top-1/2 left-1/2 -translate-1/2 bg-page py-2 text-xs leading-none whitespace-nowrap text-ink-2 [writing-mode:vertical-rl]">{length} px</span>
        </div>
      )}
    </div>
  );
}
