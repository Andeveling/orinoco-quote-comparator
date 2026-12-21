import { describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ingestFile, ingestText } from "../src/input/ingest";

const INPUT_PATH = join(import.meta.dir, "..", "input.md");

const S1_PARAGRAPH =
  "Caso ficticio: generador de al menos 1.200 kW COP. A: 1.200 kW COP, USD 185.000, entrega 21 días, garantía 12 meses; B: 1.500 kVA PRP, USD 160.000, entrega 14 días; C: 1.250 kW COP, EUR 170.000, entrega 35 días, garantía no indicada; A2: copia exacta de A. Cambio ficticio 1 EUR = 1,10 USD. Extrae datos con referencia a fuente, detecta duplicados y faltantes, compara sin asumir equivalencias de potencia, registra decisiones y genera reporte y borrador de consulta (sin enviar). Puedes usar IA y cualquier stack. Comparte código o exportación, instrucciones de ejecución, demo breve y decisiones sobre seguridad, errores y costos. Sin credenciales ni datos reales.";

describe("ingestInput", () => {
  test("input.md contains exactly the S1 paragraph with a single trailing newline", async () => {
    const raw = await readFile(INPUT_PATH, "utf8");
    expect(raw).toBe(`${S1_PARAGRAPH}\n`);
  });

  test("reads requirement and rate with literal fragments from input.md", async () => {
    const result = await ingestFile(INPUT_PATH);

    expect(result.requirement).toEqual({
      minKw: 1200,
      regime: "COP",
      fragment: "al menos 1.200 kW COP",
    });
    expect(result.rate).toEqual({
      from: "EUR",
      to: "USD",
      value: 1.1,
      fragment: "1 EUR = 1,10 USD",
    });
  });

  test("segments the four S1 quote bodies exactly and excludes trailing email text", async () => {
    const text = await readFile(INPUT_PATH, "utf8");
    const { quotes } = await ingestFile(INPUT_PATH);

    expect(quotes.map((quote) => quote.id)).toEqual(["A", "B", "C", "A2"]);
    expect(quotes.map((quote) => quote.body)).toEqual([
      "1.200 kW COP, USD 185.000, entrega 21 días, garantía 12 meses",
      "1.500 kVA PRP, USD 160.000, entrega 14 días",
      "1.250 kW COP, EUR 170.000, entrega 35 días, garantía no indicada",
      "copia exacta de A",
    ]);

    for (const quote of quotes) {
      expect(quote.fragmentOffset).toBe(text.indexOf(quote.body));
      expect(text.slice(quote.fragmentOffset, quote.fragmentOffset + quote.body.length)).toBe(
        quote.body,
      );
    }
  });

  test("segments general IDs by marker rather than only by semicolon", () => {
    const text =
      "Caso ficticio: generador de al menos 900 kW COP. D: 900 kW COP, USD 100.000, entrega 5 días; E2: copia exacta de D. Cambio ficticio 1 EUR = 1,10 USD. Texto de cierre que no es cotización.";
    const result = ingestText(text);

    expect(result.requirement).toEqual({
      minKw: 900,
      regime: "COP",
      fragment: "al menos 900 kW COP",
    });
    expect(result.rate).toEqual({
      from: "EUR",
      to: "USD",
      value: 1.1,
      fragment: "1 EUR = 1,10 USD",
    });
    expect(result.quotes).toEqual([
      {
        id: "D",
        body: "900 kW COP, USD 100.000, entrega 5 días",
        fragmentOffset: text.indexOf("900 kW COP, USD 100.000, entrega 5 días"),
      },
      {
        id: "E2",
        body: "copia exacta de D",
        fragmentOffset: text.indexOf("copia exacta de D"),
      },
    ]);
  });

  test("throws a clear error when the requirement is absent", () => {
    expect(() =>
      ingestText("A: 1.200 kW COP, USD 185.000. Cambio ficticio 1 EUR = 1,10 USD."),
    ).toThrow(/requirement/i);
  });

  test("throws a clear error when the rate is absent", () => {
    expect(() =>
      ingestText("Caso ficticio: generador de al menos 1.200 kW COP. A: 1.200 kW COP, USD 185.000."),
    ).toThrow(/rate/i);
  });
});
