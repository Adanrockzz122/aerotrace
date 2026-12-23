export type Role = "inspector" | "manager" | "engineer";
export type Action = "accept" | "rework" | "reject" | "escalate";
export type Route = "clear_pass" | "needs_investigation" | "unusable_image";

export interface User {
  username: string;
  role: Role;
}

export interface Part {
  part_number: string;
  name: string;
  category: string;
  synthetic: boolean;
}

export interface Sample {
  file: string;
  part_number: string;
  label: string;
  note: string;
}

export interface Setup {
  parts: Part[];
  samples: Sample[];
  llm_mode: "live" | "recorded";
  max_upload_mb: number;
}

export interface Summary {
  id: string;
  part_number: string;
  category: string;
  status: "queued" | "processing" | "investigating" | "awaiting_review" | "reviewed" | "failed";
  route: Route | null;
  defect_type: string | null;
  p_value: number | null;
  image_name: string;
  source: string;
  created_by: string;
  created_at: string;
  final_action: Action | null;
  decision: string | null;
}

export interface Region {
  id: number;
  x: number;
  y: number;
  width: number;
  height: number;
  area_px: number;
  area_percent: number;
  length_px: number;
  breadth_px: number;
  peak_score: number;
}

export interface Finding {
  quality: { usable: boolean; problems: string[]; measurements: Record<string, number> };
  score: number | null;
  threshold: number | null;
  p_value: number | null;
  alpha: number;
  calibration_size: number;
  regions: Region[];
  defect_type: {
    label: string;
    similarity: number;
    runner_up: string | null;
    margin: number;
  } | null;
  model_version: string;
  timings_ms: Record<string, number>;
}

export interface Claim {
  text: string;
  citations: string[];
}

export interface Evidence {
  id: string;
  kind: "finding" | "standard" | "case" | "part" | "measurement";
  title: string;
  text: string;
  source: { chunk_id?: string; synthetic?: boolean } & Record<string, unknown>;
  quarantined: boolean;
}

export interface Report {
  finding: Claim;
  suggested_defect_type: string;
  evidence: Claim[];
  possible_causes: Claim[];
  recommended_action: Action;
  model_action: Action | null;
  action_reason: Claim;
  escalation_reasons: string[];
  unknowns: string[];
  citations: Evidence[];
}

export interface AgentEvent {
  id: number;
  step: string;
  summary: string;
  detail: Record<string, unknown>;
  at: string;
}

export interface Run {
  id: string;
  status: "queued" | "running" | "done" | "failed";
  mode: string;
  model: string;
  prompt_version: string;
  report: Report | null;
  verification: { claims: { field: string; text: string; supported: boolean; problem: string }[] } | null;
  usage: { llm_calls: number; tokens_in: number; tokens_out: number; llm_ms: number } | null;
  error: string | null;
  created_at: string;
  finished_at: string | null;
  events: AgentEvent[];
}

export interface Inspection extends Summary {
  finding: Finding | null;
  error: string | null;
  part: {
    part_number: string;
    name: string;
    material: string;
    limits: { defect_type: string; rule: string; max_area_percent: number | null }[];
    synthetic: boolean;
  };
  photo: boolean;
  overlays: boolean;
  suggested_action: Action | null;
  run: Run | null;
  review: {
    decision: string;
    suggested_action: Action | null;
    final_action: Action;
    reason: string;
    reviewer: string;
    created_at: string;
  } | null;
}

export interface Outline {
  width: number;
  height: number;
  paths: string[];
}

export interface PassageData {
  document: string;
  title: string;
  edition: string;
  url: string;
  section: string;
  page_start: number;
  page_end: number;
  text: string;
  previous: string | null;
  next: string | null;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, init);
  } catch {
    throw new ApiError("AeroTrace did not answer. Check your connection, then try again.", 0);
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const detail =
      typeof body?.detail === "string"
        ? body.detail
        : response.status >= 500
          ? "The server had a problem. Nothing was changed. Try again in a moment."
          : "The request was not valid.";
    throw new ApiError(detail, response.status);
  }
  return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
}

export function post<T>(path: string, body: unknown): Promise<T> {
  return api<T>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export const words = (value: string) => value.replaceAll("_", " ");
export const sentence = (value: string) => {
  const text = words(value);
  return text.charAt(0).toUpperCase() + text.slice(1);
};
export const percent = (value: number, digits = 1) => `${(value * 100).toFixed(digits)}%`;
export const when = (iso: string, full = false) =>
  new Date(iso).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: full || new Date(iso).getFullYear() !== new Date().getFullYear() ? "numeric" : undefined,
    hour: "2-digit",
    minute: "2-digit",
  });
