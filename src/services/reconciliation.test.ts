import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { computeEntitlements } from "@/domain/entitlements";
import { setMailer, type EmailMessage } from "@/integrations/email/mailer";
import { setGateway } from "@/integrations/mercadopago";
import type { GatewayAuthorizedPayment, GatewayPayment } from "@/integrations/mercadopago/gateway";
import { FakeGateway } from "@/integrations/mercadopago/test-helpers";
import { PRICING } from "@/lib/config/plans";
import { db } from "@/server/db";
import { deleteTestUsers } from "@/test/cleanup";
import { loadAccessContext } from "./access";
import {
  handleWebhookNotification,
  processPaymentNotification,
  reconcilePendingFirstCharges,
  reconcilePendingPacks,
  reconcileUserPurchase,
  startPackCheckout,
} from "./billing";
import { startSubscriptionCheckout } from "./subscriptions";

// Estas pruebas ejercitan el flujo de cobro con las ventas abiertas; la compuerta se prueba aparte.
process.env.SALES_ENABLED = "true";

const enabled = !!process.env.TEST_DATABASE_URL;
const DOMAIN = "@reconcile-test.example";
/** La conciliación horaria ignora intentos recientes (el webhook suele llegar en segundos). */
const LATER = () => new Date(Date.now() + 10 * 60 * 1000);

