"""Download every public dataset, document and model this project uses, and check its hash.

Sources and licences are described in docs/DATA_AND_LICENSES.md.
"""

import hashlib
import tarfile
from dataclasses import dataclass
from pathlib import Path

import httpx

from aerotrace.config import get_settings

MVTEC = "https://mvtec-datasets.com/datasets/mvtec_anomaly_detection"
FAA = "https://www.faa.gov"
HF = "https://huggingface.co"
# Enough of the VisA archive to contain several hundred photos of one unrelated object.
VISA_BYTES = 402_251_776


@dataclass(frozen=True)
class Source:
    group: str  # data or models
    target: str
    url: str
    sha256: str
    first_bytes: int | None = None


SOURCES = [
    Source(
        "data",
        "raw/mvtec/metal_nut.tar.xz",
        f"{MVTEC}/metal_nut.tar.xz",
        "86e3c8e163ceb19146ad3ddc408e85cc34ae02e0da430e07a73bac6bbb48532a",
    ),
    Source(
        "data",
        "raw/mvtec/screw.tar.xz",
        f"{MVTEC}/screw.tar.xz",
        "0a27a365a21e472d19b9fb48cb8e4002b49fabe083bff7f4c16fa57d78154f10",
    ),
    Source(
        "data",
        "raw/visa/VisA_20220922.tar",
        "https://amazon-visual-anomaly.s3.us-west-2.amazonaws.com/VisA_20220922.tar",
        "0bedbf5a4ee82e6cb391da4ebb0e62ff21b79d80fd9b3279f3c064ac39930401",
        VISA_BYTES,
    ),
    Source(
        "data",
        "raw/docs/AC_43.13-1B.pdf",
        f"{FAA}/documentLibrary/media/Advisory_Circular/AC_43.13-1B_CHG_1_Ed_Upd_FAA.pdf",
        "5f6626b91a273434e89f1df0b4e612c56165113278cb27942432f34732b9adaa",
    ),
    Source(
        "data",
        "raw/docs/FAA-H-8083-30B.pdf",
        f"{FAA}/regulations_policies/handbooks_manuals/aviation/amtg_handbook.pdf",
        "0a39c01bbc454e77a49813cf27e2ef291756fa7111d9308bc290cd0eb71616fd",
    ),
    Source(
        "data",
        "raw/docs/FAA-H-8083-31B.pdf",
        f"{FAA}/regulations_policies/handbooks_manuals/aviation/FAA-H-8083-31B_Aviation_Maintenance_Technician_Handbook.pdf",
        "e5adb2696b545344b42bf7bf93c113ea94ff1456e8f8f772a6b6b02e243c4f13",
    ),
    Source(
        "data",
        "raw/docs/NASA-RP-1228.pdf",
        "https://ntrs.nasa.gov/api/citations/19900009424/downloads/19900009424.pdf",
        "7942e1937732b71a8a86b10b9c9454ea434220ffef7214cdb22696a5cc494602",
    ),
]

TEXT_MODELS = {
    "bge-small-en-v1.5": (
        "BAAI/bge-small-en-v1.5",
        "5c38ec7c405ec4b44b94cc5a9bb96e735b38267a",
        "onnx/model.onnx",
    ),
    "ms-marco-MiniLM-L6-v2": (
        "cross-encoder/ms-marco-MiniLM-L6-v2",
        "233902d25c440f23af6f7d6e94d2946bac0bee0a",
        "onnx/model.onnx",
    ),
    "nli-deberta-v3-xsmall": (
        "cross-encoder/nli-deberta-v3-xsmall",
        "a150876415327c80daeff35ca6f68f5ed8cf5c24",
        "onnx/model_quint8_avx2.onnx",
    ),
}


def _hash(path: Path) -> str:
    with path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def _download(url: str, target: Path, first_bytes: int | None = None) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    partial = target.with_suffix(target.suffix + ".part")
    for attempt in range(5):
        have = partial.stat().st_size if partial.exists() else 0
        headers = {"User-Agent": "Mozilla/5.0"}
        if have or first_bytes:
            headers["Range"] = f"bytes={have}-{first_bytes - 1 if first_bytes else ''}"
        try:
            with httpx.stream("GET", url, headers=headers, follow_redirects=True, timeout=60) as r:
                r.raise_for_status()
                with partial.open("ab" if r.status_code == 206 else "wb") as handle:
                    for block in r.iter_bytes(1 << 20):
                        handle.write(block)
            partial.replace(target)
            return
        except httpx.TransportError:
            if attempt == 4:
                raise


def fetch_text_models() -> None:
    models = get_settings().models_dir
    for name, (repo, revision, weights) in TEXT_MODELS.items():
        for remote, local in ((weights, "model.onnx"), ("tokenizer.json", "tokenizer.json")):
            target = models / name / local
            if not target.exists():
                print("downloading", name, local)
                _download(f"{HF}/{repo}/resolve/{revision}/{remote}", target)


def fetch_data() -> None:
    root = get_settings().data_dir
    for source in SOURCES:
        target = root / source.target
        if not target.exists():
            print("downloading", source.target)
            _download(source.url, target, source.first_bytes)
        if _hash(target) != source.sha256:
            raise SystemExit(f"{target} does not match its recorded hash. The source has changed.")
        if target.suffix == ".xz" and not target.with_suffix("").with_suffix("").exists():
            with tarfile.open(target) as archive:
                archive.extractall(target.parent, filter="data")
    _extract_visa(root / "raw" / "visa" / "VisA_20220922.tar")


def _extract_visa(archive_path: Path, limit: int = 200) -> None:
    """Take the first normal photos of one object. The archive is cut short on purpose."""
    folder = archive_path.parent / "cashew"
    if folder.exists():
        return
    folder.mkdir()
    saved = 0
    with tarfile.open(archive_path, "r|") as archive:
        for member in archive:
            if member.name.startswith("cashew/Data/Images/Normal/") and member.isfile():
                source = archive.extractfile(member)
                if source is None:
                    continue
                (folder / Path(member.name).name).write_bytes(source.read())
                saved += 1
                if saved == limit:
                    return
