// Capturas REALES del editor publicado, con el presupuesto de ejemplo del video v2 ya cargado
// (datos ficticios), para el carrusel de Instagram. Guarda también la posición de los campos para
// poder resaltarlos sin inventar elementos de interfaz.
// Uso: node marketing/instagram/build/capture-editor-ig.mjs [URL_BASE]
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.argv[2] ?? "https://presupuestos.atajolab.com.ar";
const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, "capturas");
const LOGO = path.resolve(here, "..", "..", "video-src", "assets", "logo-demo.png");
mkdirSync(OUT, { recursive: true });

const rows = [
  ["Diagnóstico y visita técnica", "14500"],
  ["Carga de gas refrigerante R410A", "30400"],
  ["Capacitor de arranque (provisión y reemplazo)", "21800"],
  ["Limpieza profunda de unidad interior y exterior", "32000"],
];

async function fillAll(page) {
  await page.addStyleTag({
    content:
      "[role=alert]{display:none !important}" +
      '[aria-invalid="true"]{border-color:var(--input) !important;box-shadow:none !important}',
  });
  await page.locator('input[type="file"]').first().setInputFiles(LOGO);
  await page.waitForTimeout(800);
  await page.getByLabel("Nombre comercial").fill("Clima Hogar Servicio Técnico");
  await page.getByLabel("Nombre", { exact: true }).fill("Lucía Fernández");
  await page.getByLabel("Título").fill("Reparación de aire acondicionado split");
  await page
    .getByLabel("Descripción general")
    .fill("Equipo que no enfría y pierde agua. Incluye diagnóstico, repuestos y limpieza completa.");
  await page.getByLabel("Plazo de entrega o ejecución").fill("Dentro de las 48 h de la aprobación");
  await page.getByLabel("Forma de pago").fill("Al finalizar el servicio (efectivo o transferencia)");
  for (let r = 0; r < rows.length; r++) {
    if (r > 0) await page.getByRole("button", { name: /Agregar concepto/i }).click();
    await page.getByLabel("Descripción", { exact: true }).nth(r).fill(rows[r][0]);
    await page.getByLabel("Precio unitario").nth(r).fill(rows[r][1]);
  }
}

/** Rectángulo (en píxeles CSS de la ventana) de cada selector. */
async function rects(page, sel) {
  const out = {};
  for (const [k, loc] of Object.entries(sel)) {
    const b = await loc.boundingBox();
    out[k] = b ? { x: b.x, y: b.y, w: b.width, h: b.height } : null;
  }
  return out;
}

const browser = await chromium.launch();
const meta = {};

// Escritorio: formulario + vista previa en vivo, desplazado a "Conceptos"
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/crear`, { waitUntil: "networkidle" });
  await fillAll(page);
  // Arriba: negocio y logo
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, "escritorio-negocio.png") });
  meta.escritorioNegocio = await rects(page, {
    logo: page.getByText("Subir logo").or(page.getByText("Cambiar logo")).first(),
    nombre: page.getByLabel("Nombre comercial"),
    preview: page.getByLabel("Vista previa del presupuesto"),
  });
  // Conceptos
  const first = page.getByLabel("Descripción", { exact: true }).first();
  const y = await first.evaluate((el) => el.getBoundingClientRect().top + window.scrollY - 220);
  await page.evaluate((v) => window.scrollTo(0, v), y);
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, "escritorio-conceptos.png") });
  meta.escritorioConceptos = await rects(page, {
    desc1: page.getByLabel("Descripción", { exact: true }).nth(0),
    precio1: page.getByLabel("Precio unitario").nth(0),
    desc2: page.getByLabel("Descripción", { exact: true }).nth(1),
    precio2: page.getByLabel("Precio unitario").nth(1),
    preview: page.getByLabel("Vista previa del presupuesto"),
  });
  await ctx.close();
}

// Celular: negocio con logo y conceptos
{
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/crear`, { waitUntil: "networkidle" });
  await fillAll(page);
  await page.evaluate(() => window.scrollTo(0, 60));
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, "movil-negocio.png") });
  meta.movilNegocio = await rects(page, {
    logo: page.getByText("Cambiar logo").first(),
    nombre: page.getByLabel("Nombre comercial"),
  });
  const first = page.getByLabel("Descripción", { exact: true }).first();
  const y = await first.evaluate((el) => el.getBoundingClientRect().top + window.scrollY - 200);
  await page.evaluate((v) => window.scrollTo(0, v), y);
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, "movil-conceptos.png") });
  meta.movilConceptos = await rects(page, {
    desc1: page.getByLabel("Descripción", { exact: true }).nth(0),
    precio1: page.getByLabel("Precio unitario").nth(0),
  });
  await ctx.close();
}
await browser.close();
writeFileSync(path.join(OUT, "rects.json"), JSON.stringify(meta, null, 2));
console.log("Capturas en", OUT);
