# Capability: DOC

<!-- Written only by sdd.mjs close. Do not edit by hand. -->

## Requirements

### DOC-R1
WHEN a manager of a project creates a folder in that project with a name and, optionally, a parent folder, the system SHALL save the folder in that project's tree under that parent, or at the root when no parent is given.
Source: S1, S3, S4, S7
Feature: documentos-carpetas (2026-12-15)

### DOC-R2
WHEN a manager of a client creates a folder for that client with a name and, optionally, a parent folder, the system SHALL save the folder in that client's tree under that parent, or at the root when no parent is given.
Source: S1, S3, S4, S6
Feature: documentos-carpetas (2026-12-15)

### DOC-R3
WHEN a folder is created, the system SHALL save it as not visible to the client.
Source: proposed
Feature: documentos-carpetas (2026-12-15)

### DOC-R4
IF a client user calls any folder route, THEN the system SHALL reject the request with HTTP 403 and the message "Las carpetas las gestiona solo el equipo", and leave every folder and document unchanged.
Source: S3, S8
Feature: documentos-carpetas (2026-12-15)

### DOC-R5
IF a team member who is not a manager of the project calls a folder route that changes that project's tree, THEN the system SHALL reject the request with HTTP 403 and leave the tree unchanged.
Source: proposed
Feature: documentos-carpetas (2026-12-15)

### DOC-R6
IF the project, client, folder or document named in a folder route belongs to an organization other than the user's, THEN the system SHALL respond HTTP 404 and change nothing.
Source: proposed
Feature: documentos-carpetas (2026-12-15)

### DOC-R7
IF a request places a folder or a document inside a folder of a different tree, THEN the system SHALL reject it with HTTP 400, the code `FOLDER_OTHER_TREE` and the message "La carpeta no pertenece a este proyecto o cliente".
Source: proposed
Feature: documentos-carpetas (2026-12-15)

### DOC-R8
IF a folder name, trimmed and compared without case, already exists among the non-deleted folders that share its parent in the same tree, THEN the system SHALL reject the create or rename with HTTP 409, the code `FOLDER_NAME_TAKEN` and the message "Ya existe una carpeta con ese nombre en este lugar".
Source: proposed
Feature: documentos-carpetas (2026-12-15)

### DOC-R9
IF a folder name is empty after trimming or longer than 120 characters, THEN the system SHALL reject the create or rename with HTTP 400.
Source: proposed
Feature: documentos-carpetas (2026-12-15)

### DOC-R10
IF creating or moving a folder would leave any folder deeper than level 5, THEN the system SHALL reject it with HTTP 400, the code `FOLDER_TOO_DEEP` and the message "Se permiten hasta 5 niveles de carpetas".
Source: proposed
Feature: documentos-carpetas (2026-12-15)

### DOC-R11
WHEN a manager renames a folder, the system SHALL save the new name and keep the folder's parent, visibility mark and contents.
Source: proposed
Feature: documentos-carpetas (2026-12-15)

### DOC-R12
WHEN a manager moves a folder to another folder of the same tree or to the root, the system SHALL save the new parent and keep every subfolder and document inside the moved folder.
Source: S4
Feature: documentos-carpetas (2026-12-15)

### DOC-R13
IF a manager moves a folder into itself or into one of its descendants, THEN the system SHALL reject it with HTTP 400, the code `FOLDER_CYCLE` and the message "No es posible mover una carpeta dentro de sí misma".
Source: proposed
Feature: documentos-carpetas (2026-12-15)

### DOC-R14
WHEN a manager uploads a document to a project or a client and names a folder of that same tree, the system SHALL save the document inside that folder.
Source: S1, S6, S7
Feature: documentos-carpetas (2026-12-15)

### DOC-R15
WHEN a manager moves a document to a folder of the same tree or to the root, the system SHALL save that folder as the document's folder.
Source: S1
Feature: documentos-carpetas (2026-12-15)

### DOC-R16
The system SHALL place every document that has no folder, including every document that existed before this change, at the root of its tree.
Source: proposed
Feature: documentos-carpetas (2026-12-15)

### DOC-R17
WHEN a manager marks a folder visible or hidden, the system SHALL change the mark of that folder only and leave the marks of its subfolders and documents as they were.
Source: S3
Feature: documentos-carpetas (2026-12-15)

### DOC-R18
WHEN a team member lists the tree of a project or a client, the system SHALL return every non-deleted folder of that tree with its id, name, parent and visibility mark, and every non-deleted document of that tree with its folder, without task, chat or comment attachments and without a row limit.
Source: S2
Feature: documentos-carpetas (2026-12-15)

### DOC-R19
WHILE a folder or any of its ancestor folders is hidden, the system SHALL omit that folder, its subfolders and the documents inside them from every portal document listing, including documents marked visible.
Source: S5
Feature: documentos-carpetas (2026-12-15)

### DOC-R20
WHEN a client user lists through the portal the documents of one of their projects or their own client documents, the system SHALL return the folders of the visible branch with their parent and each listed document with its folder.
Source: S2, S3
Feature: documentos-carpetas (2026-12-15)

### DOC-R21
IF a client user requests through the portal the download of a document whose folder is hidden or has a hidden ancestor, THEN the system SHALL reject it with HTTP 403 and the code `NOT_VISIBLE`, the same response as for a document not marked visible.
Source: S5, S8
Feature: documentos-carpetas (2026-12-15)

### DOC-R22
WHILE a document is not marked visible, the system SHALL omit it from portal listings even when its folder and every ancestor folder are visible.
Source: proposed
Feature: documentos-carpetas (2026-12-15)

### DOC-R23
WHEN a manager deletes a folder that has no non-deleted subfolder and no non-deleted document, the system SHALL mark the folder deleted and stop returning it in every listing.
Source: proposed
Feature: documentos-carpetas (2026-12-15)

### DOC-R24
IF a manager deletes a folder that still has a non-deleted subfolder or document, THEN the system SHALL reject it with HTTP 409, the code `FOLDER_NOT_EMPTY` and the message "La carpeta tiene contenido. Mové o borrá lo que tiene adentro antes de borrarla.", and leave the folder and its contents unchanged.
Source: proposed
Feature: documentos-carpetas (2026-12-15)

### DOC-R25
WHEN a client user lists through the portal the documents of one of their projects, the system SHALL keep returning the documents marked visible that have no folder.
Source: proposed
Feature: documentos-carpetas (2026-12-15)
Kind: preserve

### DOC-R26
IF a client user requests through the portal the download of a document not marked visible, THEN the system SHALL keep rejecting it with HTTP 403 and the code `NOT_VISIBLE`.
Source: proposed
Feature: documentos-carpetas (2026-12-15)
Kind: preserve

### DOC-R27
WHEN a manager uploads a document to a project without naming a folder, the system SHALL keep saving it as a document of that project with the category `DOCUMENT`.
Source: proposed
Feature: documentos-carpetas (2026-12-15)
Kind: preserve

### DOC-R28
WHEN a client user lists through the portal their own client documents, the system SHALL keep returning the documents marked visible that have no folder.
Source: proposed
Feature: documentos-carpetas (2026-12-15)
Kind: preserve

## Removed
