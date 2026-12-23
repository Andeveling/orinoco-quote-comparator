import { describe, expect, test } from "bun:test";
import { join } from "node:path";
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
    price: field(fragments.price ?? null),
    delivery: field(fragments.delivery ?? null),
    warranty: field(fragments.warranty ?? null),
    duplicate_of: field(fragments.duplicate_of ?? null),
  };
}

function expectValidationLog(
  log: { rule: string; input: unknown; result: unknown },
  body: string,
  extraction: QuoteExtraction,
  fields: unknown,
) {
  expect(log.rule).toBe("validator.fragments");
  expect(log.input).toEqual({ body, extraction });
  expect(log.result).toEqual({ fields });
}

describe("validateExtraction", () => {
  test("validates the S1 quotes with parsed values and traceable fragments", async () => {
    const { quotes } = await ingestFile(INPUT_PATH);
    const bodies = Object.fromEntries(quotes.map((quote) => [quote.id, quote.body]));

    const a = bodies["A"] ?? "";
    const aExtraction = makeExtraction({
      power: "1.200 kW COP",
      price: "USD 185.000",
      delivery: "entrega 21 días",
      warranty: "garantía 12 meses",
    });
    const validatedA = validateExtraction(a, aExtraction);
    expect(validatedA.fields.power).toEqual({
      fragment: "1.200 kW COP",
      value: { amount: 1200, unit: "kW", regime: "COP" },
      status: "ok",
    });
    expect(validatedA.fields.unit.value).toBe("kW");
    expect(validatedA.fields.regime.value).toBe("COP");
    expect(validatedA.fields.price).toEqual({
      fragment: "USD 185.000",
      value: { amount: 185000, currency: "USD" },
      status: "ok",
    });
    expect(validatedA.fields.currency.value).toBe("USD");
    expect(validatedA.fields.delivery.value).toBe(21);
    expect(validatedA.fields.warranty.value).toBe(12);
    expect(validatedA.fields.duplicate_of.status).toBe("missing");
    expectValidationLog(validatedA.log, a, aExtraction, validatedA.fields);

    const b = bodies["B"] ?? "";
    const bExtraction = makeExtraction({
      power: "1.500 kVA PRP",
      price: "USD 160.000",
      delivery: "entrega 14 días",
    });
    const validatedB = validateExtraction(b, bExtraction);
    expect(validatedB.fields.power).toEqual({
      fragment: "1.500 kVA PRP",
      value: { amount: 1500, unit: "kVA", regime: "PRP" },
      status: "ok",
    });
    expect(validatedB.fields.warranty).toEqual({
      fragment: null,
      value: null,
      status: "missing",
    });
    expectValidationLog(validatedB.log, b, bExtraction, validatedB.fields);

    const c = bodies["C"] ?? "";
    const cExtraction = makeExtraction({
      power: "1.250 kW COP",
      price: "EUR 170.000",
      delivery: "entrega 35 días",
      warranty: "garantía no indicada",
    });
    const validatedC = validateExtraction(c, cExtraction);
    expect(validatedC.fields.price).toEqual({
      fragment: "EUR 170.000",
      value: { amount: 170000, currency: "EUR" },
      status: "ok",
    });
    expect(validatedC.fields.warranty).toEqual({
      fragment: "garantía no indicada",
      value: null,
      status: "missing",
    });
    expectValidationLog(validatedC.log, c, cExtraction, validatedC.fields);

    const a2 = bodies["A2"] ?? "";
    const a2Extraction = makeExtraction({ duplicate_of: "copia exacta de A" });
    const validatedA2 = validateExtraction(a2, a2Extraction);
    expect(validatedA2.fields.duplicate_of).toEqual({
      fragment: "copia exacta de A",
      value: "copia exacta de A",
      status: "ok",
    });
    expect(validatedA2.fields.power.status).toBe("missing");
    expect(validatedA2.fields.price.status).toBe("missing");
    expect(validatedA2.fields.warranty.status).toBe("missing");
    expectValidationLog(validatedA2.log, a2, a2Extraction, validatedA2.fields);
  });

  test("marks a fragment that is not in the body as invalid", () => {
    const body = "1.200 kW COP, USD 185.000, entrega 21 días, garantía 12 meses";
    const extraction = makeExtraction({
      power: "1.200 kW COP",
      warranty: "garantía 24 meses",
    });
    const { fields, log } = validateExtraction(body, extraction);

    expect(fields.warranty).toEqual({
      fragment: "garantía 24 meses",
      value: null,
      status: "invalid",
    });
    expectValidationLog(log, body, extraction, fields);
  });

  test("marks an unparseable fragment as invalid without guessing a value", () => {
    const body = "potencia desconocida, USD 185.000";
    const extraction = makeExtraction({
      power: "potencia desconocida",
      price: "USD 185.000",
    });
    const { fields, log } = validateExtraction(body, extraction);

    expect(fields.power).toEqual({
      fragment: "potencia desconocida",
      value: null,
      status: "invalid",
    });
    expect(fields.unit.status).toBe("missing");
    expect(fields.regime.status).toBe("missing");
    expect(fields.price.status).toBe("ok");
    expectValidationLog(log, body, extraction, fields);
  });

  test("marks derived unit/regime/currency missing when the composite fragment lacks them", () => {
    const body = "A: 1.200, precio 185.000, entrega 21 días, garantía 12 meses";
    const extraction = makeExtraction({
      power: "1.200",
      price: "185.000",
      delivery: "entrega 21 días",
      warranty: "garantía 12 meses",
    });
    const { fields } = validateExtraction(body, extraction);

    expect(fields.power.status).toBe("invalid");
    expect(fields.unit).toEqual({ fragment: "1.200", value: null, status: "missing" });
    expect(fields.regime).toEqual({ fragment: "1.200", value: null, status: "missing" });
    expect(fields.price.status).toBe("invalid");
    expect(fields.currency).toEqual({ fragment: "185.000", value: null, status: "missing" });
  });

  test("accepts fragments differing only by whitespace, case and typographic quotes", () => {
    const body = 'A2: 1.200 kW COP, copia “exacta” de A';
    const extraction = makeExtraction({
      power: "  1.200   KW   COP ",
      duplicate_of: '  COPIA   "EXACTA"   DE   A ',
    });
    const { fields, log } = validateExtraction(body, extraction);

    expect(fields.power).toEqual({
      fragment: "  1.200   KW   COP ",
      value: { amount: 1200, unit: "kW", regime: "COP" },
      status: "ok",
    });
    expect(fields.duplicate_of).toEqual({
      fragment: '  COPIA   "EXACTA"   DE   A ',
      value: 'COPIA   "EXACTA"   DE   A',
      status: "ok",
    });
    expectValidationLog(log, body, extraction, fields);
  });

  test.each([
    ["dot-grouped", "1.200 kW COP, USD 185.000", "200 kW COP", "USD 185"],
    ["still grouped", "11.200 kW COP, USD 185.000.000", "1.200 kW COP", "USD 185.000"],
    ["space-grouped", "1 200 kW COP, USD 185 000", "200 kW COP", "USD 185"],
    ["apostrophe-grouped", "1’200 kW COP, USD 185'000", "200 kW COP", "USD 185"],
    ["range", "1.000-1.200 kW COP, USD 185.000–190.000", "1.200 kW COP", "USD 185.000"],
    ["mid-digit", "1200 kW COP, USD 185000", "200 kW COP", "USD 185"],
  ])("rejects fragments that slice a longer number: %s", (_name, body, power, price) => {
    const { fields } = validateExtraction(body, makeExtraction({ power, price }));
    expect(fields.power).toEqual({ fragment: power, value: null, status: "invalid" });
    expect(fields.price).toEqual({ fragment: price, value: null, status: "invalid" });
  });

  test.each([
    ["USD 185 mil", "USD 185"],
    ["USD 1,2 millones", "USD 1,2"],
  ])("rejects a price that drops its magnitude word: %s", (body, price) => {
    const { fields } = validateExtraction(body, makeExtraction({ price }));
    expect(fields.price).toEqual({ fragment: price, value: null, status: "invalid" });
  });

  test.each([
    ["also present inside a longer number", "Modelo 1.200 kW COP o 200 kW COP. USD 185.000.", "200 kW COP", 200],
    ["next to numbers on other lines", "Opción 2\n1.200 kW COP\nUSD 185.000\n210 días", "1.200 kW COP", 1200],
    ["followed by a spaced dash", "1.200 kW COP - USD 185.000 - 21 días", "1.200 kW COP", 1200],
  ])("accepts whole numbers %s", (_name, body, power, amount) => {
    const { fields } = validateExtraction(body, makeExtraction({ power, price: "USD 185.000" }));
    expect(fields.power.value?.amount).toBe(amount);
    expect(fields.price.value?.amount).toBe(185000);
  });
});
