import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ingestFile } from "../input/ingest";
import type {
  AskDecisionsRequest,
  AskDecisionsResponse,
  ExtractQuoteRequest,
  ExtractQuoteResponse,
  OpenAIClient,
} from "./client";
import { quoteExtractionSchema, type QuoteExtraction } from "../types";

export const INPUT_PATH = join(import.meta.dir, "..", "..", "input.md");
export const FIXTURE_DIR = join(import.meta.dir, "..", "..", "fixtures");

export async function loadJsonFixture<T = any>(relativePath: string): Promise<T> {
  return JSON.parse(await readFile(join(FIXTURE_DIR, relativePath), "utf8")) as T;
}

export function extractionFromResponseFixture(fixture: any): QuoteExtraction {
  const parsed = fixture.output_parsed ?? fixture.output?.[0]?.content?.[0]?.parsed;
  if (parsed != null) {
    return quoteExtractionSchema.parse(parsed);
  }
  const text = fixture.output?.[0]?.content?.[0]?.text ?? fixture.output_text;
  return quoteExtractionSchema.parse(JSON.parse(text));
}

export async function loadS1QuoteBodies(): Promise<Record<string, string>> {
  const { quotes } = await ingestFile(INPUT_PATH);
  return Object.fromEntries(quotes.map((quote) => [quote.id, quote.body]));
}

export interface FixtureCall {
  method: "extractQuote" | "askDecisions";
  request: ExtractQuoteRequest | AskDecisionsRequest;
}

export interface FixtureClientOptions {
  onExtract?: (
    request: ExtractQuoteRequest,
    id: string | undefined,
  ) => Promise<ExtractQuoteResponse> | ExtractQuoteResponse | undefined;
  onDecisions?: (
    request: AskDecisionsRequest,
    id: string | undefined,
  ) => Promise<AskDecisionsResponse | "refusal"> | AskDecisionsResponse | "refusal" | undefined;
}

export async function createFixtureClient(
  options: FixtureClientOptions = {},
): Promise<{ client: OpenAIClient; calls: FixtureCall[] }> {
  const { quotes } = await ingestFile(INPUT_PATH);
  const bodyToId = new Map(quotes.map((quote) => [quote.body, quote.id]));
  const calls: FixtureCall[] = [];

  const client: OpenAIClient = {
    async extractQuote(request) {
      calls.push({ method: "extractQuote", request });
      const id = bodyToId.get(request.quoteBody);
      const override = await options.onExtract?.(request, id);
      if (override !== undefined) {
        return override;
      }
      if (!id) {
        throw new Error("No responses fixture for quote body");
      }
      const fixture = await loadJsonFixture(`responses/${id}.json`);
      return {
        ok: true,
        extraction: extractionFromResponseFixture(fixture),
        usage: {
          inputTokens: fixture.usage.input_tokens,
          outputTokens: fixture.usage.output_tokens,
        },
      };
    },
    async askDecisions(request) {
      calls.push({ method: "askDecisions", request });
      const id = bodyToId.get(request.quoteBody);
      const override = await options.onDecisions?.(request, id);
      if (override === "refusal") {
        return {
          model: request.model,
          answers: request.questions.map((question) => ({
            name: question.name,
            type: "refusal",
          })),
          usage: { inputTokens: 10, outputTokens: 0 },
        };
      }
      if (override !== undefined) {
        return override;
      }
      if (!id) {
        throw new Error("No decisions fixture for quote body");
      }
      const fixture = await loadJsonFixture(`decisions/${id}.json`);
      const wanted = new Set(request.questions.map((question) => question.name));
      return {
        model: fixture.model,
        answers: fixture.answers.filter(
          (answer: { name: string | null }) => answer.name === null || wanted.has(answer.name),
        ),
        usage: {
          inputTokens: fixture.usage.input_tokens,
          outputTokens: fixture.usage.output_tokens,
        },
      };
    },
  };

  return { client, calls };
}
