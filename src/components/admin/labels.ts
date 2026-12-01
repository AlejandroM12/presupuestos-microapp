import type { BenefitStatus } from "@/domain/benefits";

export const PAYMENT_KIND_LABEL = {
  PREMIUM_PACK: "Pack Premium",
  SUBSCRIPTION: "Suscripción Pro",
} as const;

export const PAYMENT_STATUS_LABEL = {
  PENDING: "Pendiente",
  APPROVED: "Aprobado",
  REJECTED: "Rechazado",
  REFUNDED: "Reembolsado",
  CANCELLED: "Cancelado",
} as const;

export const SUB_STATUS_LABEL = {
  PENDING: "Pendiente",
  ACTIVE: "Activa",
  PAST_DUE: "Cobro fallido",
  CANCELLED: "Cancelada",
  EXPIRED: "Vencida",
} as const;

export const SUB_PLAN_LABEL = { MONTHLY: "Mensual", YEARLY: "Anual" } as const;

export const WEBHOOK_STATUS_LABEL = {
  RECEIVED: "Recibido",
  PROCESSED: "Procesado",
  FAILED: "Con error",
  IGNORED: "Ignorado",
} as const;

export const BENEFIT_STATUS_LABEL: Record<BenefitStatus, string> = {
  active: "Vigente",
  scheduled: "Programada",
  expired: "Vencida",
  revoked: "Revocada",
};

type Tone = "neutral" | "ok" | "warn" | "error" | "info" | "brand";

export function paymentTone(status: string): Tone {
  return (
    (
      {
        APPROVED: "ok",
        PENDING: "warn",
        REJECTED: "error",
        REFUNDED: "info",
        CANCELLED: "neutral",
      } as Record<string, Tone>
    )[status] ?? "neutral"
  );
}

export function subscriptionTone(status: string): Tone {
  return (
    (
      {
        ACTIVE: "ok",
        PENDING: "warn",
        PAST_DUE: "error",
        CANCELLED: "neutral",
        EXPIRED: "neutral",
      } as Record<string, Tone>
    )[status] ?? "neutral"
  );
}

export function webhookTone(status: string): Tone {
  return (
    (
      { PROCESSED: "ok", RECEIVED: "warn", FAILED: "error", IGNORED: "neutral" } as Record<
        string,
        Tone
      >
    )[status] ?? "neutral"
  );
}

export function benefitTone(status: BenefitStatus): Tone {
  return { active: "ok", scheduled: "info", expired: "neutral", revoked: "error" }[status] as Tone;
}
