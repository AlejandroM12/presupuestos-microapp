// Renderiza compose.html cuadro a cuadro (1080×1920, 30 fps) y arma el MP4 con FFmpeg.
//
// Requisitos: Playwright (ya está en el proyecto) y un ffmpeg. Si no hay ffmpeg en el PATH se usa
// la variable FFMPEG (ruta al ejecutable). Antes hay que correr capture-editor.mjs una vez.
//
// Opciones: --compose=compose-v2.html --editor=editor-v2 --out=archivo.mp4
// Uso: node marketing/video-src/render.mjs [--frames=0,45,100]   (solo esos cuadros, para revisar)
//      node marketing/video-src/render.mjs                         (video completo)
import { chromium } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.join(here, ".render");
const arg = (name, def) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? def;
const COMPOSE = arg("compose", "compose.html");
const EDITOR_DIR = arg("editor", "editor");
const FINAL = path.resolve(here, "..", "videos", arg("out", "tiktok-lanzamiento-01.mp4"));
const FPS = 30;
const TOTAL = 15 * FPS;
const ffmpeg = process.env.FFMPEG || "ffmpeg";

const only = process.argv.find((a) => a.startsWith("--frames="))?.slice(9).split(",").map(Number);
if (!existsSync(path.join(here, ".frames", EDITOR_DIR, "f0000.jpg"))) {
  throw new Error("Faltan los cuadros del editor: ejecutá primero capture-editor.mjs");
}
rmSync(OUT_DIR, { recursive: true, force: true });
mkdirSync(OUT_DIR, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
await page.goto(pathToFileURL(path.join(here, COMPOSE)).href);
await page.evaluate(() => document.fonts.ready);

const frames = only ?? Array.from({ length: TOTAL }, (_, i) => i);
for (const n of frames) {
  await page.evaluate((i) => window.renderFrame(i), n);
  await page.screenshot({ path: path.join(OUT_DIR, `r${String(n).padStart(4, "0")}.png`) });
}
await browser.close();
if (only) {
  console.log(`Cuadros de revisión en ${OUT_DIR}`);
  process.exit(0);
}

mkdirSync(path.dirname(FINAL), { recursive: true });
const args = [
  "-y", "-hide_banner", "-loglevel", "error",
  "-framerate", String(FPS), "-i", path.join(OUT_DIR, "r%04d.png"),
  "-c:v", "libx264", "-profile:v", "high", "-level", "4.1", "-pix_fmt", "yuv420p",
  "-preset", "slow", "-crf", "18", "-r", String(FPS), "-g", "60",
  "-movflags", "+faststart",
  "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
  "-an", FINAL,
];
const r = spawnSync(ffmpeg, args, { stdio: "inherit" });
if (r.status !== 0) throw new Error("ffmpeg falló");
console.log(`Video: ${FINAL}`);
