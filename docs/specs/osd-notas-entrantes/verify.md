# Verify: osd-notas-entrantes

<!-- Written by sdd.mjs evidence. /cto-flow:verify fills ## Verdict. Never edit the matrix by hand. -->

Code-fingerprint: 791700be5aa9119dc839014ee392286e2c5f84efb4e955b406fe0e1c48199dd3
HEAD: 0f882b2efad1175b49cd25c2981f66cdc4a8930e
Base-SHA: 9d51f0d923f3499052faa07edea1a1326b73ea24
Spec-commit: 20a0328b2157f28d6cbdaaef577c7cc14fbacbe5
Generated: 2026-12-16T17:18:43.805Z

| ID | S# | tests | result @0f882b2 vs base 9d51f0d | file:line | Status |
|---|---|---|---|---|---|
| OSDN-R1 | S8 | SyncDispatcherService osd-notas-entrantes — importacion de notas internas en el tick [OSDN-R1] con ONNIX_NOTES_IMPORT_ENABLED apagado el tick drena y no importa nada; SyncDispatcherService osd-notas-entrantes — importacion de notas internas en el tick [OSDN-R1] con el sync apagado no importa aunque el interruptor de notas este prendido | HEAD 2/2 pass; base 2/2 pass | src/modules/sync/sync-dispatcher.service.spec.ts:988 | Not Met: tagged tests already pass at base_sha, so they do not prove the change |
| OSDN-R2 | S2, S6 | OsdNotesImportService que tickets se leen [OSDN-R2] pide los comentarios de cada ticket vinculado a OSD de las orgs de ONNIX_SYNC_ORG_IDS que no esta resuelto ni cerrado; OsdNotesImportService que tickets se leen [OSDN-R2] un ticket sin TICKET_CREATED sincronizado no tiene code de OSD: no se le pide nada; SyncDispatcherService osd-notas-entrantes — importacion de notas internas en el tick [OSDN-R2] con el interruptor prendido, el tick importa una vez, despues de drenar; SyncDispatcherService osd-notas-entrantes — importacion de notas internas en el tick [OSDN-R2] el drain-on-enqueue y los eventos de ticket no importan: solo el ciclo de 20 minutos | HEAD 4/4 pass; base 1/4 pass | src/modules/sync/osd-notes-import.service.spec.ts:87 | Unverified: mutation not configured |
| OSDN-R3 | S6 | OsdNotesImportService que tickets se leen [OSDN-R3] incluye los resueltos o cerrados hace menos de 7 dias | HEAD 1/1 pass; base 0/1 pass | src/modules/sync/osd-notes-import.service.spec.ts:118 | Unverified: mutation not configured |
| OSDN-R4 | S6 | OsdNotesImportService que tickets se leen [OSDN-R4] los resueltos o cerrados hace 7 dias o mas quedan fuera: el corte es estricto y no hay otra condicion | HEAD 1/1 pass; base 0/1 pass | src/modules/sync/osd-notes-import.service.spec.ts:127 | Unverified: mutation not configured |
| OSDN-R5 | S1, S3, S4 | OsdNotesImportService que notas se importan [OSDN-R5] una nota interna nueva entra como COMMENT_ADDED de SYSTEM, sin usuario, con id, autor, texto y la fecha de OSD en hora de Paraguay; OsdNotesImportService que notas se importan [OSDN-R5] sin fecha de OSD o con una ilegible, usa la hora de la importacion; business-time — fecha y hora de OSD leída en hora de Paraguay (osd-notas-entrantes, OSDN-R5) [OSDN-R5] sin zona, es hora de Paraguay: 10:30 de diciembre (UTC−3) son las 13:30Z; business-time — fecha y hora de OSD leída en hora de Paraguay (osd-notas-entrantes, OSDN-R5) [OSDN-R5] acepta segundos fraccionarios sin zona; business-time — fecha y hora de OSD leída en hora de Paraguay (osd-notas-entrantes, OSDN-R5) [OSDN-R5] con zona explícita la respeta, con o sin microsegundos | HEAD 5/5 pass; base 0/5 pass | src/common/utils/business-time.spec.ts:190 | Unverified: mutation not configured |
| OSDN-R6 | S3 | OsdNotesImportService que notas se importan [OSDN-R6] un comentario publico (is_internal: false) no se importa | HEAD 1/1 pass; base 0/1 pass | src/modules/sync/osd-notes-import.service.spec.ts:182 | Unverified: mutation not configured |
| OSDN-R7 | S4 | OsdNotesImportService que notas se importan [OSDN-R7] la misma nota no se duplica: el insert saltea lo que ya esta y lo cuenta como duplicado | HEAD 1/1 pass; base 0/1 pass | src/modules/sync/osd-notes-import.service.spec.ts:194 | Unverified: mutation not configured |
| OSDN-R8 | S7 | OsdNotesImportService que notas se importan [OSDN-R8] las notas viejas tambien entran, con su fecha original; business-time — fecha y hora de OSD leída en hora de Paraguay (osd-notas-entrantes, OSDN-R5) [OSDN-R8] una fecha vieja usa la hora que regía entonces: invierno de 2023 era UTC−4; business-time — fecha y hora de OSD leída en hora de Paraguay (osd-notas-entrantes, OSDN-R5) [OSDN-R8] justo después del último cambio de horario (24/03/2024, vuelta a UTC−4) no se corre una hora | HEAD 3/3 pass; base 0/3 pass | src/common/utils/business-time.spec.ts:204 | Unverified: mutation not configured |
| OSDN-R9 | proposed | OsdNotesImportService que notas se importan [OSDN-R9] una nota cuyo id de OSD ya reclamo una fila COMMENT_ADDED sincronizada es de Zentik: no se importa; OsdNotesImportService que notas se importan [OSDN-R9] lee OSD antes que los reclamos: una nota que Zentik posteo durante la lectura ya figura como reclamada; OsdNotesImportService que notas se importan [OSDN-R9] con una fila COMMENT_ADDED pendiente o en vuelo el ticket se deja para el proximo ciclo | HEAD 3/3 pass; base 0/3 pass | src/modules/sync/osd-notes-import.service.spec.ts:212 | Unverified: mutation not configured |
| OSDN-R10 | proposed | OsdNotesImportService que notas se importan [OSDN-R10] con filas sin ancla, una nota igual a su snapshot sin el prefijo "[Nombre] " es de Zentik: no se importa; OsdNotesImportService que notas se importan [OSDN-R10] sin filas sin ancla no se comparan textos: una nota igual a una vieja se importa | HEAD 2/2 pass; base 0/2 pass | src/modules/sync/osd-notes-import.service.spec.ts:239 | Unverified: mutation not configured |
| OSDN-R11 | proposed | OsdNotesImportService que notas se importan [OSDN-R11] [OSDN-R12] importar no encola nada a OSD ni toca el ticket | HEAD 1/1 pass; base 0/1 pass | src/modules/sync/osd-notes-import.service.spec.ts:271 | Unverified: mutation not configured |
| OSDN-R12 | S3, S4 | OsdNotesImportService que notas se importan [OSDN-R11] [OSDN-R12] importar no encola nada a OSD ni toca el ticket | HEAD 1/1 pass; base 0/1 pass | src/modules/sync/osd-notes-import.service.spec.ts:271 | Unverified: mutation not configured |
| OSDN-R13 | S4 | Timeline del ticket — notas importadas de OSD [OSDN-R13] a un usuario cliente no le llegan las notas importadas de OSD; Timeline del ticket — notas importadas de OSD [OSDN-R13] el endpoint pasa el usuario autenticado al servicio | HEAD 2/2 pass; base 0/2 pass | src/modules/ticket/ticket-timeline.spec.ts:44 | Unverified: mutation not configured |
| OSDN-R14 | S4 | Timeline del ticket — notas importadas de OSD [OSDN-R14] un usuario del equipo recibe todos los eventos, notas importadas incluidas, del mas nuevo al mas viejo | HEAD 1/1 pass; base 1/1 pass | src/modules/ticket/ticket-timeline.spec.ts:50 | Not Met: tagged tests already pass at base_sha, so they do not prove the change |
| OSDN-R15 | proposed | OsdNotesImportService fallas y log [OSDN-R15] si OSD falla para un ticket, loggea el ticket y el error sin textos y sigue con el siguiente; OsdNotesImportService fallas y log [OSDN-R15] un error de la DB al escribir tampoco corta el ciclo ni loggea el texto; SyncDispatcherService osd-notas-entrantes — importacion de notas internas en el tick [OSDN-R15] si la importacion falla, el tick termina igual y lo deja en el log | HEAD 3/3 pass; base 0/3 pass | src/modules/sync/osd-notes-import.service.spec.ts:286 | Unverified: mutation not configured |
| OSDN-R16 | proposed | OnnixClientService — contrato de comentarios (#51) listComments — paginacion (FIX 10 → OSDN-R16: se leen todas las paginas) [OSDN-R16] con `links.next` pide la pagina siguiente y devuelve los comentarios de todas; OnnixClientService — contrato de comentarios (#51) listComments — paginacion (FIX 10 → OSDN-R16: se leen todas las paginas) [OSDN-R16] con `meta.last_page` 3 lee las paginas 2 y 3 aunque no venga `links`; OnnixClientService — contrato de comentarios (#51) listComments — paginacion (FIX 10 → OSDN-R16: se leen todas las paginas) [OSDN-R16] con solo `meta.total` mayor a lo recibido, sigue hasta que una pagina venga vacia; OnnixClientService — contrato de comentarios (#51) listComments — paginacion (FIX 10 → OSDN-R16: se leen todas las paginas) [OSDN-R16] la pagina siguiente se pide al host de OSD configurado, nunca a la URL que trae `links.next`; OnnixClientService — contrato de comentarios (#51) listComments — paginacion (FIX 10 → OSDN-R16: se leen todas las paginas) [OSDN-R16] corta a las 20 paginas y avisa sin incluir los comentarios; OnnixClientService — contrato de comentarios (#51) listComments — paginacion (FIX 10 → OSDN-R16: se leen todas las paginas) [OSDN-R16] si falla una pagina intermedia -> OnnixUpstreamError: nunca una vista parcial | HEAD 6/6 pass; base 0/6 pass | src/modules/sync/onnix-client.service.spec.ts:231 | Unverified: mutation not configured |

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
- OnnixMappingService resolveStatusSlug — R21 [TKWAIT-R17] maps WAITING_CLIENT to en_proceso until Onnix has a waiting status
- PortalService tickets — cierre por inactividad (esperando-cliente) [TKWAIT-R21] el listado devuelve closedByInactivity solo para CLOSED + CLIENT_INACTIVITY, sin closeReason
- PortalService tickets — cierre por inactividad (esperando-cliente) [TKWAIT-R21] el detalle devuelve closedByInactivity, sin closeReason
- PortalService — documentos del portal sin carpeta (preserve) [DOC-R25] el listado de documentos de un proyecto sigue devolviendo los documentos visibles sin carpeta
- PortalService — documentos del portal sin carpeta (preserve) [DOC-R28] el listado de documentos del cliente sigue devolviendo los documentos visibles sin carpeta
- PortalService — documentos del portal sin carpeta (preserve) [DOC-R26] la descarga de un documento de proyecto no marcado visible sigue respondiendo 403 NOT_VISIBLE
- PortalService — documentos del portal sin carpeta (preserve) [DOC-R26] la descarga de un documento del cliente no marcado visible sigue respondiendo 403 NOT_VISIBLE
- Subida de documentos sin carpeta (preserve) [DOC-R27] subir un documento al proyecto sin carpeta lo guarda como documento de ese proyecto, con categoría DOCUMENT
- Subida de documentos sin carpeta (preserve) [DOC-R27] sin título ni descripción usa el nombre original y deja la descripción vacía
- Subida de documentos sin carpeta (preserve) [DOC-R27] quien no gestiona el proyecto sigue recibiendo 403 y no se sube nada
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
- ClientService.changeStatus — tickets waiting on the client (TKWAIT) [TKWAIT-R16] re-enabling a client keeps its tickets closed for client inactivity in CLOSED
- ClientService.changeStatus — tickets waiting on the client (TKWAIT) [TKWAIT-R16] disabling a client also closes its waiting tickets and ends the wait (assumption: no reminders to a disabled client)
- ClientService.changeStatus — tickets waiting on the client (TKWAIT) [TKWAIT-R16] re-enabling restores a ticket closed while waiting to WAITING_CLIENT with a fresh wait
- ClientService.changeStatus — tickets waiting on the client (TKWAIT) [TKWAIT-R17] disabling a client queues STATUS_CHANGED for Onnix for each support ticket that leaves WAITING_CLIENT
- ClientService.changeStatus — tickets waiting on the client (TKWAIT) [TKWAIT-R17] re-enabling a client queues STATUS_CHANGED for Onnix for each support ticket restored to WAITING_CLIENT
- ClientService.changeStatus — tickets waiting on the client (TKWAIT) [TKWAIT-R16] preserve: disabling and re-enabling a client handles an OPEN ticket exactly as before
- TicketService.getTicketsSummary — consultas del resumen de Soporte (BC3) [TKWAIT-R11] reads closeReason, so a ticket closed for client inactivity is left out of the SLA counts and counted in closedByInactivity
- MessageService.create — client reply on a waiting ticket (TKWAIT) [TKWAIT-R6] a client message on a WAITING_CLIENT ticket claims it back to IN_PROGRESS before the message is saved
- MessageService.create — client reply on a waiting ticket (TKWAIT) [TKWAIT-R6] a message from the client account owner on a WAITING_CLIENT ticket also claims it back to IN_PROGRESS
- MessageService.create — client reply on a waiting ticket (TKWAIT) [TKWAIT-R18] the status change of a client reply writes a SYSTEM STATUS_CHANGE event and emits ticket.updated after commit
- MessageService.create — client reply on a waiting ticket (TKWAIT) [TKWAIT-R17] the client reply queues STATUS_CHANGED for Onnix in the same transaction, then the comment
- MessageService.create — client reply on a waiting ticket (TKWAIT) [TKWAIT-R6] a waiting ticket outside the Onnix scope also leaves the wait, with no outbox row
- MessageService.create — client reply on a waiting ticket (TKWAIT) [TKWAIT-R15] if the claim loses and the ticket is now CLOSED, the message is rejected and nothing is written
- MessageService.create — client reply on a waiting ticket (TKWAIT) [TKWAIT-R15] if the claim loses because staff already moved the ticket, the message is saved with no status change
- MessageService.create — client reply on a waiting ticket (TKWAIT) [TKWAIT-R10] a client message on a ticket closed for client inactivity is rejected as read-only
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
- DashboardService — días de Paraguay (#77 R3.1) desglose de tickets [TKWAIT-R22] los tickets en espera se cuentan en byStatus.WAITING_CLIENT y en el total de su categoría
- NotificationEmailService — ticket status badge [TKWAIT-R1] a chat reply on a waiting ticket shows the status "Esperando al cliente"
- NotificationEmailService — waiting-on-the-client notices (TKWAIT) [TKWAIT-R7] the reminder email reaches a client recipient with its title and the closing date, ignoring preferences
- NotificationEmailService — waiting-on-the-client notices (TKWAIT) [TKWAIT-R9] the close email reads "Si todavía necesitás ayuda, abrí un nuevo ticket desde el portal."
- NotificationEmailService — waiting-on-the-client notices (TKWAIT) [TKWAIT-R7] a staff member of the chat is not a client recipient: no email
- NotificationEmailService — waiting-on-the-client notices (TKWAIT) [TKWAIT-R7] the in-app copy of a waiting notice sends no second email
- NotificationEmailService — waiting-on-the-client notices (TKWAIT) [TKWAIT-R7] preserve: any other status notice still emails a client who opted in
- SlaCronService — waiting on the client (TKWAIT) [TKWAIT-R4] a WAITING_CLIENT ticket keeps its breach flags and gets no warning, even past its deadlines
- SlaCronService — waiting on the client (TKWAIT) [TKWAIT-R19] OPEN and IN_PROGRESS tickets still get their breaches and the 80% warning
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

## Probes
- none configured

## Base run
- 1900 test case(s) at base

## Verdict
Verdict: FAIL
Evidence: 791700be5aa9119dc839014ee392286e2c5f84efb4e955b406fe0e1c48199dd3
Runs: 1

Verdict: FAIL
Evidence: 791700be5aa9119dc839014ee392286e2c5f84efb4e955b406fe0e1c48199dd3

Three blockers, and no row is Met in the matrix. I spot-checked the code I read against the diff and it matches HEAD 0f882b2.

Rows:
| ID | Matrix | Verifier | Note |
|---|---|---|---|
| OSDN-R1 | Not Met | disagree | The guard is at sync-dispatcher.service.ts:167 and the switch only counts when the value is exactly `'true'` (app.config.ts:120). The test at spec:988 checks that `importAll` and `listComments` are never called, so it would fail if the guard were dropped. It also passes at base, but only because the import did not exist yet. |
| OSDN-R2 | Unverified | agree | Unverified only because mutation testing is not configured. The tests check the org filter, the status `notIn [RESOLVED, CLOSED]` filter, one `listComments` call per linked ticket, and that only the 20-minute tick runs the import. |
| OSDN-R3 | Unverified | disagree (Not Met) | The 7-day window uses `resolvedAt`, which keeps the date of the first resolution. A ticket resolved again after a reopen is left out (Blocker 1). The test at spec:118 only checks the shape of the query, so it cannot catch this. |
| OSDN-R4 | Unverified | agree | Unverified only for the mutation reason. The strict `gt` cutoff and the three-way OR are pinned. The test only checks the query shape. |
| OSDN-R5 | Unverified | agree | Unverified only for the mutation reason. The test asserts the full row: COMMENT_ADDED, SYSTEM, userId null, externalId, author and text in metadata, and 10:30 converted to 13:30Z. The `businessWallTime` tests cover Paraguay time and the clock changes. |
| OSDN-R6 | Unverified | agree | Unverified only for the mutation reason. A comment with `is_internal:false` is filtered out and counted in `skippedPublic`. |
| OSDN-R7 | Unverified | agree | Unverified only for the mutation reason. The test proves `skipDuplicates: true` is passed. The real dedup comes from the unique index on (ticket_id, external_id), which is in the migration and in schema `@@unique`. |
| OSDN-R8 | Unverified | agree | Unverified only for the mutation reason. A 2025 note is imported with its original date, and the code has no date filter. |
| OSDN-R9 | Unverified | agree | Unverified only for the mutation reason. `claimedIds` from `getCommentClaimState` are synced COMMENT_ADDED `externalId`s of the same ticket, and OSD is read before the claims. |
| OSDN-R10 | Unverified | agree | Unverified only for the mutation reason. Snapshots are compared only when unanchored rows exist, with the `[Nombre] ` prefix stripped. Both the positive and negative cases are tested. |
| OSDN-R11 | Unverified | agree | Unverified only for the mutation reason. The import writes only `ticketEvent.createMany`, and `enqueueTx` and outbox create are asserted not called. |
| OSDN-R12 | Unverified | agree | Unverified only for the mutation reason. No ticket update or notification create. The service has no event emitter injected. |
| OSDN-R13 | Unverified | disagree (Not Met) | The filter only looks at `user.clientId`. A user with the Cliente role and no clientId still receives the notes (Blocker 2). The test only covers a user whose clientId is set. |
| OSDN-R14 | Not Met | disagree | The test at ticket-timeline.spec.ts:50 pins that a staff query has no `externalId` filter and is ordered `createdAt desc`, so it would fail if the filter were applied to everyone. It passes at base because base had no filter, which is expected. |
| OSDN-R15 | Unverified | agree | Unverified only for the mutation reason. An OSD 504 and a DB error each log ticketId, status or code and traceId, never the text, and the cycle continues. A failure at tick level is caught. |
| OSDN-R16 | Unverified | disagree (Not Met) | Reading stops at 20 pages and the import decides on that partial list. The tagged test at spec:274 pins this behavior (Blocker 3). |

S#:
| S# | Requirements | Verdict | Note |
|---|---|---|---|
| S1 | OSDN-R5 | met | Internal notes from OSD become timeline entries. |
| S2 | OSDN-R2 | met | The import is attached to the 20-minute `tick()` (sync-dispatcher.service.ts:160-176), and only to it. |
| S3 | OSDN-R5, R6, R12 | met | "solo las notas internas": public comments are filtered and the ticket and notifications are untouched. |
| S4 | OSDN-R5, R7, R12, R13, R14 | not met | "El historial dejaría de mostrarle estas notas a un usuario cliente": a user with the Cliente role and no clientId still sees them (Blocker 2). |
| S5 | none | n/a | Documentation deliverable outside the requirements; not verified. |
| S6 | OSDN-R2, R3, R4 | not met | "más los resueltos o cancelados en los últimos 7 días": a ticket re-resolved in the last 7 days is left out (Blocker 1). |
| S7 | OSDN-R8 | met | Old notes come in with their OSD date, and dedup means later cycles only bring new ones. |
| S8 | OSDN-R1 | met | "apagado por defecto": the switch is off unless set to exactly `true`, and it is checked on every tick. |

Risk sections:
- **Item 1:** the code does what the section promises. The migration adds a nullable column plus the unique index, the per-cycle INFO line includes `imported=`, imported rows can be found by type, source and external_id, and the switch is read on every tick.
- **Item 2:** the filter is the single condition in `listByTicket`, and the portal has no events route (confirmed). But the decision to apply the filter misses users with the Cliente role (Blocker 2).

Blockers:
1. OSDN-R3 / S6 — src/modules/sync/osd-notes-import.service.ts:96-98
   - **What happens:** the window is `{ resolvedAt: { gt: cutoff } }`, but `resolvedAt` holds the first resolution and is never updated when a ticket is resolved again. See src/modules/ticket/ticket.service.ts:1078-1079 and :1720-1721 (`if (newStatus === 'RESOLVED' && !ticket.resolvedAt)`), and src/modules/ticket/ticket-sync.listener.ts:103.
   - **How to reproduce:** resolve a ticket on day -10, reopen it (RESOLVED→IN_PROGRESS is allowed, ticket.service.ts:149), and resolve it again on day -2. Its status is RESOLVED, `resolvedAt` is day -10 and `closedAt` is null. The query leaves it out, no `listComments` call is made, and notes written in OSD after the second resolution are never imported.
   - **What the requirement says:** R3 says the system "SHALL also make one OSD comment request for every ticket … that was resolved or closed less than 7 days before the cycle."
2. OSDN-R13 / S4 / risk item 2 — src/modules/ticket/ticket.service.ts:955
   - **What happens:** the code uses `excludeImported: !!user.clientId`. The codebase separates the portal from the team by `clientId` OR `roleName === 'Cliente'`. src/modules/ticket/ticket.controller.ts:80-81 says these are "los dos criterios con los que el código ya separa al equipo del portal" and applies both at :94. The same rule is at src/modules/file/document-folder.controller.ts:133.
   - **How to reproduce:** call GET /tickets/:ticketId/events as `{ clientId: null, roleName: 'Cliente' }`. The query is `where: { ticketId }` and the imported OSD internal notes are returned.
   - **What the requirement says:** R13 says that if a client user requests the timeline, the system "SHALL leave the imported OSD notes out of the response."
3. OSDN-R16 — src/modules/sync/onnix-client.service.ts:340-347 (`MAX_COMMENT_PAGES = 20` at :30)
   - **What happens:** once 20 pages are read, `listComments` logs a WARN and returns the partial list. `importTicket` (osd-notes-import.service.ts:132) then decides which notes to import from it. This also goes against the method's own doc: "nunca se devuelve una vista parcial".
   - **How to reproduce:** OSD answers `meta.last_page: 25`. Only 20 GETs are made, and the comments on pages 21-25 are never seen or imported, on any cycle. The tagged test src/modules/sync/onnix-client.service.spec.ts:274 pins this (`toHaveLength(20)`).
   - **What the requirement says:** R16 says the system "SHALL read every page before deciding which notes to import."
   - **Ways to fix:** either reject at the cap so nothing is decided on a partial list, or amend R16 to state the cap.

Advisories:
1. The orphan tests (DOC-*, TKWAIT-*) belong to other features. The diff range also carries the document-folders feature (migration 20261214192127_document_folders, file and portal modules), so the evidence diff is not limited to OSDN. I did not weigh it.
2. With the switch off, a cycle can still call `listComments` through the existing #51 retry dedup (sync-dispatcher.service.ts:969-976, 1128). This already happened at base and is not an import request, but it goes against the literal words of R1 ("make no OSD comment request").
3. A COMMENT_ADDED row that hit the attempt cap after an ambiguous timeout ends as `failed`. If its POST did reach OSD, the note is neither claimed nor pending, so it would come back as an "OSD note". R9 and R10 do not cover this; it is the "Zentik's own notes coming back" case of risk item 1.
4. Three gaps in when the import runs:
   - `tick()` returns early while a drain is running (sync-dispatcher.service.ts:165), so that cycle's import is skipped.
   - If `processPending` throws, the import does not run that cycle.
   - A slow OSD (up to the 15 s timeout per ticket) holds the cron, which uses `waitForCompletion`, and delays the next 20-minute recovery drain.
5. Internal notes with empty text or a non-numeric id are skipped silently (osd-notes-import.service.ts:168). R5 does not make an exception for them; for example, a note that only has an attachment would never be imported.
6. The code expects `is_internal` to be a boolean and `author` to be a string. If OSD sends 1/0 or an author object, no notes are imported or the author is wrong. The evidence cannot show what OSD actually sends.
7. The S4 display "Nota interna de OSD · Ada · 16/12 10:30" is drawn by the frontend, which is not in this diff. The backend returns externalId, source and metadata.author/text, so the display is possible, but I could not verify it.
8. The R3 and R4 tests only check the shape of the query, so they cannot catch problems in which tickets are actually selected (Blocker 1 is one).
9. The timeline still returns at most 100 rows by default (this was already true at base). The first import of a long OSD thread can push older status events out of it.
10. The prefix regex `^\[[^\]]*\] ` fails when an author name contains `]`, so for those authors the R10 snapshot match misses.
