// Sintetiza cada línea de la narración con Piper (es_AR-daniela-high, local) y recorta silencios.
// Uso: node sintetizar.mjs <python-con-piper> <modelo.onnx>
import { readFileSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const [py, model] = process.argv.slice(2);
const ffmpeg = process.env.FFMPEG || "ffmpeg";
const lines = JSON.parse(readFileSync(path.join(here, "lineas.json"), "utf8"));
const out = path.join(here, ".build");
mkdirSync(out, { recursive: true });
for (const l of lines) {
  const raw = path.join(out, `${l.id}-raw.wav`);
  let r = spawnSync(py, ["-m", "piper", "-m", model, "--length-scale", "0.93", "-f", raw, "--", l.text], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(r.stderr);
  r = spawnSync(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", "-i", raw,
    "-af", "silenceremove=start_periods=1:start_threshold=-45dB:stop_periods=1:stop_threshold=-45dB:stop_duration=0.25,aresample=48000",
    path.join(out, `${l.id}.wav`)]);
  if (r.status !== 0) throw new Error("ffmpeg falló");
}
console.log("Voz sintetizada en", out);
