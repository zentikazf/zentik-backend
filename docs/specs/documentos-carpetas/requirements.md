# Requisitos: documentos-carpetas

Capability: DOC
Story: -
Risk: item 1 (migración Prisma en producción: tabla nueva document_folders y columna nueva folder_id en files), item 2 (decide qué documentos ve el cliente en el portal; las rutas de archivos que ya existen siguen sin chequeo de rol hasta la tarea del gap de la API)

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
> - `Source: S#` cita la respuesta textual del líder en `odd/tasks/documentos-carpetas.md`. `Source: proposed` marca lo que Claude agrega (calidad, STRIDE); obliga recién cuando se aprueba.
> - `Kind:` opcional: `behavioral` (default; su test falla en `base_sha` y pasa en HEAD), `preserve` (comportamiento que ya existe; su test pasa en la base y en HEAD) o `non-behavioral` (sin test; se cierra con `waive`).
> - `MODIFIED` lleva `Previously:` con el texto anterior. `REMOVED` lleva `Reason:` y `Migration:`.
> - Los tests llevan el ID en el nombre: `[DOC-R1] ...`.
> - Las notas libres van dentro de un bloque `sdd:informative`; pueden cambiar sin otra aprobación.
>
> Términos de esta spec:
>
> - **Documento de proyecto**: un `File` con `projectId`, subido por `POST /projects/:projectId/documents`. **Documento de cliente**: un `File` con `clientId`, subido por `POST /clients/:clientId/documents`. Los adjuntos de tareas, chats y comentarios no son documentos.
> - **Árbol**: las carpetas y documentos de un proyecto, o las carpetas y documentos de un cliente. Cada proyecto y cada cliente tiene su propio árbol. La **raíz** es el lugar de los documentos y carpetas sin carpeta padre.
> - **Nivel**: una carpeta en la raíz es nivel 1; su hija, nivel 2; y así.
> - **Rama visible**: una carpeta está en la rama visible cuando ella y todas sus carpetas ancestro están marcadas visibles y ninguna está borrada. Un documento está en la rama visible cuando está en la raíz o su carpeta está en la rama visible.
> - **Equipo**: un usuario autenticado sin `clientId` y con un rol distinto de `Cliente`; la misma regla de `ticket.controller.ts:94`. **Usuario cliente**: el resto.
> - **Gestor**: en el árbol de un proyecto, quien cumple `FilePermissionsService.canManageProjectDocument` (responsable del proyecto, Owner o Project Manager); en el árbol de un cliente, cualquier miembro del equipo de la organización del cliente. Son las mismas reglas que hoy aplican a los documentos de cada lugar.
> - **Rutas de carpetas**: las rutas nuevas de esta spec para crear, renombrar, mover, mostrar, ocultar y borrar carpetas, mover un documento de carpeta y listar el árbol completo del equipo.
>
> Fuera de esta spec: que el cliente cree carpetas (S3), notificaciones al mostrar una carpeta, y cerrar las rutas de archivos que ya existen (`files/:id`, `files/:id/download`, `files/:id/raw`, `documents/:fileId/download`, `projects/:projectId/files`, `clients/:clientId/documents`), que quedan para la tarea del gap de la API (S8).
<!-- /sdd:informative -->

## ADDED

### DOC-R1
WHEN a manager of a project creates a folder in that project with a name and, optionally, a parent folder, the system SHALL save the folder in that project's tree under that parent, or at the root when no parent is given.
Source: S1, S3, S4, S7

### DOC-R2
WHEN a manager of a client creates a folder for that client with a name and, optionally, a parent folder, the system SHALL save the folder in that client's tree under that parent, or at the root when no parent is given.
Source: S1, S3, S4, S6

### DOC-R3
WHEN a folder is created, the system SHALL save it as not visible to the client.
Source: proposed

### DOC-R4
IF a client user calls any folder route, THEN the system SHALL reject the request with HTTP 403 and the message "Las carpetas las gestiona solo el equipo", and leave every folder and document unchanged.
Source: S3, S8

### DOC-R5
IF a team member who is not a manager of the project calls a folder route that changes that project's tree, THEN the system SHALL reject the request with HTTP 403 and leave the tree unchanged.
Source: proposed

### DOC-R6
IF the project, client, folder or document named in a folder route belongs to an organization other than the user's, THEN the system SHALL respond HTTP 404 and change nothing.
Source: proposed

