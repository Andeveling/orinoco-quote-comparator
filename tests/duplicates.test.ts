import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { detectDuplicates } from "../src/rules/duplicates";
import { ingestFile } from "../src/input/ingest";
import type { QuoteExtraction } from "../src/types";
import { validateExtraction } from "../src/rules/validator";

const INPUT_PATH = join(import.meta.dir, "..", "input.md");

const field = (fragment: string | null) => ({ fragment });

function makeExtraction(
  fragments: Partial<Record<keyof QuoteExtraction, string | null>>,
): QuoteExtraction {
  return {
    power: field(fragments.power ?? null),
    unit: field(fragments.unit ?? null),
    regime: field(fragments.regime ?? null),
    price: field(fragments.price ?? null),
    currency: field(fragments.currency ?? null),
    delivery: field(fragments.delivery ?? null),
    warranty: field(fragments.warranty ?? null),
    duplicate_of: field(fragments.duplicate_of ?? null),
  };
}

function s1Extraction(id: string): QuoteExtraction {
  switch (id) {
    case "A":
      return makeExtraction({
        power: "1.200 kW COP",
        unit: "kW",
        regime: "COP",
        price: "USD 185.000",
        currency: "USD",
        delivery: "entrega 21 días",
        warranty: "garantía 12 meses",
      });
    case "B":
      return makeExtraction({
        power: "1.500 kVA PRP",
        unit: "kVA",
        regime: "PRP",
        price: "USD 160.000",
        currency: "USD",
        delivery: "entrega 14 días",
      });
    case "C":
      return makeExtraction({
        power: "1.250 kW COP",
        unit: "kW",
        regime: "COP",
        price: "EUR 170.000",
        currency: "EUR",
        delivery: "entrega 35 días",
        warranty: "garantía no indicada",
      });
    default:
      return makeExtraction({ duplicate_of: "copia exacta de A" });
  }
}

function expectDuplicatesLog(log: { rule: string; input: unknown; result: unknown }, result: unknown) {
  expect(log.rule).toBe("duplicates.detect");
  expect(log.input).toHaveProperty("quotes");
  expect(log.result).toEqual(result);
}

describe("detectDuplicates", () => {
  test("excludes A2 as a declared duplicate of A and does not fire the hash rule on S1", async () => {
    const { quotes } = await ingestFile(INPUT_PATH);
    const participants = quotes.map((quote) => ({
      id: quote.id,
      fields: validateExtraction(quote.body, s1Extraction(quote.id)).fields,
    }));

    const { result, log } = detectDuplicates(participants);

    expect(result.duplicates).toEqual([{ id: "A2", duplicateOf: "A", rule: "declared" }]);
    expect(result.excluded).toEqual(["A2"]);
    expect(result.needsReview).toEqual([]);
    expectDuplicatesLog(log, result);
  });

  test("flags an unknown referenced ID for human review without excluding the quote", () => {
    const body = "copia exacta de Z";
    const fields = validateExtraction(body, makeExtraction({ duplicate_of: "copia exacta de Z" })).fields;

    const { result, log } = detectDuplicates([{ id: "D", fields }]);

    expect(result.duplicates).toEqual([]);
    expect(result.excluded).toEqual([]);
    expect(result.needsReview).toEqual([
      {
        id: "D",
        referencedId: "Z",
        reason: "unknown referenced quote ID: Z",
      },
    ]);
    expectDuplicatesLog(log, result);
  });

  test("uses a sha256 hash of normalized parsed fields to detect literal repeats", () => {
    const body = "1.200 kW COP, USD 185.000, entrega 21 días, garantía 12 meses";
    const extraction = makeExtraction({
      power: "1.200 kW COP",
      unit: "kW",
      regime: "COP",
      price: "USD 185.000",
      currency: "USD",
      delivery: "entrega 21 días",
      warranty: "garantía 12 meses",
    });
    const fieldsX = validateExtraction(body, extraction).fields;
    const fieldsY = validateExtraction(body, extraction).fields;

    const { result, log } = detectDuplicates([
      { id: "X", fields: fieldsX },
      { id: "Y", fields: fieldsY },
    ]);

    expect(result.duplicates).toHaveLength(1);
    expect(result.duplicates[0]).toMatchObject({ id: "Y", duplicateOf: "X", rule: "hash" });
    expect(result.duplicates[0]?.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(result.excluded).toEqual(["Y"]);
    expect(result.needsReview).toEqual([]);
    expectDuplicatesLog(log, result);
  });
});
