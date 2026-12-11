# Diseño: esperando-cliente

<!-- Solo las secciones `## Risk: item N (...)` entran en el hash de la aprobación. Una por cada ítem declarado en la línea Risk de requirements.md. -->

## Enfoque

### Esquema (`prisma/schema.prisma` + `prisma migrate dev` en local)

- `TicketStatus`: valor nuevo `WAITING_CLIENT` (R1).
- `TicketCloseReason`: valor nuevo `CLIENT_INACTIVITY` (R8, R16).
- `Ticket.waitingSince DateTime? @map("waiting_since")`: inicio de la espera actual; `null` fuera de la espera (R1, R5, R13, R15).
- `Ticket.waitingRemindersSent Int @default(0) @map("waiting_reminders_sent")`: recordatorios enviados en la espera actual (R7, R13, R14).

Todo es aditivo. No se reescribe ningún dato existente.

### Transiciones (`src/modules/ticket/ticket.service.ts`)

`ALLOWED_TRANSITIONS` queda así (R1, R2):

| Desde | Hacia |
|---|---|
| `OPEN` | `IN_PROGRESS`, `CLOSED`, `WAITING_CLIENT` |
| `IN_PROGRESS` | `RESOLVED`, `OPEN`, `CLOSED`, `WAITING_CLIENT` |
| `WAITING_CLIENT` | `IN_PROGRESS`, `RESOLVED`, `CLOSED` |
| `RESOLVED` | `IN_PROGRESS` |
| `CLOSED` | `OPEN` |

`IN_REVIEW` queda igual que hoy. `isReopen` no cambia.

Hay dos helpers privados nuevos.

`enterWaiting(tx, ticket, now)` (R1, R3, R13):
- pone `waitingSince = now` y `waitingRemindersSent = 0`;
- si el ticket venía de `OPEN` sin `firstResponseAt`, también lo setea.

`leaveWaiting(tx, ticket, now)` (R5):
- calcula `paused = businessMinutesBetween(waitingSince, now, bh, holidays)`;
- corre el plazo con `resolutionDeadline = calculateBusinessDeadline(resolutionDeadline, paused, bh, holidays)`;
- vuelve `waitingSince` a `null`.

`slaResolutionBreached` nunca se limpia: un SLA vencido antes de la espera sigue vencido (S9).

Todas las salidas de la espera usan `leaveWaiting`:
- `updateTicket`;
- `closeTicket`;
- `syncTicketFromTaskMove`;
- la respuesta del cliente en el chat;
- el cierre por inactividad.

`mapTicketStatusToTaskStatus` mapea `WAITING_CLIENT` al mismo estado de tarea que `IN_PROGRESS`.

### SLA (`src/modules/sla/sla.util.ts`)

Dos funciones nuevas, exportadas, con la misma semántica de días y horas hábiles que `calculateBusinessDeadline` (`isBusinessDay`, `tzOffsetMinutes`):

- `businessMinutesBetween(start, end, bh, holidays): number` (R5).
- `businessDayStart(from, n, bh, holidays): Date`: el instante en que empieza el día hábil N contado desde el día calendario de `from` (R7, R8, R13).

Los feriados se leen como en los demás llamadores: `Holiday.date`, sin el flag `recurring`. Ese hueco ya existe y no se corrige acá.

`sla-cron.service.ts` no cambia. Sus consultas filtran por `OPEN` o `IN_PROGRESS`, así que `WAITING_CLIENT` queda afuera por construcción (R4, R19). Los tests lo fijan.

### Job nuevo: `src/modules/ticket/ticket-waiting-cron.service.ts`

`@Cron` cada 15 minutos. Lee los tickets en `WAITING_CLIENT`, con el horario y los feriados de su organización. Para cada uno:

1. Calcula el inicio de los días 2, 4 y 5 desde `waitingSince`.
2. **Cierre (R8):** si `now >= día 5`:
   - reclama con `updateMany({ id, status: WAITING_CLIENT, waitingSince: <leído> })`, que pasa el ticket a `CLOSED` con `closeReason = CLIENT_INACTIVITY`, `closedAt = now` y `closedByUserId = null`;
   - si `count === 1`, ejecuta el mismo núcleo que `closeTicket` (tarea a `CANCELLED`, evento, outbox, `ticket.closed` y `ticket.updated`) con actor `SYSTEM`, y después avisa (R9, R17, R18);
   - si `count === 0`, saltea el ticket (R15).
3. **Recordatorio (R7, R14):** si no cierra, `objetivo = now >= día 4 ? 2 : now >= día 2 ? 1 : 0`. Si `waitingRemindersSent < objetivo`:
   - reclama con `updateMany({ id, status: WAITING_CLIENT, waitingSince: <leído>, waitingRemindersSent: <leído> })` y pone `waitingRemindersSent = objetivo`;
   - solo quien gana el reclamo envía un recordatorio.

   Si el servidor estuvo caído el día 2, el día 4 sale un único recordatorio.

`ScheduleModule` ya está registrado en `app.module.ts:65`.

