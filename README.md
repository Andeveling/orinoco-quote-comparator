# Quoter — comparador de cotizaciones con IA

Página del proyecto (diagrama, resultados y decisiones): <https://andeveling.github.io/orinoco-quote-comparator/>

Demostración (pruebas, ejecución offline, reporte y borrador):

![Demo: pruebas, ejecución offline, reporte y borrador](demo.gif)

Quoter recibe el correo de cotizaciones de generadores en texto libre, extrae los datos de cada oferta citando el fragmento literal de origen, detecta duplicados y campos faltantes, convierte precios a USD con la tasa del texto y evalúa el cumplimiento del requisito sin asumir equivalencias técnicas. Genera un reporte para quien decide, un borrador de consulta por proveedor y un registro de decisiones. La decisión final y el envío siempre quedan en manos de una persona.

## Requisitos

- Bun ≥ 1.4.
- Para el modo con IA: `OPENAI_API_KEY` (el modo offline no necesita clave ni red).

## Inicio rápido

```bash
bun install && bun run quoter input.md
```

Sin `OPENAI_API_KEY`, el comando corre en **modo offline** con las respuestas reales grabadas en `fixtures/`, lo indica en pantalla y no llama a la API.

Para usar la API real:

```bash
cp .env.example .env
# edite .env y complete OPENAI_API_KEY
bun run quoter input.md
```

Bun carga `.env` automáticamente. `.env` está en `.gitignore`: no lo comparta ni lo suba. El modelo por defecto es `gpt-6-luna` (se puede cambiar con `QUOTER_MODEL`).

## Salidas

El comando escribe en `out/`:

- `out/report.md`: requisito y tasa con sus fragmentos, tabla de ofertas, alertas, recomendación preliminar, qué debe validar una persona y costos.
- `out/drafts/<ID>.md`: borradores de consulta para las cotizaciones que necesitan confirmación (en el caso de ejemplo, B y C). Se marcan como «BORRADOR — NO ENVIAR».
- `out/decisions.log`: registro en JSON Lines de cada regla aplicada, fragmento validado, resultado y uso de tokens/costo.

Hay una salida de ejemplo lista para revisar en [`examples/report.md`](examples/report.md), [`examples/drafts/`](examples/drafts) y [`examples/decisions.log`](examples/decisions.log).

## Resultado esperado

| ID | Potencia | Precio USD | Entrega | Garantía | Estado |
| --- | --- | --- | --- | --- | --- |
| A | 1.200 kW COP | USD 185.000 | 21 días | 12 meses | Cumple — recomendada preliminarmente |
| B | 1.500 kVA PRP | USD 160.000 | 14 días | Faltante | No verificable |
| C | 1.250 kW COP | USD 187.000 | 35 días | Faltante | Cumple — alternativa |
| A2 | — | — | — | — | Excluida: duplicado declarado de A |

A es la recomendación preliminar por ser la opción más barata, más rápida e informar garantía. C cumple la potencia, pero cuesta más (EUR 170.000 × 1,10 = USD 187.000 con la tasa del texto), tarda más y no informa garantía. B no se puede verificar mientras no confirme potencia en kW COP y garantía. A2 no participa en la comparación.

## Cómo funciona

El flujo está en [`src/pipeline.ts`](src/pipeline.ts) y combina IA acotada con reglas deterministas:

1. **Ingesta (código):** lee requisito, tasa y cotizaciones desde el texto (`src/input/ingest.ts`).
2. **Caché y guardia (IA):** si la cotización ya está en caché, reutiliza la extracción; si no, una pregunta `predicate` a Decisions revisa si el texto intenta inyectar instrucciones. Sobre el umbral 0,5 la cotización va a revisión manual y no se extrae (`src/ai/cache.ts`, `src/ai/guard.ts`).
3. **Extracción (IA):** una llamada a Responses con Structured Outputs devuelve solo fragmentos literales compuestos (potencia, precio, entrega, garantía, duplicado de). Si falla el esquema o la API, reintenta una vez (`src/ai/extractor.ts`, `src/ai/client.ts`).
4. **Validación y reglas (código):** verifica que cada fragmento exista en el texto y parsea números, unidades, régimen y moneda; detecta duplicados, faltantes, convierte a USD y evalúa cumplimiento sin equivalencias (`src/rules/`).
5. **Salidas (código):** arma reporte, borradores y log de decisiones (`src/output/`).

La IA nunca decide valores, cumplimiento, moneda ni duplicados: solo extrae fragmentos y responde la guardia. Toda la lógica de negocio es código determinista.

## Decisiones de diseño

### Seguridad

- Sin credenciales en el repositorio: `.env` está ignorado y `.env.example` no tiene valores.
- La entrada se trata como datos: el prompt la delimita con `<quote>…</quote>`, neutraliza variantes del delimitador y prohíbe seguir instrucciones contenidas en el texto.
- La guardia con Decisions corre antes de extraer y puede derivar a revisión manual.
- Las llamadas a Responses usan `store: false`.
- El sistema nunca envía correos ni llama a servicios externos fuera de la API de OpenAI; los borradores se revisan y envían manualmente.
- No se incluyen datos reales ni personales.

