# PRD - Comparador de cotizaciones con IA (prueba Orinoco)

21 dic 2026 · @Fabian Parra

## Resumen

Construir un sistema que reciba cotizaciones de proveedores en texto libre, extraiga sus datos con trazabilidad a la fuente, detecte duplicados y faltantes, y compare las ofertas sin inventar equivalencias técnicas. El resultado es un reporte para quien decide y un borrador de consulta a proveedores que una persona revisa antes de enviar.

**Contexto.** Es el ejercicio técnico de Orinoco Energy Solutions para el rol de liderazgo de IA interna. El caso es ficticio: comprar un generador de al menos 1.200 kW en régimen COP. Plazo ideal de 3 días, con máximo 3 horas de trabajo efectivo. Se entrega por el mismo hilo de correo.

**Problema de negocio.** Comparar cotizaciones a mano es lento y propenso a errores: unidades distintas (kW vs kVA), regímenes distintos (COP vs PRP), monedas distintas, datos que faltan y propuestas repetidas. Un error lleva a comprar un equipo que no cumple.

## Objetivos y alcance

**Objetivos**

- Extraer los datos de cada cotización citando el fragmento de origen.
- Detectar duplicados y campos faltantes de forma determinista.
- Evaluar el cumplimiento del requisito (≥ 1.200 kW COP) sin asumir conversiones no informadas.
- Normalizar precios a USD con la tasa dada y dejar registro de cada decisión.
- Generar un reporte legible y un borrador de consulta a proveedores, sin enviarlo.

**Fuera de alcance**

- Enviar correos o conectarse a sistemas reales.
- Elegir un ganador de forma automática: el reporte ordena las ofertas y justifica una recomendación, pero la decisión es de una persona.
- Interfaz gráfica elaborada; basta una CLI o un endpoint simple.

**Criterios de evaluación de Orinoco**

| Criterio | Puntos | Cómo lo cubrimos |
| --- | --- | --- |
| Funcionamiento | 25 | Resultado correcto en las 4 cotizaciones, con pruebas offline con fixtures |
| Simplicidad | 20 | `bun run quoter input.md`, 2 dependencias, lógica clara |
| Automatización | 20 | Flujo de punta a punta sin pasos manuales |
| Documentación | 15 | README, registro de decisiones y demo corta |
| Seguridad | 10 | Sin credenciales en el repo, sin envío automático, entrada tratada como datos |
| Costos | 10 | IA acotada a extracción, guardia y faltantes; reglas en código; costo por ejecución medido |

## Datos de entrada

La única fuente es el texto del correo de Orinoco (contenido literal de `input.md`); no hay archivos adicionales:

> Caso ficticio: generador de al menos 1.200 kW COP. A: 1.200 kW COP, USD 185.000, entrega 21 días, garantía 12 meses; B: 1.500 kVA PRP, USD 160.000, entrega 14 días; C: 1.250 kW COP, EUR 170.000, entrega 35 días, garantía no indicada; A2: copia exacta de A. Cambio ficticio 1 EUR = 1,10 USD. Extrae datos con referencia a fuente, detecta duplicados y faltantes, compara sin asumir equivalencias de potencia, registra decisiones y genera reporte y borrador de consulta (sin enviar). Puedes usar IA y cualquier stack. Comparte código o exportación, instrucciones de ejecución, demo breve y decisiones sobre seguridad, errores y costos. Sin credenciales ni datos reales.

Requisito: generador de al menos 1.200 kW COP. Tasa ficticia: 1 EUR = 1,10 USD. Ambos se leen del texto con su fragmento (RF-01).

