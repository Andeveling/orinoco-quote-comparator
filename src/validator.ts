import {
  currencies,
  powerUnits,
  regimes,
  type Currency,
  type Days,
  type FieldResult,
  type Money,
  type Months,
  type Power,
  type PowerUnit,
  type QuoteExtraction,
  type Regime,
} from "./schema";
import {
  isExplicitlyNotInformed,
  parseDeliveryDays,
  parseMoney,
  parsePower,
  parseWarrantyMonths,
} from "./parse";

export interface DecisionLogEntry {
  rule: string;
  input: unknown;
  result: unknown;
}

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
  if (normalized === "" || !bodyNormalized.includes(normalized)) {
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

function parseUnit(fragment: string): PowerUnit | null {
  const needle = fragment.trim().toLowerCase();
  return powerUnits.find((unit) => unit.toLowerCase() === needle) ?? null;
}

function parseRegime(fragment: string): Regime | null {
  const needle = fragment.trim().toLowerCase();
  return regimes.find((regime) => regime.toLowerCase() === needle) ?? null;
}

function parseCurrency(fragment: string): Currency | null {
  const needle = fragment.trim().toLowerCase();
  return currencies.find((currency) => currency.toLowerCase() === needle) ?? null;
}

export function validateExtraction(
  body: string,
  extraction: QuoteExtraction,
): { fields: ValidatedQuote; log: DecisionLogEntry } {
  const bodyNormalized = normalizeForFragmentMatch(body);

  const fields: ValidatedQuote = {
    power: validateField(extraction.power.fragment, bodyNormalized, parsePower),
    unit: validateField(extraction.unit.fragment, bodyNormalized, parseUnit),
    regime: validateField(extraction.regime.fragment, bodyNormalized, parseRegime),
    price: validateField(extraction.price.fragment, bodyNormalized, parseMoney),
    currency: validateField(extraction.currency.fragment, bodyNormalized, parseCurrency),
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
