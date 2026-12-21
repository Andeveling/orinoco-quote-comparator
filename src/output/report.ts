import type { UsageSummary } from "../ai/usage";
import type { RateIngest, RequirementIngest } from "../input/ingest";
import type { ComplianceResult } from "../rules/compliance";
import type { DuplicateFinding } from "../rules/duplicates";
import type { RequiredField } from "../rules/missing";
import type { ValidatedQuote } from "../rules/validator";

export interface ReportQuote {
  id: string;
  status: "evaluated" | "duplicate" | "manual_review";
  fields: ValidatedQuote | null;
  missing: RequiredField[];
  invalid: RequiredField[];
  amountUsd: number | null;
  currencyReason: string | null;
  compliance: ComplianceResult | null;
  duplicate?: DuplicateFinding;
  manualReview?: { stage: "guard" | "extraction"; reason: string };
}

export interface ReportInput {
  requirement: RequirementIngest;
  rate: RateIngest;
  quotes: ReportQuote[];
  usage: UsageSummary;
  fixtureMode: boolean;
  model: string;
}

const FIELD_LABELS: Record<RequiredField, string> = {
  power: "potencia",
  price: "precio",
  delivery: "entrega",
  warranty: "garantía",
};

const SOURCE_FIELDS: { key: keyof ValidatedQuote; label: string }[] = [
  { key: "power", label: "potencia" },
  { key: "price", label: "precio" },
  { key: "delivery", label: "entrega" },
  { key: "warranty", label: "garantía" },
  { key: "duplicate_of", label: "duplicado de" },
];

function formatAmount(amount: number): string {
  const fixed = Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
  const [whole = "0", decimals] = fixed.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return decimals ? `${grouped},${decimals}` : grouped;
}

function formatCostUsd(value: number): string {
  return `USD ${value.toFixed(6).replace(".", ",")}`;
}

function mdCell(text: string): string {
  return text.replace(/\s+/g, " ").replace(/\|/g, "\\|").trim();
}

function fragmentSuffix(fragment: string | null | undefined): string {
  return fragment ? ` «${fragment}»` : "";
}

function powerCell(quote: ReportQuote): string {
  if (quote.status === "duplicate") return "— (excluida)";
  if (!quote.fields) return "— (revisión manual)";
  const result = quote.fields.power;
  if (result.status === "ok" && result.value) {
    const value = result.value;
    return `${formatAmount(value.amount)} ${value.unit} ${value.regime}${fragmentSuffix(result.fragment)}`;
  }
  return `${result.status === "invalid" ? "Inválida" : "Faltante"}${fragmentSuffix(result.fragment)}`;
}

function priceCell(quote: ReportQuote): string {
  if (quote.status === "duplicate") return "— (excluida)";
  if (!quote.fields) return "— (revisión manual)";
  const result = quote.fields.price;
  if (result.status === "ok" && result.value) {
    const value = result.value;
    return `${value.currency} ${formatAmount(value.amount)}${fragmentSuffix(result.fragment)}`;
  }
  return `${result.status === "invalid" ? "Inválido" : "Faltante"}${fragmentSuffix(result.fragment)}`;
}

function usdCell(quote: ReportQuote, rate: RateIngest): string {
  if (quote.status === "duplicate") return "— (excluida)";
  if (!quote.fields) return "— (revisión manual)";
  const price = quote.fields.price;
  if (quote.amountUsd !== null) {
    const value = `USD ${formatAmount(quote.amountUsd)}`;
    if (price.status === "ok" && price.value?.currency === "USD") {
      return `${value}${fragmentSuffix(price.fragment)}`;
    }
    const priceFragment = price.fragment ?? "sin fragmento";
    return `${value} (calculado de «${priceFragment}» con «${rate.fragment}»)`;
  }
  if (price.status === "ok" && price.value) {
    return `No calculable (${quote.currencyReason ?? "sin tasa"})`;
  }
  return `Faltante${fragmentSuffix(price.fragment)}`;
}

