// Música instrumental ORIGINAL y efectos del episodio 1, sintetizados localmente (sin muestras ni
// librerías de terceros). Los efectos siguen los tiempos de timeline.json ("efectos").
// Escribe .build/musica.wav (estéreo, 48 kHz). Mismo enfoque que marketing/video-src/audio/make-audio.mjs.
//
// Uso: node make-music.mjs
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const TL = JSON.parse(readFileSync(path.join(here, "..", "timeline.json"), "utf8"));
const OUT = path.join(here, ".build", "musica.wav");
const SR = 48000, DUR = TL.duracion, N = Math.round(SR * DUR);
const BPM = 108, BEAT = 60 / BPM, BAR = BEAT * 4;
const TAU = Math.PI * 2;

let seed = 20261121;
const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const ramp = (t, a, b) => clamp((t - a) / (b - a));
const bus = () => ({ L: new Float32Array(N), R: new Float32Array(N) });
const dry = bus(), plk = bus(), pad = bus();
function voice(b, t0, len, gen, gain = 1, pan = 0) {
  const i0 = Math.max(0, Math.floor(t0 * SR)), i1 = Math.min(N, Math.floor((t0 + len) * SR));
  const th = ((pan + 1) * Math.PI) / 4, gl = Math.cos(th) * gain, gr = Math.sin(th) * gain;
  for (let i = i0; i < i1; i++) { const v = gen((i - Math.floor(t0 * SR)) / SR); b.L[i] += v * gl; b.R[i] += v * gr; }
}

// --- voces
const pluck = (f) => (t) => { const env = Math.min(1, t / 0.004) * Math.exp(-t * 7); let s = 0; for (let h = 1; h <= 6; h++) s += Math.sin(TAU * f * h * t) / (h * h * 0.6 + 0.4); return s * env * 0.5; };
const padVoice = (f, len) => (t) => { const env = Math.min(1, t / 0.5) * Math.min(1, (len - t) / 0.6); let s = 0; for (const d of [-0.004, 0, 0.004]) for (let h = 1; h <= 7; h++) s += Math.sin(TAU * f * (1 + d) * h * t) / (h * 1.2); return s * env * 0.1; };
const bassVoice = (f) => (t) => (Math.sin(TAU * f * t) + 0.35 * Math.sin(TAU * f * 2 * t)) * Math.min(1, t / 0.006) * Math.exp(-t * 4.2) * 0.7;
const kick = () => (t) => Math.sin(TAU * (45 + 95 * Math.exp(-t * 38)) * t + 6 * (1 - Math.exp(-t * 38))) * Math.exp(-t * 16) * 0.9;
const hat = () => { let prev = 0; return (t) => { const n = rnd() * 2 - 1, hp = n - prev; prev = n; return hp * Math.exp(-t * 70) * 0.5; }; };
const whoosh = (len) => { let lp = 0; return (t) => { const x = t / len, cutoff = 300 * Math.pow(14, x), a = 1 - Math.exp((-TAU * cutoff) / SR); lp += a * ((rnd() * 2 - 1) - lp); return lp * Math.sin(Math.PI * Math.pow(clamp(x), 1.4)) * 1.1; }; };
const pop = (f0, f1, len) => (t) => Math.sin(TAU * (f1 + (f0 - f1) * Math.exp(-t * 30)) * t) * Math.exp(-t * (6 / len));
const boom = (f) => (t) => Math.sin(TAU * f * t) * Math.exp(-t * 6) * Math.min(1, t / 0.01);
const chime = (f) => (t) => (Math.sin(TAU * f * t) + 0.35 * Math.sin(TAU * f * 2 * t) + 0.15 * Math.sin(TAU * f * 3.01 * t)) * Math.min(1, t / 0.003) * Math.exp(-t * 3.2) * 0.5;
const tic = () => (t) => Math.sin(TAU * 1800 * t) * Math.exp(-t * 90) * 0.6;
const tecla = () => { let prev = 0; return (t) => { const n = rnd() * 2 - 1, hp = n - prev; prev = n; return hp * Math.exp(-t * 160) * 0.7; }; };
const sweepTone = () => (t) => { const f = 500 * Math.pow(3, t / 0.35); return Math.sin(TAU * f * t) * Math.sin(Math.PI * clamp(t / 0.35)) * 0.4; };

