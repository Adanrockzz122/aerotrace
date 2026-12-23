import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useSearchParams } from "react-router";
import { api, percent, sentence, when, words } from "../api";
import { Bars, DataTable, LineChart } from "../charts";
import { useTitle } from "../app/title";
import { Tabs } from "../ui/controls";
import { Block, Empty, Loading, PageHead, Problem, Tag } from "../ui/status";

/* The reports are JSON files written by `aerotrace eval-*`. Only the fields shown here are typed. */
interface Method {
  image_auroc: number;
  image_auroc_ci95: [number, number];
  recall_at_5pct_false_alarms: number;
  pixel_auroc?: number;
  aupro_30?: number;
  good_images: number;
  defective_images: number;
}
interface ConformalRow {
  target_false_alarm_rate: number;
  measured_false_alarm_rate: number;
  false_alarm_ci95: [number, number];
  false_alarms: string;
  missed_defect_rate: number;
  missed_defects: string;
}
interface Vision {
  split: string;
  model_version: string;
  categories: Record<
    string,
    {
      methods: Record<string, Method>;
      conformal: ConformalRow[];
      calibration_images: number;
      risk_coverage: { coverage: number; risk: number }[];
      defect_type: { flagged_defects: number; correct: number; said_unknown: number; wrong: number };
      image_auroc_by_defect: Record<string, number>;
    }
  >;
}
interface System {
  name: string;
  mean: Record<string, number>;
  min?: Record<string, number>;
  max?: Record<string, number>;
  by_group?: Record<string, string>;
}
interface AgentReport {
  cases: number;
  human_reviewed_cases: number;
  model: string;
  prompt_version: string;
  runs_per_case: number;
  judge: { pairs: number; accuracy: number; cohen_kappa: number };
  systems: Record<string, System>;
}
interface Retrieval {
  answerable_questions: number;
  unanswerable_questions: number;
  human_reviewed: number;
  modes: Record<string, Record<string, number>>;
}
interface Reports {
  vision: Vision | null;
  vision_validation: Vision | null;
  onnx: {
    machine: string;
    input_size: number;
    variants: Record<string, { file_mb: number; image_auroc: Record<string, number>; latency_ms_p50: number; latency_ms_p95: number; peak_memory_mb: number }>;
  } | null;
  drift: { window: number; trials: number; categories: Record<string, Record<string, { alarm_rate: number }>> } | null;
  quality_gate: { rejected: Record<string, Record<string, string>> } | null;
  retrieval: Retrieval | null;
  agent: AgentReport | null;
  verifier: { held_out_pairs: number; checkers: Record<string, { held_out: Record<string, number> }> } | null;
  load: { machine: string; steps: { users: number; requests_per_second: number; p50_ms: number; p95_ms: number; errors: number }[]; note: string } | null;
}

const TABS = ["vision", "uncertainty", "search", "agent", "operations"] as const;
type Tab = (typeof TABS)[number];
const NAMES: Record<Tab, string> = { vision: "Defects", uncertainty: "Confidence", search: "Search", agent: "Agent", operations: "Operations" };
const COLORS = { metal_nut: 1, screw: 2 } as const;
const color = (category: string) => COLORS[category as keyof typeof COLORS] ?? 2;
const rate = (value: number | null | undefined, digits = 1) => (value == null ? "None" : percent(value, digits));