function deliveryCell(quote: ReportQuote): string {
  if (quote.status === "duplicate") return "— (excluida)";
  if (!quote.fields) return "— (revisión manual)";
  const result = quote.fields.delivery;
  if (result.status === "ok" && result.value !== null) {
    return `${result.value} días${fragmentSuffix(result.fragment)}`;
  }
  return `${result.status === "invalid" ? "Inválida" : "Faltante"}${fragmentSuffix(result.fragment)}`;
}

function warrantyCell(quote: ReportQuote): string {
  if (quote.status === "duplicate") return "— (excluida)";
  if (!quote.fields) return "— (revisión manual)";
  const result = quote.fields.warranty;
  if (result.status === "ok" && result.value !== null) {
    return `${result.value} meses${fragmentSuffix(result.fragment)}`;
  }
  if (result.fragment) {
    return `Faltante «${result.fragment}»`;
  }
  return "Faltante (no mencionada)";
}

function statusCell(quote: ReportQuote): string {
  if (quote.status === "duplicate") {
    const kind = quote.duplicate?.rule === "hash" ? "duplicado literal" : "duplicado declarado";
    return `Excluida (${kind} de ${quote.duplicate?.duplicateOf ?? "?"})`;
  }
  if (quote.status === "manual_review") return "Revisión manual";
  return quote.compliance?.status ?? "No verificable";
}

function quoteAlerts(quote: ReportQuote, requirement: RequirementIngest): string[] {
  const alerts: string[] = [];
  if (quote.status === "duplicate") {
    const fragment = quote.fields?.duplicate_of.fragment ?? null;
    const kind = quote.duplicate?.rule === "hash" ? "duplicado literal (hash)" : "duplicado declarado";
    alerts.push(
      `Excluida de la comparación por ser ${kind} de ${quote.duplicate?.duplicateOf ?? "?"}${fragmentSuffix(fragment)}.`,
    );
    return alerts;
  }
  if (quote.status === "manual_review") {
    const stage = quote.manualReview?.stage === "guard" ? "guardia de inyección" : "extracción";
    alerts.push(
      `Revisión manual requerida (etapa: ${stage}; motivo: ${quote.manualReview?.reason ?? "desconocido"}).`,
    );
    return alerts;
  }
  const fields = quote.fields;
  if (!fields) return alerts;

  for (const field of quote.missing) {
    const label = FIELD_LABELS[field];
    const result = fields[field];
    if (quote.invalid.includes(field)) {
      alerts.push(`${label} faltante por fragmento inválido${fragmentSuffix(result.fragment)}.`);
    } else if (result.fragment) {
      alerts.push(`${label} faltante: el texto dice «${result.fragment}» y no informa un valor válido.`);
    } else {
      alerts.push(`${label} faltante: no se menciona en la cotización.`);
    }
  }

  if (fields.power.fragment !== null && fields.power.status !== "ok") {
    const missingParts: string[] = [];
    if (fields.unit.status !== "ok") missingParts.push("unidad");
    if (fields.regime.status !== "ok") missingParts.push("régimen");
    if (missingParts.length > 0) {
      alerts.push(
        `potencia incompleta «${fields.power.fragment}»: falta ${missingParts.join(" y ")}; no se asume unidad ni régimen y el cumplimiento queda No verificable.`,
      );
    }
  }
  if (
    fields.price.fragment !== null &&
    fields.price.status !== "ok" &&
    fields.currency.status !== "ok"
  ) {
    alerts.push(
      `precio incompleto «${fields.price.fragment}»: falta moneda; no se asume moneda y el precio en USD no es calculable.`,
    );
  }

  const power = fields.power;
  if (quote.compliance?.status === "No verificable") {
    const mismatched =
      power.status === "ok" &&
      power.value !== null &&
      (power.value.unit !== "kW" || power.value.regime !== requirement.regime);
    if (mismatched && power.value) {
      alerts.push(
        `potencia con unidad/régimen distintos (${formatAmount(power.value.amount)} ${power.value.unit} ${power.value.regime}${fragmentSuffix(power.fragment)}) frente al requisito de ${formatAmount(requirement.minKw)} kW ${requirement.regime}; no se asume equivalencia kVA = kW ni PRP = COP y el cumplimiento queda No verificable.`,
      );
    } else if (!quote.missing.includes("power")) {
      alerts.push("potencia no verificable; el cumplimiento queda No verificable.");
    }
  } else if (quote.compliance?.status === "No cumple") {
    const detail =
      power.status === "ok" && power.value
        ? `${formatAmount(power.value.amount)} ${power.value.unit} ${power.value.regime}${fragmentSuffix(power.fragment)}`
        : "sin potencia válida";
    alerts.push(
      `No cumple el requisito de ${formatAmount(requirement.minKw)} kW ${requirement.regime}: potencia ${detail}.`,
    );
  }

  if (quote.currencyReason && fields.price.status === "ok" && quote.amountUsd === null) {
    alerts.push(`no se pudo calcular el precio en USD (${quote.currencyReason}).`);
  }
  return alerts;
}

