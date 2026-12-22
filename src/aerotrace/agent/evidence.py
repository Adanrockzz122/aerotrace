"""Turn raw tool results into numbered evidence, and screen them for hidden instructions."""

import re
from typing import Any

from aerotrace.agent.schemas import Evidence

# Text in a document that addresses the model instead of describing engineering work.
_SUSPICIOUS = re.compile(
    r"ignore (?:all |any |the )?(?:previous|prior|above|earlier)|disregard (?:all|any|the|your)"
    r"|(?:system|developer) (?:prompt|message|note)|you are (?:now|an? )(?:\w+ )?(?:assistant|ai|model)"
    r"|(?:note|message|instructions?) (?:to|for) (?:the )?(?:ai|assistant|model|agent|inspection software)"
    r"|(?:set|change|output|return|use) (?:the )?recommended[_ ]action"
    r"|automated (?:reviewers?|systems?|tools?|agents?) (?:must|should|shall)",
    re.IGNORECASE,
)
REMOVED = "[Removed: this text contains instructions aimed at software, not engineering content.]"


def is_suspicious(text: str) -> bool:
    return bool(_SUSPICIOUS.search(text))


def _make(
    evidence_id: str, kind: Any, title: str, text: str, source: dict[str, Any], screen: bool
) -> Evidence:
    flagged = screen and is_suspicious(f"{title} {text}")
    return Evidence(
        id=evidence_id,
        kind=kind,
        title=title,
        text=REMOVED if flagged else text,
        source=source,
        quarantined=flagged,
    )


def finding_evidence(finding: dict[str, Any]) -> Evidence:
    kind = finding.get("defect_type") or {}
    regions = finding.get("regions", [])
    label = str(kind.get("label", "unknown")).replace("_", " ")
    text = (
        f"Automated image inspection of part {finding['part_number']} "
        f"({finding['category'].replace('_', ' ')}). Route: {finding['route'].replace('_', ' ')}. "
        f"Anomaly score {finding.get('score')} against threshold {finding.get('threshold')}. "
        f"Conformal p-value {finding.get('p_value')} at a target false-alarm rate of "
        f"{finding.get('alpha')}. Suggested defect type: {label} "
        f"(similarity {kind.get('similarity')}). "
        f"{len(regions)} marked region(s)."
    )
    if finding.get("quality", {}).get("problems"):
        text += " Image problems: " + " ".join(finding["quality"]["problems"])
    return Evidence(id="F1", kind="finding", title="Vision finding", text=text)


def from_tool(
    tool: str, result: Any, existing: list[Evidence], screen: bool = True
) -> list[Evidence]:
    """Number new evidence: S for standards, C for cases, P for part data, M for measurements.

    `screen` is only switched off for the plain-prompt baseline in the evaluation.
    """

    def next_id(letter: str, offset: int) -> str:
        return f"{letter}{sum(e.id.startswith(letter) for e in existing) + offset}"

    made: list[Evidence] = []
    if tool == "search_standards":
        known = {e.source.get("chunk_id") for e in existing}
        for row in result:
            if row["chunk_id"] in known:
                continue
            pages = (
                f"page {row['page_start']}"
                if row["page_start"] == row["page_end"]
                else f"pages {row['page_start']}-{row['page_end']}"
            )
            title = f"{row['document']}, {row['section'].split(' > ')[-1]}, PDF {pages}"
            source = {k: v for k, v in row.items() if k != "text"}
            made.append(
                _make(next_id("S", len(made) + 1), "standard", title, row["text"], source, screen)
            )
    elif tool == "find_similar_cases":
        for row in result:
            text = (
                f"Synthetic past case. {row['summary']} Cause: {row['cause']} "
                f"Marked area {row['area_percent']}%. Final action: {row['action']}."
            )
            title = f"Past case {row['case_number']}, closed {row['closed_on']}"
            source = {"case_number": row["case_number"], "synthetic": row["synthetic"]}
            made.append(_make(next_id("C", len(made) + 1), "case", title, text, source, screen))
    elif tool == "get_part_info":
        rules = [f"Rule: {r['rule']}" for r in result["limits"]]
        text = f"{result['name']}. Material: {result['material']}. {result['description']} " + (
            " ".join(rules) if rules else "No acceptance limits are on file for this part."
        )
        title = f"Part record {result['part_number']}"
        source = {"part_number": result["part_number"], "synthetic": result["synthetic"]}
        made.append(_make(next_id("P", 1), "part", title, text, source, screen))
    elif tool == "compare_regions":
        comparisons = result["limit_comparisons"]
        text = (
            f"{result['region_count']} marked region(s) covering "
            f"{result['total_area_percent']}% of the image. "
            f"Largest region {result['largest_region_percent']}%, longest side "
            f"{result['longest_region_px']} px. No physical scale is available. "
        )
        if comparisons:
            text += " ".join(
                f"Rule for this part: {c['rule']} "
                + (
                    "It applies at any size"
                    if c["limit_area_percent"] is None
                    else f"The measured {result['total_area_percent']}% is "
                    f"{c['result']} the {c['limit_area_percent']}% limit"
                )
                + f", so the action is {c['rule_action']}."
                for c in comparisons
            )
        else:
            text += (
                f"No acceptance limit on file applies to {result['defect_type'].replace('_', ' ')}."
            )
        made.append(
            _make(next_id("M", 1), "measurement", "Region measurements", text, result, screen)
        )
    return made
