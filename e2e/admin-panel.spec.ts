import { expect, test, type Browser, type Page } from "@playwright/test";
import { Client } from "pg";

const PASSWORD = "clave-e2e-segura-1";
const unique = (tag: string) =>
  `${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@e2e.example`;

async function db<T>(fn: (c: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

type UserPage = Page & { email: string; userId: string };

async function newUser(browser: Browser, tag: string): Promise<UserPage> {
  const page = await (await browser.newContext()).newPage();
  const email = unique(tag);
  await page.goto("/registro?next=/dashboard");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await page.waitForURL((url) => url.pathname === "/dashboard");
  const userId = await db(
    async (c) => (await c.query("SELECT id FROM users WHERE email = $1", [email])).rows[0].id,
  );
  return Object.assign(page, { email, userId });
}

/** Sin Pro, /dashboard/clientes queda en modo lectura y muestra el aviso del plan Pro. */
const PRO_NOTICE = "La gestión de clientes es parte del plan Pro";
async function expectPro(page: Page, pro: boolean) {
  await page.goto("/dashboard/clientes");
  const notice = page.getByText(PRO_NOTICE);
  if (pro) await expect(notice).toHaveCount(0);
  else await expect(notice).toBeVisible();
}

const makeAdmin = (userId: string) =>
  db((c) => c.query(`UPDATE users SET role = 'ADMIN' WHERE id = $1`, [userId]));

const SECTIONS = [
  { path: "/admin", heading: "Resumen" },
  { path: "/admin/usuarios", heading: "Usuarios" },
  { path: "/admin/suscripciones", heading: "Suscripciones" },
  { path: "/admin/pagos", heading: "Pagos" },
  { path: "/admin/cortesias", heading: "Cortesías" },
  { path: "/admin/plantillas", heading: "Plantillas privadas" },
  { path: "/admin/auditoria", heading: "Auditoría" },
  { path: "/admin/sistema", heading: "Sistema" },
];

test.describe.configure({ timeout: 90_000 });

test.describe("acceso al panel", () => {
  test("anónimos y usuarios comunes reciben 404 en todas las rutas de /admin", async ({
    browser,
    request,
  }) => {
    for (const s of SECTIONS) {
      const r = await request.get(s.path);
      expect(r.status(), `anónimo ${s.path}`).toBe(404);
    }
    const user = await newUser(browser, "plain");
    for (const s of [...SECTIONS, { path: `/admin/usuarios/${user.userId}`, heading: "" }]) {
      const r = await user.goto(s.path);
      expect(r?.status(), `usuario común ${s.path}`).toBe(404);
    }
    // Ni siquiera se anuncia el panel en su dashboard.
    await user.goto("/dashboard");
    await expect(user.getByRole("link", { name: "Administración" })).toHaveCount(0);
    // La API de administración exige sesión y rol.
    const anon = await request.get(
      "/api/admin/templates/6f1c1d36-5b0e-4d6a-9d0a-0d9c5e0f1a11/preview",
    );
    expect(anon.status()).toBe(401);
    const asUser = await user.request.get(
      "/api/admin/templates/6f1c1d36-5b0e-4d6a-9d0a-0d9c5e0f1a11/preview",
    );
    expect(asUser.status()).toBe(404);
  });

  test("quitar el rol corta el acceso en la siguiente solicitud", async ({ browser }) => {
    const admin = await newUser(browser, "revoked-admin");
    await makeAdmin(admin.userId);
    expect((await admin.goto("/admin"))?.status()).toBe(200);
    await db((c) => c.query(`UPDATE users SET role = 'USER' WHERE id = $1`, [admin.userId]));
    expect((await admin.goto("/admin"))?.status()).toBe(404);
  });
});

test.describe("panel de administración", () => {
  test("todas las secciones cargan, con navegación y sin errores", async ({ browser }) => {
    const admin = await newUser(browser, "admin-nav");
    await makeAdmin(admin.userId);
    await admin.goto("/dashboard");
    await admin.getByRole("link", { name: "Administración" }).click();
    await admin.waitForURL((u) => u.pathname === "/admin");

    for (const s of SECTIONS) {
      const r = await admin.goto(s.path);
      expect(r?.status(), s.path).toBe(200);
      await expect(admin.getByRole("heading", { level: 1, name: s.heading })).toBeVisible();
      await expect(admin.getByTestId("admin-error")).toHaveCount(0);
    }
    // La navegación lateral lleva a las secciones.
    await admin.goto("/admin");
    await admin
      .getByRole("navigation", { name: "Administración" })
      .getByRole("link", { name: "Usuarios" })
      .click();
    await admin.waitForURL((u) => u.pathname === "/admin/usuarios");
  });

  test("resumen con métricas reales y sin datos inventados", async ({ browser }) => {
    const admin = await newUser(browser, "admin-overview");
    await makeAdmin(admin.userId);
    await admin.goto("/admin");
    await expect(admin.getByTestId("stat-users")).toContainText("Usuarios registrados");
    await expect(admin.getByTestId("stat-mrr")).toContainText("$");
    await expect(admin.getByTestId("signup-chart")).toBeVisible();
    const count = () =>
      db(async (c) => Number((await c.query("SELECT count(*) FROM users")).rows[0].count));
    const before = await count();
    await admin.goto("/admin");
    const shown = Number(
      (await admin.getByTestId("stat-users").locator("p").nth(1).innerText()).replace(/\D/g, ""),
    );
    const after = await count();
    // Otros tests crean cuentas en paralelo: el valor mostrado debe caer entre ambas lecturas.
    expect(shown).toBeGreaterThanOrEqual(before);
    expect(shown).toBeLessThanOrEqual(after);
  });

  test("usuarios: búsqueda, filtros, ficha y estado vacío", async ({ browser }) => {
    const admin = await newUser(browser, "admin-users");
    await makeAdmin(admin.userId);
    const target = await newUser(browser, "target-users");

    await admin.goto("/admin/usuarios");
    await admin.getByLabel("Buscar usuarios").fill(target.email);
    await admin.getByRole("button", { name: "Buscar" }).click();
    await expect(admin.getByTestId("user-row")).toHaveCount(1);
    await expect(admin.getByTestId("user-row")).toContainText("Gratis");

    await admin.goto(`/admin/usuarios?q=${encodeURIComponent(target.email)}&filter=pro`);
    await expect(admin.getByText("Ningún usuario coincide con los filtros.")).toBeVisible();

    await admin.goto(`/admin/usuarios/${target.userId}`);
    await expect(admin.getByTestId("detail-plan")).toHaveText("Gratis");
    await expect(admin.getByText("Esta cuenta nunca tuvo cortesías.")).toBeVisible();
    // Consultar la ficha queda en la auditoría.
    const views = await db(
      async (c) =>
        (
          await c.query(
            `SELECT count(*) FROM admin_audit_logs WHERE action = 'USER_VIEW' AND "targetId" = $1`,
            [target.userId],
          )
        ).rows[0].count,
    );
    expect(Number(views)).toBeGreaterThanOrEqual(1);
    await admin.goto("/admin/usuarios/no-es-un-uuid");
    await expect(admin.getByText("This page could not be found")).toBeVisible();
  });

  test("cortesías: otorgar Pro, el cliente lo ve, revocar con confirmación y auditoría", async ({
    browser,
  }) => {
    const admin = await newUser(browser, "admin-grant");
    await makeAdmin(admin.userId);
    const target = await newUser(browser, "target-grant");

    // Antes: Gratis, sin acceso a las funciones Pro.
    await expectPro(target, false);
    await target.goto("/dashboard/plan");
    await expect(target.getByTestId("plan-name")).toHaveText("Gratis");

    // Validaciones del formulario (servidor): cuenta inexistente.
    await admin.goto("/admin/cortesias");
    await admin.getByLabel("Email de la cuenta").fill("nadie-existe@e2e.example");
    await admin.getByLabel("Motivo", { exact: false }).fill("Prueba de validación");
    await admin.getByRole("button", { name: "Otorgar cortesía" }).click();
    await expect(admin.getByTestId("admin-note-error")).toContainText(
      "No existe una cuenta con ese email",
    );

    // Otorgar Pro por 30 días.
    await admin.getByLabel("Email de la cuenta").fill(target.email);
    await admin.getByLabel("Duración en días").fill("30");
    await admin.getByLabel("Motivo", { exact: false }).fill("Beta tester E2E");
    await admin.getByRole("button", { name: "Otorgar cortesía" }).click();
    await expect(admin.getByRole("status")).toContainText("Cortesía Pro otorgada");
    const row = admin.getByTestId("benefit-row").filter({ hasText: target.email });
    await expect(row).toContainText("Vigente");

    // No se crearon pagos ni suscripciones.
    const billing = await db(
      async (c) =>
        (
          await c.query(
            `SELECT (SELECT count(*) FROM payments WHERE "userId" = $1) AS p, (SELECT count(*) FROM subscriptions WHERE "userId" = $1) AS s`,
            [target.userId],
          )
        ).rows[0],
    );
    expect(Number(billing.p) + Number(billing.s)).toBe(0);

    // Después: el cliente ya tiene Pro por cortesía.
    await target.goto("/dashboard/plan");
    await expect(target.getByTestId("plan-name")).toHaveText("Pro (cortesía)");
    await expectPro(target, true);

    // Un segundo otorgamiento del mismo tipo se rechaza.
    await admin.getByLabel("Email de la cuenta").fill(target.email);
    await admin.getByLabel("Motivo", { exact: false }).fill("Duplicada");
    await admin.getByRole("button", { name: "Otorgar cortesía" }).click();
    await expect(admin.getByTestId("admin-note-error")).toContainText(
      "ya tiene una cortesía vigente",
    );

    // Revocar exige confirmación y motivo.
    await admin.goto("/admin/cortesias");
    await admin
      .getByTestId("benefit-row")
      .filter({ hasText: target.email })
      .getByRole("button", { name: /^Revocar/ })
      .click();
    const confirm = admin.getByTestId("revoke-confirm");
    await expect(confirm).toContainText("Se cortará el acceso");
    await confirm.getByRole("button", { name: "Cancelar" }).click();
    await expect(admin.getByTestId("revoke-confirm")).toHaveCount(0);
    await expectPro(target, true); // cancelar no revoca nada

    await admin
      .getByTestId("benefit-row")
      .filter({ hasText: target.email })
      .getByRole("button", { name: /^Revocar/ })
      .click();
    await admin.getByLabel("Motivo de la revocación").fill("Fin de la prueba E2E");
    await admin.getByRole("button", { name: "Confirmar revocación" }).click();
    await expect(admin.getByRole("status")).toContainText("Cortesía revocada");

    await expectPro(target, false);

    // Auditoría: otorgamiento y revocación con administrador y objeto.
    await admin.goto("/admin/auditoria?action=BENEFIT_REVOKE");

    await expect(
      admin.getByTestId("audit-row").filter({ hasText: "Fin de la prueba E2E" }).first(),
    ).toBeVisible();
    await admin.goto("/admin/auditoria?action=BENEFIT_GRANT");
    await expect(
      admin.getByTestId("audit-row").filter({ hasText: "Beta tester E2E" }).first(),
    ).toBeVisible();
  });

  test("cortesía Pack permanente y su vista en la ficha", async ({ browser }) => {
    const admin = await newUser(browser, "admin-pack");
    await makeAdmin(admin.userId);
    const target = await newUser(browser, "target-pack");

    await admin.goto(`/admin/cortesias?email=${encodeURIComponent(target.email)}`);
    await expect(admin.getByLabel("Email de la cuenta")).toHaveValue(target.email);
    await admin.getByLabel("Beneficio").selectOption("PREMIUM_PACK");
    await admin.getByLabel("Permanente").check();
    await admin.getByLabel("Motivo", { exact: false }).fill("Compensación E2E");
    await admin.getByRole("button", { name: "Otorgar cortesía" }).click();
    await expect(admin.getByRole("status")).toContainText("Pack Premium otorgada");

    await admin.goto(`/admin/usuarios/${target.userId}`);
    await expect(admin.getByTestId("detail-plan")).toHaveText("Pack Premium");
    await expect(admin.getByTestId("detail-origin")).toContainText("Cortesía");

    await target.goto("/dashboard/plan");
    await expect(target.getByTestId("plan-name")).toHaveText("Pack Premium");
    // El Pack de cortesía no habilita funciones Pro.
    await expectPro(target, false);
  });

  test("pagos, suscripciones y sistema muestran estados vacíos o datos sin exponer secretos", async ({
    browser,
  }) => {
    const admin = await newUser(browser, "admin-billing");
    await makeAdmin(admin.userId);

    await admin.goto("/admin/pagos?status=REFUNDED&kind=PREMIUM_PACK");
    await expect(
      admin.getByRole("heading", { level: 2, name: "Conciliación y errores" }),
    ).toBeVisible();
    await admin.goto("/admin/pagos?status=%27%3B%20DROP%20TABLE%20payments%3B--");
    await expect(admin.getByRole("heading", { level: 1, name: "Pagos" })).toBeVisible();

    await admin.goto("/admin/suscripciones?status=EXPIRED&plan=YEARLY&page=9999");
    await expect(admin.getByRole("heading", { level: 1, name: "Suscripciones" })).toBeVisible();
    await expect(admin.getByTestId("pagination-summary")).toBeVisible();

    await admin.goto("/admin/sistema");
    const html = await admin.content();
    await expect(admin.getByTestId("integration-list")).toContainText("Mercado Pago");
    await expect(admin.getByTestId("sys-db")).toContainText("Operativa");
    expect(html).not.toContain("e2e-webhook-secret");
    expect(html).not.toContain("e2e-cron-secret");
  });

  test("un pago aprobado sin compra se detecta en la conciliación", async ({ browser }) => {
    const admin = await newUser(browser, "admin-recon");
    await makeAdmin(admin.userId);
    const buyer = await newUser(browser, "buyer-recon");
    await db((c) =>
      c.query(
        `INSERT INTO payments (id, "userId", kind, provider, "externalReference", amount, currency, status, "providerStatus", "createdAt", "updatedAt")
         VALUES (gen_random_uuid(), $1, 'PREMIUM_PACK', 'mercadopago', $2, 9900, 'ARS', 'APPROVED', 'approved', now(), now())`,
        [buyer.userId, `pack_e2e_${Date.now()}`],
      ),
    );
    await admin.goto("/admin/pagos");
    await expect(admin.getByTestId("reconciliation-issues")).toContainText(
      "Pagos de Pack aprobados sin compra registrada",
    );
    await db((c) => c.query(`DELETE FROM payments WHERE "userId" = $1`, [buyer.userId]));
  });

  test("las plantillas privadas conservan su funcionalidad dentro del nuevo panel", async ({
    browser,
  }) => {
    const admin = await newUser(browser, "admin-templates");
    await makeAdmin(admin.userId);
    await admin.goto("/admin/plantillas");
    await expect(admin.getByRole("heading", { name: "Nueva plantilla" })).toBeVisible();
    await admin.getByLabel("Nombre").fill("Panel nuevo E2E");
    await admin.getByRole("button", { name: "Crear borrador" }).click();
    await admin.waitForURL(/\/admin\/plantillas\/[0-9a-f-]{36}/);
    await expect(admin.getByRole("heading", { level: 1 })).toContainText("Panel nuevo E2E");
  });
});
