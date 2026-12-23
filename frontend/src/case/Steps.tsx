import { type AgentEvent, words } from "../api";

const NAMES: Record<string, string> = {
  finding: "Reads the finding",
  plan: "Plans the search",
  tool: "Collects evidence",
  draft: "Writes a draft",
  verify: "Checks every claim",
  revise: "Rewrites the draft",
  finish: "Draft ready",
  stop: "Stopped",
  resume: "Continues",
};
const TOOLS: Record<string, string> = {
  get_part_info: "Reads the part record",
  compare_regions: "Compares the marked area with the rules",
  find_similar_cases: "Looks for similar past cases",
  search_standards: "Searches the public handbooks",
};

export type StepEvent = Pick<AgentEvent, "id" | "step" | "summary" | "detail"> & { at?: string; query?: string | null };

/** What one step did, in plain words. The tool names stay out of sight. */
export function describe(event: StepEvent) {
  const tool = event.step === "tool" ? event.summary.split(":")[0] : "";
  const title = TOOLS[tool] ?? NAMES[event.step] ?? words(event.step);
  const count = /: (\d+) new item/.exec(event.summary);
  const failed = event.step === "stop" || event.summary.endsWith("failed");
  // The finding is already on the page, so it is not repeated here.
  const text =
    event.step === "finding" ? "" : tool && count ? (count[1] === "0" ? "Nothing new found." : "") : words(event.summary);
  return { title, text, failed };
}

/** The agent's work, one line per step. `hideAction` keeps the suggestion back until the visitor has decided. */
export function Steps({
  events,
  active,
  times,
  hideAction = false,
}: {
  events: StepEvent[];
  active: boolean;
  times?: number[];
  hideAction?: boolean;
}) {
  return (
    <ol>
      {events.map((event, index) => {
        const { title, text, failed } = describe(event);
        const detail = event.detail as {
          arguments?: { query?: unknown };
          evidence?: { id: string; title: string; quarantined: boolean }[];
          problems?: { text: string; problem: string }[];
        };
        const query = event.query ?? (typeof detail.arguments?.query === "string" ? detail.arguments.query : null);
        const last = index === events.length - 1;
        const shown = hideAction ? text.replace(/: (accept|rework|reject|escalate)$/, "") : text;
        return (
          <li key={event.id} className="appear flex gap-3">
            <span className="flex flex-col items-center">
              <span
                className={`mt-[7px] size-2.5 shrink-0 rounded-full border-2 ${failed ? "border-stop bg-stop" : last && active ? "working border-accent" : "border-accent bg-accent"}`}
              />
              {(!last || active) && <span className="w-px flex-1 bg-rule-strong" />}
            </span>
            <div className="min-w-0 flex-1 pb-3.5">
              <p className="flex items-baseline justify-between gap-3">
                <span className="font-medium">{title}</span>
                {times && <span className="num text-xs whitespace-nowrap text-ink-2">{(times[index] / 1000).toFixed(1)} s</span>}
              </p>
              {query && <p className="text-ink-2">Searches for “{query}”</p>}
              {shown && <p className={`line-clamp-3 ${failed ? "text-stop" : "text-ink-2"}`}>{shown}</p>}
              {!!detail.evidence?.length && (
                <p className="mt-0.5 flex gap-2 text-ink-2">
                  <span className="code shrink-0 text-ink">{detail.evidence.map((e) => e.id).join(" ")}</span>
                  <span className="min-w-0">
                    {detail.evidence.length === 1 ? detail.evidence[0].title : `${detail.evidence.length} found`}
                    {detail.evidence.some((e) => e.quarantined) && (
                      <span className="text-stop"> (one removed: it contained instructions to software)</span>
                    )}
                  </span>
                </p>
              )}
              {!!detail.problems?.length && (
                <ul className="mt-1 space-y-0.5 text-flag">
                  {detail.problems.map((p) => (
                    <li key={p.text}>
                      “{p.text}” {p.problem}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </li>
        );
      })}
      {active && (
        <li className="flex items-center gap-3 text-ink-2">
          <span className="working size-2.5 rounded-full border-2 border-accent" />
          Working
        </li>
      )}
    </ol>
  );
}
