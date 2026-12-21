import { describe, expect, test } from "bun:test";
import {
  isExplicitlyNotInformed,
  parseDeliveryDays,
  parseMoney,
  parsePower,
  parseSpanishNumber,
  parseWarrantyMonths,
} from "../src/input/parse";

describe("parseSpanishNumber", () => {
  test("parses Spanish thousands separator and decimal comma", () => {
    expect(parseSpanishNumber("1.200")).toBe(1200);
    expect(parseSpanishNumber("170.000")).toBe(170000);
    expect(parseSpanishNumber("185.000")).toBe(185000);
    expect(parseSpanishNumber("1,10")).toBe(1.1);
    expect(parseSpanishNumber("1.200,50")).toBe(1200.5);
    expect(parseSpanishNumber("1200")).toBe(1200);
  });

  test("returns null on malformed or garbage input instead of guessing", () => {
    expect(parseSpanishNumber("1.20")).toBeNull();
    expect(parseSpanishNumber("1.2.3")).toBeNull();
    expect(parseSpanishNumber("12,3,4")).toBeNull();
    expect(parseSpanishNumber("abc")).toBeNull();
    expect(parseSpanishNumber("")).toBeNull();
  });
});

describe("parsePower", () => {
  test("parses power, unit and regime", () => {
    expect(parsePower("1.200 kW COP")).toEqual({ amount: 1200, unit: "kW", regime: "COP" });
    expect(parsePower("1.500 kVA PRP")).toEqual({ amount: 1500, unit: "kVA", regime: "PRP" });
    expect(parsePower("1.250 kW COP")).toEqual({ amount: 1250, unit: "kW", regime: "COP" });
  });

  test("returns null on incomplete or unsupported values", () => {
    expect(parsePower("1.200 MW COP")).toBeNull();
    expect(parsePower("1.200 kW")).toBeNull();
    expect(parsePower("kW COP")).toBeNull();
    expect(parsePower("potencia desconocida")).toBeNull();
    expect(parsePower("")).toBeNull();
  });
});

describe("parseMoney", () => {
  test("parses currency and Spanish-formatted amounts", () => {
    expect(parseMoney("USD 185.000")).toEqual({ amount: 185000, currency: "USD" });
    expect(parseMoney("EUR 170.000")).toEqual({ amount: 170000, currency: "EUR" });
    expect(parseMoney("USD 160.000")).toEqual({ amount: 160000, currency: "USD" });
  });

  test("returns null on unsupported currencies or garbage", () => {
    expect(parseMoney("GBP 100")).toBeNull();
    expect(parseMoney("USD abc")).toBeNull();
    expect(parseMoney("USD 1.20")).toBeNull();
    expect(parseMoney("")).toBeNull();
  });
});

describe("parseDeliveryDays", () => {
  test("parses delivery days in days", () => {
    expect(parseDeliveryDays("entrega 21 días")).toBe(21);
    expect(parseDeliveryDays("entrega 14 días")).toBe(14);
    expect(parseDeliveryDays("entrega 35 días")).toBe(35);
  });

  test("returns null when delivery is not measurable or absent", () => {
    expect(parseDeliveryDays("entrega no indicada")).toBeNull();
    expect(parseDeliveryDays("entrega 21 meses")).toBeNull();
    expect(parseDeliveryDays("garbage")).toBeNull();
  });
});

describe("parseWarrantyMonths", () => {
  test("parses warranty months", () => {
    expect(parseWarrantyMonths("garantía 12 meses")).toBe(12);
  });

  test("treats 'garantía no indicada' as explicitly not informed", () => {
    expect(parseWarrantyMonths("garantía no indicada")).toBeNull();
    expect(isExplicitlyNotInformed("garantía no indicada")).toBe(true);
    expect(isExplicitlyNotInformed("garantía 12 meses")).toBe(false);
  });

  test("returns null on garbage", () => {
    expect(parseWarrantyMonths("garantía abc")).toBeNull();
    expect(parseWarrantyMonths("")).toBeNull();
  });
});
