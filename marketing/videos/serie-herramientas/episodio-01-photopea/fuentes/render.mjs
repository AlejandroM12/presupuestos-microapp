// Renderiza compose.html cuadro a cuadro y arma el video sin audio con FFmpeg.
// Requiere: capture-photopea.mjs ejecutado, before.png / after.png (prepare-imagenes.mjs) y la voz sintetizada.
// Uso: node render.mjs [--frames=0,40,300]  (solo esos cuadros)   |   node render.mjs  (completo)
// Variable FFMPEG = ruta a ffmpeg si no está en el PATH.
import { chromium } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { readFileSync, mkdirSync, rmSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, ".render");
const FINAL = path.join(here, ".build-silent.mp4");
const ffmpeg = process.env.FFMPEG || "ffmpeg";
const TL = JSON.parse(readFileSync(path.join(here, "timeline.json"), "utf8"));
const CURSOR = JSON.parse(readFileSync(path.join(here, "cursor.json"), "utf8"));
const FPS = TL.fps;
const TOTAL = Math.round(TL.duracion * FPS);

// Duración de cada línea de voz (segundos) a partir de los WAV sintetizados
const VOZ = {};
for (const f of readdirSync(path.join(here, "voz", ".build"))) {
  const m = f.match(/^(l\d+)\.wav$/);
  if (!m) continue;
  const r = spawnSync(ffmpeg.replace(/ffmpeg(\.exe)?$/, "ffprobe$1"), ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path.join(here, "voz", ".build", f)], { encoding: "utf8" });
  VOZ[m[1]] = parseFloat(r.stdout);
}

const only = process.argv.find((a) => a.startsWith("--frames="))?.slice(9).split(",").map(Number);
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ args: ["--allow-file-access-from-files"] });
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
await page.addInitScript(([tl, cu, voz]) => { window.TL = tl; window.CURSOR = cu; window.VOZ = voz; }, [TL, CURSOR, VOZ]);
await page.goto(pathToFileURL(path.join(here, "compose.html")).href);
await page.evaluate(() => document.fonts.ready);

const frames = only ?? Array.from({ length: TOTAL }, (_, i) => i);
for (const n of frames) {
  await page.evaluate((i) => window.renderFrame(i), n);
  await page.screenshot({ path: path.join(OUT, `r${String(n).padStart(4, "0")}.png`) });
}
await browser.close();
if (only) { console.log("Cuadros de revisión en", OUT); process.exit(0); }

const r = spawnSync(ffmpeg, [
  "-y", "-hide_banner", "-loglevel", "error",
  "-framerate", String(FPS), "-i", path.join(OUT, "r%04d.png"),
  "-c:v", "libx264", "-profile:v", "high", "-level", "4.1", "-pix_fmt", "yuv420p",
  "-preset", "slow", "-crf", "18", "-r", String(FPS), "-g", "60", "-movflags", "+faststart",
  "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-an", FINAL,
], { stdio: "inherit" });
if (r.status !== 0) throw new Error("ffmpeg falló");
console.log("Video sin audio:", FINAL);
