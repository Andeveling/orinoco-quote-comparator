import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runPipeline } from "../src/pipeline";
import { serializeDecisionLog } from "../src/output/decisionLog";
import type { DecisionLogEntry } from "../src/types";
import { createFixtureClient, INPUT_PATH } from "../src/ai/fixtureClient";

const tempDirs: string[] = [];

async function freshTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

async function runFixturePipeline() {
  const { client } = await createFixtureClient();
  const inputText = await readFile(INPUT_PATH, "utf8");
  const cacheDir = await freshTempDir("quoter-pipeline-cache-");
  return runPipeline(inputText, client, {
    model: "gpt-6-luna",
    cacheDir,
    fixtureMode: true,
  });
}

describe("pipeline end-to-end with fixtures (S15)", () => {
  test("L6 regression: a split/partial extraction (power without unit/regime) is No verificable with an alert and never guesses a unit", async () => {
    const { client } = await createFixtureClient({
      onExtract: (_request, id) => {
        if (id !== "A") return undefined;
        return {
          ok: true,
          extraction: {
            power: { fragment: "1.200" },
            price: { fragment: "USD 185.000" },
            delivery: { fragment: "entrega 21 días" },
            warranty: { fragment: "garantía 12 meses" },
            duplicate_of: { fragment: null },
          } as never,
          usage: { inputTokens: 10, outputTokens: 5 },
        };
      },
    });
    const inputText = await readFile(INPUT_PATH, "utf8");
    const cacheDir = await freshTempDir("quoter-pipeline-l6-");
    const { report, log } = await runPipeline(inputText, client, {
      model: "gpt-6-luna",
      cacheDir,
      fixtureMode: true,
    });

    const summary = log.find((entry) => entry.rule === "comparison.summary");
    const statuses = (summary?.result ?? []) as { id: string; status: string }[];
    expect(statuses.find((item) => item.id === "A")?.status).toBe("No verificable");

    const quoteAValidatorLog = log.find((entry) => {
      if (entry.rule !== "validator.fragments") return false;
      const extraction = (entry.input as { extraction?: { power?: { fragment?: string | null } } })
        ?.extraction;
      return extraction?.power?.fragment === "1.200";
    });
    const quoteAFields = (quoteAValidatorLog?.result as {
      fields?: {
        power?: { value?: unknown; status?: string };
        unit?: { value?: unknown; status?: string };
        regime?: { value?: unknown; status?: string };
      };
    } | undefined)?.fields;
    expect(quoteAFields?.power?.value ?? null).toBeNull();
    expect(quoteAFields?.unit?.value ?? null).toBeNull();
    expect(quoteAFields?.regime?.value ?? null).toBeNull();

    const alertSection = report.split("## Alertas por oferta")[1]?.split("## Recomendación")[0] ?? "";
    expect(alertSection).toContain("**A:**");
    expect(alertSection).toMatch(/unidad|régimen/i);
    expect(report).not.toMatch(/\| A \|[^\n]*Cumple/);
    expect(report).toContain("No verificable");
  });

  test("produces the expected report, drafts, log and usage for the four S1 quotes", async () => {
    const { report, drafts, log, usage } = await runFixturePipeline();

    expect(report).toContain("al menos 1.200 kW COP");
    expect(report).toContain("1 EUR = 1,10 USD");

    expect(report).toContain("1.200 kW COP");
    expect(report).toContain("USD 185.000");
    expect(report).toContain("21 días");
    expect(report).toContain("12 meses");

    expect(report).toContain("1.250 kW COP");
    expect(report).toContain("EUR 170.000");
    expect(report).toContain("USD 187.000");
    expect(report).toContain("35 días");

    expect(report).toContain("1.500 kVA PRP");
    expect(report).toContain("USD 160.000");
    expect(report).toContain("14 días");
    expect(report).toContain("No verificable");
    expect(report).toContain("Cumple");

    expect(report).toMatch(/A2[^\n]*duplicado declarado de A/);
    expect(report).toMatch(/Recomendación preliminar: A/);
    expect(report).toContain("decisión final");
    expect(report).toContain("## Qué debe validar una persona");
    expect(report.toLowerCase()).toContain("fixtures");
    expect(report).toContain("Costo estimado");
    expect(report.toLowerCase()).toContain("tokens");

    expect(drafts.map((draft) => draft.id).sort()).toEqual(["B", "C"]);
    for (const draft of drafts) {
      expect(draft.markdown).toContain("BORRADOR — NO ENVIAR");
      expect(draft.markdown).not.toMatch(/@/);
    }
    const draftB = drafts.find((draft) => draft.id === "B")?.markdown ?? "";
    const draftC = drafts.find((draft) => draft.id === "C")?.markdown ?? "";
    expect(draftB).toMatch(/potencia en kW COP/i);
    expect(draftB).toMatch(/garantía/i);
    expect(draftC).toMatch(/garantía/i);
    expect(draftC).not.toMatch(/potencia en kW COP/i);

    const serialized = serializeDecisionLog(log);
    const lines = serialized.trim().split("\n");
    expect(lines).toHaveLength(log.length);
    const parsed = lines.map((line) => JSON.parse(line) as DecisionLogEntry);
    expect(parsed[0]?.rule).toBe("ingest.requirement");
    expect(parsed[1]?.rule).toBe("ingest.rate");
    expect(serialized).toContain("al menos 1.200 kW COP");
    expect(serialized).toContain("1 EUR = 1,10 USD");

    const rules = log.map((entry) => entry.rule);
    expect(rules).toContain("guard.injection_decision");
    expect(rules).toContain("validator.fragments");
    expect(rules).toContain("duplicates.detect");
    expect(rules).toContain("missing.required-fields");
    expect(rules).toContain("currency.convert");
    expect(rules).toContain("compliance.power");
    expect(rules).toContain("usage.call");
    expect(rules).toContain("usage.total");

    const guardLogs = log.filter((entry) => entry.rule === "guard.injection_decision");
    expect(guardLogs).toHaveLength(4);
    expect(
      guardLogs.every(
        (entry) => (entry.result as { status: string }).status === "pass",
      ),
    ).toBe(true);

    const duplicateLog = log.find((entry) => entry.rule === "duplicates.detect");
    expect(duplicateLog?.result).toMatchObject({
      duplicates: [{ id: "A2", duplicateOf: "A", rule: "declared" }],
      excluded: ["A2"],
    });

    const missing = log
      .filter((entry) => entry.rule === "missing.required-fields")
      .map((entry) => ({
        id: (entry.input as { quoteId: string }).quoteId,
        missing: (entry.result as { missing: string[] }).missing,
      }));
    expect(missing).toEqual([
      { id: "A", missing: [] },
      { id: "B", missing: ["warranty"] },
      { id: "C", missing: ["warranty"] },
    ]);

    const conversions = log.filter((entry) => entry.rule === "currency.convert");
    expect(conversions).toHaveLength(3);
    const cConversion = conversions.find(
      (entry) => (entry.input as { currency?: string }).currency === "EUR",
    );
    expect(cConversion?.result).toMatchObject({ amountUsd: 187000, reason: null });

    const complianceStatuses = log
      .filter((entry) => entry.rule === "compliance.power")
      .map((entry) => (entry.result as { status: string }).status);
    expect(complianceStatuses).toEqual(["Cumple", "No verificable", "Cumple"]);

    const usageTotal = log.find((entry) => entry.rule === "usage.total");
    expect((usageTotal?.result as { total: { calls: number } }).total.calls).toBe(8);
    expect(usage.total.calls).toBe(8);
    expect(usage.total.inputTokens).toBeGreaterThan(0);
    expect(usage.total.outputTokens).toBeGreaterThan(0);
    expect(usage.total.costUsd).toBeGreaterThan(0);
  });
});
