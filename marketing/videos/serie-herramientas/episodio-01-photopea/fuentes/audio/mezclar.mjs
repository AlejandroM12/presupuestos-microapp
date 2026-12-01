// Mezcla narración + música/efectos (con la música bajando bajo la voz), normaliza a −14 LUFS (dos
// pasadas) y une el audio al video sin audio SIN recodificar la imagen. AAC-LC 192 kb/s, 48 kHz.
//
// Uso: node mezclar.mjs   (FFMPEG=ruta/ffmpeg.exe si no está en el PATH)
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ff = process.env.FFMPEG || "ffmpeg";
const TL = JSON.parse(readFileSync(path.join(here, "..", "timeline.json"), "utf8"));
const vozDir = path.join(here, "..", "voz", ".build");
const music = path.join(here, ".build", "musica.wav");
const video = path.join(here, "..", ".build-silent.mp4");
const out = path.resolve(here, "..", "..", "episodio-01-photopea.mp4");
const TARGET = "I=-14:TP=-1.5:LRA=9";

const inputs = ["-i", music];
TL.voz.forEach((v) => inputs.push("-i", path.join(vozDir, `${v.id}.wav`)));
const build = (off) => {
const chains = [];
TL.voz.forEach((v, i) => {
  const ms = Math.round(v.inicio * 1000);
  chains.push(`[${i + 1 + off}:a]aformat=sample_rates=48000:channel_layouts=stereo,highpass=f=90,acompressor=threshold=-20dB:ratio=3:attack=5:release=80,adelay=${ms}|${ms},volume=1.6[v${i}]`);
});
const vn = TL.voz.length;
chains.push(`${TL.voz.map((_, i) => `[v${i}]`).join("")}amix=inputs=${vn}:normalize=0:duration=longest,asplit=2[voz][vozsc]`);
chains.push(`[${off}:a]volume=0.55[m]`);
chains.push(`[m][vozsc]sidechaincompress=threshold=0.03:ratio=7:attack=12:release=300:makeup=1[duck]`);
chains.push(`[duck][voz]amix=inputs=2:normalize=0:duration=longest,apad=whole_dur=${TL.duracion},atrim=0:${TL.duracion}[mix]`);
return chains.join(";");
};
const graph = build(0), graph2 = build(1);

// Pasada 1: medir
const m = spawnSync(ff, ["-hide_banner", ...inputs, "-filter_complex", `${graph};[mix]loudnorm=${TARGET}:print_format=json[o]`, "-map", "[o]", "-f", "null", "-"], { encoding: "utf8" });
const json = JSON.parse(m.stderr.slice(m.stderr.lastIndexOf("{"), m.stderr.lastIndexOf("}") + 1));
console.log("Medición:", json.input_i, "LUFS, pico", json.input_tp, "dBTP");
const meas = `measured_I=${json.input_i}:measured_TP=${json.input_tp}:measured_LRA=${json.input_lra}:measured_thresh=${json.input_thresh}:offset=${json.target_offset}`;

// Pasada 2: normalizar y unir con el video
const r = spawnSync(ff, [
  "-y", "-hide_banner", "-loglevel", "error", "-i", video, ...inputs,
  "-filter_complex", `${graph2};[mix]loudnorm=${TARGET}:${meas}:linear=true,aresample=48000[o]`,
  "-map", "0:v:0", "-map", "[o]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
  "-t", String(TL.duracion), "-movflags", "+faststart", out,
], { stdio: "inherit" });
if (r.status !== 0) throw new Error("ffmpeg falló");
console.log("Video final:", out);
