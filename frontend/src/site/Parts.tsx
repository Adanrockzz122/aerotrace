import { useState } from "react";
import { useMedia, useSwap } from "../ui/controls";
import { Icon } from "../ui/icons";
import { REPO } from "./data";

interface Part {
  id: string;
  name: string;
  short: string;
  what: string;
  why: string;
  code: string;
  record?: [string, string];
}
const PARTS: Part[] = [
  {
    id: "check",
    name: "Photo check",
    short: "Is it usable?",
    what: "Measures focus, light and how far the photo is from the reference photos. An unusable photo goes to a person with the reason, and is never scored.",
    why: "A detector gives a score to any image, also to a blurred one or a photo of something else. That score would mean nothing.",
    code: "src/aerotrace/vision/quality.py",
  },
  {
    id: "detector",
    name: "Detector",
    short: "What looks different?",
    what: "Compares small patches of the photo with a memory of patches from good parts (PatchCore on a DINOv2 network) and marks the strange ones.",
    why: "Good parts are easy to photograph, defects are rare and varied. This learns from good parts alone and runs on a normal processor.",
    code: "src/aerotrace/vision/patchcore.py",
    record: ["Decision 2", "0002-own-patchcore-on-dinov2.md"],
  },
  {
    id: "gate",
    name: "Confidence gate",
    short: "Unusual enough?",
    what: "Ranks the score among good photos the detector has never seen, and flags the part when it is rare enough (split conformal prediction).",
    why: "A raw score has no unit. A rank among good parts can be set to a false-alarm rate, and tested. On screws the test showed that it does not hold for photos from another source.",
    code: "src/aerotrace/uncertainty/conformal.py",
    record: ["Decision 3", "0003-split-conformal-routing.md"],
  },
  {
    id: "agent",
    name: "Agent",
    short: "What is known?",
    what: "A small language model plans which tools to call: part record, measurements, past cases and handbook search. Then it drafts a report with a source for each claim.",
    why: "It runs locally, so photos and records stay on the computer. It can only read. It has no tool that changes anything.",
    code: "src/aerotrace/agent/graph.py",
    record: ["Decision 1", "0001-modular-monolith-and-stack.md"],
  },
  {
    id: "search",
    name: "Document search",
    short: "Where is it written?",
    what: "Looks through four public FAA and NASA handbooks by keyword and by meaning, then sorts the best passages again.",
    why: "Keywords find part names and codes, meaning finds other wordings. Both together were compared with each alone.",
    code: "src/aerotrace/retrieval/search.py",
    record: ["Decision 4", "0004-hybrid-search-with-reranking.md"],
  },
  {
    id: "verifier",
    name: "Claim checker",
    short: "Does the source say so?",
    what: "A second, smaller model reads each claim next to the source it cites. Claims without support are sent back once, then removed.",
    why: "Language models write convincing sentences that their source does not support. This catches many of them, not all.",
    code: "src/aerotrace/agent/verifier.py",
    record: ["Decision 5", "0005-verifier-and-safety-rules.md"],
  },
  {
    id: "rules",
    name: "Safety rules",
    short: "Must a person look?",
    what: "Plain code that forces a case to a person when rules disagree, evidence is missing, the defect type is unknown or past cases contradict the rule.",
    why: "The most important behaviour should not depend on a language model. These rules decide more of the measured result than the model does.",
    code: "src/aerotrace/agent/graph.py",
    record: ["Decision 5", "0005-verifier-and-safety-rules.md"],
  },
  {
    id: "person",
    name: "Person",
    short: "Decides",
    what: "Accepts, sends to rework, rejects or escalates. Going against the suggestion needs a reason.",
    why: "The system is an assistant with measured mistakes. Responsibility stays with a named person.",
    code: "frontend/src/pages/Case.tsx",
  },
  {
    id: "store",
    name: "PostgreSQL",
    short: "Cases, passages, vectors, job queue and the audit chain in one database",
    what: "Holds everything, including the waiting jobs and the text vectors. Each audit entry contains a fingerprint of the one before it, so a changed entry shows.",
    why: "One database to run, back up and understand. A separate queue and vector store would add work without need at this size.",
    code: "src/aerotrace/db.py",
    record: ["Decision 7", "0007-postgres-queue-and-mcp-in-process.md"],
  },
];

