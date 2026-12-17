# Verify: osd-notas-entrantes

<!-- Written by sdd.mjs evidence. /cto-flow:verify fills ## Verdict. Never edit the matrix by hand. -->

Code-fingerprint: a9ac723f01d0d16fde3763a26e5b7581fe40ba6921b38800e88ac47bce755f03
HEAD: 77269325b03f757c0b573b93f33950a3fc96417e
Base-SHA: 9d51f0d923f3499052faa07edea1a1326b73ea24
Spec-commit: 85b293d06ebdabab493276b496e9150ccfb3bcf3
Generated: 2026-12-16T18:40:55.495Z

| ID | S# | tests | result @7726932 vs base 9d51f0d | file:line | Status |
|---|---|---|---|---|---|
| OSDN-R1 | S8, S9 | SyncDispatcherService osd-notas-entrantes — importacion de notas internas en el tick [OSDN-R1] con ONNIX_NOTES_IMPORT_ENABLED apagado el tick drena y no importa nada; SyncDispatcherService osd-notas-entrantes — importacion de notas internas en el tick [OSDN-R1] con el sync apagado no importa aunque el interruptor de notas este prendido | HEAD 2/2 pass; base 2/2 pass | src/modules/sync/sync-dispatcher.service.spec.ts:988 | Met |
| OSDN-R2 | S2, S6 | SyncDispatcherService osd-notas-entrantes — importacion de notas internas en el tick [OSDN-R2] con el interruptor prendido, el tick importa una vez, despues de drenar; SyncDispatcherService osd-notas-entrantes — importacion de notas internas en el tick [OSDN-R2] el drain-on-enqueue y los eventos de ticket no importan: solo el ciclo de 20 minutos; OsdNotesImportService que tickets se leen [OSDN-R2] pide los comentarios de cada ticket vinculado a OSD de las orgs de ONNIX_SYNC_ORG_IDS que no esta resuelto ni cerrado; OsdNotesImportService que tickets se leen [OSDN-R2] un ticket sin TICKET_CREATED sincronizado no tiene code de OSD: no se le pide nada | HEAD 4/4 pass; base 1/4 pass | src/modules/sync/osd-notes-import.service.spec.ts:89 | Waived: x |
| OSDN-R3 | S6 | OsdNotesImportService que tickets se leen [OSDN-R3] incluye los resueltos o cerrados hace menos de 7 dias; OsdNotesImportService que tickets se leen [OSDN-R3] incluye un ticket que se volvio a resolver o cerrar hace menos de 7 dias, aunque su resolvedAt sea de la primera resolucion | HEAD 2/2 pass; base 0/2 pass | src/modules/sync/osd-notes-import.service.spec.ts:130 | Waived: X |
| OSDN-R4 | S6 | OsdNotesImportService que tickets se leen [OSDN-R4] los resueltos o cerrados hace 7 dias o mas quedan fuera: el corte es estricto y no hay otra condicion | HEAD 1/1 pass; base 0/1 pass | src/modules/sync/osd-notes-import.service.spec.ts:155 | Waived: Unverified |
| OSDN-R5 | S1, S3, S4 | OsdNotesImportService que notas se importan [OSDN-R5] una nota interna nueva entra como COMMENT_ADDED de SYSTEM, sin usuario, con id, autor, texto y la fecha de OSD en hora de Paraguay; OsdNotesImportService que notas se importan [OSDN-R5] sin fecha de OSD o con una ilegible, usa la hora de la importacion; business-time — fecha y hora de OSD leída en hora de Paraguay (osd-notas-entrantes, OSDN-R5) [OSDN-R5] sin zona, es hora de Paraguay: 10:30 de diciembre (UTC−3) son las 13:30Z; business-time — fecha y hora de OSD leída en hora de Paraguay (osd-notas-entrantes, OSDN-R5) [OSDN-R5] acepta segundos fraccionarios sin zona; business-time — fecha y hora de OSD leída en hora de Paraguay (osd-notas-entrantes, OSDN-R5) [OSDN-R5] con zona explícita la respeta, con o sin microsegundos | HEAD 5/5 pass; base 0/5 pass | src/common/utils/business-time.spec.ts:190 | Waived: Unverified |
| OSDN-R6 | S3 | OsdNotesImportService que notas se importan [OSDN-R6] un comentario publico (is_internal: false) no se importa | HEAD 1/1 pass; base 0/1 pass | src/modules/sync/osd-notes-import.service.spec.ts:214 | Waived: Unverified |
| OSDN-R7 | S4 | OsdNotesImportService que notas se importan [OSDN-R7] la misma nota no se duplica: el insert saltea lo que ya esta y lo cuenta como duplicado | HEAD 1/1 pass; base 0/1 pass | src/modules/sync/osd-notes-import.service.spec.ts:226 | Waived: Unverified |
| OSDN-R8 | S7 | OsdNotesImportService que notas se importan [OSDN-R8] las notas viejas tambien entran, con su fecha original; business-time — fecha y hora de OSD leída en hora de Paraguay (osd-notas-entrantes, OSDN-R5) [OSDN-R8] una fecha vieja usa la hora que regía entonces: invierno de 2023 era UTC−4; business-time — fecha y hora de OSD leída en hora de Paraguay (osd-notas-entrantes, OSDN-R5) [OSDN-R8] justo después del último cambio de horario (24/03/2024, vuelta a UTC−4) no se corre una hora | HEAD 3/3 pass; base 0/3 pass | src/common/utils/business-time.spec.ts:204 | Waived: Unverified |
| OSDN-R9 | proposed | OsdNotesImportService que notas se importan [OSDN-R9] una nota cuyo id de OSD ya reclamo una fila COMMENT_ADDED sincronizada es de Zentik: no se importa; OsdNotesImportService que notas se importan [OSDN-R9] lee OSD antes que los reclamos: una nota que Zentik posteo durante la lectura ya figura como reclamada; OsdNotesImportService que notas se importan [OSDN-R9] mira las filas pendientes o en vuelo antes que los reclamos; OsdNotesImportService que notas se importan [OSDN-R9] una fila que el envio marca sincronizada entre las dos lecturas no hace importar la nota de Zentik; OsdNotesImportService que notas se importan [OSDN-R9] con una fila COMMENT_ADDED pendiente o en vuelo el ticket se deja para el proximo ciclo | HEAD 5/5 pass; base 0/5 pass | src/modules/sync/osd-notes-import.service.spec.ts:244 | Waived: Unverified |
| OSDN-R10 | proposed | OsdNotesImportService que notas se importan [OSDN-R10] con filas sin ancla, una nota igual a su snapshot sin el prefijo "[Nombre] " es de Zentik: no se importa; OsdNotesImportService que notas se importan [OSDN-R10] sin filas sin ancla no se comparan textos: una nota igual a una vieja se importa | HEAD 2/2 pass; base 0/2 pass | src/modules/sync/osd-notes-import.service.spec.ts:305 | Waived: Unverified |
| OSDN-R11 | proposed | OsdNotesImportService que notas se importan [OSDN-R11] [OSDN-R12] importar no encola nada a OSD ni toca el ticket | HEAD 1/1 pass; base 0/1 pass | src/modules/sync/osd-notes-import.service.spec.ts:338 | Waived: Cubierto por tests que fallan en la base y pasan en la rama; sin prueba de mutación configurada en el repo. Revisado por gentle-ai y el verificador. |
| OSDN-R12 | S3, S4 | OsdNotesImportService que notas se importan [OSDN-R11] [OSDN-R12] importar no encola nada a OSD ni toca el ticket | HEAD 1/1 pass; base 0/1 pass | src/modules/sync/osd-notes-import.service.spec.ts:338 | Waived: Cubierto por tests que fallan en la base y pasan en la rama; sin prueba de mutación configurada en el repo. Revisado por gentle-ai y el verificador. |
| OSDN-R13 | S4 | Timeline del ticket — notas importadas de OSD [OSDN-R13] a un usuario cliente no le llegan las notas importadas de OSD; Timeline del ticket — notas importadas de OSD [OSDN-R13] un usuario con el rol Cliente y sin clientId tampoco recibe las notas importadas; Timeline del ticket — notas importadas de OSD [OSDN-R13] el endpoint pasa el usuario autenticado al servicio | HEAD 3/3 pass; base 0/3 pass | src/modules/ticket/ticket-timeline.spec.ts:44 | Waived: Cubierto por tests que fallan en la base y pasan en la rama; sin prueba de mutación configurada en el repo. Revisado por gentle-ai y el verificador. |
| OSDN-R14 | S4, S9 | Timeline del ticket — notas importadas de OSD [OSDN-R14] un usuario del equipo recibe todos los eventos, notas importadas incluidas, del mas nuevo al mas viejo | HEAD 1/1 pass; base 1/1 pass | src/modules/ticket/ticket-timeline.spec.ts:56 | Met |
| OSDN-R15 | proposed | SyncDispatcherService osd-notas-entrantes — importacion de notas internas en el tick [OSDN-R15] si la importacion falla, el tick termina igual y lo deja en el log; OsdNotesImportService fallas y log [OSDN-R15] si OSD falla para un ticket, loggea el ticket y el error sin textos y sigue con el siguiente; OsdNotesImportService fallas y log [OSDN-R15] un error de la DB al escribir tampoco corta el ciclo ni loggea el texto | HEAD 3/3 pass; base 0/3 pass | src/modules/sync/osd-notes-import.service.spec.ts:353 | Waived: Cubierto por tests que fallan en la base y pasan en la rama; sin prueba de mutación configurada en el repo. Revisado por gentle-ai y el verificador. |
| OSDN-R16 | proposed | OnnixClientService — contrato de comentarios (#51) listComments — paginacion (FIX 10 → OSDN-R16: se leen todas las paginas) [OSDN-R16] con `links.next` pide la pagina siguiente y devuelve los comentarios de todas; OnnixClientService — contrato de comentarios (#51) listComments — paginacion (FIX 10 → OSDN-R16: se leen todas las paginas) [OSDN-R16] con `meta.last_page` 3 lee las paginas 2 y 3 aunque no venga `links`; OnnixClientService — contrato de comentarios (#51) listComments — paginacion (FIX 10 → OSDN-R16: se leen todas las paginas) [OSDN-R16] con solo `meta.total` mayor a lo recibido, sigue hasta que una pagina venga vacia; OnnixClientService — contrato de comentarios (#51) listComments — paginacion (FIX 10 → OSDN-R16: se leen todas las paginas) [OSDN-R16] la pagina siguiente se pide al host de OSD configurado, nunca a la URL que trae `links.next`; OnnixClientService — contrato de comentarios (#51) listComments — paginacion (FIX 10 → OSDN-R16: se leen todas las paginas) [OSDN-R16] con `complete` (la importacion) nunca devuelve una vista parcial: al tope de 20 paginas rechaza y avisa sin incluir los comentarios; OnnixClientService — contrato de comentarios (#51) listComments — paginacion (FIX 10 → OSDN-R16: se leen todas las paginas) [OSDN-R16] con `complete` y menos paginas que el tope, devuelve todos los comentarios; OnnixClientService — contrato de comentarios (#51) listComments — paginacion (FIX 10 → OSDN-R16: se leen todas las paginas) [OSDN-R16] si falla una pagina intermedia -> OnnixUpstreamError: nunca una vista parcial; OsdNotesImportService que tickets se leen [OSDN-R16] pide la lista completa de comentarios: si OSD tiene mas paginas que el tope, el ticket falla en vez de decidir con una parte | HEAD 8/8 pass; base 0/8 pass | src/modules/sync/onnix-client.service.spec.ts:231 | Waived: Cubierto por tests que fallan en la base y pasan en la rama; sin prueba de mutación configurada en el repo. Revisado por gentle-ai y el verificador. |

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
- Subida de documentos sin carpeta (preserve) [DOC-R27] subir un documento al proyecto sin carpeta lo guarda como documento de ese proyecto, con categoría DOCUMENT
- Subida de documentos sin carpeta (preserve) [DOC-R27] sin título ni descripción usa el nombre original y deja la descripción vacía
- Subida de documentos sin carpeta (preserve) [DOC-R27] quien no gestiona el proyecto sigue recibiendo 403 y no se sube nada
- TicketService.getTicketsSummary — consultas del resumen de Soporte (BC3) [TKWAIT-R11] reads closeReason, so a ticket closed for client inactivity is left out of the SLA counts and counted in closedByInactivity
- DashboardService — días de Paraguay (#77 R3.1) desglose de tickets [TKWAIT-R22] los tickets en espera se cuentan en byStatus.WAITING_CLIENT y en el total de su categoría
- PortalService tickets — cierre por inactividad (esperando-cliente) [TKWAIT-R21] el listado devuelve closedByInactivity solo para CLOSED + CLIENT_INACTIVITY, sin closeReason
- PortalService tickets — cierre por inactividad (esperando-cliente) [TKWAIT-R21] el detalle devuelve closedByInactivity, sin closeReason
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
- PortalService — documentos del portal sin carpeta (preserve) [DOC-R25] el listado de documentos de un proyecto sigue devolviendo los documentos visibles sin carpeta
- PortalService — documentos del portal sin carpeta (preserve) [DOC-R28] el listado de documentos del cliente sigue devolviendo los documentos visibles sin carpeta
- PortalService — documentos del portal sin carpeta (preserve) [DOC-R26] la descarga de un documento de proyecto no marcado visible sigue respondiendo 403 NOT_VISIBLE
- PortalService — documentos del portal sin carpeta (preserve) [DOC-R26] la descarga de un documento del cliente no marcado visible sigue respondiendo 403 NOT_VISIBLE
- OnnixMappingService resolveStatusSlug — R21 [TKWAIT-R17] maps WAITING_CLIENT to en_proceso until Onnix has a waiting status
- NotificationEmailService — ticket status badge [TKWAIT-R1] a chat reply on a waiting ticket shows the status "Esperando al cliente"
- NotificationEmailService — waiting-on-the-client notices (TKWAIT) [TKWAIT-R7] the reminder email reaches a client recipient with its title and the closing date, ignoring preferences
- NotificationEmailService — waiting-on-the-client notices (TKWAIT) [TKWAIT-R9] the close email reads "Si todavía necesitás ayuda, abrí un nuevo ticket desde el portal."
- NotificationEmailService — waiting-on-the-client notices (TKWAIT) [TKWAIT-R7] a staff member of the chat is not a client recipient: no email
- NotificationEmailService — waiting-on-the-client notices (TKWAIT) [TKWAIT-R7] the in-app copy of a waiting notice sends no second email
- NotificationEmailService — waiting-on-the-client notices (TKWAIT) [TKWAIT-R7] preserve: any other status notice still emails a client who opted in
- ClientService.changeStatus — tickets waiting on the client (TKWAIT) [TKWAIT-R16] re-enabling a client keeps its tickets closed for client inactivity in CLOSED
- ClientService.changeStatus — tickets waiting on the client (TKWAIT) [TKWAIT-R16] disabling a client also closes its waiting tickets and ends the wait (assumption: no reminders to a disabled client)
- ClientService.changeStatus — tickets waiting on the client (TKWAIT) [TKWAIT-R16] re-enabling restores a ticket closed while waiting to WAITING_CLIENT with a fresh wait
- ClientService.changeStatus — tickets waiting on the client (TKWAIT) [TKWAIT-R17] disabling a client queues STATUS_CHANGED for Onnix for each support ticket that leaves WAITING_CLIENT
- ClientService.changeStatus — tickets waiting on the client (TKWAIT) [TKWAIT-R17] re-enabling a client queues STATUS_CHANGED for Onnix for each support ticket restored to WAITING_CLIENT
- ClientService.changeStatus — tickets waiting on the client (TKWAIT) [TKWAIT-R16] preserve: disabling and re-enabling a client handles an OPEN ticket exactly as before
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
- MessageService.create — client reply on a waiting ticket (TKWAIT) [TKWAIT-R6] a client message on a WAITING_CLIENT ticket claims it back to IN_PROGRESS before the message is saved
- MessageService.create — client reply on a waiting ticket (TKWAIT) [TKWAIT-R6] a message from the client account owner on a WAITING_CLIENT ticket also claims it back to IN_PROGRESS
- MessageService.create — client reply on a waiting ticket (TKWAIT) [TKWAIT-R18] the status change of a client reply writes a SYSTEM STATUS_CHANGE event and emits ticket.updated after commit
- MessageService.create — client reply on a waiting ticket (TKWAIT) [TKWAIT-R17] the client reply queues STATUS_CHANGED for Onnix in the same transaction, then the comment
- MessageService.create — client reply on a waiting ticket (TKWAIT) [TKWAIT-R6] a waiting ticket outside the Onnix scope also leaves the wait, with no outbox row
- MessageService.create — client reply on a waiting ticket (TKWAIT) [TKWAIT-R15] if the claim loses and the ticket is now CLOSED, the message is rejected and nothing is written
- MessageService.create — client reply on a waiting ticket (TKWAIT) [TKWAIT-R15] if the claim loses because staff already moved the ticket, the message is saved with no status change
- MessageService.create — client reply on a waiting ticket (TKWAIT) [TKWAIT-R10] a client message on a ticket closed for client inactivity is rejected as read-only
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
- 1903 test case(s) at base

## Verdict
Verdict: PASS
Evidence: a9ac723f01d0d16fde3763a26e5b7581fe40ba6921b38800e88ac47bce755f03
Runs: 3

Third run authorized by the owner as an exception to the two-run limit (owner, 2026-12-16: "Si por favor", answer to "¿Corro la tercera corrida del verificador?").

Verdict: PASS
Evidence: a9ac723f01d0d16fde3763a26e5b7581fe40ba6921b38800e88ac47bce755f03

Every row is Met or Waived, and I agree with each one. I read each tagged test and the code behind it: each test exercises the requirement and would fail if the behavior were wrong. The waivers only cover the missing mutation run (`mutation.configured: false`). I found no blockers.

Rows:
| ID | Matrix | Verifier | Note |
|---|---|---|---|
| OSDN-R1 | Met | agree | Preserve test pins the tick: switch off means `importAll` and `listComments` are never called, and sync off blocks the import too. Getter is `=== 'true'` (app.config.ts:120). |
| OSDN-R2 | Waived | agree | Query filters org in `ONNIX_SYNC_ORG_IDS`, status not RESOLVED/CLOSED, and a synced TICKET_CREATED code (osd-notes-import.service.ts:95-132). Tests check one `listComments` per linked ticket, run only from the 20-min cron tick. |
| OSDN-R3 | Waived | agree | `resolvedAt`/`closedAt` within 7 days, plus a STATUS_CHANGE/KANBAN_MOVE/CLOSED event to RESOLVED/CLOSED in the window (covers re-resolutions, since `resolvedAt` keeps the first one). Every close path sets `closedAt`. |
| OSDN-R4 | Waived | agree | Strict `gt` cutoff in all four clauses; the test pins exactly four clauses and their cutoffs. |
| OSDN-R5 | Waived | agree | `createMany` is asserted exactly: COMMENT_ADDED, SYSTEM, userId null, externalId, author, text, and 10:30 Asuncion stored as 13:30Z. The `businessWallTime` tests cover zone and DST. |
| OSDN-R6 | Waived | agree | `is_internal === true` filter (:146); the test shows the public comment is not written and is counted. |
| OSDN-R7 | Waived | agree | `skipDuplicates` plus the unique index on (ticket_id, external_id) in migration 20261216153500, which I confirmed. The test is mock-level; the dedup itself rests on that index. |
| OSDN-R8 | Waived | agree | No date filter on notes; a 2025 note keeps its date; tests cover the 2023 UTC−4 and 2024 DST cases. |
| OSDN-R9 | Waived | agree | Claimed ids are skipped. OSD is read before the claims, and tickets with pending or in-flight rows wait for the next cycle. Five tests, including the race between the two reads. |
| OSDN-R10 | Waived | agree | Snapshots of synced rows without an id are compared after stripping `[Nombre] `; the text comparison runs only when such rows exist. |
| OSDN-R11 | Waived | agree | The service writes only `ticketEvent.createMany` and has no emitter. The test checks no outbox writes. |
| OSDN-R12 | Waived | agree | Same test checks no `ticket.update`/`updateMany` and no notification writes. The service has no email or push dependency. |
| OSDN-R13 | Waived | agree | `externalId: null` filter when the user has a `clientId` or the role Cliente (ticket.service.ts:956, ticket-events.service.ts:72). The portal has no timeline route. |
| OSDN-R14 | Met | agree | Preserve test pins no filter and newest first for a team user. Base returned the full timeline to every caller (`listByTicket(ticketId)`). |
| OSDN-R15 | Waived | agree | A per-ticket try/catch logs ticketId, code and status or error code, never the message. Tests show no note text in the log and that the next ticket is still written. |
| OSDN-R16 | Waived | agree | Follows `links.next`, `meta.last_page` and `meta.total` with `?page=N` on the configured host. With `complete: true` it rejects at 20 pages instead of deciding on part of the list. Eight tests. |

S#:
| S# | Requirements | Verdict | Note |
|---|---|---|---|
| S1 | OSDN-R5 | met | OSD internal notes now reach the Zentik timeline. |
| S2 | OSDN-R2 | met | Hooked to the existing 20-min `tick()` after the drain (sync-dispatcher.service.ts:164-176). See advisory 2 on skipped ticks. |
| S3 | OSDN-R5, R6, R12 | met | Only internal notes are imported; clients are excluded through R13. See advisory 1 on "Solo las ve el equipo". |
| S4 | OSDN-R5, R7, R12, R13, R14 | met | One timeline entry per note, `adminNotes` untouched, no new table, a unique index, and hidden from client users. The UI label is frontend work (advisory 10). |
| S5 | none | n/a | A doc deliverable outside the spec requirements; no requirement cites it. |
| S6 | OSDN-R2, R3, R4 | met | Open tickets plus those resolved or closed in the last 7 days, with a strict cutoff. |
| S7 | OSDN-R8 | met | Old notes are imported with their OSD date. |
| S8 | OSDN-R1 | met | Its own env switch, off unless exactly `true`, read on every tick. |
| S9 | OSDN-R1, R14 | met | Both are `preserve` rows, and their tests pass at base and at HEAD. |

Blockers:
none

Advisories:
1. ticket.service.ts:956 treats a user with no `clientId` and no role as team. AuthGuard lets a user with no membership through without a role (auth.guard.ts:286-287), so that user gets the imported internal notes. The counters endpoint already excludes `!user.roleName` (ticket.controller.ts:94). This exposure existed at base for the timeline and `adminNotes`, and the spec defines a client as having a `clientId` or the role Cliente. Still worth adding `!user.roleName` given S3's "Solo las ve el equipo".
2. `tick()` returns early when a drain is already running (sync-dispatcher.service.ts:165, existing guard). That skips the import for the whole cycle, so a note can take about 40 minutes, not the 20 in S2.
3. Waiver reasons for R2–R10 are "x", "X" and "Unverified", which record no rationale. The R11–R16 reason claims a verifier review. I checked the evidence myself; the waivers only stand in for the missing mutation run.
4. The diff from `base_sha` also carries the document-folders feature (migration 20261214192127_document_folders, src/modules/file/*, src/modules/portal/*). This verification does not cover it. The DOC-* and TKWAIT-* entries in `orphan_tests` belong to other specs.
5. The R10 prefix regex `^\[[^\]]*\] ` (osd-notes-import.service.ts:15) does not strip a name that contains `]`. A snapshot cut to the 10,000-character limit also never matches. In both cases a Zentik note would be imported as an OSD note.
6. Notes with empty text or a non-numeric id are skipped silently (:186). Unreadable dates fall back to the import time (:215). R5 does not state either.
7. A Zentik note whose COMMENT_ADDED row ended `failed` after an ambiguous timeout, but did land in OSD, is not claimed and would be imported. R9 and R10 only cover `synced` rows.
8. A ticket with more than 20 comment pages fails every cycle and never imports (onnix-client.service.ts:30, 357). That is the intended R16 behavior, but it shows only as a per-ticket warning.
9. No test checks the env parsing (app.config.ts:120) for values like `TRUE`, `1` or unset. The getter is correct when read.
10. S4's label "Nota interna de OSD · Ada · 16/12 10:30" belongs to the frontend. The backend sends author, text, date and `externalId` in the timeline; I could not check the rendering from this repo.
11. The migration builds the unique index without CONCURRENTLY, so writes to `ticket_events` are locked while it builds, as risk item 1 acknowledges. The existing `take` limit of 100 in `listByTicket` can push the oldest events, including old imported notes, out of the timeline.

Files reviewed:
- src/modules/sync/osd-notes-import.service.ts
- src/modules/sync/osd-notes-import.service.spec.ts
- src/modules/sync/sync-dispatcher.service.ts
- src/modules/sync/sync-dispatcher.service.spec.ts
- src/modules/sync/onnix-client.service.ts
- src/modules/sync/onnix-client.service.spec.ts
- src/modules/ticket/ticket-events.service.ts
- src/modules/ticket/ticket.service.ts
- src/modules/ticket/ticket-timeline.spec.ts
- src/common/utils/business-time.ts
- prisma/migrations/20261216153500_ticket_event_external_id/migration.sql
