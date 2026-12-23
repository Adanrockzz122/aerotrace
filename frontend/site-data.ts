import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Connect, Plugin } from "vite";

/* Gives the public pages their numbers. Every figure is read from ../reports when the site is built. */

const read = (path: string) => JSON.parse(readFileSync(resolve(import.meta.dirname, path), "utf8"));
const REPORTS = "../reports";

function results() {
  const vision = read(`${REPORTS}/vision_test.json`);
  const agent = read(`${REPORTS}/agent_eval.json`);
  const find = (methods: Record<string, { image_auroc: number }>, start: string) => {
    const name = Object.keys(methods).find((n) => n.startsWith(start));
    if (!name) throw new Error(`vision_test.json has no method called ${start}`);
    return methods[name].image_auroc;
  };
  const category = (name: string) => {
    const c = vision.categories[name];
    const row = c.conformal.find((r: { target_false_alarm_rate: number }) => r.target_false_alarm_rate === 0.05);
    const method = Object.values(c.methods as Record<string, { good_images: number; defective_images: number }>)[0];
    return {
      ours: find(c.methods, "AeroTrace"),
      library: find(c.methods, "anomalib"),
      simple: find(c.methods, "mean image"),
      good: method.good_images,
      defective: method.defective_images,
      falseAlarms: row.false_alarms as string,
      missed: row.missed_defects as string,
      target: row.target_false_alarm_rate as number,
      typeCorrect: c.defect_type.correct as number,
    };
  };
  const systems = agent.systems as Record<string, { mean: Record<string, number> }>;
  const action = (key: string) => systems[key].mean.action_correct;
  return {
    nut: category("metal_nut"),
    screw: category("screw"),
    agent: {
      cases: agent.cases as number,
      runs: agent.runs_per_case as number,
      reviewed: agent.human_reviewed_cases as number,
      full: action("agent_verifier"),
      rules: action("rules_only"),
      noChecker: action("agent"),
      prompt: action("prompt"),
      escalate: action("always_escalate"),
      medianSeconds: systems.agent_verifier.mean.latency_s_p50,
      unsupported: systems.agent_verifier.mean.unsupported_claims,
    },
  };
}
export type Results = ReturnType<typeof results>;

/** The two cases of the homepage, without the parts it does not show. */
function home() {
  const all = read("src/data/cases.json");
  const pick = (slug: string) => {
    const found = all.cases.find((c: { slug: string }) => c.slug === slug);
    const { events, ...run } = found.run;
    const report = run.report;
    const claims = [report.finding, report.action_reason, ...report.evidence, ...report.possible_causes];
    const cited = new Set(claims.flatMap((c: { citations: string[] }) => c.citations));
    const read = report.citations.map((c: { kind: string }) => c.kind);
    return {
      ...found,
      read,
      seconds: found.step_ms.at(-1) / 1000,
      run: { ...run, report: { ...report, citations: report.citations.filter((c: { id: string }) => cited.has(c.id)) } },
    };
  };
  return { calibration: all.calibration.metal_nut, main: pick("scratched-nut"), conflict: pick("two-rules") };
}

export function siteData(): Plugin {
  const modules: Record<string, () => unknown> = { "virtual:results": results, "virtual:home": home };
  return {
    name: "site-data",
    resolveId: (id) => (id in modules ? `\0${id}` : undefined),
    load: (id) => (id.startsWith("\0virtual:") ? `export default ${JSON.stringify(modules[id.slice(1)]())}` : undefined),
  };
}

/** The same addresses in development as in the built site: / and /demo are public, the rest is the app. */
export function pages(): Plugin {
  const rewrite: Connect.NextHandleFunction = (request, _response, next) => {
    const path = request.url!.split("?")[0];
    if (path === "/demo") request.url = request.url!.replace("/demo", "/demo.html");
    else if (path !== "/" && !path.startsWith("/api") && !path.startsWith("/@") && !/\.\w+$/.test(path) && !path.startsWith("/src") && !path.startsWith("/node_modules"))
      request.url = "/app.html";
    next();
  };
  return { name: "pages", configureServer: (server) => void server.middlewares.use(rewrite) };
}
