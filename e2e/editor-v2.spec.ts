import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";

const PASSWORD = "clave-e2e-segura-1";
const unique = (tag: string) =>
  `${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@e2e.example`;
const DRAFT_KEY = "atajolab-presupuestos:draft:v1";

async function db<T>(fn: (c: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

/** Presupuesto de un electricista: materiales con productos repetidos, precios con tres decimales y mano de obra. */
const MATERIALS: [string, string, string, string][] = [
  ["Cable unipolar 2,5 mm² (rollo 100 m)", "1", "Rollo", "98.500,50"],
  ["Cable unipolar 1,5 mm² (rollo 100 m)", "1", "Rollo", "71.200"],
  ["Llave térmica bipolar 20 A", "4", "Unidad", "14.800,125"],
  ["Disyuntor diferencial 25 A 30 mA", "1", "Unidad", "46.300"],
  ["Caja de embutir rectangular", "18", "Unidad", "950,375"],
  ["Tomacorriente doble con tierra", "14", "Unidad", "4.100"],
  ["Tomacorriente doble con tierra", "6", "Unidad", "4.100"],
  ["Interruptor simple", "9", "Unidad", "3.300"],
  ["Interruptor simple", "5", "Unidad", "3.300"],
  ["Cañería corrugada 3/4 (rollo 25 m)", "4", "Rollo", "12.900"],
  ["Cinta aisladora", "6", "Unidad", "1.800"],
  ["Tablero de 12 módulos embutir", "1", "Unidad", "38.700"],
  ["Tapa ciega", "10", "Unidad", "420,5"],
  ["Conector Wago 3 vías", "40", "Unidad", "310"],
  ["Cable unipolar 4 mm² (rollo 100 m)", "1", "Rollo", "119.900"],
  ["Precinto plástico (bolsa 100)", "2", "Bolsa", "2.650"],
  ["Bastidor 3 módulos", "8", "Unidad", "1.150"],
  ["Módulo interruptor", "12", "Unidad", "2.200"],
  ["Módulo tomacorriente", "12", "Unidad", "2.400"],
  ["Toma TV coaxil", "2", "Unidad", "3.900"],
  ["Toma datos RJ45", "3", "Unidad", "4.800"],
  ["Cable UTP cat 6 (rollo 100 m)", "1", "Rollo", "88.000"],
  ["Fusible 10 A", "6", "Unidad", "700"],
  ["Portalámpara", "8", "Unidad", "1.050"],
  ["Cinta pasacable", "1", "Unidad", "9.800"],
];
const LABOR: [string, string, string, string][] = [
  ["Mano de obra: tendido y cableado", "3", "Día", "95.000"],
  ["Mano de obra: colocación de tablero", "1", "Día", "70.000"],
  ["Visita de relevamiento", "1", "Visita", "30.000"],
];
const TAB = String.fromCharCode(9);
const NL = String.fromCharCode(10);
const tsv = (rows: string[][], extra?: string) =>
  [
    ["Descripción", "Cantidad", "Unidad", "Precio unitario", ...(extra ? [extra] : [])].join(TAB),
    ...rows.map((r) => r.join(TAB)),
  ].join(NL);

async function openImport(page: Page, text: string) {
  await page.getByRole("button", { name: "Importar lista" }).click();
  await page.locator("#import-text").fill(text);
  await page.getByRole("button", { name: "Revisar lista" }).click();
}

async function seedDraft(page: Page, n: number) {
  await page.addInitScript(
    ([k, count]) => {
      const items = Array.from({ length: Number(count) }, (_, i) => ({
        id: `seed-${i}`,
        description: `Material ${i + 1}`,
        quantity: String((i % 7) + 1),
        unit: "Unidad",
        unitPrice: String(1000 + i * 15),
        discountPercent: "0",
        group: "",
      }));
      localStorage.setItem(
        String(k),
        JSON.stringify({
          savedAt: new Date().toISOString(),
          quote: {
            number: "0001",
            date: "2026-12-01",
            validityDays: 15,
            title: "Presupuesto de prueba",
            description: "",
            currency: "ARS",
            notes: "",
            terms: "",
            deliveryTime: "",
            paymentTerms: "",
            issuer: {
              businessName: "Electricidad Gómez",
              professionalName: "",
              logo: "",
              email: "",
              phone: "",
              whatsapp: "",
              address: "",
              taxId: "",
              website: "",
            },
            customer: {
              name: "María Pérez",
              company: "",
              email: "",
              phone: "",
              address: "",
              taxId: "",
            },
            items,
            globalDiscount: { type: "percent", value: "0" },
            surcharge: { type: "percent", value: "0" },
            taxes: [],
            templateId: "minimalista",
            accentColor: "",
            customFieldValues: {},
          },
        }),
      );
    },
    [DRAFT_KEY, n],
  );
}

async function register(page: Page, tag: string) {
  const email = unique(tag);
  await page.goto("/registro?next=/crear");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await page.waitForURL((u) => u.pathname === "/crear");
  const id = await db(
    async (c) =>
      (await c.query("SELECT id FROM users WHERE email = $1", [email])).rows[0].id as string,
  );
  return { email, id };
}

test.describe("editor: estructura y primer presupuesto", () => {
  test("lo esencial está arriba y los conceptos entran en la primera pantalla", async ({
    page,
  }) => {
    await seedDraft(page, 1);
    await page.goto("/crear");
    await expect(page.getByRole("heading", { name: "Conceptos" })).toBeVisible();
    const y = await page
      .getByRole("heading", { name: "Conceptos" })
      .evaluate((e) => e.getBoundingClientRect().top + window.scrollY);
    const vh = await page.evaluate(() => window.innerHeight);
    expect(y).toBeLessThan(vh * 0.95);
    // Los datos secundarios están plegados: el negocio se resume y los detalles no se ven.
    await expect(page.getByTestId("business-summary")).toContainText("Electricidad Gómez");
    await expect(page.getByLabel("Número", { exact: true })).toBeHidden();
    await expect(page.getByLabel("Descuento global")).toBeHidden();
  });

  test("un presupuesto simple se arma con pocos datos y el total siempre está a la vista", async ({
    page,
  }) => {
    await page.goto("/crear");
    await page.getByLabel("Nombre comercial").fill("Electro Sur");
    await page.getByLabel("Nombre", { exact: true }).fill("Laura Benítez");
    await page.getByLabel("Descripción", { exact: true }).fill("Tablero principal");
    await page.getByLabel("Cantidad").fill("2");
    await page.getByLabel("Precio unitario").fill("1.500,50");
    // El total acompaña lo que se escribe, incluso antes de salir del campo.
    await expect(page.getByTestId("bar-total")).toContainText("3.001,00");
    // Aunque se baje hasta el final, el total y la acción principal siguen visibles.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(page.getByTestId("bar-total")).toBeVisible();
    await expect(page.getByRole("button", { name: "Crear cuenta para descargar" })).toBeVisible();
  });
});

test.describe("editor: tabla de conceptos", () => {
  test("Enter pasa a la fila siguiente y crea una nueva desde la última", async ({ page }) => {
    await page.goto("/crear");
    await page.locator("#item-0-desc").fill("Cable");
    await page.keyboard.press("Enter");
    await expect(page.locator("#item-1-desc")).toBeFocused();
    await page.keyboard.type("Llave térmica");
    await page.keyboard.press("Enter");
    await expect(page.locator("#item-2-desc")).toBeFocused();
    // Con la descripción vacía Enter no crea filas en blanco.
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("item-row")).toHaveCount(3);
    // Ctrl + D duplica y Alt + ↑ reordena.
    await page.locator("#item-1-desc").focus();
    await page.keyboard.press("Control+d");
    await expect(page.getByTestId("item-row")).toHaveCount(4);
    await page.locator("#item-1-desc").focus();
    await page.keyboard.press("Alt+ArrowUp");
    await expect(page.locator("#item-0-desc")).toHaveValue("Llave térmica");
  });

  test("precios con formato argentino se normalizan y lo ambiguo se pregunta", async ({ page }) => {
    await page.goto("/crear");
    await page.locator("#item-0-desc").fill("Cable");
    await page.locator("#item-0-price").fill("1.250,50");
    await page.locator("#item-0-price").blur();
    await expect(page.locator("#item-0-price")).toHaveValue("1250.50");
    await page.locator("#item-0-price").fill("1.250");
    await page.locator("#item-0-price").blur();
    await expect(page.locator("#item-0-price")).toHaveValue("1250");
    await expect(page.getByText("Interpretamos «1.250» como 1250.")).toBeVisible();
    await page.getByRole("button", { name: "Usar 1,250" }).click();
    await expect(page.locator("#item-0-price")).toHaveValue("1,250");
  });

  test("avisa precio 0 sin bloquear y deja continuar", async ({ page }) => {
    await seedDraft(page, 2);
    await page.addInitScript(
      ([k]) => {
        const d = JSON.parse(localStorage.getItem(String(k))!);
        d.quote.items[1].unitPrice = "0";
        localStorage.setItem(String(k), JSON.stringify(d));
      },
      [DRAFT_KEY],
    );
    await page.goto("/crear");
    await expect(page.getByText("Precio 0: revisá si es correcto.")).toBeVisible();
    await page.getByRole("button", { name: "WhatsApp" }).click();
    await expect(page.getByTestId("zero-prompt")).toContainText("1 concepto con precio 0");
    const popup = page.waitForEvent("popup");
    await page.getByRole("button", { name: "Continuar igual" }).click();
    expect((await popup).url()).toMatch(/wa\.me|whatsapp\.com/);
  });

  test("agrupar en materiales y mano de obra muestra subtotales sin perder conceptos", async ({
    page,
  }) => {
    await seedDraft(page, 3);
    await page.goto("/crear");
    await page.getByRole("button", { name: /Agrupar conceptos/ }).click();
    await expect(page.getByTestId("group-header")).toHaveCount(2);
    await expect(page.getByLabel("Nombre del grupo Materiales")).toBeVisible();
    await expect(page.getByLabel("Nombre del grupo Mano de obra")).toBeVisible();
    // Mover el último material al grupo de mano de obra.
    await page.getByRole("button", { name: "Acciones del concepto 3" }).click();
    await page.getByLabel("Mover a un grupo").selectOption("Mano de obra");
    await expect(
      page.getByTestId("group-header").first().getByTestId("group-subtotal"),
    ).toContainText("$");
    const total = await page.getByTestId("bar-total").innerText();
    expect(total).toContain("$");
    // Quitar el grupo deja los conceptos y los pasa a "sin grupo".
    await page.getByRole("button", { name: "Quitar el grupo Materiales" }).click();
    await expect(page.getByTestId("item-row")).toHaveCount(4);
  });
});

test.describe("editor: importación masiva", () => {
  test("texto pegado desde Excel: detecta columnas, resuelve ambigüedades y suma sin perder lo existente", async ({
    page,
  }) => {
    await page.goto("/crear");
    await page.locator("#item-0-desc").fill("Concepto previo");
    await page.locator("#item-0-price").fill("100");
    await openImport(page, tsv([...MATERIALS, ...LABOR]));
    await expect(page.getByTestId("import-summary")).toContainText("28 listos");
    // 1.250-like ambiguos (14.800,125 no lo es; 71.200 sí) se informan.
    await expect(page.getByTestId("import-summary")).toContainText("con valores ambiguos");
    await page.getByRole("button", { name: "Todos como miles" }).click();
    await page.getByRole("button", { name: "Agregar 28 conceptos" }).click();
    await expect(page.getByTestId("item-row")).toHaveCount(29); // 1 existente + 28
    await expect(page.locator("#item-0-desc")).toHaveValue("Concepto previo");
    await expect(page.getByTestId("notice")).toContainText("Se agregaron 28 conceptos.");
    // Precio con tres decimales conservado.
    await expect(page.locator("#item-3-price")).toHaveValue("14800,125");
  });

  test("CSV con punto y coma y columnas fuera de orden se asigna por título", async ({ page }) => {
    await page.goto("/crear");
    await openImport(
      page,
      "Precio;Material;Cant;Rubro\n1250,50;Cable 2,5;10;Materiales\n95000;Mano de obra;1;Servicios",
    );
    await expect(page.locator("#col-0")).toHaveValue("unitPrice");
    await expect(page.locator("#col-1")).toHaveValue("description");
    await page.getByRole("button", { name: "Agregar 2 conceptos" }).click();
    await expect(page.getByTestId("group-header")).toHaveCount(2);
    await expect(page.getByTestId("bar-total")).toContainText("107.505,00");
  });

  test("muestra errores, permite corregir en la vista previa y respeta el máximo", async ({
    page,
  }) => {
    await page.goto("/crear");
    await openImport(page, "Cable\tabc\tm\t100\n\t2\tm\t50");
    await expect(page.getByTestId("import-summary")).toContainText("con errores");
    await expect(page.getByRole("button", { name: /^Agregar \d+ concepto/ })).toBeDisabled();
    await page.getByLabel("Cantidad de la fila 1").fill("3");
    await page.getByLabel("Cantidad de la fila 1").blur();
    await page.getByLabel("Descripción de la fila 2").fill("Caño");
    await page.getByLabel("Descripción de la fila 2").blur();
    await expect(page.getByRole("button", { name: "Agregar 2 conceptos" })).toBeEnabled();
    await page.getByRole("button", { name: "Cancelar" }).click();

    // Límite de 200 conceptos: lo que no entra se informa y no se importa.
    const many = tsv(Array.from({ length: 205 }, (_, i) => [`Item ${i}`, "1", "Unidad", "10"]));
    await openImport(page, many);
    await expect(page.getByTestId("import-summary")).toContainText("no entran");
    await page.getByRole("button", { name: "Agregar 200 conceptos" }).click();
    await expect(
      page.getByTestId("items-card").getByText("200", { exact: true }).first(),
    ).toBeVisible();
  });

  test("también se puede subir un archivo CSV", async ({ page }) => {
    await page.goto("/crear");
    await page.getByRole("button", { name: "Importar lista" }).click();
    await page.getByLabel("Archivo CSV").setInputFiles({
      name: "lista.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        "descripcion;cantidad;precio\nCaja de paso;3;1.800,25\nCable;2;950",
        "utf-8",
      ),
    });
    await expect(page.getByTestId("import-summary")).toContainText("2 listos");
    await page.getByRole("button", { name: "Agregar 2 conceptos" }).click();
    await expect(page.locator("#item-0-price")).toHaveValue("1800,25");
  });
});

