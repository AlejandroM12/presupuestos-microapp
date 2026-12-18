// Graba, cuadro a cuadro (30 fps), una interacción REAL con el editor publicado: se escribe un
// presupuesto de ejemplo y se abre la vista previa. Es determinista: cada cuadro avanza un paso
// guionado y toma una captura, así el video no depende de la velocidad de la máquina.
//
// Uso: node marketing/video-src/capture-editor.mjs [URL_BASE]
// Salida: marketing/video-src/.frames/editor/f0000.jpg …
import { chromium } from "@playwright/test";
import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.argv[2] ?? "https://presupuestos.atajolab.com.ar";
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".frames", "editor");
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 390, height: 780 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});
const page = await ctx.newPage();
await page.goto(`${BASE}/crear`, { waitUntil: "networkidle" });
// Oculta solo los avisos transitorios de validación mientras se escribe (la grabación es un
// recorrido guionado); el resto de la interfaz es la real, sin tocar.
await page.addStyleTag({
  content:
    "*{caret-color:#14213d !important}[role=alert]{display:none !important}" +
    '[aria-invalid="true"]{border-color:var(--input) !important;box-shadow:none !important}',
});

let n = 0;
const shot = async () => {
  await page.screenshot({ path: path.join(OUT, `f${String(n++).padStart(4, "0")}.jpg`), type: "jpeg", quality: 90 });
};
const hold = async (frames) => {
  for (let i = 0; i < frames; i++) await shot();
};
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const scrollTo = async (target, frames) => {
  const from = await page.evaluate(() => window.scrollY);
  for (let i = 1; i <= frames; i++) {
    await page.evaluate((y) => window.scrollTo(0, y), from + (target - from) * ease(i / frames));
    await shot();
  }
};
const scrollToEl = async (loc, frames, offset = 230) => {
  const y = await loc.evaluate((el, o) => el.getBoundingClientRect().top + window.scrollY - o, offset);
  await scrollTo(Math.max(0, y), frames);
};
/** Escribe `text` avanzando `perFrame` caracteres por cuadro. */
const type = async (loc, text, perFrame) => {
  for (let i = perFrame; i < text.length + perFrame; i += perFrame) {
    await loc.fill(text.slice(0, Math.min(i, text.length)));
    await shot();
  }
};

const rows = [
  ["Diagnóstico y visita técnica", "14500"],
  ["Carga de gas refrigerante R410A", "30400"],
  ["Mano de obra técnica (2 horas)", "32000"],
];

await scrollTo(130, 1);
await hold(5);
await type(page.getByLabel("Nombre comercial"), "Clima Hogar Servicio Técnico", 2);
await hold(2);

const customer = page.getByLabel("Nombre", { exact: true });
await scrollToEl(customer, 9);
await type(customer, "Lucía Fernández", 2);

const title = page.getByLabel("Título");
await scrollToEl(title, 9);
await type(title, "Reparación de aire acondicionado", 3);

for (let r = 0; r < rows.length; r++) {
  if (r > 0) {
    await page.getByRole("button", { name: /Agregar concepto/i }).click();
  }
  const desc = page.getByLabel("Descripción", { exact: true }).nth(r);
  await scrollToEl(desc, r === 0 ? 9 : 5, 200);
  await type(desc, rows[r][0], 4);
  await type(page.getByLabel("Precio unitario").nth(r), rows[r][1], 2);
}
await hold(3);

// Vuelve arriba y abre la vista previa del presupuesto
await scrollTo(0, 7);
await page.getByRole("tab", { name: "Vista previa" }).click();
await page.waitForTimeout(400);
await page.evaluate(() => window.scrollTo(0, 0));
await hold(32);

await browser.close();
console.log(`Cuadros capturados: ${n}`);
