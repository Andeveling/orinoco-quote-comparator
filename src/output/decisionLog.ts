import type { DecisionLogEntry } from "../types";

/**
 * Serializes all decision log entries in order as JSON Lines (one JSON object
 * per line), ready to be written to decisions.log.
 */
export function serializeDecisionLog(entries: DecisionLogEntry[]): string {
  if (entries.length === 0) {
    return "";
  }
  return `${entries.map((entry) => JSON.stringify(entry)).join("\n")}\n`;
}