### Respuesta del cliente (`src/modules/chat/chat.service.ts`, `create`)

Si quien escribe es un cliente y el ticket está en `WAITING_CLIENT`, dentro de la misma transacción y antes de guardar el mensaje (R6, R10, R15):
1. Reclama `WAITING_CLIENT → IN_PROGRESS` con `updateMany({ id, status: WAITING_CLIENT })` y aplica `leaveWaiting`.
2. Si el reclamo falla porque el cierre ganó, rechaza el mensaje con `TICKET_RESOLVED_READ_ONLY`, la misma regla que ya existe para `RESOLVED` y `CLOSED`.

Escribe el evento `STATUS_CHANGE` con fuente `SYSTEM`, el outbox y `ticket.updated` (R17, R18).

### Avisos al cliente (`src/modules/notification-push/notification-email.service.ts`)

Método nuevo: `sendTicketWaitingToClient({ recipientUserId, kind: 'reminder' | 'closed', ticketNumber, ticketTitle, ticketId, closesOn? })` (R7, R9).

- **Mail:** usa `clientNotificationEmail` y `AsyncEmailDispatcher`.
- **Destinatarios:** los miembros del canal del ticket que `resolveRecipientContext` marca como cliente, el mismo filtro que `sendChatTicketReplyToClient`.
- **Asuntos:** "Tu ticket #{ticketNumber} espera tu respuesta" y "Cerramos tu ticket #{ticketNumber} por falta de respuesta".
- **Textos:**
  - el recordatorio dice la fecha del cierre, que es el inicio del día 5;
  - el cierre dice "Si todavía necesitás ayuda, abrí un nuevo ticket desde el portal.".
- **En la app:** `NotificationService.create` con el tipo existente `TICKET_UPDATED` y el mismo título. No hace falta un valor nuevo de `NotificationType`.
- **Preferencias:** los avisos se envían sin mirar las preferencias. Si no, un cliente que apagó los mails de estado vería cerrarse su ticket sin aviso.

`formatStatus` (`notification-email.service.ts:329`) y el mapa de etiquetas de `notification.listener.ts:643` suman "Esperando al cliente".

### Resumen (`src/modules/ticket/ticket-summary.util.ts` y `ticket.service.ts:581`)

- **R11:** la consulta de `getTicketsSummary` suma `closeReason` al select. `isInactivityClose(t)` deja esos tickets afuera de `withSla`, `breached` y `onTime`, y `closedByInactivity` cuenta cuántos hay. Los cancelados con otros motivos no cambian (R20).
- **R12:** `byStatus` suma la clave `WAITING_CLIENT` y `OPEN_STATUSES` suma `WAITING_CLIENT`.
- `getTicketStats` (`ticket.service.ts:482`) suma el bucket `WAITING_CLIENT`. Lo exige el `Record<TicketStatus, …>`.

### Portal y dashboard (R21, R22; decisión del dueño S10)

- **R21:** `getTickets` y `getTicketDetail` de `portal.service.ts` leen `closeReason` y lo reemplazan por `closedByInactivity` antes de responder. El cliente no recibe el motivo: los otros motivos (cancelado por el equipo, cliente deshabilitado) son internos. El portal muestra "Cerrado por inactividad del cliente" en vez de "Cancelado".
- **R22:** `ACTIVE_STATUSES` de `dashboard.service.ts` suma `WAITING_CLIENT`, así que `byStatus` de cada categoría suma esa clave y el total de la categoría cuenta los tickets en espera. Sus métricas de SLA se calculan como las de cualquier ticket abierto.

### Integraciones

- **Onnix** (`src/modules/sync/onnix-mapping.service.ts:91`): `STATUS_SLUG.WAITING_CLIENT = 'en_proceso'` (R17).
- **Reactivación de cliente** (`client.service.ts:522`): solo restaura los `CLOSED` con `closeReason: null`. `CLIENT_INACTIVITY` no es null, así que queda afuera. Un test lo fija (R16).
- **zentik-mcp:** volver a copiar el esquema con `scripts/sync-schema.mjs` y redesplegar después del backend (ver Risk 3).
- **Front:** va por ODD en `zentik`, citando los IDs TKWAIT. Abarca los mapas de etiquetas y colores, `ticket-status-machine.ts`, el portal, la línea de tiempo y la bandeja.

### Tests

Jest, junto al código o en `__tests__/`. Cada test lleva `[TKWAIT-Rn]` en el nombre. El tiempo se simula con `jest.useFakeTimers().setSystemTime(...)` y Prisma con `mockDeep`.

<!-- sdd:informative -->
Orden de despliegue: backend (con la migración), después zentik-mcp y después el front.
<!-- /sdd:informative -->

## Alternativa descartada

Pausar solo donde la política lo pida, con el campo `SlaPolicy.pausesOnWaiting` que ya existe y nadie lee. Se descarta por tres motivos:
- vale `false` por defecto, así que la decisión de la PO quedaría apagada para todos;
- obligaría a cambiar datos de producción;
- con `SLA_CASCADE_ENABLED` apagado no hay política que mirar.

