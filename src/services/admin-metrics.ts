import { computeMrr, ratePercent } from "@/domain/benefits";
import { db } from "@/server/db";
import { benefitStatusWhere } from "./benefits";

const DAY = 86_400_000;

const num = (d: { toString(): string } | null | undefined) => (d ? Number(d.toString()) : 0);

export interface AdminOverview {
  generatedAt: Date;
  users: {
    total: number;
    last7: number;
    last30: number;
    /** Altas por día (UTC) de los últimos 30 días, con ceros incluidos. */
    series: { day: string; count: number }[];
  };
  revenue: {
    /** Pagos APROBADOS reales (Mercado Pago). Las cortesías nunca generan pagos. */
    total: number;
    last30: number;
    thisMonth: number;
    refundedTotal: number;
    packTotal: number;
    subscriptionTotal: number;
    approvedCount: number;
  };
  mrr: { value: number; activeSubscriptions: number };
  plans: {
    proPaid: number;
    packOwners: number;
    courtesyPro: number;
    courtesyPack: number;
  };
  conversion: {
    payers: number;
    payersRate: number | null;
    cohort30Users: number;
    cohort30Payers: number;
    cohort30Rate: number | null;
  };
  activity: {
    quotes30: number;
    downloads30: number;
    activeUsers30: number;
    recentUsers: { id: string; email: string; createdAt: Date; role: string }[];
    recentPayments: {
      id: string;
      kind: string;
      status: string;
      amount: number;
      createdAt: Date;
      email: string | null;
    }[];
    recentAudit: { id: string; action: string; createdAt: Date; actor: string }[];
  };
}

/** Altas por día rellenando con cero los días sin registros. Pura para poder probarla. */
export function fillDailySeries(
  rows: { day: Date | string; count: number }[],
  now: Date,
  days: number,
): { day: string; count: number }[] {
  const byDay = new Map(
    rows.map((r) => [new Date(r.day).toISOString().slice(0, 10), Number(r.count)]),
  );
  const out: { day: string; count: number }[] = [];
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  for (let i = days - 1; i >= 0; i--) {
    const day = new Date(today - i * DAY).toISOString().slice(0, 10);
    out.push({ day, count: byDay.get(day) ?? 0 });
  }
  return out;
}

export async function getAdminOverview(now: Date = new Date()): Promise<AdminOverview> {
  const d7 = new Date(now.getTime() - 7 * DAY);
  const d30 = new Date(now.getTime() - 30 * DAY);
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

  const sumApproved = (where: object = {}) =>
    db.payment.aggregate({
      where: { status: "APPROVED", ...where },
      _sum: { amount: true },
      _count: true,
    });

  const [
    totalUsers,
    users7,
    users30,
    signupRows,
    revTotal,
    rev30,
    revMonth,
    revPack,
    revSub,
    refunded,
    liveSubs,
    proPaid,
    packOwners,
    courtesyPro,
    courtesyPack,
    payerGroups,
    cohort30Users,
    cohort30Payers,
    quotes30,
    downloads30,
    activeUserGroups,
    recentUsers,
    recentPayments,
    recentAudit,
  ] = await Promise.all([
    db.user.count(),
    db.user.count({ where: { createdAt: { gte: d7 } } }),
    db.user.count({ where: { createdAt: { gte: d30 } } }),
    db.$queryRaw<{ day: Date; count: number }[]>`
      SELECT date_trunc('day', "createdAt" AT TIME ZONE 'UTC')::date AS day, count(*)::int AS count
      FROM users WHERE "createdAt" >= ${new Date(now.getTime() - 29 * DAY)} GROUP BY 1`,
    sumApproved(),
    sumApproved({ createdAt: { gte: d30 } }),
    sumApproved({ createdAt: { gte: monthStart } }),
    sumApproved({ kind: "PREMIUM_PACK" }),
    sumApproved({ kind: "SUBSCRIPTION" }),
    db.payment.aggregate({ where: { status: "REFUNDED" }, _sum: { amount: true } }),
    db.subscription.findMany({
      where: { status: "ACTIVE", currentPeriodEnd: { gt: now } },
      select: {
        plan: true,
        status: true,
        currentPeriodEnd: true,
        payments: {
          where: { status: "APPROVED" },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { amount: true },
        },
      },
    }),
    db.user.count({
      where: {
        subscriptions: {
          some: {
            status: { in: ["ACTIVE", "PAST_DUE", "CANCELLED"] },
            currentPeriodEnd: { gt: now },
          },
        },
      },
    }),
    db.templatePurchase.count(),
    db.accessBenefit.count({ where: { kind: "PRO", ...benefitStatusWhere("active", now) } }),
    db.accessBenefit.count({
      where: { kind: "PREMIUM_PACK", ...benefitStatusWhere("active", now) },
    }),
    db.payment.groupBy({ by: ["userId"], where: { status: "APPROVED", userId: { not: null } } }),
    db.user.count({ where: { createdAt: { gte: d30 } } }),
    db.user.count({
      where: { createdAt: { gte: d30 }, payments: { some: { status: "APPROVED" } } },
    }),
    db.quote.count({ where: { createdAt: { gte: d30 } } }),
    db.downloadUsage.count({ where: { createdAt: { gte: d30 } } }),
    db.downloadUsage.groupBy({ by: ["userId"], where: { createdAt: { gte: d30 } } }),
    db.user.findMany({
      orderBy: { createdAt: "desc" },
      take: 6,
      select: { id: true, email: true, createdAt: true, role: true },
    }),
    db.payment.findMany({
      orderBy: { createdAt: "desc" },
      take: 6,
      select: {
        id: true,
        kind: true,
        status: true,
        amount: true,
        createdAt: true,
        user: { select: { email: true } },
      },
    }),
    db.adminAuditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 6,
      select: { id: true, action: true, createdAt: true, actor: { select: { email: true } } },
    }),
  ]);

  const mrr = computeMrr(
    liveSubs.map((s) => ({
      plan: s.plan,
      status: s.status,
      currentPeriodEnd: s.currentPeriodEnd,
      lastApprovedAmount: s.payments[0] ? num(s.payments[0].amount) : null,
    })),
    now,
  );

  return {
    generatedAt: now,
    users: {
      total: totalUsers,
      last7: users7,
      last30: users30,
      series: fillDailySeries(signupRows, now, 30),
    },
    revenue: {
      total: num(revTotal._sum.amount),
      last30: num(rev30._sum.amount),
      thisMonth: num(revMonth._sum.amount),
      refundedTotal: num(refunded._sum.amount),
      packTotal: num(revPack._sum.amount),
      subscriptionTotal: num(revSub._sum.amount),
      approvedCount: revTotal._count,
    },
    mrr: { value: mrr, activeSubscriptions: liveSubs.length },
    plans: { proPaid, packOwners, courtesyPro, courtesyPack },
    conversion: {
      payers: payerGroups.length,
      payersRate: ratePercent(payerGroups.length, totalUsers),
      cohort30Users,
      cohort30Payers,
      cohort30Rate: ratePercent(cohort30Payers, cohort30Users),
    },
    activity: {
      quotes30,
      downloads30,
      activeUsers30: activeUserGroups.length,
      recentUsers,
      recentPayments: recentPayments.map((p) => ({
        id: p.id,
        kind: p.kind,
        status: p.status,
        amount: num(p.amount),
        createdAt: p.createdAt,
        email: p.user?.email ?? null,
      })),
      recentAudit: recentAudit.map((a) => ({
        id: a.id,
        action: a.action,
        createdAt: a.createdAt,
        actor: a.actor.email,
      })),
    },
  };
}