describe.skipIf(!enabled)("conciliación de pagos (PostgreSQL + Mercado Pago simulado)", () => {
  const gateway = new FakeGateway();
  const sent: EmailMessage[] = [];
  let alice: { id: string; email: string };
  let bob: { id: string; email: string };

  const remote = (reference: string, over: Partial<GatewayPayment> = {}): GatewayPayment => ({
    id: "7001",
    status: "approved",
    externalReference: reference,
    amount: PRICING.premiumPack,
    currency: "ARS",
    payerEmail: null,
    subscriptionId: null,
    ...over,
  });

  async function packCheckout(user: { id: string; email: string }) {
    const { url } = await startPackCheckout(user);
    return url.split("/").pop()!;
  }

  const packAccess = async (userId: string) =>
    computeEntitlements(await loadAccessContext(userId)).templates.includes("ejecutivo");

  beforeAll(async () => {
    const mk = async (n: string) => {
      const email = `${n}${DOMAIN}`;
      return { id: (await db.user.create({ data: { email, passwordHash: "x" } })).id, email };
    };
    alice = await mk("alice");
    bob = await mk("bob");
  });

  beforeEach(() => {
    gateway.payments.clear();
    gateway.authorizedPayments.clear();
    gateway.remoteSubscriptions.clear();
    gateway.preferences.length = 0;
    gateway.subscriptions.length = 0;
    gateway.failSearch = false;
    sent.length = 0;
    setGateway(gateway);
    setMailer({ send: async (m) => void sent.push(m) });
  });

  afterEach(async () => {
    await db.webhookEvent.deleteMany({ where: { provider: "mercadopago" } });
    const where = { userId: { in: [alice.id, bob.id] } };
    await db.templatePurchase.deleteMany({ where });
    await db.payment.deleteMany({ where });
    await db.subscription.deleteMany({ where });
  });

  afterAll(async () => {
    setGateway(undefined);
    setMailer(null);
    await deleteTestUsers(DOMAIN);
  });

  describe("Pack Premium", () => {
    it("webhook perdido y navegador cerrado: la conciliación horaria otorga el acceso y avisa una vez", async () => {
      const reference = await packCheckout(alice);
      gateway.payments.set("7001", remote(reference));
      expect(await packAccess(alice.id)).toBe(false);

      const result = await reconcilePendingPacks({ now: LATER() });
      expect(result).toMatchObject({ checked: 1, applied: 1, failed: 0 });
      expect(await packAccess(alice.id)).toBe(true);
      const payment = await db.payment.findUniqueOrThrow({
        where: { externalReference: reference },
      });
      expect(payment).toMatchObject({ status: "APPROVED", providerPaymentId: "7001" });
      expect(sent).toHaveLength(1);
      expect(sent[0].to).toBe(alice.email);
    });

    it("conciliación tardía: sigue pendiente mientras no haya pago y se otorga cuando aparece", async () => {
      const reference = await packCheckout(alice);
      expect(await reconcilePendingPacks({ now: LATER() })).toMatchObject({ applied: 0 });
      expect(await packAccess(alice.id)).toBe(false);

      gateway.payments.set("7001", remote(reference, { status: "pending" }));
      await reconcilePendingPacks({ now: LATER() });
      expect(await packAccess(alice.id)).toBe(false);

      // Horas después el pago (por ejemplo en efectivo) se acredita y el webhook nunca llegó.
      gateway.payments.set("7001", remote(reference, { status: "approved" }));
      await reconcilePendingPacks({ now: new Date(Date.now() + 6 * 60 * 60 * 1000) });
      expect(await packAccess(alice.id)).toBe(true);
    });

    it("no consulta intentos demasiado recientes (el webhook todavía puede llegar)", async () => {
      const reference = await packCheckout(alice);
      gateway.payments.set("7001", remote(reference));
      expect(await reconcilePendingPacks()).toMatchObject({ checked: 0 });
      expect(await packAccess(alice.id)).toBe(false);
    });

    it("un pago rechazado seguido de uno aprobado sobre la misma preferencia otorga el acceso", async () => {
      const reference = await packCheckout(alice);
      gateway.payments.set("7001", remote(reference, { id: "7001", status: "rejected" }));
      gateway.payments.set("7002", remote(reference, { id: "7002", status: "approved" }));
      await reconcilePendingPacks({ now: LATER() });
      expect(await packAccess(alice.id)).toBe(true);
      expect(
        (await db.payment.findUniqueOrThrow({ where: { externalReference: reference } })).status,
      ).toBe("APPROVED");
    });

    it("cobros duplicados: webhook + conciliación + reconciliaciones repetidas = una sola activación y un correo", async () => {
      const reference = await packCheckout(alice);
      gateway.payments.set("7001", remote(reference));
      await handleWebhookNotification({
        requestId: "req-1",
        type: "payment",
        dataId: "7001",
        body: {},
      });
      await reconcilePendingPacks({ now: LATER() });
      await reconcileUserPurchase(alice.id, "pack");
      await Promise.all([processPaymentNotification("7001"), processPaymentNotification("7001")]);
      expect(await db.templatePurchase.count({ where: { userId: alice.id } })).toBe(1);
      expect(await db.payment.count({ where: { userId: alice.id } })).toBe(1);
      expect(sent).toHaveLength(1);
    });

    it("ejecuciones simultáneas de la conciliación no duplican la activación ni el correo", async () => {
      const reference = await packCheckout(alice);
      gateway.payments.set("7001", remote(reference));
      await Promise.all([
        reconcilePendingPacks({ now: LATER() }),
        reconcilePendingPacks({ now: LATER() }),
        reconcileUserPurchase(alice.id, "pack"),
      ]);
      expect(await db.templatePurchase.count({ where: { userId: alice.id } })).toBe(1);
      expect(sent).toHaveLength(1);
    });

    it("un importe distinto no activa y no frena el resto de la conciliación", async () => {
      const refAlice = await packCheckout(alice);
      const refBob = await packCheckout(bob);
      gateway.payments.set("7001", remote(refAlice, { amount: 1 }));
      gateway.payments.set("7002", remote(refBob, { id: "7002" }));
      const result = await reconcilePendingPacks({ now: LATER() });
      expect(result.failed).toBe(1);
      expect(await packAccess(alice.id)).toBe(false);
      expect(await packAccess(bob.id)).toBe(true);
    });

    it("titularidad: el acceso va al dueño de la referencia, no a quien figure en el pago", async () => {
      const refAlice = await packCheckout(alice);
      gateway.payments.set("7001", remote(refAlice, { payerEmail: bob.email }));
      await reconcilePendingPacks({ now: LATER() });
      expect(await packAccess(alice.id)).toBe(true);
      expect(await packAccess(bob.id)).toBe(false);
    });

    it("pagos de otra referencia o sin referencia nunca otorgan acceso", async () => {
      await packCheckout(alice);
      gateway.payments.set("7001", remote("pack_otra-referencia"));
      gateway.payments.set("7002", { ...remote("x"), id: "7002", externalReference: null });
      await reconcilePendingPacks({ now: LATER() });
      expect(await packAccess(alice.id)).toBe(false);
      expect(sent).toHaveLength(0);
    });

    it("la conciliación a pedido solo mira los intentos de la propia persona", async () => {
      const refBob = await packCheckout(bob);
      gateway.payments.set("7001", remote(refBob));
      await reconcileUserPurchase(alice.id, "pack");
      expect(await packAccess(bob.id)).toBe(false);
      expect(await reconcileUserPurchase(bob.id, "pack")).toBe(true);
      expect(await packAccess(bob.id)).toBe(true);
    });

    it("si Mercado Pago no responde, no otorga nada, lo informa y se recupera después", async () => {
      const reference = await packCheckout(alice);
      gateway.payments.set("7001", remote(reference));
      gateway.failSearch = true;
      expect(await reconcileUserPurchase(alice.id, "pack")).toBe(false);
      expect(await reconcilePendingPacks({ now: LATER() })).toMatchObject({
        failed: 1,
        applied: 0,
      });
      expect(await packAccess(alice.id)).toBe(false);

      gateway.failSearch = false;
      expect(await reconcileUserPurchase(alice.id, "pack")).toBe(true);
      expect(await packAccess(alice.id)).toBe(true);
    });

    it("un reembolso posterior revoca el acceso", async () => {
      const reference = await packCheckout(alice);
      gateway.payments.set("7001", remote(reference));
      await reconcileUserPurchase(alice.id, "pack");
      expect(await packAccess(alice.id)).toBe(true);
      gateway.payments.set("7001", remote(reference, { status: "refunded" }));
      await processPaymentNotification("7001");
      expect(await packAccess(alice.id)).toBe(false);
    });

    it("no vuelve a consultar a quien ya tiene el Pack", async () => {
      const first = await packCheckout(alice);
      gateway.payments.set("7001", remote(first));
      await reconcileUserPurchase(alice.id, "pack");
      await db.payment.create({
        data: {
          userId: alice.id,
          kind: "PREMIUM_PACK",
          externalReference: "pack_segundo-intento",
          amount: PRICING.premiumPack,
          currency: "ARS",
          status: "PENDING",
        },
      });
      expect(await reconcilePendingPacks({ now: LATER() })).toMatchObject({ checked: 0 });
    });
  });

  describe("primer cobro de Pro", () => {
    const authorized = (
      sub: { externalReference: string; providerSubscriptionId: string | null },
      over: Partial<GatewayAuthorizedPayment> = {},
    ): GatewayAuthorizedPayment => ({
      id: "ap-1",
      preapprovalId: sub.providerSubscriptionId,
      externalReference: sub.externalReference,
      amount: PRICING.proMonthly,
      currency: "ARS",
      status: "processed",
      payment: { id: "9001", status: "approved" },
      ...over,
    });

    async function subscribe(user = alice, plan: "MONTHLY" | "YEARLY" = "MONTHLY") {
      await startSubscriptionCheckout(user, plan);
      const sub = await db.subscription.findFirstOrThrow({
        where: { userId: user.id, status: "PENDING" },
        orderBy: { createdAt: "desc" },
      });
      gateway.remoteSubscriptions.set(sub.providerSubscriptionId!, {
        id: sub.providerSubscriptionId!,
        status: "authorized",
        externalReference: sub.externalReference,
        amount: plan === "YEARLY" ? PRICING.proYearly : PRICING.proMonthly,
        currency: "ARS",
        payerEmail: null,
        nextPaymentDate: null,
      });
      return sub;
    }

    const proAccess = async (userId: string) =>
      computeEntitlements(await loadAccessContext(userId)).cloudFeatures;
    const activationEmails = () => sent.filter((m) => m.subject === "Tu plan Pro está activo");

    it("webhooks perdidos y navegador cerrado: la conciliación activa Pro con el primer cobro aprobado", async () => {
      const sub = await subscribe();
      gateway.authorizedPayments.set("ap-1", authorized(sub));

      const result = await reconcilePendingFirstCharges();
      expect(result).toMatchObject({ checked: 1, applied: 1, failed: 0 });
      expect(await proAccess(alice.id)).toBe(true);
      const row = await db.subscription.findUniqueOrThrow({ where: { id: sub.id } });
      expect(row.status).toBe("ACTIVE");
      expect(row.currentPeriodEnd).not.toBeNull();
      expect(activationEmails()).toHaveLength(1);
    });

    it("autorizada sin cobro todavía: queda en espera, sin acceso y sin crear otra suscripción", async () => {
      const sub = await subscribe();
      await reconcilePendingFirstCharges();
      expect(await proAccess(alice.id)).toBe(false);
      expect(await reconcileUserPurchase(alice.id, "pro")).toBe(true);
      expect(await db.subscription.count({ where: { userId: alice.id } })).toBe(1);
      expect(
        (await db.subscription.findUniqueOrThrow({ where: { id: sub.id } })).currentPeriodEnd,
      ).toBeNull();
    });

    it("conciliación tardía: el cobro aprobado horas después activa el plan", async () => {
      const sub = await subscribe();
      gateway.authorizedPayments.set(
        "ap-1",
        authorized(sub, { status: "scheduled", payment: null }),
      );
      await reconcilePendingFirstCharges();
      expect(await proAccess(alice.id)).toBe(false);

      gateway.authorizedPayments.set("ap-1", authorized(sub));
      expect(await reconcileUserPurchase(alice.id, "pro")).toBe(true);
      expect(await proAccess(alice.id)).toBe(true);
    });

    it("encuentra el cobro por la referencia del pago aunque falte la cuota", async () => {
      const sub = await subscribe();
      gateway.payments.set("9001", {
        id: "9001",
        status: "approved",
        externalReference: sub.externalReference,
        amount: PRICING.proMonthly,
        currency: "ARS",
        payerEmail: null,
        subscriptionId: null,
      });
      await reconcilePendingFirstCharges();
      expect(await proAccess(alice.id)).toBe(true);
    });

    it("cobros duplicados: webhook, cuota y pago simultáneos activan una sola vez y avisan una vez", async () => {
      const sub = await subscribe();
      gateway.authorizedPayments.set("ap-1", authorized(sub));
      gateway.payments.set("9001", {
        id: "9001",
        status: "approved",
        externalReference: sub.externalReference,
        amount: PRICING.proMonthly,
        currency: "ARS",
        payerEmail: null,
        subscriptionId: sub.providerSubscriptionId,
      });
      await handleWebhookNotification({
        requestId: "req-2",
        type: "subscription_authorized_payment",
        dataId: "ap-1",
        body: {},
      });
      const periodEnd = (await db.subscription.findUniqueOrThrow({ where: { id: sub.id } }))
        .currentPeriodEnd;
      await Promise.all([
        reconcilePendingFirstCharges(),
        reconcileUserPurchase(alice.id, "pro"),
        handleWebhookNotification({
          requestId: "req-3",
          type: "payment",
          dataId: "9001",
          body: {},
        }),
      ]);
      const row = await db.subscription.findUniqueOrThrow({ where: { id: sub.id } });
      expect(row.currentPeriodEnd).toEqual(periodEnd);
      expect(await db.payment.count({ where: { subscriptionId: sub.id } })).toBe(1);
      expect(activationEmails()).toHaveLength(1);
    });

    it("el plan anual otorga un año y un importe incorrecto no activa nada", async () => {
      const sub = await subscribe(alice, "YEARLY");
      gateway.authorizedPayments.set("ap-1", authorized(sub, { amount: PRICING.proMonthly }));
      expect(await reconcilePendingFirstCharges()).toMatchObject({ failed: 1 });
      expect(await proAccess(alice.id)).toBe(false);

      gateway.authorizedPayments.set("ap-1", authorized(sub, { amount: PRICING.proYearly }));
      await reconcilePendingFirstCharges();
      const row = await db.subscription.findUniqueOrThrow({ where: { id: sub.id } });
      const days = (row.currentPeriodEnd!.getTime() - Date.now()) / 86_400_000;
      expect(days).toBeGreaterThan(360);
    });

    it("titularidad: una cuota de otra suscripción no activa las de estas cuentas", async () => {
      const subAlice = await subscribe(alice);
      await subscribe(bob);
      gateway.authorizedPayments.set("ap-x", {
        id: "ap-x",
        preapprovalId: "preapproval-ajeno",
        externalReference: "sub_ajena",
        amount: PRICING.proMonthly,
        currency: "ARS",
        status: "processed",
        payment: { id: "9100", status: "approved" },
      });
      await reconcilePendingFirstCharges();
      expect(await proAccess(alice.id)).toBe(false);
      expect(await proAccess(bob.id)).toBe(false);
      expect(
        (await db.subscription.findUniqueOrThrow({ where: { id: subAlice.id } })).currentPeriodEnd,
      ).toBeNull();
    });

    it("un primer cobro rechazado no activa Pro", async () => {
      const sub = await subscribe();
      gateway.authorizedPayments.set(
        "ap-1",
        authorized(sub, { status: "recycling", payment: { id: "9001", status: "rejected" } }),
      );
      await reconcilePendingFirstCharges();
      expect(await proAccess(alice.id)).toBe(false);
      expect(
        (await db.payment.findFirstOrThrow({ where: { subscriptionId: sub.id } })).status,
      ).toBe("REJECTED");
    });

    it("si Mercado Pago falla no cambia nada y la persona puede volver a consultar", async () => {
      const sub = await subscribe();
      gateway.authorizedPayments.set("ap-1", authorized(sub));
      gateway.failSearch = true;
      expect(await reconcileUserPurchase(alice.id, "pro")).toBe(false);
      expect(await proAccess(alice.id)).toBe(false);
      gateway.failSearch = false;
      expect(await reconcileUserPurchase(alice.id, "pro")).toBe(true);
      expect(await proAccess(alice.id)).toBe(true);
    });
  });
});