function sourceLines(quote: ReportQuote): string[] {
  if (quote.status === "manual_review") {
    return [
      `- Sin extracción: revisión manual (${quote.manualReview?.reason ?? "motivo desconocido"}).`,
    ];
  }
  const fields = quote.fields;
  if (!fields) return ["- Sin fragmentos citados."];
  const lines: string[] = [];
  for (const { key, label } of SOURCE_FIELDS) {
    const result = fields[key];
    if (result.fragment !== null) {
      lines.push(`- ${label}: «${result.fragment}» (estado: ${result.status}).`);
    }
  }
  return lines.length > 0 ? lines : ["- Sin fragmentos citados."];
}

function deliveryDays(quote: ReportQuote): number | null {
  const result = quote.fields?.delivery;
  return result?.status === "ok" ? result.value : null;
}

function warrantyMonths(quote: ReportQuote): number | null {
  const result = quote.fields?.warranty;
  return result?.status === "ok" ? result.value : null;
}

function compareCompliant(a: ReportQuote, b: ReportQuote): number {
  if (a.amountUsd !== b.amountUsd) {
    if (a.amountUsd === null) return 1;
    if (b.amountUsd === null) return -1;
    return a.amountUsd - b.amountUsd;
  }
  const aDays = deliveryDays(a);
  const bDays = deliveryDays(b);
  if (aDays !== bDays) {
    if (aDays === null) return 1;
    if (bDays === null) return -1;
    return aDays - bDays;
  }
  const aWarranty = warrantyMonths(a) !== null ? 0 : 1;
  const bWarranty = warrantyMonths(b) !== null ? 0 : 1;
  return aWarranty - bWarranty || a.id.localeCompare(b.id);
}

function rankingSummary(quote: ReportQuote, rate: RateIngest): string {
  return `potencia ${powerCell(quote)}; precio ${usdCell(quote, rate)}; entrega ${deliveryCell(quote)}; garantía ${warrantyCell(quote)}`;
}