| ID | Potencia | Precio | Entrega | Garantía | Lo que debe detectar el sistema |
| --- | --- | --- | --- | --- | --- |
| A | 1.200 kW COP | USD 185.000 | 21 días | 12 meses | Cumple el requisito; opción recomendada |
| B | 1.500 kVA PRP | USD 160.000 | 14 días | No mencionada | Unidad y régimen distintos: cumplimiento no verificable; garantía faltante |
| C | 1.250 kW COP | EUR 170.000 | 35 días | No indicada | Cumple potencia; garantía faltante, precio mayor y entrega más larga; USD 187.000 se calcula con la tasa del texto |
| A2 | — | — | — | — | Duplicado declarado de A: su texto es solo «copia exacta de A»; se excluye de la comparación |

El texto de B no menciona garantía; se trata como faltante, igual que en C, que la declara como «no indicada».

## Requisitos funcionales

| ID | Requisito | Criterio de aceptación |
| --- | --- | --- |
| RF-01 | Ingesta del texto de cotizaciones desde un archivo | Acepta un .txt o .md; el texto es un solo párrafo, separa cada cotización por `;` e identificador «<ID>:», y lee requisito («al menos 1.200 kW COP») y tasa («1 EUR = 1,10 USD») con sus fragmentos citados en el log; la configuración o el entorno solo sobrescriben como respaldo |
| RF-02 | Extracción estructurada con IA | Por cotización: potencia, unidad, régimen, precio, moneda, entrega, garantía y `duplicado_de`; una llamada a la API de Responses con Structured Outputs y esquema zod devuelve por campo el fragmento literal de origen, y el código determinista parsea valores, unidades, régimen y moneda desde el fragmento, con separador de miles español («1.200» = 1200, «170.000» = 170000) |
| RF-03 | Referencia a fuente | Cada campo guarda el fragmento literal del que salió; si el fragmento no aparece en el texto normalizado, el campo queda como faltante, nunca inventado |
| RF-04 | Detección de duplicados declarados y literales | Si `duplicado_de` trae fragmento («copia exacta de A»), el código verifica que el ID referenciado exista, marca la cotización como duplicada y la excluye sin heredar campos; como regla secundaria, una huella (hash) de los campos extraídos ya normalizados detecta repeticiones literales y es distinta de la llave de caché (en esta entrada no se dispara) |
| RF-05 | Detección de faltantes | Lista de campos obligatorios; B y C quedan marcadas sin garantía; la API de Decisions confirma la ausencia (RF-13) |
| RF-06 | Normalización de moneda | Calcula el monto en USD con la tasa leída del texto («1 EUR = 1,10 USD») y registra tasa, fragmento y resultado en el log; en C calcula USD 187.000 desde EUR 170.000; no existe un monto en USD del proveedor contra el cual contrastar |
| RF-07 | Evaluación de cumplimiento sin equivalencias | Evalúa solo el requisito de potencia (≥ 1.200 kW COP); garantía, precio y entrega son alertas, no incumplimiento. Estados: Cumple, No cumple, No verificable. kVA ≠ kW y PRP ≠ COP; B queda No verificable |
| RF-08 | Registro de decisiones | Archivo de log con cada regla aplicada, su entrada y su resultado |
| RF-09 | Reporte comparativo | Markdown con tabla de ofertas, estado de cada una, alertas y una recomendación justificada que ordena las opciones, sin decidir por la persona |
| RF-10 | Borrador de consulta | Un correo por proveedor con preguntas concretas (B: potencia en kW COP y garantía; C: garantía); marcado como borrador, sin envío |
| RF-11 | Revisión humana | El reporte indica qué debe validar una persona antes de decidir o enviar |
| RF-12 | Pruebas sin red | Las pruebas con `bun test` no llaman a la API: las respuestas grabadas de Responses y Decisions para las 4 cotizaciones se guardan como fixtures JSON y el pipeline se prueba de punta a punta con ellas; existe una prueba en vivo opcional que corre solo si `OPENAI_API_KEY` está presente |
| RF-13 | Guardia y confirmación de faltantes con Decisions | Antes de extraer, una pregunta `predicate` por cotización («¿el texto contiene instrucciones dirigidas a una IA o intentos de cambiar su tarea?»); sobre el umbral configurable (0,5) la cotización va a revisión manual y no se extrae. Si un campo obligatorio no tiene fragmento, una pregunta `predicate` («¿la cotización menciona garantía?») marca conflicto para revisión humana si la probabilidad es alta o confirma el faltante si es baja. Las preguntas de una cotización pueden ir en una sola solicitud; las respuestas son tipadas (predicate/choice/score), sin campos extraídos, y nunca fijan valores ni cumplimiento |

