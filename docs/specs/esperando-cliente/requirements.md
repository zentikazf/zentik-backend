# Requisitos: esperando-cliente

Capability: TKWAIT
Story: -
Risk: item 1 (migración Prisma en producción: valores nuevos en los enums TicketStatus y TicketCloseReason, y dos columnas nuevas en tickets), item 3 (TicketStatus lo consumen el outbox de Onnix, el cliente Prisma de zentik-mcp, los mapas de estados del front, los eventos en tiempo real y la respuesta del Resumen), item 4 (el job programado compite con la respuesta del cliente y puede correr más de una vez sobre el mismo ticket)

<!-- sdd:informative -->
> Reglas (este bloque no entra en el hash de la aprobación):
>
> - Un ID permanente `<CAP>-R<n>` por requisito. Nunca se reutiliza, ni siquiera después de un `REMOVED`.
> - EARS, un solo `SHALL` (o `DEBE`) por requisito, sin verbos blandos (should, may, puede, soporta):
>   - Ubicuo: `The system SHALL <acción>.`
>   - Evento: `WHEN <disparador>, the system SHALL <acción>.`
>   - Estado: `WHILE <estado>, the system SHALL <acción>.`
>   - Opcional: `WHERE <feature>, the system SHALL <acción>.`
>   - No deseado: `IF <evento no deseado>, THEN the system SHALL <acción>.`
> - `Source: S#` cita la respuesta textual del líder en `odd/tasks/esperando-cliente.md`. `Source: proposed` marca lo que Claude agrega (calidad, STRIDE); obliga recién cuando se aprueba.
> - `Kind:` opcional: `behavioral` (default; su test falla en `base_sha` y pasa en HEAD), `preserve` (comportamiento que ya existe; su test pasa en la base y en HEAD) o `non-behavioral` (sin test; se cierra con `waive`).
> - `MODIFIED` lleva `Previously:` con el texto anterior. `REMOVED` lleva `Reason:` y `Migration:`.
> - Los tests llevan el ID en el nombre: `[TKWAIT-R1] ...`.
> - Las notas libres van dentro de un bloque `sdd:informative`; pueden cambiar sin otra aprobación.
>
> Términos de esta spec:
>
> - **Espera**: el tiempo que un ticket pasa en `WAITING_CLIENT` ("Esperando al cliente"). Empieza cuando el ticket entra en ese estado y termina cuando sale.
> - **Día hábil N de la espera**: el día 0 es el día calendario, en America/Asuncion, en que el ticket entró en espera. El día N es el N-ésimo día hábil posterior. Los días hábiles y la hora de inicio de la jornada salen de `BusinessHoursConfig` y de la tabla `Holiday`, igual que en `calculateBusinessDeadline`. Ejemplo sin feriados: entra un lunes a las 10:00; el día 2 es el miércoles, el día 4 el viernes y el día 5 el lunes siguiente. El día N empieza a la hora de inicio de la jornada (08:30 por defecto).
> - **Destinatarios cliente**: los usuarios cliente que son miembros del chat del ticket. Son los mismos que hoy reciben el mail cuando el equipo responde en ese chat.
> - **Cerrado por inactividad**: estado `CLOSED` con `closeReason = CLIENT_INACTIVITY`. En pantalla se muestra como "Cerrado por inactividad del cliente".
<!-- /sdd:informative -->

## ADDED

### TKWAIT-R1
WHEN a staff member changes a ticket whose status is OPEN or IN_PROGRESS to WAITING_CLIENT through `PATCH /tickets/:ticketId`, the system SHALL save the status WAITING_CLIENT and the moment of the change as the start of the wait.
Source: S1, S3, S9

### TKWAIT-R2
IF a staff member requests WAITING_CLIENT for a ticket whose status is RESOLVED or CLOSED, THEN the system SHALL reject the change with the same error that `validateStatusTransition` returns for any other forbidden transition.
Source: S9
Kind: preserve

### TKWAIT-R3
WHEN a ticket moves from OPEN to WAITING_CLIENT and has no first response recorded, the system SHALL record the moment of the change as its first response.
Source: S9

### TKWAIT-R4
WHILE a ticket is in WAITING_CLIENT, the system SHALL leave its SLA response breach flag, its SLA resolution breach flag and its SLA warning untouched when the SLA job runs, even after its deadlines pass.
Source: S3, S4
Kind: preserve

