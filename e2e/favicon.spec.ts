import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";

const PASSWORD = "clave-e2e-segura-1";

/** Todas las pantallas declaran el ícono SVG, el .ico y el apple-touch-icon del isotipo. */
async function expectIcons(page: Page) {
  const hrefs = (sel: string) =>
    page
      .locator(sel)
      .evaluateAll((els) => els.map((e) => (e as HTMLLinkElement).getAttribute("href")));
  expect((await hrefs('link[rel="icon"][type="image/svg+xml"]'))[0]).toMatch(/^\/icon\.svg/);
  expect((await hrefs('link[rel="icon"][href^="/favicon.ico"]')).length).toBeGreaterThan(0);
  expect((await hrefs('link[rel="apple-touch-icon"]'))[0]).toMatch(/^\/apple-icon\.png/);
}

test.describe("favicon e íconos", () => {
  test("los archivos de ícono se sirven con el tipo correcto", async ({ request }) => {
    const svg = await request.get("/icon.svg");
    expect(svg.status()).toBe(200);
    expect(svg.headers()["content-type"]).toContain("image/svg+xml");
    expect(await svg.text()).toContain("<svg");

    const ico = await request.get("/favicon.ico");
    expect(ico.status()).toBe(200);
    const bytes = await ico.body();
    expect([...bytes.subarray(0, 4)]).toEqual([0, 0, 1, 0]); // cabecera ICO
    expect(bytes.readUInt16LE(4)).toBeGreaterThanOrEqual(3); // 16, 32 y 48 px

    const apple = await request.get("/apple-icon.png");
    expect(apple.status()).toBe(200);
    expect(apple.headers()["content-type"]).toContain("image/png");
    expect((await apple.body()).subarray(1, 4).toString()).toBe("PNG");
  });

  test("landing, editor y login declaran los íconos", async ({ page }) => {
    for (const path of ["/", "/crear", "/ingresar"]) {
      await page.goto(path);
      await expectIcons(page);
    }
  });

  test("dashboard y panel de administración declaran los íconos", async ({ page }) => {
    const email = `icon-${Date.now()}-${Math.floor(Math.random() * 1e6)}@e2e.example`;
    await page.goto("/registro?next=/dashboard");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Contraseña").fill(PASSWORD);
    await page.getByRole("button", { name: "Crear cuenta" }).click();
    await page.waitForURL((u) => u.pathname === "/dashboard");
    await expectIcons(page);

    const client = new Client({ connectionString: process.env.TEST_DATABASE_URL });
    await client.connect();
    try {
      await client.query(`UPDATE users SET role = 'ADMIN' WHERE email = $1`, [email]);
    } finally {
      await client.end();
    }
    await page.goto("/admin");
    await expect(page.getByRole("heading", { level: 1, name: "Resumen" })).toBeVisible();
    await expectIcons(page);
  });
});
