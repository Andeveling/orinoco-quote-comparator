import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  DEFAULT_CACHE_DIR,
  computeCacheKey,
  normalizeQuoteBodyForCache,
  readCachedExtraction,
  writeCachedExtraction,
} from "../src/ai/cache";
import type { QuoteExtraction } from "../src/types";

const tempDirs: string[] = [];

async function freshTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "quoter-cache-test-"));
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

const extraction: QuoteExtraction = {
  power: { fragment: "1.200 kW COP" },
  unit: { fragment: "kW" },
  regime: { fragment: "COP" },
  price: { fragment: "USD 185.000" },
  currency: { fragment: "USD" },
  delivery: { fragment: "entrega 21 días" },
  warranty: { fragment: "garantía 12 meses" },
  duplicate_of: { fragment: null },
};

describe("cache (S14, RF-02)", () => {
  test("normalizes body without ID/whitespace and includes model in the sha256 key", () => {
    expect(normalizeQuoteBodyForCache("  A:   1.200 kW COP,\n USD 185.000  ")).toBe(
      "1.200 kW COP, USD 185.000",
    );
    expect(computeCacheKey("A: 1.200 kW COP, USD 185.000", "gpt-6-luna")).toBe(
      computeCacheKey("B:1.200   kW COP, USD 185.000", "gpt-6-luna"),
    );
    expect(computeCacheKey("A: body", "gpt-6-luna")).not.toBe(
      computeCacheKey("A: body", "another-model"),
    );
    expect(computeCacheKey("A: body", "gpt-6-luna")).not.toBe(
      computeCacheKey("A: different", "gpt-6-luna"),
    );
    expect(computeCacheKey("A: body", "gpt-6-luna")).toMatch(/^[a-f0-9]{64}$/);
    expect(DEFAULT_CACHE_DIR).toBe(".cache");
  });

  test("writes extraction JSON under the cache directory and reads it back by normalized body", async () => {
    const dir = await freshTempDir();
    const path = await writeCachedExtraction("A: body text", "gpt-6-luna", extraction, dir);
    const key = computeCacheKey("A: body text", "gpt-6-luna");

    expect(path).toBe(join(dir, `${key}.json`));
    expect(await readdir(dir)).toEqual([`${key}.json`]);
    expect(JSON.parse(await readFile(path, "utf8"))).toEqual(extraction);
    expect(await readCachedExtraction("B:   body   text", "gpt-6-luna", dir)).toEqual(extraction);
    expect(await readCachedExtraction("A: body text", "other-model", dir)).toBeNull();
  });

  test("returns null for missing, malformed, or schema-invalid cache entries", async () => {
    const dir = await freshTempDir();
    const key = computeCacheKey("A: body text", "gpt-6-luna");

    expect(await readCachedExtraction("A: body text", "gpt-6-luna", dir)).toBeNull();
    await writeFile(join(dir, `${key}.json`), "{not json", "utf8");
    expect(await readCachedExtraction("A: body text", "gpt-6-luna", dir)).toBeNull();
    await writeFile(join(dir, `${key}.json`), JSON.stringify({ power: "bad" }), "utf8");
    expect(await readCachedExtraction("A: body text", "gpt-6-luna", dir)).toBeNull();
  });
});
