import { describe, expect, it } from "vitest";
import {
  benefitExpiry,
  benefitStatus,
  computeMrr,
  grantBenefitSchema,
  isBenefitActive,
  ratePercent,
  resolveAccessSources,
  revokeBenefitSchema,
  summarizeAccess,
  type BenefitLike,
} from "./benefits";

const NOW = new Date("2026-12-01T12:00:00Z");
const day = (n: number) => new Date(NOW.getTime() + n * 86_400_000);
const benefit = (over: Partial<BenefitLike> = {}): BenefitLike => ({
  kind: "PRO",
  startsAt: day(-1),
  expiresAt: null,
  revokedAt: null,
  ...over,
});

describe("estado de una cortesía", () => {
  it("permanente y vigente", () => {
    expect(benefitStatus(benefit(), NOW)).toBe("active");
  });
  it("temporal: vigente hasta el vencimiento (exclusivo)", () => {
    expect(benefitStatus(benefit({ expiresAt: day(1) }), NOW)).toBe("active");
    expect(benefitStatus(benefit({ expiresAt: NOW }), NOW)).toBe("expired");
    expect(benefitStatus(benefit({ expiresAt: day(-0.001) }), NOW)).toBe("expired");
  });
  it("programada si todavía no empezó", () => {
    expect(benefitStatus(benefit({ startsAt: day(2) }), NOW)).toBe("scheduled");
    expect(isBenefitActive(benefit({ startsAt: day(2) }), NOW)).toBe(false);
  });
  it("la revocación prevalece sobre todo lo demás", () => {
    expect(benefitStatus(benefit({ revokedAt: day(-0.5) }), NOW)).toBe("revoked");
    expect(benefitStatus(benefit({ revokedAt: day(-0.5), expiresAt: day(30) }), NOW)).toBe(
      "revoked",
    );
  });
});

describe("vencimiento", () => {
  it("permanente = null; temporal suma días completos", () => {
    expect(benefitExpiry(NOW, null)).toBeNull();
    expect(benefitExpiry(NOW, 30)?.toISOString()).toBe("2026-12-31T12:00:00.000Z");
  });
});

describe("combinación de compras reales y cortesías", () => {
  const none = { purchasedPack: false, subscriptions: [], benefits: [] };

  it("sin nada: plan gratuito", () => {
    const s = resolveAccessSources(none, NOW);
    expect(summarizeAccess(s)).toEqual({ plan: "free", origins: ["none"] });
  });

  it("cortesía Pro sin compras: Pro por cortesía", () => {
    const s = resolveAccessSources({ ...none, benefits: [benefit()] }, NOW);
    expect(s.courtesyPro).toBe(true);
    expect(s.subscriptionPro).toBe(false);
    expect(summarizeAccess(s)).toEqual({ plan: "pro", origins: ["courtesy"] });
  });

  it("coexiste con una suscripción real: se informan ambos orígenes", () => {
    const s = resolveAccessSources(
      {
        ...none,
        subscriptions: [{ status: "ACTIVE", currentPeriodEnd: day(10) }],
        benefits: [benefit()],
      },
      NOW,
    );
    expect(summarizeAccess(s)).toEqual({ plan: "pro", origins: ["subscription", "courtesy"] });
  });

  it("al vencer la suscripción real, la cortesía mantiene el acceso (y al revés)", () => {
    const withCourtesy = resolveAccessSources(
      {
        ...none,
        subscriptions: [{ status: "EXPIRED", currentPeriodEnd: day(-1) }],
        benefits: [benefit()],
      },
      NOW,
    );
    expect(summarizeAccess(withCourtesy).origins).toEqual(["courtesy"]);
    const withSub = resolveAccessSources(
      {
        ...none,
        subscriptions: [{ status: "ACTIVE", currentPeriodEnd: day(5) }],
        benefits: [benefit({ revokedAt: day(-1) })],
      },
      NOW,
    );
    expect(summarizeAccess(withSub).origins).toEqual(["subscription"]);
  });

  it("cortesía Pack y Pack comprado conviven; Pro prevalece como plan efectivo", () => {
    const pack = resolveAccessSources(
      { ...none, purchasedPack: true, benefits: [benefit({ kind: "PREMIUM_PACK" })] },
      NOW,
    );
    expect(summarizeAccess(pack)).toEqual({ plan: "pack", origins: ["purchase", "courtesy"] });
    const both = resolveAccessSources(
      { ...none, benefits: [benefit(), benefit({ kind: "PREMIUM_PACK" })] },
      NOW,
    );
    expect(summarizeAccess(both).plan).toBe("pro");
    expect(both.courtesyPack).toBe(true);
  });

  it("la cortesía vencida o revocada no otorga acceso", () => {
    const s = resolveAccessSources(
      {
        ...none,
        benefits: [benefit({ expiresAt: day(-1) }), benefit({ revokedAt: day(-1) })],
      },
      NOW,
    );
    expect(s.courtesyPro).toBe(false);
  });

  it("varias cortesías del mismo tipo: gana la permanente; si no, la más lejana", () => {
    const temp = resolveAccessSources(
      { ...none, benefits: [benefit({ expiresAt: day(3) }), benefit({ expiresAt: day(9) })] },
      NOW,
    );
    expect(temp.courtesyProUntil).toEqual(day(9));
    const perm = resolveAccessSources(
      { ...none, benefits: [benefit({ expiresAt: day(3) }), benefit()] },
      NOW,
    );
    expect(perm.courtesyProUntil).toBeNull();
    expect(perm.courtesyPro).toBe(true);
  });
});

