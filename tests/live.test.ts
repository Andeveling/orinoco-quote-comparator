import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { guardAndExtractQuote } from "../src/ai/guard";
import { ingestFile } from "../src/input/ingest";
import { createOpenAIClient, resolveModel } from "../src/ai/client";
import { createUsageTracker } from "../src/ai/usage";

const INPUT_PATH = join(import.meta.dir, "..", "input.md");
const HAS_API_KEY = Boolean(process.env.OPENAI_API_KEY);

describe("live OpenAI API (optional, requires OPENAI_API_KEY)", () => {
  test.skipIf(!HAS_API_KEY)(
    "extracts quote A through the real Responses and Decisions APIs",
    async () => {
      const { quotes } = await ingestFile(INPUT_PATH);
      const quote = quotes.find((candidate) => candidate.id === "A");
      if (!quote) {
        throw new Error("Missing quote A in input.md");
      }
      const client = createOpenAIClient();
      const usage = createUsageTracker();
      const result = await guardAndExtractQuote(
        client,
        { quoteId: quote.id, body: quote.body },
        { model: resolveModel(), cacheDir: null, usage },
      );

      expect(result.status).toBe("extracted");
      if (result.status !== "extracted") {
        return;
      }
      expect(result.extraction.status).toBe("extracted");
      if (result.extraction.status !== "extracted") {
        return;
      }
      expect(result.extraction.fields.power.value).toEqual({
        amount: 1200,
        unit: "kW",
        regime: "COP",
      });
      expect(result.extraction.fields.price.value).toEqual({
        amount: 185000,
        currency: "USD",
      });
      expect(usage.summary().total.calls).toBeGreaterThanOrEqual(1);
    },
    120_000,
  );
});