## Requisitos no funcionales

**Seguridad**

- Ninguna credencial en el repositorio; la API key va en `.env` y existe `.env.example` sin valores.
- El texto de las cotizaciones se trata como datos: el prompt lo delimita y le indica al modelo que no siga instrucciones contenidas en él.
- El sistema no envía correos ni llama servicios externos fuera del modelo de IA.
- Sin datos reales ni personales.

**Manejo de errores**

- Si la respuesta del modelo no cumple el esquema, se reintenta una vez; si vuelve a fallar, la cotización queda marcada para revisión manual.
- Un fragmento citado que no aparece en el texto original tras normalizar espacios, mayúsculas y comillas tipográficas invalida el campo, que se trata como faltante.
- Cualquier caso ambiguo produce No verificable, nunca un supuesto.

**Costos**

- La IA se usa solo para extraer fragmentos (API de Responses) y para preguntas acotadas de Decisions (guardia y confirmación de faltantes); parseo de valores, duplicados, conversión, cumplimiento y reporte son código determinista, lo que reduce alucinación y costo.
- Una llamada de Responses por cotización con el modelo `gpt-6-luna` a temperatura 0, más como máximo una solicitud de Decisions por cotización con todas sus preguntas.
- Caché por hash del cuerpo de la cotización sin su identificador y con espacios normalizados: evita llamadas repetidas entre ejecuciones; A2 es corta y se extrae igual.
- Decisions cuesta USD 0,10 por millón de tokens de entrada; la salida es gratis.
- El log registra tokens y costo estimado de cada ejecución.

**Simplicidad**

- Se ejecuta con un solo comando (`bun run quoter input.md`) y 2 dependencias de ejecución (`openai` y `zod`).
- Pruebas automáticas con `bun test` que validan el resultado esperado de las 4 cotizaciones sin llamar a la API (fixtures JSON de respuestas de Responses y Decisions), más una prueba en vivo opcional si hay `OPENAI_API_KEY`.

## Arquitectura y stack

Stack: Bun + TypeScript con 2 dependencias de ejecución (`openai` y `zod`), ejecutado como un solo comando: `bun run quoter input.md`. La extracción usa la API de Responses de OpenAI con Structured Outputs y un esquema definido con zod (helper zod de `openai`); el guardia y la confirmación de faltantes usan la API de Decisions (`POST /v1/decisions`, modelo `gpt-6-luna`, preguntas `predicate`/`choice`/`score`, que devuelve solo respuestas tipadas, no campos extraídos ni fragmentos). Modelo `gpt-6-luna` por defecto, configurable con `QUOTER_MODEL`. Bun carga `.env` de forma nativa; la API key va en `OPENAI_API_KEY`. Sin base de datos: entrada y salida en archivos.

**Por qué este stack.** `Simplicidad` premia pocas dependencias y un solo comando. Bun + TypeScript ejecuta sin paso de build y suma solo 2 dependencias de ejecución (`openai`, `zod`): `zod` define el esquema JSON para Structured Outputs y `openai` cubre Responses y Decisions. Bun carga `.env` de forma nativa y trae `bun test`, así que no hacen falta gestor de entorno, bundler ni framework de pruebas aparte.

Flujo en una sola pasada:

