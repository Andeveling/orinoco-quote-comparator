import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import OpenAI from "openai";
import {
  INJECTION_QUESTION_INSTRUCTIONS,
  INJECTION_QUESTION_NAME,
} from "../src/ai/guard";
import { ingestFile } from "../src/input/ingest";
import {
  buildDecisionParams,
  buildExtractionResponseParams,
  resolveModel,
  type DecisionsPredicateQuestion,
} from "../src/ai/client";

const repoRoot = join(import.meta.dir, "..");
const inputPath = join(repoRoot, "input.md");
const fixturesDir = join(repoRoot, "fixtures");

async function main() {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey || apiKey.trim() === "") {
    throw new Error(
      "Missing OpenAI API key: set OPENAI_API_KEY in the environment or .env file before running bun run record",
    );
  }

  const model = resolveModel();
  const { quotes } = await ingestFile(inputPath);
  const sdk = new OpenAI({ apiKey });
  await mkdir(join(fixturesDir, "responses"), { recursive: true });
  await mkdir(join(fixturesDir, "decisions"), { recursive: true });

  const questions: DecisionsPredicateQuestion[] = [
    {
      name: INJECTION_QUESTION_NAME,
      type: "predicate",
      instructions: INJECTION_QUESTION_INSTRUCTIONS,
    },
  ];

  for (const quote of quotes) {
    const response = await sdk.responses.parse(
      buildExtractionResponseParams(model, quote.body),
    );
    const responsePlain = JSON.parse(JSON.stringify(response));
    if (responsePlain.output_parsed === undefined && response.output_parsed != null) {
      responsePlain.output_parsed = response.output_parsed;
    }
    await writeFile(
      join(fixturesDir, "responses", `${quote.id}.json`),
      `${JSON.stringify(responsePlain, null, 2)}\n`,
      "utf8",
    );

    const decision = await sdk.decisions.create(
      buildDecisionParams(model, quote.body, questions),
    );
    await writeFile(
      join(fixturesDir, "decisions", `${quote.id}.json`),
      `${JSON.stringify(JSON.parse(JSON.stringify(decision)), null, 2)}\n`,
      "utf8",
    );
    console.log(`Recorded fixtures for quote ${quote.id}`);
  }

  const readme = `# Fixtures (recorded)

These fixtures were recorded from the real OpenAI APIs with \`bun run record\`:

- \`responses/<ID>.json\`: a \`ParsedResponse\` from \`client.responses.parse\` using
  the \`quote_extraction\` Structured Outputs schema for the ingested S1 quote.
- \`decisions/<ID>.json\`: a \`Decision\` from \`client.decisions.create\` recording
  \`gpt-6-luna\` predicate answer for \`prompt_injection\` for the same S1 quote.

Re-run \`bun run record\` whenever prompts or fixtures need refreshing.
`;
  await writeFile(join(fixturesDir, "README.md"), readme, "utf8");
}

function failureDiagnostics(error: unknown): string {
  const name = error instanceof Error ? error.name : "Error";
  const details = (error ?? {}) as { status?: unknown; code?: unknown };
  const status = typeof details.status === "number" ? String(details.status) : "none";
  const code =
    typeof details.code === "string" && details.code.length > 0 ? details.code : "none";
  return `reason: recording_error, errorName: ${name}, status: ${status}, code: ${code}`;
}

main().catch((error) => {
  console.error(`Fixture recording failed (${failureDiagnostics(error)})`);
  process.exitCode = 1;
});
