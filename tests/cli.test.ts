import { afterEach, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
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

async function spawnCli(args: string[], cwd: string) {
  const proc = Bun.spawn({
    cmd: ["bun", join(ROOT, "src", "cli.ts"), ...args],
    cwd,
    env: { ...process.env, OPENAI_API_KEY: "" },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { stdout, stderr, exitCode };
}

describe("cli (S18 offline mode)", () => {
  test("runs offline with fixtures, prints a Spanish notice and writes report, drafts and log", async () => {
    const workDir = await freshTempDir("quoter-cli-work-");
    await writeFile(
      join(workDir, "input.md"),
      await readFile(join(ROOT, "input.md"), "utf8"),
    );
    const outDir = join(workDir, "salida");

    const { stdout, stderr, exitCode } = await spawnCli(
      ["input.md", "--out", outDir],
      workDir,
    );

    expect(exitCode).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.toLowerCase()).toContain("offline");
    expect(stdout).toContain("fixtures");

    const report = await readFile(join(outDir, "report.md"), "utf8");
    expect(report).toContain("USD 187.000");
    expect(report).toContain("## Qué debe validar una persona");

    const logText = await readFile(join(outDir, "decisions.log"), "utf8");
    const entries = logText
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as { rule: string });
    expect(entries.some((entry) => entry.rule === "usage.total")).toBe(true);

    const draftB = await readFile(join(outDir, "drafts", "B.md"), "utf8");
    const draftC = await readFile(join(outDir, "drafts", "C.md"), "utf8");
    expect(draftB).toContain("BORRADOR — NO ENVIAR");
    expect(draftC).toContain("BORRADOR — NO ENVIAR");
    expect(existsSync(join(outDir, "drafts", "A.md"))).toBe(false);
    expect(existsSync(join(outDir, "drafts", "A2.md"))).toBe(false);

    expect(stdout).toContain("report.md");
    expect(stdout).toContain("decisions.log");
    expect(stdout).toContain("Cumple");
    expect(stdout).toContain("No verificable");
  });

  test("missing input exits non-zero with a Spanish error and writes no outputs", async () => {
    const workDir = await freshTempDir("quoter-cli-missing-");
    const outDir = join(workDir, "salida");

    const { stderr, exitCode } = await spawnCli(
      ["no-existe.md", "--out", outDir],
      workDir,
    );

    expect(exitCode).not.toBe(0);
    expect(stderr).toContain("No se pudo leer el archivo de entrada");
    expect(stderr).toContain("no-existe.md");
    expect(existsSync(outDir)).toBe(false);
  });
});
