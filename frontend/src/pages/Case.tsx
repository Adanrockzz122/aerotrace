import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import {
  type Action,
  type AgentEvent,
  api,
  type Inspection,
  type Outline,
  type PassageData,
  percent,
  post,
  type Run,
  sentence,
  type User,
  when,
} from "../api";
import { Failure } from "../app/States";
import { useTitle } from "../app/title";
import { DecisionChoices } from "../case/Decision";
import { PartPhoto, Pins } from "../case/Photo";
import { PrintReport } from "../case/PrintReport";
import { ScoreScale } from "../case/ScoreScale";
import { ClaimSources, Passage, ReportNotes, reportGroups } from "../case/Sources";
import { describe, Steps } from "../case/Steps";
import { More, Range, Switch, WorkButton } from "../ui/controls";
import { Icon } from "../ui/icons";
import { ACTIONS, ActionTag, Block, Loading, Problem, RouteTag, Scroll, statusText, Synthetic, Tag } from "../ui/status";
import { toast } from "../ui/toast";

const BUSY = ["queued", "processing", "investigating"];

export function CasePage({ user }: { user: User }) {
  const { id = "" } = useParams();
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["case", id],
    queryFn: () => api<Inspection>(`/inspections/${id}`),
    refetchInterval: (q) => (q.state.data && BUSY.includes(q.state.data.status) ? 1500 : false),
  });
  const item = query.data;
  useTitle(item ? `${item.part_number}, ${item.part.name}` : "Case");
  const outline = useQuery({
    queryKey: ["outline", id],
    queryFn: () => api<Outline>(`/inspections/${id}/outline`),
    enabled: Boolean(item?.overlays),
    staleTime: Infinity,
  });
  const calibration = useQuery({
    queryKey: ["calibration", item?.category],
    queryFn: () => api<number[]>(`/calibration/${item!.category}`),
    enabled: Boolean(item?.finding?.score),
    staleTime: Infinity,
  });
  const refresh = () => client.invalidateQueries({ queryKey: ["case", id] });
  const events = useLiveEvents(item?.run ?? null, refresh);

  if (query.isPending) return <Loading what="the case" />;
  if (query.isError || !item) return <Failure error={query.error} retry={() => query.refetch()} what="case" user={user} />;
  const busy = BUSY.includes(item.status);
  const report = item.run?.report && !busy ? item.run.report : null;

  return (
    <>
      <div className="print:hidden">
        <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1">
          <Link to="/cases" className="link inline-flex min-h-11 items-center">
            All cases
          </Link>
          <span className="text-ink-2">
            <span className="code text-ink">{item.part_number}</span> {item.part.name}, opened {when(item.created_at)} by {item.created_by}
          </span>
          {item.part.synthetic && <Synthetic />}
          <span className="ml-auto flex gap-1">
            <button
              type="button"
              className="btn btn-bare"
              onClick={() =>
                navigator.clipboard.writeText(location.href).then(
                  () => toast("Link copied. It opens for people with an account.", { icon: "link" }),
                  () => toast("The browser did not allow copying. Use the address bar.", { icon: "warn" }),
                )
              }
            >
              <Icon name="link" /> Copy link
            </button>
            {!busy && (
              <button type="button" className="btn btn-bare" onClick={() => window.print()}>
                <Icon name="print" /> Print report
              </button>
            )}
          </span>
        </div>
        <div className="grid items-start gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <Viewer item={item} outline={outline.data} />
          <div className="min-w-0 space-y-8">
            <Headline item={item} />
            {item.error && <Problem error={new Error(item.error)} />}
            {item.finding && item.finding.score !== null && <ScoreScale finding={item.finding} calibration={calibration.data} />}
            {busy ? <Progress item={item} events={events} /> : <Review item={item} user={user} />}
          </div>
        </div>
        <div className="mt-14 space-y-14">
          {report && (
            <Block title="The draft and its sources">
              <ClaimSources
                groups={reportGroups(report)}
                sources={report.citations}
                passage={(chunk) => <LivePassage chunk={chunk} />}
                start={report.action_reason.citations[0] ? { key: "reason-0", id: report.action_reason.citations[0] } : undefined}
              />
              <div className="mt-8">
                <ReportNotes report={report} verification={item.run!.verification} passage={(chunk) => <LivePassage chunk={chunk} />} />
              </div>
            </Block>
          )}
          {item.finding && (
            <div className="grid items-start gap-x-12 gap-y-14 lg:grid-cols-2">
              <Measurements item={item} />
              {!busy && item.route === "needs_investigation" && <Log item={item} user={user} events={events} refresh={refresh} />}
            </div>
          )}
        </div>
      </div>
      {!busy && <PrintReport item={item} outline={outline.data} />}
    </>
  );
}

