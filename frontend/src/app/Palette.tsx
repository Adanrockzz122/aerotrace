import { useQuery } from "@tanstack/react-query";
import { type KeyboardEvent, type ReactNode, useDeferredValue, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { api, type Summary, when } from "../api";
import { Pop } from "../ui/controls";
import { Icon, type IconName } from "../ui/icons";
import { routeText, statusText } from "../ui/status";

export interface Command {
  id: string;
  label: string;
  note?: string;
  icon: IconName;
  keys?: string;
  run: () => void;
}

/** Ctrl+K: type a page, an action or a part number. */
export function Palette({ open, onClose, commands }: { open: boolean; onClose: () => void; commands: Command[] }) {
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const [at, setAt] = useState(0);
  const q = useDeferredValue(text.trim());
  const list = useRef<HTMLUListElement>(null);
  const found = useQuery({
    queryKey: ["cases", "palette", q],
    queryFn: () => api<{ items: Summary[] }>(`/inspections?size=6&q=${encodeURIComponent(q)}`),
    enabled: open && q.length > 1,
    staleTime: 10_000,
  });
  useEffect(() => {
    if (open) setText("");
  }, [open]);
  useEffect(() => setAt(0), [text]);

  // Commands follow each key at once, so that typing fast and pressing Enter never runs an older match.
  const words = text.trim().toLowerCase().split(/\s+/);
  const matches: Command[] = [
    ...commands.filter((c) => words.every((w) => c.label.toLowerCase().includes(w))),
    ...(q.length > 1 && q === text.trim() ? (found.data?.items ?? []) : []).map((c) => ({
      id: c.id,
      label: c.part_number,
      note: `${c.route ? routeText(c.route) : "Not analysed"}, ${statusText(c.status).toLowerCase()}, ${when(c.created_at)}`,
      icon: "search" as const,
      run: () => navigate(`/cases/${c.id}`),
    })),
  ];
  const pick = (command: Command | undefined) => {
    if (!command) return;
    onClose();
    command.run();
  };
  const onKey = (event: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step) {
      event.preventDefault();
      const next = (at + step + matches.length) % Math.max(1, matches.length);
      setAt(next);
      list.current?.children[next]?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter") {
      event.preventDefault();
      pick(matches[at]);
    }
  };
  return (
    <Pop open={open} onClose={onClose} label="Search and commands" className="mt-[12vh] w-[min(600px,calc(100vw-32px))]">
      <div className="flex items-center gap-3 border-b px-4">
        <Icon name="search" className="size-5 text-ink-2" />
        <input
          autoFocus
          role="combobox"
          aria-expanded
          aria-controls="palette-list"
          aria-activedescendant={matches[at] ? `palette-${matches[at].id}` : undefined}
          aria-label="Search cases and commands"
          placeholder="Part number, page or action"
          className="min-h-14 w-full bg-transparent text-base outline-none placeholder:text-ink-2"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
        />
        <Keys keys="Esc" />
      </div>
      <ul ref={list} id="palette-list" role="listbox" aria-label="Results" className="max-h-[50vh] overflow-y-auto py-2">
        {matches.map((c, i) => (
          <li
            key={c.id}
            id={`palette-${c.id}`}
            role="option"
            aria-selected={i === at}
            onPointerMove={() => setAt(i)}
            onClick={() => pick(c)}
            className="flex min-h-11 cursor-pointer items-center gap-3 px-4 py-1.5 aria-selected:bg-accent-wash"
          >
            <Icon name={c.icon} className="size-4 text-ink-2" />
            <span className="min-w-0 flex-1">
              {c.label}
              {c.note && <span className="block text-xs text-ink-2">{c.note}</span>}
            </span>
            {c.keys && <Keys keys={c.keys} />}
          </li>
        ))}
      </ul>
      {matches.length === 0 && (
        <p className="px-4 pb-6 text-ink-2">{found.isFetching ? "Searching" : "Nothing matches. Try a part number such as MN-1042."}</p>
      )}
    </Pop>
  );
}

export const Keys = ({ keys }: { keys: string }) => (
  <span className="flex gap-1 max-sm:hidden">
    {keys.split(" ").map((k, i) => (
      <kbd key={i} className="code flex h-6 min-w-6 items-center justify-center border border-rule-strong px-1.5 text-xs text-ink-2">
        {k}
      </kbd>
    ))}
  </span>
);

export function Shortcuts({ open, onClose, commands }: { open: boolean; onClose: () => void; commands: Command[] }) {
  const rows: [ReactNode, string][] = [
    ["Search cases and commands", "Ctrl K"],
    ["This list", "?"],
    ...commands.filter((c) => c.keys).map((c): [string, string] => [c.label, c.keys!]),
  ];
  return (
    <Pop open={open} onClose={onClose} label="Keyboard shortcuts" className="w-[min(440px,calc(100vw-32px))] p-6">
      <h2 className="title mb-3">Keyboard shortcuts</h2>
      <dl className="divide-y">
        {rows.map(([name, keys]) => (
          <div key={keys} className="flex min-h-11 items-center justify-between gap-4">
            <dt>{name}</dt>
            <dd>
              <Keys keys={keys} />
              <span className="sr-only sm:hidden">{keys}</span>
            </dd>
          </div>
        ))}
      </dl>
      <button type="button" className="btn mt-4 w-full" onClick={onClose}>
        Close
      </button>
    </Pop>
  );
}
