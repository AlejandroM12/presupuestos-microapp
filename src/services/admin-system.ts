import { paymentsEnabled } from "@/integrations/mercadopago";
import { salesAllowlist, salesOpen } from "@/lib/config/sales";
import { db } from "@/server/db";

export type CheckState = "ok" | "warn" | "off";

export interface SystemCheck {
  key: string;
  label: string;
  state: CheckState;
  /** Texto corto, nunca un valor secreto. */
  detail: string;
}

const isSet = (name: string, env: NodeJS.ProcessEnv) => !!env[name]?.trim();

/**
 * Estado de configuración de las integraciones a partir de las variables de entorno. Solo se
 * informa si están definidas (sí/no): jamás se devuelve ni se registra su valor.
 */
export function integrationChecks(env: NodeJS.ProcessEnv = process.env): SystemCheck[] {
  const sales = salesOpen(env)
    ? ({ state: "ok", detail: "Ventas abiertas al público" } as const)
    : salesAllowlist(env).length > 0
      ? ({
          state: "warn",
          detail: `Ventas cerradas; ${salesAllowlist(env).length} cuenta(s) autorizada(s)`,
        } as const)
      : ({ state: "off", detail: "Ventas cerradas" } as const);
  return [
    {
      key: "mercadopago",
      label: "Mercado Pago (credenciales de cobro)",
      state: isSet("MERCADOPAGO_ACCESS_TOKEN", env) ? "ok" : "off",
      detail: isSet("MERCADOPAGO_ACCESS_TOKEN", env)
        ? "Configurado"
        : "Sin credenciales: pagos deshabilitados",
    },
    {
      key: "mp_webhook",
      label: "Mercado Pago (firma del webhook)",
      state: isSet("MERCADOPAGO_WEBHOOK_SECRET", env) ? "ok" : "warn",
      detail: isSet("MERCADOPAGO_WEBHOOK_SECRET", env)
        ? "Configurado"
        : "Sin secreto: los webhooks se rechazan",
    },
    { key: "sales", label: "Compuerta comercial", ...sales },
    {
      key: "email",
      label: "Correo transaccional (Resend)",
      state: isSet("RESEND_API_KEY", env) && isSet("EMAIL_FROM", env) ? "ok" : "off",
      detail:
        isSet("RESEND_API_KEY", env) && isSet("EMAIL_FROM", env)
          ? "Configurado"
          : "Sin credenciales: no se envían correos",
    },
    {
      key: "cron",
      label: "Tarea de conciliación (CRON_SECRET)",
      state: isSet("CRON_SECRET", env) ? "ok" : "warn",
      detail: isSet("CRON_SECRET", env)
        ? "Secreto definido"
        : "Sin secreto: el endpoint de cron responde 401",
    },
    {
      key: "auth",
      label: "Sesiones (AUTH_SECRET)",
      state: isSet("AUTH_SECRET", env) ? "ok" : "warn",
      detail: isSet("AUTH_SECRET", env) ? "Definido" : "No definido",
    },
    {
      key: "analytics",
      label: "Medición de campañas (Meta / TikTok)",
      state: isSet("META_PIXEL_ID", env) || isSet("TIKTOK_PIXEL_ID", env) ? "ok" : "off",
      detail:
        isSet("META_PIXEL_ID", env) || isSet("TIKTOK_PIXEL_ID", env)
          ? "Al menos un pixel configurado"
          : "Sin pixels",
    },
    {
      key: "whatsapp",
      label: "WhatsApp comercial",
      state: isSet("ATAJOLAB_WHATSAPP_E164", env) ? "ok" : "off",
      detail: isSet("ATAJOLAB_WHATSAPP_E164", env)
        ? "Número configurado"
        : "Sin número: los CTA usan correo",
    },
  ];
}

export interface SystemStatus {
  generatedAt: Date;
  database: { ok: boolean; latencyMs: number | null; sizeBytes: number | null };
  migrations: { applied: number; latest: string | null } | null;
  paymentsEnabled: boolean;
  checks: SystemCheck[];
  processes: {
    lastWebhookAt: Date | null;
    lastWebhookProcessedAt: Date | null;
    failedWebhooks24h: number;
    lastPaymentAt: Date | null;
    lastSubscriptionUpdateAt: Date | null;
  };
}

export async function getSystemStatus(now: Date = new Date()): Promise<SystemStatus> {
  const started = Date.now();
  let dbOk = true;
  let size: number | null = null;
  try {
    const r = await db.$queryRaw<
      { size: bigint }[]
    >`SELECT pg_database_size(current_database()) AS size`;
    size = Number(r[0]?.size ?? 0);
  } catch {
    dbOk = false;
  }
  const latency = dbOk ? Date.now() - started : null;

  let migrations: SystemStatus["migrations"] = null;
  try {
    const m = await db.$queryRaw<{ n: number; latest: string | null }[]>`
      SELECT count(*)::int AS n, max(migration_name) AS latest
      FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`;
    migrations = { applied: m[0]?.n ?? 0, latest: m[0]?.latest ?? null };
  } catch {
    migrations = null;
  }

  const [lastHook, lastProcessed, failed24, lastPayment, lastSub] = dbOk
    ? await Promise.all([
        db.webhookEvent.findFirst({
          orderBy: { receivedAt: "desc" },
          select: { receivedAt: true },
        }),
        db.webhookEvent.findFirst({
          where: { status: "PROCESSED" },
          orderBy: { processedAt: "desc" },
          select: { processedAt: true },
        }),
        db.webhookEvent.count({
          where: { status: "FAILED", receivedAt: { gte: new Date(now.getTime() - 86_400_000) } },
        }),
        db.payment.findFirst({ orderBy: { updatedAt: "desc" }, select: { updatedAt: true } }),
        db.subscription.findFirst({ orderBy: { updatedAt: "desc" }, select: { updatedAt: true } }),
      ])
    : [null, null, 0, null, null];

  return {
    generatedAt: now,
    database: { ok: dbOk, latencyMs: latency, sizeBytes: size },
    migrations,
    paymentsEnabled: paymentsEnabled(),
    checks: integrationChecks(),
    processes: {
      lastWebhookAt: lastHook?.receivedAt ?? null,
      lastWebhookProcessedAt: lastProcessed?.processedAt ?? null,
      failedWebhooks24h: failed24,
      lastPaymentAt: lastPayment?.updatedAt ?? null,
      lastSubscriptionUpdateAt: lastSub?.updatedAt ?? null,
    },
  };
}
