import type { RateIngest } from "../input/ingest";
import type { DecisionLogEntry } from "../types";

export interface MoneyInput {
  amount: number;
  currency: string;
}

export interface CurrencyConversionResult {
  amount: number;
  currency: string;
  amountUsd: number | null;
  rateValue: number;
  rateFragment: string;
  reason: string | null;
}

export function convertToUsd(
  money: MoneyInput,
  rate: RateIngest,
): { result: CurrencyConversionResult; log: DecisionLogEntry } {
  const currency = money.currency.toUpperCase();
  let amountUsd: number | null = null;
  let reason: string | null = null;

  if (!Number.isFinite(money.amount)) {
    reason = "invalid amount";
  } else if (currency === "USD") {
    amountUsd = Math.round(money.amount * 100) / 100;
  } else if (currency === "EUR") {
    if (rate.from === "EUR" && rate.to === "USD") {
      const amountCents = Math.round(money.amount * 100);
      amountUsd = Math.round(amountCents * rate.value) / 100;
    } else {
      reason = "no EUR to USD rate";
    }
  } else {
    reason = "unknown currency";
  }

  const result: CurrencyConversionResult = {
    amount: money.amount,
    currency: money.currency,
    amountUsd,
    rateValue: rate.value,
    rateFragment: rate.fragment,
    reason,
  };

  const log: DecisionLogEntry = {
    rule: "currency.convert",
    input: {
      amount: money.amount,
      currency: money.currency,
      rate: {
        from: rate.from,
        to: rate.to,
        value: rate.value,
        fragment: rate.fragment,
      },
    },
    result: { amountUsd, reason },
  };

  return { result, log };
}
