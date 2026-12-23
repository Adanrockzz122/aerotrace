import home from "virtual:home";
import type { ReactNode } from "react";
import results from "virtual:results";
import { percent } from "../api";
import { OutlineLayer, PartPhoto } from "../case/Photo";
import { ClaimSources, reportGroups } from "../case/Sources";
import { Icon } from "../ui/icons";
import { ActionTag, Synthetic, Tag } from "../ui/status";
import { photo, REPO, SETUP, STATIC } from "./data";
import { SiteFooter, SiteHeader } from "./Frame";
import { Architecture } from "./Parts";
import { Results } from "./Results";
import { Reveal } from "./Reveal";
import { Walk } from "./Walk";

const [missed, defective] = results.screw.missed.split("/");
const LIMITS = [
  ["It misses defects.", `In the final test, ${missed} of ${defective} defective screws passed. A clear pass is not proof of a good part.`],
  ["It knows two kinds of part.", "One public dataset, constant light, constant position. A real workshop looks different."],
  ["It cannot measure size.", "Photos have no scale, so areas are a share of the photo, not millimetres."],
  [
    "It often cannot name the defect.",
    `The type was right for ${percent(results.nut.typeCorrect, 0)} of flagged nuts and ${percent(results.screw.typeCorrect, 0)} of flagged screws. The rest were unknown or wrong.`,
  ],
  ["Its rules are invented.", "Part records, limits and past cases were written for the demo. Real ones are not public."],
  ["No inspector has reviewed it.", "Test answers were drafted for this project. A qualified person has not checked them."],
];

const Section = ({ id, title, lead, children }: { id: string; title: string; lead: ReactNode; children: ReactNode }) => (
  <section id={id} aria-labelledby={`${id}-title`} className="wrap pt-24 lg:pt-32">
    <div className="mb-10 max-w-[760px]">
      <h2 id={`${id}-title`} className="display">
        {title}
      </h2>
      <div className="lead mt-4">{lead}</div>
    </div>
    {children}
  </section>
);

