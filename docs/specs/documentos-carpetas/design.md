# Diseño: documentos-carpetas

<!-- Solo las secciones `## Risk: item N (...)` entran en el hash de la aprobación. Una por cada ítem declarado en la línea Risk de requirements.md. -->

## Enfoque

Una tabla nueva de carpetas con padre (lista de adyacencia) y una columna `folderId` en `File`. Cada árbol es chico (decenas de carpetas), así que la visibilidad se calcula en memoria: una consulta trae todas las carpetas no borradas del árbol y se arma la rama visible.

**Esquema** (`prisma/schema.prisma`, migración con `prisma migrate dev` en la DB local y `migrate deploy` en el arranque del contenedor):

```prisma
model DocumentFolder {
  id             String    @id @default(cuid())
  organizationId String    @map("organization_id")
  projectId      String?   @map("project_id")   // exactamente uno de projectId / clientId
  clientId       String?   @map("client_id")
  parentId       String?   @map("parent_id")
  name           String    @db.VarChar(120)
  clientVisible  Boolean   @default(false) @map("client_visible")   // DOC-R3
  createdById    String    @map("created_by_id")
  deletedAt      DateTime? @map("deleted_at")                       // DOC-R23 (soft delete)
  deletedById    String?   @map("deleted_by_id")
  createdAt      DateTime  @default(now()) @map("created_at")
  updatedAt      DateTime  @updatedAt @map("updated_at")
  // relaciones: organization (Cascade), project (Cascade), client (Cascade),
  // parent/children (self, onDelete: Restrict), createdBy, deletedBy (SetNull), files
  @@index([projectId, deletedAt])
  @@index([clientId, deletedAt])
  @@index([parentId])
  @@map("document_folders")
}
// File: folderId String? @map("folder_id"), folder DocumentFolder? (onDelete: SetNull), @@index([folderId])
```

La migración es aditiva: `CREATE TABLE document_folders` y `ALTER TABLE files ADD COLUMN folder_id` nullable, sin backfill. Todo documento existente queda con `folder_id = NULL`, es decir en la raíz (DOC-R16). Que haya exactamente uno de `projectId` / `clientId` lo garantiza el servicio, porque solo crea carpetas desde las rutas de proyecto o de cliente.

**Backend**:

- `src/modules/file/document-folder.service.ts` (nuevo):
  - `create(tree, name, parentId?)` cubre DOC-R1 a DOC-R3, DOC-R7 a DOC-R10.
  - `update(folderId, { name?, parentId?, clientVisible? })` cubre DOC-R8 a DOC-R13 y DOC-R17. Mover recalcula el nivel del destino más la altura del subárbol movido (DOC-R10) y rechaza destinos descendientes (DOC-R13).
  - `softDelete(folderId)` cubre DOC-R23 y DOC-R24.
  - `listTree(tree)` cubre DOC-R18 y devuelve `{ folders, documents }` sin límite de filas.
  - `visibleFolderIds(folders)` es una función pura: una carpeta está en la rama visible si está marcada visible y su padre también lo está, o si no tiene padre (DOC-R19). Una carpeta borrada o inexistente no está en la rama visible, así que sus documentos borrados tampoco aparecen.
  - Unicidad del nombre (DOC-R8): se chequea en el servicio, con `trim` y comparación sin mayúsculas, entre hermanas no borradas.
- `src/modules/file/document-folder.controller.ts` (nuevo), todas las rutas con `AuthGuard`:
  - `GET|POST /projects/:projectId/document-folders`, `GET|POST /clients/:clientId/document-folders`.
  - `PATCH /document-folders/:folderId` (nombre, padre con `null` = raíz, visibilidad) y `DELETE /document-folders/:folderId`.
  - `PATCH /documents/:fileId/folder` con `{ folderId: string | null }` (DOC-R15).
  - `GET /projects/:projectId/document-tree` y `GET /clients/:clientId/document-tree` (DOC-R18).
  - Cada ruta, en este orden: chequeo de equipo con la regla de `ticket.controller.ts:94` (DOC-R4); el proyecto, cliente, carpeta o documento debe ser de `user.organizationId`, si no 404 (DOC-R6); y gestor según el árbol: `canManageProjectDocument` en proyectos (DOC-R5), miembro del equipo de la organización en clientes.
- `file.controller.ts` / `file.service.ts`: `POST /projects/:projectId/documents` y `POST /clients/:clientId/documents` aceptan `folderId` opcional por query, como hoy `title` y `description`. Lo validan contra el árbol del destino (DOC-R7, DOC-R14) y `upload()` lo guarda. Sin `folderId` se comporta como hoy (DOC-R27).
- `portal.service.ts` / `portal.controller.ts`:
  - `getProjectDocuments` y `getClientDocuments` (`portal.service.ts:1595`, `:1688`) cargan las carpetas del árbol, descartan los documentos fuera de la rama visible y agregan `folderId` a cada ítem. La forma de la respuesta no cambia salvo por ese campo nuevo (DOC-R19, DOC-R22, DOC-R25, DOC-R28).
  - Rutas nuevas `GET /portal/projects/:projectId/document-folders` y `GET /portal/client-document-folders` devuelven las carpetas de la rama visible con su padre (DOC-R20).
  - `downloadDocument` y `downloadClientDocument` (`:1648`, `:1730`) agregan el chequeo de rama después del de `clientVisible`, con la misma respuesta 403 `NOT_VISIBLE` (DOC-R21, DOC-R26).

