# ADR 1: One modular application with PostgreSQL

**Status:** accepted

**Context.** One person must be able to run, explain and maintain this on a 16 GB laptop with a 6 GB GPU.

**Decision.** One Python application with clear internal packages, one PostgreSQL database (relational data, vectors, full-text search, job queue, traces and audit log), and one React frontend. Runtime inference uses ONNX Runtime. PyTorch is a training-only dependency.

**Consequences.** One thing to deploy and debug, and transactions cover the case, the job and the audit entry together. The cost is that vision and API work share a process, so heavy load on one affects the other. The load test measures this.
