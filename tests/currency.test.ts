import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { convertToUsd } from "../src/rules/currency";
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

describe("convertToUsd", () => {
  test("converts C from EUR 170.000 to USD 187.000 using the rate read from S1 and logs rate, fragment and result", async () => {
    const { rate, quotes } = await ingestFile(INPUT_PATH);
    const cBody = quotes.find((quote) => quote.id === "C")?.body ?? "";
    const fields = validateExtraction(
      cBody,
      makeExtraction({ price: "EUR 170.000", currency: "EUR" }),
    ).fields;
    const price = fields.price.value;
    expect(price).not.toBeNull();

    const { result, log } = convertToUsd(
      { amount: price?.amount ?? 0, currency: price?.currency ?? "" },
      rate,
    );

    expect(result.amountUsd).toBe(187000);
    expect(Object.is(result.amountUsd, 187000)).toBe(true);
    expect(result.reason).toBeNull();
    expect(result.rateValue).toBe(1.1);
    expect(result.rateFragment).toBe("1 EUR = 1,10 USD");
    expect(log).toEqual({
      rule: "currency.convert",
      input: {
        amount: 170000,
        currency: "EUR",
        rate: { from: "EUR", to: "USD", value: 1.1, fragment: "1 EUR = 1,10 USD" },
      },
      result: { amountUsd: 187000, reason: null },
    });
  });

  test("keeps A's USD 185.000 unchanged and logs the decision", async () => {
    const { rate, quotes } = await ingestFile(INPUT_PATH);
    const aBody = quotes.find((quote) => quote.id === "A")?.body ?? "";
    const fields = validateExtraction(
      aBody,
      makeExtraction({ price: "USD 185.000", currency: "USD" }),
    ).fields;
    const price = fields.price.value;
    expect(price).not.toBeNull();

    const { result, log } = convertToUsd(
      { amount: price?.amount ?? 0, currency: price?.currency ?? "" },
      rate,
    );

    expect(result.amountUsd).toBe(185000);
    expect(result.reason).toBeNull();
    expect(log).toEqual({
      rule: "currency.convert",
      input: {
        amount: 185000,
        currency: "USD",
        rate: { from: "EUR", to: "USD", value: 1.1, fragment: "1 EUR = 1,10 USD" },
      },
      result: { amountUsd: 185000, reason: null },
    });
  });

  test("returns null and logs the decision for an unknown currency", async () => {
    const { rate } = await ingestFile(INPUT_PATH);

    const { result, log } = convertToUsd({ amount: 1000, currency: "GBP" }, rate);

    expect(result.amountUsd).toBeNull();
    expect(result.reason).toBe("unknown currency");
    expect(log).toEqual({
      rule: "currency.convert",
      input: {
        amount: 1000,
        currency: "GBP",
        rate: { from: "EUR", to: "USD", value: 1.1, fragment: "1 EUR = 1,10 USD" },
      },
      result: { amountUsd: null, reason: "unknown currency" },
    });
  });

  test("rounds converted amounts to cents without float drift", async () => {
    const { rate } = await ingestFile(INPUT_PATH);

    const { result, log } = convertToUsd({ amount: 10.05, currency: "EUR" }, rate);

    expect(result.amountUsd).toBe(11.06);
    expect(result.reason).toBeNull();
    expect(log.rule).toBe("currency.convert");
    expect(log.result).toEqual({ amountUsd: 11.06, reason: null });
  });
});
