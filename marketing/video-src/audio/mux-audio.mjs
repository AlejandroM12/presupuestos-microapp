// Normaliza la pista (EBU R128, dos pasadas) y la agrega al video SIN volver a codificar la imagen:
// el flujo de video del original se copia tal cual (-c:v copy). Audio AAC-LC 192 kb/s, 48 kHz.
//
// Uso: node marketing/video-src/audio/mux-audio.mjs [--src=… --out=…]        (FFMPEG=ruta/ffmpeg.exe si no está en el PATH)
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ffmpeg = process.env.FFMPEG || "ffmpeg";
const wav = path.join(here, ".build", "pista.wav");
const arg = (name, def) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? def;
// Por defecto: video sin audio v1 → v1 con audio. Para v2: --src=<mp4 sin audio> --out=tiktok-lanzamiento-01-v2.mp4
const src = path.resolve(arg("src", path.join(here, "..", "..", "videos", "tiktok-lanzamiento-01.mp4")));
const out = path.resolve(here, "..", "..", "videos", arg("out", "tiktok-lanzamiento-01-audio.mp4"));
const TARGET = "I=-14:TP=-1.5:LRA=7";

// Pasada 1: medir
const m = spawnSync(ffmpeg, ["-hide_banner", "-i", wav, "-af", `loudnorm=${TARGET}:print_format=json`, "-f", "null", "-"], { encoding: "utf8" });
const json = JSON.parse(m.stderr.slice(m.stderr.lastIndexOf("{"), m.stderr.lastIndexOf("}") + 1));
const meas = `measured_I=${json.input_i}:measured_TP=${json.input_tp}:measured_LRA=${json.input_lra}:measured_thresh=${json.input_thresh}:offset=${json.target_offset}`;
console.log("Medición de entrada:", json.input_i, "LUFS, pico", json.input_tp, "dBTP");

// Pasada 2: normalizar y unir con el video original
const args = [
  "-y", "-hide_banner", "-loglevel", "error",
  "-i", src, "-i", wav,
  "-map", "0:v:0", "-map", "1:a:0",
  "-c:v", "copy",
  "-af", `loudnorm=${TARGET}:${meas}:linear=true,aresample=48000`,
  "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
  "-t", "15", "-movflags", "+faststart",
  out,
];
const r = spawnSync(ffmpeg, args, { stdio: "inherit" });
if (r.status !== 0) throw new Error("ffmpeg falló");
console.log(`Video con audio: ${out}`);