/** The answer first: what was found and what is asked of the reader. */
function Headline({ item }: { item: Inspection }) {
  const { finding, run, status } = item;
  const type = finding?.defect_type?.label;
  const report = run?.report;
  const busy = BUSY.includes(status);
  const title = !finding
    ? status === "failed"
      ? "The photo could not be analysed"
      : "Analysing the photo"
    : item.route === "unusable_image"
      ? "This photo cannot be inspected"
      : item.route === "clear_pass"
        ? "Looks like a good part"
        : type && type !== "unknown"
          ? `${sentence(type)} suspected`
          : "Defect suspected, type unknown";
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <RouteTag route={item.route} />
        <span className="text-ink-2">{statusText(status)}</span>
        {run?.mode === "recorded" && <Tag tone="wait">Recorded run</Tag>}
      </div>
      <h1 className="display mt-3">{title}</h1>
      {!busy && !item.review && (
        <div className="mt-3 text-base">
          {finding && !finding.quality.usable ? (
            <>
              <ul className="space-y-1">
                {finding.quality.problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
              <p className="mt-3 text-ink-2">
                <Link to="/inspect" className="link">
                  Inspect a new photo
                </Link>
                , or decide from the part itself.
              </p>
            </>
          ) : report?.escalation_reasons.length ? (
            <>
              <p className="font-semibold text-flag">A person must decide this case.</p>
              <p className="mt-1">{report.escalation_reasons.join(" ")}</p>
              {report.model_action && report.model_action !== report.recommended_action && (
                <p className="mt-1 text-ink-2">
                  The model proposed “{report.model_action}”. Fixed rules in code changed it to “{report.recommended_action}”.
                </p>
              )}
            </>
          ) : report ? (
            <p>
              <ActionTag action={report.recommended_action} /> <span className="ml-1 text-ink-2">suggested.</span> {report.action_reason.text}
            </p>
          ) : item.route === "clear_pass" ? (
            <p>No investigation was needed. Screening can miss small defects, so a person still signs off the part.</p>
          ) : null}
        </div>
      )}
    </div>
  );
}

function Viewer({ item, outline }: { item: Inspection; outline?: Outline }) {
  const [heat, setHeat] = useState(65);
  const [lines, setLines] = useState(true);
  // The outline draws itself only when the result arrives while the page is open.
  const arrived = useRef(!item.overlays);
  const base = `/api/inspections/${item.id}`;
  if (!item.photo)
    return (
      <div className="flex aspect-square w-full flex-col items-center justify-center gap-2 border border-dashed border-rule-strong p-8 text-center">
        <p className="title">The photo is no longer stored</p>
        <p className="max-w-[40ch] text-ink-2">The results, the sources and the decision of this case are still here.</p>
      </div>
    );
  const regions = item.finding?.regions ?? [];
  return (
    <div className="min-w-0 lg:sticky lg:top-6">
      <PartPhoto
        src={`${base}/image.png`}
        alt={`Inspected part: ${item.part.name}${regions.length ? `, ${regions.length} regions marked` : ""}`}
        heat={item.overlays ? `${base}/heatmap.png` : undefined}
        heatOpacity={heat / 100}
        outline={lines ? outline : null}
        draw={arrived.current}
        ratio={outline ? outline.width / outline.height : 1}
        name="part-photo"
        className={outline ? "" : "[&_img]:object-contain"}
        eager
      >
        {lines && outline && <Pins regions={regions} size={[outline.width, outline.height]} />}
      </PartPhoto>
      {item.overlays ? (
        <div className="mt-2 flex flex-wrap items-center gap-x-8">
          <Range label="Heatmap" value={heat} onChange={setHeat} />
          {regions.length > 0 && <Switch label="Outline" on={lines} onChange={setLines} />}
        </div>
      ) : (
        !BUSY.includes(item.status) && <p className="mt-3 text-ink-2">No heatmap, because this photo was not scored.</p>
      )}
    </div>
  );
}

