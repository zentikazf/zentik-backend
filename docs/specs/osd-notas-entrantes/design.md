# Diseño: osd-notas-entrantes

<!-- Solo las secciones `## Risk: item N (...)` entran en el hash de la aprobación. Una por cada ítem declarado en la línea Risk de requirements.md. -->

## Enfoque

1. **Schema (OSDN-R7).** `TicketEvent` gets `externalId String? @map("external_id")` and `@@unique([ticketId, externalId])`.
   - Migration `prisma/migrations/<ts>_ticket_event_external_id/`, generated with `prisma migrate dev` against the local database.
   - It is additive: one nullable column and one unique index. Postgres allows many NULLs under a unique index, so existing events are untouched.
   - An imported note stores `String(osdComment.id)` in `externalId`.
2. **Switch (OSDN-R1).** `ONNIX_NOTES_IMPORT_ENABLED`, read as `'true'` only and off by default.
   - Code: `app.config.ts`, getter `onnixNotesImportEnabled`, next to `onnixSyncEnabled`. Validation in `env.validation.ts` and the template in `.env.example`.
   - It works on top of the switches that exist today: with `ONNIX_SYNC_ENABLED` off the cycle does not run at all, and only orgs in `ONNIX_SYNC_ORG_IDS` are read.
3. **Pagination (OSDN-R16).** `OnnixClientService.listComments` follows `links.next` until there is no next page, with a cap of 20 pages and a WARN if it hits the cap. It replaces today's `warnIfPaginated`.
   - Its existing caller (`findUnclaimedComment`, the retry dedup of outgoing comments) gets every page too, which only makes that dedup more complete.
4. **Import service (OSDN-R2 to R12, R15).** New file `src/modules/sync/osd-notes-import.service.ts`, `OsdNotesImportService.importAll(traceId)`.
   - **Tickets.** Tickets linked to OSD come from `outbox_events` (`eventType = 'TICKET_CREATED'`, `status = 'synced'`, `externalId` not null) of orgs in `ONNIX_SYNC_ORG_IDS`. A ticket is kept when its status is not RESOLVED or CLOSED (R2), or when `resolvedAt` / `closedAt` is less than 7 days old (R3, R4). A resolved or closed ticket with no date is left out.
   - **One request per ticket.** For each ticket, `listComments(code)` runs in sequence. A failure is caught, logged with `ticketId`, `code`, the error and `traceId`, and the loop goes on (R15). The next cycle retries, because dedup is by OSD id.
   - **Filters**, applied to each comment:
     - Keep `is_internal === true` (R6).
     - Drop ids in `OutboxService.getCommentClaimState(ticketId).claimedIds` (R9).
     - When `unanchored > 0`, drop texts equal to an `adminNoteSnapshot` of those rows once the leading `[...] ` prefix is removed (R10).
     - Drop empty texts.
   - **Write.** `prisma.ticketEvent.createMany({ data, skipDuplicates: true })` writes `{ ticketId, type: 'COMMENT_ADDED', source: 'SYSTEM', userId: null, externalId, metadata: { author, text }, createdAt }` (R5, R7, R8).
     - `skipDuplicates` turns into `ON CONFLICT DO NOTHING` on the unique index, so a repeated cycle or an overlap never doubles a note.
     - `createdAt` is the OSD `created_at`, read as America/Asuncion with `src/common/utils/business-time.ts`. If it is missing or does not parse, the import time is used.
   - **No side effects.** It does not go through `TicketService.updateTicket`, `ChatService` or `TicketEventsService` with emitters. It never calls `OutboxService.enqueueTx` (R11), emits no `ticket.updated` / `message.sent` and touches no ticket column (R12).
5. **Hook (OSDN-R1, R2).** `SyncDispatcherService.tick()` runs `importAll` after `processPending`, inside the same `running` guard and only when `onnixNotesImportEnabled` is true.
   - It runs only from the cron tick (`SYNC_CRON = '0 */20 * * * *'`, S2), never from drain-on-enqueue, so a busy outbox does not trigger extra OSD reads.
   - A failure inside `importAll` is caught and logged, so the outbox work of the same tick is never lost.
