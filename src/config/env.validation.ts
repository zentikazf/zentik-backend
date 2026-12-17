import { z } from 'zod';

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'staging', 'production']).default('development'),
  PORT: z.coerce.number().default(3001),
  API_URL: z.string().url().default('http://localhost:3001'),
  WEB_URL: z.string().default('http://localhost:3002'),
  API_PREFIX: z.string().default('/api/v1'),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.string().url(),
  // === Cookie de sesión same-site (migración a subdominios app./api.) ===
  // Feature flag del cutover a cookie-only. `false` (default): comportamiento
  // cross-site actual (cookie plana + SameSite=none en prod). `true` (post-migración
  // same-site): prefijo __Host- + SameSite=Lax. Se flipea SIN deploy de código;
  // rollback instantáneo volviéndolo a `false`.
  COOKIE_SAMESITE_LAX: z.enum(['true', 'false']).default('false'),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GITHUB_CLIENT_ID: z.string().optional(),
  GITHUB_CLIENT_SECRET: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default('Zentikk <noreply@zentikk.com>'),
  STORAGE_ENDPOINT: z.string().optional(),
  STORAGE_ACCESS_KEY: z.string().optional(),
  STORAGE_SECRET_KEY: z.string().optional(),
  STORAGE_BUCKET: z.string().default('zentik-files'),
  STORAGE_REGION: z.string().default('us-east-1'),
  SENTRY_DSN: z.string().optional(),
  LOG_LEVEL: z.enum(['error', 'warn', 'info', 'debug']).default('debug'),

  // Rate-limit / trust proxy (#45): NO tiene variables de entorno. El hop count
  // de Railway y los umbrales del contador de duplicados son constantes en el
  // código (#46 R2/R3): no cambian entre entornos, y como env se podían pisar en
  // silencio desde el panel. Ver common/throttler/throttler.config.ts y
  // common/middleware/duplicate-request.middleware.ts.

  // Prisma $transaction tunables. Default seguro para dev con BD remota (Railway):
  // 15s para tx que hacen 6-10 queries secuenciales con latencia ~300ms. En prod
  // (Railway<->Railway, latencia ~5ms) podes bajar via env vars sin recompilar.
  PRISMA_TX_TIMEOUT_MS: z.coerce.number().default(15000),
  PRISMA_TX_MAX_WAIT_MS: z.coerce.number().default(10000),

  // === Admin MCP Chat (feature #8) ===
  // URL completa del MCP HTTP (incluye /mcp suffix). Ejemplo:
  //   https://zentikazf-mcp-production.up.railway.app/mcp
  MCP_BASE_URL: z.string().url(),
  // Timeout por call HTTP al MCP (ms).
  MCP_HTTP_TIMEOUT_MS: z.coerce.number().default(15000),
  // TTL del cache de tools/list (segundos).
  MCP_TOOLS_CACHE_TTL_SEC: z.coerce.number().default(300),

  // LLM provider: openrouter | deepseek | openai | qwen (todos via SDK openai).
  LLM_PROVIDER: z.enum(['openrouter', 'deepseek', 'openai', 'qwen']).default('openrouter'),
  // Override explicito del baseURL del provider (opcional; el factory aplica defaults).
  LLM_BASE_URL: z.string().url().optional(),
  // API key del provider LLM. SECRETA - nunca commitear.
  LLM_API_KEY: z.string().min(1),
  // Modelo a usar (formato vendor/modelo en OpenRouter, ej. anthropic/claude-sonnet-4-5).
  LLM_MODEL: z.string().default('anthropic/claude-sonnet-4-5'),
  // Max output tokens por turno del LLM.
  LLM_MAX_TOKENS: z.coerce.number().default(4096),
  // Max iteraciones del loop tool_use <-> tool_result por turno.
  LLM_MAX_ITERATIONS: z.coerce.number().default(6),
  // Timeout total por call al LLM (ms).
  LLM_TIMEOUT_MS: z.coerce.number().default(30000),

  // Rate limits del endpoint /admin/mcp/chat por usuario.
  ADMIN_MCP_RATE_LIMIT_PER_MINUTE: z.coerce.number().default(30),
  ADMIN_MCP_RATE_LIMIT_PER_DAY: z.coerce.number().default(200),

  // === Sync Onnix (feature #13) ===
  // Feature flag maestro. Con `false` (default) la app arranca SIN las credenciales
  // Onnix y todos los caminos de sync hacen early-return (no cron, no @OnEvent, no
  // drain). Por eso BASE_URL/EMAIL/PASSWORD son `.optional()`: NO pueden romper el
  // boot en dev/CI sin Onnix. La presencia de secretos se valida en runtime al
  // primer uso SOLO cuando el flag esta on (ver OnnixClientService).
  ONNIX_SYNC_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  ONNIX_BASE_URL: z.string().url().optional(),
  ONNIX_EMAIL: z.string().optional(),
  ONNIX_PASSWORD: z.string().optional(),
  // Modo simulacro (opt-in, default false). Con `true` el drenador corre TODO el
  // pipeline (gate org, claim, mapeo, ordering, build del body) pero NO hace el
  // POST real a Onnix: loggea el body resuelto (solo ids de mapeo + slug + traceId)
  // y marca la fila terminal-no-loop. Permite validar el pipeline en produccion sin
  // escribir en Onnix (que no tiene endpoint de borrado). Ortogonal a ENABLED:
  // requiere ENABLED=true para que el pipeline corra.
  ONNIX_SYNC_DRY_RUN: z.string().optional(),
  // Importar notas internas de OSD al historial del ticket (OSDN-R1). Opt-in: solo
  // `true` lo prende; ausente o cualquier otro valor lo deja apagado.
  ONNIX_NOTES_IMPORT_ENABLED: z.string().optional(),
  // Scoping multi-tenant: CSV de org cuids habilitadas para sync Onnix. Opcional;
  // si esta vacia/ausente, el outbox no captura tickets de ninguna organizacion.
  ONNIX_SYNC_ORG_IDS: z.string().optional(),
  // Timeout por call HTTP a Onnix (ms) — molde de MCP_HTTP_TIMEOUT_MS.
  ONNIX_HTTP_TIMEOUT_MS: z.coerce.number().default(15000),
  // ONNIX_SYNC_CRON se retiro a proposito: la cadencia del drenador vive fija en
  // el codigo (SYNC_CRON de sync-dispatcher.service.ts, cada 20 min). Si quedo
  // seteada en Railway es inofensiva — el schema no es `.strict()`, asi que Zod
  // descarta las claves que sobran.
  // Cap de filas drenadas por ciclo (batch size).
  //
  // `.int().positive()` NO es cosmetico (#51 FIX 11): `z.coerce.number()` convierte
  // '' en 0, asi que una var DEFINIDA PERO VACIA en Railway (el tipico "la cree y la
  // deje en blanco") pasaba el boot y el claim corria con LIMIT 0 — la sync quedaba
  // MUERTA en silencio, sin un solo error, hasta que alguien mirara la DLQ. Con
  // `.positive()` el boot rompe fuerte y se arregla en 30 segundos. Preferimos
  // romper a degradar: un contenedor que no levanta se ve; una cola que no drena, no.
  ONNIX_SYNC_BATCH_SIZE: z.coerce.number().int().positive().default(50),
  // Cap de reintentos antes de marcar la fila failed (R32).
  //
  // Default 8 (era 3, subido en #51 FIX 11): con los reintentos ahora ESPACIADOS por
  // backoff, 3 intentos se consumen en minutos. Una caida de OSD de un par de
  // minutos —o un redeploy suyo— mandaba la cola ENTERA a la DLQ, y recuperarla es
  // trabajo manual. 8 le da a la ventana de reintentos margen de horas sin cambiar
  // nada estructural. El presupuesto ademas ahora se gasta un poco mas rapido: el
  // rescate de lock vencido cuenta como intento (FIX 7) y el requeue de un
  // COMMENT_ADDED arranca en 1 (FIX 6). Mismo `.int().positive()` que arriba: un 0
  // haria que TODA fila cayera a `failed` en el primer fallo transitorio.
  ONNIX_SYNC_MAX_ATTEMPTS: z.coerce.number().int().positive().default(8),
  // Reclamacion de filas in_flight colgadas (ms): un lock mas viejo que esto
  // vuelve a ser elegible (cubre crash entre claim y markSynced).
  ONNIX_SYNC_STALE_LOCK_MS: z.coerce.number().default(120000),
  // TTL del cache de catalogos Onnix (segundos) — R20.
  ONNIX_CATALOG_CACHE_TTL_SEC: z.coerce.number().default(600),
  // Umbral de alerta DLQ por edad del mensaje failed mas viejo (minutos) — R44.
  ONNIX_DLQ_MAX_AGE_MIN: z.coerce.number().default(1440),
  // Debounce del drain-on-enqueue (#50 R4.1): ventana para agrupar una rafaga de
  // mensajes en UN solo drenado. Baja la latencia de horas a segundos sin pegarle
  // a Onnix un POST por mensaje. Default 3000 (rango pedido: 2-5s).
  // `.int().positive()` (#51 FIX 11): una var vacia coercionaba a 0 y el debounce
  // degradaba a "un drenado por cada mensaje", justo lo que la ventana viene a
  // evitar — y encima en silencio.
  ONNIX_SYNC_DRAIN_DEBOUNCE_MS: z.coerce.number().int().positive().default(3000),

  // === Botmaker Billing (feature #23) ===
  // Feature flag maestro (molde Onnix). Con `false` (default) BASE_URL/ACCESS_TOKEN son opcionales:
  // el boot NO puede romper sin credenciales Botmaker (dev/CI). La presencia de secretos se valida
  // en runtime al primer uso SOLO cuando el flag esta on (ver BotmakerClientService).
  BOTMAKER_BILLING_ENABLED: z.enum(['true', 'false']).default('false'),
  BOTMAKER_BASE_URL: z.string().url().optional(),
  BOTMAKER_ACCESS_TOKEN: z.string().optional(),
  BOTMAKER_HTTP_TIMEOUT_MS: z.coerce.number().default(15000),
  BOTMAKER_CACHE_TTL_SEC: z.coerce.number().default(1800),
  // Tasa USD→PYG simulada (v1). Opcional; si falta, el admin la pega a mano en el preview.
  EXCHANGE_RATE_SIMULATED: z.string().optional(),

  // === Motor de SLA con cascada (feature #42 — Fase 1) ===
  // Feature flag maestro. Con `false`/ausente (default) ticket.service y portal.service
  // usan EXACTAMENTE el path de resolución actual (SlaConfig por criticidad) — cero
  // regresión. Con `true` resuelve la cascada contrato→proyecto→cliente→criticidad→
  // "Estándar" y congela `slaPolicyId` + `slaSource` en el ticket.
  // ⚠️ Guardarraíl: NO activar sin una política llamada "Estándar" en la org (ver
  // GET /organizations/:orgId/sla-readiness) — sin ella, los tickets cuya criticidad
  // tampoco tenga política quedan SIN deadlines.
  // `.optional()` (no `.enum`): el flag es opt-in y la app debe arrancar sin la var.
  SLA_CASCADE_ENABLED: z.string().optional(),
});

export type EnvConfig = z.infer<typeof envSchema>;

export function validateEnv() {
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    console.error('Invalid environment variables:', result.error.flatten());
    process.exit(1);
  }
  return result.data;
}
