import type { Claim, Inspection, Outline } from "../api";
import { SAFETY, routeText } from "../ui/status";
import { sentence, when } from "../api";
import { OutlineLayer } from "./Photo";

/** The case on paper: two pages at most for a normal case, with every source and version. */
export function PrintReport({ item, outline }: { item: Inspection; outline?: Outline }) {
  const { finding, run, review, part } = item;
  const report = run?.report;
  const cited = new Set(
    report && [report.finding, report.action_reason, ...report.evidence, ...report.possible_causes].flatMap((c) => c.citations),
  );
  const rows: [string, string][] = [
    ["Case", item.id],
    ["Part", `${item.part_number}, ${part.name}, ${part.material}${part.synthetic ? " (synthetic record)" : ""}`],
    ["Opened", `${when(item.created_at, true)} by ${item.created_by}`],
    ["Screening", item.route ? routeText(item.route) : "Not analysed"],
    ["Suggested defect type", finding?.defect_type ? sentence(finding.defect_type.label) : "None"],
    ["Score, limit, p-value", finding?.score != null ? `${finding.score}, ${finding.threshold}, ${finding.p_value}` : "Not scored"],
    ["Suggested action", item.suggested_action ? sentence(item.suggested_action) : "None"],
    ["Vision model", finding?.model_version ?? "None"],
    ...(run ? ([["Language model", `${run.model}, prompt ${run.prompt_version}${run.mode === "recorded" ? ", recorded run" : ""}`]] as [string, string][]) : []),
  ];
  const Claims = ({ title, claims }: { title: string; claims: Claim[] }) =>
    claims.length ? (
      <section className="mt-4 break-inside-avoid">
        <h2 className="mb-1 font-semibold">{title}</h2>
        {claims.map((c) => (
          <p key={c.text}>
            {c.text} {c.citations.length > 0 && <span className="code">[{c.citations.join(", ")}]</span>}
          </p>
        ))}
      </section>
    ) : null;
  return (
    <article className="hidden leading-normal print:block">
      <header className="flex items-end justify-between border-b-2 border-ink pb-2">
        <h1 className="text-xl font-semibold">Inspection report {item.part_number}</h1>
        <p>AeroTrace, printed {when(new Date().toISOString(), true)}</p>
      </header>
      <div className="mt-4 grid grid-cols-[62mm_1fr] gap-6">
        {item.photo ? (
          <div className="relative self-start">
            <img src={`/api/inspections/${item.id}/image.png`} alt={`Photo of ${part.name}`} className="w-full" />
            {outline && <OutlineLayer outline={outline} />}
          </div>
        ) : (
          <p>The photo is no longer stored.</p>
        )}
        <dl className="grid grid-cols-[38mm_1fr] content-start gap-y-1">
          {rows.map(([name, value]) => (
            <div key={name} className="contents">
              <dt className="text-ink-2">{name}</dt>
              <dd className="break-words">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <section className="mt-5 break-inside-avoid border-2 border-ink p-3">
        <h2 className="font-semibold">Human decision</h2>
        {review ? (
          <p>
            <strong>{sentence(review.final_action)}</strong> by {review.reviewer}, {when(review.created_at, true)}.
            {review.reason && ` Reason: ${review.reason}`}
          </p>
        ) : (
          <p>No decision has been recorded yet.</p>
        )}
      </section>
      {finding && !finding.quality.usable && <p className="mt-4">Photo not usable: {finding.quality.problems.join(" ")}</p>}
      {report && (
        <>
          <Claims title="Finding" claims={[report.finding]} />
          <Claims title="Why this action" claims={[report.action_reason]} />
          {report.escalation_reasons.length > 0 && <p className="mt-2">Sent to a person: {report.escalation_reasons.join(" ")}</p>}
          <Claims title="Evidence" claims={report.evidence} />
          <Claims title="Possible causes" claims={report.possible_causes} />
          {report.unknowns.length > 0 && <Claims title="Not known" claims={report.unknowns.map((text) => ({ text, citations: [] }))} />}
          <section className="mt-5">
            <h2 className="mb-1 font-semibold">Sources</h2>
            <ol className="space-y-1.5">
              {report.citations.map((c) => (
                <li key={c.id} className="grid break-inside-avoid grid-cols-[10mm_1fr]">
                  <span className="code">{c.id}</span>
                  <span>
                    <strong className="font-semibold">{c.title}</strong>
                    {c.source.synthetic ? " (synthetic)" : ""}
                    {cited.has(c.id) ? "" : " (read, not cited)"}
                    {c.kind !== "standard" && <span className="block">{c.text}</span>}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        </>
      )}
      <footer className="mt-6 border-t border-ink pt-2">
        <strong>Safety notice.</strong> {SAFETY} Photo: MVTec AD, CC BY-NC-SA 4.0, for the sample photos.
      </footer>
    </article>
  );
}