6. **Timeline (OSDN-R13, R14).** `TicketController.getTicketEvents` passes `@CurrentUser()` to `TicketService.getTicketEvents(ticketId, user)`.
   - For a client user (`user.clientId` set), `TicketEventsService.listByTicket` gets `excludeImported: true` and adds `externalId: null` to its `where`.
   - Staff get every event, as today, newest first.

Tests (jest, names tagged `[OSDN-Rn]`):
- `osd-notes-import.service.spec.ts`: R2 to R12 and R15, with the OSD client and Prisma mocked like `sync-dispatcher.service.spec.ts` does.
- `onnix-client.service.spec.ts`: R16.
- `sync-dispatcher.service.spec.ts`: R1, the hook only runs with the switch on.
- `ticket.service` timeline spec: R13 and R14.

## Alternativa descartada

- **Append the notes to `Ticket.adminNotes`** (option 2B in the clarification). When a team member later edits the note, the whole text goes back to OSD as a new internal note (`ticket.service.ts:1339`), so every OSD note would echo.
- **Its own table and screen** (option 2C). Clearer, but a new model, endpoints and screen, when `ticket_events` already has an unused `COMMENT_ADDED` type, a nullable actor and a JSON field, and the Soporte ficha already shows the timeline.
- **A webhook from OSD.** OSD has none.
- **A separate, faster cron.** The owner chose the existing 20-minute cycle (S2).

## Observabilidad

- One INFO line per cycle: `onnix-notes-import tickets=<n> imported=<n> skippedPublic=<n> skippedOwn=<n> duplicates=<n> failed=<n> ms=<n> traceId=<id>`.
- One WARN per failed ticket: `ticketId`, `code`, the HTTP status or error and `traceId`.
- The note text is never logged: it is the team's conversation about a client.
- The first cycle after turning the switch on shows the size of the backfill in `imported`.

## Dependency gate

Ninguna.

## Risk: item 1 (migración: columna nueva e índice único en ticket_events, y filas que llegan de OSD a la base de prod)

- **What can go wrong.**
  - The migration adds a nullable column and builds a unique index on `ticket_events`, locking writes to that table while the index builds. Today's table holds one row per status change, so this is expected to take seconds.
  - Once the switch is on, the first cycle writes every OSD internal note of the tickets in scope at once (S7). A filter mistake could import wrong rows, for example Zentik's own notes coming back.
- **How it is detected.**
  - `prisma migrate deploy` logs the migration at container start.
  - The per-cycle INFO line shows `imported`. Before turning the switch on in prod, the owner turns it on in local against the local database and checks the timeline of a ticket.
  - Imported rows are identifiable: `type = 'COMMENT_ADDED' AND source = 'SYSTEM' AND external_id IS NOT NULL`.
- **How it is undone.**
  - `ONNIX_NOTES_IMPORT_ENABLED=false` stops new writes without a deploy.
  - Imported rows are copies of data that stays in OSD. Removing them loses nothing, and they come back on the next cycle once the cause is fixed. That removal is a data change on prod: it goes through a dry-run the owner reviews first, as with every prod mutation.
  - The column and index can be dropped by a later migration. Nothing else reads them.

## Risk: item 2 (las notas internas no le pueden llegar a un usuario cliente)

- **What can go wrong.**
  - `GET /tickets/:ticketId/events` is only behind `AuthGuard`, with no `@Permissions` (`ticket.controller.ts:184`), so a client user of the org can call it today. Without R13 the imported notes would be readable by the client.
  - Pre-existing and out of scope (logged as L7): `GET /tickets/:ticketId` returns `adminNotes` to the same users. This spec does not widen it and does not fix it.
- **How it is detected.**
  - R13 and R14 tests call the service with a client user and with a staff user.
  - The portal has no timeline route. Checked: no `events` route in the portal controller.
- **How it is undone.** Turning the switch off stops new notes. If a leak path shows up, it is closed in the same filter of `listByTicket`, which is one condition. Reverting that filter alone would expose the imported notes again, so a revert of this feature turns the switch off first.
