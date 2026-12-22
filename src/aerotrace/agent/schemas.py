"""Data shapes shared by the agent, its tools, the verifier and the API."""

from typing import Any, Literal, TypedDict

from pydantic import BaseModel, Field

Action = Literal["accept", "rework", "reject", "escalate"]
EvidenceKind = Literal["finding", "standard", "case", "part", "measurement"]


class PartLimit(BaseModel):
    """One acceptance rule on file for a part."""

    defect_type: str
    max_area_percent: float | None  # None: the rule applies at any size
    action_within: Action
    action_beyond: Action
    rule: str


class Evidence(BaseModel):
    id: str  # short label the model can cite, such as S1 or P1
    kind: EvidenceKind
    title: str
    text: str
    source: dict[str, Any] = {}
    quarantined: bool = False  # contains text that looks like instructions to the model


class ToolRequest(BaseModel):
    tool: Literal["search_standards", "find_similar_cases", "get_part_info", "compare_regions"]
    query: str = Field(default="", description="Search words. Only for search_standards.")


class Plan(BaseModel):
    reasoning: str = Field(description="One sentence: what must be found out first.")
    requests: list[ToolRequest] = Field(min_length=1, max_length=6)


class Claim(BaseModel):
    text: str
    citations: list[str] = Field(description="Evidence ids that support this, such as S1 or P1.")


class Draft(BaseModel):
    """What the language model writes."""

    finding: Claim
    evidence: list[Claim] = Field(max_length=5)
    possible_causes: list[Claim] = Field(max_length=3)
    recommended_action: Action
    action_reason: Claim
    unknowns: list[str] = Field(max_length=5)


class CheckedClaim(Claim):
    field: str
    supported: bool
    problem: str = ""
    score: float | None = None


class Verification(BaseModel):
    claims: list[CheckedClaim]
    escalation_reasons: list[str]
    removed: list[CheckedClaim] = []

    @property
    def problems(self) -> list[CheckedClaim]:
        return [c for c in self.claims if not c.supported]


class Report(BaseModel):
    """The draft a person reviews. Fields the model does not write come from the vision step."""

    finding: Claim
    suggested_defect_type: str
    confidence: dict[str, Any]
    evidence: list[Claim]
    possible_causes: list[Claim]
    recommended_action: Action
    model_action: Action | None  # what the model proposed before the safety rules
    action_reason: Claim
    escalation_reasons: list[str]
    unknowns: list[str]
    citations: list[Evidence]


class AgentState(TypedDict, total=False):
    inspection_id: str
    part_number: str
    started_at: float
    finding: dict[str, Any]
    plan: dict[str, Any]
    evidence: list[dict[str, Any]]
    tool_calls: list[dict[str, Any]]
    draft: dict[str, Any]
    verification: dict[str, Any]
    revisions: int
    stop_reason: str
    usage: dict[str, Any]
    report: dict[str, Any]
