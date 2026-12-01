// Genera la portada 1080×1920 (../portada-ep01-photopea.png) desde portada.html.
// Uso: node build-portada.mjs
import { chromium } from "@playwright/test";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const browser = await chromium.launch({ args: ["--allow-file-access-from-files"] });
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
await page.goto(pathToFileURL(path.join(here, "portada.html")).href);
await page.evaluate(() => document.fonts.ready);
await Promise.all([...await page.$$("img")].map((i) => i.evaluate((el) => el.decode())));
await page.screenshot({ path: path.resolve(here, "..", "portada-ep01-photopea.png") });
await browser.close();
console.log("Portada lista");
