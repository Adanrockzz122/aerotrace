import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import {
  type Action,
  type AgentEvent,
  api,
  type Claim,
  type Evidence,
  type Inspection,
  percent,
  post,
  type Run,
  sentence,
  type User,
  when,
  words,
} from "../api";
import { ActionTag, Loading, Panel, Problem, RouteTag, statusText, Synthetic, Tag, TitleBlock, Scroll } from "../ui";

const BUSY = ["queued", "processing", "investigating"];

export function CasePage({ user }: { user: User }) {
  const { id = "" } = useParams();
  const query = useQuery({
    queryKey: ["case", id],
    queryFn: () => api<Inspection>(`/inspections/${id}`),
    refetchInterval: (q) => (q.state.data && BUSY.includes(q.state.data.status) ? 1500 : false),
  });
  const [source, setSource] = useState<Evidence | null>(null);

  if (query.isPending) return <Loading what="the case" />;
  if (query.isError) return <Problem error={query.error} retry={() => query.refetch()} />;
  const item = query.data;
  const finding = item.finding;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1>
          {item.part.name} <span className="num text-lg font-normal text-ink-2">{item.part_number}</span>
        </h1>
        <RouteTag route={item.route} />
      </div>
      <TitleBlock
        cells={[
          ["Status", statusText(item.status)],
          ["Suggested defect type", finding?.defect_type ? sentence(finding.defect_type.label) : "None"],
          ["p-value", <span className="num">{finding?.p_value?.toFixed(3) ?? "None"}</span>],
          ["Target false-alarm rate", <span className="num">{finding ? percent(finding.alpha, 0) : "None"}</span>],
          ["Opened", when(item.created_at)],
          ["Opened by", item.created_by],
          ["Case", <span className="num">{item.id.slice(0, 8)}</span>],
        ]}
      />
      <div className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <div className="min-w-0 space-y-4 lg:sticky lg:top-4">
          <Viewer item={item} />
          {finding && <Measurements item={item} />}
        </div>
        <div className="min-w-0 space-y-4">
          {item.error && <Problem error={new Error(item.error)} />}
          {finding && !finding.quality.usable && <Unusable problems={finding.quality.problems} />}
          {item.route === "clear_pass" && (
            <Panel title="Screening result">
              <p>
                This part looks as normal as the reference parts, so no investigation was started.
                Screening can miss small defects. A person still signs off the part.
              </p>
            </Panel>
          )}
          {item.route === "needs_investigation" && (
            <Investigation item={item} user={user} onSource={setSource} />
          )}
          <ReviewPanel item={item} user={user} />
        </div>
      </div>
      <SourceDrawer source={source} onClose={() => setSource(null)} />
    </>
  );
}

function Viewer({ item }: { item: Inspection }) {
  const [heat, setHeat] = useState(65);
  const [outline, setOutline] = useState(true);
  const [labels, setLabels] = useState(true);
  const [size, setSize] = useState<[number, number] | null>(null);
  const base = `/api/inspections/${item.id}`;
  const layer = "absolute inset-0 size-full";
  return (
    <Panel title="Photo">
      <div className="frame-marks">
        <div className="relative mx-auto w-full bg-sunk" style={{ aspectRatio: size ? `${size[0]} / ${size[1]}` : "1" }}>
          <img
            src={`${base}/image.png`}
            alt={`Inspected ${item.part.name}`}
            className={layer}
            onLoad={(e) => setSize([e.currentTarget.naturalWidth, e.currentTarget.naturalHeight])}
          />
          {item.overlays && (
            <>
              <img src={`${base}/heatmap.png`} alt="" className={layer} style={{ opacity: heat / 100 }} />
              {outline && <img src={`${base}/mask.png`} alt="Outline of the marked regions" className={layer} />}
            </>
          )}
          {size &&
            labels &&
            item.finding?.regions.map((r) => (
              <span
                key={r.id}
                className="num absolute flex size-5 items-center justify-center rounded-full bg-ink text-xs text-sheet ring-2 ring-sheet"
                style={{
                  left: `clamp(0px, calc(${(100 * (r.x + r.width)) / size[0]}% - 4px), calc(100% - 20px))`,
                  top: `clamp(0px, calc(${(100 * r.y) / size[1]}% - 16px), calc(100% - 20px))`,
                }}
              >
                {r.id}
              </span>
            ))}
        </div>
      </div>
      {item.overlays ? (
        <div className="mt-3 space-y-3">
          <label className="flex items-center gap-3">
            <span className="shrink-0">Heatmap</span>
            <input
              type="range"
              min={0}
              max={100}
              value={heat}
              onChange={(e) => setHeat(Number(e.target.value))}
              className="w-full accent-accent"
            />
            <span className="num w-11 text-right">{heat}%</span>
          </label>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <label className="flex items-center gap-2">
              <input type="checkbox" className="size-4 accent-accent" checked={outline} onChange={(e) => setOutline(e.target.checked)} />
              Region outline
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" className="size-4 accent-accent" checked={labels} onChange={(e) => setLabels(e.target.checked)} />
              Region numbers
            </label>
          </div>
        </div>
      ) : (
        <p className="mt-3 text-ink-2">
          {BUSY.includes(item.status) ? "Analysing the photo." : "No heatmap: the photo was not scored."}
        </p>
      )}
    </Panel>
  );
}