### DOC-R7
IF a request places a folder or a document inside a folder of a different tree, THEN the system SHALL reject it with HTTP 400, the code `FOLDER_OTHER_TREE` and the message "La carpeta no pertenece a este proyecto o cliente".
Source: proposed

### DOC-R8
IF a folder name, trimmed and compared without case, already exists among the non-deleted folders that share its parent in the same tree, THEN the system SHALL reject the create or rename with HTTP 409, the code `FOLDER_NAME_TAKEN` and the message "Ya existe una carpeta con ese nombre en este lugar".
Source: proposed

### DOC-R9
IF a folder name is empty after trimming or longer than 120 characters, THEN the system SHALL reject the create or rename with HTTP 400.
Source: proposed

### DOC-R10
IF creating or moving a folder would leave any folder deeper than level 5, THEN the system SHALL reject it with HTTP 400, the code `FOLDER_TOO_DEEP` and the message "Se permiten hasta 5 niveles de carpetas".
Source: proposed

### DOC-R11
WHEN a manager renames a folder, the system SHALL save the new name and keep the folder's parent, visibility mark and contents.
Source: proposed

### DOC-R12
WHEN a manager moves a folder to another folder of the same tree or to the root, the system SHALL save the new parent and keep every subfolder and document inside the moved folder.
Source: S4

### DOC-R13
IF a manager moves a folder into itself or into one of its descendants, THEN the system SHALL reject it with HTTP 400, the code `FOLDER_CYCLE` and the message "No es posible mover una carpeta dentro de sí misma".
Source: proposed

### DOC-R14
WHEN a manager uploads a document to a project or a client and names a folder of that same tree, the system SHALL save the document inside that folder.
Source: S1, S6, S7

### DOC-R15
WHEN a manager moves a document to a folder of the same tree or to the root, the system SHALL save that folder as the document's folder.
Source: S1

### DOC-R16
The system SHALL place every document that has no folder, including every document that existed before this change, at the root of its tree.
Source: proposed

### DOC-R17
WHEN a manager marks a folder visible or hidden, the system SHALL change the mark of that folder only and leave the marks of its subfolders and documents as they were.
Source: S3

### DOC-R18
WHEN a team member lists the tree of a project or a client, the system SHALL return every non-deleted folder of that tree with its id, name, parent and visibility mark, and every non-deleted document of that tree with its folder, without task, chat or comment attachments and without a row limit.
Source: S2

### DOC-R19
WHILE a folder or any of its ancestor folders is hidden, the system SHALL omit that folder, its subfolders and the documents inside them from every portal document listing, including documents marked visible.
Source: S5

### DOC-R20
WHEN a client user lists through the portal the documents of one of their projects or their own client documents, the system SHALL return the folders of the visible branch with their parent and each listed document with its folder.
Source: S2, S3

### DOC-R21
IF a client user requests through the portal the download of a document whose folder is hidden or has a hidden ancestor, THEN the system SHALL reject it with HTTP 403 and the code `NOT_VISIBLE`, the same response as for a document not marked visible.
Source: S5, S8

### DOC-R22
WHILE a document is not marked visible, the system SHALL omit it from portal listings even when its folder and every ancestor folder are visible.
Source: proposed

### DOC-R23
WHEN a manager deletes a folder that has no non-deleted subfolder and no non-deleted document, the system SHALL mark the folder deleted and stop returning it in every listing.
Source: proposed

### DOC-R24
IF a manager deletes a folder that still has a non-deleted subfolder or document, THEN the system SHALL reject it with HTTP 409, the code `FOLDER_NOT_EMPTY` and the message "La carpeta tiene contenido. Mové o borrá lo que tiene adentro antes de borrarla.", and leave the folder and its contents unchanged.
Source: proposed

### DOC-R25
WHEN a client user lists through the portal the documents of one of their projects, the system SHALL keep returning the documents marked visible that have no folder.
Source: proposed
Kind: preserve

### DOC-R26
IF a client user requests through the portal the download of a document not marked visible, THEN the system SHALL keep rejecting it with HTTP 403 and the code `NOT_VISIBLE`.
Source: proposed
Kind: preserve

### DOC-R27
WHEN a manager uploads a document to a project without naming a folder, the system SHALL keep saving it as a document of that project with the category `DOCUMENT`.
Source: proposed
Kind: preserve

### DOC-R28
WHEN a client user lists through the portal their own client documents, the system SHALL keep returning the documents marked visible that have no folder.
Source: proposed
Kind: preserve

## MODIFIED

## REMOVED