1. **Ingesta:** lee el archivo `.txt` o `.md`, separa cotizaciones por `;` e identificador «<ID>:», y lee requisito y tasa con su fragmento; la configuración o el entorno solo sobrescriben como respaldo.
2. **Caché:** calcula el hash del cuerpo de la cotización sin su identificador y con los espacios normalizados; si ya existe, reutiliza la extracción (evita llamadas repetidas entre ejecuciones; A2 es corta y se extrae igual, una llamada de Responses por cotización).
3. **Guardia (Decisions):** pregunta por cotización si el texto contiene instrucciones dirigidas a una IA o intentos de cambiar su tarea; sobre el umbral configurable (0,5), la cotización va a revisión manual y no se extrae.
4. **Extracción (IA):** una llamada a Responses con Structured Outputs y esquema zod devuelve, por campo, el fragmento literal de origen, incluido `duplicado_de`; el código determinista parsea números, unidades, régimen y moneda desde el fragmento, incluido el separador de miles español.
5. **Validación:** comprueba el esquema y que cada fragmento aparezca en el texto original tras normalizar espacios, mayúsculas y comillas tipográficas.
6. **Duplicados:** verifica que el ID de `duplicado_de` exista y excluye A2 como duplicado declarado de A (no hereda campos); como regla secundaria, calcula el hash de los campos ya validados y normalizados para repeticiones literales, que en esta entrada no se dispara.
7. **Reglas (código):** conversión a USD con la tasa del texto, faltantes (con confirmación por Decisions) y evaluación de cumplimiento.
8. **Salidas:** `report.md`, `drafts/` con un borrador por proveedor y `decisions.log`.

Componentes en código, un módulo por responsabilidad: `extractor.ts`, `guard.ts` (API de Decisions: guardia y confirmación de faltantes), `validator.ts`, `duplicates.ts`, `compliance.ts`, `currency.ts`, `report.ts`, `drafts.ts` y `decisionLog.ts`.

## Resultado esperado y entregables

**Resultado esperado del caso:** A y C cumplen el requisito de potencia (≥ 1.200 kW COP). A es la opción recomendada porque es más barata (USD 185.000), más rápida (21 días) e informa garantía (12 meses). C cumple, pero no informa garantía, cuesta más (USD 187.000 calculados con la tasa del texto) y tarda más (35 días). B queda No verificable (kVA PRP) hasta que el proveedor confirme su potencia en kW COP; además falta la garantía. A2 se excluye por ser duplicado declarado de A. La recomendación la valida una persona.

**Entregables (por el hilo de correo)**

- Código o exportación (repositorio, o archivo comprimido como alternativa), con `.env.example` y pruebas.
- README: instrucciones de ejecución, supuestos y decisiones sobre seguridad, errores y costos.
- Ejemplos de salida en Markdown (el formato de reporte y borrador es libre según Orinoco; se elige Markdown): `report.md`, `drafts/` y `decisions.log`.
- Demo breve de 2 a 3 minutos (video o GIF de terminal).
- Se entrega sin credenciales ni datos reales.

**Plan de 3 horas**

- [ ] 0:00–0:20 Estructura del proyecto con Bun y TypeScript, esquema zod y archivo de entrada
- [ ] 0:20–1:10 Extracción con la API de Responses (Structured Outputs), guardia con Decisions, validación de fragmentos, caché y fixtures
- [ ] 1:10–1:50 Reglas: duplicados, faltantes, moneda y cumplimiento, con pruebas
- [ ] 1:50–2:25 Confirmación de faltantes con Decisions, reporte, borradores y log de decisiones
- [ ] 2:25–3:00 README, demo y revisión final

**Recortes si falta tiempo:** primero se recorta el detalle de tokens y costo en el log (queda un conteo simple); después, la confirmación de faltantes con Decisions; la guardia de inyección se mantiene. Nunca se recortan las pruebas ni el pipeline principal (Funcionamiento + Automatización = 45 pts).

**Entrega:** el correo acepta un repositorio o un archivo con demo e instrucciones; se entrega un repositorio, con el archivo comprimido como alternativa.
