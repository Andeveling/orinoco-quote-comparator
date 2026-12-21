import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createOpenAIClient, resolveModel } from "./ai/client";
import { serializeDecisionLog } from "./output/decisionLog";
import { runPipeline } from "./pipeline";
import { createFixtureClient } from "../tests/fixtures/fixtureClient";

interface CliArgs {
  inputPath: string;
  outDir: string;
}

function parseArgs(argv: string[]): CliArgs | { error: string } {
  let inputPath: string | null = null;
  let outDir = "out";
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] ?? "";
    if (arg === "--out") {
      const value = argv[index + 1];
      if (!value) {
        return { error: "Falta el directorio después de --out." };
      }
      outDir = value;
      index += 1;
    } else if (arg.startsWith("-")) {
      return { error: `Opción no reconocida: ${arg}` };
    } else if (inputPath === null) {
      inputPath = arg;
    } else {
      return { error: `Argumento no esperado: ${arg}` };
    }
  }
  if (inputPath === null) {
    return { error: "Uso: bun run quoter <archivo> [--out <directorio>]" };
  }
  return { inputPath, outDir };
}

async function readInput(inputPath: string): Promise<string> {
  try {
    return await readFile(inputPath, "utf8");
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`No se pudo leer el archivo de entrada "${inputPath}": ${reason}`);
  }
}

async function main(): Promise<void> {
  const parsed = parseArgs(process.argv.slice(2));
  if ("error" in parsed) {
    console.error(parsed.error);
    process.exitCode = 1;
    return;
  }
  const inputText = await readInput(parsed.inputPath);
  const model = resolveModel();
  const useOffline = !process.env.OPENAI_API_KEY?.trim();
  const client = useOffline ? (await createFixtureClient()).client : createOpenAIClient();
  if (useOffline) {
    console.log(
      "Modo offline: OPENAI_API_KEY no está definida; se ejecuta con respuestas grabadas (fixtures) y sin llamar a la API real.",
    );
  } else {
    console.log(`Modo API real: usando la API de OpenAI con el modelo ${model}.`);
  }

  const result = await runPipeline(inputText, client, { model, fixtureMode: useOffline });

  await mkdir(parsed.outDir, { recursive: true });
  await mkdir(join(parsed.outDir, "drafts"), { recursive: true });
  const reportPath = join(parsed.outDir, "report.md");
  const logPath = join(parsed.outDir, "decisions.log");
  await writeFile(reportPath, result.report, "utf8");
  await writeFile(logPath, serializeDecisionLog(result.log), "utf8");
  const draftPaths: string[] = [];
  for (const draft of result.drafts) {
    const draftPath = join(parsed.outDir, "drafts", `${draft.id}.md`);
    await writeFile(draftPath, draft.markdown, "utf8");
    draftPaths.push(draftPath);
  }

  const summaryEntry = result.log.find((entry) => entry.rule === "comparison.summary");
  const statuses = (summaryEntry?.result ?? []) as { id: string; status: string }[];
  console.log("");
  console.log("Resumen de cotizaciones:");
  for (const item of statuses) {
    console.log(`- ${item.id}: ${item.status}`);
  }
  console.log("");
  console.log("Archivos generados:");
  console.log(`- Reporte: ${reportPath}`);
  console.log(`- Registro de decisiones: ${logPath}`);
  console.log(
    draftPaths.length > 0
      ? `- Borradores: ${draftPaths.join(", ")}`
      : "- Borradores: ninguno",
  );
}

try {
  await main();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Error: ${message}`);
  process.exitCode = 1;
}
