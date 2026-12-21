import { describe, expect, test } from "bun:test";
import {
  DECISIONS_INPUT_USD_PER_MILLION_TOKENS,
  DECISIONS_OUTPUT_USD_PER_MILLION_TOKENS,
  RESPONSES_GPT_6_LUNA_INPUT_USD_PER_MILLION_TOKENS,
  RESPONSES_GPT_6_LUNA_OUTPUT_USD_PER_MILLION_TOKENS,
  createUsageTracker,
  estimateCost,
} from "../src/ai/usage";

describe("usage accounting (S14, costs)", () => {
  test("exposes the official gpt-6-luna prices (developers.openai.com/api/docs/pricing, 2026-12-21)", () => {
    expect(DECISIONS_INPUT_USD_PER_MILLION_TOKENS).toBe(0.1);
    expect(DECISIONS_OUTPUT_USD_PER_MILLION_TOKENS).toBe(0);
    expect(RESPONSES_GPT_6_LUNA_INPUT_USD_PER_MILLION_TOKENS).toBe(0.1);
    expect(RESPONSES_GPT_6_LUNA_OUTPUT_USD_PER_MILLION_TOKENS).toBe(0.5);
  });

  test("computes Decisions cost from input tokens only (output free)", () => {
    expect(estimateCost("decisions", { inputTokens: 1_000_000, outputTokens: 5_000_000 })).toBeCloseTo(
      0.1,
      10,
    );
    expect(estimateCost("decisions", { inputTokens: 500_000, outputTokens: 0 })).toBeCloseTo(
      0.05,
      10,
    );
    expect(estimateCost("decisions", { inputTokens: 1_000, outputTokens: 999 })).toBeCloseTo(
      0.0001,
      10,
    );
  });

  test("computes Responses cost from input and output tokens", () => {
    const expected =
      RESPONSES_GPT_6_LUNA_INPUT_USD_PER_MILLION_TOKENS +
      RESPONSES_GPT_6_LUNA_OUTPUT_USD_PER_MILLION_TOKENS;
    expect(estimateCost("responses", { inputTokens: 1_000_000, outputTokens: 1_000_000 })).toBeCloseTo(
      expected,
      10,
    );
  });

  test("prices the measured cold-cache run from its token counts", () => {
    const responses = estimateCost("responses", { inputTokens: 2_459, outputTokens: 326 });
    const decisions = estimateCost("decisions", { inputTokens: 1_111, outputTokens: 0 });
    expect(responses).toBeCloseTo(0.0004089, 10);
    expect(decisions).toBeCloseTo(0.0001111, 10);
    expect(responses + decisions).toBeCloseTo(0.00052, 10);
  });

  test("accumulates tokens and cost per call type and emits a DecisionLogEntry per call", () => {
    const tracker = createUsageTracker();

    const log1 = tracker.record("responses", { inputTokens: 1_000, outputTokens: 500 });
    const log2 = tracker.record("decisions", { inputTokens: 2_000_000, outputTokens: 300 });
    const log3 = tracker.record("decisions", { inputTokens: 1_000_000, outputTokens: 100 });

    expect(log1.rule).toBe("usage.call");
    expect(log1.input).toEqual({
      callType: "responses",
      usage: { inputTokens: 1_000, outputTokens: 500 },
    });
    expect((log1.result as { costUsd: number }).costUsd).toBeCloseTo(
      estimateCost("responses", { inputTokens: 1_000, outputTokens: 500 }),
      10,
    );
    expect(log2.rule).toBe("usage.call");
    expect(log3.rule).toBe("usage.call");

    const summary = tracker.summary();
    expect(summary.responses.calls).toBe(1);
    expect(summary.responses.inputTokens).toBe(1_000);
    expect(summary.responses.outputTokens).toBe(500);
    expect(summary.responses.costUsd).toBeCloseTo(
      estimateCost("responses", { inputTokens: 1_000, outputTokens: 500 }),
      10,
    );

    expect(summary.decisions.calls).toBe(2);
    expect(summary.decisions.inputTokens).toBe(3_000_000);
    expect(summary.decisions.outputTokens).toBe(400);
    expect(summary.decisions.costUsd).toBeCloseTo(0.3, 10);

    expect(summary.total.calls).toBe(3);
    expect(summary.total.inputTokens).toBe(3_001_000);
    expect(summary.total.outputTokens).toBe(900);
    expect(summary.total.costUsd).toBeCloseTo(
      summary.responses.costUsd + summary.decisions.costUsd,
      10,
    );
  });
});
