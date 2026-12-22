import type { ReactNode } from "react";
import { type Action, ApiError, type Route, type Summary, words } from "./api";

export function Panel({
  title,
  side,
  children,
  flush = false,
}: {
  title: string;
  side?: ReactNode;
  children: ReactNode;
  flush?: boolean;
}) {
  return (
    <section className="sheet min-w-0">
      <header className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b px-4 py-2">
        <h2>{title}</h2>
        {side}
      </header>
      <div className={flush ? "" : "p-4"}>{children}</div>
    </section>
  );
}

/** A wide table that scrolls sideways on small screens, with the arrow keys as well. */
export function Scroll({ label, sheet = false, children }: { label: string; sheet?: boolean; children: ReactNode }) {
  return (
    <div role="region" aria-label={label} tabIndex={0} className={`overflow-x-auto ${sheet ? "sheet" : ""}`}>
      {children}
    </div>
  );
}

/** Cells like the title block of an engineering drawing: a small name above its value. */
export function TitleBlock({ cells }: { cells: [string, ReactNode][] }) {
  return (
    <dl className="sheet flex flex-wrap gap-px bg-rule!">
      {cells.map(([name, value]) => (
        <div key={name} className="min-w-0 grow basis-2/5 bg-sheet px-3 py-2 sm:basis-1/4 lg:basis-0">
          <dt className="text-xs whitespace-nowrap text-ink-2">{name}</dt>
          <dd className="font-medium break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const SHAPES = {
  ok: "M2 6.5 5 9.5 10.5 3",
  flag: "M6 1.5 11 10.5H1Z M6 5v2.6",
  stop: "M2.5 2.5l7 7m0-7l-7 7",
  wait: "M6 1.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9ZM6 3.5V6l1.8 1.2",
};
const TONES = {
  ok: "bg-ok-wash text-ok",
  flag: "bg-flag-wash text-flag",
  stop: "bg-stop-wash text-stop",
  wait: "bg-sunk text-ink-2",
};

export function Tag({ tone, children }: { tone: keyof typeof TONES; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-sm px-2 py-0.5 text-[13px] font-medium whitespace-nowrap ${TONES[tone]}`}
    >
      <svg viewBox="0 0 12 12" className="size-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
        <path d={SHAPES[tone]} />
      </svg>
      {children}
    </span>
  );
}

const ACTION_TONE: Record<Action, keyof typeof TONES> = {
  accept: "ok",
  rework: "flag",
  reject: "stop",
  escalate: "flag",
};
export const ActionTag = ({ action }: { action: Action }) => (
  <Tag tone={ACTION_TONE[action]}>{action.charAt(0).toUpperCase() + action.slice(1)}</Tag>
);

const ROUTES: Record<Route, [keyof typeof TONES, string]> = {
  clear_pass: ["ok", "Clear pass"],
  needs_investigation: ["flag", "Needs investigation"],
  unusable_image: ["stop", "Unusable image"],
};
export function RouteTag({ route }: { route: Route | null }) {
  if (!route) return <Tag tone="wait">Not analysed yet</Tag>;
  return <Tag tone={ROUTES[route][0]}>{ROUTES[route][1]}</Tag>;
}

const STATUS: Record<Summary["status"], string> = {
  queued: "Queued",
  processing: "Analysing image",
  investigating: "Investigating",
  awaiting_review: "Waiting for review",
  reviewed: "Closed",
  failed: "Analysis failed",
};
export const statusText = (status: Summary["status"]) => STATUS[status] ?? words(status);

export const Synthetic = () => (
  <span className="rounded-sm border border-rule-strong px-1.5 text-xs text-ink-2">Synthetic</span>
);

export function Problem({ error, retry }: { error: unknown; retry?: () => void }) {
  const denied = error instanceof ApiError && error.status === 403;
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 border border-stop bg-stop-wash px-4 py-3">
      <p className="text-stop">{error instanceof Error ? error.message : "Something went wrong."}</p>
      {retry && !denied && (
        <button className="btn" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function Loading({ what }: { what: string }) {
  return (
    <div role="status" className="animate-pulse border border-dashed border-rule-strong px-4 py-8 text-center text-ink-2">
      Loading {what}
    </div>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => (
  <p className="px-4 py-8 text-center text-ink-2">{children}</p>
);

export function PageHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-4">
      <h1>{title}</h1>
      {children && <p className="mt-1 max-w-[72ch] text-ink-2">{children}</p>}
    </div>
  );
}
