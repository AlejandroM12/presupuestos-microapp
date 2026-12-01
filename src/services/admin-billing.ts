import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";

export const BILLING_PAGE_SIZE = 25;

const DAY = 86_400_000;
const num = (d: { toString(): string }) => Number(d.toString());

const SUB_STATUS = ["PENDING", "ACTIVE", "PAST_DUE", "CANCELLED", "EXPIRED"] as const;
const PAY_STATUS = ["PENDING", "APPROVED", "REJECTED", "REFUNDED", "CANCELLED"] as const;
const PAY_KIND = ["PREMIUM_PACK", "SUBSCRIPTION"] as const;
const WEBHOOK_STATUS = ["RECEIVED", "PROCESSED", "FAILED", "IGNORED"] as const;
const SUB_PLAN = ["MONTHLY", "YEARLY"] as const;

function pick<T extends readonly string[]>(list: T, value: string | undefined): T[number] | "all" {
  return list.find((v) => v === value) ?? "all";
}

export const parseSubStatus = (v?: string) => pick(SUB_STATUS, v);
export const parseSubPlan = (v?: string) => pick(SUB_PLAN, v);
export const parsePayStatus = (v?: string) => pick(PAY_STATUS, v);
export const parsePayKind = (v?: string) => pick(PAY_KIND, v);
export const parseWebhookStatus = (v?: string) => pick(WEBHOOK_STATUS, v);

async function countsBy<T extends string>(
  rows: Promise<{ key: T; count: number }[]>,
  keys: readonly T[],
): Promise<Record<T, number>> {
  const out = Object.fromEntries(keys.map((k) => [k, 0])) as Record<T, number>;
  for (const r of await rows) out[r.key] = r.count;
  return out;
}

export async function listSubscriptions(options: {
  status?: string;
  plan?: string;
  page?: number;
}) {
  const status = parseSubStatus(options.status);
  const plan = parseSubPlan(options.plan);
  const page = options.page ?? 1;
  const where: Prisma.SubscriptionWhereInput = {
    ...(status !== "all" ? { status } : {}),
    ...(plan !== "all" ? { plan } : {}),
  };
  const [total, rows, counts] = await Promise.all([
    db.subscription.count({ where }),
    db.subscription.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * BILLING_PAGE_SIZE,
      take: BILLING_PAGE_SIZE,
      select: {
        id: true,
        plan: true,
        status: true,
        currentPeriodEnd: true,
        canceledAt: true,
        createdAt: true,
        providerSubscriptionId: true,
        user: { select: { id: true, email: true } },
        payments: {
          where: { status: "APPROVED" },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { amount: true, createdAt: true },
        },
      },
    }),
    countsBy(
      db.subscription
        .groupBy({ by: ["status"], _count: { _all: true } })
        .then((g) => g.map((r) => ({ key: r.status, count: r._count._all }))),
      SUB_STATUS,
    ),
  ]);
  return {
    total,
    page,
    pages: Math.max(1, Math.ceil(total / BILLING_PAGE_SIZE)),
    counts,
    items: rows.map((s) => ({
      id: s.id,
      plan: s.plan,
      status: s.status,
      currentPeriodEnd: s.currentPeriodEnd,
      canceledAt: s.canceledAt,
      createdAt: s.createdAt,
      linkedToProvider: s.providerSubscriptionId !== null,
      user: s.user,
      lastCharge: s.payments[0]
        ? { amount: num(s.payments[0].amount), at: s.payments[0].createdAt }
        : null,
    })),
  };
}

export async function listPayments(options: { status?: string; kind?: string; page?: number }) {
  const status = parsePayStatus(options.status);
  const kind = parsePayKind(options.kind);
  const page = options.page ?? 1;
  const where: Prisma.PaymentWhereInput = {
    ...(status !== "all" ? { status } : {}),
    ...(kind !== "all" ? { kind } : {}),
  };
  const [total, rows, counts] = await Promise.all([
    db.payment.count({ where }),
    db.payment.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * BILLING_PAGE_SIZE,
      take: BILLING_PAGE_SIZE,
      select: {
        id: true,
        kind: true,
        status: true,
        providerStatus: true,
        amount: true,
        currency: true,
        providerPaymentId: true,
        createdAt: true,
        user: { select: { id: true, email: true } },
      },
    }),
    countsBy(
      db.payment
        .groupBy({ by: ["status"], _count: { _all: true } })
        .then((g) => g.map((r) => ({ key: r.status, count: r._count._all }))),
      PAY_STATUS,
    ),
  ]);
  return {
    total,
    page,
    pages: Math.max(1, Math.ceil(total / BILLING_PAGE_SIZE)),
    counts,
    items: rows.map((p) => ({ ...p, amount: num(p.amount) })),
  };
}

