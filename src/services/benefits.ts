import {
  benefitExpiry,
  benefitStatus,
  grantBenefitSchema,
  revokeBenefitSchema,
  type BenefitStatus,
} from "@/domain/benefits";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";

export class BenefitError extends Error {
  constructor(
    readonly code: "invalid" | "user_not_found" | "already_active" | "not_found" | "not_revocable",
    message: string,
  ) {
    super(message);
  }
}

/**
 * Otorga una cortesía. No crea pagos ni suscripciones: solo una fila en `access_benefits`, que
 * `loadAccessContext` combina con las compras reales. La operación y su auditoría son atómicas.
 */
export async function grantBenefit(input: {
  email: unknown;
  kind: unknown;
  days: unknown;
  reason: unknown;
  actorId: string;
  now?: Date;
}) {
  const parsed = grantBenefitSchema.safeParse({
    email: input.email,
    kind: input.kind,
    days: input.days,
    reason: input.reason,
  });
  if (!parsed.success) {
    throw new BenefitError("invalid", parsed.error.issues[0]?.message ?? "Datos inválidos");
  }
  const { email, kind, days, reason } = parsed.data;
  const now = input.now ?? new Date();

  const user = await db.user.findUnique({ where: { email }, select: { id: true, email: true } });
  if (!user) throw new BenefitError("user_not_found", "No existe una cuenta con ese email");

  const expiresAt = benefitExpiry(now, days);
  return db.$transaction(async (tx) => {
    // Lock por usuario: evita dos cortesías activas del mismo tipo por solicitudes simultáneas.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${user.id}, 1))`;
    const current = await tx.accessBenefit.findMany({
      where: { userId: user.id, kind, revokedAt: null },
      select: { kind: true, startsAt: true, expiresAt: true, revokedAt: true },
    });
    if (current.some((b) => benefitStatus(b, now) === "active")) {
      throw new BenefitError(
        "already_active",
        "Esa cuenta ya tiene una cortesía vigente de este tipo. Revocala antes de otorgar otra.",
      );
    }
    const benefit = await tx.accessBenefit.create({
      data: { userId: user.id, kind, reason, startsAt: now, expiresAt, grantedById: input.actorId },
    });
    await tx.adminAuditLog.create({
      data: {
        actorId: input.actorId,
        action: "BENEFIT_GRANT",
        targetType: "user",
        targetId: user.id,
        metadata: {
          benefitId: benefit.id,
          email: user.email,
          kind,
          permanent: expiresAt === null,
          expiresAt: expiresAt?.toISOString() ?? null,
          reason,
        },
      },
    });
    return benefit;
  });
}

/** Revoca una cortesía vigente o programada. El historial se conserva (no se borra). */
export async function revokeBenefit(input: {
  benefitId: unknown;
  reason: unknown;
  actorId: string;
  now?: Date;
}) {
  const parsed = revokeBenefitSchema.safeParse({
    benefitId: input.benefitId,
    reason: input.reason,
  });
  if (!parsed.success) {
    throw new BenefitError("invalid", parsed.error.issues[0]?.message ?? "Datos inválidos");
  }
  const now = input.now ?? new Date();
  const { benefitId, reason } = parsed.data;

  return db.$transaction(async (tx) => {
    const benefit = await tx.accessBenefit.findUnique({
      where: { id: benefitId },
      include: { user: { select: { email: true } } },
    });
    if (!benefit) throw new BenefitError("not_found", "Cortesía no encontrada");
    const status = benefitStatus(benefit, now);
    if (status === "revoked" || status === "expired") {
      throw new BenefitError("not_revocable", "Esa cortesía ya no está vigente");
    }
    // Condición en el UPDATE: una revocación simultánea solo prospera una vez.
    const updated = await tx.accessBenefit.updateMany({
      where: { id: benefitId, revokedAt: null },
      data: { revokedAt: now, revokedById: input.actorId, revokeReason: reason },
    });
    if (updated.count === 0)
      throw new BenefitError("not_revocable", "Esa cortesía ya fue revocada");
    await tx.adminAuditLog.create({
      data: {
        actorId: input.actorId,
        action: "BENEFIT_REVOKE",
        targetType: "user",
        targetId: benefit.userId,
        metadata: {
          benefitId,
          email: benefit.user.email,
          kind: benefit.kind,
          reason,
        },
      },
    });
    return { id: benefitId, userId: benefit.userId };
  });
}

export const BENEFIT_PAGE_SIZE = 20;

export type BenefitFilter = "all" | BenefitStatus;

/** Condición de Prisma equivalente a `benefitStatus` para filtrar en la base. */
export function benefitStatusWhere(
  status: BenefitFilter,
  now: Date,
): Prisma.AccessBenefitWhereInput {
  switch (status) {
    case "active":
      return {
        revokedAt: null,
        startsAt: { lte: now },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      };
    case "scheduled":
      return { revokedAt: null, startsAt: { gt: now } };
    case "expired":
      return { revokedAt: null, expiresAt: { lte: now } };
    case "revoked":
      return { revokedAt: { not: null } };
    default:
      return {};
  }
}

export async function listBenefits(options: { status?: BenefitFilter; page?: number; now?: Date }) {
  const now = options.now ?? new Date();
  const where = benefitStatusWhere(options.status ?? "all", now);
  const page = Math.max(1, options.page ?? 1);
  const [total, rows] = await Promise.all([
    db.accessBenefit.count({ where }),
    db.accessBenefit.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * BENEFIT_PAGE_SIZE,
      take: BENEFIT_PAGE_SIZE,
      include: {
        user: { select: { id: true, email: true } },
        grantedBy: { select: { email: true } },
        revokedBy: { select: { email: true } },
      },
    }),
  ]);
  return {
    total,
    page,
    pages: Math.max(1, Math.ceil(total / BENEFIT_PAGE_SIZE)),
    items: rows.map((b) => ({ ...b, status: benefitStatus(b, now) })),
  };
}
