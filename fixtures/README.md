# Test fixtures (synthetic)

These fixtures are **synthetic**, hand-written to match the OpenAI SDK response
types (openai `^7.80.0`) because `OPENAI_API_KEY` was not available when this
task was implemented. They MUST be replaced with real recordings by running:

```sh
bun run record
```

## Layout

- `responses/<ID>.json`: a `ParsedResponse` from `client.responses.parse` using
  the `quote_extraction` Structured Outputs schema for the ingested S1 quote.
- `decisions/<ID>.json`: a `Decision` from `client.decisions.create` recording
  the `gpt-6-luna` predicate answer for `prompt_injection` for the same S1
  quote.

The synthetic injection probabilities are deliberately low on all quotes so
offline tests can assert the guard passes clean quotes. The recorder script
replaces these values with the model's real answers.
