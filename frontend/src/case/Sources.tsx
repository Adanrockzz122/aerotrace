import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Claim, Evidence, PassageData, Report, Run } from "../api";
import { calm, More, useMedia, useSwap } from "../ui/controls";
import { Icon } from "../ui/icons";
import { Synthetic } from "../ui/status";

const KIND: Record<Evidence["kind"], string> = {
  finding: "Result of the photo check",
  measurement: "Measured on the photo",
  part: "Part record",
  case: "Past case",
  standard: "Public handbook",
};

const wordsOf = (text: string) => new Set(text.toLowerCase().match(/[a-z]{3,}|\d+(?:\.\d+)?/g) ?? []);

/** Splits a source into sentences and finds the one that shares most words with the claim. */
export function closest(source: string, claim: string): [string, string, string] {
  const parts = source.match(/.+?(?:\.(?=\s)|$)\s*/gs) ?? [source];
  const wanted = wordsOf(claim);
  const score = (part: string) => {
    const words = wordsOf(part);
    let shared = 0;
    for (const w of words) if (wanted.has(w)) shared += /\d/.test(w) ? 3 : 1;
    return shared / Math.sqrt(words.size + 4);
  };
  const best = parts.reduce((a, b, i) => (score(b) > score(parts[a]) ? i : a), 0);
  return [parts.slice(0, best).join(""), parts[best].trimEnd(), ` ${parts.slice(best + 1).join("")}`];
}

const Marked = ({ children }: { children: ReactNode }) => (
  <mark className="bg-accent-wash box-decoration-clone px-0.5 text-ink underline decoration-accent decoration-2 underline-offset-4">
    {children}
  </mark>
);

export function SourceText({ source, claim }: { source: Evidence; claim?: string }) {
  if (!claim) return <p>{source.text}</p>;
  const [before, match, after] = closest(source.text, claim);
  return (
    <p>
      {before}
      <Marked>{match}</Marked>
      {after}
    </p>
  );
}

/** A handbook passage with the text around it, and a link to the publication. */
export const Passage = ({ data }: { data: PassageData }) => (
  <div className="space-y-3">
    <p className="text-ink-2">
      {data.edition}. {data.section.replaceAll(" > ", ", ")}. PDF page {data.page_start}
      {data.page_end !== data.page_start && ` to ${data.page_end}`}.
    </p>
    <div className="max-h-96 space-y-3 overflow-y-auto pr-2" role="region" aria-label="Passage and the text around it" tabIndex={0}>
      {data.previous && <p className="text-ink-2">{data.previous}</p>}
      <p>
        <mark className="bg-accent-wash text-ink">{data.text}</mark>
      </p>
      {data.next && <p className="text-ink-2">{data.next}</p>}
    </div>
    <a className="link inline-flex min-h-11 items-center gap-1.5" href={data.url} target="_blank" rel="noreferrer">
      Open the official publication <Icon name="out" />
    </a>
  </div>
);

