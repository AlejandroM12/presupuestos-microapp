import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Clock, XCircle } from "lucide-react";
import { TrackEvent } from "@/components/analytics/track-event";
import { Logo } from "@/components/marketing/logo";
import { PRICING } from "@/lib/config/plans";
import { PaymentStatusPoller } from "@/components/billing/payment-status-poller";
import { RefreshStatusButton } from "@/components/billing/refresh-status-button";
import { buttonVariants } from "@/components/ui/button";
import { getGateway } from "@/integrations/mercadopago";
import { resolvePaymentResult } from "@/domain/payment-result";
import { RateLimiter } from "@/server/rate-limit";
import { requireUser } from "@/server/auth/session";
import {
  latestPackPayment,
  processPaymentNotification,
  reconcileUserPurchase,
} from "@/services/billing";
import {
  currentSubscription,
  latestSubscriptionCharge,
  reconcileUserSubscription,
} from "@/services/subscriptions";

export const metadata: Metadata = { title: "Resultado del pago", robots: { index: false } };

type Params = {
  kind?: string;
  payment_id?: string;
  collection_id?: string;
  preapproval_id?: string;
};

// Cada recarga consulta a Mercado Pago: se acota por persona para no abusar de la API.
const reconcileLimiter = new RateLimiter(8, 30_000);

/**
 * El regreso desde Mercado Pago NO activa nada por sí mismo: se consulta el estado real al
 * proveedor (por el identificador del pago si viene, y siempre por nuestra referencia
 * persistida) y solo entonces cambia el estado. Lo que se muestra surge de nuestros registros.
 */
