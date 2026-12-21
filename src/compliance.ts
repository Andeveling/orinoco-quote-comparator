import type { RequirementIngest } from "./ingest";
import type { FieldResult, Power } from "./schema";
import type { DecisionLogEntry } from "./validator";

export type ComplianceStatus = "Cumple" | "No cumple" | "No verificable";

export interface ComplianceResult {
  status: ComplianceStatus;
  reason: string;
}

export function evaluateCompliance(
  power: FieldResult<Power> | null,
  requirement: RequirementIngest,
): { result: ComplianceResult; log: DecisionLogEntry } {
  let result: ComplianceResult;

  if (power === null || power.status !== "ok" || power.value === null) {
    result = { status: "No verificable", reason: "power missing or invalid" };
  } else {
    const value = power.value;
    if (value.unit !== "kW" || value.regime !== requirement.regime) {
      result = {
        status: "No verificable",
        reason: `unit/regime mismatch: ${value.unit} ${value.regime} vs requirement kW ${requirement.regime}`,
      };
    } else if (value.amount >= requirement.minKw) {
      result = { status: "Cumple", reason: "power meets or exceeds the minimum" };
    } else {
      result = { status: "No cumple", reason: "power is below the minimum" };
    }
  }

  const log: DecisionLogEntry = {
    rule: "compliance.power",
    input: {
      requirement: {
        minKw: requirement.minKw,
        regime: requirement.regime,
        fragment: requirement.fragment,
      },
      power: power
        ? { status: power.status, value: power.value, fragment: power.fragment }
        : null,
    },
    result,
  };

  return { result, log };
}
