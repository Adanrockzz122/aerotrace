import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useDeferredValue, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { type Action, api, sentence, type Summary, when, words } from "../api";
import { ActionTag, Empty, Loading, PageHead, Problem, RouteTag, statusText, Synthetic } from "../ui";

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

export function Cases() {
  const [params, setParams] = useSearchParams();
  const history = params.get("view") === "history";
  const set = (name: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    if (name !== "page") next.delete("page");
    setParams(next, { replace: true });
  };
  const [text, setText] = useState(params.get("q") ?? "");
  const q = useDeferredValue(text);
  const Select = ({ name, label, options }: { name: string; label: string; options: [string, string][] }) => (
    <label className="block">
      <span className="mb-1 block text-[13px] text-ink-2">{label}</span>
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
      <PageHead title="Cases" />
      <div className="mb-4 flex gap-1 border-b" role="group" aria-label="Which cases">
        {[
          ["", "Inspections"],
          ["history", "Case history"],
        ].map(([view, label]) => (
          <button
            key={label}
            aria-pressed={history === (view === "history")}
            onClick={() => {
              setText("");
              setParams(view ? { view } : {});
            }}
            className="border-b-2 border-transparent px-3 py-2 text-ink-2 aria-pressed:border-accent aria-pressed:font-semibold aria-pressed:text-ink"
          >
            {label}
          </button>
        ))}
      </div>
      <div className="mb-4 grid grid-cols-2 items-end gap-3 md:grid-cols-[2fr_1fr_1fr_1fr]">
        <label className="col-span-2 block md:col-span-1">
          <span className="mb-1 block text-[13px] text-ink-2">Search</span>
          <input
            type="search"
            className="field"
            placeholder={history ? "Words in the summary or cause" : "Part number, defect, file name or reason"}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <Select name="category" label="Part type" options={CATEGORIES.map((c) => [c, sentence(c)])} />
        {!history && (
          <Select
            name="status"
            label="Status"
            options={(["awaiting_review", "investigating", "reviewed", "failed"] as const).map((s) => [s, statusText(s)])}
          />
        )}
        <Select name="action" label="Decision" options={ACTIONS.map((a) => [a, sentence(a)])} />
      </div>
      {history ? <History q={q} params={params} /> : <Inspections q={q} params={params} setPage={(p) => set("page", String(p))} />}
    </>
  );
}

function Inspections({ q, params, setPage }: { q: string; params: URLSearchParams; setPage: (page: number) => void }) {
  const page = Number(params.get("page") ?? 1);
  const search = new URLSearchParams({ q, page: String(page) });
  for (const name of ["category", "status", "action"]) search.set(name, params.get(name) ?? "");
  const query = useQuery({
    queryKey: ["cases", search.toString()],
    queryFn: () => api<{ total: number; size: number; items: Summary[] }>(`/inspections?${search}`),
    placeholderData: keepPreviousData,
    refetchInterval: 10_000,
  });
  if (query.isPending) return <Loading what="cases" />;
  if (query.isError) return <Problem error={query.error} retry={() => query.refetch()} />;
  const { items, total, size } = query.data;
  if (!total)
    return (
      <div className="sheet">
        <Empty>
          No cases match.{" "}
          <Link to="/" className="text-accent underline">
            Inspect a part
          </Link>{" "}
          to open one.
        </Empty>
      </div>
    );
  const pages = Math.ceil(total / size);
  return (
    <>
      <div className="sheet overflow-x-auto">
        <table className="grid-table">
          <thead>
            <tr>
              <th>Part</th>
              <th>Screening</th>
              <th>Defect type</th>
              <th className="text-right!">p-value</th>
              <th>Status</th>
              <th>Decision</th>
              <th>Opened</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} className="hover:bg-sunk">
                <td>
                  <Link to={`/cases/${item.id}`} className="num font-medium text-accent underline-offset-2 hover:underline">
                    {item.part_number}
                  </Link>
                </td>
                <td>
                  <RouteTag route={item.route} />
                </td>
                <td>{item.defect_type ? sentence(item.defect_type) : <span className="text-ink-2">None</span>}</td>
                <td className="num text-right">{item.p_value?.toFixed(3) ?? "None"}</td>
                <td className="whitespace-nowrap">{statusText(item.status)}</td>
                <td>{item.final_action ? <ActionTag action={item.final_action} /> : <span className="text-ink-2">Open</span>}</td>
                <td className="whitespace-nowrap">{when(item.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex items-center justify-between">
        <span className="text-ink-2">
          {total} {total === 1 ? "case" : "cases"}
        </span>
        {pages > 1 && (
          <span className="flex items-center gap-2">
            <button className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Previous
            </button>
            Page {page} of {pages}
            <button className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)}>
              Next
            </button>
          </span>
        )}
      </div>
    </>
  );
}

function History({ q, params }: { q: string; params: URLSearchParams }) {
  const search = new URLSearchParams({ q });
  for (const name of ["category", "action"]) search.set(name, params.get(name) ?? "");
  const query = useQuery({
    queryKey: ["history", search.toString()],
    queryFn: () => api<PastCase[]>(`/past-cases?${search}`),
    placeholderData: keepPreviousData,
  });
  if (query.isPending) return <Loading what="case history" />;
  if (query.isError) return <Problem error={query.error} retry={() => query.refetch()} />;
  return (
    <>
      <p className="mb-3 text-ink-2">
        <Synthetic /> Every record here was generated for this demo. Real inspection history is not public.
      </p>
      <div className="sheet overflow-x-auto">
        {query.data.length === 0 ? (
          <Empty>No past cases match.</Empty>
        ) : (
          <table className="grid-table">
            <thead>
              <tr>
                <th>Case</th>
                <th>Part type</th>
                <th>Defect type</th>
                <th>What was found</th>
                <th className="text-right!">Area, %</th>
                <th>Action</th>
                <th>Closed</th>
              </tr>
            </thead>
            <tbody>
              {query.data.map((c) => (
                <tr key={c.case_number}>
                  <td className="num whitespace-nowrap">{c.case_number}</td>
                  <td className="whitespace-nowrap">{sentence(c.category)}</td>
                  <td className="whitespace-nowrap">{words(c.defect_type)}</td>
                  <td className="min-w-72">
                    {c.summary} <span className="text-ink-2">Cause: {c.cause}</span>
                  </td>
                  <td className="num text-right">{c.area_percent.toFixed(2)}</td>
                  <td>
                    <ActionTag action={c.action} />
                  </td>
                  <td className="num whitespace-nowrap">{c.closed_on}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
