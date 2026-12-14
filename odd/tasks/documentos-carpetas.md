# documentos-carpetas

Objective: staff organize documents in a folder tree, in the admin panel and in the client portal; each folder is visible or hidden to the client, and a hidden folder hides everything inside it.
Branch: `feat/documentos-carpetas` (from develop 9d51f0d). Route: SDD; spec in `docs/specs/documentos-carpetas/`; the front (`zentik`) goes by ODD citing the approved IDs. Runner: Jest + jest-junit.

## Specs

- **S1** (owner, 2026-12-14, verbatim): "que se cree carpetas, para que no este todo mesclado los documentos, porfa"
- **S2** (owner, 2026-12-14, verbatim): "así que ahora mismo no lo vemos mezclado, nada mas debemos poder tener mas organizado y formas de ver tanto en el panel del admin para poder administrar correctamente así como tambien por parte del portal ellos puedan verlo tambien organizado"
- **S3** (owner, 2026-12-14, verbatim): "la carpeta de momento solo lo crean los equipos, el cliente tien que ver la carpeta según cada carpeta se marca como visible o no para el cliente;"
- **S4** (owner, 2026-12-14, verbatim): "prefiero arbol, me parece mejora"
- **S5** (owner, 2026-12-14, verbatim, accepting the recommendation "Si un archivo marcado como visible está dentro de una carpeta oculta, ... la carpeta oculta esconda todo lo que tiene adentro"): "la carpeta oculta esconda todo lo que tiene adentro."
- **S6** (owner, 2026-12-14, verbatim, answer to question 1 "¿las carpetas van tanto en los documentos de cada proyecto como en los de cada cliente?"): "cada cliente debe poder tener varias carpetas con sus documentos y dentro de cada carpeta puede haber varias carpetas me explico?"
- **S7** (owner, 2026-12-14, verbatim, answer to "¿Los documentos de cada proyecto también llevan carpetas, con las mismas reglas? Mi propuesta es que sí."): "si vamos hacerle tambien así"
- **S8** (owner, 2026-12-14, verbatim, answer to question 3, whose proposal was: "Las rutas nuevas de carpetas (crear, renombrar, mover, ocultar y borrar) son solo para el equipo: un usuario cliente recibe un error 403. El portal aplica la regla de la carpeta oculta, tanto al listar como al descargar. Las rutas de archivos que ya existen no se tocan acá; las arregla la tarea de la API." with the stated consequence "hasta que se resuelva esa tarea, un cliente que llame a la API directamente podría llegar a un documento oculto, igual que hoy con los archivos ocultos. Lo dejo escrito como riesgo en la spec."): "Perfecto, vamos con eso por favor!"

## Tasks

| ID | Specs | Route | Status | Evidence |
|----|-------|-------|--------|----------|
| T1 | all | inline | in progress | spec draft in `docs/specs/documentos-carpetas/` |
| T2 | DOC-R3, DOC-R16 | inline | done | schema `DocumentFolder` + `File.folderId`, migration `20261214192127_document_folders` applied locally; commit `feat(documentos): tabla de carpetas y folder_id en archivos` (the commit that adds this row cannot hold its own hash; see L9) |
| T3 | DOC-R1, DOC-R2, DOC-R4..DOC-R13, DOC-R17, DOC-R23, DOC-R24 | inline | pending approval | folder service and staff routes |
| T4 | DOC-R14, DOC-R15, DOC-R18, DOC-R27 | inline | pending approval | upload into a folder, move a document, staff tree listing |
| T5 | DOC-R19..DOC-R22, DOC-R25, DOC-R26, DOC-R28 | inline | pending approval | portal listings, portal tree, download check |
| T6 | DOC-R1..DOC-R28 (consumer) | front repo, ODD | pending approval | `zentik` ledger citing the approved IDs: admin tree view and portal tree view |

## Log