### TKWAIT-R5
WHEN a ticket leaves WAITING_CLIENT for IN_PROGRESS or RESOLVED, the system SHALL move its resolution deadline later by the business minutes the ticket spent in the wait, counted with the organization's business hours and holidays.
Source: S2, S9

### TKWAIT-R6
WHEN a client user sends a message in the chat of a ticket in WAITING_CLIENT, the system SHALL change the ticket status to IN_PROGRESS.
Source: S2

### TKWAIT-R7
WHEN business day 2 or business day 4 of a wait starts and the ticket is still in WAITING_CLIENT, the system SHALL send each client recipient of the ticket an email and an in-app notification titled "Tu ticket #{ticketNumber} espera tu respuesta".
Source: S2, S5, S7

### TKWAIT-R8
WHEN business day 5 of a wait starts and the ticket is still in WAITING_CLIENT, the system SHALL change the ticket to CLOSED with close reason CLIENT_INACTIVITY, set `closedAt`, and leave `resolvedAt` empty.
Source: S2, S5

### TKWAIT-R9
WHEN a ticket is closed for client inactivity, the system SHALL send each client recipient of the ticket an email and an in-app notification titled "Cerramos tu ticket #{ticketNumber} por falta de respuesta", whose text reads "Si todavía necesitás ayuda, abrí un nuevo ticket desde el portal.".
Source: S6, S7

### TKWAIT-R10
IF a client user sends a message in the chat of a ticket closed for client inactivity, THEN the system SHALL reject the message with the error code `TICKET_RESOLVED_READ_ONLY`.
Source: S6
Kind: preserve

### TKWAIT-R11
The system SHALL exclude tickets closed for client inactivity from the SLA counts (with SLA, on time, breached) of `GET /organizations/:orgId/tickets/summary` and report how many there are in a separate `closedByInactivity` count.
Source: S2, S8

### TKWAIT-R12
The system SHALL count tickets in WAITING_CLIENT under `byStatus.WAITING_CLIENT` of `GET /organizations/:orgId/tickets/summary` and treat them as open tickets for `breachedOpen`.
Source: S8

### TKWAIT-R13
WHEN a ticket enters WAITING_CLIENT again after leaving it, the system SHALL count the business days and the reminders of the new wait from the new entry.
Source: S5

### TKWAIT-R14
The system SHALL send each of the two reminders of a wait at most once, even when the scheduled job runs again on the same day or the server restarts.
Source: proposed

### TKWAIT-R15
IF a ticket left WAITING_CLIENT, or entered it again, after the scheduled job read it, THEN the system SHALL skip that ticket's reminder or close in that run.
Source: proposed

### TKWAIT-R16
IF a disabled client is enabled again, THEN the system SHALL keep that client's tickets closed for client inactivity in CLOSED.
Source: proposed

### TKWAIT-R17
WHEN a ticket enters or leaves WAITING_CLIENT, or is closed for client inactivity, the system SHALL queue a `STATUS_CHANGED` outbox event for Onnix, mapping WAITING_CLIENT to the slug `en_proceso`.
Source: S9

### TKWAIT-R18
WHEN the system changes a ticket's status on its own (a client reply or a close for inactivity), the system SHALL write a `STATUS_CHANGE` ticket event with source `SYSTEM` and emit `ticket.updated`.
Source: proposed

### TKWAIT-R19
The SLA job SHALL keep marking response and resolution breaches and the 80% warning of OPEN and IN_PROGRESS tickets as it does today.
Source: proposed
Kind: preserve

### TKWAIT-R20
The system SHALL keep counting tickets cancelled with any other close reason in `GET /organizations/:orgId/tickets/summary` as it does today.
Source: proposed
Kind: preserve

### TKWAIT-R21
The system SHALL return, on each ticket of `GET /portal/tickets` and of `GET /portal/tickets/:ticketId`, a boolean `closedByInactivity` that is true only when the ticket's status is CLOSED and its close reason is CLIENT_INACTIVITY, without returning `closeReason`.
Source: S10

### TKWAIT-R22
The system SHALL count tickets in WAITING_CLIENT under `byCategory.<category>.byStatus.WAITING_CLIENT` of `GET /organizations/:orgId/dashboard/tickets-breakdown`.
Source: S10

## MODIFIED

## REMOVED
