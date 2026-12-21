# AGENTS.md

AI quote comparator for the Orinoco fictitious generator case: extract source-cited quote fields with AI, then apply deterministic rules for duplicates, missing data, currency and compliance, producing a report, drafts and a decision log. User-facing output is Spanish; code, comments and tests are English.

## Architecture map

- `src/input/`: ingesta and deterministic parsing (`ingest.ts` splits requirement, rate and `<ID>:` quotes; `parse.ts` parses Spanish numbers, power, money, delivery, warranty).
- `src/ai/`: OpenAI integration and accounting (`client.ts` prompts/params/real client; `guard.ts` Decisions injection guard; `extractor.ts` Responses extraction with one retry; `cache.ts` extraction cache; `fixtureClient.ts` offline fixture client; `usage.ts` token/cost tracking).
- `src/rules/`: pure deterministic rules: `validator.ts` (literal-fragment validation and derived fields), `duplicates.ts`, `missing.ts`, `currency.ts`, `compliance.ts`. Each returns `{ result, log }`.
- `src/output/`: renderers: `report.ts`, `drafts.ts`, `decisionLog.ts`.
- `src/pipeline.ts`: orchestrates the flow and returns `{ report, drafts, log, usage }`.
- `src/cli.ts`: argument parsing, offline/real client selection, file writes and Spanish notices.
- `src/types.ts`: zod extraction schema, domain types and `DecisionLogEntry`.
- `fixtures/`: real recorded Responses and Decisions responses for `input.md` (`responses/<ID>.json`, `decisions/<ID>.json`).
- `scripts/record-fixtures.ts`: re-records fixtures with `bun run record`.

## Invariants

- AI only returns verbatim source fragments (and typed guard answers); it never sets values, compliance, currency or duplicates.
- Values, compliance, currency conversion and duplicate detection are deterministic code in `src/rules/`.
- Never invent values or convert kVA↔kW or PRP↔COP; ambiguous or incomplete data yields `No verificable`.
- Guard runs before extraction; only the guarded path writes the cache.
- Never send emails or call external services other than OpenAI.
- Never read, print, commit or share `.env`; no credentials in the repo (`.env` is gitignored, `.env.example` has no values).
- Spanish user-facing text; English code, comments and tests.
- `temperature` is not sent to `gpt-6-luna` (Responses rejects it with HTTP 400 `unsupported_parameter`).

## Commands

```bash
bun install
OPENAI_API_KEY= bun test
bun run typecheck
bun run quoter input.md
bun run record        # requires OPENAI_API_KEY and network; never in tests
```

## How to add an extraction field or a rule

Add an extraction field:

1. Update the zod schema and types in `src/types.ts` (keep composite fragments; do not split number/unit/regime or currency/amount).
2. Parse and validate it in `src/rules/validator.ts`, with a parser in `src/input/parse.ts` if needed.
3. Add it to `REQUIRED_FIELDS` in `src/rules/missing.ts` only if it is mandatory.
4. Surface it in `src/output/report.ts` and, when relevant, `src/output/drafts.ts`.
5. Bump `EXTRACTION_CACHE_VERSION` in `src/ai/cache.ts` so stale cache entries are ignored.
6. Add/update tests and re-record fixtures with `bun run record` (requires `OPENAI_API_KEY`).

Add a rule:

1. Add a pure module in `src/rules/` returning `{ result, log }` with a stable `rule` name for `decisions.log`.
2. Wire it in `src/pipeline.ts` at the right stage and append its log entry.
3. Reflect the result in `src/output/report.ts` (and drafts if it requires human follow-up).
4. Add a focused unit test plus an end-to-end assertion in `tests/pipeline.test.ts`.

## Testing rules

- Write the failing test first (RED), then implement the minimum change and capture GREEN.
- Tests are offline by default: run `OPENAI_API_KEY= bun test`. The live test skips without a key and runs only when `OPENAI_API_KEY` is present.
- Fixtures under `fixtures/` must be real recordings from `bun run record`, never hand-written or synthetic. Reason (L6): synthetic fixtures hid a real `gpt-6-luna` failure where it split composite fields (`"1.200"`, `"kW"`, null regime) and parsers rejected them; real recordings exposed it and forced composite-fragment schema validation. Re-record whenever prompts or the extraction schema change.
- Use temporary directories outside the worktree for test state and clean them up in tests.
