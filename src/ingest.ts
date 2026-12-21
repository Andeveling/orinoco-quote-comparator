import { readFile } from "node:fs/promises";
import { parseSpanishNumber } from "./parse";
import type { Currency, Regime } from "./schema";

export interface RequirementIngest {
  minKw: number;
  regime: Regime;
  fragment: string;
}

export interface RateIngest {
  from: Currency;
  to: Currency;
  value: number;
  fragment: string;
}

export interface QuoteSegment {
  id: string;
  body: string;
  fragmentOffset: number;
}

export interface IngestResult {
  requirement: RequirementIngest;
  rate: RateIngest;
  quotes: QuoteSegment[];
}

const REQUIREMENT_RE = /\bal\s+menos\s+(\d[\d.,]*)\s+kW\s+(COP|PRP)\b/i;
const RATE_RE = /(\d[\d.,]*)\s*(USD|EUR)\s*=\s*(\d[\d.,]*)\s*(USD|EUR)\b/i;
// A quote marker is an uppercase ID followed by ":" at the start of the text
// or right after a list/sentence delimiter.
const MARKER_RE = /(?:^|[.;]\s+)([A-Z][A-Z0-9]*):\s*/g;

function parseRequirement(text: string): RequirementIngest {
  const match = REQUIREMENT_RE.exec(text);
  if (!match) {
    throw new Error(
      "Requirement not found in input text: expected 'al menos <power> kW <regime>'",
    );
  }
  const minKw = parseSpanishNumber(match[1] ?? "");
  if (minKw === null) {
    throw new Error(`Invalid requirement power in input text: "${match[0]}"`);
  }
  return {
    minKw,
    regime: (match[2] ?? "").toUpperCase() as Regime,
    fragment: match[0],
  };
}

function parseRate(text: string): RateIngest {
  const match = RATE_RE.exec(text);
  if (!match) {
    throw new Error("Rate not found in input text: expected '<value> <CUR> = <value> <CUR>'");
  }
  const value = parseSpanishNumber(match[3] ?? "");
  if (value === null) {
    throw new Error(`Invalid rate value in input text: "${match[0]}"`);
  }
  return {
    from: (match[2] ?? "").toUpperCase() as Currency,
    to: (match[4] ?? "").toUpperCase() as Currency,
    value,
    fragment: match[0],
  };
}

function parseQuotes(text: string): QuoteSegment[] {
  const markers: { id: string; bodyStart: number }[] = [];
  MARKER_RE.lastIndex = 0;
  for (let match = MARKER_RE.exec(text); match !== null; match = MARKER_RE.exec(text)) {
    markers.push({
      id: match[1] ?? "",
      bodyStart: match.index + match[0].length,
    });
  }

  return markers.map((marker, index) => {
    const nextMarkerStart = markers[index + 1]?.bodyStart;
    const boundary = text.slice(marker.bodyStart);
    // A quote ends at a semicolon or at a sentence-ending period (not at a
    // thousands separator such as "1.200").
    const delimiter = boundary.search(/;|\.(?=\s|$)/);
    let end = delimiter === -1 ? text.length : marker.bodyStart + delimiter;
    if (nextMarkerStart !== undefined && end > nextMarkerStart) {
      end = nextMarkerStart;
    }
    const raw = text.slice(marker.bodyStart, end);
    const leadingWhitespace = raw.length - raw.trimStart().length;
    const body = raw.trim();
    return {
      id: marker.id,
      body,
      fragmentOffset: marker.bodyStart + leadingWhitespace,
    };
  });
}

export function ingestText(text: string): IngestResult {
  return {
    requirement: parseRequirement(text),
    rate: parseRate(text),
    quotes: parseQuotes(text),
  };
}

export async function ingestFile(path: string): Promise<IngestResult> {
  const text = await readFile(path, "utf8");
  return ingestText(text);
}
