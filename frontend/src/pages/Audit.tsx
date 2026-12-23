import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { api, when, words } from "../api";
import { useTitle } from "../app/title";
import { More, WorkButton } from "../ui/controls";
import { Empty, Loading, PageHead, Problem, Tag } from "../ui/status";

interface Entry {
  seq: number;
  at: string;
  actor: string;
  event: string;
  inspection_id: string | null;
  payload: Record<string, unknown>;
  previous_hash: string;
  hash: string;
}

/* What a reader wants to know at once. Versions and hashes are in the full record. */
const SHOWN: Record<string, string> = {
  part_number: "part",
  route: "result",
  score: "score",
  recommended_action: "suggests",
  final_action: "decided",
  suggested_action: "suggestion was",
  error: "error",
};
const EVENTS: Record<string, string> = {
  "inspection.created": "Case opened",
  "vision.completed": "Photo analysed",
  "vision.failed": "Photo analysis failed",
  "agent.completed": "Draft finished",
  "agent.failed": "Investigation failed",
  "agent.restarted": "Investigation started again",
  "agent.recorded_run_shown": "Recorded run shown",
  "review.approved": "Decision: agreed with the suggestion",
  "review.edited": "Decision: agreed, text corrected",
  "review.overridden": "Decision: against the suggestion",
};

export function Audit() {
  useTitle("Audit");
  const check = useQuery({
    queryKey: ["audit-check"],
    queryFn: () => api<{ valid: boolean; entries: number; broken_at: number | null }>("/audit/check"),
  });
  const log = useInfiniteQuery({
    queryKey: ["audit"],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      api<{ entries: Entry[]; total: number }>(`/audit?size=50${pageParam ? `&before=${pageParam}` : ""}`),
    getNextPageParam: (last) => {
      const oldest = last.entries.at(-1)?.seq ?? 1;
      return oldest > 1 ? oldest : undefined;
    },
  });
  return (
    <>
      <PageHead title="Audit">
        Every step and decision, in order. Each entry holds a fingerprint of the one before it, so a changed or deleted entry
        breaks the chain.
      </PageHead>
      <div className="mb-10 flex flex-wrap items-center gap-x-4 gap-y-3 border-y border-rule-strong py-4" aria-live="polite">
        {check.isPending && <span className="text-ink-2">Checking the chain</span>}
        {check.isError && <Problem error={check.error} />}
        {check.data && (
          <>
            <Tag tone={check.data.valid ? "ok" : "stop"}>{check.data.valid ? "Chain intact" : "Chain broken"}</Tag>
            <span>
              {check.data.valid ? (
                <>
                  <span className="num">{check.data.entries}</span> entries computed again. All match.
                </>
              ) : (
                <>Entry {check.data.broken_at} does not match its fingerprint. Entries from there on cannot be trusted.</>
              )}
            </span>
          </>
        )}
        <WorkButton state={check.isFetching ? "working" : "idle"} working="Checking" className="ml-auto" onClick={() => check.refetch()}>
          Check again
        </WorkButton>
      </div>
      {log.isPending && <Loading what="the audit log" rows={8} />}
      {log.isError && <Problem error={log.error} retry={() => log.refetch()} />}
      {log.data &&
        (log.data.pages[0].total === 0 ? (
          <Empty title="Nothing has been recorded yet" />
        ) : (
          <ol>
            {log.data.pages
              .flatMap((p) => p.entries)
              .map((e) => (
                <li key={e.seq} className="grid grid-cols-[56px_minmax(0,1fr)] gap-x-4 gap-y-1 border-b py-3 md:grid-cols-[56px_170px_minmax(0,1fr)_110px]">
                  <span className="num text-ink-2">{e.seq}</span>
                  <span className="max-md:col-start-2">
                    <span className="num md:block">{when(e.at)}</span>
                    <span className="text-xs text-ink-2 max-md:ml-2 md:block">{e.actor}</span>
                  </span>
                  <span className="min-w-0 max-md:col-start-2">
                    <span className="font-medium">{EVENTS[e.event] ?? words(e.event).replace(".", ", ")}</span>
                    {e.inspection_id && (
                      <>
                        {" "}
                        <Link className="link code inline-block py-0.5" to={`/cases/${e.inspection_id}`}>
                          {e.inspection_id.slice(0, 8)}
                        </Link>
                      </>
                    )}
                    <Details payload={e.payload} />
                  </span>
                  <span className="code text-xs text-ink-2 max-md:hidden" title={`${e.hash}\nprevious ${e.previous_hash}`}>
                    {e.hash.slice(0, 10)}
                  </span>
                </li>
              ))}
          </ol>
        ))}
      {log.hasNextPage && (
        <button className="btn mt-3" onClick={() => log.fetchNextPage()} disabled={log.isFetchingNextPage}>
          Show older entries
        </button>
      )}
    </>
  );
}

function Details({ payload }: { payload: Record<string, unknown> }) {
  const facts = Object.entries(SHOWN).filter(([name]) => payload[name] !== null && payload[name] !== undefined && payload[name] !== "");
  return (
    <>
      {typeof payload.reason === "string" && payload.reason && <span className="block">“{payload.reason}”</span>}
      {facts.length > 0 && (
        <span className="block text-ink-2">{facts.map(([name, label]) => `${label} ${words(String(payload[name]))}`).join(", ")}</span>
      )}
      <More title={<span className="font-normal text-ink-2">Full record</span>}>
        <pre className="code overflow-x-auto bg-sunk p-3 text-xs" tabIndex={0}>
          {JSON.stringify(payload, null, 1)}
        </pre>
      </More>
    </>
  );
}
