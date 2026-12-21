import { z } from "zod";

const fragmentSchema = z.object({
  fragment: z
    .string()
    .nullable()
    .describe(
      "Literal contiguous fragment copied verbatim from the quote text, or null when the field is not mentioned.",
    ),
});

function fieldFragmentSchema(description: string) {
  return fragmentSchema.describe(description);
}

/**
 * Structured Outputs schema for one quote extraction.
 * Every field is required and nullable so the model returns an explicit
 * literal source fragment (or null when the value is not mentioned).
 * Composite fields are kept contiguous exactly as written so deterministic
 * parsing derives unit, regime and currency from the same fragment.
 */
export const quoteExtractionSchema = z.object({
  power: fieldFragmentSchema(
    'Literal contiguous fragment with amount, unit and regime exactly as written, e.g. "1.200 kW COP" or "1.500 kVA PRP". Never split the number, unit and regime.',
  ),
  price: fieldFragmentSchema(
    'Literal contiguous fragment with currency and amount exactly as written, e.g. "USD 185.000" or "EUR 170.000". Never split the currency and amount.',
  ),
  delivery: fieldFragmentSchema(
    'Literal contiguous fragment with the delivery period exactly as written, e.g. "entrega 21 días".',
  ),
  warranty: fieldFragmentSchema(
    'Literal contiguous fragment with the warranty exactly as written, e.g. "garantía 12 meses" or "garantía no indicada".',
  ),
  duplicate_of: fieldFragmentSchema(
    'Literal contiguous fragment declaring a duplicate, e.g. "copia exacta de A".',
  ),
});

export type QuoteExtraction = z.infer<typeof quoteExtractionSchema>;

export const powerUnits = ["kW", "kVA"] as const;
export type PowerUnit = (typeof powerUnits)[number];

export const regimes = ["COP", "PRP"] as const;
export type Regime = (typeof regimes)[number];

export const currencies = ["USD", "EUR"] as const;
export type Currency = (typeof currencies)[number];

export interface Power {
  amount: number;
  unit: PowerUnit;
  regime: Regime;
}

export interface Money {
  amount: number;
  currency: Currency;
}

export type Days = number;
export type Months = number;

export type FieldStatus = "ok" | "missing" | "invalid";

export interface FieldResult<T> {
  fragment: string | null;
  value: T | null;
  status: FieldStatus;
}

export interface DecisionLogEntry {
  rule: string;
  input: unknown;
  result: unknown;
}