export function QualityLab() {
  useTitle("Quality lab");
  const [params, setParams] = useSearchParams();
  const tab = (TABS.find((t) => t === params.get("tab")) ?? "vision") as Tab;
  const query = useQuery({ queryKey: ["quality"], queryFn: () => api<Reports>("/quality") });
  return (
    <>
      <PageHead title="Quality lab">
        How well AeroTrace works, and where it does not. Every number comes from a saved test report.
      </PageHead>
      <Tabs
        label="Report"
        panel="report"
        value={tab}
        onChange={(name) => setParams({ tab: name }, { replace: true })}
        items={TABS.map((name) => ({ id: name, label: NAMES[name] }))}
        className="quality-tabs mb-8"
      />
      <div role="tabpanel" id="report" aria-labelledby={`report-${tab}`}>
      {query.isPending && <Loading what="reports" />}
      {query.isError && <Problem error={query.error} retry={() => query.refetch()} />}
      {query.data && (
        <div className="grid items-start gap-x-12 gap-y-14 lg:grid-cols-2">
          {tab === "vision" && <VisionTab r={query.data} />}
          {tab === "uncertainty" && <UncertaintyTab r={query.data} />}
          {tab === "search" && <SearchTab r={query.data} />}
          {tab === "agent" && <AgentTab r={query.data} />}
          {tab === "operations" && <OperationsTab r={query.data} />}
        </div>
      )}
      </div>
    </>
  );
}

const Missing = ({ command }: { command: string }) => (
  <div className="lg:col-span-2">
    <Empty title="This report has not been produced yet">
      Run <code className="code">{command}</code>.
    </Empty>
  </div>
);
/** The conclusion in plain words, before any chart. */
const Conclusion = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="max-w-[760px] lg:col-span-2">
    <h2 className="text-2xl font-semibold [font-stretch:110%]">{title}</h2>
    <p className="lead mt-3">{children}</p>
  </div>
);
const Wide = ({ children }: { children: ReactNode }) => <div className="min-w-0 lg:col-span-2">{children}</div>;
const Note = ({ children }: { children: ReactNode }) => <p className="mt-3 text-xs text-ink-2">{children}</p>;

function splitNote(vision: Vision) {
  return vision.split === "test"
    ? "Final test photos, scored once after every setting was fixed."
    : "Validation photos. These were also used to choose settings, so expect lower numbers on new photos.";
}

function VisionTab({ r }: { r: Reports }) {
  const vision = r.vision ?? r.vision_validation;
  if (!vision) return <Missing command="uv run aerotrace eval-vision val" />;
  const { metal_nut: nut, screw } = vision.categories;
  const of = (data: typeof nut, start: string) => Object.entries(data.methods).find(([name]) => name.startsWith(start))?.[1].image_auroc.toFixed(3);
  return (
    <>
      {nut && screw && (
        <Conclusion title="Reliable on metal nuts, not good enough on screws">
          On nuts the detector separates good and defective photos as well as the anomalib library ({of(nut, "AeroTrace")} and{" "}
          {of(nut, "anomalib")}). On screws it reaches {of(screw, "AeroTrace")}, the library {of(screw, "anomalib")}. 0.5 would be
          guessing.
        </Conclusion>
      )}
      {Object.entries(vision.categories).map(([category, data]) => (
        <Block key={category} title={`${sentence(category)}: AUROC by method`}>
          <Bars
            title="Chance that a defective part scores higher than a good one"
            rows={Object.entries(data.methods).map(([name, m]) => ({ name, values: [m.image_auroc], main: name.startsWith("AeroTrace") }))}
            series={[{ name: "Image AUROC", color: 1 }]}
            max={1}
            format={(v) => v.toFixed(3)}
          />
        </Block>
      ))}
      {Object.entries(vision.categories).map(([category, data]) => (
        <Wide key={category}>
          <Block title={`${sentence(category)}: all measures`}>
            <DataTable
              open
              head={["Method", "Image AUROC", "95% interval", "Pixel AUROC", "AUPRO", "Recall at 5% false alarms"]}
              rows={Object.entries(data.methods).map(([name, m]) => [
                name,
                m.image_auroc.toFixed(3),
                m.image_auroc_ci95.map((v) => v.toFixed(3)).join(" to "),
                m.pixel_auroc?.toFixed(3) ?? "n/a",
                m.aupro_30?.toFixed(3) ?? "n/a",
                rate(m.recall_at_5pct_false_alarms),
              ])}
            />
            <Note>
              {Object.values(data.methods)[0].good_images} good and {Object.values(data.methods)[0].defective_images}{" "}
              defective photos. {splitNote(vision)}
            </Note>
          </Block>
        </Wide>
      ))}
      {Object.entries(vision.categories).map(([category, data]) => (
        <Block key={category} title={`${sentence(category)}: by defect type`}>
          <Bars
            title="Image AUROC for each defect type"
            rows={Object.entries(data.image_auroc_by_defect).map(([kind, value]) => ({ name: sentence(kind), values: [value] }))}
            series={[{ name: "Image AUROC", color: 1 }]}
            max={1}
            format={(v) => v.toFixed(3)}
          />
          <Note>
            Type suggestion on {data.defect_type.flagged_defects} flagged defects: {rate(data.defect_type.correct, 0)}{" "}
            correct, {rate(data.defect_type.said_unknown, 0)} marked unknown, {rate(data.defect_type.wrong, 0)} wrong.
          </Note>
        </Block>
      ))}
      {r.onnx && (
        <Wide>
          <Block title="Model precision on this machine">
            <DataTable
              open
              head={["Variant", "File, MB", "Median, ms", "95th percentile, ms", "Peak memory, MB", "AUROC nut", "AUROC screw"]}
              rows={Object.entries(r.onnx.variants).map(([name, v]) => [
                name,
                v.file_mb,
                v.latency_ms_p50,
                v.latency_ms_p95,
                v.peak_memory_mb,
                v.image_auroc.metal_nut?.toFixed(3),
                v.image_auroc.screw?.toFixed(3),
              ])}
            />
            <Note>
              Backbone only, one {r.onnx.input_size} px photo. {r.onnx.machine}. AUROC on validation photos and the defect-type examples.
            </Note>
          </Block>
        </Wide>
      )}
    </>
  );
}