describe("validación de entradas", () => {
  const ok = { email: " Alice@Example.com ", kind: "PRO", days: 30, reason: "Beta tester" };
  it("normaliza el email y acepta datos válidos", () => {
    expect(grantBenefitSchema.parse(ok).email).toBe("alice@example.com");
    expect(grantBenefitSchema.parse({ ...ok, days: null }).days).toBeNull();
  });
  it("rechaza motivo corto, días inválidos, tipos desconocidos y campos extra", () => {
    expect(grantBenefitSchema.safeParse({ ...ok, reason: "ok" }).success).toBe(false);
    expect(grantBenefitSchema.safeParse({ ...ok, days: 0 }).success).toBe(false);
    expect(grantBenefitSchema.safeParse({ ...ok, days: 1.5 }).success).toBe(false);
    expect(grantBenefitSchema.safeParse({ ...ok, days: 99999 }).success).toBe(false);
    expect(grantBenefitSchema.safeParse({ ...ok, kind: "ADMIN" }).success).toBe(false);
    expect(grantBenefitSchema.safeParse({ ...ok, role: "ADMIN" }).success).toBe(false);
    expect(grantBenefitSchema.safeParse({ ...ok, email: "no-es-email" }).success).toBe(false);
  });
  it("la revocación exige un id válido y un motivo", () => {
    expect(
      revokeBenefitSchema.safeParse({ benefitId: "no-uuid", reason: "motivo válido" }).success,
    ).toBe(false);
    expect(
      revokeBenefitSchema.safeParse({
        benefitId: "6f1c1d36-5b0e-4d6a-9d0a-0d9c5e0f1a11",
        reason: "x",
      }).success,
    ).toBe(false);
  });
});

describe("MRR (solo suscripciones reales)", () => {
  const sub = (over = {}) => ({
    plan: "MONTHLY" as const,
    status: "ACTIVE" as const,
    currentPeriodEnd: day(10),
    lastApprovedAmount: 5900,
    ...over,
  });

  it("suma las mensuales y mensualiza las anuales", () => {
    expect(computeMrr([sub(), sub({ plan: "YEARLY", lastApprovedAmount: 59000 })], NOW)).toBe(
      10816.67,
    );
  });
  it("excluye canceladas, vencidas, pendientes, sin cobro y con período terminado", () => {
    expect(
      computeMrr(
        [
          sub({ status: "CANCELLED" }),
          sub({ status: "EXPIRED" }),
          sub({ status: "PENDING" }),
          sub({ status: "PAST_DUE" }),
          sub({ lastApprovedAmount: null }),
          sub({ currentPeriodEnd: day(-1) }),
          sub({ currentPeriodEnd: null }),
        ],
        NOW,
      ),
    ).toBe(0);
  });
  it("sin suscripciones es cero (no se inventa un valor)", () => {
    expect(computeMrr([], NOW)).toBe(0);
  });
});

describe("tasas", () => {
  it("devuelve null si no hay base y un decimal si la hay", () => {
    expect(ratePercent(0, 0)).toBeNull();
    expect(ratePercent(1, 3)).toBe(33.3);
    expect(ratePercent(5, 5)).toBe(100);
  });
});
