import { describe, expect, it } from "vitest";
import { resolvePaymentResult } from "./payment-result";

const NOW = new Date("2026-11-21T12:00:00Z");
const future = new Date("2026-12-21T12:00:00Z");
const base = { pack: null, subscription: null, checkFailed: false } as const;

describe("estado de /pago/resultado", () => {
  it("Pack: aprobado solo si nuestros registros lo confirman", () => {
    expect(resolvePaymentResult({ ...base, kind: "pack", pack: { status: "APPROVED" } }, NOW)).toBe(
      "approved",
    );
  });

  it("Pack: pendiente, rechazado y cancelado", () => {
    expect(resolvePaymentResult({ ...base, kind: "pack", pack: { status: "PENDING" } }, NOW)).toBe(
      "pending",
    );
    expect(resolvePaymentResult({ ...base, kind: "pack", pack: { status: "REJECTED" } }, NOW)).toBe(
      "rejected",
    );
    expect(
      resolvePaymentResult({ ...base, kind: "pack", pack: { status: "CANCELLED" } }, NOW),
    ).toBe("rejected");
  });

  it("Pack: sin registro de compra o con consulta fallida es un error (no un éxito)", () => {
    expect(resolvePaymentResult({ ...base, kind: "pack" }, NOW)).toBe("error");
    expect(
      resolvePaymentResult(
        { ...base, kind: "pack", pack: { status: "PENDING" }, checkFailed: true },
        NOW,
      ),
    ).toBe("error");
  });

  it("un pago aprobado se muestra aunque la consulta posterior haya fallado", () => {
    expect(
      resolvePaymentResult(
        { ...base, kind: "pack", pack: { status: "APPROVED" }, checkFailed: true },
        NOW,
      ),
    ).toBe("approved");
  });

  it("Pro: autorizada sin primer cobro es pendiente; con período pagado es aprobado", () => {
    const authorized = { status: "ACTIVE", currentPeriodEnd: null } as const;
    expect(resolvePaymentResult({ ...base, kind: "pro", subscription: authorized }, NOW)).toBe(
      "pending",
    );
    expect(
      resolvePaymentResult(
        { ...base, kind: "pro", subscription: { status: "ACTIVE", currentPeriodEnd: future } },
        NOW,
      ),
    ).toBe("approved");
  });

  it("Pro: un primer cobro rechazado no activa y se informa", () => {
    expect(
      resolvePaymentResult(
        {
          ...base,
          kind: "pro",
          subscription: { status: "ACTIVE", currentPeriodEnd: null },
          subscriptionCharge: { status: "REJECTED" },
        },
        NOW,
      ),
    ).toBe("rejected");
  });

  it("Pro: sin suscripción o con consulta fallida es un error", () => {
    expect(resolvePaymentResult({ ...base, kind: "pro" }, NOW)).toBe("error");
    expect(
      resolvePaymentResult(
        {
          ...base,
          kind: "pro",
          subscription: { status: "PENDING", currentPeriodEnd: null },
          checkFailed: true,
        },
        NOW,
      ),
    ).toBe("error");
  });

  it("Pro vencido nunca figura como aprobado", () => {
    expect(
      resolvePaymentResult(
        { ...base, kind: "pro", subscription: { status: "EXPIRED", currentPeriodEnd: future } },
        NOW,
      ),
    ).toBe("pending");
  });
});
