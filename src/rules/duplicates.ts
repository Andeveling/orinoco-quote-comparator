import { createHash } from "node:crypto";
import type { DecisionLogEntry } from "../types";
import type { ValidatedQuote } from "./validator";

export interface DuplicateParticipant {
  id: string;
  fields: ValidatedQuote;
}

export interface DuplicateFinding {
  id: string;
  duplicateOf: string;
  rule: "declared" | "hash";
  hash?: string;
}

export interface DuplicateReview {
  id: string;
  referencedId: string | null;
  reason: string;
}

export interface DuplicateDetectionResult {
  duplicates: DuplicateFinding[];
  excluded: string[];
  needsReview: DuplicateReview[];
}

// Includes the derived unit/regime/currency fields so the fingerprint covers
// the fully parsed, normalized quote data.
const HASH_FIELDS = [
  "power",
  "unit",
  "regime",
  "price",
  "currency",
  "delivery",
  "warranty",
] as const;

export function extractReferencedId(fragment: string): string | null {
  const matches = [...fragment.matchAll(/\b(?:de|del|of)\s+([A-Za-z][A-Za-z0-9]*)\b/gi)];
  const match = matches.at(-1);
  return match?.[1] ? match[1].toUpperCase() : null;
}

function normalizedFields(fields: ValidatedQuote): Record<string, unknown> {
  const normalized: Record<string, unknown> = {};
  for (const field of HASH_FIELDS) {
    const result = fields[field];
    normalized[field] = result.status === "ok" ? result.value : null;
  }
  return normalized;
}

function hasAnyValue(normalized: Record<string, unknown>): boolean {
  return Object.values(normalized).some((value) => value !== null);
}

export function detectDuplicates(quotes: DuplicateParticipant[]): {
  result: DuplicateDetectionResult;
  log: DecisionLogEntry;
} {
  const ids = new Set(quotes.map((quote) => quote.id));
  const duplicates: DuplicateFinding[] = [];
  const excluded: string[] = [];
  const needsReview: DuplicateReview[] = [];
  const excludedSet = new Set<string>();

  for (const quote of quotes) {
    const duplicateOf = quote.fields.duplicate_of;
    if (duplicateOf.status !== "ok" || duplicateOf.value === null) {
      continue;
    }
    const referencedId = extractReferencedId(duplicateOf.value);
    if (referencedId !== null && referencedId !== quote.id && ids.has(referencedId)) {
      duplicates.push({ id: quote.id, duplicateOf: referencedId, rule: "declared" });
      excluded.push(quote.id);
      excludedSet.add(quote.id);
      continue;
    }
    const reason =
      referencedId === null
        ? "could not extract referenced quote ID"
        : referencedId === quote.id
          ? "quote references itself"
          : `unknown referenced quote ID: ${referencedId}`;
    needsReview.push({ id: quote.id, referencedId, reason });
  }

  const hashOwner = new Map<string, string>();
  for (const quote of quotes) {
    if (excludedSet.has(quote.id)) {
      continue;
    }
    const normalized = normalizedFields(quote.fields);
    if (!hasAnyValue(normalized)) {
      continue;
    }
    const hash = createHash("sha256").update(JSON.stringify(normalized)).digest("hex");
    const owner = hashOwner.get(hash);
    if (owner !== undefined) {
      duplicates.push({ id: quote.id, duplicateOf: owner, rule: "hash", hash });
      excluded.push(quote.id);
      excludedSet.add(quote.id);
    } else {
      hashOwner.set(hash, quote.id);
    }
  }

  const result: DuplicateDetectionResult = { duplicates, excluded, needsReview };
  const log: DecisionLogEntry = {
    rule: "duplicates.detect",
    input: {
      quotes: quotes.map((quote) => ({
        id: quote.id,
        duplicate_of: quote.fields.duplicate_of.value,
      })),
    },
    result,
  };

  return { result, log };
}