El campo sigue sin leerse, como hoy.

También se descarta recalcular los plazos desde cero al salir de la espera con `resolveAndCalculateDeadlines`: podría cambiar la política del ticket a mitad de camino. Correr el plazo por el tiempo pausado deja la política congelada, como hoy.

## Observabilidad

- **Log de cada corrida del job:** tickets leídos, recordatorios enviados, cierres y reclamos perdidos.
- **Warn por ticket** cuando no hay ningún destinatario cliente. El ticket se cierra igual el día 5.
- **Eventos:** cada cambio de estado deja un `TicketEvent` (`STATUS_CHANGE` o `CLOSED`) con fuente `SYSTEM`.
- **Mails fallidos:** quedan en `FailedEmail`, como hoy.
- **Control en producción:** no debería quedar ningún ticket en `WAITING_CLIENT` con `waitingSince` de hace más de 7 días hábiles. Si aparece, el job no está corriendo.

## Dependency gate

Ninguna.

## Risk: item 1 (migración Prisma en producción)

**Qué puede salir mal.** La migración (`ALTER TYPE ... ADD VALUE` en dos enums y dos columnas nuevas en `tickets`) falla en `prisma migrate deploy` al arrancar el contenedor, y el backend no levanta.

**Cómo se detecta.**
- En local: `prisma migrate dev` contra la base Docker y la suite completa antes del PR.
- En Railway: el log del deploy y el healthcheck.

**Cómo se revierte.**
- El cambio es aditivo: valores de enum nuevos, una columna nullable y otra con default, sin reescribir datos.
- Revertir es redesplegar la imagen anterior. Las columnas y los valores pueden quedar: el código viejo no los usa.
- No se borran valores de enum en Postgres.
- Si antes de revertir algún ticket ya entró en `WAITING_CLIENT` o se cerró con `CLIENT_INACTIVITY`, el cliente Prisma viejo falla al leerlo. Antes del rollback, esos tickets vuelven a `IN_PROGRESS`, o a `closeReason = OTHER`, con un script que el dueño revisa en seco y corre él.

## Risk: item 3 (contratos que otros consumen)

**Qué puede salir mal.**
- **zentik-mcp:** genera su cliente Prisma desde una copia del esquema. Mientras no se actualice, cualquier consulta que lea un ticket en `WAITING_CLIENT` o cerrado con `CLIENT_INACTIVITY` falla.
- **Front:** sus mapas de estados no conocen `WAITING_CLIENT`, y el evento en tiempo real `ticket:updated` lo trae.
- **Onnix:** recibiría un slug inexistente si el mapa no se actualiza. Hoy el `Record<TicketStatus, …>` obliga a mapearlo para compilar.
- **Resumen:** la respuesta suma la clave `byStatus.WAITING_CLIENT` y el campo `closedByInactivity`, y los porcentajes de SLA cambian para las organizaciones con cierres por inactividad (es lo que pide R11).
- **Portal y dashboard:** el portal suma el campo `closedByInactivity` (R21) y el desglose del dashboard la clave `byStatus.WAITING_CLIENT` (R22). Los dos cambios son aditivos; un front viejo ignora el campo y la clave.

**Cómo se detecta.**
- Errores de las herramientas del MCP sobre tickets.
- Etiquetas vacías en el front.
- Respuestas 422 de Onnix en el outbox.

**Cómo se evita y se revierte.**
- Se despliega en orden: backend, después zentik-mcp con el esquema copiado de nuevo, y después el front.
- Hasta que el front salga, nadie puede poner un ticket en espera, porque solo se pone desde la pantalla.
- Revertir es revertir los PR en orden inverso. Los cambios de la respuesta del Resumen son aditivos.

## Risk: item 4 (concurrencia)

**Qué puede salir mal.**
- El cierre del día 5 coincide con la respuesta del cliente.
- Dos corridas del job se solapan, o hay dos instancias, y salen recordatorios duplicados.
- Alguien del equipo saca el ticket de la espera mientras el job lo procesa.

**Cómo se evita.**
- Cada paso automático reclama el ticket con un `updateMany` condicionado a `id`, `status = WAITING_CLIENT`, el `waitingSince` leído y el `waitingRemindersSent` leído. Solo el que gana envía o cierra (R14, R15).
- La respuesta del cliente reclama `WAITING_CLIENT → IN_PROGRESS` antes de guardar el mensaje, en la misma transacción. Si ganó el cierre, el mensaje se rechaza con `TICKET_RESOLVED_READ_ONLY` (R10).
- Al desplegar no hay ningún ticket en espera, así que el primer cierre automático ocurre recién 5 días hábiles después del primer uso.

**Cómo se detecta.**
- Tests con `updateMany` devolviendo `count: 0`.
- En producción: el log de reclamos perdidos y un `TicketEvent` por cada cambio.

**Cómo se revierte.** Se redespliega sin el job. Los tickets que quedaron en espera se atienden a mano.
