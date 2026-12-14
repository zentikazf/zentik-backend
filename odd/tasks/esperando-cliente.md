# esperando-cliente

Objective: a support ticket can wait on the client. While it waits, the SLA is paused and the client gets reminders; with no reply it auto-closes for inactivity, and a reply brings it back to the team (PO option 3, 2026-12-10).
Branch: `feat/esperando-cliente` (from develop fe571ac). Route: SDD; spec in `docs/specs/esperando-cliente/`. Runner: Jest + jest-junit.

## Specs

- **S1** (owner, 2026-12-10, verbatim): "debemos hacer la opción numero 3".
- **S2** (option 3 as sent to the PO, verbatim): "Igual que la opción 1, más recordatorios automáticos al cliente el día 2 y el día 4 hábil. Al día 5 hábil sin respuesta, el ticket se cierra como "Cerrado por inactividad del cliente", que no cuenta como SLA vencido ni como resuelto. Si el cliente responde antes, el ticket vuelve al equipo."
- **S3** (option 1, which option 3 builds on, verbatim): "Un estado nuevo, "Esperando al cliente", pausa el SLA hasta que el cliente responde. El ticket nunca se cierra solo: el agente decide cuándo cerrarlo." Option 3 replaces the second sentence with the auto-close of S2.
- **S4** (the problem, verbatim): "Cuando pedimos datos al cliente y no responde, el ticket queda abierto y el plazo de resolución del SLA sigue corriendo, aunque el equipo haya respondido a tiempo. Hoy no existe un estado que indique que estamos esperando al cliente."

S5 to S9 are Claude's recommendations for the open decisions. The owner accepted all of them in advance with L1 ("quiero todas las que recomendas"). They bind once the spec is approved.

- **S5** (days): reminders on business days 2 and 4 and the close on business day 5, counted from the day the ticket enters the wait. Each step happens at the start of the business day. If the ticket enters the wait again, the count starts over.
- **S6** (after the close): the ticket stays closed. A client message is rejected as on any closed ticket, and the client opens a new ticket from the portal. The close notice tells them so.
- **S7** (who gets the reminders): the client users who are members of the ticket chat, by email and in-app notification. They are the same people who get the email today when the team replies in the chat.
- **S8** (Resumen): tickets closed for inactivity are left out of SLA compliance and shown in their own count. "Esperando al cliente" has its own status count and counts as open. Tickets cancelled for other reasons count as today.
- **S9** (transitions and SLA):
  - Any staff member who can edit the ticket today can set the wait, from Abierto or En progreso.
  - Asking for data from Abierto counts as the first response.
  - When the ticket leaves the wait, the resolution deadline moves later by the business time spent waiting.
  - An SLA already breached before the wait stays breached.
  - Onnix receives "Esperando al cliente" as `en_proceso` until Onnix has a waiting status.
- **S10** (owner, 2026-12-11, verbatim): "Si acepto, implementalo". It accepts these options, as sent (verbatim):
  - 1 (portal shows an inactivity close as "Cancelado"), 1A: "el backend le manda solo un dato de sí/no, "cerrado por inactividad". No expone los otros motivos de cancelación, que hoy son internos."
  - 2 (portal text while waiting), 2A: "Esperando tu respuesta".
  - 3 (inbox "Abiertos"), 3A: "se quedan en su pestaña, y el link "siguen abiertos" del Resumen pasa a incluirlos."
  - 4 ("Dashboard: hoy los tickets en espera no aparecen en el desglose."), 4A: "agregarlos." Assumption: option 4 carried no recommendation; "acepto" is read as 4A.

## Tasks

