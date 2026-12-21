import type { DecisionLogEntry } from "../types";
import type { ValidatedQuote } from "./validator";

export const REQUIRED_FIELDS = [
  "power",
  "price",
  "delivery",
  "warranty",
] as const;

export type RequiredField = (typeof REQUIRED_FIELDS)[number];

export interface MissingFieldsResult {
  missing: RequiredField[];
  invalid: RequiredField[];
}

export function findMissingFields(
  fields: ValidatedQuote,
  quoteId: string | null = null,
): { result: MissingFieldsResult; log: DecisionLogEntry } {
  const missing: RequiredField[] = [];
  const invalid: RequiredField[] = [];
  const statuses: Record<string, string> = {};

  for (const field of REQUIRED_FIELDS) {
    const status = fields[field].status;
    statuses[field] = status;
    if (status !== "ok") {
      missing.push(field);
      if (status === "invalid") {
        invalid.push(field);
      }
    }
  }

  // unit, regime and currency are derived from the composite fragments; keep
  // their status observable when a fragment lacks them.
  statuses.unit = fields.unit.status;
  statuses.regime = fields.regime.status;
  statuses.currency = fields.currency.status;

  const result: MissingFieldsResult = { missing, invalid };
  const log: DecisionLogEntry = {
    rule: "missing.required-fields",
    input: { quoteId, statuses },
    result,
  };

  return { result, log };
}
