import { useEffect, useRef, useState } from "react";
import data from "../data/cases.json";
import { type Action, sentence } from "../api";
import { DecisionChoices } from "../case/Decision";
import { OutlineLayer, PartPhoto, Pins } from "../case/Photo";
import { ScoreScale } from "../case/ScoreScale";
import { ClaimSources, Passage, ReportNotes, reportGroups } from "../case/Sources";
import { describe, Steps } from "../case/Steps";
import { calm, Range, Switch } from "../ui/controls";
import { Icon } from "../ui/icons";
import { ACTIONS, ActionTag, Block, RouteTag, Synthetic, Tag } from "../ui/status";
import { type DemoCase, type DemoData, photo } from "./data";
import { SiteFooter, SiteHeader } from "./Frame";

const { cases, calibration, passages } = data as unknown as DemoData;
const ABOUT: Record<string, { name: string; note: string }> = {
  "scratched-nut": { name: "Scratched nut", note: "A defect close to its limit" },
  "good-nut": { name: "Good nut", note: "A clear pass" },
  "two-rules": { name: "Two suppliers", note: "Two rules that disagree" },
  "past-cases-disagree": { name: "Spacer screw", note: "Sent to a person" },
};
const passage = (chunk: string) => (passages[chunk] ? <Passage data={passages[chunk]} /> : null);

