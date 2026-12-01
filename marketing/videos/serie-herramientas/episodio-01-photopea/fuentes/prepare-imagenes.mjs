// Recorta el lienzo (sin interfaz) de las capturas reales: before.png (foto abierta) y after.png (resultado).
// Uso: FFMPEG=ruta/ffmpeg.exe node prepare-imagenes.mjs
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const ff = process.env.FFMPEG || "ffmpeg";
const crop = (src, out) => {
  const r = spawnSync(ff, ["-v", "error", "-y", "-i", path.join(here, src), "-vf", "crop=1280:1396:188:196", path.join(here, out)]);
  if (r.status !== 0) throw new Error("ffmpeg falló");
};
crop(".frames/p0120.jpg", "before.png");
crop(".frames/final-ui.png", "after.png");
console.log("before.png / after.png listos");
