import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { quoteExtractionSchema, type QuoteExtraction } from "../types";

export const DEFAULT_CACHE_DIR = ".cache";

/** Bump when the extraction prompt or schema changes so stale entries are ignored. */
export const EXTRACTION_CACHE_VERSION = "quote-extraction-v1";

/**
 * Normalizes a quote body for caching: removes a leading quote ID marker
 * (for example "A:" or "A2:") and collapses whitespace.
 */
export function normalizeQuoteBodyForCache(body: string): string {
  return body
    .trim()
    .replace(/^[A-Z][A-Z0-9]*:\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Cache key: sha256 of the prompt/schema version, the model name and the
 * ID-less, whitespace-normalized quote body, so extraction output is never
 * shared across prompt/schema versions or models.
 */
export function computeCacheKey(body: string, model: string): string {
  return createHash("sha256")
    .update(`${EXTRACTION_CACHE_VERSION}\n${model}\n${normalizeQuoteBodyForCache(body)}`)
    .digest("hex");
}

function cachePath(body: string, model: string, cacheDir: string): string {
  return join(cacheDir, `${computeCacheKey(body, model)}.json`);
}

export async function readCachedExtraction(
  body: string,
  model: string,
  cacheDir: string = DEFAULT_CACHE_DIR,
): Promise<QuoteExtraction | null> {
  try {
    const raw = await readFile(cachePath(body, model, cacheDir), "utf8");
    const parsed = quoteExtractionSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function writeCachedExtraction(
  body: string,
  model: string,
  extraction: QuoteExtraction,
  cacheDir: string = DEFAULT_CACHE_DIR,
): Promise<string> {
  await mkdir(cacheDir, { recursive: true });
  const path = cachePath(body, model, cacheDir);
  await writeFile(path, `${JSON.stringify(extraction, null, 2)}\n`, "utf8");
  return path;
}