export function Demo() {
  const [slug, setSlug] = useState(cases[0].slug);
  const [decisions, setDecisions] = useState<Record<string, Action>>({});
  useEffect(() => {
    const read = () => {
      const wanted = new URLSearchParams(location.search).get("case");
      setSlug(cases.some((c) => c.slug === wanted) ? wanted! : cases[0].slug);
    };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  const item = cases.find((c) => c.slug === slug)!;
  const choose = (next: string) => {
    if (next === slug) return;
    history.pushState(null, "", `?case=${next}`);
    setSlug(next);
  };
  return (
    <>
      <SiteHeader page="demo" />
      <main id="main" className="wrap pt-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
          <div>
            <h1 className="display">Watch an inspection</h1>
            <p className="mt-2 max-w-[64ch] text-ink-2">
              Real runs of the system, recorded and replayed. Open any source, then make your own decision. It stays in this
              browser tab.
            </p>
          </div>
          <Tag tone="wait">Recorded run</Tag>
        </div>
        <nav aria-label="Recorded cases" className="mb-8">
          <ul className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            {cases.map((c) => (
              <li key={c.slug}>
                <a
                  href={`?case=${c.slug}`}
                  aria-current={c.slug === slug ? "true" : undefined}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                    e.preventDefault();
                    choose(c.slug);
                  }}
                  className="flex h-full items-center gap-3 border bg-sheet pr-2 transition-colors duration-100 hover:border-ink aria-[current=true]:border-accent aria-[current=true]:shadow-[inset_0_0_0_1px_var(--accent)]"
                >
                  <img src={`/cases/${c.slug}-small.webp`} fetchPriority="low" alt="" width={72} height={72} className="size-14 shrink-0 sm:size-18" />
                  <span className="min-w-0 py-1.5">
                    <span className="block font-semibold">{ABOUT[c.slug].name}</span>
                    <span className="block text-xs text-ink-2">{ABOUT[c.slug].note}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <Replay
          key={slug}
          item={item}
          decision={decisions[slug]}
          onNext={(next) => {
            choose(next);
            scrollTo({ top: 0 });
          }}
          onDecide={(action) =>
            setDecisions(({ [slug]: _, ...rest }) => (action ? { ...rest, [slug]: action } : rest))
          }
        />
      </main>
      <SiteFooter />
    </>
  );
}

/** Real pauses are shortened so that a visitor can read along. The real times stay visible. */
const pause = (ms: number) => Math.min(1900, Math.max(650, ms / 6));

function useReplay(item: DemoCase) {
  const total = item.run?.events.length ?? 0;
  const [count, setCount] = useState(0);
  const [playing, setPlaying] = useState(false);
  // Starts by itself, unless the visitor asked their device for less motion.
  useEffect(() => {
    if (total && !calm()) setPlaying(true);
  }, [total]);
  useEffect(() => {
    if (!playing) return;
    if (count >= total) {
      setPlaying(false);
      return;
    }
    const wait = count === 0 ? 500 : pause(item.step_ms[count] - item.step_ms[count - 1]);
    const timer = setTimeout(() => setCount(count + 1), wait);
    return () => clearTimeout(timer);
  }, [playing, count, total, item]);
  return { count, total, playing, setPlaying, setCount, done: count >= total };
}

interface CaseProps {
  item: DemoCase;
  decision?: Action;
  onDecide: (action: Action | null) => void;
  onNext: (slug: string) => void;
}

function Replay({ item, decision, onDecide, onNext }: CaseProps) {
  const play = useReplay(item);
  const { finding, run, part } = item;
  const [heat, setHeat] = useState(65);
  const [outline, setOutline] = useState(true);
  const events = run?.events.slice(0, play.count) ?? [];
  const latest = events.at(-1);
  const flagged = item.route === "needs_investigation";
  const type = finding.defect_type?.label;

  return (
    <>
      <div className="grid items-start gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="lg:sticky lg:top-6">
          <PartPhoto
            {...photo(item.slug)}
            heatOpacity={heat / 100}
            sizes="(min-width: 1360px) 600px, (min-width: 1024px) 46vw, 92vw"
            alt={`Inspected part: ${part.name}`}
            eager
          >
            {outline && item.outline && <OutlineLayer outline={item.outline} draw />}
            {outline && item.outline && <Pins regions={finding.regions} outline={item.outline} />}
          </PartPhoto>
          <div className="mt-2 flex flex-wrap items-center gap-x-8">
            <Range label="Heatmap" value={heat} onChange={setHeat} />
            {finding.regions.length > 0 && <Switch label="Outline" on={outline} onChange={setOutline} />}
          </div>
        </div>
        <div className="min-w-0 space-y-8">
          <div>
            <div className="flex flex-wrap items-center gap-3 text-ink-2">
              <RouteTag route={item.route} />
              <span>
                <span className="code">{part.part_number}</span> {part.name}
              </span>
              <Synthetic />
            </div>
            <h2 className="mt-3 text-2xl font-semibold [font-stretch:110%]">
              {flagged ? `${type === "unknown" ? "Unknown defect" : sentence(type!)} suspected` : "Looks like a good part"}
            </h2>
            <div className="mt-5">
              <ScoreScale finding={finding} calibration={calibration[part.category]} />
            </div>
          </div>
          {run ? (
            <section aria-labelledby="steps">
              <h2 id="steps" className="title">
                What the agent did
              </h2>
              <Player play={play} real={item.step_ms} />
              <p className="sr-only" role="status">
                {latest && `Step ${play.count} of ${play.total}: ${describe(latest).title}`}
              </p>
              <div className={play.done ? "" : "min-h-80"}>
                <Steps events={events} active={play.playing} times={item.step_ms} hideAction={!decision} />
              </div>
            </section>
          ) : (
            <p className="max-w-[60ch] border-l-2 border-ok pl-4 text-base">
              The score is under the limit, so no agent was started. A person still looks at the part before it is used, because
              screening can miss small defects.
            </p>
          )}
        </div>
      </div>
      {play.done && (
        <div className="appear mt-14 space-y-14">
          {run?.report && (
            <Block title="The draft and its sources">
              <ClaimSources groups={reportGroups(run.report, !decision)} sources={run.report.citations} passage={passage} />
              <div className="mt-8">
                <ReportNotes report={run.report} verification={run.verification} passage={passage} />
              </div>
              {decision && (
                <p className="mt-4 text-xs text-ink-2">
                  Recorded on {new Date(run.finished_at).toISOString().slice(0, 10)}. Vision model{" "}
                  <span className="code">{finding.model_version}</span>, language model <span className="whitespace-nowrap">{run.model}</span>, prompt{" "}
                  <span className="code">{run.prompt_version}</span>.
                </p>
              )}
            </Block>
          )}
          <Verdict item={item} decision={decision} onDecide={onDecide} onNext={onNext} />
        </div>
      )}
    </>
  );
}

function Player({ play, real }: { play: ReturnType<typeof useReplay>; real: number[] }) {
  const { count, total, playing, done, setPlaying, setCount } = play;
  const clock = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
  return (
    <div className="my-3 border-y py-2">
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          className="btn btn-main w-[104px]"
          onClick={() => {
            if (done) setCount(0);
            setPlaying(!playing);
          }}
        >
          <Icon name={playing ? "pause" : done ? "restart" : "play"} /> {playing ? "Pause" : done ? "Replay" : "Play"}
        </button>
        <button type="button" className={`btn btn-bare ${done ? "hidden" : ""}`} onClick={() => (setPlaying(false), setCount(total))}>
          <Icon name="skip" /> <span>Skip<span className="max-sm:sr-only"> to the result</span></span>
        </button>
        <button type="button" className={`btn btn-bare max-[360px]:px-2 ${done ? "hidden" : ""}`} disabled={count === 0} onClick={() => (setCount(0), setPlaying(true))}>
          <Icon name="restart" /> Restart
        </button>
        <span className="num ml-auto text-xs whitespace-nowrap text-ink-2">
          {clock(real[Math.max(0, count - 1)])} <span className="max-sm:hidden">of {clock(real.at(-1)!)}</span>
        </span>
      </div>
      <div className="mt-2 h-1 bg-sunk" aria-hidden>
        <div className="h-1 origin-left bg-accent transition-transform duration-200" style={{ transform: `scaleX(${count / total})` }} />
      </div>
      <p className="mt-2 text-xs text-ink-2">Times are the real ones. Long waits are shortened in the replay.</p>
    </div>
  );
}

/** The visitor decides first. Only then does the system show what it had suggested. */
function Verdict({ item, decision, onDecide, onNext }: CaseProps) {
  const [value, setValue] = useState<Action | "">("");
  const result = useRef<HTMLHeadingElement>(null);
  const report = item.run?.report;
  const system = item.suggested_action;
  const next = cases[(cases.findIndex((c) => c.slug === item.slug) + 1) % cases.length];
  const why = report?.escalation_reasons.length
    ? report.escalation_reasons.join(" ")
    : (report?.action_reason.text ?? "The score is under the limit, so the photo looks like a good part.");
  return (
    <Block title="Your decision">
      {!decision ? (
        <form
          className="max-w-2xl"
          onSubmit={(e) => {
            e.preventDefault();
            if (!value) return;
            onDecide(value);
            requestAnimationFrame(() => result.current?.focus());
          }}
        >
          <DecisionChoices
            value={value}
            onChange={setValue}
            options={["accept", "reject", "escalate", "rework"]}
            legend="You have the photo, the measurements and the sources. What should happen to this part?"
          />
          <button className="btn btn-main mt-4" disabled={!value}>
            {value ? `${ACTIONS[value].title} this part and compare` : "Choose a decision to compare"}
          </button>
        </form>
      ) : (
        <div className="appear grid gap-x-12 gap-y-6 lg:grid-cols-2">
          <div>
            <h3 ref={result} tabIndex={-1} className="text-2xl font-semibold outline-none [font-stretch:110%]">
              {decision === system ? "You and the system agree" : "You and the system disagree"}
            </h3>
            <dl className="mt-5 grid max-w-md grid-cols-[1fr_auto] gap-y-3 border-y py-4 text-base">
              <dt>You decided</dt>
              <dd>
                <ActionTag action={decision} />
              </dd>
              {report?.model_action && report.model_action !== system && (
                <>
                  <dt>The language model proposed</dt>
                  <dd>
                    <ActionTag action={report.model_action} />
                  </dd>
                </>
              )}
              <dt>The system suggested</dt>
              <dd>
                <ActionTag action={system} />
              </dd>
            </dl>
          </div>
          <div className="text-base">
            <p className="text-ink-2">Why the system suggested this</p>
            <p className="mt-1">{why}</p>
            {report?.model_action && report.model_action !== system && (
              <p className="mt-3">Fixed rules in code changed the model's proposal, so that a person looks at it.</p>
            )}
            <p className="mt-3 text-ink-2">
              {decision === system
                ? "In the app, your decision would now be stored in the audit log."
                : "In the app you would write a reason, and your decision would count. The rules here are invented, so neither answer is an engineering truth."}
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <button type="button" className="btn btn-main" onClick={() => onNext(next.slug)}>
                Next case: {ABOUT[next.slug].name.toLowerCase()} <Icon name="arrow" />
              </button>
              <button type="button" className="btn" onClick={() => (setValue(""), onDecide(null))}>
                Decide again
              </button>
            </div>
          </div>
        </div>
      )}
    </Block>
  );
}
