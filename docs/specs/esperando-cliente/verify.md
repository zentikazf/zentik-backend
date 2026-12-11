# Verify: esperando-cliente

<!-- Written by sdd.mjs evidence. /cto-flow:verify fills ## Verdict. Never edit the matrix by hand. -->

Code-fingerprint: 5676357e99beb276f56cc24d14d90e2153293302887d63f555dfa8f7973ee190
HEAD: dd18e014e25bcb98f305cc2cce0dc76efc004313
Base-SHA: fe571ac1c3c544f318df4d7c31708a5b18989b8c
Spec-commit: c0cdea36012ffa936e2fe81167033fe3c724471b
Generated: 2026-12-11T19:09:27.120Z

| ID | S# | tests | result @dd18e01 vs base fe571ac | file:line | Status |
|---|---|---|---|---|---|
| TKWAIT-R1 | S1, S3, S9 | NotificationListener — ticket.updated status label [TKWAIT-R1] a ticket moved to WAITING_CLIENT notifies "Esperando al cliente"; TicketService — waiting on the client (TKWAIT) [TKWAIT-R1] [TKWAIT-R13] staff moves a OPEN ticket to WAITING_CLIENT: saves the status and starts a fresh wait; TicketService — waiting on the client (TKWAIT) [TKWAIT-R1] [TKWAIT-R13] staff moves a IN_PROGRESS ticket to WAITING_CLIENT: saves the status and starts a fresh wait; TicketService — waiting on the client (TKWAIT) [TKWAIT-R1] reordering a waiting ticket's card in the In progress column keeps the wait; PATCH /tickets/:ticketId body (TKWAIT) [TKWAIT-R1] accepts WAITING_CLIENT as the new status; NotificationEmailService — ticket status badge [TKWAIT-R1] a chat reply on a waiting ticket shows the status "Esperando al cliente" | HEAD 6/6 pass; base 0/6 pass | src/modules/notification-push/notification-email.service.spec.ts:35 | Waived: Unverified |
| TKWAIT-R2 | S9 | TicketService — waiting on the client (TKWAIT) [TKWAIT-R2] WAITING_CLIENT requested from RESOLVED is rejected with the forbidden-transition error; TicketService — waiting on the client (TKWAIT) [TKWAIT-R2] WAITING_CLIENT requested from CLOSED is rejected with the forbidden-transition error | HEAD 2/2 pass; base 2/2 pass | src/modules/ticket/ticket-waiting-client.spec.ts:166 | Met |
| TKWAIT-R3 | S9 | TicketService — waiting on the client (TKWAIT) [TKWAIT-R3] OPEN -> WAITING_CLIENT records the first response only when there is none | HEAD 1/1 pass; base 0/1 pass | src/modules/ticket/ticket-waiting-client.spec.ts:183 | Waived: xD |
| TKWAIT-R4 | S3, S4 | SlaCronService — waiting on the client (TKWAIT) [TKWAIT-R4] a WAITING_CLIENT ticket keeps its breach flags and gets no warning, even past its deadlines | HEAD 1/1 pass; base 1/1 pass | src/modules/ticket/sla-cron.service.spec.ts:124 | Met |
| TKWAIT-R5 | S2, S9 | TicketService — waiting on the client (TKWAIT) [TKWAIT-R5] leaving WAITING_CLIENT for IN_PROGRESS moves the resolution deadline later by the business minutes waited; TicketService — waiting on the client (TKWAIT) [TKWAIT-R5] leaving WAITING_CLIENT for RESOLVED moves the resolution deadline later by the business minutes waited; TicketService — waiting on the client (TKWAIT) [TKWAIT-R5] the organization's holidays do not count as time waited; TicketService — waiting on the client (TKWAIT) [TKWAIT-R5] a wait with no business minutes leaves the resolution deadline as it was; TicketService — waiting on the client (TKWAIT) [TKWAIT-R5] cancelling a waiting ticket also ends the wait and moves the deadline; TicketService — waiting on the client (TKWAIT) [TKWAIT-R5] a kanban move to DONE resolves a waiting ticket and moves its deadline; businessMinutesBetween — minutos hábiles de una espera [TKWAIT-R5] dentro de la misma jornada: lun 10:00 → lun 12:00 = 120; businessMinutesBetween — minutos hábiles de una espera [TKWAIT-R5] cruza noche y fin de semana: vie 16:30 → lun 09:30 = 120; businessMinutesBetween — minutos hábiles de una espera [TKWAIT-R5] saltea el feriado: mar 16:00 → jue 09:00 con miércoles feriado = 120; businessMinutesBetween — minutos hábiles de una espera [TKWAIT-R5] fuera de horario o rango vacío = 0; businessMinutesBetween — minutos hábiles de una espera [TKWAIT-R5] cuenta minutos enteros: 59 segundos no suman un minuto; businessMinutesBetween — minutos hábiles de una espera [TKWAIT-R5] es la inversa de calculateBusinessDeadline | HEAD 12/12 pass; base 0/12 pass | src/modules/sla/sla.util.spec.ts:220 | Waived: Unverified |
| TKWAIT-R6 | S2 | MessageService.create — client reply on a waiting ticket (TKWAIT) [TKWAIT-R6] a client message on a WAITING_CLIENT ticket claims it back to IN_PROGRESS before the message is saved; MessageService.create — client reply on a waiting ticket (TKWAIT) [TKWAIT-R6] a waiting ticket outside the Onnix scope also leaves the wait, with no outbox row | HEAD 2/2 pass; base 0/2 pass | src/modules/chat/chat-waiting-client.spec.ts:128 | Waived: Unverified |
| TKWAIT-R7 | S2, S5, S7 | TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R7] before business day 2 starts the job claims nothing and sends nothing; TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R7] when business day 2 starts the job claims reminder 1 and sends it to each client recipient; TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R7] when business day 4 starts the job claims and sends reminder 2; TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R7] a holiday inside the wait moves the reminder day; TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R7] the job loads each organization calendar once per run; NotificationEmailService — waiting-on-the-client notices (TKWAIT) [TKWAIT-R7] the reminder email reaches a client recipient with its title and the closing date, ignoring preferences; NotificationEmailService — waiting-on-the-client notices (TKWAIT) [TKWAIT-R7] a staff member of the chat is not a client recipient: no email; NotificationEmailService — waiting-on-the-client notices (TKWAIT) [TKWAIT-R7] the in-app copy of a waiting notice sends no second email; NotificationEmailService — waiting-on-the-client notices (TKWAIT) [TKWAIT-R7] preserve: any other status notice still emails a client who opted in; businessDayStart — inicio del día hábil N de la espera [TKWAIT-R7] entró lunes 10:00 → día 2 miércoles 08:30 y día 4 viernes 08:30; businessDayStart — inicio del día hábil N de la espera [TKWAIT-R7] el día 0 es el día calendario de Asunción, no el de UTC; businessDayStart — inicio del día hábil N de la espera [TKWAIT-R7] saltea feriados y fines de semana; businessDayStart — inicio del día hábil N de la espera [TKWAIT-R7] sin días hábiles configurados no cuelga: devuelve el instante de entrada | HEAD 13/13 pass; base 1/13 pass | src/modules/notification-push/notification-email.service.spec.ts:95 | Waived: Unverified |
| TKWAIT-R8 | S2, S5 | TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R8] when business day 5 starts the job claims the ticket and closes it for client inactivity; TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R8] preserve: closeTicket (staff) keeps every effect after the close core is shared; businessDayStart — inicio del día hábil N de la espera [TKWAIT-R8] entró lunes 10:00 → día 5 es el lunes siguiente 08:30 | HEAD 3/3 pass; base 0/3 pass | src/modules/sla/sla.util.spec.ts:308 | Waived: Unverified |
| TKWAIT-R9 | S6, S7 | NotificationListener — ticket.updated after a close for inactivity [TKWAIT-R9] the generic status notice skips the users that already got the close notice; NotificationListener — ticket.updated after a close for inactivity [TKWAIT-R9] preserve: a staff cancel still notifies the client owner and the assignee; TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R9] the inactivity close sends each client recipient the close notice, and the generic notice skips them; NotificationEmailService — waiting-on-the-client notices (TKWAIT) [TKWAIT-R9] the close email reads "Si todavía necesitás ayuda, abrí un nuevo ticket desde el portal." | HEAD 4/4 pass; base 1/4 pass | src/modules/notification-push/notification-email.service.spec.ts:117 | Waived: Unverified |
| TKWAIT-R10 | S6 | MessageService.create — client reply on a waiting ticket (TKWAIT) [TKWAIT-R10] a client message on a ticket closed for client inactivity is rejected as read-only | HEAD 1/1 pass; base 1/1 pass | src/modules/chat/chat-waiting-client.spec.ts:256 | Met |
| TKWAIT-R11 | S2, S8 | TicketService.getTicketsSummary — consultas del resumen de Soporte (BC3) [TKWAIT-R11] reads closeReason, so a ticket closed for client inactivity is left out of the SLA counts and counted in closedByInactivity; summarizeTickets — cuenta del resumen de Soporte (BC3) esperando-cliente (TKWAIT) [TKWAIT-R11] tickets closed for client inactivity are excluded from the SLA counts (with SLA, on time, breached) and reported in a separate closedByInactivity count | HEAD 2/2 pass; base 0/2 pass | src/modules/ticket/ticket-summary.spec.ts:126 | Waived: Unverified |
| TKWAIT-R12 | S8 | summarizeTickets — cuenta del resumen de Soporte (BC3) esperando-cliente (TKWAIT) [TKWAIT-R12] tickets in WAITING_CLIENT count under byStatus.WAITING_CLIENT and as open tickets for breachedOpen | HEAD 1/1 pass; base 0/1 pass | src/modules/ticket/ticket-summary.util.spec.ts:277 | Waived: Unverified |
| TKWAIT-R13 | S5 | TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R13] a ticket that entered the wait again counts its days from the new entry; TicketService — waiting on the client (TKWAIT) [TKWAIT-R1] [TKWAIT-R13] staff moves a OPEN ticket to WAITING_CLIENT: saves the status and starts a fresh wait; TicketService — waiting on the client (TKWAIT) [TKWAIT-R1] [TKWAIT-R13] staff moves a IN_PROGRESS ticket to WAITING_CLIENT: saves the status and starts a fresh wait | HEAD 3/3 pass; base 0/3 pass | src/modules/ticket/ticket-waiting-client.spec.ts:145 | Waived: Unverified |
| TKWAIT-R14 | proposed | TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R14] after downtime from day 0 to day 4 the job sends one reminder only; TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R14] a reminder already sent is not sent again on the next run | HEAD 2/2 pass; base 0/2 pass | src/modules/ticket/ticket-waiting-cron.service.spec.ts:207 | Waived: Unverified |
| TKWAIT-R15 | proposed | TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R15] a lost reminder claim sends nothing; TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R15] a lost close claim writes nothing else, emits nothing and sends nothing; TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R15] one failing ticket does not stop the run for the others; MessageService.create — client reply on a waiting ticket (TKWAIT) [TKWAIT-R15] if the claim loses and the ticket is now CLOSED, the message is rejected and nothing is written; MessageService.create — client reply on a waiting ticket (TKWAIT) [TKWAIT-R15] if the claim loses because staff already moved the ticket, the message is saved with no status change | HEAD 5/5 pass; base 1/5 pass | src/modules/chat/chat-waiting-client.spec.ts:222 | Waived: Unverified |
| TKWAIT-R16 | proposed | ClientService.changeStatus — tickets waiting on the client (TKWAIT) [TKWAIT-R16] re-enabling a client keeps its tickets closed for client inactivity in CLOSED; ClientService.changeStatus — tickets waiting on the client (TKWAIT) [TKWAIT-R16] disabling a client also closes its waiting tickets and ends the wait (assumption: no reminders to a disabled client); ClientService.changeStatus — tickets waiting on the client (TKWAIT) [TKWAIT-R16] re-enabling restores a ticket closed while waiting to WAITING_CLIENT with a fresh wait; ClientService.changeStatus — tickets waiting on the client (TKWAIT) [TKWAIT-R16] preserve: disabling and re-enabling a client handles an OPEN ticket exactly as before | HEAD 4/4 pass; base 2/4 pass | src/modules/client/__tests__/client-status-lifecycle.spec.ts:296 | Waived: Unverified |
| TKWAIT-R17 | S9 | MessageService.create — client reply on a waiting ticket (TKWAIT) [TKWAIT-R17] the client reply queues STATUS_CHANGED for Onnix in the same transaction, then the comment; TicketService — waiting on the client (TKWAIT) [TKWAIT-R17] a staff change to WAITING_CLIENT queues STATUS_CHANGED for Onnix in the same transaction; OnnixMappingService resolveStatusSlug — R21 [TKWAIT-R17] maps WAITING_CLIENT to en_proceso until Onnix has a waiting status | HEAD 3/3 pass; base 0/3 pass | src/modules/chat/chat-waiting-client.spec.ts:193 | Waived: Unverified |
| TKWAIT-R18 | proposed | TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R18] the inactivity close runs the closeTicket steps as SYSTEM and emits ticket.closed and ticket.updated; TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R18] a non-support ticket closed for inactivity queues nothing for Onnix; MessageService.create — client reply on a waiting ticket (TKWAIT) [TKWAIT-R18] the status change of a client reply writes a SYSTEM STATUS_CHANGE event and emits ticket.updated after commit | HEAD 3/3 pass; base 0/3 pass | src/modules/chat/chat-waiting-client.spec.ts:157 | Waived: Unverified |
| TKWAIT-R19 | proposed | SlaCronService — waiting on the client (TKWAIT) [TKWAIT-R19] OPEN and IN_PROGRESS tickets still get their breaches and the 80% warning | HEAD 1/1 pass; base 1/1 pass | src/modules/ticket/sla-cron.service.spec.ts:144 | Met |
| TKWAIT-R20 | proposed | summarizeTickets — cuenta del resumen de Soporte (BC3) esperando-cliente (TKWAIT) [TKWAIT-R20] tickets cancelled with any other close reason are counted as today | HEAD 1/1 pass; base 1/1 pass | src/modules/ticket/ticket-summary.util.spec.ts:298 | Met |
| TKWAIT-R21 | S10 | PortalService tickets — cierre por inactividad (esperando-cliente) [TKWAIT-R21] el listado devuelve closedByInactivity solo para CLOSED + CLIENT_INACTIVITY, sin closeReason; PortalService tickets — cierre por inactividad (esperando-cliente) [TKWAIT-R21] el detalle devuelve closedByInactivity, sin closeReason | HEAD 2/2 pass; base 0/2 pass | src/modules/portal/__tests__/portal.service.spec.ts:1140 | Waived: Unverified |
| TKWAIT-R22 | S10 | DashboardService — días de Paraguay (#77 R3.1) desglose de tickets [TKWAIT-R22] los tickets en espera se cuentan en byStatus.WAITING_CLIENT y en el total de su categoría | HEAD 1/1 pass; base 0/1 pass | src/modules/dashboard/__tests__/dashboard-business-days.spec.ts:70 | Waived: Unverified |

## Removed-ID tests
- none

## Orphan tags
- none

## Probes
- none configured

## Base run
- 1829 test case(s) at base

## Verdict
Verdict: FAIL
Evidence: 5676357e99beb276f56cc24d14d90e2153293302887d63f555dfa8f7973ee190
Runs: 1

Verdict: FAIL
Evidence: 5676357e99beb276f56cc24d14d90e2153293302887d63f555dfa8f7973ee190

Two blockers. (1) R6 and S2 are not met when the client's account owner replies. (2) R17 is not met on three paths that enter or leave WAITING_CLIENT. Seventeen of the 22 rows are Waived from "Unverified". For 15 of them the code does what the requirement says. I disagree with the waivers on R6 and R17.

Rows:
| ID | Matrix | Verifier | Note |
|---|---|---|---|
| TKWAIT-R1 | Waived | agree | `updateTicket` saves WAITING_CLIENT and `waitingSince = now` (ticket.service.ts:1080-1081). ticket-waiting-client.spec.ts:144-163 checks the exact write from OPEN and from IN_PROGRESS. |
| TKWAIT-R2 | Met | agree | The test pins `Transicion invalida: X → WAITING_CLIENT` and `INVALID_STATUS_TRANSITION`/400 from `validateStatusTransition` for RESOLVED and CLOSED. It passes at base, as a preserve test should. |
| TKWAIT-R3 | Waived | agree | `enterWaiting` sets `firstResponseAt` only from OPEN when none exists. The test covers both branches. The waiver reason is just "xD" (see advisories). |
| TKWAIT-R4 | Met | agree | The cron filters on OPEN/IN_PROGRESS. The test runs the real `where` clauses over in-memory rows, so it would fail if WAITING_CLIENT were included. |
| TKWAIT-R5 | Waived | agree | `leaveWaiting` (org calendar and holidays) runs on PATCH, cancel, kanban, client reply and client disable. Breach flags are left alone. |
| TKWAIT-R6 | Waived | disagree | A reply from the client's account owner does not end the wait, and the ticket is later closed for inactivity. See blocker 1. |
| TKWAIT-R7 | Waived | agree | Reminders on day 2 and day 4 are claimed with `updateMany`, then sent as email plus in-app with the exact title "Tu ticket #N espera tu respuesta". |
| TKWAIT-R8 | Waived | agree | The close writes CLOSED, CLIENT_INACTIVITY and `closedAt`, and never writes `resolvedAt` (ticket-waiting-cron.service.ts:140-149). |
| TKWAIT-R9 | Waived | agree | The title and body match exactly. The generic status notice skips users already told, via `notifiedUserIds`. |
| TKWAIT-R10 | Met | agree | The test asserts `TICKET_RESOLVED_READ_ONLY`/403 for a client sender on a ticket closed for inactivity. The gap for account owners existed at base (advisory 2). |
| TKWAIT-R11 | Waived | agree | `isInactivityClose` is applied to `hasSla`, `breached` and `onTime`, plus the `closedByInactivity` count. `closeReason` was added to the summary select. |
| TKWAIT-R12 | Waived | agree | `byStatus.WAITING_CLIENT` exists, and `OPEN_STATUSES` includes WAITING_CLIENT for `breachedOpen`. |
| TKWAIT-R13 | Waived | agree | `enterWaiting` resets `waitingSince` and `waitingRemindersSent`. The cron counts days from `waitingSince`. |
| TKWAIT-R14 | Waived | agree | The claim depends on the `waitingRemindersSent` value read, and that state is stored in the database, so it survives restarts. A catch-up after downtime sends a single reminder. |
| TKWAIT-R15 | Waived | agree | Claims depend on `status` and `waitingSince`. Lost claims send and write nothing, and the tests cover `count: 0`. |
| TKWAIT-R16 | Waived | agree | Re-enable only restores tickets with `closeReason: null`, so CLIENT_INACTIVITY tickets stay CLOSED (client.service.ts:529). |
| TKWAIT-R17 | Waived | disagree | No STATUS_CHANGED is queued on the kanban exit, the client-disable exit or the re-enable entry. See blocker 2. |
| TKWAIT-R18 | Waived | agree | A client reply and an inactivity close both write STATUS_CHANGE with source SYSTEM and emit `ticket.updated` after commit. |
| TKWAIT-R19 | Met | agree | The test pins the breach updates, events and 80% warning for OPEN/IN_PROGRESS against the real `where` clauses. |
| TKWAIT-R20 | Met | agree | Closes with any other reason (and null) still count fully in the SLA totals. The test passes at base. |
| TKWAIT-R21 | Waived | agree | `withInactivityFlag` removes `closeReason` and sets the boolean on both the list and the detail (portal.service.ts:33-38, 382, 441). |
| TKWAIT-R22 | Waived | agree | WAITING_CLIENT is in `ACTIVE_STATUSES` and in the `byStatus` buckets of the dashboard breakdown. |

S#:
| S# | Requirements | Verdict | Note |
|---|---|---|---|
| S1 | TKWAIT-R1 | met | Staff can set the wait. The rest of option 3 is judged under S2. |
| S2 | TKWAIT-R5, R6, R7, R8, R11 | not met | "Si el cliente responde antes, el ticket vuelve al equipo." fails when the client's account owner replies: the ticket stays waiting and is closed on business day 5. |
| S3 | TKWAIT-R1, R4 | met | The SLA job skips WAITING_CLIENT, and the deadline moves when the wait ends. |
| S4 | TKWAIT-R4 | met | Breach flags and the warning stay untouched while waiting. |
| S5 | TKWAIT-R7, R8, R13 | met | Business days 2/4/5 start at opening time, day 0 is the entry day, and a new entry starts the count over. |
| S6 | TKWAIT-R9, R10 | met | Rejected "as on any closed ticket" (same gate as other closed tickets), and the close notice tells the client to open a new ticket. |
| S7 | TKWAIT-R7, R9 | met | Recipients are chat members that `resolveRecipientContext` treats as clients, the same filter as the chat-reply email. |
| S8 | TKWAIT-R11, R12 | met | Inactivity closes have their own count, WAITING_CLIENT has its own status count and counts as open, and other cancellations are unchanged. |
| S9 | TKWAIT-R1, R2, R3, R5, R17 | met | Every point in S9 holds, including `en_proceso` in `STATUS_SLUG`. The outbox gap is R17's own clause (blocker 2). |
| S10 | TKWAIT-R21, R22 | met | 1A: boolean only, no `closeReason`. 4A: breakdown bucket. The list filter (`TicketStatusDto`) accepts WAITING_CLIENT, which 3A needs. |

Blockers:
1. TKWAIT-R6 / S2 — c:\Users\cfarias\Documents\zentikk\zentik-backend\src\modules\chat\chat.service.ts:520-521
   - **What happens:** the code decides "client user" with `sender?.clientId` only (`const waitingTicket = sender?.clientId && ticket?.status === 'WAITING_CLIENT' ? ticket : null;`). A client's account owner is linked through `Client.userId` and has `User.clientId = null`. Files in the diff show this:
     - client.service.ts:593-599 and 618-620: `createClientUser` creates the owner without `clientId` and links it with `client.update({ data: { userId } })`.
     - client.service.ts:384-391: `changeStatus` collects the owner separately from `user.findMany({ where: { clientId } })`.
     - portal.service.ts:61-78: "Check if owner" via `Client.userId`, then "sub-user" via `User.clientId`.
     - schema.prisma:284-285: `clientProfile` ("ClientOwner") versus `clientGroup` ("ClientUsers", `fields: [clientId]`).
   - **Why it matters:** the reminder path does treat the owner as a client recipient (notification-email.service.ts:323-333, `clientProfile ?? clientGroup`).
   - **How to reproduce:**
     1. The owner creates a ticket in the portal; portal.service.ts:595-599 adds them to the chat.
     2. Staff PATCHes the ticket to WAITING_CLIENT.
     3. The owner gets the day-2 reminder and replies in the chat.
     4. `waitingTicket` is null, so the message is saved with no claim and the ticket stays in WAITING_CLIENT.
     5. On business day 5, ticket-waiting-cron.service.ts:104-105 closes it with CLIENT_INACTIVITY and emails the owner "Cerramos tu ticket … por falta de respuesta".
   - **Not covered by tests:** chat-waiting-client.spec.ts:67 only stubs a sender with `{ clientId: CLIENT }`, so this case is never tested.
   - **Required:** R6 says "WHEN a client user sends a message in the chat of a ticket in WAITING_CLIENT, the system SHALL change the ticket status to IN_PROGRESS". S2 says "Si el cliente responde antes, el ticket vuelve al equipo."
2. TKWAIT-R17 — c:\Users\cfarias\Documents\zentikk\zentik-backend\src\modules\ticket\ticket.service.ts:1721-1794, and c:\Users\cfarias\Documents\zentikk\zentik-backend\src\modules\client\client.service.ts:469-500 and 541-565
   - **What happens:** this change adds three paths into or out of WAITING_CLIENT that never call `outbox.enqueueTx`:
     - **Kanban exit:** `syncTicketFromTaskMove` takes WAITING_CLIENT → RESOLVED and calls `leaveWaiting`.
     - **Client disable:** the sweep now includes WAITING_CLIENT and closes it.
     - **Client re-enable:** the ticket is restored to WAITING_CLIENT with `enterWaiting`.
   - **How to reproduce:**
     - A SUPPORT_REQUEST ticket in WAITING_CLIENT whose task goes to review and is approved: `task.approval.approved` → `syncTicketFromTaskMove(taskId, 'DONE')` → the ticket becomes RESOLVED with no STATUS_CHANGED row. The test "[TKWAIT-R5] a kanban move to DONE…" uses this path but asserts nothing about the outbox.
     - Disabling a client with a waiting ticket, or re-enabling it, queues nothing either.
   - **Required:** "WHEN a ticket enters or leaves WAITING_CLIENT, or is closed for client inactivity, the system SHALL queue a `STATUS_CHANGED` outbox event for Onnix".
   - **Context:** at base, kanban and client-disable moves never queued STATUS_CHANGED for any status. So the fix is either to queue the event on these paths, or to narrow R17's wording through the spec. Either needs a decision.

Advisories:
1. **Waivers:** 17 of 22 rows were waived from "Unverified" in about 30 minutes by one approver. R3's recorded reason is "xD", and the other 16 just repeat "Unverified", so the records explain nothing. On substance, every waived row's tests pass at HEAD and fail at base.
2. **R10/S6, existing gap:** the read-only gate at chat.service.ts:501-503 uses the same `sender?.clientId` test. A message from the account owner on any CLOSED or RESOLVED ticket, including one closed for inactivity, is saved. This already behaved this way at base.
3. **Risk item 1:** the rollback promises "un script que el dueño revisa en seco y corre él" to move WAITING_CLIENT and CLIENT_INACTIVITY tickets before redeploying. No such script is in the diff.
4. **Risk item 4:** it says every automatic claim depends on the `waitingRemindersSent` read. The close claim (ticket-waiting-cron.service.ts:141) omits it. That is harmless, but across instances it can send reminder 2 and the close notice in the same window.
5. **R8:** a ticket that was resolved, reopened (which keeps `resolvedAt` by existing design) and then closed for inactivity keeps a non-null `resolvedAt`. The summary counts "resolved" by status, so the metrics are unaffected.
6. **`closeReason` is never cleared** on reopen or on client disable (existing behavior). A ticket closed for inactivity, reopened, then closed by a client disable keeps CLIENT_INACTIVITY. It is then not restored on re-enable and shows as `closedByInactivity` in the portal and the summary.
7. **No email, no in-app:** a chat member that `resolveRecipientContext` cannot resolve because there is no email gets no reminder at all. The in-app copy only goes out when `sendTicketWaitingToClient` returns true (ticket-waiting-cron.service.ts:197-205).
8. **Day numbering:** the entry day is day 0, so a wait entered Monday has its day-2 reminder on Wednesday. That matches the tests and one reading of S5's "counted from the day the ticket enters the wait". It is worth confirming with the owner if "día 2 hábil" was meant as Tuesday.
9. **Out-of-scope rows produce no Onnix event:** closes and client replies on non-SUPPORT_REQUEST tickets queue nothing. This matches the module's existing Onnix scope, and the tests state it.