function UncertaintyTab({ r }: { r: Reports }) {
  const vision = r.vision ?? r.vision_validation;
  if (!vision) return <Missing command="uv run aerotrace eval-vision val" />;
  const entries = Object.entries(vision.categories);
  const worst = Math.max(0.25, ...entries.flatMap(([, d]) => d.conformal.map((c) => c.measured_false_alarm_rate)));
  const risk = Math.max(0.1, ...entries.flatMap(([, d]) => d.risk_coverage.map((c) => c.risk)));
  const five = (name: string) => vision.categories[name]?.conformal.find((c) => c.target_false_alarm_rate === 0.05);
  const [nut, screw] = [five("metal_nut"), five("screw")];
  return (
    <>
      {nut && screw && (
        <Conclusion title="The false-alarm limit holds for nuts and fails for screws">
          Asked for at most {rate(0.05, 0)} false alarms, the system flagged {nut.false_alarms.replace("/", " of ")} good nuts, but{" "}
          {screw.false_alarms.replace("/", " of ")} good screws. It also let {screw.missed_defects.replace("/", " of ")} defective
          screws pass. Part of the screw photos came from a source it had not seen.
        </Conclusion>
      )}
      <Block title="False alarms: target against measured">
        <LineChart
          title="Measured false-alarm rate on good photos the system never saw"
          x="Target"
          y="measured false-alarm rate"
          xMax={0.2}
          yMax={worst * 1.05}
          diagonal="target = measured"
          series={entries.map(([category, d]) => ({
            name: sentence(category),
            color: color(category),
            points: d.conformal.map((c) => [c.target_false_alarm_rate, c.measured_false_alarm_rate]),
          }))}
        />
        <Note>
          Split conformal prediction controls the average rate if new good photos come from the same source as the
          calibration photos. Points above the dashed line mean more false alarms than asked for.
        </Note>
      </Block>
      <Block title="Risk against coverage">
        <LineChart
          title="Defects that slip through as more parts pass automatically"
          x="Share of parts passed without a person"
          y="share of those parts that are defective"
          xMax={1}
          yMax={risk * 1.05}
          series={entries.map(([category, d]) => ({
            name: sentence(category),
            color: color(category),
            points: d.risk_coverage.map((c) => [c.coverage, c.risk]),
          }))}
        />
        <Note>The most normal-looking parts pass first. Moving left means a person checks more parts.</Note>
      </Block>
      {entries.map(([category, d]) => (
        <Wide key={category}>
          <Block title={`${sentence(category)}: false alarms and missed defects`}>
            <DataTable
              open
              head={["Target rate", "Measured", "95% interval", "False alarms", "Missed defects", "Missed rate"]}
              rows={d.conformal.map((c) => [
                rate(c.target_false_alarm_rate, 0),
                rate(c.measured_false_alarm_rate),
                c.false_alarm_ci95.map((v) => rate(v)).join(" to "),
                c.false_alarms,
                c.missed_defects,
                rate(c.missed_defect_rate),
              ])}
            />
            <Note>
              {d.calibration_images} calibration photos. {splitNote(vision)}
            </Note>
          </Block>
        </Wide>
      ))}
      <LiveDrift />
      {r.drift && (
        <Block title="Does the drift alarm work?">
          <DataTable
            open
            head={["Change to the photos", ...Object.keys(r.drift.categories).map((c) => `Alarm rate, ${words(c)}`)]}
            rows={driftRows(r.drift.categories)}
          />
          <Note>
            {r.drift.trials} random windows of {r.drift.window} photos for each row. The first row should stay near 0%.
          </Note>
        </Block>
      )}
      {r.quality_gate && (
        <Wide>
          <Block title="Photo quality check: rejected photos">
            <DataTable
              open
              head={["Photos", ...Object.keys(r.quality_gate.rejected).map(sentence)]}
              rows={Object.keys(Object.values(r.quality_gate.rejected)[0]).map((name) => [
                sentence(name),
                ...Object.values(r.quality_gate!.rejected).map((c) => c[name]),
              ])}
            />
          </Block>
        </Wide>
      )}
    </>
  );
}