/** Los eventos se muestran sin su cuerpo: pueden incluir datos del pagador. */
export async function listWebhooks(options: { status?: string; page?: number }) {
  const status = parseWebhookStatus(options.status);
  const page = options.page ?? 1;
  const where: Prisma.WebhookEventWhereInput = status !== "all" ? { status } : {};
  const [total, rows, counts] = await Promise.all([
    db.webhookEvent.count({ where }),
    db.webhookEvent.findMany({
      where,
      orderBy: { receivedAt: "desc" },
      skip: (page - 1) * BILLING_PAGE_SIZE,
      take: BILLING_PAGE_SIZE,
      select: {
        id: true,
        type: true,
        status: true,
        attempts: true,
        error: true,
        receivedAt: true,
        processedAt: true,
      },
    }),
    countsBy(
      db.webhookEvent
        .groupBy({ by: ["status"], _count: { _all: true } })
        .then((g) => g.map((r) => ({ key: r.status, count: r._count._all }))),
      WEBHOOK_STATUS,
    ),
  ]);
  return {
    total,
    page,
    pages: Math.max(1, Math.ceil(total / BILLING_PAGE_SIZE)),
    counts,
    items: rows,
  };
}

export interface ReconciliationIssue {
  key: string;
  label: string;
  count: number;
  /** "error" requiere acción; "warn" puede resolverse solo con el cron. */
  severity: "error" | "warn";
  hint: string;
}

/**
 * Casos que la conciliación debería resolver o que indican una inconsistencia real. Usa las
 * mismas ventanas que `services/billing.ts` (3 min de espera mínima, 30 días Pack, 7 días Pro).
 */
export async function getReconciliation(now: Date = new Date()): Promise<{
  issues: ReconciliationIssue[];
  failedWebhooks24h: number;
}> {
  const minAge = new Date(now.getTime() - 3 * 60_000);
  const [
    pendingPacks,
    approvedPackNoPurchase,
    approvedSubNoLink,
    firstCharge,
    pastDue,
    failedWebhooks,
    staleReceived,
  ] = await Promise.all([
    db.payment.count({
      where: {
        kind: "PREMIUM_PACK",
        status: { in: ["PENDING", "REJECTED"] },
        userId: { not: null },
        createdAt: { gte: new Date(now.getTime() - 30 * DAY), lte: minAge },
      },
    }),
    db.payment.count({
      where: { kind: "PREMIUM_PACK", status: "APPROVED", userId: { not: null }, purchase: null },
    }),
    db.payment.count({
      where: { kind: "SUBSCRIPTION", status: "APPROVED", subscriptionId: null },
    }),
    db.subscription.count({
      where: {
        status: { in: ["PENDING", "ACTIVE"] },
        currentPeriodEnd: null,
        providerSubscriptionId: { not: null },
        userId: { not: null },
        createdAt: { gte: new Date(now.getTime() - 7 * DAY), lte: minAge },
      },
    }),
    db.subscription.count({ where: { status: "PAST_DUE", currentPeriodEnd: { gt: now } } }),
    db.webhookEvent.count({ where: { status: "FAILED" } }),
    db.webhookEvent.count({
      where: { status: "RECEIVED", receivedAt: { lte: new Date(now.getTime() - 15 * 60_000) } },
    }),
  ]);
  const failedWebhooks24h = await db.webhookEvent.count({
    where: { status: "FAILED", receivedAt: { gte: new Date(now.getTime() - DAY) } },
  });

  const issues: ReconciliationIssue[] = [
    {
      key: "approved_pack_without_purchase",
      label: "Pagos de Pack aprobados sin compra registrada",
      count: approvedPackNoPurchase,
      severity: "error",
      hint: "El cliente pagó pero no tiene el Pack. Revisar el pago en Mercado Pago y ejecutar la conciliación.",
    },
    {
      key: "approved_sub_without_subscription",
      label: "Cobros de suscripción aprobados sin suscripción asociada",
      count: approvedSubNoLink,
      severity: "error",
      hint: "Cobro sin vínculo a una suscripción: revisar la referencia externa.",
    },
    {
      key: "failed_webhooks",
      label: "Webhooks con error",
      count: failedWebhooks,
      severity: "error",
      hint: "Mercado Pago reintenta; si persisten, revisar el detalle del error.",
    },
    {
      key: "pending_packs",
      label: "Compras de Pack sin resolver (más de 3 minutos)",
      count: pendingPacks,
      severity: "warn",
      hint: "Las toma el cron de conciliación (ventana de 30 días). Muchas pueden ser intentos abandonados.",
    },
    {
      key: "first_charge",
      label: "Suscripciones sin primer cobro confirmado",
      count: firstCharge,
      severity: "warn",
      hint: "Las concilia el cron durante 7 días; luego vencen como abandonadas.",
    },
    {
      key: "past_due",
      label: "Suscripciones con cobro fallido (en período pagado)",
      count: pastDue,
      severity: "warn",
      hint: "Conservan acceso hasta el fin del período pagado.",
    },
    {
      key: "stale_received",
      label: "Webhooks recibidos sin procesar (más de 15 minutos)",
      count: staleReceived,
      severity: "warn",
      hint: "Pudo interrumpirse el procesamiento; el reintento de Mercado Pago lo retoma.",
    },
  ];
  return { issues, failedWebhooks24h };
}
