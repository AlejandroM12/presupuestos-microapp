import { benefitStatus, resolveAccessSources, summarizeAccess } from "@/domain/benefits";
import type { Prisma } from "@/generated/prisma/client";
import { periodKey } from "@/domain/subscription";
import { db } from "@/server/db";
import { benefitStatusWhere } from "./benefits";

export const USER_PAGE_SIZE = 25;

export const USER_FILTERS = ["all", "free", "pro", "pack", "courtesy", "admin"] as const;
export type UserFilter = (typeof USER_FILTERS)[number];

export function parseUserFilter(value: string | undefined): UserFilter {
  return USER_FILTERS.find((f) => f === value) ?? "all";
}

export function parsePage(value: string | undefined): number {
  const n = Number.parseInt(value ?? "1", 10);
  return Number.isFinite(n) && n >= 1 && n <= 100_000 ? n : 1;
}

/** Solo comodines inofensivos: la búsqueda es `contains` insensible a mayúsculas sobre email/nombre. */
function cleanQuery(q: string | undefined): string {
  return (q ?? "").trim().slice(0, 100);
}

function filterWhere(filter: UserFilter, now: Date): Prisma.UserWhereInput {
  const paidPro: Prisma.UserWhereInput = {
    subscriptions: {
      some: { status: { in: ["ACTIVE", "PAST_DUE", "CANCELLED"] }, currentPeriodEnd: { gt: now } },
    },
  };
  const courtesy: Prisma.UserWhereInput = {
    benefits: { some: benefitStatusWhere("active", now) },
  };
  switch (filter) {
    case "admin":
      return { role: "ADMIN" };
    case "pro":
      return {
        OR: [
          paidPro,
          { benefits: { some: { kind: "PRO", ...benefitStatusWhere("active", now) } } },
        ],
      };
    case "pack":
      return {
        OR: [
          { purchases: { some: {} } },
          { benefits: { some: { kind: "PREMIUM_PACK", ...benefitStatusWhere("active", now) } } },
        ],
      };
    case "courtesy":
      return courtesy;
    case "free":
      return { AND: [{ NOT: paidPro }, { purchases: { none: {} } }, { NOT: courtesy }] };
    default:
      return {};
  }
}

export async function listUsers(options: {
  q?: string;
  filter?: UserFilter;
  page?: number;
  now?: Date;
}) {
  const now = options.now ?? new Date();
  const q = cleanQuery(options.q);
  const page = options.page ?? 1;
  const where: Prisma.UserWhereInput = {
    AND: [
      filterWhere(options.filter ?? "all", now),
      q
        ? {
            OR: [
              { email: { contains: q, mode: "insensitive" } },
              { name: { contains: q, mode: "insensitive" } },
            ],
          }
        : {},
    ],
  };

  const [total, rows] = await Promise.all([
    db.user.count({ where }),
    db.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * USER_PAGE_SIZE,
      take: USER_PAGE_SIZE,
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
        purchases: { select: { id: true } },
        subscriptions: {
          where: { status: { in: ["ACTIVE", "PAST_DUE", "CANCELLED"] } },
          select: { status: true, currentPeriodEnd: true },
        },
        benefits: {
          where: { revokedAt: null },
          select: { kind: true, startsAt: true, expiresAt: true, revokedAt: true },
        },
        _count: { select: { quotes: true } },
      },
    }),
  ]);

  return {
    total,
    page,
    pages: Math.max(1, Math.ceil(total / USER_PAGE_SIZE)),
    items: rows.map((u) => {
      const sources = resolveAccessSources(
        {
          purchasedPack: u.purchases.length > 0,
          subscriptions: u.subscriptions,
          benefits: u.benefits,
        },
        now,
      );
      return {
        id: u.id,
        email: u.email,
        name: u.name,
        role: u.role,
        createdAt: u.createdAt,
        quotes: u._count.quotes,
        access: summarizeAccess(sources),
      };
    }),
  };
}

export async function getUserDetail(userId: string, now: Date = new Date()) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      emailVerified: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  if (!user) return null;

  const [
    purchases,
    subscriptions,
    payments,
    benefits,
    assignments,
    quoteCount,
    customerCount,
    downloadsMonth,
    downloadsTotal,
    lastDownload,
    audit,
  ] = await Promise.all([
    db.templatePurchase.findMany({
      where: { userId },
      select: { product: true, grantedAt: true, paymentId: true },
    }),
    db.subscription.findMany({ where: { userId }, orderBy: { createdAt: "desc" } }),
    db.payment.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 20 }),
    db.accessBenefit.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      include: { grantedBy: { select: { email: true } }, revokedBy: { select: { email: true } } },
    }),
    db.customTemplateAssignment.findMany({
      where: { userId, revokedAt: null },
      include: { template: { select: { name: true } } },
    }),
    db.quote.count({ where: { userId } }),
    db.customer.count({ where: { userId } }),
    db.downloadUsage.count({ where: { userId, periodKey: periodKey(now) } }),
    db.downloadUsage.count({ where: { userId } }),
    db.downloadUsage.findFirst({
      where: { userId },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
    db.adminAuditLog.findMany({
      where: { targetId: userId },
      orderBy: { createdAt: "desc" },
      take: 15,
      include: { actor: { select: { email: true } } },
    }),
  ]);

  const sources = resolveAccessSources(
    {
      purchasedPack: purchases.length > 0,
      subscriptions: subscriptions.filter((s) =>
        ["ACTIVE", "PAST_DUE", "CANCELLED"].includes(s.status),
      ),
      benefits,
    },
    now,
  );

  return {
    user,
    access: summarizeAccess(sources),
    sources,
    purchases,
    subscriptions,
    payments: payments.map((p) => ({ ...p, amount: Number(p.amount.toString()) })),
    benefits: benefits.map((b) => ({ ...b, status: benefitStatus(b, now) })),
    assignments,
    usage: {
      quotes: quoteCount,
      customers: customerCount,
      downloadsMonth,
      downloadsTotal,
      lastDownloadAt: lastDownload?.createdAt ?? null,
    },
    audit,
  };
}
