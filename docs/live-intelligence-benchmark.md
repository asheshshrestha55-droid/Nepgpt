# Running the live NepGPT intelligence benchmark

The live benchmark sends the 17 evaluation prompts in `apps/web/scripts/live-intelligence-eval.mjs` to a deployed NepGPT API. It checks selected behaviors across languages, writing, reasoning, coding, memory, safety, and reliability.

## Run it from GitHub

1. Open the repository's **Actions** tab.
2. Select **NepGPT Live Intelligence Benchmark**.
3. Select **Run workflow**.
4. Keep the default URL (`https://nepgpt.onrender.com`) or enter another NepGPT deployment URL.
5. Start the workflow and wait for it to finish.
6. Read the category scorecard in the workflow summary. Download the JSON scorecard from the run's Artifacts section.

This workflow is manual by design. Each run sends requests to the live AI model and may consume provider usage or incur costs. It is not run on every commit or on a schedule.

## Local run

Set `NEPGPT_EVAL_URL` to the deployment base URL and run:

```sh
NEPGPT_EVAL_URL=https://nepgpt.onrender.com node apps/web/scripts/live-intelligence-eval.mjs
```

Optionally set `NEPGPT_EVAL_JSON=nepgpt-intelligence-scorecard.json` to write a machine-readable report.

## Interpreting results

The percentage is the fraction of lightweight checks passed, not a universal intelligence rating. Passing text-pattern checks does not prove factual correctness, robust reasoning, or superiority to another model. Use the failed checks to identify where stronger, independently reviewed test cases are needed.