const cell =
  "relative flex min-h-[76px] w-full flex-col justify-center border bg-sheet px-4 py-2.5 text-left transition-colors duration-100 hover:border-ink aria-pressed:border-accent aria-pressed:bg-accent-wash aria-pressed:shadow-[inset_0_0_0_1px_var(--accent)]";

/** How the parts connect. Choosing one explains it and links to its code. */
export function Architecture() {
  const [id, setId] = useState("rules");
  const part = PARTS.find((p) => p.id === id)!;
  const swap = useSwap(id);
  const flow = PARTS.slice(0, 8);
  const wide = useMedia("(min-width: 1024px)");
  const detail = (
    <div id="part" aria-live="polite" className="max-lg:mt-4">
      <div key={id} className={`${swap} border-l-2 border-accent pl-5 text-base`}>
        <h3 className="title">{part.name}</h3>
        <p className="mt-3">{part.what}</p>
        <h4 className="mt-4 text-ink-2">Why this way</h4>
        <p>{part.why}</p>
        <p className="mt-4 flex flex-wrap gap-x-6">
          <a className="link inline-flex min-h-11 items-center gap-1.5" href={`${REPO}/blob/main/${part.code}`} target="_blank" rel="noreferrer">
            Code <Icon name="out" className="size-3.5" />
          </a>
          {part.record && (
            <a className="link inline-flex min-h-11 items-center gap-1.5" href={`${REPO}/blob/main/docs/adr/${part.record[1]}`} target="_blank" rel="noreferrer">
              {part.record[0]} <Icon name="out" className="size-3.5" />
            </a>
          )}
        </p>
      </div>
    </div>
  );
  return (
    <div className="grid items-start gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
      <div>
        <ol className="grid gap-x-8 gap-y-6 lg:grid-cols-2">
          {flow.map((p, i) => (
            <li key={p.id} className="relative">
              <button type="button" className={cell} aria-pressed={id === p.id} aria-controls="part" onClick={() => setId(p.id)}>
                <span className="font-semibold">{p.name}</span>
                <span className="text-ink-2">{p.short}</span>
              </button>
              {!wide && id === p.id && detail}
              {i < flow.length - 1 && (
                <>
                  {/* Down on a phone. Across, then down and back, on wider screens. */}
                  <span className="absolute top-full left-6 h-6 border-l border-rule-strong lg:hidden" aria-hidden />
                  {i % 2 === 0 ? (
                    <span className="absolute top-1/2 left-full hidden w-8 border-t border-rule-strong lg:block" aria-hidden />
                  ) : (
                    <span
                      className="absolute top-full left-1/2 hidden h-6 w-[calc(100%+2rem)] -translate-x-full lg:block"
                      aria-hidden
                    >
                      <span className="absolute top-0 right-0 h-3 border-r border-rule-strong" />
                      <span className="absolute inset-x-0 top-3 border-t border-rule-strong" />
                      <span className="absolute top-3 left-0 h-3 border-l border-rule-strong" />
                    </span>
                  )}
                </>
              )}
            </li>
          ))}
        </ol>
        <div className="mt-6 border-t border-dashed border-rule-strong pt-6">
          <button type="button" className={cell} aria-pressed={id === "store"} aria-controls="part" onClick={() => setId("store")}>
            <span className="font-semibold">{PARTS[8].name}</span>
            <span className="text-ink-2">{PARTS[8].short}</span>
          </button>
          {!wide && id === "store" && detail}
        </div>
      </div>
      <div className="hidden lg:sticky lg:top-8 lg:block">{wide && detail}</div>
    </div>
  );
}