### Errores

- Si la respuesta del modelo no cumple el esquema (o falla la API), se reintenta una vez; si vuelve a fallar, la cotización queda en revisión manual.
- Un fragmento que no aparece en el texto original (tras normalizar espacios, mayúsculas y comillas tipográficas) invalida el campo y se trata como faltante.
- Cualquier caso ambiguo produce **No verificable**, nunca un supuesto.
- Incidencia real documentada (L6): la primera grabación con `gpt-6-luna` devolvió fragmentos partidos en campos separados (`"1.200"`, `"kW"`, régimen nulo), mientras los parsers esperaban fragmentos compuestos (`"1.200 kW COP"`); las fixtures sintéticas habían ocultado el fallo y varias pruebas offline pasaron en verde mientras la ejecución real fallaba. Se corrigió el esquema para exigir solo fragmentos compuestos y derivar unidad, régimen y moneda en código; las fixtures actuales son grabaciones reales.

### Costos

La IA solo se usa para extraer fragmentos (Responses) y para la guardia (Decisions). Parseo, duplicados, conversión, cumplimiento y reporte son código.

Precios oficiales de `gpt-6-luna` estándar, contexto corto, según <https://developers.openai.com/api/docs/pricing> al 2026-12-21: Responses USD 0,10 por 1M de tokens de entrada (entrada cacheada USD 0,01/1M) y USD 0,50 por 1M de salida; Decisions USD 0,10 por 1M de entrada y salida gratis.

Ejecución real con `gpt-6-luna` y caché fría (2026-12-21):

| Tipo | Llamadas | Tokens entrada | Tokens salida | Costo (USD) |
| --- | --- | --- | --- | --- |
| Responses | 4 | 2.459 | 326 | 0,0004089 |
| Decisions | 4 | 1.111 | 0 | 0,0001111 |
| Total | 8 | 3.570 | 326 | **0,00052** |

Fórmula: `(tokens_entrada × tarifa_entrada + tokens_salida × tarifa_salida) / 1.000.000`. Para Responses: `(2.459 × 0,10 + 326 × 0,50) / 1.000.000 = USD 0,0004089`; para Decisions: `(1.111 × 0,10 + 0 × 0) / 1.000.000 = USD 0,0001111`. Total ≈ USD 0,0005 (≈ USD 0,0004 de Responses). La repetición con caché caliente no hace llamadas y cuesta USD 0. La salida offline con fixtures usa los tokens grabados (≈ USD 0,0005).

No se envía `temperature`: una prueba en vivo con `gpt-6-luna` devolvió HTTP 400 `unsupported_parameter` («Unsupported parameter: 'temperature' is not supported with this model.»). La determinación se apoya en Structured Outputs y en la validación de fragmentos literales. Cada llamada registra tokens y costo estimado en `decisions.log` y en el reporte.

## Pruebas

```bash
OPENAI_API_KEY= bun test
bun run typecheck
```

- `OPENAI_API_KEY= bun test` corre offline con las fixtures reales de `fixtures/` (Respuestas de Responses y Decisions para A, B, C y A2) y no llama a la API.
- La prueba en vivo es opcional: solo se ejecuta si `OPENAI_API_KEY` está presente.
- `bun run record` vuelve a grabar las fixtures contra la API real (requiere clave y red; no se ejecuta en las pruebas).

## Limitaciones

- Un solo formato de entrada: texto de un correo en `.txt` o `.md`, con requisito («al menos … kW COP») y tasa («1 EUR = 1,10 USD») legibles en el texto y cotizaciones separadas por `;` e identificador `<ID>:`.
- Las reglas no convierten kVA↔kW ni PRP↔COP; si falta unidad o régimen, el resultado es No verificable.
- Precios y estimación de costo corresponden a `gpt-6-luna` al 2026-12-21; si se cambia `QUOTER_MODEL`, el costo estimado sigue usando esas tarifas.
- Es una CLI sin interfaz gráfica ni integraciones reales de correo; no envía nada.

## Cómo se cubren los criterios de evaluación

| Criterio | Puntos | Dónde se cubre |
| --- | --- | --- |
| Funcionamiento | 25 | Resultado correcto para A/B/C/A2 en [`examples/report.md`](examples/report.md); pruebas offline de punta a punta en `tests/pipeline.test.ts`; prueba en vivo opcional. |
| Simplicidad | 20 | Un comando (`bun run quoter input.md`), 2 dependencias de ejecución (`openai`, `zod`), flujo en `src/pipeline.ts`. |
| Automatización | 20 | Flujo completo ingesta → caché/guardia → extracción → reglas → reporte, borradores y log sin pasos manuales. |
| Documentación | 15 | Este README, `AGENTS.md` para agentes, `examples/`, `demo.gif` y `demo.tape` (con el que se grabó el GIF). |
| Seguridad | 10 | Sin secretos en el repo, guardia de inyección antes de extraer, entrada delimitada como datos, sin envío de correos, `store: false`; detalle en «Seguridad». |
| Costos | 10 | IA acotada a extracción y guardia, reglas en código, caché, medición real de tokens y costo (≈ USD 0,0005) y segundo run en USD 0; detalle en «Costos». |