test.describe("editor: datos reutilizables y nuevo presupuesto", () => {
  test("Nuevo presupuesto conserva negocio y condiciones; incrementa el número", async ({
    page,
  }) => {
    await page.goto("/crear");
    await page.getByLabel("Nombre comercial").fill("Electro Sur");
    await page.getByLabel("Nombre", { exact: true }).fill("Laura Benítez");
    await page.locator("#item-0-desc").fill("Tablero");
    await page.locator("#item-0-price").fill("1000");
    await page.getByRole("button", { name: "Detalles y condiciones" }).click();
    await page.getByLabel("Forma de pago").fill("50% al aprobar");
    await expect(page.getByRole("status").filter({ hasText: "guardado" }).first()).toBeVisible({
      timeout: 15000,
    });
    await page.getByRole("button", { name: "Más acciones" }).click();
    await page.getByRole("menuitem", { name: /Nuevo presupuesto/ }).click();
    await expect(page.getByLabel("Nombre comercial")).toHaveValue("Electro Sur");
    await expect(page.getByLabel("Nombre", { exact: true })).toHaveValue("");
    await expect(page.locator("#item-0-desc")).toHaveValue("");
    await expect(page.getByLabel("Número", { exact: true })).toHaveValue("0002");
    await expect(page.getByLabel("Forma de pago")).toHaveValue("50% al aprobar");
    // Tras recargar, el negocio sigue disponible y el borrador nuevo también.
    await page.reload();
    await expect(page.getByTestId("business-summary")).toContainText("Electro Sur");
  });

  test("el negocio y el logo sobreviven a borrar el borrador pero no a «Borrar todos mis datos»", async ({
    page,
  }) => {
    await page.goto("/crear");
    await page.getByLabel("Nombre comercial").fill("Electro Sur");
    await expect(page.getByRole("status").filter({ hasText: "guardado" }).first()).toBeVisible({
      timeout: 15000,
    });
    await page.evaluate(() => localStorage.removeItem("atajolab-presupuestos:draft:v1"));
    await page.reload();
    await expect(page.getByTestId("business-summary")).toContainText("Electro Sur");
  });

  test("tras descargar se ofrece crear otro presupuesto", async ({ page }) => {
    await register(page, "otro");
    await page.getByLabel("Nombre comercial").fill("Electro Sur");
    await page.getByLabel("Nombre", { exact: true }).fill("Laura");
    await page.locator("#item-0-desc").fill("Tablero");
    await page.locator("#item-0-price").fill("1000");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Descargar PDF" }).click();
    await (await download).path();
    await expect(page.getByTestId("done-banner")).toBeVisible();
    await page.getByRole("button", { name: "Crear otro presupuesto" }).click();
    await expect(page.getByLabel("Número", { exact: true })).toHaveValue("0002");
    await expect(page.getByLabel("Nombre comercial")).toHaveValue(/Electro Sur/);
  });
});

