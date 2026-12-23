import {
  type ButtonHTMLAttributes,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Icon } from "./icons";

const TRAVEL = 22;

/** On or off. Click, drag, Space or Enter. The state changes at once; only the knob takes time. */
export function Switch({
  on,
  onChange,
  label,
  icon,
  hideLabel = false,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  label: string;
  icon?: ReactNode;
  hideLabel?: boolean;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ x: number; at: number; moved: boolean } | null>(null);
  const dragged = useRef(false);

  const place = (at: number | null) => {
    const knob = button.current!.querySelector<HTMLElement>(".switch-knob")!;
    const track = knob.parentElement!;
    if (at === null) {
      delete button.current!.dataset.dragging;
      for (const name of ["--l", "--r", "background"]) knob.style.removeProperty(name);
      track.style.removeProperty("background");
      return;
    }
    button.current!.dataset.dragging = "";
    knob.style.setProperty("--l", `${Math.max(0, at - 3)}px`);
    knob.style.setProperty("--r", `${Math.max(0, TRAVEL - at - 3)}px`);
    track.style.background = `color-mix(in oklab, var(--accent) ${(at / TRAVEL) * 100}%, var(--rule-strong))`;
  };
  const move = (event: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const delta = event.clientX - d.x;
    if (Math.abs(delta) > 3) d.moved = true;
    if (!d.moved) return;
    d.at = Math.min(TRAVEL, Math.max(0, (on ? TRAVEL : 0) + delta));
    place(d.at);
  };
  const end = () => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    dragged.current = true;
    place(null);
    const next = d.at > TRAVEL / 2;
    if (next !== on) onChange(next);
  };

  const control = (
    <button
      ref={button}
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className="switch"
      onPointerDown={(e) => {
        dragged.current = false;
        drag.current = { x: e.clientX, at: on ? TRAVEL : 0, moved: false };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onClick={() => {
        // A drag has already decided. The click that follows it must not undo that.
        if (dragged.current) dragged.current = false;
        else onChange(!on);
      }}
    >
      <span className="switch-track">
        <span className="switch-knob" />
      </span>
    </button>
  );
  return (
    <span className="inline-flex items-center gap-2.5">
      {icon}
      {!hideLabel && (
        <span aria-hidden className="cursor-pointer select-none" onClick={() => onChange(!on)}>
          {label}
        </span>
      )}
      {control}
    </span>
  );
}

export interface TabItem {
  id: string;
  label: string;
}

/** Tabs with one indicator that slides between them. Arrow keys move, as in any tab list. */
/** The class for content that replaced other content. The first content is simply there. */
export function useSwap(value: unknown) {
  const first = useRef(value);
  const moved = useRef(false);
  if (value !== first.current) moved.current = true;
  return moved.current ? "appear" : "";
}

export function Tabs({
  items,
  value,
  onChange,
  label,
  panel,
  className = "",
}: {
  items: TabItem[];
  value: string;
  onChange: (id: string) => void;
  label: string;
  panel: string;
  className?: string;
}) {
  const row = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const box = row.current!;
    const place = () => {
      const tab = box.querySelector<HTMLElement>('[aria-selected="true"]');
      if (!tab) return;
      mark.current!.style.transform = `translate(${tab.offsetLeft}px, ${tab.offsetTop + tab.offsetHeight - 2}px) scaleX(${tab.offsetWidth / 100})`;
      // Keep the chosen tab in view inside its own row. Never scrolls the page.
      if (box.scrollWidth > box.clientWidth)
        box.scrollLeft = tab.offsetLeft - (box.clientWidth - tab.offsetWidth) / 2;
    };
    place();
    const frame = requestAnimationFrame(() => mark.current && (mark.current.dataset.ready = ""));
    const watch = new ResizeObserver(place);
    watch.observe(box);
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
    };
  }, [value, items.length]);
  const onKey = (event: KeyboardEvent) => {
    const at = items.findIndex((i) => i.id === value);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: items.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const next = items[(to + items.length) % items.length];
    onChange(next.id);
    row.current!.querySelector<HTMLElement>(`[data-tab="${next.id}"]`)?.focus();
  };
  return (
    <div ref={row} role="tablist" aria-label={label} className={`tabs ${className}`} onKeyDown={onKey}>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          id={`${panel}-${item.id}`}
          data-tab={item.id}
          aria-selected={item.id === value}
          aria-controls={panel}
          tabIndex={item.id === value ? 0 : -1}
          className="tab"
          onClick={() => onChange(item.id)}
        >
          {item.label}
        </button>
      ))}
      <span ref={mark} className="tab-mark" aria-hidden />
    </div>
  );
}

/** A button that keeps its width while it works and when it is done. */
export function WorkButton({
  state,
  children,
  working,
  done,
  className = "",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  state: "idle" | "working" | "done";
  working: string;
  done?: string;
}) {
  const hidden = state !== "idle";
  return (
    <button {...rest} className={`btn ${className}`} aria-busy={state === "working"} disabled={rest.disabled || hidden}>
      <span className={`inline-flex items-center gap-2 ${hidden ? "invisible" : ""}`}>{children}</span>
      {hidden && (
        <span className="appear absolute inset-0 inline-flex items-center justify-center gap-2" role="status">
          {state === "working" ? <Spinner /> : <Icon name="check" />}
          {state === "working" ? working : (done ?? "Done")}
        </span>
      )}
    </button>
  );
}

export const Spinner = () => (
  <svg viewBox="0 0 16 16" className="spin size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <path d="M8 2a6 6 0 1 1-6 6" />
  </svg>
);

export function Range({
  label,
  value,
  onChange,
  id,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  id?: string;
}) {
  return (
    <label className="flex min-w-0 flex-1 items-center gap-3">
      <span className="shrink-0">{label}</span>
      <input
        id={id}
        type="range"
        min={0}
        max={100}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="range"
        style={{ "--fill": `${value}%` } as React.CSSProperties}
        aria-valuetext={`${value}%`}
      />
      <span className="num w-11 shrink-0 text-right">{value}%</span>
    </label>
  );
}

/** A dialog that grows from the control that opened it and gives the focus back. */
export function Pop({
  open,
  onClose,
  label,
  className = "",
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (open && !dialog.open) {
      const from = document.activeElement?.getBoundingClientRect();
      dialog.showModal();
      const box = dialog.getBoundingClientRect();
      if (from?.width) {
        dialog.style.setProperty("--from-x", `${from.left + from.width / 2 - box.left}px`);
        dialog.style.setProperty("--from-y", `${from.top + from.height / 2 - box.top}px`);
      }
    } else if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className={`pop m-auto bg-sheet shadow-lift ${className}`}
    >
      {children}
    </dialog>
  );
}

export function More({ title, children, open = false }: { title: ReactNode; children: ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group">
      <summary className="flex min-h-11 items-center gap-2 font-medium hover:text-accent">
        <Icon name="chevron" className="size-4 -rotate-90 transition-transform duration-200 group-open:rotate-0" />
        {title}
      </summary>
      <div className="pt-1 pb-3">{children}</div>
    </details>
  );
}

export function useMedia(query: string) {
  const [match, setMatch] = useState(false);
  useEffect(() => {
    const media = matchMedia(query);
    const update = () => setMatch(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);
  return match;
}
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
