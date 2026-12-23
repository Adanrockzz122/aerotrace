import type { Finding } from "../api";

/**
 * Where this photo stands among the good ones: one tick for each good calibration photo, the limit,
 * and this photo. The whole confidence statement in one picture.
 */
export function ScoreScale({ finding, calibration }: { finding: Finding; calibration: number[] | undefined }) {
  if (finding.score === null || finding.threshold === null || finding.p_value === null || !calibration?.length) return null;
  const { score, threshold } = finding;
  const low = Math.min(...calibration, score);
  const high = Math.max(...calibration, score, threshold);
  const pad = (high - low) * 0.08;
  const at = (v: number) => ((v - low + pad) / (high - low + 2 * pad)) * 100;
  const beyond = calibration.filter((c) => c >= score).length;
  const over = score > threshold;
  const side = (x: number) => (x > 66 ? "-translate-x-full" : x < 34 ? "" : "-translate-x-1/2");
  return (
    <figure>
      <div className="relative h-[104px]" aria-hidden>
        <span
          className={`absolute top-0 text-xs font-medium whitespace-nowrap ${side(at(score))} ${over ? "text-flag" : "text-ok"}`}
          style={{ left: `${at(score)}%` }}
        >
          This photo <span className="num">{score.toFixed(3)}</span>
        </span>
        <svg className="absolute inset-x-0 top-6 h-12 w-full overflow-visible">
          <line x1="0" x2="100%" y1="40" y2="40" stroke="var(--rule-strong)" />
          {calibration.map((c, i) => (
            <line key={i} x1={`${at(c)}%`} x2={`${at(c)}%`} y1="22" y2="40" stroke="var(--ink-2)" strokeOpacity="0.6" />
          ))}
          <line x1={`${at(threshold)}%`} x2={`${at(threshold)}%`} y1="8" y2="48" stroke="var(--ink)" strokeWidth="1.5" strokeDasharray="4 3" />
          <line x1={`${at(score)}%`} x2={`${at(score)}%`} y1="0" y2="40" stroke={over ? "var(--flag)" : "var(--ok)"} strokeWidth="3" />
        </svg>
        <span className={`absolute top-[78px] text-xs whitespace-nowrap ${side(at(threshold))}`} style={{ left: `${at(threshold)}%` }}>
          Limit <span className="num">{threshold.toFixed(3)}</span>
        </span>
      </div>
      <figcaption className="text-ink-2">
        {beyond === 0 ? "None" : beyond} of {calibration.length} good reference photos{" "}
        {beyond === 1 ? "looks" : "look"} this unusual (p = <span className="num">{finding.p_value.toFixed(3)}</span>). The
        limit is set to flag about {Math.round(finding.alpha * 100)}% of good parts.
      </figcaption>
    </figure>
  );
}
