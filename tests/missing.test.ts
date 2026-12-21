import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { ingestFile } from "../src/input/ingest";
import { findMissingFields, REQUIRED_FIELDS, type RequiredField } from "../src/rules/missing";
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
    default:
      return makeExtraction({
        power: "1.250 kW COP",
        unit: "kW",
        regime: "COP",
        price: "EUR 170.000",
        currency: "EUR",
        delivery: "entrega 35 días",
        warranty: "garantía no indicada",
      });
  }
}

describe("findMissingFields", () => {
  test("exposes the required fields list", () => {
    expect([...REQUIRED_FIELDS]).toEqual([
      "power",
      "unit",
      "regime",
      "price",
      "currency",
      "delivery",
      "warranty",
    ]);
  });

  test("reports B and C missing warranty on S1 and A complete", async () => {
    const { quotes } = await ingestFile(INPUT_PATH);
    const bodies = Object.fromEntries(quotes.map((quote) => [quote.id, quote.body]));

    for (const id of ["A", "B", "C"]) {
      const body = bodies[id] ?? "";
      const fields = validateExtraction(body, s1Extraction(id)).fields;
      const { result, log } = findMissingFields(fields, id);

      const expected: RequiredField[] = id === "A" ? [] : ["warranty"];
      expect(result.missing).toEqual(expected);
      expect(result.invalid).toEqual([]);
      expect(log.rule).toBe("missing.required-fields");
      expect(log.input).toMatchObject({ quoteId: id });
      expect(log.result).toEqual(result);
    }
  });

  test("treats an invalid fragment field as missing and lists it as invalid", () => {
    const body = "1.200 kW COP, USD 185.000, entrega 21 días, garantía 12 meses";
    const fields = validateExtraction(
      body,
      makeExtraction({
        power: "1.200 kW COP",
        unit: "kW",
        regime: "COP",
        price: "USD 185.000",
        currency: "USD",
        delivery: "entrega 21 días",
        warranty: "garantía 24 meses",
      }),
    ).fields;

    const { result, log } = findMissingFields(fields, "A");

    expect(result.missing).toEqual(["warranty"]);
    expect(result.invalid).toEqual(["warranty"]);
    expect(log.rule).toBe("missing.required-fields");
    expect(log.input).toMatchObject({ quoteId: "A" });
    expect(log.result).toEqual(result);
  });
});
