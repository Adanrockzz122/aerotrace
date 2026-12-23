import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { api, sentence, type Summary } from "../api";
import { Bars, DataTable, Legend } from "../charts";
import { CaseRows } from "../app/CaseRows";
import { useTitle } from "../app/title";
import { Block, Empty, Loading, PageHead, Problem } from "../ui/status";

interface SummaryData {
  trend: { day: string; route: string; count: number }[];
  status: Record<string, number>;
  decisions: Record<string, number>;
  defect_types: { label: string; count: number }[];
}

const ROUTES = [
  { key: "clear_pass", name: "Clear pass", color: "ok" },
  { key: "needs_investigation", name: "Needs investigation", color: "flag" },
  { key: "unusable_image", name: "Unusable photo", color: "stop" },
] as const;

export function Overview() {
  useTitle("Overview");
  const summary = useQuery({
    queryKey: ["summary"],
    queryFn: () => api<SummaryData>("/summary"),
    refetchInterval: 15_000,
  });
  const open = useQuery({
    queryKey: ["cases", "open"],
    queryFn: () => api<{ total: number; items: Summary[] }>("/inspections?status=awaiting_review&size=5"),
    refetchInterval: 15_000,
  });
  if (summary.isPending) return <Loading what="the overview" />;
  if (summary.isError) return <Problem error={summary.error} retry={() => summary.refetch()} />;
  const { trend, status, decisions, defect_types } = summary.data;
  const reviewed = (decisions.approved ?? 0) + (decisions.edited ?? 0) + (decisions.overridden ?? 0);
  const overridden = decisions.overridden ?? 0;
  const waiting = status.awaiting_review ?? 0;
  const most = Math.max(1, ...defect_types.map((d) => d.count));
  return (
    <>
      <PageHead title={waiting ? `${waiting} ${waiting === 1 ? "case waits" : "cases wait"} for a decision` : "Nothing is waiting"}>
        Counts come from the cases in this installation.
      </PageHead>
      <dl className="mb-12 grid grid-cols-1 border-y border-rule-strong sm:grid-cols-3 sm:divide-x">
        {[
          ["Being investigated", (status.investigating ?? 0) + (status.queued ?? 0) + (status.processing ?? 0), "in progress now"],
          ["Closed", status.reviewed ?? 0, "decided by a person"],
          [
            "Against the suggestion",
            reviewed ? `${overridden} of ${reviewed}` : "None yet",
            reviewed ? "decisions that changed the suggested action" : "no suggestion has been reviewed",
          ],
        ].map(([name, value, note]) => (
          <div key={name} className="max-sm:grid max-sm:grid-cols-[1fr_auto] max-sm:items-baseline max-sm:border-b max-sm:py-3 max-sm:last:border-0 sm:px-6 sm:py-4 sm:first:pl-0">
            <dt className="text-ink-2">{name}</dt>
            <dd className="contents">
              <span className="num text-2xl font-semibold [font-stretch:110%] sm:block">{value}</span>
              <span className="text-xs text-ink-2 max-sm:col-span-2 sm:block">{note}</span>
            </dd>
          </div>
        ))}
      </dl>
      <Block
        title="Waiting for a decision"
        side={
          <Link to="/cases?status=awaiting_review" className="link inline-flex min-h-11 items-center">
            See all
          </Link>
        }
      >
        {open.isPending && <Loading what="open cases" />}
        {open.isError && <Problem error={open.error} retry={() => open.refetch()} />}
        {open.data?.total === 0 && <Empty title="Nothing is waiting">New cases appear here as soon as they need a decision.</Empty>}
        {!!open.data?.total && <CaseRows items={open.data.items} />}
      </Block>
      <div className="mt-14 grid items-start gap-x-12 gap-y-14 lg:grid-cols-2">
        <Block title="Screening results, last 14 days">
          {trend.length ? <Trend trend={trend} /> : <Empty title="No inspections in the last 14 days" />}
        </Block>
        <Block title="Suggested defect types, all time">
          {defect_types.length ? (
            <Bars
              title="Flagged parts by suggested type"
              rows={defect_types.map((d) => ({ name: sentence(d.label), values: [d.count] }))}
              series={[{ name: "Cases", color: 1, tone: "flag" }]}
              max={most}
              format={String}
            />
          ) : (
            <Empty title="No part has been flagged yet" />
          )}
        </Block>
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
                    className="w-full max-w-6"
                    style={{ height: `${(count / max) * 88}%`, background: `var(--${ROUTES[r].color})` }}
                  />
                ),
            )}
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-xs text-ink-2">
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
