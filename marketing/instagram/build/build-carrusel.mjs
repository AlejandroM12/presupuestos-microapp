// Renderiza carrusel.html (5 diapositivas de 1080×1350) y arma la vista previa conjunta.
// Uso: node marketing/instagram/build/build-carrusel.mjs
// Antes (una vez, o si cambia el editor): node marketing/instagram/build/capture-editor-ig.mjs
import { chromium } from "@playwright/test";
import { readFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(here, "..", "carrusel-lanzamiento-01");
mkdirSync(OUT, { recursive: true });
const names = ["01-gancho", "02-editor", "03-personalizacion", "04-pdf", "05-cta"];

const browser = await chromium.launch({ args: ["--allow-file-access-from-files"] });
for (let i = 0; i < 5; i++) {
  const page = await browser.newPage({ viewport: { width: 1080, height: 1350 } });
  // fetch() de capturas/rects.json necesita http; se inyecta como ruta virtual
  await page.route("**/capturas/rects.json", (route) =>
    route.fulfill({ contentType: "application/json", body: readFileSync(path.join(here, "capturas", "rects.json")) }),
  );
  await page.goto(`${pathToFileURL(path.join(here, "carrusel.html")).href}?s=${i + 1}`);
  await page.waitForFunction(() => window.__ready === true);
  await page.screenshot({ path: path.join(OUT, `${names[i]}.png`) });
  await page.close();
}

// Vista previa: las cinco juntas, como se ven en el feed al deslizar
const imgs = names.map((n) => `data:image/png;base64,${readFileSync(path.join(OUT, `${n}.png`)).toString("base64")}`);
const page = await browser.newPage({ viewport: { width: 2900, height: 800 } });
await page.setContent(`<body style="margin:0;background:#e9eaf0;display:flex;gap:20px;padding:30px;width:2900px;height:800px;align-items:center">
  ${imgs.map((s) => `<img src="${s}" style="width:540px;height:675px;border-radius:6px;box-shadow:0 8px 26px rgba(0,0,0,.25)">`).join("")}</body>`);
await page.screenshot({ path: path.join(OUT, "preview-carrusel.png") });
await browser.close();
console.log("Carrusel en", OUT);
