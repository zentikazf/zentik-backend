# osd-notas-entrantes

Objective: comments and internal notes written in OSD reach the matching Zentik ticket. Zentik pulls them with the existing `GET /tickets/{code}/comentarios` call, inside the sync cycle that already runs every 20 minutes.
Branch: `feat/osd-notas-entrantes` (from develop 1f78f75). Route: SDD; spec in `docs/specs/osd-notas-entrantes/`. Runner: Jest + jest-junit.

## Specs

- **S1** (the problem, as reported to the owner, verbatim): "ada deja nota interna en osd y no se replica en zentik".
- **S2** (owner's choice of approach, 2026-12-15, verbatim): "Opción más simple: colgarlo del ciclo que ya corre cada 20 minutos (sync-dispatcher.service.ts:61). Es menos código, pero una nota puede tardar hasta 20 minutos en aparecer en Zentik. este esta mejor, con spec por favor".
- **S3** (owner, 2026-12-16, answer to question 1, verbatim): "1A (recomendada): solo las notas internas." Option 1A as offered: "Es lo que pidió Ada. Solo las ve el equipo, así que nada nuevo le llega al cliente. Los comentarios públicos quedan anotados como tarea aparte."
- **S4** (owner, 2026-12-16, answer to question 2, verbatim): "2A (recomendada): en el historial del ticket. Lo muestra la ficha de Soporte, con una entrada por nota: "Nota interna de OSD · Ada · 16/12 10:30" y el texto. No toca la nota interna de Zentik. No hace falta tabla nueva, alcanza con un índice para no importar la misma nota dos veces. El historial dejaría de mostrarle estas notas a un usuario cliente."
- **S5** (owner, 2026-12-16, verbatim, after the spec): "una vez termines la preguntas y armes el spec voy a querer que me pases un flujo de como funciona osd por favor, en un esquema html o algo y guardarlo dentro de mis documentos en caso que sea así, puedes darle un ojo a los docs, no se si hay algo ya guardado de como funciona el outbot por ejemplo que tenemos en osd, no me acuerdo como teniamos documentado eso en este proyecto" (a doc deliverable, outside the spec requirements).
- **S6** (owner, 2026-12-16, answer to question 3, verbatim): "3A (recomendada)". Option 3A as offered: "los tickets enviados a OSD que no están cerrados, más los resueltos o cancelados en los últimos 7 días. Cubre las notas que se escriben justo después de cerrar y no consulta tickets viejos en cada vuelta." Question 3 as asked: "¿de qué tickets revisamos notas cada 20 minutos?"
- Attribution (planned question 3) needed no question: S4 already fixes the entry as "Nota interna de OSD · Ada · 16/12 10:30", i.e. the author name OSD sends, with no Zentik user.
- **S7** (owner, 2026-12-16, answer to question 4, verbatim): "4A (recomendada): traerlas también, en los tickets que entran por la 3A. Aparecen en el historial con la fecha en que se escribieron en OSD. La primera vuelta trae varias de golpe y después solo llegan las nuevas. esto me parece mejor, pero primero debemos de construir antes de traer los datos es así? responder breve"
- **S8** (owner, 2026-12-16, answer to question 5, verbatim): "5A (recomendada): con un interruptor propio, apagado por defecto. Es una variable en Railway. Se despliega sin traer nada y lo prendes cuando quieras. Al prenderlo hace la primera carga de la 4A, y apagarlo lo frena sin otro deploy."

## Tasks

| ID | S# | Route | Status | Evidence |
|----|----|-------|--------|----------|
| T1 | S1-S8 | inline | done (approved 2026-12-16, code U2C-EFW, commit 4f31c31) | spec in `docs/specs/osd-notas-entrantes/`, `lint: ok` |
| T2 | OSDN-R7, R1 | inline | done, f3788ef | migration `external_id` + switch `ONNIX_NOTES_IMPORT_ENABLED` |
| T3 | OSDN-R16 | inline | done, cc24e8e | `listComments` reads every page |
| T4 | OSDN-R2..R12, R15 | inline | done (commit below) | `OsdNotesImportService` + hook in the 20-minute tick |
| T5 | OSDN-R13, R14 | inline | pending | timeline without imported notes for client users |
| T6 | S4 (front) | inline, repo `zentik` | pending | Soporte ficha shows "Nota interna de OSD · Ada · 16/12 10:30" + text; own ODD ledger in `zentik` |
| T7 | S5 | inline | done | owner docs (harness, gitignored): `docs/project/integrations/2026-12-16-flujo-integracion-zentik-osd-ida-y-vuelta.html`; rendered and checked in 5 captures |

## Log

- **L1** (owner, 2026-12-15, verbatim): "Nosotros tenemos una integración con un sistema llamado OSD, y ahora me preguntan "ada deja nota interna en osd y no se replica en zentik" y es obvio ya que por parte de OSD no hay integraci´no con ZENTIk, asi que lo que quiero saber es primero si tenemos la documentación del sistema y que parte exactamente le pasamos para que integre, netamente ticket es así? responder breve super brev epo rfavor"
- **L2** (owner, 2026-12-15, verbatim): "Nosotros tenemos el enpoint para traerlo? responder breve" — yes: `OnnixClientService.listComments` already wraps `GET /tickets/{code}/comentarios`. OSD has no webhooks and no "since" filter, so Zentik pulls.
- **L3** (owner, 2026-12-15): chose the 20-minute cycle (S2). Then ran `/cto-flow:spec osd-notas-entrantes`.
- **L4** (owner, 2026-12-16, verbatim): "Si por favor hagamos eso!" — branch `feat/osd-notas-entrantes` created from origin/develop 1f78f75 (upstream unset, so a push never lands on develop). `sdd.mjs init` opened the gate with `base_sha` 9d51f0d (merge of PR #74), not 1f78f75: the known cto-flow base_sha issue, noted and left as is. Spec files: [docs/specs/osd-notas-entrantes/](../../docs/specs/osd-notas-entrantes/).
- **L5** (OSD contract, from OSD's OpenAPI): one comment is `{ id: integer, comment: string, is_internal: boolean, author: string (a name, not an id), created_at: "YYYY-MM-DD HH:mm:ss" }`. No delete and no edit endpoint.
- **L6** (code map, 2026-12-16):
  - `listComments` (`src/modules/sync/onnix-client.service.ts:314`) reads page 1 only and just warns when there are more pages. Its only caller is the retry dedup of outgoing comments (`sync-dispatcher.service.ts:1094`).
  - The 20-minute tick processes `outbox_events` rows and never walks tickets, so the import needs its own pass. A ticket is linked to OSD through the `externalId` of its synced TICKET_CREATED row (`outbox.service.ts:445`); `Ticket.onnixCode` is only a reference.
  - Zentik has no list of internal notes: `Ticket.adminNotes` is one overwritten string. Chat `Message` requires a `userId` and has no external id, source or internal flag.
  - Echo risks:
    - `ChatService.sendMessage` enqueues COMMENT_ADDED for any author of a SUPPORT_REQUEST ticket (`chat.service.ts:~560-585`). It also emits `message.sent`, which sends a push to the members and an email to the client (`notification-push.listener.ts:30`).
    - Our outgoing comments reach OSD with a `[Nombre] ` / `[Cliente · Nombre] ` prefix. Their OSD ids sit in the `externalId` of synced COMMENT_ADDED rows.
- **L7** (finding, 2026-12-16, pre-existing, not fixed here): `GET /tickets/:ticketId` and `GET /tickets/:ticketId/events` (`ticket.controller.ts:178-189`) only use `AuthGuard`, with no `@Permissions`. A client user who is a member of the org can read `adminNotes` and the timeline of tickets of that org. Same gap as the open intra-org tenancy issue. The imported notes must not widen it.
- **L8** (2026-12-16): requirements.md (OSDN-R1..R16) and design.md written; `sdd.mjs lint` = ok. Proposed (bind on approval): R9, R10, R11, R15, R16. S5 is a doc deliverable (T7), not a requirement. Risk proposed: item 1, item 2.
- **L9** (2026-12-16): T7 done. A doc already existed, `integrations/onnix-sync-arquitectura.html` (June 2026, feature #13), but it is outdated (1-hour cron, 3 retries, no comments or assignee). Left untouched; the new file covers both directions and marks the inbound notes as "en spec".
- **L10** (2026-12-16): spec approved by the owner. T2: `ticket_events.external_id` (nullable) + unique (`ticket_id`, `external_id`); switch `ONNIX_NOTES_IMPORT_ENABLED` (only the string `true` turns it on). Local Docker is down, so the migration SQL came from `prisma migrate diff` (schema of origin/develop → new schema), not `migrate dev`; it still has to be applied to the local DB. `prisma validate` ok, `tsc --noEmit` ok.
- **L11** (2026-12-16): T2 review (gentle-ai, risk lens, escalated as item 1): approved and acknowledged. Advisory only: the approval record of the spec stores the approver name and email; that file is written by cto-flow, so it is reported to the owner, not changed. Reviewed boundary = f3788ef.
- **L12** (2026-12-16): T3. RED: 6 failed / 24 passed in `onnix-client.service.spec.ts` (the 6 `[OSDN-R16]` tests). GREEN: 30/30; `src/modules/sync` 263/263; tsc ok. Design detail: the next page is always requested as `?page=N` on the same path and the configured host; the absolute URL in `links.next` is never followed (it could point to another host). An empty page always stops; cap 20 pages with a WARN that has only counts. The old "PAGINADOS" WARN tests were replaced: the behavior they pinned (read only page 1) is what R16 changes.
- **L13** (2026-12-16): T3 assessed medium, `under_budget`: no review yet; it stays pending and is assessed again with T5 (Risk item 2).
- **L14** (2026-12-16): T4. RED: new `osd-notes-import.service.spec.ts` failed (module missing); dispatcher tick tests 2 failed / 3 passed. GREEN: 20/20 import tests, 5/5 tick tests, full suite 2015/2015 (134 suites), tsc ok. Implementation details beyond the design text: (a) the import does not take the dispatcher `running` flag, so chat drains are not blocked while OSD is read; it is safe in parallel because it reads OSD before the claims and (b) a ticket with a `pending`/`in_flight` COMMENT_ADDED row is left for the next cycle (counted as `deferred`), since such a row may already be in OSD without its claim (ambiguous timeout). (c) The INFO line adds `deferred=`. (d) New helper `businessWallTime` in `business-time.ts` reads OSD `created_at` as America/Asuncion; a text with an explicit zone is taken as is. (e) Error logs carry the OSD status or the error name and Prisma code, never the message (a Prisma message can contain the note text).