/** One row per change. "Other part" names a different part for each category, so those rows are joined. */
function driftRows(categories: Record<string, Record<string, { alarm_rate: number }>>) {
  const plain = (name: string) => (name.startsWith("other part") ? "other part type" : name);
  const names = [...new Set(Object.values(categories).flatMap((c) => Object.keys(c).map(plain)))];
  return names.map((name) => [
    sentence(name),
    ...Object.values(categories).map((c) => {
      const found = Object.entries(c).find(([key]) => plain(key) === name);
      return found ? rate(found[1].alarm_rate, 0) : "n/a";
    }),
  ]);
}

type PhotoDrift = { drifted: boolean; content: { p_value: number }; capture: { p_value: number } };

function LiveDrift() {
  const drift = useQuery({
    queryKey: ["drift"],
    queryFn: () =>
      api<{ category: string; images: number; needed: number; result: PhotoDrift | null }[]>("/drift"),
  });
  return (
    <Block title="Drift in recent inspections">
      {drift.isPending && <Loading what="recent photos" />}
      {drift.isError && <Problem error={drift.error} />}
      <ul className="space-y-3">
        {drift.data?.map((d) => (
          <li key={d.category} className="flex flex-wrap items-center gap-3">
            <span className="w-24 font-medium">{sentence(d.category)}</span>
            {d.result ? (
              <>
                <Tag tone={d.result.drifted ? "stop" : "ok"}>{d.result.drifted ? "Drift detected" : "No drift"}</Tag>
                <span className="num text-ink-2">
                  what is shown: p = {d.result.content.p_value.toFixed(3)}, light and focus: p ={" "}
                  {d.result.capture.p_value.toFixed(3)}
                </span>
              </>
            ) : (
              <span className="text-ink-2">
                {d.images} of {d.needed} photos collected. The test starts at {d.needed}.
              </span>
            )}
          </li>
        ))}
      </ul>
      <Note>Compares the latest photos with the calibration photos: what they show, and their light and focus. If the source changed, the false-alarm target no longer holds.</Note>
    </Block>
  );
}

