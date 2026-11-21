import { isSubscriptionActive, type SubscriptionLike } from "./subscription";

export type PaymentRecordStatus = "APPROVED" | "REJECTED" | "CANCELLED" | "REFUNDED" | "PENDING";

/**
 * Estado que se muestra en /pago/resultado. Surge siempre de nuestros registros, nunca de los
 * parámetros de la URL:
 * - `approved`: acceso otorgado.
 * - `pending`: pago o primer cobro todavía sin aprobar.
 * - `rejected`: el proveedor rechazó o canceló el pago.
 * - `error`: no hay registro de la compra o no se pudo consultar al proveedor.
 */
export type PaymentResultState = "approved" | "pending" | "rejected" | "error";

export interface ResultInput {
  kind: "pack" | "pro";
  /** Último pago del Pack del usuario (solo para `pack`). */
  pack: { status: PaymentRecordStatus } | null;
  /** Suscripción más relevante del usuario (solo para `pro`). */
  subscription: SubscriptionLike | null;
  /** Último cobro registrado de esa suscripción (para distinguir espera de rechazo). */
  subscriptionCharge?: { status: PaymentRecordStatus } | null;
  /** La consulta al proveedor falló en este intento. */
  checkFailed: boolean;
}

export function resolvePaymentResult(
  input: ResultInput,
  now: Date = new Date(),
): PaymentResultState {
  if (input.kind === "pro") {
    const sub = input.subscription;
    if (sub && isSubscriptionActive(sub, now)) return "approved";
    if (input.checkFailed) return "error";
    if (!sub) return "error";
    const charge = input.subscriptionCharge?.status;
    return charge === "REJECTED" || charge === "CANCELLED" ? "rejected" : "pending";
  }
  const status = input.pack?.status;
  if (status === "APPROVED") return "approved";
  if (input.checkFailed) return "error";
  if (!status) return "error";
  if (status === "REJECTED" || status === "CANCELLED") return "rejected";
  return "pending";
}
