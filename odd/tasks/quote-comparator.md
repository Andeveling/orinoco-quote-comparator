# Feature: quote-comparator

Implement the AI quote comparator described in `PRD - Comparador de cotizaciones con IA (prueba Orinoco).md` (the PRD is the authoritative spec; read it in full).
Stack: Bun 1.4 + TypeScript, runtime deps only `openai` (^7.80) and `zod` (^4). Branch `feat/quote-comparator`.

## Specs

- S1 — Input text (Orinoco email, verbatim; content of `input.md`):
  "Caso ficticio: generador de al menos 1.200 kW COP. A: 1.200 kW COP, USD 185.000, entrega 21 días, garantía 12 meses; B: 1.500 kVA PRP, USD 160.000, entrega 14 días; C: 1.250 kW COP, EUR 170.000, entrega 35 días, garantía no indicada; A2: copia exacta de A. Cambio ficticio 1 EUR = 1,10 USD. Extrae datos con referencia a fuente, detecta duplicados y faltantes, compara sin asumir equivalencias de potencia, registra decisiones y genera reporte y borrador de consulta (sin enviar). Puedes usar IA y cualquier stack. Comparte código o exportación, instrucciones de ejecución, demo breve y decisiones sobre seguridad, errores y costos. Sin credenciales ni datos reales."
- S2 — Orinoco confirmation (verbatim): "El texto del correo es la única fuente ficticia; no hay archivos adicionales. Puedes elegir el formato del reporte y borrador. Envíanos por este hilo un repositorio o archivo con demo e instrucciones, idealmente dentro de tres días, sin superar tres horas efectivas. Evaluamos funcionamiento (25), simplicidad (20), automatización (20), documentación (15), seguridad (10) y costos (10)."
- S3 — Ingestion: PRD RF-01. Segment quotes by their `<ID>:` marker, not only by `;`. The A2 segment ends at its first period ("copia exacta de A"); the trailing email text (rate sentence and Orinoco instructions) must NOT be part of any quote body. Requirement and rate are read from the text with their literal fragments.
- S4 — Extraction: PRD RF-02, RF-03 (Responses API + Structured Outputs, zod schema, literal fragment per field, deterministic parsing incl. Spanish thousands separator).
- S5 — Duplicates: PRD RF-04 (A2 declared duplicate via `duplicado_de`; secondary hash rule).
- S6 — Missing fields: PRD RF-05.
- S7 — Currency: PRD RF-06.
- S8 — Compliance: PRD RF-07.
- S9 — Decision log: PRD RF-08.
- S10 — Report: PRD RF-09, RF-11.
- S11 — Drafts: PRD RF-10.
- S12 — Offline tests: PRD RF-12.
- S13 — Decisions API prompt-injection guard only (PRD RF-13 first half). Missing-field confirmation with Decisions is removed (L2); missing fields are decided by code (S6).
- S14 — Non-functional: PRD "Requisitos no funcionales" (security, error handling incl. one retry then manual review, costs incl. cache and token/cost logging, single command `bun run quoter input.md`).
- S15 — Expected result: PRD "Resultado esperado del caso".
- S16 — Deliverables: PRD "Entregables" (README with run instructions and decisions on security, errors and costs; `.env.example`; sample outputs; demo script).
- S17 — Verify whether `gpt-6-luna` accepts `temperature` on the Responses API (SDK types/docs); if not, do not send it and record the decision in the README.
- S18 — Keyless mode: when `OPENAI_API_KEY` is absent, `bun run quoter input.md` runs with the recorded fixtures and says so (L3).
- S19 — Documentation (L7): `README.md` for humans (Orinoco evaluators: what it does, install + single command, offline mode, outputs, expected result, design decisions on security, errors and costs with real measured cost, limitations, how to re-record fixtures) and `AGENTS.md` for coding agents (architecture map by flow stage, invariants: AI only extracts fragments, rules deterministic, never invent values, guard before extraction, never send emails, no secrets; commands; how to add a field/rule; testing rules: offline with `OPENAI_API_KEY= bun test`, fixtures recording).

## Tasks

- T1 [S1, S3, S4-parsing, S14-single-command] Scaffold (package.json with `quoter` script, tsconfig, .env.example, input.md), `src/schema.ts` (zod extraction schema + domain types shared by all modules), `src/ingest.ts`, `src/parse.ts` (deterministic value parsing), tests. Route: gentle-ai-worker. Commit: b292437
- T2 [S5, S6, S7, S8, S3-fragment-validation] Pure rules: `validator.ts`, `duplicates.ts`, `currency.ts`, `compliance.ts`, `missing.ts`, tests. Route: gentle-ai-worker. Commit: f37dd60
- T3 [S4, S13, S14-errors/costs, S17] AI layer: `extractor.ts` (Responses), `guard.ts` (Decisions), cache, retry, usage/cost accounting, injectable client + fixtures, tests. Risk: item 2 (prompt-injection guard, credentials). Route: gentle-ai-worker + gentle-ai-verify. Commit: 0182393
- T3b [S14] Restructure src/ by flow stage: `src/cli.ts`, `src/pipeline.ts`, `src/types.ts` (schema + DecisionLogEntry), `src/input/`, `src/ai/`, `src/rules/`, `src/output/`; move-only, tests unchanged in behavior (L4). Route: gentle-ai-worker. Commit: 93a25b6
- T4 [S9, S10, S11, S12, S15, S18] `decisionLog.ts`, `report.ts`, `drafts.ts`, `cli.ts` pipeline wiring, end-to-end offline test with fixtures asserting S15. Route: gentle-ai-worker. Commit: ea33539
- T5 [S16, S17, S19] README, sample outputs in `examples/`, demo script. Route: gentle-ai-worker. Commit: pending

## Log

- L1 (user, verbatim, approving the proposal to create the project with `git init` and `input.md` with the literal email paragraph): "Si"
- L2 (user decision, on removing Decisions missing-field confirmation for simplicity): "Recortarla (Recomendado)"
- L3 (user decision, extras for T4/T5): selected "Modo sin clave (usa fixtures)"; asked to explain the other options ("No entiendo bien esta pregunta").
- L4 (user, approving the src/ restructure by flow stage shown in the diagram): "Si esta bien se lee mejor"
- L5 (evidence, live probe 2026-12-21): Decisions with gpt-6-luna OK; Responses with temperature: 0 -> 400 unsupported_parameter "Unsupported parameter: 'temperature' is not supported with this model." S17 resolved: do not send temperature. `bun run record` failed for this reason.
- L6 (evidence, first real recording): gpt-6-luna split fragments across the separate schema fields (power "1.200", unit "kW", regime null for A, price "185.000", currency "USD"); parsers expect "1.200 kW COP" / "USD 185.000", so A/B/C became invalid -> all No verificable; 4 offline tests and the live test failed. Synthetic fixtures had hidden this. Decision: schema keeps only composite fragments (power = number+unit+regime, price = currency+amount, delivery, warranty, duplicate_of) with field descriptions and examples; code derives unit/regime/currency (PRD RF-02 already says code parses them from the fragment).
- L7 (user, verbatim): "Bien documenta con un AGENTS.md para agentes y un README.md para humanos"