/** The line from a claim to its source. Follows both ends when the page scrolls or changes size. */
function Tether({ from, to, area, track }: { from: string; to: string; area: React.RefObject<HTMLElement | null>; track: string }) {
  const path = useRef<SVGPathElement>(null);
  const [drawn, setDrawn] = useState("");
  useLayoutEffect(() => {
    const box = area.current!;
    const place = () => {
      const a = box.querySelector(from)?.getBoundingClientRect();
      const b = box.querySelector(to)?.getBoundingClientRect();
      if (!a || !b || !path.current) return;
      const o = box.getBoundingClientRect();
      const y1 = a.top + a.height / 2 - o.top;
      const x1 = a.right - o.left;
      const x2 = b.left - o.left;
      const y2 = Math.min(b.bottom - 16, Math.max(b.top + 28, a.top + a.height / 2)) - o.top;
      const mid = x2 - 20;
      path.current.setAttribute("d", `M${x1} ${y1}H${mid}V${y2}H${x2}`);
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(box);
    window.addEventListener("scroll", place, { passive: true });
    return () => {
      watch.disconnect();
      window.removeEventListener("scroll", place);
    };
  });
  useEffect(() => setDrawn(track), [track]);
  useEffect(() => {
    if (!drawn || calm()) return;
    const line = path.current!;
    line.animate(
      [
        { strokeDasharray: "1", strokeDashoffset: 1 },
        { strokeDasharray: "1", strokeDashoffset: 0 },
      ],
      { duration: 360, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" },
    );
  }, [drawn]);
  return (
    <svg className="pointer-events-none absolute inset-0 z-10 size-full overflow-visible" aria-hidden>
      <path ref={path} pathLength={1} fill="none" stroke="var(--accent)" strokeWidth="2" />
    </svg>
  );
}

interface Line {
  key: string;
  claim: Claim;
}

/**
 * Claims on the left, the source of the chosen claim on the right, and a line between them.
 * On a narrow screen the source opens directly under its claim.
 */
export function ClaimSources({
  groups,
  sources,
  passage,
  start,
}: {
  groups: { title: string; lines: Line[] }[];
  sources: Evidence[];
  passage: (chunk: string) => ReactNode;
  start?: { key: string; id: string };
}) {
  const wide = useMedia("(min-width: 900px)");
  const area = useRef<HTMLDivElement>(null);
  const byId = new Map(sources.map((s) => [s.id, s]));
  const first = groups.flatMap((g) => g.lines).find((l) => l.claim.citations.some((id) => byId.has(id)));
  const [picked, setPicked] = useState(start ?? (first ? { key: first.key, id: first.claim.citations[0] } : null));
  const swap = useSwap(picked);
  const line = groups.flatMap((g) => g.lines).find((l) => l.key === picked?.key);
  const source = picked ? byId.get(picked.id) : undefined;

  const card = source && (
    <div
      key={`${picked!.key}-${source.id}`}
      data-source
      id="source-panel"
      role="region"
      aria-live="polite"
      aria-label={`Source ${source.id}`}
      className={`${swap} border-l-2 border-accent bg-sheet p-4 sm:p-5`}
    >
      <p className="mb-1 flex flex-wrap items-center gap-2 text-ink-2">
        <span className="cite border-accent bg-accent text-accent-ink!">{source.id}</span>
        {KIND[source.kind]}
        {source.source.synthetic && <Synthetic />}
      </p>
      <h3 className="mb-2 text-base leading-snug font-semibold">{source.title}</h3>
      {source.quarantined ? (
        <p className="text-stop">The original text contained instructions aimed at software. The agent never saw it.</p>
      ) : source.source.chunk_id ? (
        passage(source.source.chunk_id)
      ) : (
        <>
          <SourceText source={source} claim={line?.claim.text} />
          {line && <p className="mt-3 text-xs text-ink-2">Underlined: the sentence closest in wording to the claim.</p>}
        </>
      )}
    </div>
  );

  return (
    <div ref={area} className="relative grid items-start gap-x-14 min-[900px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-6">
        {groups
          .filter((g) => g.lines.length)
          .map((group) => (
            <section key={group.title}>
              <h3 className="mb-1 text-ink-2">{group.title}</h3>
              <ul>
                {group.lines.map(({ key, claim }) => {
                  const on = picked?.key === key;
                  return (
                    <li key={key}>
                      <div
                        data-claim={on ? "" : undefined}
                        className={`group/claim relative -mx-3 px-3 py-2 transition-colors duration-100 ${on ? "bg-accent-wash" : claim.citations.length ? "hover:bg-sunk" : ""}`}
                        onClick={(e) => {
                          // The whole sentence is a target. The keys inside are the real buttons.
                          if (!(e.target as HTMLElement).closest("button") && claim.citations.length && !getSelection()?.toString())
                            setPicked({ key, id: claim.citations[0] });
                        }}
                      >
                        <span className={claim.citations.length ? "cursor-pointer" : ""}>{claim.text}</span>{" "}
                        <span className="inline-flex flex-wrap gap-1.5 align-middle">
                          {claim.citations.map((id) => {
                            const found = byId.get(id);
                            if (!found)
                              return (
                                <span key={id} className="num text-xs text-stop">
                                  {id} missing
                                </span>
                              );
                            const open = on && picked?.id === id;
                            return (
                              <button
                                key={id}
                                type="button"
                                aria-expanded={open}
                                aria-controls={open ? "source-panel" : undefined}
                                aria-label={`Source ${id}: ${found.title}`}
                                onClick={() => setPicked(open && !wide ? null : { key, id })}
                                className={`cite relative transition-colors duration-100 after:absolute after:-inset-x-1 after:-inset-y-2.5 hover:bg-accent hover:text-accent-ink ${open ? "bg-accent text-accent-ink!" : "bg-sheet"}`}
                              >
                                {id}
                              </button>
                            );
                          })}
                        </span>
                      </div>
                      {on && !wide && card}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
      </div>
      {wide && (
        <div className="sticky top-6 min-w-0 pt-7">
          {card ?? <p className="text-ink-2">Choose a claim to see its source here.</p>}
        </div>
      )}
      {wide && card && picked && (
        <Tether area={area} from="[data-claim]" to="[data-source]" track={`${picked.key}-${picked.id}`} />
      )}
    </div>
  );
}

/** A saved report as groups of claims. `hideAction` keeps the reason for the suggestion back. */
export function reportGroups(report: Report, hideAction = false) {
  const lines = (name: string, claims: Claim[]) => claims.map((claim, i) => ({ key: `${name}-${i}`, claim }));
  return [
    { title: "Finding", lines: lines("finding", [report.finding]) },
    { title: "Why this action", lines: hideAction ? [] : lines("reason", [report.action_reason]) },
    { title: "Evidence", lines: lines("evidence", report.evidence) },
    { title: "Possible causes", lines: lines("cause", report.possible_causes) },
  ];
}

/** The parts of a report around the claims: what is unknown, what was removed, what was read but not cited. */
export function ReportNotes({
  report,
  verification,
  passage,
}: {
  report: Report;
  verification: Run["verification"];
  passage: (chunk: string) => ReactNode;
}) {
  const removed = verification?.claims.filter((c) => !c.supported) ?? [];
  const cited = new Set(
    [report.finding, report.action_reason, ...report.evidence, ...report.possible_causes].flatMap((c) => c.citations),
  );
  const unused = report.citations.filter((c) => !cited.has(c.id));
  return (
    <div className="divide-y border-y">
      {report.unknowns.length > 0 && (
        <More title={`Not known (${report.unknowns.length})`} open>
          <ul className="space-y-1 pl-6">
            {report.unknowns.map((u) => (
              <li key={u}>{u}</li>
            ))}
          </ul>
        </More>
      )}
      {removed.length > 0 && (
        <More title={`${removed.length} ${removed.length === 1 ? "claim" : "claims"} removed by the claim checker`}>
          <ul className="space-y-1 pl-6 text-ink-2">
            {removed.map((c) => (
              <li key={c.field}>
                <s>{c.text}</s> This {c.problem}.
              </li>
            ))}
          </ul>
        </More>
      )}
      {unused.length > 0 && (
        <More title={`${unused.length} ${unused.length === 1 ? "source" : "sources"} read but not cited`}>
          <div className="divide-y pl-6">
            {unused.map((s) => (
              <More
                key={s.id}
                title={
                  <span className="flex flex-wrap items-center gap-2 text-left font-normal">
                    <span className="num text-accent">{s.id}</span> {s.title} {s.source.synthetic && <Synthetic />}
                  </span>
                }
              >
                <div className="pl-6">
                  {s.source.chunk_id ? <Lazy>{() => passage(s.source.chunk_id!)}</Lazy> : <SourceText source={s} />}
                </div>
              </More>
            ))}
          </div>
        </More>
      )}
    </div>
  );
}

/** Renders its content only once the surrounding details element is open. */
function Lazy({ children }: { children: () => ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const details = ref.current?.closest("details");
    const check = () => details?.open && setSeen(true);
    check();
    details?.addEventListener("toggle", check);
    return () => details?.removeEventListener("toggle", check);
  }, []);
  return <div ref={ref}>{seen && children()}</div>;
}
