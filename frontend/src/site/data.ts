import type { Action, Evidence, Finding, Outline, PassageData, Route, Run } from "../api";
import type { StepEvent } from "../case/Steps";

export interface DemoCase {
  slug: string;
  label: string;
  part: {
    part_number: string;
    name: string;
    category: string;
    material: string;
    description: string;
    limits: { defect_type: string; rule: string; max_area_percent: number | null }[];
  };
  route: Route;
  finding: Finding;
  outline: Outline | null;
  suggested_action: Action;
  run: (Pick<Run, "model" | "prompt_version" | "report" | "verification" | "usage"> & { finished_at: string; events: StepEvent[] }) | null;
  step_ms: number[];
}
export type HomeCase = Omit<DemoCase, "run"> & {
  read: Evidence["kind"][];
  seconds: number;
  run: Omit<NonNullable<DemoCase["run"]>, "events">;
};
export interface DemoData {
  calibration: Record<string, number[]>;
  passages: Record<string, PassageData>;
  cases: DemoCase[];
}

export const photo = (slug: string) => ({
  src: `/cases/${slug}.webp`,
  srcSet: `/cases/${slug}-small.webp 400w, /cases/${slug}.webp 700w`,
  heat: `/cases/${slug}-heat.webp`,
});
export const REPO = "https://github.com/Adanrockzz122/aerotrace";
/** How to run the full app, in the README. */
export const SETUP = `${REPO}#quick-start`;
/** The static site has no server, so it leaves out every link into the app. */
export const STATIC = import.meta.env.MODE === "static";
