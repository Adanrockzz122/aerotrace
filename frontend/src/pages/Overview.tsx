import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { api, sentence, type Summary, when } from "../api";
import { Bars, DataTable, Legend } from "../charts";
import { Empty, Loading, PageHead, Panel, Problem, RouteTag, Scroll } from "../ui";

interface SummaryData {
  trend: { day: string; route: string; count: number }[];
  status: Record<string, number>;
  decisions: Record<string, number>;
  defect_types: { label: string; count: number }[];
}

const ROUTES = [
  { key: "clear_pass", name: "Clear pass", color: 1 },
  { key: "needs_investigation", name: "Needs investigation", color: 2 },
  { key: "unusable_image", name: "Unusable image", color: 3 },
] as const;

export function Overview() {
  const summary = useQuery({
    queryKey: ["summary"],
    queryFn: () => api<SummaryData>("/summary"),
    refetchInterval: 15_000,
  });
  const open = useQuery({
    queryKey: ["cases", "open"],
    queryFn: () => api<{ total: number; items: Summary[] }>("/inspections?status=awaiting_review&size=8"),
    refetchInterval: 15_000,
  });
  if (summary.isPending) return <Loading what="the overview" />;
  if (summary.isError) return <Problem error={summary.error} retry={() => summary.refetch()} />;
  const { trend, status, decisions, defect_types } = summary.data;
  const reviewed = (decisions.approved ?? 0) + (decisions.edited ?? 0) + (decisions.overridden ?? 0);
  const overridden = decisions.overridden ?? 0;
  const most = Math.max(1, ...defect_types.map((d) => d.count));
  return (
    <>
      <PageHead title="Overview">Counts come from the cases in this installation.</PageHead>
      <dl className="sheet mb-4 grid grid-cols-2 gap-px bg-rule! md:grid-cols-4">
        {[
          ["Waiting for review", status.awaiting_review ?? 0, "cases need a decision"],
          ["Being investigated", (status.investigating ?? 0) + (status.queued ?? 0) + (status.processing ?? 0), "in progress now"],
          ["Closed", status.reviewed ?? 0, "decided by a person"],
          [
            "Override rate",
            reviewed ? `${((100 * overridden) / reviewed).toFixed(0)}%` : "None yet",
            reviewed ? `${overridden} of ${reviewed} suggestions changed` : "no suggestion has been reviewed",
          ],
        ].map(([name, value, note]) => (
          <div key={name} className="bg-sheet px-4 py-3">
            <dt className="text-ink-2">{name}</dt>
            <dd>
              <span className="text-2xl font-semibold">{value}</span>
              <span className="block text-[13px] text-ink-2">{note}</span>
            </dd>
          </div>
        ))}
      </dl>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Screening results, last 14 days">
          {trend.length ? <Trend trend={trend} /> : <Empty>No inspections in the last 14 days.</Empty>}
        </Panel>
        <Panel title="Suggested defect types, all time">
          {defect_types.length ? (
            <Bars
              title="Flagged parts by suggested type"
              rows={defect_types.map((d) => ({ name: sentence(d.label), values: [d.count] }))}
              series={[{ name: "Cases", color: 2 }]}
              max={most}
              format={String}
            />
          ) : (
            <Empty>No part has been flagged yet.</Empty>
          )}
        </Panel>
        <div className="min-w-0 lg:col-span-2">
          <Panel
            title="Waiting for review"
            side={
              <Link to="/cases?status=awaiting_review" className="text-accent hover:underline">
                See all
              </Link>
            }
            flush
          >
            {open.isPending && <Loading what="open cases" />}
            {open.isError && <Problem error={open.error} />}
            {open.data?.total === 0 && <Empty>Nothing is waiting.</Empty>}
            {!!open.data?.total && (
              <Scroll label="Cases waiting for review">
                <table className="grid-table">
                  <thead>
                    <tr>
                      <th>Part</th>
                      <th>Screening</th>
                      <th>Defect type</th>
                      <th>Opened by</th>
                      <th>Opened</th>
                    </tr>
                  </thead>
                  <tbody>
                    {open.data.items.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <Link className="num font-medium text-accent hover:underline" to={`/cases/${item.id}`}>
                            {item.part_number}
                          </Link>
                        </td>
                        <td>
                          <RouteTag route={item.route} />
                        </td>
                        <td>{item.defect_type ? sentence(item.defect_type) : "None"}</td>
                        <td>{item.created_by}</td>
                        <td className="whitespace-nowrap">{when(item.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Scroll>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}

function Trend({ trend }: { trend: SummaryData["trend"] }) {
  const [hover, setHover] = useState<number | null>(null);
  const today = new Date();
  const days = Array.from({ length: 14 }, (_, i) => {
    const day = new Date(today.getTime() - (13 - i) * 86_400_000).toISOString().slice(0, 10);
    return { day, counts: ROUTES.map((r) => trend.find((t) => t.day === day && t.route === r.key)?.count ?? 0) };
  });
  const total = (counts: number[]) => counts.reduce((a, b) => a + b, 0);
  const max = Math.max(1, ...days.map((d) => total(d.counts)));
  const shown = hover === null ? null : days[hover];
  return (
    <figure>
      <Legend items={[...ROUTES]} />
      <div className="flex h-44 items-end gap-1 border-b border-rule-strong" onPointerLeave={() => setHover(null)}>
        {days.map((d, i) => (
          <div
            key={d.day}
            className="flex h-full flex-1 flex-col-reverse items-center gap-0.5"
            onPointerEnter={() => setHover(i)}
          >
            {d.counts.map(
              (count, r) =>
                count > 0 && (
                  <span
                    key={ROUTES[r].key}
                    className="w-full max-w-6 last:rounded-t-[4px]"
                    style={{ height: `${(count / max) * 88}%`, background: `var(--c${ROUTES[r].color})` }}
                  />
                ),
            )}
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[13px] text-ink-2">
        <span>{days[0].day.slice(5)}</span>
        <span aria-live="polite">
          {shown
            ? `${shown.day}: ${ROUTES.map((r, i) => `${shown.counts[i]} ${r.name.toLowerCase()}`).join(", ")}`
            : `Highest day: ${max}`}
        </span>
        <span>{days[13].day.slice(5)}</span>
      </div>
      <DataTable
        head={["Day", ...ROUTES.map((r) => r.name)]}
        rows={days.filter((d) => total(d.counts)).map((d) => [d.day, ...d.counts])}
      />
    </figure>
  );
}