// --- música: C – Am – F – G, un acorde por compás
const CH = [
  { n: [60, 64, 67], r: 36 }, { n: [57, 60, 64], r: 33 }, { n: [57, 60, 65], r: 29 }, { n: [55, 59, 62], r: 31 },
];
const chordAt = (t) => CH[Math.floor(t / BAR) % CH.length];
for (let bar = 0; bar * BAR < DUR; bar++) {
  const c = CH[bar % CH.length], t0 = bar * BAR - (bar ? 0.05 : 0), len = BAR + 0.7;
  c.n.forEach((m, k) => voice(pad, t0, len, padVoice(mtof(m - 12 + (k === 2 ? 12 : 0)), len), 1, (k - 1) * 0.35));
}
const idx = [0, 1, 2, 1, 2, 1, 2, 1];
const arpStart = 1.3, buildT = 9.4, endT = 23.5;
for (let step = 0; step * (BEAT / 2) < DUR - 0.5; step++) {
  const t = step * (BEAT / 2);
  if (t < arpStart || t > DUR - 0.9) continue;
  if (t < buildT && step % 2) continue;                       // al comienzo: solo negras
  const c = chordAt(t), m = c.n[idx[step % 8]] + 12;
  const level = (t < buildT ? 0.34 : 0.48 + 0.14 * ramp(t, buildT, 15)) * (step % 2 === 0 ? 1 : 0.7) * (t > endT ? 0.8 : 1);
  voice(plk, t, 0.9, pluck(mtof(m)), level, ((step % 4) - 1.5) * 0.28);
}
const kicks = [];
for (let b = Math.ceil(arpStart / BEAT); b * BEAT < DUR - 1.4; b++) {
  const t = b * BEAT;
  if (t < 3.4) continue;
  voice(dry, t, 0.35, kick(), t < buildT ? 0.3 : 0.4, 0); kicks.push(t);
  voice(dry, t + BEAT / 2, 0.1, hat(), t < buildT ? 0.1 : 0.15, 0.25);
  if (b % 2 === 0) voice(dry, t, 1.1, bassVoice(mtof(chordAt(t).r + 12)), t < buildT ? 0.36 : 0.5, 0);
}
// --- efectos
const S = { whoosh: () => [0.5, whoosh(0.5), 0.17], pop: () => [0.2, pop(760, 520, 0.2), 0.15], golpe: () => [0.8, boom(56), 0.38], tic: () => [0.1, tic(), 0.3], tecla: () => [0.06, tecla(), 0.2], barrido: () => [0.4, sweepTone(), 0.1] };
for (const e of TL.efectos) {
  if (e.tipo === "destello") {
    [[91, 0], [96, 0.07], [100, 0.14]].forEach(([m, dt], i) => voice(dry, e.t + dt, 1.8, chime(mtof(m)), 0.14 - i * 0.02, (i - 1) * 0.15));
    continue;
  }
  const [len, gen, g] = S[e.tipo]();
  const lead = e.tipo === "whoosh" ? 0.12 : 0;
  voice(dry, Math.max(0, e.t - lead), len, gen, g, e.tipo === "tecla" ? (rnd() - 0.5) * 0.4 : 0);
}
// --- mezcla
const dl = Math.round(0.375 * SR);
for (let i = 0; i < N; i++) { const eL = i >= dl ? plk.R[i - dl] * 0.35 : 0, eR = i >= dl ? plk.L[i - dl] * 0.35 : 0; plk.L[i] += eL; plk.R[i] += eR; }
function comb(b, delays) {
  const out = bus();
  for (const [d, g] of delays) {
    const n = Math.round(d * SR), tl = new Float32Array(N), tr = new Float32Array(N);
    for (let i = 0; i < N; i++) { tl[i] = b.L[i] + (i >= n ? tl[i - n] * g : 0); tr[i] = b.R[i] + (i >= n ? tr[i - n] * g : 0); }
    for (let i = 0; i < N; i++) { out.L[i] += tl[i] / delays.length; out.R[i] += tr[i] / delays.length; }
  }
  return out;
}
const revIn = bus();
for (let i = 0; i < N; i++) { revIn.L[i] = plk.L[i] * 0.5 + pad.L[i] * 0.3; revIn.R[i] = plk.R[i] * 0.5 + pad.R[i] * 0.3; }
const rev = comb(revIn, [[0.0297, 0.62], [0.0371, 0.58], [0.0411, 0.55], [0.0437, 0.5]]);
const duck = new Float32Array(N).fill(1);
for (const kt of kicks) { const i0 = Math.floor(kt * SR); for (let i = i0; i < Math.min(N, i0 + SR * 0.4); i++) duck[i] = Math.min(duck[i], 1 - 0.35 * Math.exp(-((i - i0) / SR) * 9)); }
const pcm = Buffer.alloc(N * 4);
let pl = 0, pr = 0, hl = 0, hr = 0;
const hpa = Math.exp((-TAU * 30) / SR);
for (let i = 0; i < N; i++) {
  const t = i / SR, g = ramp(t, 0, 0.3) * (1 - ramp(t, DUR - 1.0, DUR));
  const mg = 0.75 + 0.25 * ramp(t, 3.4, 9.4);
  const l = (dry.L[i] + (plk.L[i] + pad.L[i] * duck[i]) * mg + rev.L[i] * 0.55) * g;
  const r = (dry.R[i] + (plk.R[i] + pad.R[i] * duck[i]) * mg + rev.R[i] * 0.55) * g;
  hl = hpa * (hl + l - pl); pl = l; hr = hpa * (hr + r - pr); pr = r;
  pcm.writeInt16LE(Math.round(clamp(Math.tanh(hl * 0.9) * 0.95, -1, 1) * 32767), i * 4);
  pcm.writeInt16LE(Math.round(clamp(Math.tanh(hr * 0.9) * 0.95, -1, 1) * 32767), i * 4 + 2);
}
const header = Buffer.alloc(44);
header.write("RIFF", 0); header.writeUInt32LE(36 + pcm.length, 4); header.write("WAVE", 8); header.write("fmt ", 12);
header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(2, 22); header.writeUInt32LE(SR, 24);
header.writeUInt32LE(SR * 4, 28); header.writeUInt16LE(4, 32); header.writeUInt16LE(16, 34); header.write("data", 36); header.writeUInt32LE(pcm.length, 40);
mkdirSync(path.dirname(OUT), { recursive: true });
writeFileSync(OUT, Buffer.concat([header, pcm]));
console.log(`Música y efectos: ${OUT} (${DUR} s)`);
