import { describe, expect, it } from "vitest";
import { fillDailySeries } from "./admin-metrics";
import { integrationChecks } from "./admin-system";
import { summarizeMetadata } from "./admin-audit";

describe("estado de integraciones", () => {
  const SECRET = "super-secreto-que-no-debe-aparecer-123";

  it("informa si están configuradas sin exponer jamás sus valores", () => {
    const checks = integrationChecks({
      MERCADOPAGO_ACCESS_TOKEN: SECRET,
      MERCADOPAGO_WEBHOOK_SECRET: SECRET,
      RESEND_API_KEY: SECRET,
      EMAIL_FROM: "x@y.z",
      CRON_SECRET: SECRET,
      AUTH_SECRET: SECRET,
      SALES_ALLOWLIST: "a@b.com,c@d.com",
    } as unknown as NodeJS.ProcessEnv);
    expect(JSON.stringify(checks)).not.toContain(SECRET);
    expect(JSON.stringify(checks)).not.toContain("a@b.com");
    expect(checks.find((c) => c.key === "mercadopago")?.state).toBe("ok");
    expect(checks.find((c) => c.key === "sales")?.detail).toContain("2 cuenta(s)");
  });

  it("sin variables: pagos y correo inactivos, compuerta cerrada", () => {
    const checks = integrationChecks({} as NodeJS.ProcessEnv);
    expect(checks.find((c) => c.key === "mercadopago")?.state).toBe("off");
    expect(checks.find((c) => c.key === "email")?.state).toBe("off");
    expect(checks.find((c) => c.key === "sales")?.state).toBe("off");
  });
});

describe("serie diaria de altas", () => {
  it("rellena con ceros los días sin registros y respeta el orden", () => {
    const now = new Date("2026-12-10T15:00:00Z");
    const series = fillDailySeries([{ day: new Date("2026-12-09T00:00:00Z"), count: 3 }], now, 3);
    expect(series).toEqual([
      { day: "2026-12-08", count: 0 },
      { day: "2026-12-09", count: 3 },
      { day: "2026-12-10", count: 0 },
    ]);
  });
});

describe("resumen de metadata de auditoría", () => {
  it("muestra solo claves conocidas y recorta valores largos", () => {
    const text = summarizeMetadata({
      email: "a@b.com",
      reason: "x".repeat(500),
      passwordHash: "NO",
      token: "NO",
    });
    expect(text).toContain("email: a@b.com");
    expect(text).not.toContain("NO");
    expect(text.length).toBeLessThan(300);
  });
});