const LivePassage = ({ chunk }: { chunk: string }) => {
  const query = useQuery({
    queryKey: ["passage", chunk],
    queryFn: () => api<PassageData>(`/passages/${encodeURIComponent(chunk)}`),
    staleTime: Infinity,
  });
  if (query.isPending) return <Loading what="the passage" rows={3} />;
  if (query.isError) return <Problem error={query.error} retry={() => query.refetch()} />;
  return <Passage data={query.data} />;
};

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

/** What the system is doing right now. */
function Progress({ item, events }: { item: Inspection; events: AgentEvent[] }) {
  const latest = events.at(-1);
  return (
    <section aria-label="Progress">
      <p className="sr-only" role="status">
        {latest ? describe(latest).title : statusText(item.status)}
      </p>
      {item.status === "investigating" ? (
        <>
          <h2 className="title mb-1">The agent is working</h2>
          <p className="mb-4 text-ink-2">
            {events.length ? "Steps appear as they happen. You can leave this page; the work continues." : "Waiting for a free worker."}
          </p>
          <Steps events={events} active />
        </>
      ) : (
        <p className="flex items-center gap-3 text-ink-2">
          <span className="working size-2.5 rounded-full border-2 border-accent" />
          {item.status === "queued" ? "Waiting for the detector" : "Comparing the photo with good parts"}
        </p>
      )}
    </section>
  );
}

function Log({ item, user, events, refresh }: { item: Inspection; user: User; events: AgentEvent[]; refresh: () => void }) {
  const run = item.run;
  const again = useMutation({ mutationFn: () => post(`/inspections/${item.id}/investigate`, {}), onSuccess: refresh });
  return (
    <Block title="How the draft was made">
      {run?.mode === "recorded" && (
        <p className="mb-3 text-ink-2">
          This server has no language model. The steps were recorded earlier, in a real run on the same photo and part.
        </p>
      )}
      {run?.error && <Problem error={new Error(run.error)} />}
      {run ? (
        <>
          <p className="text-ink-2">
            {events.length} steps with <span className="code">{run.model}</span>
            {run.usage && `, ${Math.round(run.usage.llm_ms / 1000)} s in the model`}. Prompt <span className="code">{run.prompt_version}</span>.
          </p>
          <More title="Show every step">
            <Steps events={events} active={false} />
          </More>
        </>
      ) : (
        <p className="text-ink-2">No investigation ran for this photo. Decide from the image, the measurements and the part record.</p>
      )}
      {again.isError && <Problem error={again.error} />}
      {item.status === "awaiting_review" && user.role !== "engineer" && run?.mode !== "recorded" && (
        <WorkButton state={again.isPending ? "working" : "idle"} working="Starting" className="mt-2" onClick={() => again.mutate()}>
          <Icon name="restart" /> Investigate again
        </WorkButton>
      )}
    </Block>
  );
}

function Measurements({ item }: { item: Inspection }) {
  const finding = item.finding!;
  const total = finding.regions.reduce((sum, r) => sum + r.area_percent, 0);
  return (
    <Block title="Measurements" side={<span className="text-xs text-ink-2">Pixels only, no physical scale</span>}>
      {finding.regions.length > 0 ? (
        <Scroll label="Region measurements">
          <table className="grid-table">
            <thead>
              <tr>
                <th>Region</th>
                <th className="text-right!">Area</th>
                <th className="text-right!">Length</th>
                <th className="text-right!">Width</th>
                <th className="text-right!">Peak score</th>
              </tr>
            </thead>
            <tbody className="num">
              {finding.regions.map((r) => (
                <tr key={r.id}>
                  <td>{r.id}</td>
                  <td className="text-right">{r.area_percent.toFixed(2)}%</td>
                  <td className="text-right">{r.length_px.toFixed(0)} px</td>
                  <td className="text-right">{r.breadth_px.toFixed(0)} px</td>
                  <td className="text-right">{r.peak_score.toFixed(3)}</td>
                </tr>
              ))}
              {finding.regions.length > 1 && (
                <tr className="font-semibold">
                  <td>All</td>
                  <td className="text-right">{total.toFixed(2)}%</td>
                  <td colSpan={3} />
                </tr>
              )}
            </tbody>
          </table>
        </Scroll>
      ) : (
        <p className="text-ink-2">No region passed the marking threshold.</p>
      )}
      <More title="What the numbers mean">
        <div className="max-w-[64ch] space-y-2 pl-6 text-ink-2">
          <p>The score is the distance between the strangest patches of this photo and the most similar patches seen on good parts.</p>
          <p>
            The p-value is the share of {finding.calibration_size} good photos that look at least this unusual. At or below{" "}
            {percent(finding.alpha, 0)}, the part is investigated. It does not say how likely a defect is.
          </p>
          <p>
            Vision model <span className="code text-ink">{finding.model_version}</span>, photo analysed in{" "}
            {Math.round(Object.values(finding.timings_ms).reduce((a, b) => a + b, 0))} ms.
          </p>
        </div>
      </More>
      {item.part.limits.length > 0 && (
        <More title={`Rules on file for ${item.part_number}`}>
          <ul className="space-y-1.5 pl-6">
            {item.part.limits.map((l) => (
              <li key={l.rule}>{l.rule}</li>
            ))}
          </ul>
        </More>
      )}
    </Block>
  );
}