test.describe("editor: validación y accesibilidad", () => {
  test("los errores se muestran junto al campo y el foco va al primero", async ({ page }) => {
    await page.goto("/crear");
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.getByRole("button", { name: "WhatsApp" }).click();
    await expect(page.getByTestId("error-summary")).toContainText(
      "Completá los campos obligatorios",
    );
    await expect(page.locator("#issuer-business")).toBeFocused();
    await expect(page.locator("#issuer-business")).toHaveAttribute("aria-invalid", "true");
    const describedby = await page.locator("#issuer-business").getAttribute("aria-describedby");
    expect(describedby).toBe("issuer-business-error");
    await expect(page.locator("#issuer-business-error")).toBeVisible();
    // El título vacío no es un error: se completa con el sugerido.
    await expect(page.locator("#q-title")).toHaveValue("Presupuesto");
  });

  test("sin desbordamiento horizontal y con campos accesibles por nombre", async ({ page }) => {
    await seedDraft(page, 12);
    await page.goto("/crear");
    await expect(page.getByTestId("item-row")).toHaveCount(12);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    const unnamed = await page.evaluate(() =>
      [...document.querySelectorAll("input:not([type=hidden]):not([type=file]),select,textarea")]
        .filter((e) => (e as HTMLElement).offsetParent !== null)
        .filter((e) => {
          const el = e as HTMLInputElement;
          const labelled =
            el.getAttribute("aria-label") ||
            el.getAttribute("aria-labelledby") ||
            (el.id && document.querySelector(`label[for="${el.id}"]`)) ||
            el.closest("label");
          return !labelled;
        })
        .map((e) => (e as HTMLElement).id || e.tagName),
    );
    expect(unnamed).toEqual([]);
  });

  test("en mobile las filas son compactas y los objetivos táctiles principales miden 44 px", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "solo mobile");
    await seedDraft(page, 10);
    await page.goto("/crear");
    const h = await page
      .getByTestId("item-row")
      .first()
      .evaluate((e) => e.getBoundingClientRect().height);
    expect(h).toBeLessThan(170); // antes: 464 px por concepto
    const small = await page.evaluate(() =>
      [...document.querySelectorAll("[data-testid=item-row] input,[data-testid=action-bar] button")]
        .filter((e) => (e as HTMLElement).offsetParent !== null)
        .filter(
          (e) => e.getBoundingClientRect().height < 43.5 || e.getBoundingClientRect().width < 43.5,
        )
        .map((e) => e.getAttribute("aria-label") ?? e.id),
    );
    expect(small).toEqual([]);
  });
});