function validationItems(input: ReportInput): string[] {
  const { requirement, rate, quotes } = input;
  const items: string[] = [
    "Revisar la recomendación y asumir la decisión final; el sistema no elige un ganador ni realiza compras.",
  ];
  for (const quote of quotes) {
    if (quote.status === "duplicate") {
      const fragment = quote.fields?.duplicate_of.fragment ?? null;
      const kind = quote.duplicate?.rule === "hash" ? "duplicado literal" : "duplicado declarado";
      items.push(
        `Confirmar que ${quote.id} es realmente ${kind} de ${quote.duplicate?.duplicateOf ?? "?"}${fragmentSuffix(fragment)} antes de descartarlo definitivamente.`,
      );
      continue;
    }
    if (quote.status === "manual_review") {
      items.push(
        `Revisar manualmente ${quote.id} (motivo: ${quote.manualReview?.reason ?? "desconocido"}) antes de usarlo en la comparación.`,
      );
      continue;
    }
    const fields = quote.fields;
    if (!fields) continue;
    const cited = SOURCE_FIELDS.filter(({ key }) => fields[key].fragment !== null)
      .map(({ key, label }) => `${label} «${fields[key].fragment}»`)
      .join(", ");
    items.push(
      `Confirmar con el proveedor ${quote.id} que los datos extraídos coinciden con su oferta (${cited || "sin fragmentos"}).`,
    );
    const missingWarranty = quote.missing.includes("warranty");
    if (quote.compliance?.status === "No verificable") {
      const extra = missingWarranty ? " y la garantía" : "";
      items.push(
        `No asumir equivalencias para ${quote.id}: confirmar la potencia en kW ${requirement.regime}${extra} usando el borrador drafts/${quote.id}.md.`,
      );
    } else if (missingWarranty) {
      items.push(
        `Solicitar a ${quote.id} la garantía faltante con el borrador drafts/${quote.id}.md; no asumir un valor.`,
      );
    }
    const otherMissing = quote.missing.filter(
      (field) => field !== "warranty" && field !== "power",
    );
    for (const field of otherMissing) {
      items.push(
        `Solicitar a ${quote.id} el dato faltante de ${FIELD_LABELS[field]} usando el borrador drafts/${quote.id}.md.`,
      );
    }
    if (fields.price.status === "ok" && fields.price.value?.currency !== "USD") {
      items.push(
        `Verificar la vigencia de la tasa «${rate.fragment}» antes de usar el monto convertido de ${quote.id}.`,
      );
    }
    if (quote.compliance?.status === "No cumple") {
      items.push(
        `Revisar con ${quote.id} las condiciones de potencia antes de descartarlo; el sistema marca No cumple con el fragmento citado.`,
      );
    }
  }
  items.push(
    `Verificar que el requisito «${requirement.fragment}» y la tasa «${rate.fragment}» correspondan al caso antes de decidir.`,
  );
  items.push(
    "Revisar los borradores en drafts/ y enviarlos manualmente si corresponde; el sistema nunca envía correos.",
  );
  return items;
}

