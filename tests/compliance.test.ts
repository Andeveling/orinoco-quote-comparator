import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { evaluateCompliance } from "../src/rules/compliance";
import { ingestFile, ingestText } from "../src/input/ingest";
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
      return makeExtraction({ power: "1.200 kW COP", unit: "kW", regime: "COP" });
    case "B":
      return makeExtraction({ power: "1.500 kVA PRP", unit: "kVA", regime: "PRP" });
    default:
      return makeExtraction({ power: "1.250 kW COP", unit: "kW", regime: "COP" });
  }
}

function powerFieldFrom(body: string, fragment: string) {
  return validateExtraction(body, makeExtraction({ power: fragment })).fields.power;
}

describe("evaluateCompliance", () => {
  test("evaluates the S1 quotes: A Cumple, B No verificable, C Cumple", async () => {
    const { quotes, requirement } = await ingestFile(INPUT_PATH);

    for (const quote of quotes.filter((item) => ["A", "B", "C"].includes(item.id))) {
      const { fields } = validateExtraction(quote.body, s1Extraction(quote.id));
      const { result, log } = evaluateCompliance(fields.power, requirement);

      const expected = quote.id === "B" ? "No verificable" : "Cumple";
      expect(result.status).toBe(expected);
      expect(log.rule).toBe("compliance.power");
      expect(log.result).toMatchObject({ status: expected });
    }
  });

  test("returns No cumple below the minimum: 1.199 kW COP", async () => {
    const { requirement } = await ingestFile(INPUT_PATH);
    const power = powerFieldFrom("1.199 kW COP", "1.199 kW COP");

    const { result, log } = evaluateCompliance(power, requirement);

    expect(result.status).toBe("No cumple");
    expect(log.rule).toBe("compliance.power");
    expect(log.result).toMatchObject({ status: "No cumple" });
  });

  test("returns Cumple at exactly the minimum: 1.200 kW COP", async () => {
    const { requirement } = await ingestFile(INPUT_PATH);
    const power = powerFieldFrom("1.200 kW COP", "1.200 kW COP");

    const { result, log } = evaluateCompliance(power, requirement);

    expect(result.status).toBe("Cumple");
    expect(log.rule).toBe("compliance.power");
    expect(log.result).toMatchObject({ status: "Cumple" });
  });

  test("returns No verificable for kW PRP without assuming regime equivalence", async () => {
    const { requirement } = await ingestFile(INPUT_PATH);
    const power = powerFieldFrom("1.500 kW PRP", "1.500 kW PRP");

    const { result, log } = evaluateCompliance(power, requirement);

    expect(result.status).toBe("No verificable");
    expect(log.rule).toBe("compliance.power");
    expect(log.result).toMatchObject({ status: "No verificable" });
  });

  test("returns No verificable for missing or invalid power", async () => {
    const { requirement } = ingestText(
      "Caso ficticio: generador de al menos 1.200 kW COP. A: 1.200 kW COP. Cambio ficticio 1 EUR = 1,50 USD.",
    );

    const missing = evaluateCompliance(
      { fragment: null, value: null, status: "missing" },
      requirement,
    );
    expect(missing.result.status).toBe("No verificable");
    expect(missing.log.rule).toBe("compliance.power");
    expect(missing.log.result).toMatchObject({ status: "No verificable" });

    const invalid = evaluateCompliance(
      { fragment: "potencia desconocida", value: null, status: "invalid" },
      requirement,
    );
    expect(invalid.result.status).toBe("No verificable");
    expect(invalid.log.rule).toBe("compliance.power");
    expect(invalid.log.result).toMatchObject({ status: "No verificable" });
  });
});
