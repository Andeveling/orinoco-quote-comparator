# Fixtures (recorded)

These fixtures were recorded from the real OpenAI APIs with `bun run record`:

- `responses/<ID>.json`: a `ParsedResponse` from `client.responses.parse` using
  the `quote_extraction` Structured Outputs schema for the ingested S1 quote.
- `decisions/<ID>.json`: a `Decision` from `client.decisions.create` recording
  `gpt-6-luna` predicate answer for `prompt_injection` for the same S1 quote.

Re-run `bun run record` whenever prompts or fixtures need refreshing.