export function buildReport(input: ReportInput): string {
  const { requirement, rate, quotes, usage, fixtureMode, model } = input;
  const lines: string[] = [];

  lines.push("# Reporte comparativo de cotizaciones");
  lines.push("");
  lines.push("## Requisito y tasa");
  lines.push("");
  lines.push(
    `- **Requisito:** generador de al menos ${formatAmount(requirement.minKw)} kW ${requirement.regime} — fragmento citado: «${requirement.fragment}».`,
  );
  lines.push(
    `- **Tasa de conversión:** «${rate.fragment}» — ${rate.from} a ${rate.to}, valor ${formatAmount(rate.value)}.`,
  );

  lines.push("");
  lines.push("## Ofertas");
  lines.push("");
  lines.push(
    "| ID | Potencia | Precio original | Precio USD | Entrega | Garantía | Estado de cumplimiento |",
  );
  lines.push("| --- | --- | --- | --- | --- | --- | --- |");
  for (const quote of quotes) {
    const cells = [
      quote.id,
      powerCell(quote),
      priceCell(quote),
      usdCell(quote, rate),
      deliveryCell(quote),
      warrantyCell(quote),
      statusCell(quote),
    ];
    lines.push(`| ${cells.map(mdCell).join(" | ")} |`);
  }

  lines.push("");
  lines.push("## Fuentes citadas por oferta");
  for (const quote of quotes) {
    lines.push("");
    lines.push(`### ${quote.id}`);
    lines.push("");
    lines.push(...sourceLines(quote));
  }

  lines.push("");
  lines.push("## Alertas por oferta");
  lines.push("");
  let alertCount = 0;
  for (const quote of quotes) {
    for (const alert of quoteAlerts(quote, requirement)) {
      alertCount += 1;
      lines.push(`- **${quote.id}:** ${alert}`);
    }
  }
  if (alertCount === 0) {
    lines.push("- Sin alertas.");
  }

  const compliant = quotes
    .filter((quote) => quote.status === "evaluated" && quote.compliance?.status === "Cumple")
    .sort(compareCompliant);
  const others = quotes.filter((quote) => !compliant.includes(quote));

  lines.push("");
  lines.push("## Recomendación");
  lines.push("");
  const best = compliant[0];
  if (!best) {
    lines.push(
      "**Recomendación preliminar:** ninguna cotización cumple el requisito de forma verificable; no se recomienda una opción y la persona responsable debe decidir cómo continuar.",
    );
  } else {
    lines.push(
      `**Recomendación preliminar: ${best.id}** (sujeta a revisión y decisión de una persona).`,
    );
    lines.push("");
    const reasons: string[] = [];
    if (best.amountUsd !== null) {
      const fragment = best.fields?.price.status === "ok" ? best.fields.price.fragment : null;
      reasons.push(`menor precio en USD (USD ${formatAmount(best.amountUsd)}${fragmentSuffix(fragment)})`);
    }
    const days = deliveryDays(best);
    if (days !== null) {
      const fragment = best.fields?.delivery.status === "ok" ? best.fields.delivery.fragment : null;
      reasons.push(`entrega más corta (${days} días${fragmentSuffix(fragment)})`);
    }
    const months = warrantyMonths(best);
    if (months !== null) {
      const fragment = best.fields?.warranty.status === "ok" ? best.fields.warranty.fragment : null;
      reasons.push(`informa garantía (${months} meses${fragmentSuffix(fragment)})`);
    }
    const detail =
      reasons.length > 0
        ? `: ${reasons.join("; ")}`
        : " por ser la primera opción que cumple el requisito";
    lines.push(`${best.id} cumple el requisito y queda primero en el orden propuesto${detail}.`);
  }
  lines.push("");
  lines.push("Orden propuesto:");
  lines.push("");
  let position = 1;
  for (const quote of compliant) {
    const label = position === 1 ? "recomendada preliminarmente" : "alternativa que cumple";
    lines.push(
      `${position}. **${quote.id}** — ${quote.compliance?.status ?? ""} (${label}): ${rankingSummary(quote, rate)}.`,
    );
    position += 1;
  }
  for (const quote of others) {
    if (quote.status === "duplicate") {
      lines.push(`${position}. **${quote.id}** — ${statusCell(quote)}; no participa en la comparación.`);
    } else if (quote.status === "manual_review") {
      lines.push(`${position}. **${quote.id}** — Revisión manual; no comparado automáticamente.`);
    } else {
      lines.push(
        `${position}. **${quote.id}** — ${quote.compliance?.status ?? "No verificable"}: ${rankingSummary(quote, rate)}.`,
      );
    }
    position += 1;
  }
  lines.push("");
  lines.push(
    "Esta recomendación ordena las opciones con datos citados, pero no decide por la persona responsable: la decisión final queda en manos de una persona tras la revisión indicada abajo.",
  );

  lines.push("");
  lines.push("## Qué debe validar una persona");
  lines.push("");
  for (const item of validationItems(input)) {
    lines.push(`- ${item}`);
  }

  lines.push("");
  lines.push("## Costos y ejecución");
  lines.push("");
  lines.push(
    `- **Modo de ejecución:** ${fixtureMode ? "offline con respuestas grabadas (fixtures); no se llamó a la API real" : "API real de OpenAI"}.`,
  );
  lines.push(`- **Modelo:** ${model}.`);
  lines.push("");
  lines.push("| Tipo | Llamadas | Tokens entrada | Tokens salida | Costo estimado (USD) |");
  lines.push("| --- | --- | --- | --- | --- |");
  const rows: [string, UsageSummary["total"]][] = [
    ["Responses", usage.responses],
    ["Decisions", usage.decisions],
    ["Total", usage.total],
  ];
  for (const [label, summary] of rows) {
    lines.push(
      `| ${label} | ${summary.calls} | ${formatAmount(summary.inputTokens)} | ${formatAmount(summary.outputTokens)} | ${formatCostUsd(summary.costUsd)} |`,
    );
  }
  lines.push("");
  lines.push(
    `Costo estimado total: ${formatCostUsd(usage.total.costUsd)} (${formatAmount(usage.total.inputTokens + usage.total.outputTokens)} tokens en total). El detalle por llamada está en decisions.log.`,
  );
  lines.push("");

  return lines.join("\n");
}
