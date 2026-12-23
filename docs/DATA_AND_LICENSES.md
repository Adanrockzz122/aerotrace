# Data, documents, models and their licences

`uv run aerotrace fetch` downloads every item below from its official source and checks a recorded
SHA-256 hash (text models are pinned to a repository revision). The addresses and hashes are in
`src/aerotrace/training/fetch.py`. Raw data and built models are not in git.

| Item | Version | Used for | Licence | Limits |
|---|---|---|---|---|
| [MVTec AD](https://www.mvtec.com/company/research/datasets/mvtec-ad), `metal_nut` and `screw` | official per-category archives | training, calibration, testing, sample photos | CC BY-NC-SA 4.0 | No commercial use. The memory bank and calibration files are built from these photos, so treat the built vision model as non-commercial too. |
| [VisA](https://github.com/amazon-science/spot-diff), `cashew` | 2022-09-22 archive, first 402 MB | unrelated object in the drift and photo-quality tests | CC BY 4.0 | Attribution |
| FAA AC 43.13-1B | September 1998, with Change 1 and the editorial update | document search | US government work | Guidance, not a limit for any demo part |
| FAA-H-8083-30B, AMT Handbook: General | 2023 | document search | US government work | Some figures are credited to companies. Only text is indexed. |
| FAA-H-8083-31B, AMT Handbook: Airframe | 2023 | document search | US government work | As above |
| NASA RP-1228, Fastener Design Manual | March 1990 | document search | US government work | Scanned: some symbols and tables were misread by the original text recognition |
| [DINOv2 ViT-S/14](https://github.com/facebookresearch/dinov2) through timm | `vit_small_patch14_dinov2.lvd142m` | image features | Apache-2.0 | |
| [bge-small-en-v1.5](https://huggingface.co/BAAI/bge-small-en-v1.5) | pinned revision | text vectors | MIT | |
| [ms-marco-MiniLM-L6-v2](https://huggingface.co/cross-encoder/ms-marco-MiniLM-L6-v2) | pinned revision | reranking | Apache-2.0 | |
| [nli-deberta-v3-xsmall](https://huggingface.co/cross-encoder/nli-deberta-v3-xsmall) | pinned revision, 8-bit | claim checking | Apache-2.0 | |
| Qwen 3.5 4B through Ollama | `qwen3.5:4b`, id `d8b0f5e9760c`, Q4_K_M | planning and drafting | Apache-2.0 (licence text shipped with the model) | |

**Citation for MVTec AD:** Paul Bergmann, Kilian Batzner, Michael Fauser, David Sattlegger, Carsten
Steger, "The MVTec Anomaly Detection Dataset", IJCV 129, 2021, and CVPR 2019.

**Sample photos.** `evals/samples/` contains a few unmodified MVTec AD photos and altered copies
(blurred, darkened). They stay under CC BY-NC-SA 4.0. See the notice in that folder.

**Public pages.** `frontend/public/cases/` holds four MVTec AD photos, resized, with heatmaps made from them.
The same photos appear in the social preview, `docs/images/` and `docs/design/images/`. All stay under CC BY-NC-SA 4.0,
and the footer of every public page credits them.

**Typefaces.** [Archivo](https://github.com/Omnibus-Type/Archivo) and [B612 Mono](https://github.com/polarsys/b612),
cut to Latin characters. SIL Open Font License 1.1, texts in `frontend/src/fonts/`.

**Synthetic data.** Parts, acceptance limits and past cases in `src/aerotrace/seed.py` were written
for this demo. They are marked `synthetic: true` in the database and in the interface. The limits
have no engineering meaning.

**Code licence.** The code in this repository is MIT. That does not change the terms above.
