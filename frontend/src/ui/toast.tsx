import { useSyncExternalStore } from "react";
import { Icon, type IconName } from "./icons";

interface Toast {
  id: number;
  text: string;
  icon: IconName;
  undo?: () => void;
}
let shown: Toast | null = null;
let timer = 0;
let count = 0;
const listeners = new Set<() => void>();
const set = (toast: Toast | null) => {
  shown = toast;
  for (const tell of listeners) tell();
};
const later = () => {
  clearTimeout(timer);
  timer = window.setTimeout(() => set(null), 6000);
};

/** One short message at a time. Pass `undo` only when it really puts everything back. */
export function toast(text: string, { icon = "check", undo }: { icon?: IconName; undo?: () => void } = {}) {
  set({ id: ++count, text, icon, undo });
  later();
}

export function Toasts() {
  const item = useSyncExternalStore(
    (tell) => (listeners.add(tell), () => void listeners.delete(tell)),
    () => shown,
  );
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-4 print:hidden">
      {item && (
        <div
          key={item.id}
          className="appear pointer-events-auto flex min-h-12 items-center gap-3 rounded-ctl bg-ink py-1 pr-1.5 pl-4 text-page shadow-lift"
          onPointerEnter={() => clearTimeout(timer)}
          onPointerLeave={later}
          onFocus={() => clearTimeout(timer)}
          onBlur={later}
        >
          <Icon name={item.icon} />
          <span className="pr-2">{item.text}</span>
          {item.undo && (
            <button
              type="button"
              className="min-h-10 rounded-ctl px-3 font-semibold underline underline-offset-4"
              onClick={() => {
                item.undo!();
                set(null);
              }}
            >
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}
