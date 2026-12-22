import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { api, when, words } from "../api";
import { Empty, Loading, PageHead, Problem, Tag, Scroll } from "../ui";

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

export function Audit() {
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
        Every step and decision, in order. Each entry includes a fingerprint (hash) of the entry
        before it, so a changed or deleted entry breaks the chain.
      </PageHead>
      <div className="sheet mb-4 flex flex-wrap items-center gap-3 px-4 py-3" aria-live="polite">
        {check.isPending && "Checking the chain"}
        {check.isError && <Problem error={check.error} />}
        {check.data &&
          (check.data.valid ? (
            <>
              <Tag tone="ok">Chain intact</Tag> {check.data.entries} entries re-computed.
            </>
          ) : (
            <>
              <Tag tone="stop">Chain broken</Tag> Entry {check.data.broken_at} does not match its hash.
            </>
          ))}
        <button className="btn ml-auto" onClick={() => check.refetch()} disabled={check.isFetching}>
          Check again
        </button>
      </div>
      {log.isPending && <Loading what="the audit log" />}
      {log.isError && <Problem error={log.error} retry={() => log.refetch()} />}
      {log.data && (
        <Scroll label="Audit entries" sheet>
          {log.data.pages[0].total === 0 ? (
            <Empty>Nothing has been recorded yet.</Empty>
          ) : (
            <table className="grid-table">
              <thead>
                <tr>
                  <th className="text-right!">No.</th>
                  <th>Time</th>
                  <th>Who</th>
                  <th>Event</th>
                  <th>Case</th>
                  <th>Details</th>
                  <th>Hash</th>
                </tr>
              </thead>
              <tbody>
                {log.data.pages
                  .flatMap((p) => p.entries)
                  .map((e) => (
                    <tr key={e.seq}>
                      <td className="num text-right">{e.seq}</td>
                      <td className="whitespace-nowrap">{when(e.at)}</td>
                      <td>{e.actor}</td>
                      <td className="whitespace-nowrap">{words(e.event).replace(".", ", ")}</td>
                      <td className="num">
                        {e.inspection_id && (
                          <Link className="text-accent hover:underline" to={`/cases/${e.inspection_id}`}>
                            {e.inspection_id.slice(0, 8)}
                          </Link>
                        )}
                      </td>
                      <td className="min-w-64">
                        <Details payload={e.payload} />
                      </td>
                      <td className="num text-[13px] text-ink-2" title={`${e.hash}\nprevious ${e.previous_hash}`}>
                        {e.hash.slice(0, 10)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}
        </Scroll>
      )}
      {log.hasNextPage && (
        <button className="btn mt-3" onClick={() => log.fetchNextPage()} disabled={log.isFetchingNextPage}>
          Show older entries
        </button>
      )}
    </>
  );
}

function Details({ payload }: { payload: Record<string, unknown> }) {
  const simple = Object.entries(payload).filter(
    ([name, value]) =>
      value !== null && value !== "" && typeof value !== "object" && !/sha256|_id$|^reason$/.test(name),
  );
  return (
    <details>
      <summary>
        {typeof payload.reason === "string" && payload.reason ? `${payload.reason} ` : ""}
        <span className="text-ink-2">
          {simple.map(([name, value]) => `${words(name)} ${words(String(value))}`).join(", ") || "Show"}
        </span>
      </summary>
      <pre className="num mt-2 max-w-xl overflow-x-auto bg-sunk p-2 text-xs">{JSON.stringify(payload, null, 1)}</pre>
    </details>
  );
}
