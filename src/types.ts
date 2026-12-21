import { z } from "zod";

const fieldFragmentSchema = z.object({
  fragment: z.string().nullable(),
});

/**
 * Structured Outputs schema for one quote extraction.
 * Every field is required and nullable so the model returns an explicit
 * literal source fragment (or null when the value is not mentioned).
 */
export const quoteExtractionSchema = z.object({
  power: fieldFragmentSchema,
  unit: fieldFragmentSchema,
  regime: fieldFragmentSchema,
  price: fieldFragmentSchema,
  currency: fieldFragmentSchema,
  delivery: fieldFragmentSchema,
  warranty: fieldFragmentSchema,
  duplicate_of: fieldFragmentSchema,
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
