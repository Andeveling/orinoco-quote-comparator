import type { DecisionLogEntry } from "./validator";

export type CallType = "responses" | "decisions";

export interface CallUsage {
  inputTokens: number;
  outputTokens: number;
}

/** Decisions API: USD 0.10 per 1M input tokens; output tokens are free. */
export const DECISIONS_INPUT_USD_PER_MILLION_TOKENS = 0.1;
export const DECISIONS_OUTPUT_USD_PER_MILLION_TOKENS = 0;

/**
 * ASSUMPTION TO CONFIRM: openai@7.80 does not publish gpt-6-luna Responses
 * prices in the SDK, so these isolated placeholder rates are used for the
 * estimated cost in the decision log until confirmed in the pricing docs.
 */
/** ASSUMPTION TO CONFIRM: placeholder input rate for gpt-6-luna Responses. */
export const RESPONSES_GPT_6_LUNA_INPUT_USD_PER_MILLION_TOKENS = 0.25;
/** ASSUMPTION TO CONFIRM: placeholder output rate for gpt-6-luna Responses. */
export const RESPONSES_GPT_6_LUNA_OUTPUT_USD_PER_MILLION_TOKENS = 1.0;

export interface CallSummary {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

export interface UsageSummary {
  responses: CallSummary;
  decisions: CallSummary;
  total: CallSummary;
}

export interface UsageTracker {
  record(callType: CallType, usage: CallUsage): DecisionLogEntry;
  summary(): UsageSummary;
}

function emptyCallSummary(): CallSummary {
  return { calls: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 };
}

export function estimateCost(callType: CallType, usage: CallUsage): number {
  const [inputRate, outputRate] =
    callType === "decisions"
      ? [DECISIONS_INPUT_USD_PER_MILLION_TOKENS, DECISIONS_OUTPUT_USD_PER_MILLION_TOKENS]
      : [RESPONSES_GPT_6_LUNA_INPUT_USD_PER_MILLION_TOKENS, RESPONSES_GPT_6_LUNA_OUTPUT_USD_PER_MILLION_TOKENS];
  return (
    (usage.inputTokens * inputRate + usage.outputTokens * outputRate) / 1_000_000
  );
}

export function createUsageTracker(): UsageTracker {
  const totals: Record<CallType, CallSummary> = {
    responses: emptyCallSummary(),
    decisions: emptyCallSummary(),
  };

  const snapshot = (): UsageSummary => {
    const responses = { ...totals.responses };
    const decisions = { ...totals.decisions };
    return {
      responses,
      decisions,
      total: {
        calls: responses.calls + decisions.calls,
        inputTokens: responses.inputTokens + decisions.inputTokens,
        outputTokens: responses.outputTokens + decisions.outputTokens,
        costUsd: responses.costUsd + decisions.costUsd,
      },
    };
  };

  return {
    record(callType, usage) {
      const costUsd = estimateCost(callType, usage);
      const bucket = totals[callType];
      bucket.calls += 1;
      bucket.inputTokens += usage.inputTokens;
      bucket.outputTokens += usage.outputTokens;
      bucket.costUsd += costUsd;

      const recordedUsage: CallUsage = {
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
      };
      return {
        rule: "usage.call",
        input: { callType, usage: recordedUsage },
        result: {
          callType,
          costUsd,
          totals: snapshot(),
        },
      };
    },
    summary() {
      return snapshot();
    },
  };
}
