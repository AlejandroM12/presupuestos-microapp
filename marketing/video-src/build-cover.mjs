// Genera las portadas PNG a partir de cover.html (1080×1920 y 1080×1440).
// Uso: node marketing/video-src/build-cover.mjs
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(here, "..", "portadas");
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
for (const [v, w, h, file] of [
  ["story", 1080, 1920, "tiktok-lanzamiento-01.png"],
  ["profile", 1080, 1440, "tiktok-lanzamiento-01-perfil.png"],
]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.goto(`${pathToFileURL(path.join(here, "cover.html")).href}?v=${v}`);
  await page.evaluate(() => document.fonts.ready);
  console.log(v, await page.evaluate(() => JSON.stringify(window.__layout)));
  await page.screenshot({ path: path.join(out, file) });
  await page.close();
}
await browser.close();
console.log("Portadas en", out);
