import results from "virtual:results";
import { REPO } from "./data";

const points = (v: number) => v.toFixed(3);
const pct = (v: number) => `${(v * 100).toFixed(v === 1 ? 0 : 1)}%`;

/** One measure on a line from 0 to 1. This project above the line, the comparisons below it. */
function Line({ name, note, ours, others }: { name: string; note: string; ours: number; others: [string, number][] }) {
  const side = (v: number) => (v > 0.8 ? "-translate-x-full" : v < 0.2 ? "" : "-translate-x-1/2");
  return (
    <div className="grid gap-x-10 gap-y-1 border-b py-5 md:grid-cols-[220px_1fr]">
      <div>
        <h4 className="text-base font-semibold">{name}</h4>
        <p className="text-ink-2">{note}</p>
      </div>
      <div className="relative h-24 md:h-20" role="img" aria-label={`${name}: AeroTrace ${points(ours)}, ${others.map(([n, v]) => `${n} ${points(v)}`).join(", ")}`}>
        <span className="absolute inset-x-0 top-10 border-t border-rule-strong" />
        <span className={`absolute top-1 text-sm font-semibold whitespace-nowrap text-accent ${side(ours)}`} style={{ left: `${ours * 100}%` }}>
          AeroTrace <span className="num">{points(ours)}</span>
        </span>
        <span className="absolute top-8 h-4 w-1.5 -translate-x-1/2 bg-accent" style={{ left: `${ours * 100}%` }} />
        {others.map(([label, v], i) => (
          <span key={label}>
            <span className="absolute top-10 h-2.5 w-px bg-ink-2" style={{ left: `${v * 100}%` }} />
            <span className={`absolute ${i ? "top-[70px] md:top-13" : "top-13"} text-xs whitespace-nowrap text-ink-2 ${side(v)}`} style={{ left: `${v * 100}%` }}>
              {label} <span className="num">{points(v)}</span>
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

export function Results() {
  const { nut, screw, agent } = results;
  const [falseAlarms, good] = screw.falseAlarms.split("/");
  const [missed, defective] = screw.missed.split("/");
  const systems: [string, number, string][] = [
    ["Agent with claim checker and rules", agent.full, "what the app runs"],
    ["The same rules in code, no language model", agent.rules, "the baseline to beat"],
    ["Agent without checker and rules", agent.noChecker, ""],
    ["One prompt, no tools", agent.prompt, ""],
    ["Always ask a person", agent.escalate, "no model at all"],
  ];
  return (
    <div className="space-y-16">
      <div>
        <h3 className="title">Finding defects</h3>
        <p className="mt-1 max-w-[68ch] text-ink-2">
          Chance that a defective part scores higher than a good one (AUROC). 0.5 is guessing, 1.0 is perfect. Measured once on
          photos kept apart until the end.
        </p>
        <div className="mt-2">
          <Line
            name="Metal nuts"
            note={`${nut.good} good, ${nut.defective} defective`}
            ours={nut.ours}
            others={[
              ["anomalib", nut.library],
              ["Plain image difference", nut.simple],
            ]}
          />
          <Line
            name="Screws"
            note={`${screw.good} good, ${screw.defective} defective`}
            ours={screw.ours}
            others={[
              ["anomalib", screw.library],
              ["Plain image difference", screw.simple],
            ]}
          />
        </div>
        <p className="mt-5 max-w-[68ch] text-base">
          On screws the established library anomalib is clearly better. AeroTrace let{" "}
          <strong className="font-semibold">
            {missed} of {defective} defective screws pass
          </strong>{" "}
          and flagged {falseAlarms} of {good} good ones, although the limit was set for {Math.round(screw.target * 100)}% false alarms.
        </p>
      </div>
      <div>
        <h3 className="title">Choosing the right action</h3>
        <p className="mt-1 max-w-[68ch] text-ink-2">
          {agent.cases} test cases. Expected answers were written for this project; {agent.reviewed === 0 ? "none have" : `${agent.reviewed} have`} been checked by an inspector.
        </p>
        <ul className="mt-4">
          {systems.map(([name, value, note], i) => (
            <li key={name} className="grid items-center gap-x-10 gap-y-1.5 border-b py-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <span>
                <span className="font-medium">{name}</span> {note && <span className="text-ink-2">{note}</span>}
              </span>
              <span className="flex items-center gap-3">
                <span className="h-3 flex-1 bg-sunk">
                  <span className={`block h-3 ${i === 0 ? "bg-accent" : "bg-(--c2)"}`} style={{ width: `${value * 100}%` }} />
                </span>
                <span className="num w-14 text-right">{pct(value)}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-5 max-w-[68ch] text-base">
          The perfect score comes from <strong className="font-semibold">rules written in code, not from the language model</strong>.
          The same rules reach it without any model. What the model adds is the search, and a draft with sources. Even there, a
          separate check doubted {pct(agent.unsupported)} of its final claims.
        </p>
        <p className="mt-4">
          <a className="link inline-flex min-h-11 items-center" href={`${REPO}/blob/main/docs/EVALUATION.md`} target="_blank" rel="noreferrer">
            Read the full evaluation: method, intervals and every table
          </a>
        </p>
      </div>
    </div>
  );
}