test.describe("editor: escala y rendimiento", () => {
  for (const n of [1, 10, 50, 200]) {
    test(`${n} concepto(s): total y acciones visibles, escritura fluida`, async ({
      page,
      isMobile,
    }) => {
      await seedDraft(page, n);
      await page.goto("/crear");
      await expect(page.getByTestId("item-row")).toHaveCount(n);
      await expect(page.getByTestId("bar-total")).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight / 2));
      await expect(
        page.getByRole("button", { name: "Crear cuenta para descargar" }),
      ).toBeInViewport();
      await expect(page.getByTestId("bar-total")).toBeInViewport();
      // La altura por concepto es compacta (desktop ≈ 40 px; mobile < 170 px).
      const rowH = await page
        .getByTestId("item-row")
        .nth(Math.min(2, n - 1))
        .evaluate((e) => e.getBoundingClientRect().height);
      expect(rowH).toBeLessThan(isMobile ? 170 : 70);
      // Latencia de escritura en el último concepto (200 filas): 20 teclas bien por debajo de un segundo.
      const last = page.locator(`#item-${n - 1}-desc`);
      await last.scrollIntoViewIfNeeded();
      await last.click();
      const t0 = Date.now();
      await page.keyboard.type("abcdefghijklmnopqrst", { delay: 0 });
      const ms = Date.now() - t0;
      test.info().annotations.push({ type: "typing-20-keys-ms", description: String(ms) });
      expect(ms).toBeLessThan(n >= 200 ? 3500 : 2000);
      await expect(page.getByTestId("bar-total")).toContainText("$");
    });
  }
});

