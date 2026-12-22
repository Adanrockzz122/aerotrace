"""Turn the public PDFs into passages that know their document, section and pages.

Each PDF carries an outline (its table of contents). The parser walks the page text and starts a
new section whenever a line matches the next outline entry on that page.
"""

import json
import re
from collections.abc import Iterator
from dataclasses import asdict, dataclass

import pymupdf

from aerotrace.config import get_settings

DOCUMENTS = {
    "AC 43.13-1B": {
        "file": "AC_43.13-1B.pdf",
        "title": "Acceptable Methods, Techniques, and Practices: Aircraft Inspection and Repair",
        "edition": "AC 43.13-1B, September 1998, with Change 1 (2001) and editorial update",
        "url": "https://www.faa.gov/regulations_policies/advisory_circulars/index.cfm/go/document.information/documentID/99861",
        "max_level": 4,
    },
    "FAA-H-8083-30B": {
        "file": "FAA-H-8083-30B.pdf",
        "title": "Aviation Maintenance Technician Handbook: General",
        "edition": "FAA-H-8083-30B, 2023",
        "url": "https://www.faa.gov/regulations_policies/handbooks_manuals/aviation",
        "max_level": 6,
    },
    "FAA-H-8083-31B": {
        "file": "FAA-H-8083-31B.pdf",
        "title": "Aviation Maintenance Technician Handbook: Airframe",
        "edition": "FAA-H-8083-31B, 2023",
        "url": "https://www.faa.gov/regulations_policies/handbooks_manuals/aviation",
        "max_level": 6,
    },
    "NASA RP-1228": {
        "file": "NASA-RP-1228.pdf",
        "title": "Fastener Design Manual",
        "edition": "NASA Reference Publication 1228, March 1990",
        "url": "https://ntrs.nasa.gov/citations/19900009424",
        "max_level": 6,
    },
}
TARGET_WORDS = 220
MAX_WORDS = 300
MIN_WORDS = 25
NOISE = re.compile(
    r"^(\d+/\d+/\d+|AC 43\.13-1B.*|Par [\w-]+|Page \w+-\w+(-\w+)?|\d+-\d+(-\w)?|[ivxl]+|\d{1,3}|CHG \d)$"
)


@dataclass
class CorpusChunk:
    id: str
    document_id: str
    section: str
    page_start: int  # page in the PDF file, counted from 1
    page_end: int
    text: str


def _key(text: str) -> str:
    return re.sub(r"[^a-z0-9]", "", text.lower())


def _tidy_heading(title: str) -> str:
    """AC outline entries can contain the whole paragraph. Keep the number and the name."""
    title = " ".join(title.split())
    if match := re.match(r"^(\d+-\d+\w?\.\s*[^.]{3,90})\.", title):
        return match.group(1)
    return title[:110]


def _sections(document: pymupdf.Document, max_level: int) -> Iterator[tuple[str, int, str]]:
    """Yield (section path, page, line of text) in reading order."""
    outline: dict[int, list[tuple[int, str]]] = {}
    chapter_next = False
    for level, title, page in document.get_toc():
        if level <= max_level and page > 0 and "_CHG_" not in title:
            outline.setdefault(page, []).append((level, _tidy_heading(title)))
    path: list[tuple[int, str]] = []
    chapter = ""
    for page in range(1, len(document) + 1):
        waiting = outline.get(page, [])
        for raw in document[page - 1].get_text().splitlines():
            line = " ".join(raw.split())
            if not line or NOISE.match(line):
                continue
            key = _key(line)
            for position, (_, title) in enumerate(waiting):
                wanted = _key(title)
                if len(key) >= 4 and (wanted.startswith(key) or key.startswith(wanted)):
                    # Entries before this one were not found as text: they still apply in order.
                    for skipped_level, skipped in waiting[: position + 1]:
                        if re.match(r"^chapter \d+$", skipped, re.I):
                            chapter, chapter_next, path = skipped, True, []
                        elif chapter_next:
                            chapter, chapter_next = f"{chapter}: {skipped}", False
                        else:
                            path = [p for p in path if p[0] < skipped_level]
                            path.append((skipped_level, skipped))
                    waiting = waiting[position + 1 :]
                    break
            names = [chapter] if chapter else []
            yield " > ".join(names + [title for _, title in path]), page, line


def _join(lines: list[str]) -> str:
    text = ""
    for line in lines:
        if text.endswith("-") and line[:1].islower():
            text = text[:-1] + line
        else:
            text = f"{text} {line}" if text else line
    return text


def chunk_document(document_id: str) -> list[CorpusChunk]:
    info = DOCUMENTS[document_id]
    chunks: list[CorpusChunk] = []
    path = get_settings().data_dir / "raw" / "docs" / str(info["file"])
    document = pymupdf.open(path)
    lines: list[tuple[int, str]] = []
    current = ""

    def flush(keep_overlap: bool = False) -> None:
        nonlocal lines
        words = sum(len(text.split()) for _, text in lines)
        if words >= MIN_WORDS and current:
            slug = document_id.lower().replace(" ", "-")
            chunks.append(
                CorpusChunk(
                    id=f"{slug}:{len(chunks):05d}",
                    document_id=document_id,
                    section=current,
                    page_start=lines[0][0],
                    page_end=lines[-1][0],
                    text=_join([text for _, text in lines]),
                )
            )
        lines = lines[-3:] if keep_overlap else []

    for section, page, line in _sections(document, int(str(info["max_level"]))):
        # A table of contents or index line, made of dot leaders, is not content.
        if "....." in line or ". . . ." in line:
            continue
        if section != current:
            flush()
            current = section
        lines.append((page, line))
        words = sum(len(text.split()) for _, text in lines)
        if words >= MAX_WORDS or (words >= TARGET_WORDS and line.endswith((".", ":"))):
            flush(keep_overlap=True)
    flush()
    return chunks


def build_corpus() -> int:
    """Parse, embed and store the passages in one file that `aerotrace setup` loads."""
    import numpy as np

    from aerotrace.retrieval.text_models import Embedder

    target = get_settings().models_dir / "corpus"
    target.mkdir(parents=True, exist_ok=True)
    chunks = [c for name in DOCUMENTS for c in chunk_document(name)]
    texts = [f"{c.section}\n{c.text}" for c in chunks]
    order = np.argsort([len(t) for t in texts])  # similar lengths together: less padding
    vectors = np.empty((len(texts), 384), dtype=np.float32)
    vectors[order] = Embedder(get_settings().models_dir).passages([texts[i] for i in order])
    with (target / "chunks.jsonl").open("w", encoding="utf-8", newline="\n") as handle:
        for chunk in chunks:
            handle.write(json.dumps(asdict(chunk), ensure_ascii=False) + "\n")
    documents = [
        {"id": name, **{k: info[k] for k in ("title", "edition", "url")}}
        for name, info in DOCUMENTS.items()
    ]
    (target / "documents.json").write_text(json.dumps(documents, indent=1) + "\n")
    np.save(target / "embeddings.npy", vectors.astype(np.float16))
    print(f"{len(chunks)} passages from {len(DOCUMENTS)} documents")
    return len(chunks)
