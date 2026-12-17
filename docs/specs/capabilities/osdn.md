# Capability: OSDN

<!-- Written only by sdd.mjs close. Do not edit by hand. -->

## Requirements

### OSDN-R1
WHILE the environment variable `ONNIX_NOTES_IMPORT_ENABLED` is not `true`, the system SHALL make no OSD comment request and create no imported OSD note when the sync cycle runs.
Source: S8, S9
Feature: osd-notas-entrantes (2026-12-16)
Kind: preserve

### OSDN-R2
WHEN the 20-minute sync cycle runs with `ONNIX_NOTES_IMPORT_ENABLED` set to `true`, the system SHALL make one OSD comment request for every ticket linked to OSD whose organization is listed in `ONNIX_SYNC_ORG_IDS` and whose status is not RESOLVED or CLOSED.
Source: S2, S6
Feature: osd-notas-entrantes (2026-12-16)

### OSDN-R3
WHEN the sync cycle runs with the import enabled, the system SHALL also make one OSD comment request for every ticket linked to OSD of those organizations that was resolved or closed less than 7 days before the cycle.
Source: S6
Feature: osd-notas-entrantes (2026-12-16)

### OSDN-R4
IF a ticket linked to OSD was resolved or closed 7 days or more before the cycle, THEN the system SHALL make no OSD comment request for it.
Source: S6
Feature: osd-notas-entrantes (2026-12-16)

### OSDN-R5
WHEN OSD returns an internal note (`is_internal: true`) that the ticket does not have yet, the system SHALL add one timeline entry to the ticket with type `COMMENT_ADDED`, source `SYSTEM`, no Zentik user, the OSD comment id, the OSD author name and the note text, dated at the OSD creation date read as America/Asuncion time.
Source: S1, S3, S4
Feature: osd-notas-entrantes (2026-12-16)

### OSDN-R6
IF OSD returns a comment with `is_internal: false`, THEN the system SHALL not import it.
Source: S3
Feature: osd-notas-entrantes (2026-12-16)

### OSDN-R7
IF OSD returns an internal note that the ticket already has as an imported OSD note, THEN the system SHALL keep a single timeline entry for that note.
Source: S4
Feature: osd-notas-entrantes (2026-12-16)

### OSDN-R8
WHEN the import reads a ticket for the first time, the system SHALL import its OSD internal notes whatever their OSD creation date, including notes written before the import was turned on.
Source: S7
Feature: osd-notas-entrantes (2026-12-16)

### OSDN-R9
IF the OSD comment id of an internal note is the `externalId` of a `synced` `COMMENT_ADDED` outbox event of the same ticket, THEN the system SHALL not import it, because Zentik wrote it.
Source: proposed
Feature: osd-notas-entrantes (2026-12-16)

### OSDN-R10
IF the ticket has `synced` `COMMENT_ADDED` outbox events without `externalId`, THEN the system SHALL not import an OSD internal note whose text, without its leading `[Nombre] ` prefix, equals the `adminNoteSnapshot` of one of those events, because Zentik wrote it before its comments kept their OSD id.
Source: proposed
Feature: osd-notas-entrantes (2026-12-16)

### OSDN-R11
WHEN the system imports an OSD note, the system SHALL enqueue no outbox event to OSD.
Source: proposed
Feature: osd-notas-entrantes (2026-12-16)

### OSDN-R12
WHEN the system imports an OSD note, the system SHALL leave the ticket's status, assignee, SLA dates and `adminNotes` unchanged and send no notification, email or push.
Source: S3, S4
Feature: osd-notas-entrantes (2026-12-16)

### OSDN-R13
IF a client user requests the timeline of a ticket (`GET /tickets/:ticketId/events`), THEN the system SHALL leave the imported OSD notes out of the response.
Source: S4
Feature: osd-notas-entrantes (2026-12-16)

### OSDN-R14
WHEN a user who is not a client user requests the timeline of a ticket, the system SHALL return the imported OSD notes with the other events, newest first.
Source: S4, S9
Feature: osd-notas-entrantes (2026-12-16)
Kind: preserve

### OSDN-R15
IF an OSD comment request for a ticket fails or times out, THEN the system SHALL log the ticket id and the error, without the note texts, and continue with the next ticket of the cycle.
Source: proposed
Feature: osd-notas-entrantes (2026-12-16)

### OSDN-R16
IF OSD answers an OSD comment request with more than one page, THEN the system SHALL read every page before deciding which notes to import.
Source: proposed
Feature: osd-notas-entrantes (2026-12-16)

## Removed