- **L1** (2026-12-14, owner's original request, verbatim): "que mejores opciones me das para esto "que se cree carpetas, para que no este todo mesclado los documentos, porfa""
- **L2** (2026-12-14): owner asked to prioritize the documents work ("ahora mismo lo que tenemos que hacer sería darle prioridad a las tareas que tienen que ver con los documentos!") and accepted SDD ("Perfecto, empecemos!"), then ran `/cto-flow:spec documentos-carpetas`. Spec lives in `docs/specs/documentos-carpetas/`.
- **L3** (2026-12-14): `SDD init` opened the gate with `base_sha` fe571ac because the local `develop` branch was stale (origin/develop 9d51f0d). Local `develop` fast-forwarded to 9d51f0d; the gate needs to be reopened by the owner so `base_sha` is the real branch point. Root cause in cto-flow: `init` computes `merge-base HEAD <default>` against the local default branch, not `origin/<default>` (`sdd-commands.mjs:278`).
- **L5** (2026-12-14): the owner removed the first gate folder in their own terminal; `SDD init documentos-carpetas` reopened the gate with `base_sha` 9d51f0d (enforcement: ci).
- **L6** (2026-12-14): the owner reframed the access finding of L4 as a general API gap ("yo creo que es mas bien podría ser un problema de como estamos manejando la api"); it is tracked as its own task in the owner's local Zentik ("Gap de la API: verifica el login pero no los permisos por rol ni por recurso"), outside this ledger.
- **L7** (2026-12-14): owner asked to start ("empieza ya!"). Instead of questions 4 and 5, the open choices went into the spec as `Source: proposed` requirements for the owner to review before approving: folders start hidden (DOC-R3), at most 5 levels (DOC-R10), a folder with content cannot be deleted (DOC-R24, soft delete otherwise). `requirements.md` (DOC-R1..DOC-R28) and `design.md` written; `SDD lint`: ok. Waiting for the owner's approval in their terminal.
- **L8** (2026-12-14): the owner approved the spec in their terminal (commits de6bcd6, edf8caa; `SDD status`: `State: approved`). Engram copy of `sdd/documentos-carpetas/requirements` and `/design` is pending: `mem_save` refused with `session_project_mismatch` (this session belongs to project `zentikk`, the gate expects `zentik-backend`). Next: T2 in a new session that starts with `cto-flow:status`; back up the local DB (`pg_dump`) before `prisma migrate dev`, and stop if it asks to reset.
- **L4** (2026-12-14, explorer map, parent spot-checked `file.controller.ts:209-243`): client visibility is enforced only on the four `/portal/*` document routes (`portal.service.ts:1595-1763`). The staff routes `files/:id`, `files/:id/download`, `files/:id/raw`, `documents/:fileId/download`, `projects/:projectId/files`, `clients/:clientId/documents` and `DELETE files/:id` (hard delete) have only `AuthGuard`, and Cliente users are org members, so today a Cliente user can list and download hidden documents and hard-delete files. A hidden-folder rule enforced only in the portal would be bypassable. No tests exist for `FileService`, `FileController`, `FilePermissionsService` or the portal document methods. The admin lists fetch page 1 only (20 rows; task attachments can push documents out) and are flat; the portal lists are flat. The only tree in the schema is `TicketType` (max 3 levels), whose rule is the opposite (a hidden parent still shows visible children).
- **L9** (2026-12-14, T2, DOC-R3 and DOC-R16, delegated writer): `prisma/schema.prisma` gains `model DocumentFolder` (`document_folders`, `name` VarChar(120), `clientVisible` default `false` for DOC-R3, soft delete `deletedAt`/`deletedById`, indexes `[projectId, deletedAt]`, `[clientId, deletedAt]`, `[parentId]`; self relation `DocumentFolderTree` with `onDelete: Restrict`) and `File.folderId` nullable with no default and `onDelete: SetNull` (DOC-R16: every existing document stays at the root). Schema diff is additions only (52 lines).
  - Safety: `.env` `DATABASE_URL` points to `localhost:5432/zentik`; no `DATABASE_URL`/`DIRECT_URL` in the process environment. Backup before migrating: `C:/Users/cfarias/AppData/Local/Temp/claude/29c666b84836e258/8346f330-1b2e-4447-bfe6-b7fd0febecae/scratchpad/zentik-local-before-t2.dump` (pg_dump `-Fc`, 209171 bytes, `pg_restore -l` lists 57 TABLE DATA entries including `tasks`). `prisma migrate status` before: up to date, 18 migrations.
  - Migration `prisma/migrations/20261214192127_document_folders/migration.sql`, generated with `migrate dev --create-only`, read, then applied with `migrate dev --name document_folders`; no drift and no reset prompt. It is additive only: `ALTER TABLE "files" ADD COLUMN "folder_id" TEXT`, `CREATE TABLE "document_folders"`, 4 `CREATE INDEX`, 7 `ADD CONSTRAINT ... FOREIGN KEY`; no DROP, UPDATE or DELETE.
  - `tasks` rows: 20 before, 20 after (`files`: 0 before, 0 after).
  - Checks: `npx prisma validate`: valid. `npx prisma migrate status`: 19 migrations, "Database schema is up to date!". `npx tsc --noEmit -p tsconfig.json`: exit 0, no errors. `pnpm exec jest --ci`: 125 suites and 1850 tests passed, 0 failed.
  - `migrate dev`'s generate step hit `EPERM` renaming the query engine DLL (a running process holds it); the client JS/types were regenerated (`index.d.ts` contains `DocumentFolder` and `folderId`) and the engine binary is the same 5.22.0 version. A leftover `query_engine-windows.dll.node.tmp24752` sits in `node_modules/.pnpm/@prisma+client@5.22.0_prisma@5.22.0/node_modules/.prisma/client/` (ignored by git).
  - Test-first exception: T2 is schema only, so there is no meaningful runnable RED; the `[DOC-Rn]` tests come in T3-T5.
  - Risk item 1 reversal script, prepared before the deploy. Run it only with the owner's OK, and only after exporting the folders that exist (for example `COPY (SELECT * FROM "document_folders") TO STDOUT WITH CSV HEADER` and `COPY (SELECT "id", "folder_id" FROM "files" WHERE "folder_id" IS NOT NULL) TO STDOUT WITH CSV HEADER`). Reverting the code alone is safe and does not need it: the old code ignores the table and the column.

    ```sql
    BEGIN;
    ALTER TABLE "files" DROP CONSTRAINT IF EXISTS "files_folder_id_fkey";
    DROP INDEX IF EXISTS "files_folder_id_idx";
    ALTER TABLE "files" DROP COLUMN IF EXISTS "folder_id";
    DROP TABLE IF EXISTS "document_folders";
    -- Forget the migration too, so a later deploy of the folders code re-creates
    -- the table and the column with `migrate deploy` instead of assuming they exist.
    DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261214192127_document_folders';
    COMMIT;
    ```
