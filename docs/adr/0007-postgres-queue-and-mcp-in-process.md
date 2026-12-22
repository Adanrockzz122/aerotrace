# ADR 7: PostgreSQL job queue, and MCP inside the process

**Status:** accepted

**Context.** Photo analysis takes seconds and an investigation takes up to minutes. Neither belongs in a web request. The agent must use the same tools as outside clients.

**Decision.** Jobs are rows in PostgreSQL, taken with `FOR UPDATE SKIP LOCKED`. The case, its job and its audit entry are saved in one transaction, so none can exist without the others. One worker thread only takes photo jobs, so slow investigations never block an inspection. The agent calls the MCP server over the protocol's in-memory connection, and outside clients use the same server over standard input and output.

**Alternatives.** Redis with a worker library adds a service and a second source of truth. Plain function calls would be faster, but then the MCP server would be untested decoration.

**Consequences.** A crashed worker's job is retried after ten minutes. Several application processes can share the queue. Login limits are per process.