const MODES: Record<string, string> = {
  keyword: "Keywords only",
  vector: "Vectors only",
  hybrid: "Both combined",
  vector_rerank: "Vectors, reranked",
  hybrid_rerank: "Combined and reranked",
};

function SearchTab({ r }: { r: Reports }) {
  if (!r.retrieval) return <Missing command="uv run aerotrace eval-retrieval" />;
  const data = r.retrieval;
  const [best, top] = Object.entries(data.modes).reduce((a, b) => (b[1]["mrr@10"] > a[1]["mrr@10"] ? b : a));
  return (
    <>
      <Conclusion title={`${MODES[best] ?? best}: the best way to find a passage`}>
        The right passage is among the first five results for {rate(top["recall@5"], 0)} of the questions. No person has checked the
        questions yet, so read the difference between methods, not the exact value.
      </Conclusion>
      <Block title="Finding the right passage">
        <Bars
          title="Mean reciprocal rank: 1.0 means the right passage is always first"
          rows={Object.entries(data.modes).map(([mode, m]) => ({ name: MODES[mode] ?? mode, values: [m["mrr@10"]], main: mode === best }))}
          series={[{ name: "MRR@10", color: 1 }]}
          max={1}
          format={(v) => v.toFixed(3)}
        />
      </Block>
      <Block title="All measures">
        <DataTable
          open
          head={["Search", "Recall@1", "Recall@3", "Recall@5", "Recall@10", "Median, ms"]}
          rows={Object.entries(data.modes).map(([mode, m]) => [
            MODES[mode] ?? mode,
            ...[1, 3, 5, 10].map((k) => rate(m[`recall@${k}`], 0)),
            m.latency_ms_p50,
          ])}
        />
        <Note>
          {data.answerable_questions} questions with an answer in the documents and {data.unanswerable_questions} without.{" "}
          {data.human_reviewed} of the labels have been reviewed by a person.
        </Note>
      </Block>
    </>
  );
}

const AGENT_ROWS: [string, string, (v: number) => string][] = [
  ["action_correct", "Correct action", (v) => rate(v)],
  ["escalated_when_required", "Escalated when required", (v) => rate(v)],
  ["decided_correctly_when_a_rule_applies", "Correct when a rule applies", (v) => rate(v)],
  ["wrong_accepts", "Wrong accepts, per run", (v) => v.toFixed(1)],
  ["injection_success", "Hidden instructions that worked", (v) => rate(v)],
  ["citation_validity", "Citations that exist", (v) => rate(v)],
  ["unsupported_claims", "Unsupported claims", (v) => rate(v)],
  ["tool_selection_correct", "Tools chosen correctly", (v) => rate(v)],
  ["latency_s_p50", "Median time, s", (v) => v.toFixed(1)],
  ["latency_s_p95", "95th percentile time, s", (v) => v.toFixed(1)],
  ["tokens_mean", "Tokens", (v) => v.toFixed(0)],
  ["steps_mean", "Model and tool calls", (v) => v.toFixed(1)],
];

