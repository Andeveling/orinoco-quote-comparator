import {
  DEFAULT_CACHE_DIR,
  computeCacheKey,
  readCachedExtraction,
} from "./cache";
import { resolveModel, type ExtractQuoteResponse, type OpenAIClient } from "./client";
import { quoteExtractionSchema, type DecisionLogEntry, type QuoteExtraction } from "../types";
import { createUsageTracker, type UsageTracker } from "./usage";
import { validateExtraction, type ValidatedQuote } from "../rules/validator";

export interface ExtractQuoteInput {
  quoteId: string;
  body: string;
}

export interface ExtractQuoteOptions {
  model?: string;
  /** Cache directory; null disables caching. Defaults to .cache. */
  cacheDir?: string | null;
  usage?: UsageTracker;
}

export interface ExtractedQuoteResult {
  status: "extracted";
  fromCache: boolean;
  attempts: number;
  extraction: QuoteExtraction;
  fields: ValidatedQuote;
  logs: DecisionLogEntry[];
}

export interface ManualReviewExtractionResult {
  status: "manual_review";
  reason: string;
  attempts: number;
  fromCache: false;
  logs: DecisionLogEntry[];
}

export type ExtractionResult = ExtractedQuoteResult | ManualReviewExtractionResult;

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "Error";
}

export async function extractQuote(
  client: OpenAIClient,
  input: ExtractQuoteInput,
  options: ExtractQuoteOptions = {},
): Promise<ExtractionResult> {
  const model = options.model ?? resolveModel();
  const usage = options.usage ?? createUsageTracker();
  const cacheDir =
    options.cacheDir === undefined ? DEFAULT_CACHE_DIR : options.cacheDir;
  const logs: DecisionLogEntry[] = [];

  if (cacheDir !== null) {
    const cached = await readCachedExtraction(input.body, model, cacheDir);
    if (cached !== null) {
      const { fields, log } = validateExtraction(input.body, cached);
      logs.push({
        rule: "extractor.cache_hit",
        input: {
          quoteId: input.quoteId,
          model,
          cacheKey: computeCacheKey(input.body, model),
        },
        result: { fromCache: true },
      });
      logs.push(log);
      return {
        status: "extracted",
        fromCache: true,
        attempts: 0,
        extraction: cached,
        fields,
        logs,
      };
    }
  }

  let lastFailure: "schema_validation_failed" | "api_error" = "schema_validation_failed";

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    let response: ExtractQuoteResponse;
    try {
      response = await client.extractQuote({ model, quoteBody: input.body });
    } catch (error) {
      lastFailure = "api_error";
      logs.push({
        rule: "extractor.attempt",
        input: { quoteId: input.quoteId, model, attempt },
        result: { ok: false, reason: "api_error", errorName: errorName(error) },
      });
      continue;
    }

    logs.push(usage.record("responses", response.usage));

    if (!response.ok) {
      lastFailure = "schema_validation_failed";
      logs.push({
        rule: "extractor.attempt",
        input: { quoteId: input.quoteId, model, attempt },
        result: { ok: false, reason: "schema_validation_failed" },
      });
      continue;
    }

    const parsed = quoteExtractionSchema.safeParse(response.extraction);
    if (!parsed.success) {
      lastFailure = "schema_validation_failed";
      logs.push({
        rule: "extractor.attempt",
        input: { quoteId: input.quoteId, model, attempt },
        result: { ok: false, reason: "schema_validation_failed" },
      });
      continue;
    }

    logs.push({
      rule: "extractor.attempt",
      input: { quoteId: input.quoteId, model, attempt },
      result: { ok: true },
    });

    const extraction = parsed.data;
    const { fields, log } = validateExtraction(input.body, extraction);
    logs.push(log);

    return {
      status: "extracted",
      fromCache: false,
      attempts: attempt,
      extraction,
      fields,
      logs,
    };
  }

  const reason = lastFailure;
  logs.push({
    rule: "extractor.manual_review",
    input: { quoteId: input.quoteId, model, attempts: 2 },
    result: { status: "manual_review", reason },
  });

  return {
    status: "manual_review",
    reason,
    attempts: 2,
    fromCache: false,
    logs,
  };
}