function Measurements({ item }: { item: Inspection }) {
  const finding = item.finding!;
  return (
    <Panel title="Measurements" side={<span className="text-[13px] text-ink-2">Pixels only, no physical scale</span>} flush>
      {finding.regions.length > 0 ? (
        <Scroll label="Region measurements">
          <table className="grid-table">
            <thead>
              <tr>
                <th>Region</th>
                <th className="text-right!">Area, % of photo</th>
                <th className="text-right!">Length, px</th>
                <th className="text-right!">Width, px</th>
                <th className="text-right!">Peak score</th>
              </tr>
            </thead>
            <tbody className="num">
              {finding.regions.map((r) => (
                <tr key={r.id}>
                  <td>{r.id}</td>
                  <td className="text-right">{r.area_percent.toFixed(2)}</td>
                  <td className="text-right">{r.length_px.toFixed(0)}</td>
                  <td className="text-right">{r.breadth_px.toFixed(0)}</td>
                  <td className="text-right">{r.peak_score.toFixed(3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Scroll>
      ) : (
        <p className="p-4 text-ink-2">No region passed the marking threshold.</p>
      )}
      <details className="border-t px-4 py-3">
        <summary className="font-medium">What the numbers mean</summary>
        <div className="mt-2 space-y-2 text-ink-2">
          <p>
            Anomaly score <span className="num text-ink">{finding.score ?? "none"}</span>, limit{" "}
            <span className="num text-ink">{finding.threshold ?? "none"}</span>. The score is the
            distance between the strangest patches and the most similar patches seen on good parts.
          </p>
          <p>
            The p-value is the share of {finding.calibration_size} good calibration photos that look
            at least this unusual. At or below {percent(finding.alpha, 0)}, the part is investigated.
            It does not say how likely a defect is.
          </p>
          <p>
            Model <span className="num text-ink">{finding.model_version}</span>. Image step{" "}
            <span className="num text-ink">
              {Math.round(Object.values(finding.timings_ms).reduce((a, b) => a + b, 0))} ms
            </span>
            .
          </p>
        </div>
      </details>
    </Panel>
  );
}

const Unusable = ({ problems }: { problems: string[] }) => (
  <Panel title="Why this photo cannot be inspected">
    <ul className="list-disc space-y-1 pl-5">
      {problems.map((p) => (
        <li key={p}>{p}</li>
      ))}
    </ul>
    <p className="mt-3">
      Take a new photo, or record a decision from looking at the part itself.{" "}
      <Link to="/" className="text-accent underline">
        Inspect a new photo
      </Link>
    </p>
  </Panel>
);

function useLiveEvents(run: Run | null, onEnd: () => void) {
  const [live, setLive] = useState<AgentEvent[]>([]);
  const end = useRef(onEnd);
  end.current = onEnd;
  const active = run?.status === "queued" || run?.status === "running";
  const runId = run?.id;
  useEffect(() => {
    if (!active || !runId) return;
    setLive([]);
    const stream = new EventSource(`/api/runs/${runId}/events`);
    stream.onmessage = (message) => {
      const event = JSON.parse(message.data) as AgentEvent;
      setLive((old) => (old.some((e) => e.id === event.id) ? old : [...old, event]));
    };
    stream.addEventListener("end", () => {
      stream.close();
      end.current();
    });
    return () => stream.close();
  }, [active, runId]);
  return active && live.length ? live : (run?.events ?? []);
}

function Investigation({
  item,
  user,
  onSource,
}: {
  item: Inspection;
  user: User;
  onSource: (e: Evidence) => void;
}) {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: ["case", item.id] });
  const events = useLiveEvents(item.run, refresh);
  const again = useMutation({
    mutationFn: () => post(`/inspections/${item.id}/investigate`, {}),
    onSuccess: refresh,
  });
  const run = item.run;
  const active = item.status === "investigating";
  return (
    <>
      <Panel
        title="Investigation"
        side={
          run && (
            <span className="flex items-center gap-2 text-[13px] text-ink-2">
              {run.mode === "recorded" && <Tag tone="wait">Recorded run</Tag>}
              {run.model}
              {run.usage && `, ${Math.round(run.usage.llm_ms / 1000)} s in the model`}
            </span>
          )
        }
      >
        {events.length === 0 && (
          <p className="text-ink-2">
            {active
              ? "Waiting for a free worker."
              : "No investigation was run for this photo. Decide from the image, the measurements and the part record."}
          </p>
        )}
        <ol aria-live="polite" className="space-y-0">
          {events.map((event, index) => (
            <Step key={event.id} event={event} last={index === events.length - 1 && !active} />
          ))}
          {active && events.length > 0 && (
            <li className="flex gap-3">
              <span className="mt-1.5 size-2.5 shrink-0 animate-pulse rounded-full border-2 border-accent" />
              <span className="text-ink-2">Working</span>
            </li>
          )}
        </ol>
        {run?.mode === "recorded" && (
          <p className="mt-2 text-[13px] text-ink-2">
            This server has no language model. These steps were recorded earlier from a real run on the same photo and part.
          </p>
        )}
        {run?.error && <Problem error={new Error(run.error)} />}
        {again.isError && <Problem error={again.error} />}
        {!active && item.status === "awaiting_review" && user.role !== "engineer" && run?.mode !== "recorded" && (
          <button className="btn mt-3" disabled={again.isPending} onClick={() => again.mutate()}>
            Run the investigation again
          </button>
        )}
      </Panel>
      {run?.report && !active && <DraftReport item={item} run={run} onSource={onSource} />}
    </>
  );
}

const STEP_NAMES: Record<string, string> = {
  finding: "Finding",
  plan: "Plan",
  tool: "Evidence",
  draft: "Draft",
  verify: "Check",
  revise: "Revision",
  finish: "Result",
  stop: "Stopped",
  resume: "Resumed",
};

function Step({ event, last }: { event: AgentEvent; last: boolean }) {
  const detail = event.detail as {
    arguments?: Record<string, unknown>;
    evidence?: { id: string; title: string; quarantined: boolean }[];
    problems?: { text: string; problem: string }[];
  };
  const query = typeof detail.arguments?.query === "string" ? detail.arguments.query : null;
  const failed = event.step === "stop" || event.summary.endsWith("failed");
  return (
    <li className="flex gap-3">
      <span className="flex flex-col items-center">
        <span className={`mt-1.5 size-2.5 shrink-0 rounded-full ${failed ? "bg-stop" : "bg-accent"}`} />
        {!last && <span className="w-px flex-1 bg-rule-strong" />}
      </span>
      <div className="min-w-0 pb-3">
        <p>
          <span className="font-medium">{STEP_NAMES[event.step] ?? event.step}</span>{" "}
          <span className="text-ink-2">{words(event.summary)}</span>
        </p>
        {query && <p className="text-ink-2">Searched for “{query}”</p>}
        {detail.evidence && detail.evidence.length > 0 && (
          <ul className="mt-1 text-[13px] text-ink-2">
            {detail.evidence.map((e) => (
              <li key={e.id}>
                <span className="num text-ink">{e.id}</span> {e.title}
                {e.quarantined && <span className="text-stop"> (removed: contains instructions to software)</span>}
              </li>
            ))}
          </ul>
        )}
        {detail.problems && detail.problems.length > 0 && (
          <ul className="mt-1 text-[13px] text-flag">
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
}

function DraftReport({ item, run, onSource }: { item: Inspection; run: Run; onSource: (e: Evidence) => void }) {
  const report = run.report!;
  const byId = new Map(report.citations.map((c) => [c.id, c]));
  const removed = run.verification?.claims.filter((c) => !c.supported) ?? [];
  const Cited = ({ claim }: { claim: Claim }) => (
    <>
      {claim.text}{" "}
      {claim.citations.map((id) => {
        const evidence = byId.get(id);
        return evidence ? (
          <button
            key={id}
            className="num mr-1 min-w-7 border border-rule-strong px-1 text-xs text-accent hover:border-accent"
            title={evidence.title}
            aria-label={`Source ${id}: ${evidence.title}`}
            onClick={() => onSource(evidence)}
          >
            {id}
          </button>
        ) : (
          <span key={id} className="num mr-1 text-xs text-stop">
            {id} (missing)
          </span>
        );
      })}
    </>
  );
  return (
    <Panel title="Draft report" side={<ActionTag action={report.recommended_action} />}>
      <div className="max-w-[72ch] space-y-4">
        {report.escalation_reasons.length > 0 && (
          <div className="border-l-4 border-flag bg-flag-wash px-3 py-2">
            <p className="font-medium text-flag">A person must decide this case</p>
            <ul className="mt-1 list-disc pl-5">
              {report.escalation_reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
            {report.model_action && report.model_action !== "escalate" && (
              <p className="mt-1 text-ink-2">
                The model proposed “{report.model_action}”. The safety rules changed it to escalate.
              </p>
            )}
          </div>
        )}
        <Section title="Finding">
          <p>
            <Cited claim={report.finding} />
          </p>
        </Section>
        <Section title="Why this action">
          <p>
            <Cited claim={report.action_reason} />
          </p>
        </Section>
        {report.evidence.length > 0 && (
          <Section title="Evidence">
            <ul className="space-y-1.5">
              {report.evidence.map((c) => (
                <li key={c.text}>
                  <Cited claim={c} />
                </li>
              ))}
            </ul>
          </Section>
        )}
        {report.possible_causes.length > 0 && (
          <Section title="Possible causes">
            <ul className="space-y-1.5">
              {report.possible_causes.map((c) => (
                <li key={c.text}>
                  <Cited claim={c} />
                </li>
              ))}
            </ul>
          </Section>
        )}
        {report.unknowns.length > 0 && (
          <Section title="Not known">
            <ul className="list-disc space-y-1 pl-5">
              {report.unknowns.map((u) => (
                <li key={u}>{u}</li>
              ))}
            </ul>
          </Section>
        )}
        {removed.length > 0 && (
          <details>
            <summary className="font-medium">
              {removed.length} {removed.length === 1 ? "claim" : "claims"} removed by the checker
            </summary>
            <ul className="mt-1 space-y-1 text-ink-2">
              {removed.map((c) => (
                <li key={c.field}>
                  <s>{c.text}</s> ({c.problem})
                </li>
              ))}
            </ul>
          </details>
        )}
        <Section title={`All sources (${report.citations.length})`}>
          <ul className="space-y-1">
            {report.citations.map((e) => (
              <li key={e.id}>
                <button className="text-left hover:underline" onClick={() => onSource(e)}>
                  <span className="num text-accent">{e.id}</span> {e.title}
                </button>{" "}
                {e.source.synthetic && <Synthetic />}
              </li>
            ))}
          </ul>
        </Section>
        <p className="text-[13px] text-ink-2">
          Prompt version <span className="num">{run.prompt_version}</span>. Part {item.part_number}.
        </p>
      </div>
    </Panel>
  );
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section>
    <h3 className="mb-1 text-[13px] font-medium text-ink-2">{title}</h3>
    {children}
  </section>
);

interface PassageData {
  document: string;
  title: string;
  edition: string;
  url: string;
  section: string;
  page_start: number;
  page_end: number;
  text: string;
  previous: string | null;
  next: string | null;
}

function SourceDrawer({ source, onClose }: { source: Evidence | null; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const chunk = source?.source.chunk_id;
  const passage = useQuery({
    queryKey: ["passage", chunk],
    queryFn: () => api<PassageData>(`/passages/${encodeURIComponent(chunk!)}`),
    enabled: Boolean(chunk),
    staleTime: Infinity,
  });
  useEffect(() => {
    if (source) dialog.current?.showModal();
    else dialog.current?.close();
  }, [source]);
  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && onClose()}
      aria-label="Source"
      className="m-0 ml-auto h-dvh max-h-none w-full max-w-xl border-l bg-sheet text-ink backdrop:bg-black/30"
    >
      {source && (
        <div className="flex h-full flex-col">
          <header className="flex items-start justify-between gap-4 border-b p-4">
            <div>
              <p className="num text-accent">{source.id}</p>
              <h2>{passage.data?.title ?? source.title}</h2>
              {source.source.synthetic && <Synthetic />}
            </div>
            <button className="btn" onClick={onClose}>
              Close
            </button>
          </header>
          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {source.quarantined && (
              <p className="border-l-4 border-stop bg-stop-wash px-3 py-2">
                The original text contained instructions aimed at software. The agent never saw it.
              </p>
            )}
            {chunk && passage.isPending && <Loading what="the passage" />}
            {passage.isError && <Problem error={passage.error} />}
            {chunk && passage.data ? (
              <>
                <p className="text-ink-2">
                  {passage.data.edition}. {passage.data.section.replaceAll(" > ", ", ")}. PDF page{" "}
                  {passage.data.page_start}
                  {passage.data.page_end !== passage.data.page_start && ` to ${passage.data.page_end}`}.
                </p>
                {passage.data.previous && <p className="text-ink-2">{passage.data.previous}</p>}
                <mark className="block border-l-4 border-accent bg-sunk px-3 py-2 text-ink">{passage.data.text}</mark>
                {passage.data.next && <p className="text-ink-2">{passage.data.next}</p>}
                <a className="text-accent underline" href={passage.data.url} target="_blank" rel="noreferrer">
                  Open the official publication
                </a>
              </>
            ) : (
              !chunk && <p>{source.text}</p>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}

const ACTIONS: { value: Action; hint: string }[] = [
  { value: "accept", hint: "Use the part as it is" },
  { value: "rework", hint: "Repair or clean, then inspect again" },
  { value: "reject", hint: "Do not use the part" },
  { value: "escalate", hint: "Send to an engineer" },
];

function ReviewPanel({ item, user }: { item: Inspection; user: User }) {
  const client = useQueryClient();
  const report = item.run?.report ?? null;
  const [action, setAction] = useState<Action | "">("");
  const [reason, setReason] = useState("");
  const [text, setText] = useState<string | null>(null);
  const suggested = item.suggested_action;
  // Nothing is chosen in advance, so agreeing with the system is also a deliberate act.
  const chosen = action;
  const submit = useMutation({
    mutationFn: () =>
      post(`/inspections/${item.id}/review`, { final_action: chosen, reason, edited_finding: text }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["case", item.id] });
      client.invalidateQueries({ queryKey: ["cases"] });
    },
  });

  if (item.review) {
    const r = item.review;
    return (
      <Panel title="Human decision" side={<ActionTag action={r.final_action} />}>
        <p>
          {sentence(r.decision)} by {r.reviewer} on {when(r.created_at)}.
          {r.suggested_action && r.suggested_action !== r.final_action && ` The system had suggested ${r.suggested_action}.`}
        </p>
        {r.reason && <p className="mt-2 border-l-4 border-rule-strong pl-3">{r.reason}</p>}
      </Panel>
    );
  }
  if (BUSY.includes(item.status)) return null;
  if (user.role === "engineer")
    return (
      <Panel title="Human decision">
        <p className="text-ink-2">Waiting for an inspector or a manager. Engineers can read cases but not decide them.</p>
      </Panel>
    );

  const needsReason = !suggested || (chosen !== "" && chosen !== suggested);
  return (
    <Panel title="Your decision">
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          submit.mutate();
        }}
      >
        <fieldset>
          <legend className="mb-2">
            {suggested ? (
              <>
                The system suggests <strong>{suggested}</strong>. You decide.
              </>
            ) : (
              "The system has no suggestion for this photo. You decide."
            )}
          </legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {ACTIONS.map((a) => (
              <label
                key={a.value}
                className="flex cursor-pointer items-start gap-2 border px-3 py-2 has-checked:border-accent has-checked:bg-sunk has-focus-visible:outline-2 has-focus-visible:outline-accent"
              >
                <input
                  type="radio"
                  name="action"
                  required
                  className="mt-1 accent-accent outline-none"
                  checked={chosen === a.value}
                  onChange={() => setAction(a.value)}
                />
                <span>
                  <span className="block font-medium">{sentence(a.value)}</span>
                  <span className="block text-[13px] text-ink-2">{a.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {report && (
          <details>
            <summary className="font-medium">Edit the finding text</summary>
            <textarea
              aria-label="Finding text"
              className="field mt-2"
              rows={4}
              maxLength={2000}
              value={text ?? report.finding.text}
              onChange={(e) => setText(e.target.value)}
            />
          </details>
        )}
        <label className="block">
          <span className="mb-1 block font-medium">Reason {needsReason ? "(required)" : "(optional)"}</span>
          <textarea
            className="field"
            rows={2}
            required={needsReason}
            minLength={needsReason ? 10 : undefined}
            maxLength={2000}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          {suggested && needsReason && (
            <span className="text-[13px] text-ink-2">You are overriding the suggestion, so say why.</span>
          )}
        </label>
        {submit.isError && <Problem error={submit.error} />}
        <button className="btn btn-main" disabled={submit.isPending || !chosen}>
          {submit.isPending ? "Saving" : `Record decision${chosen ? `: ${chosen}` : ""}`}
        </button>
      </form>
    </Panel>
  );
}
