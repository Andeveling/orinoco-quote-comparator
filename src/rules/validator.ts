import {
  type Currency,
  type Days,
  type DecisionLogEntry,
  type FieldResult,
  type Money,
  type Months,
  type Power,
  type PowerUnit,
  type QuoteExtraction,
  type Regime,
} from "../types";
import {
  isExplicitlyNotInformed,
  parseDeliveryDays,
  parseMoney,
  parsePower,
  parseWarrantyMonths,
} from "../input/parse";

export interface ValidatedQuote {
  power: FieldResult<Power>;
  unit: FieldResult<PowerUnit>;
  regime: FieldResult<Regime>;
  price: FieldResult<Money>;
  currency: FieldResult<Currency>;
  delivery: FieldResult<Days>;
  warranty: FieldResult<Months>;
  duplicate_of: FieldResult<string>;
}

const QUOTES_SINGLE = /[\u2018\u2019\u201a\u201b\u2032\u00b4]/g;
const QUOTES_DOUBLE = /[\u201c\u201d\u201e\u201f\u2033\u00ab\u00bb\u2039\u203a]/g;

function normalizeForFragmentMatch(value: string): string {
  return value
    .replace(QUOTES_SINGLE, "'")
    .replace(QUOTES_DOUBLE, '"')
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const STARTS_MID_WORD = /[\p{L}\d]$/u;
const ENDS_MID_WORD = /^[\p{L}\d]/u;
// Grouping, decimal and range characters that join two digits.
const JOINED_BEFORE = /\d[.,'\-–—]$/;
const JOINED_AFTER = /^[.,'\-–—]\d/;
// A space only joins digits when it separates a three-digit group ("185 000").
const SPACE_GROUP_START = /^\d{3}(?!\d)/;
const SPACE_GROUP_END = /(?:^|[^\d.,])\d{1,3}$/;
const MAGNITUDE_AFTER = /^\s(?:mil|mill[oó]n(?:es)?|k|m|mm)(?![\p{L}\d])/u;

function cutsStart(before: string, fragment: string): boolean {
  if (/^[\p{L}\d]/u.test(fragment) && STARTS_MID_WORD.test(before)) {
    return true;
  }
  return (
    /^\d/.test(fragment) &&
    (JOINED_BEFORE.test(before) || (/\d\s$/.test(before) && SPACE_GROUP_START.test(fragment)))
  );
}

function cutsEnd(fragment: string, after: string): boolean {
  if (/[\p{L}\d]$/u.test(fragment) && ENDS_MID_WORD.test(after)) {
    return true;
  }
  return (
    /\d$/.test(fragment) &&
    (JOINED_AFTER.test(after) ||
      MAGNITUDE_AFTER.test(after) ||
      (SPACE_GROUP_END.test(fragment) && /^\s\d{3}(?!\d)/.test(after)))
  );
}

/**
 * A fragment only counts as a source reference when at least one occurrence is
 * not a slice of a longer number or word: "200 kW COP" must not match inside
 * "1.200 kW COP".
 */
function containsWholeFragment(body: string, fragment: string): boolean {
  for (let at = body.indexOf(fragment); at !== -1; at = body.indexOf(fragment, at + 1)) {
    const before = body.slice(0, at);
    const after = body.slice(at + fragment.length);
    if (!cutsStart(before, fragment) && !cutsEnd(fragment, after)) {
      return true;
    }
  }
  return false;
}

interface ValidateOptions {
  treatAsMissing?: (fragment: string) => boolean;
}

function validateField<T>(
  raw: string | null,
  bodyNormalized: string,
  parse: (fragment: string) => T | null,
  options: ValidateOptions = {},
): FieldResult<T> {
  if (raw === null) {
    return { fragment: null, value: null, status: "missing" };
  }
  const normalized = normalizeForFragmentMatch(raw);
  if (normalized === "" || !containsWholeFragment(bodyNormalized, normalized)) {
    return { fragment: raw, value: null, status: "invalid" };
  }
  if (options.treatAsMissing?.(raw)) {
    return { fragment: raw, value: null, status: "missing" };
  }
  const value = parse(raw);
  if (value === null) {
    return { fragment: raw, value: null, status: "invalid" };
  }
  return { fragment: raw, value, status: "ok" };
}

/**
 * unit, regime and currency are no longer extracted separately: they are
 * derived deterministically from the composite power/price fragments. When
 * the composite fragment lacks one of them, the derived field stays missing.
 */
function derivedField<T>(fragment: string | null, value: T | null): FieldResult<T> {
  if (value === null) {
    return { fragment, value: null, status: "missing" };
  }
  return { fragment, value, status: "ok" };
}

export function validateExtraction(
  body: string,
  extraction: QuoteExtraction,
): { fields: ValidatedQuote; log: DecisionLogEntry } {
  const bodyNormalized = normalizeForFragmentMatch(body);

  const power = validateField(extraction.power.fragment, bodyNormalized, parsePower);
  const price = validateField(extraction.price.fragment, bodyNormalized, parseMoney);

  const fields: ValidatedQuote = {
    power,
    unit: derivedField(power.fragment, power.value?.unit ?? null),
    regime: derivedField(power.fragment, power.value?.regime ?? null),
    price,
    currency: derivedField(price.fragment, price.value?.currency ?? null),
    delivery: validateField(extraction.delivery.fragment, bodyNormalized, parseDeliveryDays),
    warranty: validateField(
      extraction.warranty.fragment,
      bodyNormalized,
      parseWarrantyMonths,
      { treatAsMissing: isExplicitlyNotInformed },
    ),
    duplicate_of: validateField(
      extraction.duplicate_of.fragment,
      bodyNormalized,
      (fragment) => fragment.trim(),
    ),
  };

  const log: DecisionLogEntry = {
    rule: "validator.fragments",
    input: { body, extraction },
    result: { fields },
  };

  return { fields, log };
}
