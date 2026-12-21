import type { RequirementIngest } from "../input/ingest";
import type { ReportQuote } from "./report";

export interface DraftDocument {
  id: string;
  markdown: string;
}

export interface DraftsInput {
  requirement: RequirementIngest;
  quotes: ReportQuote[];
}

function clarificationQuestions(
  quote: ReportQuote,
  requirement: RequirementIngest,
): string[] {
  if (quote.status !== "evaluated" || !quote.fields) {
    return [];
  }
  const fields = quote.fields;
  const missing = new Set(quote.missing);
  const questions: string[] = [];

  const needsPower =
    missing.has("power") ||
    fields.unit.status !== "ok" ||
    fields.regime.status !== "ok" ||
    quote.compliance?.status === "No verificable";
  if (needsPower) {
    const power = fields.power;
    if (power.status === "ok" && power.value) {
      const fragment = power.fragment ?? "";
      const value = `${power.value.unit} ${power.value.regime}`;
      questions.push(
        `La cotización indica «${fragment}» (${value}). Para verificar el requisito «${requirement.fragment}» sin asumir equivalencias, ¿puede confirmar la potencia en kW ${requirement.regime}?`,
      );
    } else if (power.fragment) {
      questions.push(
        `La cotización indica «${power.fragment}», pero no se pudo verificar la potencia completa con número, unidad y régimen. Para verificar el requisito «${requirement.fragment}» sin asumir equivalencias, ¿puede confirmar la potencia en kW ${requirement.regime}?`,
      );
    } else {
      questions.push(
        `No se indicó una potencia verificable. ¿Puede confirmar la potencia en kW ${requirement.regime}?`,
      );
    }
  }

  if (missing.has("warranty")) {
    const fragment = fields.warranty.fragment;
    const intro = fragment
      ? `El texto indica «${fragment}».`
      : "La cotización no menciona la garantía.";
    questions.push(`${intro} ¿Qué garantía ofrece el equipo y por cuántos meses?`);
  }

  if (missing.has("price")) {
    questions.push("No se indicó un precio válido. ¿Puede indicar el precio y la moneda (USD o EUR)?");
  }
  if (!missing.has("price") && fields.currency.status !== "ok") {
    questions.push("No se indicó la moneda del precio. ¿En qué moneda está expresado (USD o EUR)?");
  }
  if (missing.has("delivery")) {
    questions.push("No se indicó un plazo de entrega válido. ¿Cuál es el plazo de entrega en días?");
  }

  return questions;
}

/**
 * Builds one Markdown clarification draft per supplier quote that needs
 * confirmation from missing or non-verifiable data. Drafts are never sent.
 */
export function buildDrafts(input: DraftsInput): DraftDocument[] {
  const drafts: DraftDocument[] = [];
  for (const quote of input.quotes) {
    const questions = clarificationQuestions(quote, input.requirement);
    if (questions.length === 0) {
      continue;
    }
    const lines = [
      "# BORRADOR — NO ENVIAR",
      "",
      `- **Referencia interna:** cotización ${quote.id}`,
      "- **Estado:** borrador pendiente de revisión humana; no se ha enviado.",
      "",
      `Al revisar su cotización frente al requisito «${input.requirement.fragment}», necesitamos confirmar estos datos:`,
      "",
      ...questions.map((question, index) => `${index + 1}. ${question}`),
      "",
      "Por favor, responda con los datos confirmados. Una persona revisará esta consulta antes de enviarla.",
      "",
    ];
    drafts.push({ id: quote.id, markdown: lines.join("\n") });
  }
  return drafts;
}
