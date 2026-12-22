"""Find passages in the engineering documents.

Several modes, so they can be compared: keyword, vector, both combined, and with reranking.
"""

import re
from functools import lru_cache
from typing import Literal

from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from aerotrace.config import get_settings
from aerotrace.db import Chunk, Document
from aerotrace.retrieval.text_models import Embedder, Reranker

Mode = Literal["keyword", "vector", "hybrid", "vector_rerank", "hybrid_rerank"]
CANDIDATES = 30  # taken from each search before combining
RERANKED = 12  # reranking costs about the same for every passage, so only the best ones are read
RRF_K = 60  # standard constant for reciprocal rank fusion


class Passage(BaseModel):
    chunk_id: str
    document: str
    title: str
    section: str
    page_start: int
    page_end: int
    text: str
    score: float


@lru_cache
def get_embedder() -> Embedder:
    return Embedder(get_settings().models_dir)


@lru_cache
def get_reranker() -> Reranker:
    return Reranker(get_settings().models_dir)


def _keyword(db: Session, question: str, limit: int) -> list[tuple[str, float]]:
    # Match any word (OR), then rank by how many and how close together they are.
    words = re.findall(r"[a-z0-9]+(?:-[a-z0-9]+)*", question.lower())
    if not words:
        return []
    query = func.websearch_to_tsquery("english", " or ".join(words))
    rank = func.ts_rank_cd(Chunk.search, query, 1)
    rows = db.execute(
        select(Chunk.id, rank)
        .where(Chunk.search.op("@@")(query))
        .order_by(rank.desc(), Chunk.id)
        .limit(limit)
    )
    return [(row[0], float(row[1])) for row in rows]


def _vector(db: Session, question: str, limit: int) -> list[tuple[str, float]]:
    # A few thousand chunks: an exact scan takes milliseconds, so no approximate index is needed.
    distance = Chunk.embedding.cosine_distance(get_embedder().query(question).tolist())
    rows = db.execute(select(Chunk.id, distance).order_by(distance, Chunk.id).limit(limit))
    return [(row[0], 1.0 - float(row[1])) for row in rows]


def fuse(rankings: list[list[str]]) -> list[tuple[str, float]]:
    """Reciprocal rank fusion: a passage ranked high in either list ends up high overall."""
    scores: dict[str, float] = {}
    for ranking in rankings:
        for position, item in enumerate(ranking, start=1):
            scores[item] = scores.get(item, 0.0) + 1.0 / (RRF_K + position)
    return sorted(scores.items(), key=lambda pair: (-pair[1], pair[0]))


def search(
    db: Session, question: str, limit: int = 5, mode: Mode = "hybrid_rerank"
) -> list[Passage]:
    if mode == "keyword":
        ranked = _keyword(db, question, limit)
    elif mode == "vector":
        ranked = _vector(db, question, limit)
    elif mode == "vector_rerank":
        ranked = _vector(db, question, RERANKED)
    else:
        ranked = fuse(
            [
                [i for i, _ in _keyword(db, question, CANDIDATES)],
                [i for i, _ in _vector(db, question, CANDIDATES)],
            ]
        )
        ranked = ranked[: RERANKED if mode == "hybrid_rerank" else limit]
    rows = db.execute(
        select(Chunk, Document.title)
        .join(Document, Document.id == Chunk.document_id)
        .where(Chunk.id.in_([i for i, _ in ranked]))
    )
    found = {chunk.id: (chunk, title) for chunk, title in rows}
    if mode.endswith("_rerank") and ranked:
        texts = [f"{found[i][0].section}\n{found[i][0].text}" for i, _ in ranked]
        scores = get_reranker().score(question, texts)
        ranked = sorted(
            ((i, float(s)) for (i, _), s in zip(ranked, scores, strict=True)), key=lambda p: -p[1]
        )[:limit]
    return [
        Passage(
            chunk_id=i,
            document=found[i][0].document_id,
            title=found[i][1],
            section=found[i][0].section,
            page_start=found[i][0].page_start,
            page_end=found[i][0].page_end,
            text=found[i][0].text,
            score=round(score, 4),
        )
        for i, score in ranked
    ]
