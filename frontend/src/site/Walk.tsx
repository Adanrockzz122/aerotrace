import { type ReactNode, useState } from "react";
import { type Evidence, sentence } from "../api";
import { OutlineLayer, PartPhoto, Pins } from "../case/Photo";
import { ScoreScale } from "../case/ScoreScale";
import { Tabs, useSwap } from "../ui/controls";
import { Icon } from "../ui/icons";
import { ACTIONS, ActionTag, INK, RouteTag, Synthetic } from "../ui/status";
import { type HomeCase, photo } from "./data";
import { total } from "./Reveal";

const STEPS = [
  { id: "photo", label: "Photo" },
  { id: "finding", label: "Finding" },
  { id: "confidence", label: "Confidence" },
  { id: "evidence", label: "Evidence" },
  { id: "draft", label: "Draft" },
  { id: "decision", label: "Decision" },
];
const KINDS: [Evidence["kind"], string, string][] = [
  ["part", "Part record", "the rules on file for this part number"],
  ["measurement", "Measurement", "the marked area, compared with those rules"],
  ["case", "Past cases", "similar defects and how they ended"],
  ["standard", "Handbook passages", "public FAA and NASA documents"],
];

/** One recorded case from photo to decision. One photo stays in place and gains a layer with each step. */
export function Walk({ item, calibration }: { item: HomeCase; calibration: number[] }) {
  const [step, setStep] = useState("photo");
  const swap = useSwap(step);
  const at = STEPS.findIndex((s) => s.id === step);
  const { finding, part, run } = item;
  const image = photo(item.slug);
  const rule = part.limits.find((l) => l.defect_type === finding.defect_type?.label);
  const claims = run.verification?.claims ?? [];
  const passed = claims.filter((c) => c.supported).length;

  const content: Record<string, { title: string; body: ReactNode }> = {
    photo: {
      title: "An inspector picks a photo and a part number",
      body: (
        <>
          <p>The part number decides which good photos to compare with, and which rules apply.</p>
          <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
            <dt className="text-ink-2">Part</dt>
            <dd>
              <span className="code">{part.part_number}</span>, {part.name}
            </dd>
            <dt className="text-ink-2">Material</dt>
            <dd>{part.material}</dd>
            <dt className="text-ink-2">Rule on file</dt>
            <dd>
              {rule?.rule} <Synthetic />
            </dd>
          </dl>
        </>
      ),
    },
    finding: {
      title: "The detector marks what good parts do not have",
      body: (
        <>
          <p>
            It has only seen good nuts. Any patch that looks unlike them gets a high score, and the high scores form regions.
          </p>
          <table className="grid-table mt-5">
            <thead>
              <tr>
                <th>Region</th>
                <th className="text-right!">Area</th>
                <th className="text-right!">Longest side</th>
              </tr>
            </thead>
            <tbody className="num">
              {finding.regions.map((r) => (
                <tr key={r.id}>
                  <td>{r.id}</td>
                  <td className="text-right">{r.area_percent.toFixed(2)}%</td>
                  <td className="text-right">{r.length_px.toFixed(0)} px</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-4">
            Suggested type: <strong className="font-semibold">{sentence(finding.defect_type!.label)}</strong>.
          </p>
        </>
      ),
    },
    confidence: {
      title: "How unusual is that, compared with good parts?",
      body: (
        <>
          <ScoreScale finding={finding} calibration={calibration} />
          <p className="mt-4">
            The score is past the limit, so the part goes to investigation. <RouteTag route={item.route} />
          </p>
        </>
      ),
    },
    evidence: {
      title: "An agent collects what is known about this defect",
      body: (
        <>
          <p>
            A language model running on the same computer plans the search. It took{" "}
            <span className="num">{Math.round(item.seconds)}</span> seconds for the whole run, including loading the model.
          </p>
          <dl className="mt-5 divide-y border-y">
            {KINDS.map(([kind, name, note]) => (
              <div key={kind} className="flex items-baseline gap-4 py-2.5">
                <dt className="flex-1">
                  <span className="font-medium">{name}</span> <span className="text-ink-2">{note}</span>
                </dt>
                <dd className="num text-lg">{item.read.filter((k) => k === kind).length}</dd>
              </div>
            ))}
          </dl>
        </>
      ),
    },
    draft: {
      title: "It writes a draft, and a second model checks every claim",
      body: (
        <>
          <blockquote className="border-l-2 border-accent pl-4 text-lg">{run.report!.action_reason.text}</blockquote>
          <p className="mt-5">
            <span className="num">{passed}</span> of <span className="num">{claims.length}</span> claims were supported by the
            source they cite.
            {passed < claims.length && " The rest were replaced by the measured finding before anyone saw the draft."}
          </p>
          <p className="mt-3">
            Suggested action: <ActionTag action={run.report!.recommended_action} />
          </p>
        </>
      ),
    },
    decision: {
      title: "A person decides. The system never does",
      body: (
        <>
          <p>Nothing is selected in advance. Going against the suggestion needs a written reason, and every decision is logged.</p>
          <ul className="mt-5 grid grid-cols-2 gap-x-6 border-y py-2">
            {Object.entries(ACTIONS).map(([key, a]) => (
              <li key={key} className="flex items-start gap-2.5 py-2">
                <Icon name={a.icon} className={`mt-1 size-4 ${INK[a.tone]}`} />
                <span>
                  <span className="block font-medium">{a.title}</span>
                  <span className="block text-xs text-ink-2">{a.hint}</span>
                </span>
              </li>
            ))}
          </ul>
          <a href={`/demo?case=${item.slug}`} className="btn btn-main mt-5">
            Decide this case yourself <Icon name="arrow" />
          </a>
        </>
      ),
    },
  };

  return (
    <div>
      <Tabs items={STEPS} value={step} onChange={setStep} label="Steps of one inspection" panel="walk" className="walk-tabs" />
      <div className="mt-6 grid gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <PartPhoto
          {...image}
          heat={undefined}
          sizes="(min-width: 1360px) 610px, (min-width: 1024px) 46vw, 92vw"
          alt={`The inspected ${part.name.toLowerCase()}${at > 0 ? " with the scratched regions outlined" : ""}`}
        >
          <img
            src={image.heat}
            alt=""
            width={350}
            height={350}
            loading="lazy"
            className="absolute inset-0 size-full transition-opacity duration-300"
            style={{ opacity: at === 0 ? 0 : at < 3 ? 0.8 : 0 }}
          />
          {at > 0 && <OutlineLayer outline={item.outline!} draw={at === 1} />}
          {at > 0 && <Pins regions={finding.regions} outline={item.outline!} />}
          {at >= 3 && (
            <p className="appear absolute inset-x-0 bottom-0 bg-[#15191a] px-4 py-3 text-white">
              Marked: <span className="num">{total(item).toFixed(2)}%</span>
              {rule?.max_area_percent && (
                <>
                  . Limit in the rule: <span className="num">{rule.max_area_percent.toFixed(1)}%</span>
                </>
              )}
            </p>
          )}
        </PartPhoto>
        <div
          role="tabpanel"
          id="walk"
          aria-labelledby={`walk-${step}`}
          tabIndex={0}
          className="flex flex-col text-base"
        >
          <div key={step} className={swap}>
            <h3 className="mb-3 text-xl font-semibold [font-stretch:108%]">{content[step].title}</h3>
            {content[step].body}
          </div>
          <div className="mt-6 flex items-center gap-3 lg:mt-auto lg:pt-6">
            <button type="button" className="btn" disabled={at === 0} onClick={() => setStep(STEPS[at - 1].id)}>
              Back
            </button>
            <button type="button" className="btn" disabled={at === STEPS.length - 1} onClick={() => setStep(STEPS[at + 1].id)}>
              {at < STEPS.length - 1 ? `Next: ${STEPS[at + 1].label.toLowerCase()}` : "Next"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