| ID | Specs | Route | Status | Evidence |
|---|---|---|---|---|
| T1 | S1-S9 | inline | done | requirements.md (TKWAIT-R1..R20) + design.md (Risk items 1, 3, 4) |
| T2 | - | inline | done | `sdd.mjs lint esperando-cliente` prints `lint: ok`; every S# is cited |
| T3 | - | owner | done | the owner approved the spec in PowerShell on 2026-12-11T13:00:54Z: commit 822d9a6 (spec committed in 9a5e9d2) |
| T4 | R1, R5, R13 | inline | done (f6bc2af, 94affb5) | schema (`WAITING_CLIENT`, `CLIENT_INACTIVITY`, `waitingSince`, `waitingRemindersSent`) + `prisma migrate dev` + `businessMinutesBetween` / `businessDayStart` in sla.util. Risk item 1: own commit |
| T5 | R1, R2, R3, R4, R5, R17, R19 | delegated (context backstop) | done (99c4928) | transitions and `enterWaiting` / `leaveWaiting` in ticket.service (update, close, kanban sync), the Onnix slug and the status labels. The SLA cron stays as is |
| T6 | R6, R10, R15, R18 | delegated (context backstop) | done (d675aac) | the client reply in chat.service claims WAITING_CLIENT -> IN_PROGRESS before saving the message |
| T7 | R7, R8, R9, R13, R14, R15, R16, R18 | delegated (context backstop) | done (3ea3135) | `ticket-waiting-cron.service.ts`: reminders, inactivity close, client notices. Risk item 4: own commit |
| T8 | R11, R12, R20 | delegated (context backstop) | done (3ec7f19) | Resumen and ticket stats |
| T9 | all | inline + owner | in progress: verify PASS (run 2 of 2), closed (dd896c0); CI checker decision and PRs pending | `/cto-flow:verify esperando-cliente`, then a PR to develop. Deploy order: backend, then the zentik-mcp schema re-sync, then the front. Warn the owner before any deploy that carries the migration |
| T10 | R1-R12 | front (ODD), delegated | done (zentik 7e0afcb) | zentik repo ledger `odd/tasks/esperando-cliente.md`, citing the approved IDs: status maps, transitions, portal, timeline, inbox |
| T11 | R21, R22 (S10) | inline | done (733db8d) | portal `closedByInactivity` (portal.service.ts getTickets, getTicketDetail); dashboard `ACTIVE_STATUSES` + WAITING_CLIENT |
| T12 | S10 (2A, 3A; front of 1A, 4A) | front (ODD), inline | done (zentik 8e0a07c) | zentik: portal label "Esperando tu respuesta", portal reads `closedByInactivity`, Resumen "siguen abiertos" includes waiting tickets, dashboard modal shows the WAITING_CLIENT bucket |
| T13 | R6, R17 | inline | done (7d101fd) | verifier run 1 blockers: the client's account owner (`clientProfile`) also ends the wait in chat; STATUS_CHANGED for Onnix on the kanban exit, client disable and client re-enable |

## Log

- L1 (2026-12-11, owner, verbatim): "si y es lo que tenemos que hacer y las respuestas que tengo que responder quiero todas las que recomendas por favor"
- L2: spec at `docs/specs/esperando-cliente/` (gate opened on `feat/esperando-cliente`, base_sha fe571ac, enforcement ci).
- L3: explorer map of the code. A parent spot check confirmed `ALLOWED_TRANSITIONS` (ticket.service.ts:140), `STATUS_SLUG` (onnix-mapping.service.ts:91) and the Resumen counts (ticket-summary.util.ts:66-160). There is no pause, no reminder job and no business-day helper today; `SlaPolicy.pausesOnWaiting` exists but nothing reads it.
- L4 (2026-12-11, owner, verbatim): "y apruebo, a la hora de hacer el deploy avisame por que hay migración, para estar atento nada mas de lo que realizas ok?"
- L5: the spec is approved (`State: approved (2026-12-11T13:00:54.127Z)`). The Engram copy of the approved text is pending: `mem_save` to project `zentik-backend` was refused with `session_project_mismatch`, because this session is registered to project `zentikk`. Run `sdd.mjs mirror-text esperando-cliente`, `mem_save` and `flow.mjs mirrored` from a session opened in zentik-backend.
- L6: next step: build with ODD in a new session that starts with `cto-flow:status`, task by task from T4, with `[TKWAIT-Rn]` in the test names and the RED output logged here.
- L7 (2026-12-11): T4 done inline.
  - f6bc2af adds `businessMinutesBetween` and `businessDayStart`. RED: 11 of 26 tests in sla.util.spec.ts failed before the helpers existed. GREEN: 26/26. The inverse test covers 25 start/minute cases.
  - 94affb5 holds the additive migration `20261211132156_esperando_cliente` and the `WAITING_CLIENT` entries the compiler requires:
    - exits from the wait;
    - the task mapped to IN_PROGRESS;
    - Onnix `en_proceso`;
    - zero buckets.
    3 exact-shape tests now expect `WAITING_CLIENT: 0` (R12).
  - The migration is not applied locally yet: Docker was down, so the SQL came from `prisma migrate diff` against the base schema. Run `prisma migrate dev` against the local DB before T9.
  - Checks: tsc 0 errors; full suite green, 1779 tests.
  - Native review of fe571ac..94affb5: escalated (item 1), lenses risk and reliability; approved and acknowledged, lineage review-484cab7d27749ebd. Advisories:
    - the entry transitions, the leave-wait logic and the mapping tests land in T5;
    - the R11/R12 counts land in T8;
    - the approval record stores the approver's name and email in a public repo. That is cto-flow's mechanism; it is the owner's call.
