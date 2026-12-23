/* One family: 16 unit grid, 1.5 stroke, square joins. */
const PATHS = {
  check: "M3 8.5 6.5 12 13 4.5",
  warn: "M8 2 14.5 13.5H1.5ZM8 6.5v3.2M8 11.4v.6",
  cross: "M4 4l8 8M12 4l-8 8",
  clock: "M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2ZM8 4.8V8l2.4 1.6",
  person: "M8 8a2.8 2.8 0 1 0 0-5.6A2.8 2.8 0 0 0 8 8ZM2.8 14c.4-2.7 2.5-4 5.2-4s4.8 1.3 5.2 4",
  rework: "M13 8a5 5 0 1 1-1.6-3.7M13.2 2v3h-3",
  arrow: "M2.5 8h11M9 3.5 13.5 8 9 12.5",
  out: "M6 3H3v10h10v-3M9 2.5h4.5V7M13 3 7.5 8.5",
  play: "M4.5 2.8 13 8l-8.5 5.2Z",
  pause: "M5 3v10M11 3v10",
  skip: "M3 3l7 5-7 5ZM12.5 3v10",
  restart: "M3 8a5 5 0 1 0 1.6-3.7M2.8 2v3h3",
  search: "M7 2.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9ZM10.4 10.4 14 14",
  sun: "M8 5.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6ZM8 1v1.6M8 13.4V15M1 8h1.6M13.4 8H15M3 3l1.2 1.2M11.8 11.8 13 13M3 13l1.2-1.2M11.8 4.2 13 3",
  moon: "M13.5 9.6A6 6 0 0 1 6.4 2.5a6 6 0 1 0 7.1 7.1Z",
  menu: "M2 4.5h12M2 8h12M2 11.5h12",
  print: "M4.5 6V2h7v4M4.5 11.5H2.2V6h11.6v5.5h-2.3M4.5 9.5h7V14h-7Z",
  link: "M6.8 9.2a2.6 2.6 0 0 0 3.7 0l2.3-2.3a2.6 2.6 0 0 0-3.7-3.7L8 4.3M9.2 6.8a2.6 2.6 0 0 0-3.7 0L3.2 9.1a2.6 2.6 0 0 0 3.7 3.7L8 11.7",
  chevron: "M4 6l4 4 4-4",
  upload: "M8 11V2.8M4.5 6 8 2.5 11.5 6M2.5 10.5v3h11v-3",
  offline: "M2 2l12 12M4.6 8.6A5 5 0 0 1 6.4 7.5M8.8 7.3a5 5 0 0 1 2.6 1.3M2.2 6.2A8.4 8.4 0 0 1 4.4 4.7M6.6 4a8.4 8.4 0 0 1 7.2 2.2M8 12v.6",
  drag: "M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5",
} as const;

export type IconName = keyof typeof PATHS;

export const Icon = ({ name, className = "size-4" }: { name: IconName; className?: string }) => (
  <svg
    viewBox="0 0 16 16"
    className={`shrink-0 ${className}`}
    fill={name === "play" ? "currentColor" : "none"}
    stroke="currentColor"
    strokeWidth="1.5"
    aria-hidden
  >
    <path d={PATHS[name]} />
  </svg>
);

/** The mark: a lobed nut seen from above, with the line that joins a claim to its source. */
export const Mark = ({ className = "size-6" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
    <path d="M10.5 2.6 17 5.2 21.2 10 19 16.6 14.4 21 7.6 19.4 3 14.6 4.6 7.6Z" />
    <circle cx="12" cy="12" r="3.6" />
    <path d="M12 12h11.4" stroke="var(--accent)" strokeWidth="2.2" />
  </svg>
);