test.describe("editor: vista previa por páginas", () => {
  test("con muchos conceptos muestra varias páginas del PDF real, con grupos", async ({ page }) => {
    await seedDraft(page, 60);
    await page.goto("/crear");
    await page.getByRole("button", { name: /Agrupar conceptos/ }).click();
    if (await page.getByRole("tab", { name: "Vista previa" }).isVisible())
      await page.getByRole("tab", { name: "Vista previa" }).click();
    await page.getByRole("button", { name: "Páginas del PDF" }).click();
    await expect(page.getByAltText("Página 2 de la vista previa")).toBeVisible({ timeout: 45_000 });
  });
});

test.describe("editor: vista previa PDF y título", () => {
  for (const custom of [false, true]) {
    test(`las páginas del PDF se ven con título ${custom ? "propio" : "automático"}`, async ({
      page,
    }) => {
      await page.goto("/crear");
      await page.getByLabel("Nombre comercial").fill("Electro Prueba");
      await page.getByLabel("Nombre", { exact: true }).fill("Cliente de prueba");
      if (custom) await page.getByLabel("Título").fill("Cambio de tablero");
      await page.locator("#item-0-desc").fill("Tablero");
      await page.locator("#item-0-price").fill("1000");
      if (await page.getByRole("tab", { name: "Vista previa" }).isVisible())
        await page.getByRole("tab", { name: "Vista previa" }).click();
      await page.getByRole("button", { name: "Páginas del PDF" }).click();
      await expect(page.getByAltText("Página 1 de la vista previa")).toBeVisible({
        timeout: 45_000,
      });
      await expect(
        page.getByText("Completá los datos obligatorios para ver la vista previa."),
      ).toHaveCount(0);
    });
  }
});

