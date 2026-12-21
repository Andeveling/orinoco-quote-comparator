import { resolveModel, type OpenAIClient } from "./ai/client";
import { guardAndExtractQuote } from "./ai/guard";
import { createUsageTracker } from "./ai/usage";
import { ingestText } from "./input/ingest";
import { buildDrafts } from "./output/drafts";
import { buildReport, type ReportQuote } from "./output/report";
import { evaluateCompliance } from "./rules/compliance";
import { convertToUsd } from "./rules/currency";
import { detectDuplicates } from "./rules/duplicates";
import { findMissingFields } from "./rules/missing";
import type { DecisionLogEntry } from "./types";

export async function runPipeline(
  inputText: string,
  client: OpenAIClient,
  options: { model?: string; cacheDir?: string | null; fixtureMode?: boolean } = {},
) {
  const model = options.model ?? resolveModel();
  const fixtureMode = options.fixtureMode ?? false;
  const usage = createUsageTracker();
  const { requirement, rate, quotes } = ingestText(inputText);
  const log: DecisionLogEntry[] = [
    { rule: "ingest.requirement", input: { source: "input_text" }, result: requirement },
    { rule: "ingest.rate", input: { source: "input_text" }, result: rate },
  ];
  const extracted = [];
  for (const quote of quotes) {
    const result = await guardAndExtractQuote(client, { quoteId: quote.id, body: quote.body }, { model, cacheDir: options.cacheDir, usage });
    log.push(...result.logs);
    extracted.push({ quote, result });
  }
  const duplicates = detectDuplicates(extracted.flatMap(({ quote, result }) => result.status === "extracted" ? [{ id: quote.id, fields: result.extraction.fields }] : []));
  log.push(duplicates.log);
  const duplicateById = new Map(duplicates.result.duplicates.map((finding) => [finding.id, finding]));
  const reportQuotes: ReportQuote[] = [];
  for (const { quote, result } of extracted) {
    if (result.status === "manual_review") {
      reportQuotes.push({ id: quote.id, status: "manual_review", fields: null, missing: [], invalid: [], amountUsd: null, currencyReason: null, compliance: null, manualReview: { stage: result.stage, reason: result.reason } });
      continue;
    }
    const fields = result.extraction.fields;
    const duplicate = duplicateById.get(quote.id);
    if (duplicate) {
      reportQuotes.push({ id: quote.id, status: "duplicate", fields, missing: [], invalid: [], amountUsd: null, currencyReason: null, compliance: null, duplicate });
      continue;
    }
    const missing = findMissingFields(fields, quote.id);
    log.push(missing.log);
    let amountUsd: number | null = null;
    let currencyReason: string | null = "price missing or invalid";
    if (fields.price.status === "ok" && fields.price.value) {
      const converted = convertToUsd({ amount: fields.price.value.amount, currency: fields.price.value.currency }, rate);
      log.push(converted.log);
      amountUsd = converted.result.amountUsd;
      currencyReason = converted.result.reason;
    } else {
      log.push({ rule: "currency.skipped", input: { quoteId: quote.id }, result: { reason: currencyReason } });
    }
    const compliance = evaluateCompliance(fields.power, requirement);
    log.push(compliance.log);
    reportQuotes.push({ id: quote.id, status: "evaluated", fields, missing: missing.result.missing, invalid: missing.result.invalid, amountUsd, currencyReason, compliance: compliance.result });
  }

  const statuses = reportQuotes.map((quote) => ({ id: quote.id, status: quote.status === "duplicate" ? `duplicado de ${quote.duplicate?.duplicateOf}` : quote.status === "manual_review" ? "revisión manual" : (quote.compliance?.status ?? "No verificable") }));
  log.push({ rule: "comparison.summary", input: { model, fixtureMode }, result: statuses });
  const summary = usage.summary();
  log.push({ rule: "usage.total", input: { model, fixtureMode }, result: summary });
  const report = buildReport({ requirement, rate, quotes: reportQuotes, usage: summary, fixtureMode, model });
  return { report, drafts: buildDrafts({ requirement, quotes: reportQuotes }), log, usage: summary };
}