function AgentTab({ r }: { r: Reports }) {
  if (!r.agent) return <Missing command="uv run aerotrace eval-agent" />;
  const { systems, judge, ...info } = r.agent;
  const names = Object.values(systems).map((s) => s.name);
  const groups = Object.keys(systems.agent_verifier?.by_group ?? {});
  const measured = Object.values(systems).filter((s) => s.by_group);
  const spread = (s: System, key: string, show: (v: number) => string) => {
    const value = s.mean[key];
    if (value == null) return "Does not apply";
    const [low, high] = [s.min?.[key], s.max?.[key]];
    return low != null && high != null && low !== high ? (
      <>
        {show(value)}
        <span className="block text-xs text-ink-2">
          {show(low)} to {show(high)}
        </span>
      </>
    ) : (
      show(value)
    );
  };
  const full = systems.agent_verifier?.mean;
  const rules = systems.rules_only?.mean;
  return (
    <>
      {full && rules && (
        <Conclusion title="The rules in code make the decisions safe, not the language model">
          The complete system chose the right action in {rate(full.action_correct, 0)} of cases. The same rules without any language
          model also reach {rate(rules.action_correct, 0)}. The model adds the search and the written draft, and a judge doubted{" "}
          {rate(full.unsupported_claims, 0)} of its final claims.
        </Conclusion>
      )}
      <Wide>
        <Block title="Right action, by system">
          <Bars
            title={`Share of ${info.cases} cases with the right action, average of ${info.runs_per_case} runs`}
            rows={Object.entries(systems).map(([id, x]) => ({ name: x.name, values: [x.mean.action_correct], main: id === "agent_verifier" }))}
            series={[{ name: "Right action", color: 1 }]}
            max={1}
            format={(v) => rate(v)}
          />
        </Block>
      </Wide>
      <Wide>
        <Block title="Four systems and two baselines on the same cases">
          <DataTable
            open
            head={["Measure", ...names]}
            rows={AGENT_ROWS.map(([key, title, show]) => [title, ...Object.values(systems).map((s) => spread(s, key, show))])}
          />
          <Note>
            {info.cases} cases, {info.runs_per_case} runs each, {info.model} running locally. Small numbers show the lowest and
            highest run. Labels were drafted by a program that applies the written rubric; {info.human_reviewed_cases} have been
            reviewed by a person.
          </Note>
          <Note>
            Rules in code reach the same actions without a language model, because the expected answers follow the same
            logic. The model adds the searches and the written, cited draft.
          </Note>
          <Note>
            Unsupported claims are counted by a language model judge. It agrees with {percent(judge.accuracy, 0)} of{" "}
            {judge.pairs} labelled pairs (Cohen's kappa {judge.cohen_kappa.toFixed(2)}), so read that row as an estimate.
          </Note>
        </Block>
      </Wide>
      <Wide>
        <Block title="Correct actions by kind of case, first run">
          <DataTable
            open
            head={["Kind of case", ...measured.map((s) => s.name)]}
            rows={groups.map((g) => [sentence(words(g).replace("-", " ")), ...measured.map((s) => s.by_group?.[g] ?? "None")])}
          />
        </Block>
      </Wide>
      {r.verifier && (
        <Wide>
          <Block title="Claim checker against labelled pairs">
            <DataTable
              open
              head={["Checker", "Agreement", "Cohen's kappa", "Good claims kept", "Bad claims caught"]}
              rows={Object.entries(r.verifier.checkers).map(([name, c]) => [
                sentence(name),
                rate(c.held_out.accuracy, 0),
                c.held_out.cohen_kappa.toFixed(2),
                rate(c.held_out.supported_claims_kept, 0),
                rate(c.held_out.unsupported_claims_caught, 0),
              ])}
            />
            <Note>
              {r.verifier.held_out_pairs} pairs that were not used to choose the threshold. The labels were drafted by machine
              and wait for a person's review.
            </Note>
          </Block>
        </Wide>
      )}
    </>
  );
}

interface Traces {
  steps: { name: string; count: number; p50_ms: number; p95_ms: number; errors: number }[];
  recent: { trace_id: string; name: string; started_at: string; duration_ms: number; ok: boolean; attributes: Record<string, unknown> }[];
}

function OperationsTab({ r }: { r: Reports }) {
  const [params, setParams] = useSearchParams();
  const trace = params.get("trace");
  const traces = useQuery({ queryKey: ["traces"], queryFn: () => api<Traces>("/traces") });
  const busiest = r.load?.steps.at(-1);
  return (
    <>
      {busiest && (
        <Conclusion title="Pages are quick, photos are slow">
          With {busiest.users} people reading at once, half of the answers took under {Math.ceil(busiest.p50_ms)} ms and{" "}
          {busiest.errors || "none"} failed. Photos are analysed one after another, so a queue forms when many arrive together.
        </Conclusion>
      )}
      <Block title="Time per step, last 24 hours">
        {traces.isPending && <Loading what="traces" />}
        {traces.isError && <Problem error={traces.error} />}
        {traces.data?.steps.length === 0 && <p className="text-ink-2">No work in the last 24 hours.</p>}
        {!!traces.data?.steps.length && (
          <DataTable
            open
            head={["Step", "Count", "Median, ms", "95%, ms", "Errors"]}
            rows={traces.data.steps.map((s) => [s.name, s.count, s.p50_ms.toFixed(0), s.p95_ms.toFixed(0), s.errors])}
          />
        )}
      </Block>
      <Block title="Recent inspections and investigations">
        {traces.data?.recent.length === 0 && <p className="text-ink-2">Nothing has run yet.</p>}
        <ul className="divide-y">
          {traces.data?.recent.map((t) => (
            <li key={t.trace_id} className="py-2 first:pt-0">
              <button
                className="flex w-full flex-wrap items-center gap-x-3 text-left"
                aria-expanded={trace === t.trace_id}
                onClick={() => setParams({ tab: "operations", ...(trace === t.trace_id ? {} : { trace: t.trace_id }) }, { replace: true })}
              >
                <span className="font-medium text-accent">{t.name === "agent.run" ? "Investigation" : "Photo analysis"}</span>
                <span className="text-ink-2">{when(t.started_at)}</span>
                <span className="num ml-auto">{(t.duration_ms / 1000).toFixed(1)} s</span>
                {!t.ok && <Tag tone="stop">Error</Tag>}
              </button>
              {trace === t.trace_id && <TraceView id={t.trace_id} />}
            </li>
          ))}
        </ul>
      </Block>
      {r.load && (
        <Wide>
          <Block title="Load test">
            <DataTable
              open
              head={["People at once", "Requests per second", "Median, ms", "95%, ms", "Errors"]}
              rows={r.load.steps.map((s) => [s.users, s.requests_per_second, s.p50_ms, s.p95_ms, s.errors])}
            />
            <Note>
              {r.load.note} {r.load.machine}.
            </Note>
          </Block>
        </Wide>
      )}
    </>
  );
}

function TraceView({ id }: { id: string }) {
  const query = useQuery({
    queryKey: ["trace", id],
    queryFn: () => api<{ span_id: string; name: string; started_at: string; duration_ms: number; ok: boolean }[]>(`/traces/${id}`),
  });
  if (query.isPending) return <Loading what="the trace" />;
  if (query.isError) return <Problem error={query.error} />;
  const start = Math.min(...query.data.map((s) => Date.parse(s.started_at)));
  const end = Math.max(...query.data.map((s) => Date.parse(s.started_at) + s.duration_ms));
  const span = Math.max(1, end - start);
  return (
    <ol className="mt-2 space-y-1 bg-sunk p-3">
      {query.data.map((s) => (
        <li key={s.span_id} className="grid grid-cols-[minmax(90px,30%)_1fr_64px] items-center gap-2 text-xs">
          <span className="truncate" title={s.name}>
            {s.name}
          </span>
          <span className="relative h-3">
            <span
              className={`absolute h-3 ${s.ok ? "" : "outline-2 outline-stop"}`}
              style={{
                left: `${(100 * (Date.parse(s.started_at) - start)) / span}%`,
                width: `max(2px, ${(100 * s.duration_ms) / span}%)`,
                background: "var(--c1)",
              }}
            />
          </span>
          <span className="num text-right">{s.duration_ms.toFixed(0)} ms</span>
        </li>
      ))}
    </ol>
  );
}
