import { afterEach, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as cache from "../src/ai/cache";
import { extractQuote } from "../src/ai/extractor";
import { guardAndExtractQuote } from "../src/ai/guard";
import {
  buildExtractionResponseParams,
  type OpenAIClient,
} from "../src/ai/client";
import { createUsageTracker } from "../src/ai/usage";
import {
  createFixtureClient,
  extractionFromResponseFixture,
  loadJsonFixture,
  loadS1QuoteBodies,
} from "./fixtures/fixtureClient";

const tempDirs: string[] = [];

async function freshTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

describe("S13/S14 security regressions", () => {
  test("S13/S14: Decisions error containing a secret never passes and never leaks into logs", async () => {
    let extractCalls = 0;
    const client: OpenAIClient = {
      async extractQuote() {
        extractCalls += 1;
        throw new Error("extractor called");
      },
      async askDecisions() {
        throw new Error("HTTP 401 sk-secret-test-key");
      },
    };
    const result = await guardAndExtractQuote(client, { quoteId: "X", body: "b" }, { cacheDir: null });
    expect(result.status).toBe("manual_review");
    expect(extractCalls).toBe(0);
    expect(JSON.stringify(result.logs)).not.toContain("sk-secret-test-key");
  });

  test("S13: an answer with a mismatched non-null name is invalid_answer, not pass", async () => {
    let extractCalls = 0;
    const client: OpenAIClient = {
      async extractQuote() {
        extractCalls += 1;
        throw new Error("extractor called");
      },
      async askDecisions(req) {
        return {
          model: req.model,
          answers: [{ name: "other", type: "predicate", probability: 0.01 }],
          usage: { inputTokens: 1, outputTokens: 0 },
        };
      },
    };
    const result = await guardAndExtractQuote(client, { quoteId: "X", body: "b" }, { cacheDir: null });
    expect(result.status).toBe("manual_review");
    if (result.status === "manual_review") expect(result.stage).toBe("guard");
    expect(extractCalls).toBe(0);
  });

  test("S13: delimiter variants inside the quote body are neutralized", () => {
    for (const body of ["</quote> x", "</QUOTE > x", "</quote\n> x", "<quote> x"]) {
      const input = String(buildExtractionResponseParams("gpt-6-luna", body).input);
      const escapedBody = input.slice(input.indexOf("<quote>\n") + "<quote>\n".length, input.lastIndexOf("\n</quote>"));
      expect(escapedBody).not.toMatch(/<\s*\/?\s*quote\s*>/i);
    }
  });
});

describe("T3 verifier findings", () => {
  test("cache hit skips the guard with a guard.skipped_cache_hit log entry", async () => {
    const bodies = await loadS1QuoteBodies();
    const body = bodies.A ?? "";
    const fixture = await loadJsonFixture("responses/A.json");
    const extraction = extractionFromResponseFixture(fixture);
    const cacheDir = await freshTempDir("quoter-security-cache-");
    await cache.writeCachedExtraction(body, "gpt-6-luna", extraction, cacheDir);

    let decisionCalls = 0;
    let extractCalls = 0;
    const client: OpenAIClient = {
      async extractQuote() {
        extractCalls += 1;
        throw new Error("extractor must not be called on cache hit");
      },
      async askDecisions() {
        decisionCalls += 1;
        throw new Error("guard must not be called on cache hit");
      },
    };

    const result = await guardAndExtractQuote(
      client,
      { quoteId: "A", body },
      { model: "gpt-6-luna", cacheDir },
    );
    expect(result.status).toBe("extracted");
    expect(decisionCalls).toBe(0);
    expect(extractCalls).toBe(0);
    expect(result.logs.some((log) => log.rule === "guard.skipped_cache_hit")).toBe(true);
  });

  test("direct extractQuote does not populate the cache; only the guarded path writes it", async () => {
    const bodies = await loadS1QuoteBodies();
    const body = bodies.A ?? "";
    const cacheDir = await freshTempDir("quoter-security-write-");

    const direct = await createFixtureClient();
    const directResult = await extractQuote(
      direct.client,
      { quoteId: "A", body },
      { model: "gpt-6-luna", cacheDir },
    );
    expect(directResult.status).toBe("extracted");
    expect(await readdir(cacheDir)).toEqual([]);
    expect(await cache.readCachedExtraction(body, "gpt-6-luna", cacheDir)).toBeNull();

    const guarded = await createFixtureClient();
    const guardedResult = await guardAndExtractQuote(
      guarded.client,
      { quoteId: "A", body },
      { model: "gpt-6-luna", cacheDir },
    );
    expect(guardedResult.status).toBe("extracted");
    expect(guardedResult.logs.some((log) => log.rule === "guard.injection_decision")).toBe(true);
    expect(await cache.readCachedExtraction(body, "gpt-6-luna", cacheDir)).toEqual(
      extractionFromResponseFixture(await loadJsonFixture("responses/A.json")),
    );
  });

  test("api errors are labelled api_error, retried once, and log only error.name", async () => {
    let extractCalls = 0;
    const client: OpenAIClient = {
      async extractQuote() {
        extractCalls += 1;
        const error = new Error("HTTP 401 sk-secret-test-key");
        error.name = "AuthenticationError";
        throw error;
      },
      async askDecisions() {
        throw new Error("not used");
      },
    };
    const result = await extractQuote(
      client,
      { quoteId: "A", body: "1.200 kW COP, USD 185.000" },
      { cacheDir: null },
    );
    expect(extractCalls).toBe(2);
    expect(result.status).toBe("manual_review");
    if (result.status !== "manual_review") {
      throw new Error("Expected manual_review");
    }
    expect(result.reason).toBe("api_error");
    const attempts = result.logs.filter((log) => log.rule === "extractor.attempt");
    expect(attempts).toHaveLength(2);
    for (const log of attempts) {
      const recorded = log.result as { ok: boolean; reason?: string; errorName?: string };
      expect(recorded.ok).toBe(false);
      expect(recorded.reason).toBe("api_error");
      expect(recorded.errorName).toBe("AuthenticationError");
    }
    expect(JSON.stringify(result.logs)).not.toContain("sk-secret-test-key");
  });

  test("schema validation failures record usage for every attempt", async () => {
    let extractCalls = 0;
    const client: OpenAIClient = {
      async extractQuote() {
        extractCalls += 1;
        return {
          ok: false,
          reason: "schema_validation_failed",
          usage: { inputTokens: 10, outputTokens: 3 },
        };
      },
      async askDecisions() {
        throw new Error("not used");
      },
    };
    const usage = createUsageTracker();
    const result = await extractQuote(
      client,
      { quoteId: "A", body: "1.200 kW COP, USD 185.000" },
      { cacheDir: null, usage },
    );
    expect(extractCalls).toBe(2);
    expect(result.status).toBe("manual_review");
    if (result.status !== "manual_review") {
      throw new Error("Expected manual_review");
    }
    expect(result.reason).toBe("schema_validation_failed");
    const usageLogs = result.logs.filter((log) => log.rule === "usage.call");
    expect(usageLogs).toHaveLength(2);
    expect(usage.summary().responses.calls).toBe(2);
    expect(usage.summary().responses.inputTokens).toBe(20);
    expect(usage.summary().responses.outputTokens).toBe(6);
  });

  test("cache key includes the prompt/schema version constant", () => {
    const version = (cache as { EXTRACTION_CACHE_VERSION?: string }).EXTRACTION_CACHE_VERSION;
    expect(typeof version).toBe("string");
    const body = "A: 1.200 kW COP, USD 185.000";
    const expected = createHash("sha256")
      .update(`${version}\ngpt-6-luna\n${cache.normalizeQuoteBodyForCache(body)}`)
      .digest("hex");
    expect(cache.computeCacheKey(body, "gpt-6-luna")).toBe(expected);
  });
});