**Tests** (Jest + jest-junit, nombres con `[DOC-Rn]`):

- `src/modules/file/__tests__/document-folder.service.spec.ts` y `document-folder.controller.spec.ts` cubren los requisitos `behavioral` del equipo.
- `src/modules/portal/__tests__/portal-document-folders.spec.ts` cubre DOC-R19 a DOC-R22.
- `src/modules/portal/__tests__/portal-documents-preserve.spec.ts` cubre DOC-R25, DOC-R26 y DOC-R28, y `src/modules/file/__tests__/file-upload-preserve.spec.ts` cubre DOC-R27. Los tests `preserve` van en archivos propios que no importan nada nuevo, para que compilen y pasen también en `base_sha`.

**Front** (`zentik`, por ODD, fuera de esta spec): vista de árbol en `projects/[projectId]/files` y `client-documents-section`, y en las dos páginas de documentos del portal. Su ledger cita los IDs `DOC-R*`.

## Alternativa descartada

**Ruta materializada** (`path` y `level` guardados en cada carpeta, como `TicketType`): permite leer los ancestros con una sola consulta, pero mover una carpeta obliga a reescribir el `path` de todo su subárbol dentro de una transacción. Con árboles de decenas de carpetas, cargar el árbol entero y calcular en memoria es más simple y no deja datos derivados que se puedan desincronizar. Tampoco se reusa la regla de `TicketType`, donde una carpeta oculta sigue mostrando a sus hijas visibles: S5 pide lo opuesto.

**Volver a las categorías fijas** (`documentCategory`): no forman un árbol, no tienen visibilidad por carpeta y ya se dejaron de usar.

## Observabilidad

- `Logger.log` en `DocumentFolderService` al crear, renombrar, mover, mostrar u ocultar y borrar una carpeta, y al mover un documento, con el id de la carpeta, el árbol y el usuario.
- Los rechazos `FOLDER_*` son respuestas 4xx normales: no van como error.
- En el portal, `Logger.warn` cuando una descarga se rechaza por rama oculta, con el id del documento y del cliente. Ese caso solo se da si alguien pide un documento que su listado no le mostró.

## Dependency gate

Ninguna.

## Risk: item 1 (migración Prisma en producción: tabla nueva document_folders y columna nueva folder_id en files)

**Qué puede salir mal**: la migración falla en el `migrate deploy` del arranque del contenedor y el backend no levanta. La migración es aditiva y no reescribe datos: crea una tabla y agrega una columna nullable con FK `ON DELETE SET NULL` y un índice. No toca filas existentes, así que no hay pérdida posible.

**Cómo se detecta**: los logs del deploy en Railway y el healthcheck. Antes de mergear se corre `prisma migrate dev` en la DB local (Docker) y la suite completa contra ese esquema.

**Cómo se revierte**:
- Volver a la versión anterior del código deja la tabla y la columna sin usar. El código viejo no las lee, así que es seguro dejarlas.
- Si hace falta sacarlas, se usa un script SQL de reversión preparado antes del deploy y guardado en el ledger: `DROP` de la FK, del índice y de la columna `folder_id`, y `DROP TABLE document_folders`, después de exportar las carpetas que existan. Se corre solo con el OK del dueño.

## Risk: item 2 (decide qué documentos ve el cliente en el portal; las rutas de archivos que ya existen siguen sin chequeo de rol hasta la tarea del gap de la API)

**Qué puede salir mal**:
- Un documento dentro de una carpeta oculta aparece en un listado del portal o se puede descargar desde el portal.
- Un usuario cliente crea, mueve u oculta carpetas.
- Un usuario de otra organización toca un árbol ajeno.

**Cómo se detecta**: los tests de DOC-R4, DOC-R6, DOC-R19, DOC-R21 y DOC-R22, más los `preserve` DOC-R25, DOC-R26 y DOC-R28. Además, una prueba manual en local con un usuario cliente: carpeta oculta con un documento visible adentro; el documento no aparece en el portal y la descarga devuelve 403.

**Límite de seguridad**: si la lógica de carpetas fallara, cada documento sigue necesitando su propia marca `clientVisible` para aparecer en el portal. Una falla solo expondría documentos que el equipo ya había marcado visibles uno por uno.

**Riesgo residual aceptado (S8)**: las rutas que ya existen (`files/:id`, `files/:id/download`, `files/:id/raw`, `documents/:fileId/download`, `projects/:projectId/files`, `clients/:clientId/documents`) siguen sin chequeo de rol. Un usuario cliente que las llame directamente puede llegar a un documento de una carpeta oculta, igual que hoy a un documento oculto. Lo resuelve la tarea "Gap de la API: verifica el login pero no los permisos por rol ni por recurso".

**Cómo se revierte**: volver a la versión anterior del código. Las marcas de visibilidad de las carpetas quedan guardadas y vuelven a aplicarse al redesplegar.

**Ojo con revertir**: el código anterior no conoce las carpetas. Los documentos marcados visibles que estén dentro de una carpeta oculta vuelven a aparecer en el portal mientras dure la reversión. Antes de revertir hay que listarlos: `files` con `client_visible = true` y `folder_id` en una carpeta de rama oculta. Después, el dueño decide si los oculta uno por uno o revierte sabiendo eso.
