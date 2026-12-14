# Capability: TKWAIT

<!-- Written only by sdd.mjs close. Do not edit by hand. -->

## Requirements

### TKWAIT-R1
WHEN a staff member changes a ticket whose status is OPEN or IN_PROGRESS to WAITING_CLIENT through `PATCH /tickets/:ticketId`, the system SHALL save the status WAITING_CLIENT and the moment of the change as the start of the wait.
Source: S1, S3, S9
Feature: esperando-cliente (2026-12-11)

### TKWAIT-R2
IF a staff member requests WAITING_CLIENT for a ticket whose status is RESOLVED or CLOSED, THEN the system SHALL reject the change with the same error that `validateStatusTransition` returns for any other forbidden transition.
Source: S9
Feature: esperando-cliente (2026-12-11)
Kind: preserve

### TKWAIT-R3
WHEN a ticket moves from OPEN to WAITING_CLIENT and has no first response recorded, the system SHALL record the moment of the change as its first response.
Source: S9
Feature: esperando-cliente (2026-12-11)

### TKWAIT-R4
WHILE a ticket is in WAITING_CLIENT, the system SHALL leave its SLA response breach flag, its SLA resolution breach flag and its SLA warning untouched when the SLA job runs, even after its deadlines pass.
Source: S3, S4
Feature: esperando-cliente (2026-12-11)
Kind: preserve

### TKWAIT-R5
WHEN a ticket leaves WAITING_CLIENT for IN_PROGRESS or RESOLVED, the system SHALL move its resolution deadline later by the business minutes the ticket spent in the wait, counted with the organization's business hours and holidays.
Source: S2, S9
Feature: esperando-cliente (2026-12-11)

### TKWAIT-R6
WHEN a client user sends a message in the chat of a ticket in WAITING_CLIENT, the system SHALL change the ticket status to IN_PROGRESS.
Source: S2
Feature: esperando-cliente (2026-12-11)

### TKWAIT-R7
WHEN business day 2 or business day 4 of a wait starts and the ticket is still in WAITING_CLIENT, the system SHALL send each client recipient of the ticket an email and an in-app notification titled "Tu ticket #{ticketNumber} espera tu respuesta".
Source: S2, S5, S7
Feature: esperando-cliente (2026-12-11)

### TKWAIT-R8
WHEN business day 5 of a wait starts and the ticket is still in WAITING_CLIENT, the system SHALL change the ticket to CLOSED with close reason CLIENT_INACTIVITY, set `closedAt`, and leave `resolvedAt` empty.
Source: S2, S5
Feature: esperando-cliente (2026-12-11)

### TKWAIT-R9
WHEN a ticket is closed for client inactivity, the system SHALL send each client recipient of the ticket an email and an in-app notification titled "Cerramos tu ticket #{ticketNumber} por falta de respuesta", whose text reads "Si todavía necesitás ayuda, abrí un nuevo ticket desde el portal.".
Source: S6, S7
Feature: esperando-cliente (2026-12-11)

### TKWAIT-R10
IF a client user sends a message in the chat of a ticket closed for client inactivity, THEN the system SHALL reject the message with the error code `TICKET_RESOLVED_READ_ONLY`.
Source: S6
Feature: esperando-cliente (2026-12-11)
Kind: preserve

### TKWAIT-R11
The system SHALL exclude tickets closed for client inactivity from the SLA counts (with SLA, on time, breached) of `GET /organizations/:orgId/tickets/summary` and report how many there are in a separate `closedByInactivity` count.
Source: S2, S8
Feature: esperando-cliente (2026-12-11)

### TKWAIT-R12
The system SHALL count tickets in WAITING_CLIENT under `byStatus.WAITING_CLIENT` of `GET /organizations/:orgId/tickets/summary` and treat them as open tickets for `breachedOpen`.
Source: S8
Feature: esperando-cliente (2026-12-11)

### TKWAIT-R13
WHEN a ticket enters WAITING_CLIENT again after leaving it, the system SHALL count the business days and the reminders of the new wait from the new entry.
Source: S5
Feature: esperando-cliente (2026-12-11)

### TKWAIT-R14
The system SHALL send each of the two reminders of a wait at most once, even when the scheduled job runs again on the same day or the server restarts.
Source: proposed
Feature: esperando-cliente (2026-12-11)

### TKWAIT-R15
IF a ticket left WAITING_CLIENT, or entered it again, after the scheduled job read it, THEN the system SHALL skip that ticket's reminder or close in that run.
Source: proposed
Feature: esperando-cliente (2026-12-11)

### TKWAIT-R16
IF a disabled client is enabled again, THEN the system SHALL keep that client's tickets closed for client inactivity in CLOSED.
Source: proposed
Feature: esperando-cliente (2026-12-11)

### TKWAIT-R17
WHEN a ticket enters or leaves WAITING_CLIENT, or is closed for client inactivity, the system SHALL queue a `STATUS_CHANGED` outbox event for Onnix, mapping WAITING_CLIENT to the slug `en_proceso`.
Source: S9
Feature: esperando-cliente (2026-12-11)

### TKWAIT-R18
WHEN the system changes a ticket's status on its own (a client reply or a close for inactivity), the system SHALL write a `STATUS_CHANGE` ticket event with source `SYSTEM` and emit `ticket.updated`.
Source: proposed
Feature: esperando-cliente (2026-12-11)

### TKWAIT-R19
The SLA job SHALL keep marking response and resolution breaches and the 80% warning of OPEN and IN_PROGRESS tickets as it does today.
Source: proposed
Feature: esperando-cliente (2026-12-11)
Kind: preserve

### TKWAIT-R20
The system SHALL keep counting tickets cancelled with any other close reason in `GET /organizations/:orgId/tickets/summary` as it does today.
Source: proposed
Feature: esperando-cliente (2026-12-11)
Kind: preserve

### TKWAIT-R21
The system SHALL return, on each ticket of `GET /portal/tickets` and of `GET /portal/tickets/:ticketId`, a boolean `closedByInactivity` that is true only when the ticket's status is CLOSED and its close reason is CLIENT_INACTIVITY, without returning `closeReason`.
Source: S10
Feature: esperando-cliente (2026-12-11)

### TKWAIT-R22
The system SHALL count tickets in WAITING_CLIENT under `byCategory.<category>.byStatus.WAITING_CLIENT` of `GET /organizations/:orgId/dashboard/tickets-breakdown`.
Source: S10
Feature: esperando-cliente (2026-12-11)

## Removed
