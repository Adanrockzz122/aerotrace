# Learn AeroTrace in 7 days

About one to two hours a day. Each day has reading, one thing to run and one small change to make
yourself. Make each change on a branch, run the test, and delete the branch if you do not want to
keep it. If you can explain the "say it aloud" question without looking, move on.

**Before you start:** follow the quick start in the README, then sign in and inspect one sample photo.

## Day 1: One photo from start to finish

- **Read:** `docs/ENGINEERING.md`, then `src/aerotrace/services.py`: `create_inspection`, `run_vision`,
  `run_agent`, `submit_review`. These four functions are the whole story.
- **Run:** inspect "Scratched nut". In the Audit page, find each step you just read.
- **Change:** in `services.py`, make overriding the suggestion need a reason of at least 15
  characters. Add a test next to `test_whole_journey_from_photo_to_audited_decision`.
- **Say it aloud:** what is saved in one database transaction when a photo is uploaded, and why?

## Day 2: How the model sees

- **Read:** `vision/patchcore.py` (80 lines, the heart of the detector), `vision/backbone.py`,
  `vision/regions.py`.
- **Run:** `uv run pytest tests/test_vision_core.py -v`. Read each test as an explanation.
- **Change:** in `vision/regions.py`, change the smallest region that is kept. Predict what happens
  to a small scratch, then check it in the app.
- **Say it aloud:** why does the detector never need to see a defect during training?

## Day 3: Knowing when it is unsure

- **Read:** `uncertainty/conformal.py` (30 lines), `uncertainty/routing.py`, ADR 3.
- **Run:** in `uv run python`, make 60 random calibration scores and calculate a p-value by hand.
  Compare it with `p_value`.
- **Change:** add a test that uses a target rate of 10% and checks the average false-alarm rate, like
  `test_false_alarm_rate_is_controlled_on_average`.
- **Say it aloud:** what does "5% false alarms" promise, and what does it not promise?

## Day 4: Finding the right page

- **Read:** `retrieval/search.py`, `training/corpus.py`, and ten questions in
  `evals/data/retrieval_questions.jsonl`.
- **Run:** `uv run aerotrace eval-retrieval`. Compare the rows.
- **Change:** write two new questions with the document and page that answer them. Check the page in
  the PDF yourself. Run the evaluation again.
- **Say it aloud:** what is the difference between recall@5 and MRR?

## Day 5: The agent

- **Read:** `agent/graph.py` from top to bottom, then `agent/mcp_server.py`.
- **Run:** `uv run python examples/mcp_client.py`. Then stop Ollama and inspect a photo.
- **Change:** in `agent/graph.py`, lower `MAX_TOOL_CALLS` to 3. Run `uv run pytest tests/test_agent.py`
  and `uv run aerotrace gate`. Explain what they tell you, then undo it.
- **Say it aloud:** name every way a run can end, and what the inspector sees each time.

## Day 6: Trust, checks and evaluation

- **Read:** `agent/verifier.py`, `evals/RUBRIC.md`, `evaluation/cases.py`, `evaluation/run.py`.
- **Run:** `uv run aerotrace gate`. Then make `safety_rules` return an empty list and run it again.
- **Change:** open `evals/cases/agent_v1.jsonl` and check ten expected answers against the rubric
  yourself. Where you agree, set `human_reviewed` to true.
- **Say it aloud:** the full agent and a plain prompt get different scores. Which numbers matter most
  for safety, and why is "always escalate" in the table?

## Day 7: Running it for real

- **Read:** `jobs.py`, `audit.py`, `api/security.py`, `docs/THREAT_MODEL.md`, `docs/LIMITS.md`.
- **Run:** `uv run aerotrace load-test` against a running server. Stop the database during an
  inspection, start it again and watch what happens.
- **Change:** pick one item in `docs/LIMITS.md` that you could fix in a day. Write the ADR for it, even
  if you do not build it.
- **Say it aloud:** give the 2-minute demo from `docs/DEMO_SCRIPT.md` without notes. Record yourself.

## After the week

Go through `docs/INTERVIEW_GUIDE.md`. For each answer, open the file it names and find the exact lines.
