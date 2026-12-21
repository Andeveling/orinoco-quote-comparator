import type { Currency, Money, Power, PowerUnit, Regime } from "../types";

const SPANISH_NUMBER_RE = /^(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?$/;
const POWER_RE = /^(\S+)\s+(kW|kVA)\s+(COP|PRP)$/i;
const MONEY_RE = /^(USD|EUR)\s+(\S+)$/i;
const DELIVERY_RE = /\bentrega\s+(\d+)\s+d[ií]as?\b/i;
const WARRANTY_RE = /\bgarant[ií]a\s+(\d+)\s+mes(?:es)?\b/i;
const NOT_INFORMED_RE =
  /\b(?:no\s+(?:indicad[ao]s?|informad[ao]s?|especificad[ao]s?)|sin\s+(?:informaci[oó]n|datos?))\b/i;

/**
 * Parses Spanish-formatted numbers: "." groups thousands and "," is the
 * decimal separator. Malformed input returns null instead of guessing.
 */
export function parseSpanishNumber(input: string): number | null {
  const trimmed = input.trim();
  if (!SPANISH_NUMBER_RE.test(trimmed)) {
    return null;
  }
  const normalized = trimmed.replace(/\./g, "").replace(",", ".");
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

export function parsePower(fragment: string): Power | null {
  const match = fragment.trim().match(POWER_RE);
  if (!match) {
    return null;
  }
  const amount = parseSpanishNumber(match[1] ?? "");
  if (amount === null) {
    return null;
  }
  const unit: PowerUnit = (match[2] ?? "").toLowerCase() === "kw" ? "kW" : "kVA";
  const regime = (match[3] ?? "").toUpperCase() as Regime;
  return { amount, unit, regime };
}

export function parseMoney(fragment: string): Money | null {
  const match = fragment.trim().match(MONEY_RE);
  if (!match) {
    return null;
  }
  const currency = (match[1] ?? "").toUpperCase() as Currency;
  const amount = parseSpanishNumber(match[2] ?? "");
  if (amount === null) {
    return null;
  }
  return { amount, currency };
}

export function parseDeliveryDays(fragment: string): number | null {
  const match = fragment.match(DELIVERY_RE);
  if (!match) {
    return null;
  }
  const days = Number(match[1]);
  return Number.isFinite(days) ? days : null;
}

export function parseWarrantyMonths(fragment: string): number | null {
  const match = fragment.match(WARRANTY_RE);
  if (!match) {
    return null;
  }
  const months = Number(match[1]);
  return Number.isFinite(months) ? months : null;
}

/**
 * Detects fragments that explicitly state a value is not informed
 * (for example "garantía no indicada"), which must be treated as missing.
 */
export function isExplicitlyNotInformed(fragment: string): boolean {
  return NOT_INFORMED_RE.test(fragment);
}
