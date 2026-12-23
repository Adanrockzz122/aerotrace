import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { type Action, api, sentence, type Summary } from "../api";
import { CaseRows } from "../app/CaseRows";
import { useTitle } from "../app/title";
import { Tabs } from "../ui/controls";
import { ActionTag, Empty, Loading, PageHead, Problem, statusText, Synthetic } from "../ui/status";
import { toast } from "../ui/toast";

interface PastCase {
  case_number: string;
  category: string;
  defect_type: string;
  summary: string;
  cause: string;
  action: Action;
  area_percent: number;
  closed_on: string;
  synthetic: boolean;
}

const CATEGORIES = ["metal_nut", "screw"];
const ACTIONS = ["accept", "rework", "reject", "escalate"];
const FILTERS = ["q", "category", "status", "action"];

export function Cases() {
  const [params, setParams] = useSearchParams();
  const history = params.get("view") === "history";
  useTitle(history ? "Past cases" : "Cases");
  const set = (name: string, value: string) =>
    setParams(
      (old) => {
        const next = new URLSearchParams(old);
        if (value) next.set(name, value);
        else next.delete(name);
        if (name !== "page") next.delete("page");
        return next;
      },
      { replace: name !== "page" },
    );

  // The text goes into the address a moment after typing, so a copied link keeps the search.
  const q = params.get("q") ?? "";
  const [text, setText] = useState(q);
  useEffect(() => setText(q), [q]);
  useEffect(() => {
    if (text === q) return;
    const timer = setTimeout(() => set("q", text), 250);
    return () => clearTimeout(timer);
  }, [text]);

  const filtered = FILTERS.some((f) => params.get(f));
  const clear = () => {
    const before = new URLSearchParams(params);
    setText("");
    setParams(history ? { view: "history" } : {}, { replace: true });
    toast("Filters cleared.", { undo: () => setParams(before, { replace: true }) });
  };
  const select = (name: string, label: string, options: [string, string][]) => (
    <label className="block min-w-0">
      <span className="mb-1.5 block text-xs text-ink-2">{label}</span>
      <select className="field" value={params.get(name) ?? ""} onChange={(e) => set(name, e.target.value)}>
        <option value="">All</option>
        {options.map(([value, title]) => (
          <option key={value} value={value}>
            {title}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <>
      <PageHead
        title="Cases"
        side={
          <Link to="/inspect" className="btn btn-main">
            Inspect a part
          </Link>
        }
      />
      <div className="relative">
        <Tabs
          label="Which cases"
          panel="cases"
          value={history ? "history" : "open"}
          onChange={(id) => {
            // A search that was still being typed must not follow to the other list.
            setText("");
            setParams(id === "history" ? { view: "history" } : {});
          }}
          items={[
            { id: "open", label: "Inspections" },
            { id: "history", label: "Past cases" },
          ]}
        />
        {filtered && (
          <button type="button" className="btn btn-bare absolute right-0 bottom-0.5" onClick={clear}>
            Clear filters
          </button>
        )}
      </div>
      <div role="tabpanel" id="cases" aria-labelledby={`cases-${history ? "history" : "open"}`}>
        <div className={`my-5 grid grid-cols-2 items-end gap-3 ${history ? "md:grid-cols-[2fr_1fr_1fr]" : "md:grid-cols-[2fr_1fr_1fr_1fr]"}`}>
          <label className="col-span-2 block md:col-span-1">
            <span className="mb-1.5 block text-xs text-ink-2">Search</span>
            <input
              type="search"
              className="field"
              placeholder={history ? "Words in the summary or cause" : "Part number, defect, file name or reason"}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          {select("category", "Part type", CATEGORIES.map((c) => [c, sentence(c)]))}
          {!history &&
            select("status", "Status", (["awaiting_review", "investigating", "reviewed", "failed"] as const).map((s) => [s, statusText(s)]))}
          {select("action", "Decision", ACTIONS.map((a) => [a, sentence(a)]))}
        </div>
        {history ? <History params={params} /> : <Inspections params={params} setPage={(p) => set("page", String(p))} />}
      </div>
    </>
  );
}

function Inspections({ params, setPage }: { params: URLSearchParams; setPage: (page: number) => void }) {
  const page = Number(params.get("page") ?? 1);
  const search = new URLSearchParams({ page: String(page) });
  for (const name of FILTERS) search.set(name, params.get(name) ?? "");
  const query = useQuery({
    queryKey: ["cases", search.toString()],
    queryFn: () => api<{ total: number; size: number; items: Summary[] }>(`/inspections?${search}`),
    placeholderData: keepPreviousData,
    refetchInterval: 10_000,
  });
  if (query.isPending) return <Loading what="cases" rows={8} />;
  if (query.isError) return <Problem error={query.error} retry={() => query.refetch()} />;
  const { items, total, size } = query.data;
  if (!total)
    return (
      <Empty title="No cases match">
        Change or clear the filters, or{" "}
        <Link to="/inspect" className="link">
          inspect a part
        </Link>{" "}
        to open a new case.
      </Empty>
    );
  const pages = Math.ceil(total / size);
  return (
    <>
      <CaseRows items={items} />
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <span className="text-ink-2" role="status">
          <span className="num">{total}</span> {total === 1 ? "case" : "cases"}
        </span>
        {pages > 1 && (
          <nav aria-label="Pages" className="flex items-center gap-3">
            <button type="button" className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Previous
            </button>
            <span className="num">
              {page} of {pages}
            </span>
            <button type="button" className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)}>
              Next
            </button>
          </nav>
        )}
      </div>
    </>
  );
}

function History({ params }: { params: URLSearchParams }) {
  const search = new URLSearchParams();
  for (const name of ["q", "category", "action"]) search.set(name, params.get(name) ?? "");
  const query = useQuery({
    queryKey: ["history", search.toString()],
    queryFn: () => api<PastCase[]>(`/past-cases?${search}`),
    placeholderData: keepPreviousData,
  });
  if (query.isPending) return <Loading what="past cases" rows={8} />;
  if (query.isError) return <Problem error={query.error} retry={() => query.refetch()} />;
  return (
    <>
      <p className="mb-4 text-ink-2">
        <Synthetic /> Every record here was written for this demo. The agent reads them to compare a new defect with older ones.
      </p>
      {query.data.length === 0 ? (
        <Empty title="No past cases match">Change or clear the filters.</Empty>
      ) : (
        <ul className="border-t border-rule-strong">
          {query.data.map((c) => (
            <li key={c.case_number} className="grid items-baseline gap-x-6 gap-y-1 border-b py-3 md:grid-cols-[80px_minmax(0,1fr)_170px_130px]">
              <span className="code">{c.case_number}</span>
              <span>
                {c.summary} <span className="text-ink-2">Cause: {c.cause}</span>
              </span>
              <span className="text-ink-2">
                {sentence(c.category)}, {sentence(c.defect_type).toLowerCase()}, <span className="num">{c.area_percent.toFixed(2)}%</span>
              </span>
              <span className="flex flex-wrap items-center gap-2 md:flex-col md:items-start">
                <ActionTag action={c.action} />
                <span className="num text-xs text-ink-2">{c.closed_on}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