const Aside = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="border-t border-rule-strong pt-4">
    <h2 className="title mb-2">{title}</h2>
    {children}
  </section>
);

function Review({ item, user }: { item: Inspection; user: User }) {
  const client = useQueryClient();
  const report = item.run?.report ?? null;
  const [action, setAction] = useState<Action | "">("");
  const [reason, setReason] = useState("");
  const [text, setText] = useState<string | null>(null);
  const suggested = item.suggested_action;
  const submit = useMutation({
    mutationFn: () => post(`/inspections/${item.id}/review`, { final_action: action, reason, edited_finding: text }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["case", item.id] });
      client.invalidateQueries({ queryKey: ["cases"] });
    },
  });

  if (item.review) {
    const r = item.review;
    return (
      <Aside title="Human decision">
        <p className="flex flex-wrap items-center gap-3 text-base">
          <ActionTag action={r.final_action} />
          <span>
            by {r.reviewer}, {when(r.created_at)}
          </span>
        </p>
        {r.suggested_action && r.suggested_action !== r.final_action && (
          <p className="mt-2 text-ink-2">This goes against the suggestion, which was “{r.suggested_action}”.</p>
        )}
        {r.reason && <blockquote className="mt-3 border-l-2 border-rule-strong pl-4 text-base">{r.reason}</blockquote>}
      </Aside>
    );
  }
  if (item.status === "failed") return null;
  if (user.role === "engineer")
    return (
      <Aside title="Human decision">
        <p className="text-ink-2">Waiting for an inspector or a manager. Engineers can read cases but not decide them.</p>
      </Aside>
    );

  const overrides = Boolean(suggested && action && action !== suggested);
  const needsReason = !suggested || overrides;
  return (
    <Aside title="Your decision">
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          submit.mutate();
        }}
      >
        <DecisionChoices
          value={action}
          onChange={setAction}
          legend={
            suggested ? (
              <>
                The system suggests <strong className="font-semibold text-ink">{suggested}</strong>. Nothing is chosen until you choose.
              </>
            ) : (
              "The system has no suggestion for this photo."
            )
          }
        />
        <label className="block">
          <span className="mb-1.5 block font-medium">
            Reason <span className="font-normal text-ink-2">{needsReason && action ? "(required, 10 characters or more)" : "(optional)"}</span>
          </span>
          <textarea
            className="field"
            rows={2}
            required={needsReason}
            minLength={needsReason ? 10 : undefined}
            maxLength={2000}
            placeholder={overrides ? `Why not ${suggested}?` : undefined}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        {report && (
          <More title="Correct the finding text">
            <textarea
              aria-label="Finding text"
              className="field"
              rows={4}
              maxLength={2000}
              value={text ?? report.finding.text}
              onChange={(e) => setText(e.target.value)}
            />
          </More>
        )}
        {submit.isError && <Problem error={submit.error} />}
        <WorkButton
          state={submit.isPending ? "working" : submit.isSuccess ? "done" : "idle"}
          working="Saving"
          done="Saved"
          className="btn-main min-w-56"
          disabled={!action}
        >
          {action ? `Record decision: ${ACTIONS[action].title.toLowerCase()}` : "Record decision"}
        </WorkButton>
        <p className="text-xs text-ink-2">Saved under your name in the audit log. It cannot be changed afterwards.</p>
      </form>
    </Aside>
  );
}
