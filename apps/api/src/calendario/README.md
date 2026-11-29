# Calendario y feriados

Un día es **guardia de 24 h** si es sábado, domingo o está en la tabla `feriados`; si no, es turno normal
(`calendario.util.ts`). Los tipos de turno con `excluirFeriados` tampoco se ofrecen esos días.

## Cómo se mantienen los feriados

| Qué | Cómo |
|---|---|
| Feriados legales nacionales | Se calculan en `feriados-chile.ts` (Pascua, solsticio, traslados de las leyes 19.668, 20.299, 20.215 y 20.983). |
| Carga automática | Al iniciar la API y luego una vez al día se cargan el año actual y el siguiente, **solo si ese año no tiene ningún feriado**. Se desactiva con `FERIADOS_AUTOCARGA=false`. |
| Carga manual | `POST /api/calendario/feriados/cargar?anio=2027` (solo admin) o el botón "Cargar feriados legales" en Calendario (web). Agrega solo las fechas que falten: no toca las existentes. |
| Elecciones, plebiscitos, feriados regionales o nuevos por ley | A mano: `POST /api/calendario/feriados` `{ fecha, nombre }` o el formulario en Calendario. |
| Quitar uno | `DELETE /api/calendario/feriados/:id`. La carga automática no lo vuelve a crear porque el año ya tiene feriados. |

Si cambia una ley, actualizar `feriados-chile.ts` y su prueba (`feriados-chile.spec.ts`).
