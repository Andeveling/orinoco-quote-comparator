# Reporte comparativo de cotizaciones

## Requisito y tasa

- **Requisito:** generador de al menos 1.200 kW COP — fragmento citado: «al menos 1.200 kW COP».
- **Tasa de conversión:** «1 EUR = 1,10 USD» — EUR a USD, valor 1,10.

## Ofertas

| ID | Potencia | Precio original | Precio USD | Entrega | Garantía | Estado de cumplimiento |
| --- | --- | --- | --- | --- | --- | --- |
| A | 1.200 kW COP | USD 185.000 | USD 185.000 | 21 días «entrega 21 días» | 12 meses «garantía 12 meses» | Cumple |
| B | 1.500 kVA PRP | USD 160.000 | USD 160.000 | 14 días «entrega 14 días» | Faltante (no mencionada) | No verificable |
| C | 1.250 kW COP | EUR 170.000 | USD 187.000 (calculado de «EUR 170.000» con «1 EUR = 1,10 USD») | 35 días «entrega 35 días» | Faltante «garantía no indicada» | Cumple |
| A2 | — (excluida) | — (excluida) | — (excluida) | — (excluida) | — (excluida) | Excluida (duplicado declarado de A) |

## Alertas por oferta

- **B:** garantía faltante: no se menciona en la cotización.
- **B:** potencia con unidad/régimen distintos (1.500 kVA PRP) frente al requisito de 1.200 kW COP; no se asume equivalencia kVA = kW ni PRP = COP y el cumplimiento queda No verificable.
- **C:** garantía faltante: el texto dice «garantía no indicada» y no informa un valor válido.
- **A2:** Excluida de la comparación por ser duplicado declarado de A «copia exacta de A».

## Recomendación

**Recomendación preliminar: A** (sujeta a revisión y decisión de una persona).

A cumple el requisito y queda primero en el orden propuesto: menor precio en USD (USD 185.000); entrega más corta (21 días «entrega 21 días»); informa garantía (12 meses «garantía 12 meses»).

Orden propuesto:

1. **A** — Cumple (recomendada preliminarmente): potencia 1.200 kW COP; precio USD 185.000; entrega 21 días «entrega 21 días»; garantía 12 meses «garantía 12 meses».
2. **C** — Cumple (alternativa que cumple): potencia 1.250 kW COP; precio USD 187.000 (calculado de «EUR 170.000» con «1 EUR = 1,10 USD»); entrega 35 días «entrega 35 días»; garantía Faltante «garantía no indicada».
3. **B** — No verificable: potencia 1.500 kVA PRP; precio USD 160.000; entrega 14 días «entrega 14 días»; garantía Faltante (no mencionada).
4. **A2** — Excluida (duplicado declarado de A); no participa en la comparación.

Esta recomendación ordena las opciones con datos citados, pero no decide por la persona responsable: la decisión final queda en manos de una persona tras la revisión indicada abajo.

## Qué debe validar una persona

- La decisión final es de una persona: revisar la recomendación, confirmar los datos citados y enviar manualmente los borradores de drafts/ si corresponde; el sistema nunca envía correos.
- No asumir equivalencias para B: confirmar la potencia en kW COP y la garantía usando drafts/B.md.
- Solicitar a C la garantía faltante usando drafts/C.md; no asumir un valor.
- Confirmar que A2 es realmente duplicado declarado de A «copia exacta de A» antes de descartarlo definitivamente.
- Verificar la vigencia de la tasa «1 EUR = 1,10 USD» antes de usar los montos convertidos a USD.

## Costos y ejecución

- **Modo de ejecución:** offline con respuestas grabadas (fixtures); no se llamó a la API real.
- **Modelo:** gpt-6-luna.

| Tipo | Llamadas | Tokens entrada | Tokens salida | Costo estimado (USD) |
| --- | --- | --- | --- | --- |
| Responses | 4 | 2.459 | 299 | USD 0,000395 |
| Decisions | 4 | 1.111 | 0 | USD 0,000111 |
| Total | 8 | 3.570 | 299 | USD 0,000507 |

Costo estimado total: USD 0,000507 (3.869 tokens en total). El detalle por llamada está en decisions.log.