export default async function ResultPage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requireUser("/dashboard");
  const params = await searchParams;
  const paymentId = params.payment_id ?? params.collection_id;

  const isPro = params.kind === "pro";
  const kind = isPro ? "pro" : "pack";
  let checkFailed = false;
  if (getGateway() && reconcileLimiter.check(user.id).allowed) {
    try {
      if (isPro && params.preapproval_id && /^[\w-]{1,64}$/.test(params.preapproval_id)) {
        await reconcileUserSubscription(user.id, params.preapproval_id);
      }
      if (paymentId && /^\d{1,20}$/.test(paymentId)) {
        await processPaymentNotification(paymentId, { onlyForUserId: user.id });
      }
    } catch (error) {
      checkFailed = true;
      console.error("return_reconcile_failed", error instanceof Error ? error.message : "unknown");
    }
    // Sin depender de la URL: se consulta por la referencia que guardamos al iniciar la compra.
    if (!(await reconcileUserPurchase(user.id, kind))) checkFailed = true;
  }

  // Datos de la compra confirmada para la medición (solo identificador opaco, plan e importe).
  let conversion: { id: string; plan: string; value: number } | null = null;
  const pack = isPro ? null : await latestPackPayment(user.id);
  const sub = isPro ? await currentSubscription(user.id) : null;
  const charge = sub ? await latestSubscriptionCharge(sub.id) : null;
  if (isPro && sub) {
    conversion = {
      id: sub.id,
      plan: sub.plan === "YEARLY" ? "pro_yearly" : "pro_monthly",
      value: sub.plan === "YEARLY" ? PRICING.proYearly : PRICING.proMonthly,
    };
  } else if (pack) {
    conversion = { id: pack.id, plan: "pack", value: PRICING.premiumPack };
  }
  const state = resolvePaymentResult({
    kind,
    pack,
    subscription: sub,
    subscriptionCharge: charge,
    checkFailed,
  });
  const product = isPro ? "plan Pro" : "Pack Premium";

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex h-16 w-full max-w-6xl items-center px-4 sm:px-6">
        <Logo />
      </header>
      <main className="flex flex-1 items-start justify-center px-4 pb-16 pt-8">
        <div
          className="w-full max-w-md rounded-2xl border border-border bg-white p-8 text-center"
          data-testid="payment-result"
          data-state={state}
        >
          {state === "approved" ? (
            <>
              {/* La compra se informa SOLO cuando nuestros registros la confirman (no por visitar la URL de éxito). */}
              {conversion && (
                <TrackEvent
                  name="purchase"
                  once={`purchase_${conversion.id}`}
                  params={{
                    plan: conversion.plan,
                    value: conversion.value,
                    currency: "ARS",
                    transaction_id: conversion.id,
                  }}
                />
              )}
              <CheckCircle2 className="mx-auto size-10 text-brand" aria-hidden />
              <h1 className="mt-4 font-display text-2xl font-semibold text-ink">
                ¡{isPro ? "Plan Pro activado" : "Pack Premium activado"}!
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {isPro
                  ? "Ya tenés todos los diseños, historial en la nube, dashboard y descargas con uso razonable. Te enviamos un correo con el detalle."
                  : "Ya podés usar los 5 diseños premium y descargar sin la marca de AtajoLab. Te enviamos un correo como comprobante."}
              </p>
              <div className="mt-6 flex flex-col gap-3">
                <Link href="/crear" className={buttonVariants({ size: "lg", className: "h-11" })}>
                  Crear mi primer presupuesto
                </Link>
                <Link
                  href="/dashboard/plantillas"
                  className={buttonVariants({ variant: "outline", size: "lg", className: "h-11" })}
                >
                  Explorar plantillas
                </Link>
              </div>
            </>
          ) : state === "rejected" ? (
            <>
              <XCircle className="mx-auto size-10 text-destructive" aria-hidden />
              <h1 className="mt-4 font-display text-2xl font-semibold text-ink">
                No se pudo completar el pago
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {isPro
                  ? "Mercado Pago rechazó el primer cobro de tu suscripción. No se acreditó ningún cargo y no activamos Pro. Podés revisar tu medio de pago o intentarlo de nuevo desde Mi plan."
                  : "No se realizó ningún cargo. Podés intentarlo de nuevo con otro medio de pago desde Mi plan."}
              </p>
              <Link
                href="/dashboard/plan"
                className={buttonVariants({ size: "lg", className: "mt-6 h-11" })}
              >
                Ir a Mi plan
              </Link>
            </>
          ) : state === "error" ? (
            <>
              <AlertTriangle className="mx-auto size-10 text-destructive" aria-hidden />
              <h1 className="mt-4 font-display text-2xl font-semibold text-ink">
                No pudimos confirmar el estado
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {getGateway()
                  ? "No logramos consultar a Mercado Pago o no encontramos una compra reciente. Si pagaste, no pagues de nuevo: volvé a consultar en unos minutos o revisá Mi plan."
                  : "Los pagos no están disponibles en este momento. Si pagaste, no pagues de nuevo: escribinos y lo resolvemos."}
              </p>
              <RefreshStatusButton />
              <Link
                href="/dashboard/plan"
                className={buttonVariants({ variant: "ghost", size: "lg", className: "mt-2 h-11" })}
              >
                Ir a Mi plan
              </Link>
            </>
          ) : (
            <>
              <Clock className="mx-auto size-10 text-muted-foreground" aria-hidden />
              <h1 className="mt-4 font-display text-2xl font-semibold text-ink">
                {isPro ? "Esperando el primer cobro" : "Estamos confirmando tu pago"}
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {isPro
                  ? "Autorizaste la suscripción. Mercado Pago cobra la primera cuota hasta aproximadamente una hora después de la autorización, y recién entonces activamos tu plan Pro. No hace falta que hagas nada ni que dejes esta página abierta: te enviamos un correo cuando esté activo."
                  : `Puede demorar unos minutos (más si elegiste un medio de pago en efectivo). No hace falta que hagas nada: activamos tu ${product} apenas Mercado Pago lo confirme y te avisamos por correo.`}
              </p>
              <PaymentStatusPoller />
              <RefreshStatusButton />
              <p className="mt-3 text-xs text-muted-foreground">
                Volver a consultar no genera otro pago ni otra suscripción.
              </p>
              <Link
                href="/crear"
                className={buttonVariants({ variant: "ghost", size: "lg", className: "mt-2 h-11" })}
              >
                Volver al editor
              </Link>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
