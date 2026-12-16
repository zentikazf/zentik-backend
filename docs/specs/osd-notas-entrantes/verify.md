# Verify: osd-notas-entrantes

<!-- Written by sdd.mjs evidence. /cto-flow:verify fills ## Verdict. Never edit the matrix by hand. -->

Code-fingerprint: ad3b37146a78e9a111bc66172ba890ee3ebe245f426f9e478c7a40aa601876ec
HEAD: 08ebc745a4df9c92466fb52b5d95a0bbd8d59ffb
Base-SHA: 9d51f0d923f3499052faa07edea1a1326b73ea24
Spec-commit: 20a0328b2157f28d6cbdaaef577c7cc14fbacbe5
Generated: 2026-12-16T17:37:38.512Z

| ID | S# | tests | result @08ebc74 vs base 9d51f0d | file:line | Status |
|---|---|---|---|---|---|
| OSDN-R1 | S8 | SyncDispatcherService osd-notas-entrantes — importacion de notas internas en el tick [OSDN-R1] con ONNIX_NOTES_IMPORT_ENABLED apagado el tick drena y no importa nada; SyncDispatcherService osd-notas-entrantes — importacion de notas internas en el tick [OSDN-R1] con el sync apagado no importa aunque el interruptor de notas este prendido | HEAD 2/2 pass; base 2/2 pass | src/modules/sync/sync-dispatcher.service.spec.ts:988 | Not Met: tagged tests already pass at base_sha, so they do not prove the change |
| OSDN-R2 | S2, S6 | SyncDispatcherService osd-notas-entrantes — importacion de notas internas en el tick [OSDN-R2] con el interruptor prendido, el tick importa una vez, despues de drenar; SyncDispatcherService osd-notas-entrantes — importacion de notas internas en el tick [OSDN-R2] el drain-on-enqueue y los eventos de ticket no importan: solo el ciclo de 20 minutos; OsdNotesImportService que tickets se leen [OSDN-R2] pide los comentarios de cada ticket vinculado a OSD de las orgs de ONNIX_SYNC_ORG_IDS que no esta resuelto ni cerrado; OsdNotesImportService que tickets se leen [OSDN-R2] un ticket sin TICKET_CREATED sincronizado no tiene code de OSD: no se le pide nada | HEAD 4/4 pass; base 1/4 pass | src/modules/sync/osd-notes-import.service.spec.ts:87 | Unverified: mutation not configured |
| OSDN-R3 | S6 | OsdNotesImportService que tickets se leen [OSDN-R3] incluye los resueltos o cerrados hace menos de 7 dias; OsdNotesImportService que tickets se leen [OSDN-R3] incluye un ticket que se volvio a resolver o cerrar hace menos de 7 dias, aunque su resolvedAt sea de la primera resolucion | HEAD 2/2 pass; base 0/2 pass | src/modules/sync/osd-notes-import.service.spec.ts:128 | Unverified: mutation not configured |
| OSDN-R4 | S6 | OsdNotesImportService que tickets se leen [OSDN-R4] los resueltos o cerrados hace 7 dias o mas quedan fuera: el corte es estricto y no hay otra condicion | HEAD 1/1 pass; base 0/1 pass | src/modules/sync/osd-notes-import.service.spec.ts:153 | Unverified: mutation not configured |
| OSDN-R5 | S1, S3, S4 | OsdNotesImportService que notas se importan [OSDN-R5] una nota interna nueva entra como COMMENT_ADDED de SYSTEM, sin usuario, con id, autor, texto y la fecha de OSD en hora de Paraguay; OsdNotesImportService que notas se importan [OSDN-R5] sin fecha de OSD o con una ilegible, usa la hora de la importacion; business-time — fecha y hora de OSD leída en hora de Paraguay (osd-notas-entrantes, OSDN-R5) [OSDN-R5] sin zona, es hora de Paraguay: 10:30 de diciembre (UTC−3) son las 13:30Z; business-time — fecha y hora de OSD leída en hora de Paraguay (osd-notas-entrantes, OSDN-R5) [OSDN-R5] acepta segundos fraccionarios sin zona; business-time — fecha y hora de OSD leída en hora de Paraguay (osd-notas-entrantes, OSDN-R5) [OSDN-R5] con zona explícita la respeta, con o sin microsegundos | HEAD 5/5 pass; base 0/5 pass | src/common/utils/business-time.spec.ts:190 | Unverified: mutation not configured |
| OSDN-R6 | S3 | OsdNotesImportService que notas se importan [OSDN-R6] un comentario publico (is_internal: false) no se importa | HEAD 1/1 pass; base 0/1 pass | src/modules/sync/osd-notes-import.service.spec.ts:212 | Unverified: mutation not configured |
| OSDN-R7 | S4 | OsdNotesImportService que notas se importan [OSDN-R7] la misma nota no se duplica: el insert saltea lo que ya esta y lo cuenta como duplicado | HEAD 1/1 pass; base 0/1 pass | src/modules/sync/osd-notes-import.service.spec.ts:224 | Unverified: mutation not configured |
| OSDN-R8 | S7 | OsdNotesImportService que notas se importan [OSDN-R8] las notas viejas tambien entran, con su fecha original; business-time — fecha y hora de OSD leída en hora de Paraguay (osd-notas-entrantes, OSDN-R5) [OSDN-R8] una fecha vieja usa la hora que regía entonces: invierno de 2023 era UTC−4; business-time — fecha y hora de OSD leída en hora de Paraguay (osd-notas-entrantes, OSDN-R5) [OSDN-R8] justo después del último cambio de horario (24/03/2024, vuelta a UTC−4) no se corre una hora | HEAD 3/3 pass; base 0/3 pass | src/common/utils/business-time.spec.ts:204 | Unverified: mutation not configured |
| OSDN-R9 | proposed | OsdNotesImportService que notas se importan [OSDN-R9] una nota cuyo id de OSD ya reclamo una fila COMMENT_ADDED sincronizada es de Zentik: no se importa; OsdNotesImportService que notas se importan [OSDN-R9] lee OSD antes que los reclamos: una nota que Zentik posteo durante la lectura ya figura como reclamada; OsdNotesImportService que notas se importan [OSDN-R9] con una fila COMMENT_ADDED pendiente o en vuelo el ticket se deja para el proximo ciclo | HEAD 3/3 pass; base 0/3 pass | src/modules/sync/osd-notes-import.service.spec.ts:242 | Unverified: mutation not configured |
| OSDN-R10 | proposed | OsdNotesImportService que notas se importan [OSDN-R10] con filas sin ancla, una nota igual a su snapshot sin el prefijo "[Nombre] " es de Zentik: no se importa; OsdNotesImportService que notas se importan [OSDN-R10] sin filas sin ancla no se comparan textos: una nota igual a una vieja se importa | HEAD 2/2 pass; base 0/2 pass | src/modules/sync/osd-notes-import.service.spec.ts:269 | Unverified: mutation not configured |
| OSDN-R11 | proposed | OsdNotesImportService que notas se importan [OSDN-R11] [OSDN-R12] importar no encola nada a OSD ni toca el ticket | HEAD 1/1 pass; base 0/1 pass | src/modules/sync/osd-notes-import.service.spec.ts:301 | Unverified: mutation not configured |
| OSDN-R12 | S3, S4 | OsdNotesImportService que notas se importan [OSDN-R11] [OSDN-R12] importar no encola nada a OSD ni toca el ticket | HEAD 1/1 pass; base 0/1 pass | src/modules/sync/osd-notes-import.service.spec.ts:301 | Unverified: mutation not configured |
| OSDN-R13 | S4 | Timeline del ticket — notas importadas de OSD [OSDN-R13] a un usuario cliente no le llegan las notas importadas de OSD; Timeline del ticket — notas importadas de OSD [OSDN-R13] un usuario con el rol Cliente y sin clientId tampoco recibe las notas importadas; Timeline del ticket — notas importadas de OSD [OSDN-R13] el endpoint pasa el usuario autenticado al servicio | HEAD 3/3 pass; base 0/3 pass | src/modules/ticket/ticket-timeline.spec.ts:44 | Unverified: mutation not configured |
| OSDN-R14 | S4 | Timeline del ticket — notas importadas de OSD [OSDN-R14] un usuario del equipo recibe todos los eventos, notas importadas incluidas, del mas nuevo al mas viejo | HEAD 1/1 pass; base 1/1 pass | src/modules/ticket/ticket-timeline.spec.ts:56 | Not Met: tagged tests already pass at base_sha, so they do not prove the change |
| OSDN-R15 | proposed | SyncDispatcherService osd-notas-entrantes — importacion de notas internas en el tick [OSDN-R15] si la importacion falla, el tick termina igual y lo deja en el log; OsdNotesImportService fallas y log [OSDN-R15] si OSD falla para un ticket, loggea el ticket y el error sin textos y sigue con el siguiente; OsdNotesImportService fallas y log [OSDN-R15] un error de la DB al escribir tampoco corta el ciclo ni loggea el texto | HEAD 3/3 pass; base 0/3 pass | src/modules/sync/osd-notes-import.service.spec.ts:316 | Unverified: mutation not configured |
| OSDN-R16 | proposed | OnnixClientService — contrato de comentarios (#51) listComments — paginacion (FIX 10 → OSDN-R16: se leen todas las paginas) [OSDN-R16] con `links.next` pide la pagina siguiente y devuelve los comentarios de todas; OnnixClientService — contrato de comentarios (#51) listComments — paginacion (FIX 10 → OSDN-R16: se leen todas las paginas) [OSDN-R16] con `meta.last_page` 3 lee las paginas 2 y 3 aunque no venga `links`; OnnixClientService — contrato de comentarios (#51) listComments — paginacion (FIX 10 → OSDN-R16: se leen todas las paginas) [OSDN-R16] con solo `meta.total` mayor a lo recibido, sigue hasta que una pagina venga vacia; OnnixClientService — contrato de comentarios (#51) listComments — paginacion (FIX 10 → OSDN-R16: se leen todas las paginas) [OSDN-R16] la pagina siguiente se pide al host de OSD configurado, nunca a la URL que trae `links.next`; OnnixClientService — contrato de comentarios (#51) listComments — paginacion (FIX 10 → OSDN-R16: se leen todas las paginas) [OSDN-R16] con `complete` (la importacion) nunca devuelve una vista parcial: al tope de 20 paginas rechaza y avisa sin incluir los comentarios; OnnixClientService — contrato de comentarios (#51) listComments — paginacion (FIX 10 → OSDN-R16: se leen todas las paginas) [OSDN-R16] con `complete` y menos paginas que el tope, devuelve todos los comentarios; OnnixClientService — contrato de comentarios (#51) listComments — paginacion (FIX 10 → OSDN-R16: se leen todas las paginas) [OSDN-R16] si falla una pagina intermedia -> OnnixUpstreamError: nunca una vista parcial; OsdNotesImportService que tickets se leen [OSDN-R16] pide la lista completa de comentarios: si OSD tiene mas paginas que el tope, el ticket falla en vez de decidir con una parte | HEAD 8/8 pass; base 0/8 pass | src/modules/sync/onnix-client.service.spec.ts:231 | Unverified: mutation not configured |

## Removed-ID tests
- none

## Orphan tags
- PortalService — carpetas de documentos en el portal [DOC-R19] el listado de documentos del proyecto omite lo que está en una carpeta oculta o bajo una oculta, aunque el documento esté visible
- PortalService — carpetas de documentos en el portal [DOC-R19] el listado de documentos del cliente omite lo que está en una carpeta oculta o bajo una oculta, aunque el documento esté visible
- PortalService — carpetas de documentos en el portal [DOC-R16] un documento sin carpeta, como los que existían antes de las carpetas, se lista en la raíz aunque haya carpetas ocultas
- PortalService — carpetas de documentos en el portal [DOC-R19] un listado sin documentos en carpetas no consulta las carpetas
- PortalService — carpetas de documentos en el portal [DOC-R20] devuelve las carpetas de la rama visible de un proyecto del cliente con su padre
- PortalService — carpetas de documentos en el portal [DOC-R20] las carpetas de un proyecto de otro cliente responden 404 PROJECT_NOT_FOUND sin leer carpetas
- PortalService — carpetas de documentos en el portal [DOC-R20] devuelve las carpetas de la rama visible del cliente del usuario con su padre
- PortalService — carpetas de documentos en el portal [DOC-R20] cada documento listado trae su carpeta, que es una de las carpetas listadas
- PortalService — carpetas de documentos en el portal [DOC-R22] un documento no marcado visible no aparece aunque su carpeta y sus ancestros estén visibles
- PortalService — carpetas de documentos en el portal [DOC-R21] la descarga de un documento de proyecto bajo una carpeta oculta responde 403 NOT_VISIBLE y no entrega el archivo
- PortalService — carpetas de documentos en el portal [DOC-R21] la descarga de un documento de proyecto en una carpeta oculta o borrada responde 403 NOT_VISIBLE
- PortalService — carpetas de documentos en el portal [DOC-R21] la descarga de un documento del cliente bajo una carpeta oculta responde 403 NOT_VISIBLE y no entrega el archivo
- PortalService — carpetas de documentos en el portal [DOC-R21] un documento en la rama visible se sigue descargando: registra la descarga y redirige a la URL firmada
- PortalService — carpetas de documentos en el portal [DOC-R21] la descarga de un documento en la raíz no consulta carpetas
- PortalService — carpetas de documentos en el portal [DOC-R21] un documento de otro cliente sigue respondiendo 403 FORBIDDEN antes de mirar carpetas
- NotificationListener — ticket.updated status label [TKWAIT-R1] a ticket moved to WAITING_CLIENT notifies "Esperando al cliente"
- NotificationListener — ticket.updated after a close for inactivity [TKWAIT-R9] the generic status notice skips the users that already got the close notice
- NotificationListener — ticket.updated after a close for inactivity [TKWAIT-R9] preserve: a staff cancel still notifies the client owner and the assignee
- Subir un documento a una carpeta (DOC-R14) [DOC-R14] un gestor sube un documento a una carpeta del proyecto y queda guardado en esa carpeta
- Subir un documento a una carpeta (DOC-R14) [DOC-R14] un gestor sube un documento a una carpeta del cliente y queda guardado en esa carpeta
- Subir un documento a una carpeta (DOC-R14) [DOC-R14] sin folderId no consulta carpetas y el documento queda en la raíz, en el proyecto y en el cliente
- Subir un documento a una carpeta (DOC-R14) [DOC-R7] una carpeta del árbol de un cliente al subir al proyecto → 400 FOLDER_OTHER_TREE y no sube nada
- Subir un documento a una carpeta (DOC-R14) [DOC-R7] una carpeta de otro proyecto al subir al proyecto → 400 FOLDER_OTHER_TREE y no sube nada
- Subir un documento a una carpeta (DOC-R14) [DOC-R7] una carpeta de un proyecto al subir al cliente → 400 FOLDER_OTHER_TREE y no sube nada
- Subir un documento a una carpeta (DOC-R14) [DOC-R14] una carpeta inexistente, borrada o de otra organización → 404 FOLDER_NOT_FOUND y no sube nada
- Subir un documento a una carpeta (DOC-R14) [DOC-R14] un folderId vacío o repetido en la query → 400 sin consultar carpetas ni subir nada
- Subir un documento a una carpeta (DOC-R14) [DOC-R14] un proyecto de otra organización con folderId → 404 PROJECT_NOT_FOUND y no sube nada
- Subir un documento a una carpeta (DOC-R14) [DOC-R14] quien no gestiona el proyecto recibe el 403 de siempre antes de mirar la carpeta
- TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R7] before business day 2 starts the job claims nothing and sends nothing
- TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R7] when business day 2 starts the job claims reminder 1 and sends it to each client recipient
- TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R7] when business day 4 starts the job claims and sends reminder 2
- TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R14] after downtime from day 0 to day 4 the job sends one reminder only
- TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R14] a reminder already sent is not sent again on the next run
- TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R15] a lost reminder claim sends nothing
- TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R7] a holiday inside the wait moves the reminder day
- TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R13] a ticket that entered the wait again counts its days from the new entry
- TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R7] the job loads each organization calendar once per run
- TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R8] when business day 5 starts the job claims the ticket and closes it for client inactivity
- TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R18] the inactivity close runs the closeTicket steps as SYSTEM and emits ticket.closed and ticket.updated
- TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R18] a non-support ticket closed for inactivity queues nothing for Onnix
- TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R9] the inactivity close sends each client recipient the close notice, and the generic notice skips them
- TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R15] a lost close claim writes nothing else, emits nothing and sends nothing
- TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R15] one failing ticket does not stop the run for the others
- TicketWaitingCronService — reminders and inactivity close (TKWAIT) [TKWAIT-R8] preserve: closeTicket (staff) keeps every effect after the close core is shared
- MessageService.create — client reply on a waiting ticket (TKWAIT) [TKWAIT-R6] a client message on a WAITING_CLIENT ticket claims it back to IN_PROGRESS before the message is saved
- MessageService.create — client reply on a waiting ticket (TKWAIT) [TKWAIT-R6] a message from the client account owner on a WAITING_CLIENT ticket also claims it back to IN_PROGRESS
- MessageService.create — client reply on a waiting ticket (TKWAIT) [TKWAIT-R18] the status change of a client reply writes a SYSTEM STATUS_CHANGE event and emits ticket.updated after commit
- MessageService.create — client reply on a waiting ticket (TKWAIT) [TKWAIT-R17] the client reply queues STATUS_CHANGED for Onnix in the same transaction, then the comment
- MessageService.create — client reply on a waiting ticket (TKWAIT) [TKWAIT-R6] a waiting ticket outside the Onnix scope also leaves the wait, with no outbox row
- MessageService.create — client reply on a waiting ticket (TKWAIT) [TKWAIT-R15] if the claim loses and the ticket is now CLOSED, the message is rejected and nothing is written
- MessageService.create — client reply on a waiting ticket (TKWAIT) [TKWAIT-R15] if the claim loses because staff already moved the ticket, the message is saved with no status change
- MessageService.create — client reply on a waiting ticket (TKWAIT) [TKWAIT-R10] a client message on a ticket closed for client inactivity is rejected as read-only
- DocumentFolderController — rutas de carpetas [DOC-R4] un usuario cliente recibe 403 en todas las rutas de carpetas [DOC-R4] GET    /projects/:projectId/document-folders → 403 "Las carpetas las gestiona solo el equipo", sin consultar ni escribir
- DocumentFolderController — rutas de carpetas [DOC-R4] un usuario cliente recibe 403 en todas las rutas de carpetas [DOC-R4] POST   /projects/:projectId/document-folders → 403 "Las carpetas las gestiona solo el equipo", sin consultar ni escribir
- DocumentFolderController — rutas de carpetas [DOC-R4] un usuario cliente recibe 403 en todas las rutas de carpetas [DOC-R4] GET    /clients/:clientId/document-folders → 403 "Las carpetas las gestiona solo el equipo", sin consultar ni escribir
- DocumentFolderController — rutas de carpetas [DOC-R4] un usuario cliente recibe 403 en todas las rutas de carpetas [DOC-R4] POST   /clients/:clientId/document-folders → 403 "Las carpetas las gestiona solo el equipo", sin consultar ni escribir
- DocumentFolderController — rutas de carpetas [DOC-R4] un usuario cliente recibe 403 en todas las rutas de carpetas [DOC-R4] PATCH  /document-folders/:folderId → 403 "Las carpetas las gestiona solo el equipo", sin consultar ni escribir
- DocumentFolderController — rutas de carpetas [DOC-R4] un usuario cliente recibe 403 en todas las rutas de carpetas [DOC-R4] DELETE /document-folders/:folderId → 403 "Las carpetas las gestiona solo el equipo", sin consultar ni escribir
- DocumentFolderController — rutas de carpetas [DOC-R4] un usuario cliente recibe 403 en todas las rutas de carpetas [DOC-R4] GET    /projects/:projectId/document-tree → 403 "Las carpetas las gestiona solo el equipo", sin consultar ni escribir
- DocumentFolderController — rutas de carpetas [DOC-R4] un usuario cliente recibe 403 en todas las rutas de carpetas [DOC-R4] GET    /clients/:clientId/document-tree → 403 "Las carpetas las gestiona solo el equipo", sin consultar ni escribir
- DocumentFolderController — rutas de carpetas [DOC-R4] un usuario cliente recibe 403 en todas las rutas de carpetas [DOC-R4] PATCH  /documents/:fileId/folder → 403 "Las carpetas las gestiona solo el equipo", sin consultar ni escribir
- DocumentFolderController — rutas de carpetas [DOC-R4] un usuario cliente recibe 403 en todas las rutas de carpetas [DOC-R4] también un usuario con rol Cliente sin clientId, o sin rol en la organización
- DocumentFolderController — rutas de carpetas [DOC-R6] un proyecto, cliente o carpeta de otra organización responde 404 [DOC-R6] GET    /projects/:projectId/document-folders → 404 y no cambia nada
- DocumentFolderController — rutas de carpetas [DOC-R6] un proyecto, cliente o carpeta de otra organización responde 404 [DOC-R6] POST   /projects/:projectId/document-folders → 404 y no cambia nada
- DocumentFolderController — rutas de carpetas [DOC-R6] un proyecto, cliente o carpeta de otra organización responde 404 [DOC-R6] GET    /clients/:clientId/document-folders → 404 y no cambia nada
- DocumentFolderController — rutas de carpetas [DOC-R6] un proyecto, cliente o carpeta de otra organización responde 404 [DOC-R6] POST   /clients/:clientId/document-folders → 404 y no cambia nada
- DocumentFolderController — rutas de carpetas [DOC-R6] un proyecto, cliente o carpeta de otra organización responde 404 [DOC-R6] PATCH  /document-folders/:folderId → 404 y no cambia nada
- DocumentFolderController — rutas de carpetas [DOC-R6] un proyecto, cliente o carpeta de otra organización responde 404 [DOC-R6] DELETE /document-folders/:folderId → 404 y no cambia nada
- DocumentFolderController — rutas de carpetas [DOC-R6] un proyecto, cliente o carpeta de otra organización responde 404 [DOC-R6] GET    /projects/:projectId/document-tree → 404 y no cambia nada
- DocumentFolderController — rutas de carpetas [DOC-R6] un proyecto, cliente o carpeta de otra organización responde 404 [DOC-R6] GET    /clients/:clientId/document-tree → 404 y no cambia nada
- DocumentFolderController — rutas de carpetas [DOC-R6] un proyecto, cliente o carpeta de otra organización responde 404 [DOC-R6] PATCH  /documents/:fileId/folder → 404 y no cambia nada
- DocumentFolderController — rutas de carpetas [DOC-R6] un proyecto, cliente o carpeta de otra organización responde 404 [DOC-R6] la búsqueda filtra por la organización del usuario
- DocumentFolderController — rutas de carpetas [DOC-R5] un miembro del equipo que no gestiona el proyecto no cambia su árbol [DOC-R5] POST /projects/:projectId/document-folders → 403 y no crea
- DocumentFolderController — rutas de carpetas [DOC-R5] un miembro del equipo que no gestiona el proyecto no cambia su árbol [DOC-R5] PATCH /document-folders/:folderId de un proyecto → 403 y no cambia
- DocumentFolderController — rutas de carpetas [DOC-R5] un miembro del equipo que no gestiona el proyecto no cambia su árbol [DOC-R5] DELETE /document-folders/:folderId de un proyecto → 403 y no borra
- DocumentFolderController — rutas de carpetas [DOC-R5] un miembro del equipo que no gestiona el proyecto no cambia su árbol [DOC-R5] el mismo miembro del equipo sí lista las carpetas del proyecto (no las cambia)
- DocumentFolderController — rutas de carpetas crear carpetas [DOC-R1] un gestor del proyecto crea una carpeta en la raíz del proyecto → 201
- DocumentFolderController — rutas de carpetas crear carpetas [DOC-R1] un gestor del proyecto crea una carpeta debajo de un padre del mismo proyecto → 201
- DocumentFolderController — rutas de carpetas crear carpetas [DOC-R2] cualquier miembro del equipo crea una carpeta en el árbol de un cliente de su org → 201
- DocumentFolderController — rutas de carpetas crear carpetas [DOC-R9] un nombre vacío después del trim o de más de 120 caracteres → 400
- DocumentFolderController — rutas de carpetas cambiar y borrar carpetas [DOC-R12] PATCH con parentId null mueve la carpeta a la raíz
- DocumentFolderController — rutas de carpetas cambiar y borrar carpetas [DOC-R17] PATCH clientVisible cambia solo la marca de la carpeta
- DocumentFolderController — rutas de carpetas cambiar y borrar carpetas [DOC-R9] PATCH con name null se rechaza con 400
- DocumentFolderController — rutas de carpetas cambiar y borrar carpetas [DOC-R23] DELETE de una carpeta vacía la marca borrada → 200
- DocumentFolderController — rutas de carpetas cambiar y borrar carpetas [DOC-R24] DELETE de una carpeta con contenido → 409 FOLDER_NOT_EMPTY con el mensaje exacto
- DocumentFolderController — rutas de carpetas documentos en el árbol (T4) [DOC-R15] PATCH /documents/:fileId/folder: un gestor mueve un documento del proyecto a una carpeta del proyecto → 200
- DocumentFolderController — rutas de carpetas documentos en el árbol (T4) [DOC-R15] PATCH /documents/:fileId/folder con folderId null lleva el documento a la raíz → 200
- DocumentFolderController — rutas de carpetas documentos en el árbol (T4) [DOC-R15] un folderId vacío, ausente o que no es texto → 400 y no mueve nada
- DocumentFolderController — rutas de carpetas documentos en el árbol (T4) [DOC-R5] un miembro del equipo que no gestiona el proyecto no mueve sus documentos → 403
- DocumentFolderController — rutas de carpetas documentos en el árbol (T4) [DOC-R7] mover un documento del proyecto a una carpeta del cliente → 400 FOLDER_OTHER_TREE y no mueve
- DocumentFolderController — rutas de carpetas documentos en el árbol (T4) [DOC-R18] GET /projects/:projectId/document-tree: cualquier miembro del equipo recibe carpetas y documentos → 200
- DocumentFolderController — rutas de carpetas documentos en el árbol (T4) [DOC-R18] GET /clients/:clientId/document-tree devuelve el árbol del cliente → 200
- ClientService.changeStatus — tickets waiting on the client (TKWAIT) [TKWAIT-R16] re-enabling a client keeps its tickets closed for client inactivity in CLOSED
- ClientService.changeStatus — tickets waiting on the client (TKWAIT) [TKWAIT-R16] disabling a client also closes its waiting tickets and ends the wait (assumption: no reminders to a disabled client)
- ClientService.changeStatus — tickets waiting on the client (TKWAIT) [TKWAIT-R16] re-enabling restores a ticket closed while waiting to WAITING_CLIENT with a fresh wait
- ClientService.changeStatus — tickets waiting on the client (TKWAIT) [TKWAIT-R17] disabling a client queues STATUS_CHANGED for Onnix for each support ticket that leaves WAITING_CLIENT
- ClientService.changeStatus — tickets waiting on the client (TKWAIT) [TKWAIT-R17] re-enabling a client queues STATUS_CHANGED for Onnix for each support ticket restored to WAITING_CLIENT
- ClientService.changeStatus — tickets waiting on the client (TKWAIT) [TKWAIT-R16] preserve: disabling and re-enabling a client handles an OPEN ticket exactly as before
- Subida de documentos sin carpeta (preserve) [DOC-R27] subir un documento al proyecto sin carpeta lo guarda como documento de ese proyecto, con categoría DOCUMENT
- Subida de documentos sin carpeta (preserve) [DOC-R27] sin título ni descripción usa el nombre original y deja la descripción vacía
- Subida de documentos sin carpeta (preserve) [DOC-R27] quien no gestiona el proyecto sigue recibiendo 403 y no se sube nada
- PortalService tickets — cierre por inactividad (esperando-cliente) [TKWAIT-R21] el listado devuelve closedByInactivity solo para CLOSED + CLIENT_INACTIVITY, sin closeReason
- PortalService tickets — cierre por inactividad (esperando-cliente) [TKWAIT-R21] el detalle devuelve closedByInactivity, sin closeReason
- DocumentFolderService — documentos en el árbol findDocumentInOrg [DOC-R6] busca el documento en la organización del usuario, sin borrados ni adjuntos
- DocumentFolderService — documentos en el árbol findDocumentInOrg [DOC-R6] un documento de otra organización, borrado, inexistente o que es un adjunto responde 404
- DocumentFolderService — documentos en el árbol moveDocument [DOC-R15] mover un documento a una carpeta de su árbol guarda esa carpeta y nada más
- DocumentFolderService — documentos en el árbol moveDocument [DOC-R15] mover un documento a la raíz (folderId null) guarda folderId null sin consultar carpetas
- DocumentFolderService — documentos en el árbol moveDocument [DOC-R15] mover un documento versionado mueve toda su cadena de versiones en una sola escritura
- DocumentFolderService — documentos en el árbol moveDocument [DOC-R15] una cadena de versiones con un ciclo (datos corruptos) termina y mueve cada fila una vez
- DocumentFolderService — documentos en el árbol moveDocument [DOC-R7] mover un documento a una carpeta de otro árbol se rechaza con 400 FOLDER_OTHER_TREE y no escribe
- DocumentFolderService — documentos en el árbol moveDocument [DOC-R15] una carpeta destino inexistente, borrada o de otra organización responde 404 y no escribe
- DocumentFolderService — documentos en el árbol FileService.createVersion [DOC-R15] una versión nueva hereda la carpeta del documento, como hereda su visibilidad
- DocumentFolderService — documentos en el árbol listTree [DOC-R18] devuelve las carpetas y los documentos no borrados del árbol del proyecto, sin adjuntos ni límite de filas
- DocumentFolderService — documentos en el árbol listTree [DOC-R18] en el árbol de un cliente filtra por el cliente, sin adjuntos ni límite de filas
- DocumentFolderService — documentos en el árbol listTree [DOC-R16] un documento sin carpeta, como los que existían antes de las carpetas, sale en la raíz del árbol del equipo
- DocumentFolderService — documentos en el árbol listTree [DOC-R18] cada documento trae su carpeta
- DashboardService — días de Paraguay (#77 R3.1) desglose de tickets [TKWAIT-R22] los tickets en espera se cuentan en byStatus.WAITING_CLIENT y en el total de su categoría
- PortalService — documentos del portal sin carpeta (preserve) [DOC-R25] el listado de documentos de un proyecto sigue devolviendo los documentos visibles sin carpeta
- PortalService — documentos del portal sin carpeta (preserve) [DOC-R28] el listado de documentos del cliente sigue devolviendo los documentos visibles sin carpeta
- PortalService — documentos del portal sin carpeta (preserve) [DOC-R26] la descarga de un documento de proyecto no marcado visible sigue respondiendo 403 NOT_VISIBLE
- PortalService — documentos del portal sin carpeta (preserve) [DOC-R26] la descarga de un documento del cliente no marcado visible sigue respondiendo 403 NOT_VISIBLE
- TicketService — waiting on the client (TKWAIT) [TKWAIT-R1] [TKWAIT-R13] staff moves a OPEN ticket to WAITING_CLIENT: saves the status and starts a fresh wait
- TicketService — waiting on the client (TKWAIT) [TKWAIT-R1] [TKWAIT-R13] staff moves a IN_PROGRESS ticket to WAITING_CLIENT: saves the status and starts a fresh wait
- TicketService — waiting on the client (TKWAIT) [TKWAIT-R2] WAITING_CLIENT requested from RESOLVED is rejected with the forbidden-transition error
- TicketService — waiting on the client (TKWAIT) [TKWAIT-R2] WAITING_CLIENT requested from CLOSED is rejected with the forbidden-transition error
- TicketService — waiting on the client (TKWAIT) [TKWAIT-R3] OPEN -> WAITING_CLIENT records the first response only when there is none
- TicketService — waiting on the client (TKWAIT) [TKWAIT-R17] a staff change to WAITING_CLIENT queues STATUS_CHANGED for Onnix in the same transaction
- TicketService — waiting on the client (TKWAIT) [TKWAIT-R5] leaving WAITING_CLIENT for IN_PROGRESS moves the resolution deadline later by the business minutes waited
- TicketService — waiting on the client (TKWAIT) [TKWAIT-R5] leaving WAITING_CLIENT for RESOLVED moves the resolution deadline later by the business minutes waited
- TicketService — waiting on the client (TKWAIT) [TKWAIT-R5] the organization's holidays do not count as time waited
- TicketService — waiting on the client (TKWAIT) [TKWAIT-R5] a wait with no business minutes leaves the resolution deadline as it was
- TicketService — waiting on the client (TKWAIT) [TKWAIT-R5] cancelling a waiting ticket also ends the wait and moves the deadline
- TicketService — waiting on the client (TKWAIT) [TKWAIT-R5] a kanban move to DONE resolves a waiting ticket and moves its deadline
- TicketService — waiting on the client (TKWAIT) [TKWAIT-R17] a kanban move out of WAITING_CLIENT queues STATUS_CHANGED for Onnix in the same transaction
- TicketService — waiting on the client (TKWAIT) [TKWAIT-R17] a kanban move out of WAITING_CLIENT of a ticket outside the Onnix scope queues nothing
- TicketService — waiting on the client (TKWAIT) [TKWAIT-R1] reordering a waiting ticket's card in the In progress column keeps the wait
- PATCH /tickets/:ticketId body (TKWAIT) [TKWAIT-R1] accepts WAITING_CLIENT as the new status
- TicketService.getTicketsSummary — consultas del resumen de Soporte (BC3) [TKWAIT-R11] reads closeReason, so a ticket closed for client inactivity is left out of the SLA counts and counted in closedByInactivity
- NotificationEmailService — ticket status badge [TKWAIT-R1] a chat reply on a waiting ticket shows the status "Esperando al cliente"
- NotificationEmailService — waiting-on-the-client notices (TKWAIT) [TKWAIT-R7] the reminder email reaches a client recipient with its title and the closing date, ignoring preferences
- NotificationEmailService — waiting-on-the-client notices (TKWAIT) [TKWAIT-R9] the close email reads "Si todavía necesitás ayuda, abrí un nuevo ticket desde el portal."
- NotificationEmailService — waiting-on-the-client notices (TKWAIT) [TKWAIT-R7] a staff member of the chat is not a client recipient: no email
- NotificationEmailService — waiting-on-the-client notices (TKWAIT) [TKWAIT-R7] the in-app copy of a waiting notice sends no second email
- NotificationEmailService — waiting-on-the-client notices (TKWAIT) [TKWAIT-R7] preserve: any other status notice still emails a client who opted in
- OnnixMappingService resolveStatusSlug — R21 [TKWAIT-R17] maps WAITING_CLIENT to en_proceso until Onnix has a waiting status
- DocumentFolderService create [DOC-R1] guarda la carpeta en la raíz del árbol del proyecto cuando no hay padre
- DocumentFolderService create [DOC-R1] guarda la carpeta debajo del padre indicado, en el árbol del proyecto
- DocumentFolderService create [DOC-R2] guarda la carpeta en el árbol del cliente, en la raíz o debajo del padre
- DocumentFolderService create [DOC-R3] la carpeta nace oculta para el cliente
- DocumentFolderService create [DOC-R6] un padre de otra organización (o inexistente) responde 404 y no crea nada
- DocumentFolderService create [DOC-R7] un padre de otro árbol de la misma organización se rechaza con 400 FOLDER_OTHER_TREE
- DocumentFolderService create [DOC-R8] un nombre repetido entre hermanas (sin espacios ni mayúsculas) se rechaza con 409
- DocumentFolderService create [DOC-R8] el mismo nombre en otro lugar del árbol sí se acepta
- DocumentFolderService create [DOC-R9] un nombre vacío después del trim se rechaza con 400 y no consulta ni escribe
- DocumentFolderService create [DOC-R9] un nombre de más de 120 caracteres se rechaza con 400; 120 justos se aceptan
- DocumentFolderService create [DOC-R10] crear debajo de una carpeta de nivel 5 se rechaza con 400 FOLDER_TOO_DEEP
- DocumentFolderService create [DOC-R10] crear debajo de una carpeta de nivel 4 (queda en nivel 5) se acepta
- DocumentFolderService update [DOC-R11] renombrar guarda solo el nombre nuevo: no toca padre, visibilidad ni contenido
- DocumentFolderService update [DOC-R8] renombrar a un nombre que ya tiene una hermana se rechaza con 409
- DocumentFolderService update [DOC-R8] renombrar cambiando solo mayúsculas de su propio nombre se acepta
- DocumentFolderService update [DOC-R8] mover a un lugar donde una hermana ya tiene ese nombre se rechaza con 409
- DocumentFolderService update [DOC-R9] renombrar a un nombre vacío o de más de 120 caracteres se rechaza con 400
- DocumentFolderService update [DOC-R12] mover a otra carpeta del árbol guarda solo el padre nuevo y no toca el contenido
- DocumentFolderService update [DOC-R12] mover a la raíz (parentId null) guarda parentId null
- DocumentFolderService update [DOC-R7] mover dentro de una carpeta de otro árbol se rechaza con 400 FOLDER_OTHER_TREE
- DocumentFolderService update [DOC-R13] mover una carpeta dentro de sí misma se rechaza con 400 FOLDER_CYCLE
- DocumentFolderService update [DOC-R13] mover una carpeta dentro de una descendiente se rechaza con 400 FOLDER_CYCLE
- DocumentFolderService update [DOC-R10] mover un subárbol de altura 2 debajo de una carpeta de nivel 4 se rechaza (quedaría en 6)
- DocumentFolderService update [DOC-R10] mover un subárbol de altura 2 debajo de una carpeta de nivel 3 se acepta (llega a 5)
- DocumentFolderService update [DOC-R17] marcar visible cambia solo la marca de esa carpeta, no la de sus hijas ni documentos
- DocumentFolderService update [DOC-R17] ocultar cambia solo la marca de esa carpeta
- DocumentFolderService softDelete [DOC-R23] borrar una carpeta vacía la marca borrada (soft delete), sin borrar la fila
- DocumentFolderService softDelete [DOC-R23] una carpeta borrada deja de salir en el listado (el listado filtra deletedAt null)
- DocumentFolderService softDelete [DOC-R24] borrar una carpeta con una subcarpeta no borrada se rechaza con 409 FOLDER_NOT_EMPTY
- DocumentFolderService softDelete [DOC-R24] borrar una carpeta con un documento no borrado se rechaza con 409 FOLDER_NOT_EMPTY
- DocumentFolderService pertenencia a la organización [DOC-R6] un proyecto de otra organización responde 404
- DocumentFolderService pertenencia a la organización [DOC-R6] un cliente de otra organización responde 404
- DocumentFolderService pertenencia a la organización [DOC-R6] una carpeta de otra organización (o borrada) responde 404 FOLDER_NOT_FOUND
- SlaCronService — waiting on the client (TKWAIT) [TKWAIT-R4] a WAITING_CLIENT ticket keeps its breach flags and gets no warning, even past its deadlines
- SlaCronService — waiting on the client (TKWAIT) [TKWAIT-R19] OPEN and IN_PROGRESS tickets still get their breaches and the 80% warning
- visibleFolderIds [DOC-R19] una carpeta raíz visible y sus hijas visibles están en la rama visible
- visibleFolderIds [DOC-R19] una carpeta raíz oculta esconde todo su subárbol
- visibleFolderIds [DOC-R19] una carpeta visible dentro de una carpeta oculta sigue oculta, aunque la oculta esté en el medio
- visibleFolderIds [DOC-R19] una carpeta borrada no está en la rama visible y esconde a sus hijas
- visibleFolderIds [DOC-R19] una carpeta cuyo padre no está en la lista queda fuera de la rama visible
- visibleFolderIds [DOC-R19] un ciclo entre carpetas no cuelga y deja fuera a todas las del ciclo
- visibleFolderIds [DOC-R19] una cadena muy profunda se resuelve sin desbordar la pila
- summarizeTickets — cuenta del resumen de Soporte (BC3) esperando-cliente (TKWAIT) [TKWAIT-R11] tickets closed for client inactivity are excluded from the SLA counts (with SLA, on time, breached) and reported in a separate closedByInactivity count
- summarizeTickets — cuenta del resumen de Soporte (BC3) esperando-cliente (TKWAIT) [TKWAIT-R12] tickets in WAITING_CLIENT count under byStatus.WAITING_CLIENT and as open tickets for breachedOpen
- summarizeTickets — cuenta del resumen de Soporte (BC3) esperando-cliente (TKWAIT) [TKWAIT-R20] tickets cancelled with any other close reason are counted as today
- businessMinutesBetween — minutos hábiles de una espera [TKWAIT-R5] dentro de la misma jornada: lun 10:00 → lun 12:00 = 120
- businessMinutesBetween — minutos hábiles de una espera [TKWAIT-R5] cruza noche y fin de semana: vie 16:30 → lun 09:30 = 120
- businessMinutesBetween — minutos hábiles de una espera [TKWAIT-R5] saltea el feriado: mar 16:00 → jue 09:00 con miércoles feriado = 120
- businessMinutesBetween — minutos hábiles de una espera [TKWAIT-R5] fuera de horario o rango vacío = 0
- businessMinutesBetween — minutos hábiles de una espera [TKWAIT-R5] cuenta minutos enteros: 59 segundos no suman un minuto
- businessMinutesBetween — minutos hábiles de una espera [TKWAIT-R5] es la inversa de calculateBusinessDeadline
- businessDayStart — inicio del día hábil N de la espera [TKWAIT-R7] entró lunes 10:00 → día 2 miércoles 08:30 y día 4 viernes 08:30
- businessDayStart — inicio del día hábil N de la espera [TKWAIT-R8] entró lunes 10:00 → día 5 es el lunes siguiente 08:30
- businessDayStart — inicio del día hábil N de la espera [TKWAIT-R7] el día 0 es el día calendario de Asunción, no el de UTC
- businessDayStart — inicio del día hábil N de la espera [TKWAIT-R7] saltea feriados y fines de semana
- businessDayStart — inicio del día hábil N de la espera [TKWAIT-R7] sin días hábiles configurados no cuelga: devuelve el instante de entrada

## Probes
- none configured

## Base run
- 1903 test case(s) at base

## Verdict
Verdict: FAIL
Evidence: ad3b37146a78e9a111bc66172ba890ee3ebe245f426f9e478c7a40aa601876ec
Runs: 2

Verdict: FAIL
Evidence: ad3b37146a78e9a111bc66172ba890ee3ebe245f426f9e478c7a40aa601876ec

Rows:
| ID | Matrix | Verifier | Note |
|---|---|---|---|
| OSDN-R1 | Not Met | disagree | The code meets it: the gate is at sync-dispatcher.service.ts:167, and the test at spec:988 checks that neither importAll nor listComments runs with the switch off, so it would fail if the gate were removed. It also passes at base because base never imported anything. Clearing the row needs a waiver. |
| OSDN-R2 | Unverified | agree | Tests check the org filter, the open-status clause, the code taken from the synced TICKET_CREATED row, one listComments(code, trace, {complete:true}) per linked ticket, and that only the cron runs the import, after the drain. Adequate. Mutation testing is not configured. |
| OSDN-R3 | Unverified | agree | Tests check the query shape (resolvedAt, closedAt and the re-resolve event clause, each `gt` the 7-day cutoff) against a mocked Prisma, not against a real database. |
| OSDN-R4 | Unverified | agree | Tests check exactly 4 OR clauses, all with a strict `gt` cutoff, which matches "7 days or more" being excluded. Query shape only. |
| OSDN-R5 | Unverified | agree | Tests check the whole row (COMMENT_ADDED, SYSTEM, userId null, externalId, author, text) and the Asuncion conversion, including the DST cases. Matches osd-notes-import.service.ts:197-211 and business-time.ts:150-165. |
| OSDN-R6 | Unverified | agree | `is_internal === true` filter at osd-notes-import.service.ts:146. The test proves that a public comment is skipped. |
| OSDN-R7 | Unverified | agree | Unique index (ticket_id, external_id) in the migration plus `skipDuplicates`. The test checks the flag and the duplicate count; the index itself is not exercised. |
| OSDN-R8 | Unverified | agree | No date filter in the code. The tests import a 2025 note with its original date, and a 2023 note at UTC-4. |
| OSDN-R9 | Unverified | agree | Status is correct. The tests cover the claimed-id skip, the read order (OSD before claims) and the pending-row deferral. They miss a race that still imports Zentik's own note (Blocker 1). |
| OSDN-R10 | Unverified | agree | The snapshot comparison with the "[Nombre] " prefix stripped is implemented and tested. It shares the race in Blocker 1: a row that becomes synced without an id between the two reads. |
| OSDN-R11 | Unverified | agree | The service writes only ticketEvent.createMany. The test asserts no enqueueTx and no outboxEvent create or createMany. |
| OSDN-R12 | Unverified | agree | No emitter is injected and the service makes no ticket, notification or outbox writes. The test asserts that. |
| OSDN-R13 | Unverified | agree | A client (has clientId, or role 'Cliente') gets `externalId: null` in the query (ticket.service.ts:956, ticket-events.service.ts:72), and the controller passes the user through. See Advisory 3. |
| OSDN-R14 | Not Met | disagree | This is preserve-like: staff already got every event, newest first, at base (`getTicketEvents(ticketId)`, `where {ticketId}`, desc). The test pins the unfiltered desc query at HEAD. Passing at base is expected; needs a waiver. |
| OSDN-R15 | Unverified | agree | Try/catch per ticket. describeError logs the status or the name and code, never the message. Tests cover an OSD 504 and a Prisma error whose message contains the text, plus a tick-level catch. |
| OSDN-R16 | Unverified | agree | Follows links.next, last_page and total on the configured host, rejects a failed middle page, and with `complete` throws at the 20-page cap instead of returning part of the list. Tests are sound. See Advisory 5. |

S#:
| S# | Requirements | Verdict | Note |
|---|---|---|---|
| S1 | OSDN-R5 | met | OSD internal notes are written to the ticket timeline. |
| S2 | OSDN-R2 | met | Runs only from the 20-minute `tick()` (SYNC_CRON `0 */20 * * * *`), after processPending. |
| S3 | OSDN-R5, OSDN-R6, OSDN-R12 | met | Only `is_internal: true` notes are imported; hidden from client users by R13. |
| S4 | OSDN-R5, R7, R12, R13, R14 | met | One timeline entry per note, a unique index and no new table, adminNotes untouched, hidden from client users. The Soporte-screen rendering ("Nota interna de OSD · Ada · 16/12 10:30") is not in this backend diff; see Advisory 10. |
| S5 | none | n/a | Doc deliverable outside the requirements; not cited by any requirement and not checked. |
| S6 | OSDN-R2, R3, R4 | met | Open tickets plus those resolved or closed in the last 7 days, with a strict cutoff. |
| S7 | OSDN-R8 | met | Old notes are imported with their OSD date; later cycles skip duplicates. |
| S8 | OSDN-R1 | met | `ONNIX_NOTES_IMPORT_ENABLED` is read as `'true'` only; off by default in .env.example. |

Blockers:
1. OSDN-R9 (and OSDN-R10) — Zentik's own note can be imported as an OSD note when a drain finishes between two of the import's database reads.
   - Where: src/modules/sync/osd-notes-import.service.ts:150-170. The claim state (`getCommentClaimState`, which reads synced rows only) is read at line 150. The deferral check for pending or in_flight rows is a separate, later query at lines 151-170.
   - The import runs in parallel with drains: tick() does not hold `running` (sync-dispatcher.service.ts:155-157, 164-176), so a drain-on-enqueue can run during importAll.
   - Interleaving:
     1. A drain has COMMENT_ADDED row R in_flight and its POST creates internal comment 901 in OSD.
     2. The import's listComments for that ticket returns 901.
     3. getCommentClaimState runs while R is still in_flight: 901 is not in claimedIds and unanchored is 0.
     4. outbox.markSynced (outbox.service.ts:258-269) sets R to synced with externalId '901' in one UPDATE.
     5. The openRows query runs. R is no longer pending or in_flight, and the unanchored clause was left out, so nothing matches and the ticket is not deferred.
     6. 901 is inserted as an imported OSD note (COMMENT_ADDED, SYSTEM, externalId '901').
   - With an id-less sync (R synced with externalId null), the same path skips the R10 snapshot comparison.
   - How to reproduce: in osd-notes-import.service.spec.ts, set listComments to return `[note({id: 901})]`, getCommentClaimState to return `{claimedIds: [], unanchored: 0}` (R in_flight at that read), and the COMMENT_ADDED findMany to return `[]` (R synced by the time of that read). createMany is then called with `externalId: '901'`.
   - What R9 says: "IF the OSD comment id of an internal note is the `externalId` of a `synced` `COMMENT_ADDED` outbox event of the same ticket, THEN the system SHALL not import it". At insert time, 901 is exactly that.
   - The window is narrow (one database round trip), but the result is permanent: the unique index keeps the wrong row. The dispatcher's docstring claims the parallel run is safe; it is not.

Advisories:
1. R1 and R14 are Not Met only because a "do nothing" guard (R1) and a preserve-like behavior (R14) pass at base by construction. The code and the tests support both. They need waivers, or the R1 test paired with R2's test, which does fail at base.
2. Mutation testing is not configured, so every other row is Unverified. R2-R4, R7, R13 and R14 are checked only as query shapes on a mocked Prisma: the OR clauses, the ON CONFLICT on the unique index and the `externalId: null` filter are never run against a real database.
3. A logged-in user with no membership passes AuthGuard (`sin-membership`, src/modules/auth/guards/auth.guard.ts:286-288) with roleName undefined and clientId null.
   - Then `isClient` is false at src/modules/ticket/ticket.service.ts:956, so `GET /tickets/:ticketId/events` returns the imported internal notes to that user.
   - The precedent at ticket.controller.ts:94 also excludes `!user.roleName`.
   - This is outside R13's wording ("client user"), and timeline access for such users already existed at base.
4. Strict type checks: `typeof c.id !== 'number'` (osd-notes-import.service.ts:181) and `is_internal === true` (line 146).
   - The codebase itself says Laravel may return ids as numeric strings (onnix-client.service.ts:272-275), and listComments does not normalize them.
   - If OSD's list endpoint returned string ids, every note would be skipped silently, and the skips are not counted in the INFO line.
   - This can't be confirmed from the evidence.
5. With `complete: true`, a ticket with more than 20 pages of comments fails every cycle and never gets its notes imported (onnix-client.service.ts:350-357).
6. Cases R9 and R10 do not cover:
   - A COMMENT_ADDED row that ended `failed` after ambiguous timeouts, while its POST did reach OSD. That Zentik note would be imported.
   - Notes truncated at 10,000 characters never match their snapshot under R10.
   The requirements did not ask for either.
7. R1's literal "make no OSD comment request" also covers the older anti-duplicate GET in the dispatcher (findUnclaimedComment). That GET still runs on retried rows whatever the switch says; it behaved the same at base.
8. The import runs inside the cron tick (`waitForCompletion`). If OSD is slow or down, the per-ticket timeouts stretch the tick and delay the next safety-net drain. A tick that starts while a drain is in flight returns without importing.
9. `orphan_tests` lists about 200 tests tagged DOC-* and TKWAIT-*, from other features. The base..HEAD diff also contains the document-folders feature (migration 20261214192127_document_folders, the file and portal modules). None of that is covered by this verification.
10. The part of S4 about the Soporte screen showing "Nota interna de OSD · Ada · 16/12 10:30" is frontend rendering. It is not in this diff and no requirement asks for it, so I could not verify it. The API does return type, source, externalId and metadata.author/text.
11. The diff (not truncated, but about 105k tokens) was too large to read in one pass. I read the HEAD source files directly and spot-checked that key diff lines match them. `removed_id_tests`, `probes`, `base_run_notes`, `waivers` and `lint_flags` are all empty.
