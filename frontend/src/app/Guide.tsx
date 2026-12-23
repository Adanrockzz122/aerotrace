import { useEffect, useState } from "react";
import { Icon } from "../ui/icons";

const KEY = "aerotrace-guide-seen";
const TIPS = [
  ["Pick a sample", "Start with the scratched nut. It needs an investigation, so you see every step."],
  ["Check the part number", "It decides which rules apply. Samples fill it in for you."],
  ["Start the inspection", "The photo is scored first. If it looks unusual, an agent collects evidence while you watch."],
];

/** Three hints for the first visit. They sit in the page, so nothing is covered or blocked. */
export function Guide() {
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    try {
      if (!localStorage.getItem(KEY)) setAt(0);
    } catch {
      // Without storage the guide stays away rather than coming back on every visit.
    }
  }, []);
  if (at === null) return null;
  const close = () => {
    setAt(null);
    localStorage.setItem(KEY, "1");
  };
  const last = at === TIPS.length - 1;
  return (
    <section aria-label="First-visit guide" className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-2 border-l-2 border-accent bg-accent-wash py-3 pr-3 pl-4">
      <span className="num text-ink-2">
        {at + 1} of {TIPS.length}
      </span>
      <p key={at} className="appear min-w-0 flex-1 basis-72" aria-live="polite">
        <strong className="font-semibold">{TIPS[at][0]}.</strong> {TIPS[at][1]}
      </p>
      <span className="flex gap-1">
        {!last && (
          <button type="button" className="btn btn-bare" onClick={close}>
            Skip
          </button>
        )}
        <button type="button" className="btn" onClick={last ? close : () => setAt(at + 1)}>
          {last ? "Done" : "Next"} {!last && <Icon name="arrow" />}
        </button>
      </span>
    </section>
  );
}
