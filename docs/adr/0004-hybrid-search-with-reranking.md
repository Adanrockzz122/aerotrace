# ADR 4: Combined search with reranking is the default

**Status:** accepted

**Context.** The agent needs the right page near the top, because it only reads three passages. Five ways to search were compared on 42 answerable questions (`reports/retrieval.json`).

**Decision.** Combine word search and vector search with reciprocal rank fusion, then let a cross-encoder reorder the best 12.

**What the numbers say.** Vector search alone was already strong. Combining it with word search *without* reranking made it worse, because the word search was weak on these questions. With reranking the combination was the best, but its lead over vectors alone is smaller than the uncertainty of 42 questions. Reranking takes seconds on a CPU instead of a fraction of a second.

**Why still choose it.** The agent already takes many seconds, and exact part and section numbers, which are rare in the test questions, are where word search helps. If the search ever had to answer while someone types, vectors alone would be the right default.

**What was changed on the way.** The first version reranked 30 passages. Reading 12 instead cut the time by about half with no loss on this set.

**Consequences.** The questions were used to compare options, so the scores are slightly optimistic for the chosen one.
