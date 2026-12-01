import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { computeEntitlements } from "@/domain/entitlements";
import { setGateway } from "@/integrations/mercadopago";
import { FakeGateway } from "@/integrations/mercadopago/test-helpers";
import { db } from "@/server/db";
import { deleteTestUsers } from "@/test/cleanup";
import { loadAccessContext, loadAccessSources } from "./access";
import { getAdminOverview } from "./admin-metrics";
import { getReconciliation, listPayments, listSubscriptions } from "./admin-billing";
import { listAudit } from "./admin-audit";
import { getUserDetail, listUsers } from "./admin-users";
import { reconcilePendingPacks } from "./billing";
import { BenefitError, grantBenefit, listBenefits, revokeBenefit } from "./benefits";
import { expireStaleSubscriptions, reconcileSubscriptions } from "./subscriptions";

const enabled = !!process.env.TEST_DATABASE_URL;
const DOMAIN = "@benefit-test.example";
const DAY = 86_400_000;

const ent = async (userId: string) => computeEntitlements(await loadAccessContext(userId));

describe.skipIf(!enabled)("cortesías: acceso, auditoría y coexistencia (PostgreSQL)", () => {
  let admin: string;
  let alice: string;
  let bob: string;
  let carol: string;
  const emailOf = (n: string) => `${n}${DOMAIN}`;

  beforeAll(async () => {
    const mk = (n: string, role: "USER" | "ADMIN" = "USER") =>
      db.user.create({ data: { email: emailOf(n), passwordHash: "x", role } }).then((u) => u.id);
    admin = await mk("admin", "ADMIN");
    alice = await mk("alice");
    bob = await mk("bob");
    carol = await mk("carol");
  });
  afterAll(async () => {
    setGateway(undefined);
    await deleteTestUsers(DOMAIN);
  });

  it("una cuenta sin cortesías sigue siendo gratuita (sin regresión)", async () => {
    const e = await ent(carol);
    expect(e.proActive).toBe(false);
    expect(e.ownsPremiumPack).toBe(false);
    expect(e.cloudFeatures).toBe(false);
    expect(e.templates).toEqual(["minimalista"]);
    expect(e.downloadCap).toBe(3);
  });

  it("otorgar Pro habilita todo lo de Pro y NO crea pagos ni suscripciones", async () => {
    const before = [await db.payment.count(), await db.subscription.count()];
    const b = await grantBenefit({
      email: emailOf("alice").toUpperCase(),
      kind: "PRO",
      days: 30,
      reason: "Beta tester",
      actorId: admin,
    });
    expect(b.expiresAt!.getTime() - b.startsAt.getTime()).toBe(30 * DAY);

    const e = await ent(alice);
    expect(e.proActive).toBe(true);
    expect(e.cloudFeatures).toBe(true);
    expect(e.templates).toContain("ejecutivo");
    expect(e.downloadLimit).toBeNull();

    expect([await db.payment.count(), await db.subscription.count()]).toEqual(before);
    const sources = await loadAccessSources(alice);
    expect(sources.courtesyPro).toBe(true);
    expect(sources.subscriptionPro).toBe(false);
  });

  it("registra la auditoría con administrador, objeto y motivo", async () => {
    const { items } = await listAudit({ action: "BENEFIT_GRANT" });
    const row = items.find((l) => l.targetId === alice);
    expect(row?.actor.email).toBe(emailOf("admin"));
    expect(row?.metadata).toMatchObject({ kind: "PRO", reason: "Beta tester", permanent: false });
  });

  it("valida entradas y rechaza cuentas inexistentes o duplicadas", async () => {
    const base = { email: emailOf("bob"), kind: "PRO", days: 5, reason: "Prueba", actorId: admin };
    await expect(grantBenefit({ ...base, reason: "x" })).rejects.toMatchObject({ code: "invalid" });
    await expect(grantBenefit({ ...base, days: 0 })).rejects.toMatchObject({ code: "invalid" });
    await expect(grantBenefit({ ...base, days: "invalid" })).rejects.toMatchObject({
      code: "invalid",
    });
    await expect(grantBenefit({ ...base, kind: "ADMIN" })).rejects.toBeInstanceOf(BenefitError);
    await expect(
      grantBenefit({ ...base, email: "nadie@benefit-test.example" }),
    ).rejects.toMatchObject({ code: "user_not_found" });
    await expect(grantBenefit({ ...base, email: emailOf("alice"), days: 7 })).rejects.toMatchObject(
      { code: "already_active" },
    );
    expect((await ent(bob)).proActive).toBe(false);
  });

  it("otorgar una cortesía no modifica el rol ni otorga privilegios de administración", async () => {
    const row = await db.user.findUniqueOrThrow({ where: { id: alice }, select: { role: true } });
    expect(row.role).toBe("USER");
  });

  it("respeta el vencimiento: una cortesía temporal ya vencida no da acceso", async () => {
    await grantBenefit({
      email: emailOf("bob"),
      kind: "PREMIUM_PACK",
      days: 2,
      reason: "Ya vencida",
      actorId: admin,
      now: new Date(Date.now() - 5 * DAY),
    });
    const e = await ent(bob);
    expect(e.ownsPremiumPack).toBe(false);
    expect(e.templates).toEqual(["minimalista"]);
    // Una vencida no impide otorgar otra del mismo tipo.
    await grantBenefit({
      email: emailOf("bob"),
      kind: "PREMIUM_PACK",
      days: null,
      reason: "Permanente",
      actorId: admin,
    });
    expect((await ent(bob)).ownsPremiumPack).toBe(true);
    expect((await ent(bob)).proActive).toBe(false);
  });

  it("revocar corta el acceso al instante, exige motivo y no se puede repetir", async () => {
    const list = await listBenefits({ status: "active" });
    const target = list.items.find((b) => b.user.id === alice)!;
    await expect(
      revokeBenefit({ benefitId: target.id, reason: "x", actorId: admin }),
    ).rejects.toMatchObject({ code: "invalid" });
    await revokeBenefit({ benefitId: target.id, reason: "Fin de la prueba", actorId: admin });
    expect((await ent(alice)).proActive).toBe(false);
    await expect(
      revokeBenefit({ benefitId: target.id, reason: "Otra vez", actorId: admin }),
    ).rejects.toMatchObject({ code: "not_revocable" });
    await expect(
      revokeBenefit({
        benefitId: "6f1c1d36-5b0e-4d6a-9d0a-0d9c5e0f1a11",
        reason: "No existe",
        actorId: admin,
      }),
    ).rejects.toMatchObject({ code: "not_found" });

    const row = await db.accessBenefit.findUniqueOrThrow({ where: { id: target.id } });
    expect(row.revokedById).toBe(admin);
    expect(row.revokeReason).toBe("Fin de la prueba");
    const audit = await listAudit({ action: "BENEFIT_REVOKE" });
    expect(audit.items.some((l) => l.targetId === alice)).toBe(true);
  });

  it("tras revocar se puede otorgar de nuevo (el historial se conserva)", async () => {
    await grantBenefit({
      email: emailOf("alice"),
      kind: "PRO",
      days: 10,
      reason: "Segunda cortesía",
      actorId: admin,
    });
    expect((await ent(alice)).proActive).toBe(true);
    const detail = await getUserDetail(alice);
    expect(detail?.benefits.map((b) => b.status).sort()).toEqual(["active", "revoked"]);
    expect(detail?.access).toEqual({ plan: "pro", origins: ["courtesy"] });
  });

  it("convive con compras reales y sobrevive al vencimiento/reembolso de lo pagado", async () => {
    // Alice: cortesía Pro vigente + Pack comprado de verdad.
    const pay = await db.payment.create({
      data: {
        userId: alice,
        kind: "PREMIUM_PACK",
        externalReference: `pack_bt_${Date.now()}`,
        amount: 9900,
        status: "APPROVED",
      },
    });
    await db.templatePurchase.create({
      data: { userId: alice, product: "premium_pack", paymentId: pay.id },
    });
    expect(await loadAccessSources(alice)).toMatchObject({
      purchasedPack: true,
      courtesyPro: true,
    });
    // Reembolso: se quita la compra real, la cortesía Pro queda.
    await db.templatePurchase.deleteMany({ where: { paymentId: pay.id } });
    await db.payment.update({ where: { id: pay.id }, data: { status: "REFUNDED" } });
    const e = await ent(alice);
    expect(e.proActive).toBe(true);
    expect(e.templates).toContain("ejecutivo");
    expect((await loadAccessSources(alice)).purchasedPack).toBe(false);
  });

  it("sobrevive al cron de conciliación y a la expiración de suscripciones", async () => {
    const gateway = new FakeGateway();
    setGateway(gateway);
    // Carol: cortesía Pro + suscripción real ya vencida que el cron debe expirar.
    await grantBenefit({
      email: emailOf("carol"),
      kind: "PRO",
      days: 60,
      reason: "Prueba del cron",
      actorId: admin,
    });
    await db.subscription.create({
      data: {
        userId: carol,
        plan: "MONTHLY",
        status: "ACTIVE",
        externalReference: `sub_bt_${Date.now()}`,
        providerSubscriptionId: `pre_bt_${Date.now()}`,
        currentPeriodEnd: new Date(Date.now() - DAY),
      },
    });
    const benefitsBefore = await db.accessBenefit.findMany({
      where: { userId: carol },
      orderBy: { id: "asc" },
    });

    expect(await expireStaleSubscriptions()).toBeGreaterThanOrEqual(1);
    await reconcileSubscriptions();
    await reconcilePendingPacks();

    expect(
      await db.accessBenefit.findMany({ where: { userId: carol }, orderBy: { id: "asc" } }),
    ).toEqual(benefitsBefore);
    const sources = await loadAccessSources(carol);
    expect(sources.subscriptionPro).toBe(false);
    expect(sources.courtesyPro).toBe(true);
    expect((await ent(carol)).proActive).toBe(true);
  });

  it("las cortesías no alteran ingresos ni MRR; los pagos reales sí", async () => {
    const before = await getAdminOverview();
    await grantBenefit({
      email: emailOf("bob"),
      kind: "PRO",
      days: 15,
      reason: "No debe sumar ingresos",
      actorId: admin,
    });
    const afterCourtesy = await getAdminOverview();
    expect(afterCourtesy.revenue).toEqual(before.revenue);
    expect(afterCourtesy.mrr).toEqual(before.mrr);
    expect(afterCourtesy.plans.courtesyPro).toBe(before.plans.courtesyPro + 1);
    expect(afterCourtesy.plans.proPaid).toBe(before.plans.proPaid);

    // Una suscripción real con un cobro aprobado sí suma MRR.
    const sub = await db.subscription.create({
      data: {
        userId: bob,
        plan: "MONTHLY",
        status: "ACTIVE",
        externalReference: `sub_mrr_${Date.now()}`,
        providerSubscriptionId: `pre_mrr_${Date.now()}`,
        currentPeriodEnd: new Date(Date.now() + 20 * DAY),
      },
    });
    await db.payment.create({
      data: {
        userId: bob,
        kind: "SUBSCRIPTION",
        externalReference: `sub_mrr_pay_${Date.now()}`,
        amount: 5900,
        status: "APPROVED",
        subscriptionId: sub.id,
      },
    });
    const afterPaid = await getAdminOverview();
    expect(afterPaid.mrr.value).toBe(before.mrr.value + 5900);
    expect(afterPaid.revenue.total).toBe(before.revenue.total + 5900);
    expect(afterPaid.plans.proPaid).toBe(before.plans.proPaid + 1);
  });

  it("el listado de usuarios filtra, busca, pagina y distingue el origen del acceso", async () => {
    const all = await listUsers({ q: DOMAIN });
    expect(all.total).toBe(4);
    const courtesy = await listUsers({ q: DOMAIN, filter: "courtesy" });
    expect(courtesy.items.map((u) => u.email).sort()).toEqual(
      [emailOf("alice"), emailOf("bob"), emailOf("carol")].sort(),
    );
    const admins = await listUsers({ q: DOMAIN, filter: "admin" });
    expect(admins.items.map((u) => u.email)).toEqual([emailOf("admin")]);
    const free = await listUsers({ q: DOMAIN, filter: "free" });
    expect(free.items.map((u) => u.email)).toEqual([emailOf("admin")]);
    const bobRow = all.items.find((u) => u.id === bob)!;
    expect(bobRow.access.plan).toBe("pro");
    expect(bobRow.access.origins).toEqual(["subscription", "courtesy"]);
    const paged = await listUsers({ q: DOMAIN, page: 2 });
    expect(paged.items).toEqual([]);
    expect(paged.pages).toBe(1);
    // La búsqueda no interpreta comodines ni inyecta: un texto raro simplemente no coincide.
    expect((await listUsers({ q: "%' OR 1=1 --" })).total).toBe(0);
  });

  it("las consultas de facturación y conciliación funcionan sobre datos reales", async () => {
    expect((await listSubscriptions({})).total).toBeGreaterThanOrEqual(2);
    expect(
      (await listSubscriptions({ status: "ACTIVE" })).items.every((s) => s.status === "ACTIVE"),
    ).toBe(true);
    const payments = await listPayments({ status: "APPROVED", kind: "SUBSCRIPTION" });
    expect(payments.items.every((p) => p.kind === "SUBSCRIPTION")).toBe(true);
    // Parámetros arbitrarios se ignoran en lugar de llegar a la base.
    expect((await listPayments({ status: "'; DROP TABLE payments;--" })).total).toBeGreaterThan(0);
    const rec = await getReconciliation();
    expect(rec.issues.map((i) => i.key)).toContain("approved_pack_without_purchase");
    for (const i of rec.issues) expect(i.count).toBeGreaterThanOrEqual(0);
  });

  it("eliminar la cuenta con cortesía no deja filas huérfanas", async () => {
    const dave = await db.user.create({ data: { email: emailOf("dave"), passwordHash: "x" } });
    await grantBenefit({
      email: emailOf("dave"),
      kind: "PRO",
      days: 3,
      reason: "Temporal",
      actorId: admin,
    });
    await db.user.delete({ where: { id: dave.id } });
    expect(await db.accessBenefit.count({ where: { userId: dave.id } })).toBe(0);
  });
});