- L8 (2026-12-11): T5 done, commit 99c4928.
  - Route: a bounded writer wrote it (named reason: the parent's long-session context backstop). The parent reviewed the diff against the allowed surfaces and fixed two things inline.
  - R4 was not mapped to any task. It moved to T5, since the SLA cron must stay unchanged.
  - Delivered in ticket.service:
    - OPEN and IN_PROGRESS may move to WAITING_CLIENT.
    - `enterWaiting` and `leaveWaiting` (private; they return field fragments).
    - `loadBusinessCalendar(db, orgId)`, pulled out of createTicket.
    - updateTicket, closeTicket and the kanban sync exit through `leaveWaiting`.
    - Labels "Esperando al cliente" in formatStatus (notification-push) and in STATUS_LABELS (notification.listener).
  - Parent fix 1: `TicketStatusDto` gains WAITING_CLIENT. Before it, the ValidationPipe rejected R1 over HTTP. The list status filter accepts it too.
  - Parent fix 2: the board emits `task.moved` with newStatus IN_PROGRESS on every move, a reorder included, so a reorder would have taken a waiting ticket out of the wait. The kanban sync now ignores IN_PROGRESS for a WAITING_CLIENT ticket.
  - Evidence:
    - RED: 12 of 59 writer tests failed before the implementation. Each parent test failed first: the reorder test because the ticket was updated; the DTO test with "El estado no es valido".
    - GREEN: tsc 0 errors; full suite 1801/1801.
    - R2, R17-slug, R19 and the 3 preserve tests pass at base by design. R4 passes at base by construction (the cron filters leave WAITING_CLIENT out); `/cto-flow:verify` may flag it as a behavioral test that passes at base.
  - Native assessment of 94affb5..99c4928: medium, `review_due` false, `under_budget`. The commit stays pending in the open slice.
  - Open items for later tasks:
    - T6/T7 need `enterWaiting`/`leaveWaiting` and `loadBusinessCalendar` exported or moved. The calendar query is also copied in portal.service.ts:546 and sla-resolver.service.ts:156.
    - The closeTicket steps are inline, and they require a note and a userId. T7 must extract them for the inactivity close.
    - T7: disabling a client (client.service.ts:467) closes only OPEN, IN_PROGRESS and IN_REVIEW, so a disabled client's waiting tickets would keep receiving reminders.
    - T8/T10: `COUNTERS_STATUSES` (ticket.service.ts:253) leaves waiting tickets out of the inbox counters.
    - Kanban moves have never queued STATUS_CHANGED to Onnix. A wait that ends through the kanban (DONE) sends nothing, the same as any kanban resolve today.
    - updateTicket reads outside its transaction and writes unconditionally. Only the claims in T6/T7 protect the race (R15).
- L9 (2026-12-11): T6 done, commit d675aac. A writer wrote it (named reason: context backstop); the parent reviewed the diff and re-ran the chat tests plus the DI-graph test: 64/64.
  - `ticket/ticket-waiting.ts` now exports `loadBusinessCalendar`, `enterWaiting` and `leaveWaiting`. TicketService and ChatService share them; T7 must reuse them.
  - Chat create: a client message on a WAITING_CLIENT ticket claims it with `updateMany({ id, status: WAITING_CLIENT, waitingSince })` and moves it to IN_PROGRESS, in the same transaction as the message.
    - If the claim wins: a SYSTEM STATUS_CHANGE event, Onnix STATUS_CHANGED (support only), and `ticket.updated` after commit.
    - If the claim loses: the status is re-read. RESOLVED or CLOSED rejects with TICKET_RESOLVED_READ_ONLY and saves nothing; anything else saves the message unchanged.
    - This refines design.md ("if the claim fails, reject") so that a client never loses a message to a concurrent staff move.
  - DI: ChatModule registers TicketEventsService as a local provider. Importing TicketModule would close the cycle Ticket → Chat → Ticket. The service has no state and depends only on PrismaService.
  - Evidence:
    - RED: 5 of 9 new tests failed first. R10, R15-staff-moved and both preserve tests pass at base by construction.
    - GREEN: tsc 0 errors; full suite 1810/1810.
  - Advisory: if staff leaves and re-enters the wait between the channel read and the claim, the message is saved and the ticket stays waiting. That needs a rare double move.
  - Native review unavailable.
    - The pending T5 slice 94affb5..dbaf44f and the combined 94affb5..d675aac (escalated, item 4; lenses risk, resilience, reliability) were both granted.
    - In both, the bound STATUS after START failed with `operation_timeout` ("context deadline exceeded", retry_safe false, manual_action_required): 3 failures in all, gentle-ai 4.4.0.
    - The machine was idle (CPU 28%), and the worktree was clean on the last attempt.
    - Not retried further. This is pending the owner's decision.
- L10 (2026-12-11, owner, verbatim): "1 A y comentame cuales son las dos tareas es decir t7 y t8 por favor, responder super breve". Decision: continue with T7 and T8, then retry the native review at the end of the batch; if gentle-ai still times out, T9's `/cto-flow:verify` covers it.
- L11 (2026-12-11): T7 done, commit 3ea3135. A writer wrote it (named reason: context backstop).
  - Delivered:
    - `TicketWaitingCronService` runs every 15 min and loads the calendar once per org per run.
    - Reminder claims on business days 2 and 4: one reminder after downtime.
    - Close claim on day 5: CLOSED, CLIENT_INACTIVITY, closedAt, no resolvedAt.
    - `closeCoreTx` is shared with closeTicket.
    - `sendTicketWaitingToClient` sends email and in-app with the exact R7 and R9 strings.
    - The generic `ticket.updated` notice skips clients in `metadata.notifiedUserIds`.
  - Parent fix: R18 requires a STATUS_CHANGE event, and the writer had kept closeTicket's CLOSED type. `closeCoreTx` gains `eventType`, and the job passes STATUS_CHANGE: the same as the existing client-disable auto-close. The only reader of close-event `fromValue` is client re-enable, which keys on CLIENT_DISABLED.
  - Assumption (owner may veto): disabling a client also closes its WAITING_CLIENT tickets through `leaveWaiting`. On re-enable they return to WAITING_CLIENT with a fresh wait (`waitingSince` = now, reminders 0); otherwise the SLA would stay paused forever.
  - Evidence:
    - RED: 21 of 38 failed with an empty job.
    - The R18 fix test failed on `type` first.
    - GREEN: tsc 0 errors; full suite 1837/1837.
    - The writer's scratch dir outside the repo was removed by the parent.
  - Advisories:
    - Delivery is at-most-once: a reminder whose send fails after the claim is lost, with a warn.
    - Disabling a client never queued Onnix STATUS_CHANGED, a gap that existed before.
    - A ticket reopened from RESOLVED keeps its old `resolvedAt` when closed for inactivity.
    - The NotificationPushModule now imports EmailModule. Before, it relied on AppModule's global provider.
- L12 (2026-12-11): T8 done, commit 3ec7f19. A writer wrote it (named reason: context backstop); the parent re-ran the 4 summary/stats specs: 38/38.
  - The summary select reads `closeReason`.
  - `isInactivityClose` checks status CLOSED and CLIENT_INACTIVITY. Status matters because reopening never clears `closeReason`.
  - These tickets leave `hasSla`, so they also leave `byDay[].breached` and `byAssignee[].onTimePct`. `totals.closedByInactivity` is new.
  - `OPEN_STATUSES` gains WAITING_CLIENT. It is private to the util and only feeds `breachedOpen`.
  - Evidence:
    - RED: 5 of 18 failed first; the R20 preserve test passed at base.
    - GREEN: tsc 0 errors; full suite 1841/1841.
  - Questions for T10 or the owner (not in the spec):
    - `COUNTERS_STATUSES` leaves waiting tickets out of the inbox counters.
    - `dashboard.service.ts:26` `ACTIVE_STATUSES` leaves WAITING_CLIENT out of the dashboard breakdown.
- L13 (2026-12-11): per L10 (1A) the native review was retried once over 94affb5..f4dfc72 (T5-T8, escalated item 4; lenses risk, resilience, reliability). It was granted, then the bound STATUS failed again with `operation_timeout`. That is the 4th time. Not retried; T9's `/cto-flow:verify esperando-cliente` is the independent check. Backend T4-T8 is done: full suite 1841/1841, tsc 0 errors. Next: T9 needs the owner to start Docker (apply the migration locally with `prisma migrate dev`) and to type `/cto-flow:verify esperando-cliente`, then OK for the PR. T10 (front) starts in the zentik repo.
- L14 (2026-12-11): T10 done in zentik, branch feat/esperando-cliente, commit 7e0afcb, with its own ledger odd/tasks/esperando-cliente.md.
  - Delivered: status and close-reason maps, staff wait action, inbox tab and filter, timeline text, portal banners, Resumen card.
  - Parent re-ran the checks: tsc 0 errors; `node --test` 141/141. The writer's `next build` compiled; the standalone symlink copy fails only on Windows (EPERM).
  - Screens are not visually checked yet; they need the backend running.
  - Open for the owner:
    - The portal list and detail do not return `closeReason`, so the client sees an inactivity close as a cancellation. Options: expose it, or a derived boolean.
    - "Abiertos" and the inbox counters leave waiting tickets out, while the Resumen's "siguen abiertos" includes them.
    - Client-facing wording: "Esperando al cliente" or "Esperando tu respuesta".
    - Realtime `ticket:updated` carries no `closeReason`.
- L15 (2026-12-11, owner, verbatim): "Si acepto, implementalo y cuanto falta para terminar tus tareas?! dime lo que ya hiciste y que trata cada una así un resumen por favor". Recorded as S10.
  - 1A and 4A change backend responses that the approved spec does not cover. requirements.md gains TKWAIT-R21 (portal `closedByInactivity`) and TKWAIT-R22 (dashboard breakdown), and design.md their section. The spec needs the owner's new approval before T11's code.
  - 2A and 3A are front only (T12). 3A adds an inbox view "Abiertos y en espera" (OPEN + IN_PROGRESS + WAITING_CLIENT), opened only by the Resumen "siguen abiertos" link; its tab shows only while selected, like "Todos" and "Abiertos"; the "Abiertos" tab stays Nuevo + En curso.
  - T12 done in zentik 8e0a07c: RED 5 failures first (3 new tests + 2 updated Resumen link tests), GREEN `node --test` 144/144, tsc 0 errors. Native assessment of 7e0afcb..8e0a07c: medium, `review_due` false (`under_budget`). Screens not checked visually.
- L16 (2026-12-11, owner, verbatim): "Lisot ya la aprobe, ahora que vas hacer? si es así "Backend de 1A y 4A: el portal recibe el dato "cerrado por inactividad" y el dashboard cuenta los tickets en espera" debe tener su propio contador, y este a que se referiría? Verificación final y los PR, responder breve". The spec is approved again (4cc1521, 2026-12-11T17:11:16Z).
  - T11 done inline, commit 733db8d. The portal list and detail read `closeReason` and return `closedByInactivity` instead; the dashboard breakdown gains `byStatus.WAITING_CLIENT` (its own counter) and counts waiting tickets in the category total.
  - The existing portal test that forbade selecting `closeReason` now asserts it is never returned (list and detail, with a fixture that carries it); the other internal fields stay forbidden in the select.
  - Evidence: RED 3 of the new tests failed first (select without `closeReason`, no `closedByInactivity`, status filter without WAITING_CLIENT); the TICKET_NOT_FOUND preserve test passed at base. GREEN: tsc 0 errors; full suite 1845/1845.
  - Native assessment 94affb5..733db8d: medium, `review_due` false (`under_budget`).
  - Next: T9.
- L17 (2026-12-11, owner, verbatim): "perfecto, hazlo, entonces ya terminaste esta tarea es así? responder breve, y como lo pruebo desde el stagging a que esta apuntando la rama dev? ya que ese es el stagging? puedo probar? ya funciona? como puedo probar desde stagging antes de pasar a produ? responder breve todo por favor". Accepts 1A (fix the cto-flow base-run bug) and 2A (waive the rows that need mutation).
  - T9, first `sdd.mjs evidence`: every base cell read "base 0/n". Cause: cto-flow `runTests` keyed jest-junit's relative `file` against the process cwd, not the base worktree, so no base case matched HEAD. Reproduced by hand: the R19 test passes 4/4 at base. Fixed in skills-cto-josu 5232d09 (branch feat/cto-flow, not pushed) with a RED test; cto-flow suite 131/131.
  - Second evidence (fixed): R19 and R20 Met. R2, R4 and R10 "already pass at base": the old code already rejected those transitions, left non-OPEN/IN_PROGRESS tickets out of the SLA job and made closed chats read-only. requirements.md marks them `Kind: preserve`; the spec needs the owner's new approval.
  - The other 17 rows read "Unverified: mutation not configured" (no mutation_command in sdd.config.json). Per 2A the owner waives them in their own terminal after the approval: R1, R3, R5-R9, R11-R18, R21, R22.
  - Verifier runs so far: 0 of 2.
- L18 (2026-12-11, verification): the owner approved the spec again (75f2a12) and waived the 17 Unverified rows (2f881db..dd18e01). Evidence at dd18e01: all rows Met or Waived. Verifier run 1: FAIL, recorded in verify.md.
  - Blocker TKWAIT-R6: chat.service.ts only treated `User.clientId` as a client sender, but the client's account owner has `clientId: null` and is linked through `Client.userId`. The owner's reply did not end the wait. Fix: the sender read adds `clientProfile`; the wait claim accepts either. The read-only gate keeps using `clientId` only (it already did so at base; reported to the owner, not changed).
  - Blocker TKWAIT-R17: no STATUS_CHANGED was queued when the kanban moved a ticket out of WAITING_CLIENT, or when disabling or re-enabling a client closed or restored a waiting ticket. Fix: `syncTicketFromTaskMove` and both client.service helpers queue it for SUPPORT_REQUEST tickets in the same transaction and notify the dispatcher after commit. ClientModule imports OutboxModule (the same minimal module ticket, portal and chat use).
  - Evidence: RED 4 new tests failed first (owner reply, kanban exit, disable, re-enable); the non-support kanban test and the preserve assertions passed at base. GREEN: tsc 0 errors; full suite 1850/1850 (125 suites).
  - Next: `sdd.mjs evidence` and verifier run 2 of 2 (the last one).
- L19 (2026-12-11, verification): `sdd.mjs evidence` at 7d101fd (Code-fingerprint d95b8788…): all rows Met or Waived. Verifier run 2 of 2: PASS, no blockers; verdict recorded in verify.md (Runs: 2).
  - Advisories for the owner (no requirement asks for them): the read-only chat gate still checks only `clientId` (as at base), waiver reasons are uninformative, the pre-rollback script for Risk item 1 does not exist yet, the close claim does not condition on `waitingRemindersSent`, dragging a waiting card to TODO/BACKLOG is ignored on the ticket side.
  - Native assessment 733db8d..7d101fd: medium, `review_due` false (`under_budget`). The verify.md workspace review closed approved and was acknowledged (review-2b9118e3abea383f).
  - Next: `sdd.mjs close esperando-cliente`, then the PRs to develop with the owner's OK.
- L20 (2026-12-11, close): the first `sdd.mjs close` refused with every row "open": cto-flow `parseVerifyRows` also read the verifier's own rows table under ## Verdict and took its Note column as the status. Fixed in skills-cto-josu 167c66e (feat/cto-flow, not pushed) with a RED test; cto-flow suite 132/132. Close then passed: dd896c0, living spec docs/specs/capabilities/tkwait.md.
  - CI: the sdd-check job runs the vendored copy tools/cto-flow (956b190), which still has the base-run bug. `node tools/cto-flow/bin/sdd.mjs check esperando-cliente` at dd896c0: FAIL matrix (R2, R4, R10, R19, R20 "preserve test does not pass at base_sha"); the fixed plugin: all 10 checks PASS. tools/ is not exempt from the code fingerprint, so committing the fixed copy on this branch would invalidate the PASS with no verifier run left. Owner decision pending: how CI gets the fixed checker.
  - Engram copy of sdd/esperando-cliente/archive-report pending (mem_save timed out twice).
- L21 (2026-12-14, owner, verbatim): "Perfecto, dime breve cuales son las mejoras que realizaste a la skill por favor, y necesito que hagas la actualización en una rama aparte y comentame cuando hago el PR tanto en develop de lo nuevo por favor y responder breve que era lo que estabamos realizando nosotros por favor". Accepts 1A: the CI checker fix goes in its own branch.
  - Branch chore/ci-sdd-checker (cut from the local origin/develop fe571ac, no fetch), commit 4be06c7: tools/cto-flow/bin/lib/sdd-evidence.mjs gets the two plugin fixes (5232d09, 167c66e); the sdd-check job extracts the checker from origin/<base_ref> with git archive and runs it from $RUNNER_TEMP.
  - Evidence: the workflow parses (js-yaml). The step script, extracted from the YAML and run on feat/esperando-cliente with the base swapped for a local ref: old develop checker exit 1 (matrix FAIL R2, R4, R10, R19, R20); chore checker exit 0 (10 PASS). This branch's fingerprint is unchanged.
  - PR order: chore first; the backend feature PR opened after the chore merge (a PR opened earlier keeps the old workflow until a new push or reopen); then the front PR.
