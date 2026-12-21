import type { DecisionLogEntry } from "../types";
import type { ValidatedQuote } from "./validator";

export const REQUIRED_FIELDS = [
  "power",
  "unit",
  "regime",
  "price",
  "currency",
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

  const result: MissingFieldsResult = { missing, invalid };
  const log: DecisionLogEntry = {
    rule: "missing.required-fields",
    input: { quoteId, statuses },
    result,
  };

  return { result, log };
}
