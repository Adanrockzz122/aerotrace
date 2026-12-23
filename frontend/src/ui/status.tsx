import type { ReactNode } from "react";
import { type Action, ApiError, type Route, type Summary, words } from "../api";
import { Icon, type IconName } from "./icons";

export type Tone = "ok" | "flag" | "stop" | "wait";
const TONES: Record<Tone, string> = {
  ok: "bg-ok-wash text-ok",
  flag: "bg-flag-wash text-flag",
  stop: "bg-stop-wash text-stop",
  wait: "bg-sunk text-ink-2",
};
export const INK: Record<Tone, string> = { ok: "text-ok", flag: "text-flag", stop: "text-stop", wait: "text-ink-2" };

export const Tag = ({ tone, icon, children }: { tone: Tone; icon?: IconName; children: ReactNode }) => (
  <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium whitespace-nowrap ${TONES[tone]}`}>
    <Icon name={icon ?? ({ ok: "check", flag: "warn", stop: "cross", wait: "clock" } as const)[tone]} className="size-3.5" />
    {children}
  </span>
);

export const ACTIONS: Record<Action, { tone: Tone; icon: IconName; title: string; hint: string }> = {
  accept: { tone: "ok", icon: "check", title: "Accept", hint: "Use the part as it is" },
  rework: { tone: "flag", icon: "rework", title: "Rework", hint: "Repair or clean it, then inspect again" },
  reject: { tone: "stop", icon: "cross", title: "Reject", hint: "Do not use the part" },
  escalate: { tone: "flag", icon: "person", title: "Escalate", hint: "Send it to an engineer" },
};
export const ActionTag = ({ action }: { action: Action }) => (
  <Tag tone={ACTIONS[action].tone} icon={ACTIONS[action].icon}>
    {ACTIONS[action].title}
  </Tag>
);

const ROUTES: Record<Route, [Tone, string]> = {
  clear_pass: ["ok", "Clear pass"],
  needs_investigation: ["flag", "Needs investigation"],
  unusable_image: ["stop", "Unusable photo"],
};
export const routeText = (route: Route) => ROUTES[route][1];
export function RouteTag({ route }: { route: Route | null }) {
  if (!route) return <Tag tone="wait">Not analysed yet</Tag>;
  return <Tag tone={ROUTES[route][0]}>{ROUTES[route][1]}</Tag>;
}

const STATUS: Record<Summary["status"], string> = {
  queued: "Queued",
  processing: "Analysing photo",
  investigating: "Investigating",
  awaiting_review: "Waiting for a decision",
  reviewed: "Closed",
  failed: "Analysis failed",
};
export const statusText = (status: Summary["status"]) => STATUS[status] ?? words(status);

export const Synthetic = () => (
  <span className="border border-rule-strong px-1.5 text-xs whitespace-nowrap text-ink-2">Synthetic</span>
);

/** Says what happened and what to do next. Retry is only offered when it can help. */
export function Problem({ error, retry }: { error: unknown; retry?: () => void }) {
  const status = error instanceof ApiError ? error.status : -1;
  return (
    <div role="alert" className="flex flex-wrap items-center gap-x-4 gap-y-2 bg-stop-wash px-4 py-3">
      <Icon name={status === 0 ? "offline" : "warn"} className="size-5 text-stop" />
      <p className="min-w-0 flex-1 basis-60 font-medium text-stop">
        {error instanceof Error ? error.message : "Something went wrong."}
      </p>
      {retry && ![403, 404].includes(status) && (
        <button type="button" className="btn" onClick={retry}>
          <Icon name="restart" /> Try again
        </button>
      )}
    </div>
  );
}

/** Grey shapes in the place of what is coming, so the page does not move when it arrives. */
export function Loading({ what, rows = 5 }: { what: string; rows?: number }) {
  return (
    <div role="status" className="space-y-3 py-2">
      <span className="text-ink-2">Loading {what}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="working h-4 bg-sunk" style={{ width: `${92 - ((i * 23) % 40)}%`, animationDelay: `${i * 90}ms`, transformOrigin: "0 50%" }} />
      ))}
    </div>
  );
}

export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="py-12 text-center">
    <p className="title">{title}</p>
    {children && <div className="mx-auto mt-2 max-w-[52ch] text-ink-2">{children}</div>}
  </div>
);

export const Scroll = ({ label, children }: { label: string; children: ReactNode }) => (
  <div role="region" aria-label={label} tabIndex={0} className="overflow-x-auto">
    {children}
  </div>
);

export function PageHead({ title, children, side }: { title: string; children?: ReactNode; side?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div>
        <h1 className="display">{title}</h1>
        {children && <p className="mt-2 max-w-[68ch] text-ink-2">{children}</p>}
      </div>
      {side}
    </div>
  );
}

/** A titled part of a page: a heading on a rule, no box. */
export function Block({ title, side, children, id }: { title: string; side?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section id={id} className="min-w-0">
      <header className="mb-3 flex min-h-11 flex-wrap py-1.5 items-center justify-between gap-x-4 border-b border-rule-strong">
        <h2 className="title">{title}</h2>
        {side}
      </header>
      {children}
    </section>
  );
}

export const SAFETY =
  "Portfolio project on public data. Not a certified airworthiness tool: do not use it to accept or reject real aircraft parts.";