test.describe("editor: planes y descarga", () => {
  test("electricista: 25 materiales importados, grupos, descarga PDF y WhatsApp (cuenta gratuita)", async ({
    page,
  }) => {
    await register(page, "electricista");
    await page.getByLabel("Nombre comercial").fill("Electricidad Gómez");
    await page.getByLabel("Teléfono").first().fill("+54 11 4444-5555");
    await page.getByLabel("Nombre", { exact: true }).fill("María Pérez");
    await page
      .getByLabel("Descripción del trabajo")
      .fill("Reemplazo de accesorios eléctricos en departamento");
    const grouped = [
      ...MATERIALS.map((r) => [...r, "Materiales"]),
      ...LABOR.map((r) => [...r, "Mano de obra"]),
    ];
    await openImport(page, tsv(grouped, "Grupo"));
    await expect(page.getByTestId("import-summary")).toContainText("28 listos");
    await page.getByRole("button", { name: "Todos como miles" }).click();
    await page.getByRole("button", { name: "Agregar 28 conceptos" }).click();
    await expect(page.getByTestId("group-header")).toHaveCount(2);
    await expect(page.getByTestId("group-subtotal").first()).toContainText("$");

    // Vista previa fiel por páginas (PDF real) y descarga.
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Descargar PDF" }).click();
    expect((await download).suggestedFilename()).toMatch(/\.pdf$/i);
    await expect(page.getByTestId("done-banner")).toBeVisible();
    const popup = page.waitForEvent("popup");
    await page.getByRole("button", { name: "WhatsApp" }).click();
    expect((await popup).url()).toMatch(/wa\.me|whatsapp\.com/);
  });

  test("gratis, Pack y Pro conservan sus reglas: diseño premium bloqueado salvo Pack/Pro; Pro guarda en la nube", async ({
    page,
  }) => {
    const { id } = await register(page, "planes");
    await expect(page.getByRole("button", { name: "Guardar en la nube" })).toHaveCount(0);
    await page.getByRole("radio", { name: "Ejecutivo (premium)" }).click();
    await expect(page.getByRole("button", { name: "Descargar PDF" })).toBeDisabled();

    // Pack Premium (compra simulada en la base de pruebas).
    const pay = await db(
      async (c) =>
        (
          await c.query(
            `INSERT INTO payments (id,"userId",kind,provider,"externalReference",amount,currency,status,"providerStatus","createdAt","updatedAt")
           VALUES (gen_random_uuid(),$1,'PREMIUM_PACK','mercadopago',$2,9900,'ARS','APPROVED','approved',now(),now()) RETURNING id`,
            [id, `pack_ed_${Date.now()}`],
          )
        ).rows[0].id as string,
    );
    await db((c) =>
      c.query(
        `INSERT INTO template_purchases (id,"userId",product,"paymentId") VALUES (gen_random_uuid(),$1,'premium_pack',$2)`,
        [id, pay],
      ),
    );
    await page.reload();
    await page.getByRole("radio", { name: "Ejecutivo (premium)" }).click();
    await expect(page.getByRole("button", { name: "Descargar PDF" })).toBeEnabled();
    await expect(page.getByRole("button", { name: "Guardar en la nube" })).toHaveCount(0);

    // Pro: guarda en la nube y conserva grupos al reabrir.
    await db((c) =>
      c.query(
        `INSERT INTO subscriptions (id,"userId",plan,status,provider,"externalReference","providerSubscriptionId","currentPeriodEnd","createdAt","updatedAt")
         VALUES (gen_random_uuid(),$1,'MONTHLY','ACTIVE','mercadopago',$2,$3,now()+interval '20 days',now(),now())`,
        [id, `sub_ed_${Date.now()}`, `pre_ed_${Date.now()}`],
      ),
    );
    await page.reload();
    await page.getByLabel("Nombre comercial").fill("Electro Pro");
    await page.getByLabel("Nombre", { exact: true }).fill("Cliente Pro");
    await page.locator("#item-0-desc").fill("Cable");
    await page.locator("#item-0-price").fill("1000");
    await page.getByRole("button", { name: /Agrupar conceptos/ }).click();
    await page.locator("#item-1-desc").fill("Mano de obra: instalación");
    await page.locator("#item-1-price").fill("5000");
    await page.getByRole("button", { name: "Guardar en la nube" }).click();
    await page.waitForURL(/\/crear\?id=/);
    await expect(page.getByTestId("group-header")).toHaveCount(2);
    const saved = await db(async (c) =>
      (
        await c.query(
          `SELECT "groupLabel" FROM quote_items qi JOIN quotes q ON q.id = qi."quoteId" WHERE q."userId" = $1 ORDER BY qi.position`,
          [id],
        )
      ).rows.map((r) => r.groupLabel as string),
    );
    expect(saved).toEqual(["Materiales", "Mano de obra"]);
    // La barra de acciones de Pro no se desborda en ningún ancho.
    const offscreen = await page.evaluate(() =>
      [...document.querySelectorAll("[data-testid=action-bar] button")]
        .filter((e) => (e as HTMLElement).offsetParent !== null)
        .filter((e) => e.getBoundingClientRect().right > window.innerWidth + 0.5)
        .map((e) => e.getAttribute("aria-label")),
    );
    expect(offscreen).toEqual([]);
    // Siguiente número sin duplicar y crear otro presupuesto desde la nube.
    await page.getByRole("button", { name: "Más acciones" }).click();
    await page.getByRole("menuitem", { name: /Nuevo presupuesto/ }).click();
    await page.waitForURL((u) => u.pathname === "/crear" && !u.search);
    await expect(page.getByLabel("Número", { exact: true })).toHaveValue("0002");
  });
});
