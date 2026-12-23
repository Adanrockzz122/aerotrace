# Threat model

Scope: one AeroTrace server, its database, a local language model, and people with one of three
roles. The worst realistic outcome is a defective part marked `accept` without a person having
really decided that.

| # | Threat | What is done about it | Where | What remains |
|---|---|---|---|---|
| 1 | Text in a document, past case or part record steers the language model | Evidence is fenced and labelled as data. A filter removes text that addresses software. The final action must match a rule that code, not the model, compared with the measurements. The agent has no tool that approves. | `agent/evidence.py`, `agent/verifier.py` | The filter is a word pattern and can be avoided. The later checks are tested with attacks that avoid it (`evals/`). |
| 2 | The model invents a limit or a source | Unknown citations, numbers that are not in the cited text, and unsupported claims are flagged and removed | `agent/verifier.py` | The support check makes mistakes at the rate in `reports/verifier.json` |
| 3 | A person approves without looking | No action is preselected. Overrides need a reason. Managers see the override rate. | `Case.tsx`, `services.py` | Software cannot prove attention |
| 4 | Someone changes the history | Each audit entry includes the hash of the one before. A database trigger refuses updates and deletes. | `audit.py`, migration 0001 | A database administrator could rewrite the whole chain. Storing the latest hash somewhere else would reveal that. |
| 5 | Harmful upload | Size, format and pixel limits. Every image is decoded and re-encoded, so metadata and hidden content are dropped. Files are named by the hash of their pixels. | `storage.py`, `api/app.py` | A flaw in the image decoder. Dependencies are scanned with pip-audit. |
| 6 | Stolen or forged session, cross-site requests | argon2 password hashes, signed cookie that scripts cannot read, SameSite=Strict, origin check, limited login attempts | `api/security.py` | No second factor. A signed session stays valid until it expires. |
| 7 | Using a function without permission | Every route checks the role on the server | `api/routes.py` | All signed-in users can read all cases |
| 8 | Overload | Limits per user, a job queue, time and token limits on every agent run | `jobs.py`, `agent/graph.py` | Limits are kept in memory, so they are per process |
| 9 | Leaked secrets | Secrets come from the environment. `.env` is ignored by git. Commits are scanned by gitleaks. | `.pre-commit-config.yaml` | |
| 10 | Changed downloads | Datasets and documents are checked by hash, text models are pinned to a revision, packages are locked | `training/fetch.py`, `uv.lock` | The first download was trusted |

Out of scope: physical access, a hostile administrator, and attacks on photos made to fool the
vision model. A changed photo can hide a defect from any detector of this kind.
