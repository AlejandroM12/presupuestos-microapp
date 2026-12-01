import { expect, test, type Browser, type Page } from "@playwright/test";
import { Client } from "pg";

const PASSWORD = "clave-e2e-segura-1";
const unique = (tag: string) =>
  `${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@e2e.example`;
const TARGETS = ["business", "customer", "item-first", "items-toolbar", "design", "actions"];

async function db<T>(fn: (c: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}
const tourState = (email: string) =>
  db(
    async (c) =>
      (await c.query(`SELECT "tourState" AS s FROM users WHERE email = $1`, [email])).rows[0].s as {
        status: string;
        step: number;
      } | null,
  );

async function register(page: Page, tag: string) {
  const email = unique(tag);
  await page.goto("/registro?next=/crear");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await page.waitForURL((u) => u.pathname === "/crear");
  return email;
}
async function login(browser: Browser, email: string) {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/ingresar?next=/crear");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await page.waitForURL((u) => u.pathname === "/crear");
  return page;
}
const tooltip = (p: Page) => p.getByTestId("tour-tooltip");
const progress = (p: Page, n: number) =>
  expect(p.getByTestId("tour-progress")).toHaveText(`Paso ${n} de 6`);

/** El globo y el resaltado están dentro de la pantalla y el resaltado rodea al elemento real. */
async function expectStepLayout(page: Page, index: number, mobile: boolean) {
  await expect
    .poll(
      async () => {
        const vp = page.viewportSize()!;
        const tip = await tooltip(page).boundingBox();
        const target = await page.locator(`[data-tour="${TARGETS[index]}"]`).first().boundingBox();
        const spot = await page.getByTestId("tour-spotlight").boundingBox();
        if (!tip || !target || !spot) return "faltan elementos";
        if (
          tip.x < -1 ||
          tip.y < -1 ||
          tip.x + tip.width > vp.width + 1 ||
          tip.y + tip.height > vp.height + 1
        )
          return "globo fuera de pantalla";
        if (target.y >= vp.height || target.y + target.height <= 0)
          return "elemento fuera de pantalla";
        if (Math.abs(spot.x - (target.x - 6)) > 3 || Math.abs(spot.y - (target.y - 6)) > 3)
          return "resaltado desalineado";
        if (mobile) {
          const bar = await page.getByTestId("action-bar").boundingBox();
          if (bar && index !== 5 && tip.y + tip.height > bar.y + 1)
            return "globo sobre la barra de acciones";
        }
        return "ok";
      },
      { timeout: 8000, message: `paso ${index + 1}` },
    )
    .toBe("ok");
}

test.describe("guía del editor", () => {
  test("los anónimos no la ven sola, pero pueden abrirla desde la ayuda", async ({ page }) => {
    await page.goto("/crear?tour=auto");
    await expect(page.getByRole("heading", { name: "Conceptos", exact: true })).toBeVisible();
    await page.waitForTimeout(1200);
    await expect(page.getByTestId("tour-welcome")).toBeHidden();
    await page.getByRole("button", { name: "Ayuda: guía del editor" }).click();
    await page.getByRole("menuitem", { name: "Ver la guía paso a paso" }).click();
    await progress(page, 1);
    // Sin cuenta no se guarda nada en el servidor.
    const response = await page.request.put("/api/me/tour", {
      data: { status: "skipped", step: 0 },
    });
    expect(response.status()).toBe(401);
  });

  test("cuenta nueva: bienvenida, «Omitir guía» persiste y no vuelve en otro dispositivo", async ({
    page,
    browser,
  }) => {
    const email = await register(page, "omitir");
    await page.goto("/crear?tour=auto");
    await expect(page.getByTestId("tour-welcome")).toBeVisible();
    await expect(page.getByRole("button", { name: "Crear mi primer presupuesto" })).toBeVisible();
    await page.getByRole("button", { name: "Omitir guía" }).click();
    await expect(page.getByTestId("tour-welcome")).toBeHidden();
    await expect.poll(() => tourState(email)).toEqual({ status: "skipped", step: 0 });
    // Otro dispositivo (contexto nuevo) con la misma cuenta: no se vuelve a mostrar.
    const other = await login(browser, email);
    await other.goto("/crear?tour=auto");
    await expect(other.getByRole("heading", { name: "Conceptos", exact: true })).toBeVisible();
    await other.waitForTimeout(1200);
    await expect(other.getByTestId("tour-welcome")).toBeHidden();
    await other.context().close();
  });

  test("recorrido completo de 6 pasos: campos reales editables, sin datos ni descargas", async ({
    page,
    isMobile,
  }) => {
    const email = await register(page, "completo");
    await page.goto("/crear?tour=auto");
    await expect(page.getByTestId("tour-welcome")).toBeVisible();
    await page.getByRole("button", { name: "Crear mi primer presupuesto" }).click();
    await expect.poll(() => tourState(email)).toEqual({ status: "in_progress", step: 0 });

    await progress(page, 1);
    await expect(tooltip(page)).toContainText("Tu negocio");
    await expectStepLayout(page, 0, !!isMobile);
    // Se puede escribir en el campo real mientras la guía está abierta.
    await page.getByLabel("Nombre comercial").fill("Electro Guía");

    await page.getByRole("button", { name: "Siguiente" }).click();
    await progress(page, 2);
    await expectStepLayout(page, 1, !!isMobile);
    await page.getByLabel("Nombre", { exact: true }).fill("Laura Benítez");

    await page.getByRole("button", { name: "Siguiente" }).click();
    await progress(page, 3);
    await expectStepLayout(page, 2, !!isMobile);
    await page.locator("#item-0-desc").fill("Tablero principal");
    await page.locator("#item-0-price").fill("1500");

    await page.getByRole("button", { name: "Siguiente" }).click();
    await progress(page, 4);
    await expectStepLayout(page, 3, !!isMobile);

    await page.getByRole("button", { name: "Siguiente" }).click();
    await progress(page, 5);
    await expectStepLayout(page, 4, !!isMobile);

    await page.getByRole("button", { name: "Siguiente" }).click();
    await progress(page, 6);
    await expect(tooltip(page)).toContainText("Te quedan 3 de 3 descargas este mes.");
    await expectStepLayout(page, 5, !!isMobile);
    await expect(page.getByRole("button", { name: "Siguiente" })).toHaveCount(0);

    await page.getByRole("button", { name: "Finalizar" }).click();
    await expect(tooltip(page)).toBeHidden();
    await expect.poll(() => tourState(email)).toEqual({ status: "completed", step: 5 });
    // Lo escrito durante la guía sigue ahí y no se consumió ninguna descarga ni se creó ningún dato.
    await expect(page.locator("#item-0-desc")).toHaveValue("Tablero principal");
    await expect(page.getByTestId("download-usage")).toContainText(
      "Te quedan 3 de 3 descargas este mes.",
    );
    const rows = await db(async (c) => {
      const r = await c.query(
        `SELECT (SELECT count(*) FROM download_usage d JOIN users u ON u.id = d."userId" WHERE u.email = $1) AS downloads,
                (SELECT count(*) FROM quotes q JOIN users u ON u.id = q."userId" WHERE u.email = $1) AS quotes`,
        [email],
      );
      return r.rows[0];
    });
    expect([Number(rows.downloads), Number(rows.quotes)]).toEqual([0, 0]);
  });

  test("abre secciones colapsadas, retoma una guía interrumpida y se puede reiniciar", async ({
    page,
  }) => {
    // Negocio ya cargado: la tarjeta aparece plegada y el paso 1 la abre.
    await page.addInitScript(() =>
      localStorage.setItem(
        "atajolab-presupuestos:business:v1",
        JSON.stringify({
          issuer: {
            businessName: "Electro Retoma",
            professionalName: "",
            logo: "",
            email: "",
            phone: "",
            whatsapp: "",
            address: "",
            taxId: "",
            website: "",
          },
        }),
      ),
    );
    const email = await register(page, "retomar");
    await page.goto("/crear?tour=auto");
    await expect(page.locator("#issuer-business")).toBeHidden();
    await page.getByRole("button", { name: "Crear mi primer presupuesto" }).click();
    await expect(page.locator("#issuer-business")).toBeVisible();

    await page.getByRole("button", { name: "Siguiente" }).click();
    await page.getByRole("button", { name: "Siguiente" }).click();
    await progress(page, 3);
    await expect.poll(() => tourState(email)).toEqual({ status: "in_progress", step: 2 });

    // Se interrumpe (recarga) y se ofrece retomar donde quedó.
    await page.goto("/crear?tour=auto");
    await expect(page.getByTestId("tour-welcome")).toBeHidden();
    await expect(page.getByTestId("tour-resume")).toContainText(
      "Dejaste la guía en el paso 3 de 6",
    );
    await page.getByRole("button", { name: "Retomar" }).click();
    await progress(page, 3);
    await page.getByRole("button", { name: "Omitir" }).click();
    await expect.poll(() => tourState(email)).toEqual({ status: "skipped", step: 2 });

    // Reinicio desde la ayuda.
    await page.getByRole("button", { name: "Ayuda: guía del editor" }).click();
    await page.getByRole("menuitem", { name: "Ver la guía paso a paso" }).click();
    await progress(page, 1);
    await expect.poll(() => tourState(email)).toEqual({ status: "in_progress", step: 0 });
  });

  test("teclado: flechas navegan, Esc pausa sin descartar y no bloquea el editor", async ({
    page,
  }) => {
    await page.goto("/crear");
    await page.getByRole("button", { name: "Ayuda: guía del editor" }).click();
    await page.getByRole("menuitem", { name: "Ver la guía paso a paso" }).click();
    await expect(tooltip(page)).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await progress(page, 2);
    await page.keyboard.press("ArrowLeft");
    await progress(page, 1);
    // Tab recorre los botones del globo.
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Omitir" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Siguiente" })).toBeFocused();
    // El editor sigue funcionando con la guía abierta.
    await page.getByRole("button", { name: "Agregar concepto" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("item-row")).toHaveCount(2);
    // Esc pausa la guía y ofrece retomarla (en esta visita anónima, solo en pantalla).
    await tooltip(page).focus();
    await page.keyboard.press("Escape");
    await expect(tooltip(page)).toBeHidden();
    await expect(page.getByTestId("tour-resume")).toBeVisible();
  });

  test("el estado se guarda solo para la propia cuenta y valida lo recibido", async ({
    page,
    request,
  }) => {
    const email = await register(page, "api");
    const bad = await page.request.put("/api/me/tour", { data: { status: "admin", step: 0 } });
    expect(bad.status()).toBe(400);
    const extra = await page.request.put("/api/me/tour", {
      data: { status: "skipped", step: 0, role: "ADMIN" },
    });
    expect(extra.status()).toBe(400);
    const ok = await page.request.put("/api/me/tour", { data: { status: "skipped", step: 1 } });
    expect(ok.status()).toBe(200);
    expect(await tourState(email)).toEqual({ status: "skipped", step: 1 });
    expect((await request.get("/api/me/tour")).status()).toBe(401);
    const role = await db(
      async (c) => (await c.query(`SELECT role FROM users WHERE email = $1`, [email])).rows[0].role,
    );
    expect(role).toBe("USER");
  });
});
