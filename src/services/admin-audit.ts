import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";

export const AUDIT_PAGE_SIZE = 30;

export const AUDIT_ACTIONS = [
  "TEMPLATE_CREATE",
  "TEMPLATE_UPDATE",
  "TEMPLATE_ACTIVATE",
  "TEMPLATE_ARCHIVE",
  "TEMPLATE_DUPLICATE",
  "ASSIGNMENT_GRANT",
  "ASSIGNMENT_REVOKE",
  "BENEFIT_GRANT",
  "BENEFIT_REVOKE",
  "USER_VIEW",
  "ADMIN_ROLE_GRANT",
  "ADMIN_ROLE_REVOKE",
] as const;
export type AuditActionFilter = (typeof AUDIT_ACTIONS)[number] | "all";

export const AUDIT_LABEL: Record<(typeof AUDIT_ACTIONS)[number], string> = {
  TEMPLATE_CREATE: "Plantilla creada",
  TEMPLATE_UPDATE: "Plantilla editada",
  TEMPLATE_ACTIVATE: "Plantilla activada",
  TEMPLATE_ARCHIVE: "Plantilla archivada",
  TEMPLATE_DUPLICATE: "Plantilla duplicada",
  ASSIGNMENT_GRANT: "Plantilla asignada",
  ASSIGNMENT_REVOKE: "Plantilla revocada",
  BENEFIT_GRANT: "Cortesía otorgada",
  BENEFIT_REVOKE: "Cortesía revocada",
  USER_VIEW: "Ficha de usuario consultada",
  ADMIN_ROLE_GRANT: "Rol ADMIN otorgado",
  ADMIN_ROLE_REVOKE: "Rol ADMIN quitado",
};

export function parseAuditAction(value: string | undefined): AuditActionFilter {
  return AUDIT_ACTIONS.find((a) => a === value) ?? "all";
}

/** Solo se muestran claves conocidas y de texto corto: el metadata nunca se vuelca completo. */
const SAFE_META = ["email", "kind", "permanent", "expiresAt", "reason", "name", "slug", "via"];

export function summarizeMetadata(metadata: unknown): string {
  if (!metadata || typeof metadata !== "object") return "";
  const m = metadata as Record<string, unknown>;
  return SAFE_META.filter((k) => m[k] !== undefined && m[k] !== null)
    .map((k) => `${k}: ${String(m[k]).slice(0, 120)}`)
    .join(" · ");
}

export async function listAudit(options: { action?: string; page?: number }) {
  const action = parseAuditAction(options.action);
  const page = options.page ?? 1;
  const where: Prisma.AdminAuditLogWhereInput = action !== "all" ? { action } : {};
  const [total, items] = await Promise.all([
    db.adminAuditLog.count({ where }),
    db.adminAuditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * AUDIT_PAGE_SIZE,
      take: AUDIT_PAGE_SIZE,
      include: { actor: { select: { email: true } } },
    }),
  ]);
  return { total, page, pages: Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE)), items };
}

/** Registra la consulta de una ficha de usuario (datos personales de un cliente). */
export async function recordUserView(actorId: string, userId: string) {
  await db.adminAuditLog.create({
    data: { actorId, action: "USER_VIEW", targetType: "user", targetId: userId, metadata: {} },
  });
}