export function Home() {
  const { main, conflict, calibration } = home;
  return (
    <>
      <SiteHeader page="home" />
      <main id="main">
        <div className="wrap grid items-center gap-x-16 gap-y-8 pt-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:pt-12">
          <div>
            <h1 className="hero-title">Find the defect, and see the evidence behind it.</h1>
            <p className="lead mt-5 max-w-[46ch]">
              AeroTrace checks photos of metal parts, marks what looks wrong and gives a source for every claim. A person makes
              the decision.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <a href={`/demo?case=${main.slug}`} className="btn btn-main min-h-12 sm:px-5 sm:text-base">
                <Icon name="play" /> Watch an inspection
              </a>
              <a href={REPO} className="btn min-h-12 sm:px-5 sm:text-base" target="_blank" rel="noreferrer">
                View the code <Icon name="out" />
              </a>
            </div>
            <p className="mt-6 max-w-[46ch] text-ink-2">
              A portfolio project on public photos. Not a certified airworthiness tool.
            </p>
          </div>
          <Reveal item={main} />
        </div>

        <Section
          id="how"
          title="One inspection, from photo to decision"
          lead={
            <>
              A real run of the system, recorded once and replayed here. <Tag tone="wait">Recorded run</Tag>
            </>
          }
        >
          <Walk item={main} calibration={calibration} />
        </Section>

        <Section
          id="sources"
          title="Every claim has a source"
          lead="Choose a sentence from the draft. The line leads to the exact text it came from, so you can judge it yourself."
        >
          <ClaimSources
            groups={reportGroups(main.run.report!)}
            sources={main.run.report!.citations}
            passage={() => null}
            start={{ key: "reason-0", id: "P1" }}
          />
          <p className="mt-8 max-w-[68ch] text-ink-2">
            The agent also read {main.read.filter((k) => k === "standard").length} handbook passages for this part and cited{" "}
            {main.run.report!.citations.filter((c) => c.kind === "standard").length || "none"} of them. You can open them in the{" "}
            <a className="link" href={`/demo?case=${main.slug}`}>
              demo
            </a>
            .
          </p>
        </Section>

        <section id="person" aria-labelledby="person-title" className="mt-24 bg-sunk py-16 lg:mt-32 lg:py-24">
          <div className="wrap grid items-center gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            <PartPhoto
              {...photo(conflict.slug)}
              heat={undefined}
              sizes="(min-width: 1024px) 40vw, 92vw"
              alt="Lobed metal nut with a scratch running across it on both sides of the hole, outlined"
            >
              <OutlineLayer outline={conflict.outline!} />
            </PartPhoto>
            <div>
              <h2 id="person-title" className="display">
                It knows when to ask a person
              </h2>
              <p className="lead mt-4">
                This nut comes from two suppliers, each with its own inspection sheet. For the same scratch, the sheets disagree.
              </p>
              <dl className="mt-8 divide-y border-y border-rule-strong text-base">
                {conflict.part.limits
                  .filter((l) => l.defect_type === conflict.finding.defect_type?.label)
                  .map((l, i) => (
                    <div key={l.rule} className="grid gap-x-6 py-4 sm:grid-cols-[120px_1fr]">
                      <dt className="text-ink-2">Rule {i + 1}</dt>
                      <dd>{l.rule}</dd>
                    </div>
                  ))}
                <div className="grid gap-x-6 py-4 sm:grid-cols-[120px_1fr]">
                  <dt className="text-ink-2">The model said</dt>
                  <dd>
                    <ActionTag action={conflict.run.report!.model_action!} />
                  </dd>
                </div>
                <div className="grid gap-x-6 py-4 sm:grid-cols-[120px_1fr]">
                  <dt className="text-ink-2">The outcome</dt>
                  <dd>
                    <ActionTag action={conflict.run.report!.recommended_action} />
                    <span className="mt-2 block font-medium">{conflict.run.report!.escalation_reasons[0]}</span>
                  </dd>
                </div>
              </dl>
              <p className="mt-5 text-ink-2">
                Fixed rules in code overruled the model here. <Synthetic /> The part and both sheets were written for this demo.
              </p>
              <a href={`/demo?case=${conflict.slug}`} className="btn mt-6">
                Open this case <Icon name="arrow" />
              </a>
            </div>
          </div>
        </section>

        <Section
          id="results"
          title="Strong on nuts, weak on screws"
          lead="The numbers come straight from the saved test reports, the bad ones included."
        >
          <Results />
        </Section>

        <Section
          id="inside"
          title="Under the hood"
          lead="Eight steps and one database. Choose a part to see what it does and why it was built that way."
        >
          <Architecture />
        </Section>

        <Section id="limits" title="What it cannot do" lead="Read this before you trust a green tick.">
          <ul className="grid gap-x-16 text-base md:grid-cols-2">
            {LIMITS.map(([title, text]) => (
              <li key={title} className="border-t py-5">
                <h3 className="font-semibold">{title}</h3>
                <p className="mt-1 text-ink-2">{text}</p>
              </li>
            ))}
          </ul>
          <a className="link mt-4 inline-flex min-h-11 items-center gap-1.5" href={`${REPO}/blob/main/docs/LIMITS.md`} target="_blank" rel="noreferrer">
            All known limits <Icon name="out" className="size-3.5" />
          </a>
        </Section>
        {STATIC && (
          <Section
            id="run"
            title="Run the full app yourself"
            lead="This site only replays recordings. It has no server, no sign-in and no upload."
          >
            <p className="max-w-[64ch] text-base">
              The full app checks your own photos, runs the language model live and keeps the audit log. It runs on your own computer, with
              Docker, Python, Node and Ollama, and needs about 15 GB of disk space.
            </p>
            <a href={SETUP} className="btn mt-5" target="_blank" rel="noreferrer">
              Read the setup steps <Icon name="out" />
            </a>
          </Section>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
