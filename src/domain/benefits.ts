import { z } from "zod";
import { isSubscriptionActive, type SubscriptionLike } from "./subscription";

export type BenefitKindValue = "PRO" | "PREMIUM_PACK";

export const BENEFIT_LABEL: Record<BenefitKindValue, string> = {
  PRO: "Pro",
  PREMIUM_PACK: "Pack Premium",
};

export interface BenefitLike {
  kind: BenefitKindValue;
  startsAt: Date;
  expiresAt: Date | null;
  revokedAt: Date | null;
}

export type BenefitStatus = "active" | "scheduled" | "expired" | "revoked";

/** Estado de una cortesía: la revocación prevalece; luego la ventana [startsAt, expiresAt). */
export function benefitStatus(benefit: BenefitLike, now: Date = new Date()): BenefitStatus {
  if (benefit.revokedAt) return "revoked";
  if (benefit.startsAt.getTime() > now.getTime()) return "scheduled";
  if (benefit.expiresAt && benefit.expiresAt.getTime() <= now.getTime()) return "expired";
  return "active";
}

export function isBenefitActive(benefit: BenefitLike, now: Date = new Date()): boolean {
  return benefitStatus(benefit, now) === "active";
}

export interface AccessSources {
  /** Compró el Pack (pago real). */
  purchasedPack: boolean;
  /** Suscripción Pro real vigente. */
  subscriptionPro: boolean;
  /** Cortesía Pro vigente. */
  courtesyPro: boolean;
  /** Cortesía Pack vigente. */
  courtesyPack: boolean;
  /** Vencimiento de la cortesía Pro vigente más lejana (null = permanente o sin cortesía). */
  courtesyProUntil: Date | null;
  courtesyPackUntil: Date | null;
}

/**
 * Combina compras reales y cortesías. Es la única regla de «quién tiene qué»: la usan tanto
 * la resolución de entitlements como el panel de administración.
 */
export function resolveAccessSources(
  input: {
    purchasedPack: boolean;
    subscriptions: SubscriptionLike[];
    benefits: BenefitLike[];
  },
  now: Date = new Date(),
): AccessSources {
  const active = input.benefits.filter((b) => isBenefitActive(b, now));
  const pick = (kind: BenefitKindValue) => {
    const list = active.filter((b) => b.kind === kind);
    if (list.length === 0) return { has: false, until: null as Date | null };
    // Una cortesía permanente (sin vencimiento) prevalece sobre las temporales.
    if (list.some((b) => b.expiresAt === null)) return { has: true, until: null };
    const until = new Date(Math.max(...list.map((b) => b.expiresAt!.getTime())));
    return { has: true, until };
  };
  const pro = pick("PRO");
  const pack = pick("PREMIUM_PACK");
  return {
    purchasedPack: input.purchasedPack,
    subscriptionPro: input.subscriptions.some((s) => isSubscriptionActive(s, now)),
    courtesyPro: pro.has,
    courtesyPack: pack.has,
    courtesyProUntil: pro.until,
    courtesyPackUntil: pack.until,
  };
}

export type AccessOrigin = "subscription" | "purchase" | "courtesy" | "none";

export interface PlanSummary {
  plan: "free" | "pack" | "pro";
  /** Cómo se obtiene el plan efectivo. Con varias fuentes se informan todas. */
  origins: AccessOrigin[];
}

export function summarizeAccess(s: AccessSources): PlanSummary {
  if (s.subscriptionPro || s.courtesyPro) {
    const origins: AccessOrigin[] = [];
    if (s.subscriptionPro) origins.push("subscription");
    if (s.courtesyPro) origins.push("courtesy");
    return { plan: "pro", origins };
  }
  if (s.purchasedPack || s.courtesyPack) {
    const origins: AccessOrigin[] = [];
    if (s.purchasedPack) origins.push("purchase");
    if (s.courtesyPack) origins.push("courtesy");
    return { plan: "pack", origins };
  }
  return { plan: "free", origins: ["none"] };
}

export const ORIGIN_LABEL: Record<AccessOrigin, string> = {
  subscription: "Suscripción paga",
  purchase: "Compra paga",
  courtesy: "Cortesía",
  none: "—",
};

export const PLAN_LABEL = { free: "Gratis", pack: "Pack Premium", pro: "Pro" } as const;

const MAX_COURTESY_DAYS = 3650;

export const grantBenefitSchema = z
  .object({
    email: z.string().trim().toLowerCase().pipe(z.email("Ingresá un email válido")),
    kind: z.enum(["PRO", "PREMIUM_PACK"], "Elegí un beneficio válido"),
    /** Null = permanente. */
    days: z
      .number("Los días deben ser un número entero")
      .int("Los días deben ser un número entero")
      .min(1, "Mínimo 1 día")
      .max(MAX_COURTESY_DAYS, `Máximo ${MAX_COURTESY_DAYS} días`)
      .nullable(),
    reason: z.string().trim().min(5, "Indicá un motivo (mínimo 5 caracteres)").max(300),
  })
  .strict();

export type GrantBenefitInput = z.infer<typeof grantBenefitSchema>;

export const revokeBenefitSchema = z.object({
  benefitId: z.uuid(),
  reason: z.string().trim().min(5, "Indicá un motivo (mínimo 5 caracteres)").max(300),
});

/** Fin de una cortesía temporal: `days` días completos desde `from`. */
export function benefitExpiry(from: Date, days: number | null): Date | null {
  return days === null ? null : new Date(from.getTime() + days * 86_400_000);
}

// ---------------------------------------------------------------------------
// Métricas comerciales (solo datos reales de pagos y suscripciones; sin cortesías)
// ---------------------------------------------------------------------------

export interface MrrSubscription {
  plan: "MONTHLY" | "YEARLY";
  status: SubscriptionLike["status"];
  currentPeriodEnd: Date | null;
  /** Importe del último cobro aprobado de esta suscripción (ARS). Null si no hay ninguno. */
  lastApprovedAmount: number | null;
}

/**
 * MRR = suma mensualizada de las suscripciones reales que seguirán renovándose: estado ACTIVE
 * con período pagado vigente. Las canceladas (acceso hasta fin de período, sin renovación), las
 * vencidas, las pendientes y las que no tienen un cobro aprobado no cuentan. Los planes anuales se
 * dividen por 12. Usa el importe efectivamente cobrado, no el precio de lista actual.
 */
export function computeMrr(subs: MrrSubscription[], now: Date = new Date()): number {
  let total = 0;
  for (const s of subs) {
    if (s.status !== "ACTIVE") continue;
    if (!s.currentPeriodEnd || s.currentPeriodEnd.getTime() <= now.getTime()) continue;
    if (s.lastApprovedAmount === null) continue;
    total += s.plan === "YEARLY" ? s.lastApprovedAmount / 12 : s.lastApprovedAmount;
  }
  return Math.round(total * 100) / 100;
}

/** Porcentaje con un decimal; null si el denominador es cero (no se inventa un valor). */
export function ratePercent(part: number, whole: number): number | null {
  if (whole <= 0) return null;
  return Math.round((part / whole) * 1000) / 10;
}
