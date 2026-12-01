// Pista de audio ORIGINAL del video de 15 s, sintetizada localmente (sin muestras, sin librerías
// de terceros, sin servicios externos): música instrumental + efectos sutiles sincronizados con las
// escenas de compose.html. Escribe un WAV estéreo de 48 kHz; mux-audio.mjs lo normaliza y lo
// agrega al video.
//
// Tempo 120 BPM (1 compás = 2 s): los cortes de escena (3 s, 8 s, 12 s) caen sobre pulsos.
// Progresión: Am – F – C – G – Am – F – C – C (acordes de tríada, sin copiar ninguna obra).
//
// Uso: node marketing/video-src/audio/make-audio.mjs [salida.wav]
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.argv[2] ?? path.join(here, ".build", "pista.wav");
const SR = 48000;
const DUR = 15;
const N = SR * DUR;
const BEAT = 0.5;

// --- utilidades -----------------------------------------------------------------------------
let seed = 20261120;
const rnd = () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const ramp = (t, a, b) => clamp((t - a) / (b - a));
const TAU = Math.PI * 2;

const bus = () => ({ L: new Float32Array(N), R: new Float32Array(N) });
const dry = bus(); // música y efectos sin retardo
const plk = bus(); // púas (con eco)
const pad = bus(); // colchón (con “ducking” por el bombo)

/** Escribe una voz mono en un bus con paneo de potencia constante. */
function voice(b, t0, len, gen, gain = 1, pan = 0) {
  const i0 = Math.max(0, Math.floor(t0 * SR));
  const i1 = Math.min(N, Math.floor((t0 + len) * SR));
  const th = ((pan + 1) * Math.PI) / 4;
  const gl = Math.cos(th) * gain, gr = Math.sin(th) * gain;
  for (let i = i0; i < i1; i++) {
    const v = gen((i - Math.floor(t0 * SR)) / SR);
    b.L[i] += v * gl;
    b.R[i] += v * gr;
  }
}

// --- voces ----------------------------------------------------------------------------------
const pluck = (f) => (t) => {
  const env = Math.min(1, t / 0.004) * Math.exp(-t * 7);
  let s = 0;
  for (let h = 1; h <= 6; h++) s += Math.sin(TAU * f * h * t) / (h * h * 0.6 + 0.4);
  return s * env * 0.5;
};
const padVoice = (f, len) => (t) => {
  const env = Math.min(1, t / 0.5) * Math.min(1, (len - t) / 0.6);
  let s = 0;
  for (const d of [-0.004, 0, 0.004]) {
    for (let h = 1; h <= 7; h++) s += Math.sin(TAU * f * (1 + d) * h * t) / (h * 1.2);
  }
  return s * env * 0.11;
};
const bassVoice = (f) => (t) => {
  const env = Math.min(1, t / 0.006) * Math.exp(-t * 4.2);
  return (Math.sin(TAU * f * t) + 0.35 * Math.sin(TAU * f * 2 * t)) * env * 0.7;
};
const kick = () => (t) => {
  const f = 45 + 95 * Math.exp(-t * 38);
  return Math.sin(TAU * f * t + 6 * (1 - Math.exp(-t * 38))) * Math.exp(-t * 16) * 0.9;
};
const hat = () => {
  let prev = 0;
  return (t) => {
    const n = rnd() * 2 - 1;
    const hp = n - prev; prev = n;
    return hp * Math.exp(-t * 70) * 0.5;
  };
};
/** Barrido de ruido filtrado (transición suave). */
const whoosh = (len, up = true) => {
  let lp = 0;
  return (t) => {
    const x = t / len;
    const sweep = up ? x : 1 - x;
    const cutoff = 300 * Math.pow(14, sweep); // 300 Hz → ~4 kHz
    const a = 1 - Math.exp((-TAU * cutoff) / SR);
    lp += a * ((rnd() * 2 - 1) - lp);
    const env = Math.sin(Math.PI * Math.pow(clamp(x), 1.4));
    return lp * env * 1.1;
  };
};
const pop = (f0, f1, len) => (t) =>
  Math.sin(TAU * (f1 + (f0 - f1) * Math.exp(-t * 30)) * t) * Math.exp(-t * (6 / len));
const boom = (f) => (t) => Math.sin(TAU * f * t) * Math.exp(-t * 6) * Math.min(1, t / 0.01);
const chime = (f) => (t) => {
  const env = Math.min(1, t / 0.003) * Math.exp(-t * 3.2);
  return (Math.sin(TAU * f * t) + 0.35 * Math.sin(TAU * f * 2.0 * t) + 0.15 * Math.sin(TAU * f * 3.01 * t)) * env * 0.5;
};

// --- música ---------------------------------------------------------------------------------
const CHORDS = [
  { notes: [57, 60, 64], root: 45 }, // Am
  { notes: [57, 60, 65], root: 41 }, // F
  { notes: [55, 60, 64], root: 48 }, // C
  { notes: [55, 59, 62], root: 43 }, // G
  { notes: [57, 60, 64], root: 45 }, // Am
  { notes: [57, 60, 65], root: 41 }, // F
  { notes: [55, 60, 64], root: 48 }, // C
  { notes: [55, 60, 64], root: 48 }, // C (resuelve)
];
const barOf = (t) => Math.min(CHORDS.length - 1, Math.floor(t / 2));

// Colchón: un acorde por compás, con solape
CHORDS.forEach((c, bar) => {
  const t0 = bar * 2 - (bar ? 0.05 : 0);
  const len = (bar === CHORDS.length - 1 ? 1 : 2) + 0.7;
  c.notes.forEach((m, k) => voice(pad, t0, len, padVoice(mtof(m - 12 + (k === 2 ? 12 : 0)), len), 1, (k - 1) * 0.35));
});

// Púas (arpegio): corcheas desde la escena 2, negras en la intro
const idx = [0, 1, 2, 1, 2, 1, 2, 1];
for (let step = 0; step < DUR * 2; step++) {
  const t = step * 0.25;
  if (t >= 14.6) break;
  const intro = t < 3;
  if (intro && step % 2) continue; // intro: solo negras
  const c = CHORDS[barOf(t)];
  const m = c.notes[idx[step % 8]] + 12;
  const accent = step % 2 === 0 ? 1 : 0.7;
  const level = (intro ? 0.38 : 0.62 + 0.18 * ramp(t, 8, 12)) * accent;
  voice(plk, t, 0.9, pluck(mtof(m)), level, ((step % 4) - 1.5) * 0.28);
}

// Ritmo y bajo desde la escena 2 (3 s)
const kickTimes = [];
for (let b = 6; b < 29; b++) {
  const t = b * BEAT;
  voice(dry, t, 0.35, kick(), 0.42 + 0.1 * ramp(t, 8, 12), 0);
  kickTimes.push(t);
  voice(dry, t + 0.25, 0.1, hat(), 0.16, 0.25); // contratiempo
  if (b % 2 === 0) voice(dry, t, 1.1, bassVoice(mtof(CHORDS[barOf(t)].root)), 0.5 + 0.1 * ramp(t, 8, 12), 0);
  else voice(dry, t + 0.25, 0.4, bassVoice(mtof(CHORDS[barOf(t)].root)), 0.32, 0);
}

// --- efectos sutiles ------------------------------------------------------------------------
// Transiciones de escena (con el movimiento de las escenas: 2.75–3.1, 7.7–8.1, 11.75–12.15)
voice(dry, 2.62, 0.5, whoosh(0.5, true), 0.16, -0.2);
voice(dry, 7.58, 0.5, whoosh(0.5, true), 0.16, 0.2);
voice(dry, 11.62, 0.5, whoosh(0.5, true), 0.18, 0);
voice(dry, 3.0, 0.7, boom(60), 0.28, 0);
voice(dry, 8.0, 0.7, boom(60), 0.28, 0);
voice(dry, 12.0, 0.9, boom(52), 0.4, 0);
// Entradas de la escena 1 (mensaje informal y presupuesto profesional)
voice(dry, 0.5, 0.2, pop(520, 380, 0.2), 0.12, -0.3);
voice(dry, 1.2, 0.25, pop(820, 560, 0.25), 0.16, 0.2);
// CTA final: el botón aparece y luego un destello suave
voice(dry, 12.7, 0.25, pop(700, 480, 0.25), 0.16, 0);
voice(dry, 13.2, 1.8, chime(mtof(91)), 0.14, -0.1); // G6
voice(dry, 13.26, 1.8, chime(mtof(96)), 0.12, 0.1); // C7
voice(dry, 13.34, 1.8, chime(mtof(100)), 0.08, 0.15); // E7

// Swell antes del CTA y cierre
voice(dry, 11.2, 0.85, whoosh(0.85, true), 0.06, 0);

// --- mezcla ---------------------------------------------------------------------------------
// Eco ping-pong en las púas (corchea con puntillo = 0,375 s)
const dl = Math.round(0.375 * SR);
for (let i = 0; i < N; i++) {
  const eL = i >= dl ? plk.R[i - dl] * 0.38 : 0;
  const eR = i >= dl ? plk.L[i - dl] * 0.38 : 0;
  plk.L[i] += eL;
  plk.R[i] += eR;
}
// Reverb sencilla (peines) sobre púas y colchón
function comb(b, delays) {
  const out = bus();
  for (const [d, g] of delays) {
    const n = Math.round(d * SR);
    const tmpL = new Float32Array(N), tmpR = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      tmpL[i] = b.L[i] + (i >= n ? tmpL[i - n] * g : 0);
      tmpR[i] = b.R[i] + (i >= n ? tmpR[i - n] * g : 0);
    }
    for (let i = 0; i < N; i++) { out.L[i] += tmpL[i] / delays.length; out.R[i] += tmpR[i] / delays.length; }
  }
  return out;
}
const revIn = bus();
for (let i = 0; i < N; i++) { revIn.L[i] = plk.L[i] * 0.5 + pad.L[i] * 0.3; revIn.R[i] = plk.R[i] * 0.5 + pad.R[i] * 0.3; }
const rev = comb(revIn, [[0.0297, 0.62], [0.0371, 0.58], [0.0411, 0.55], [0.0437, 0.5]]);

// “Ducking” del colchón con el bombo
const duck = new Float32Array(N).fill(1);
for (const kt of kickTimes) {
  const i0 = Math.floor(kt * SR);
  for (let i = i0; i < Math.min(N, i0 + SR * 0.4); i++) duck[i] = Math.min(duck[i], 1 - 0.4 * Math.exp(-((i - i0) / SR) * 9));
}

const outL = new Float32Array(N), outR = new Float32Array(N);
for (let i = 0; i < N; i++) {
  const t = i / SR;
  // Dinámica de la música: intro suave → escena 2 → escena 3 → cierre
  const musicGain = 0.8 + 0.2 * ramp(t, 3, 8);
  const fadeIn = ramp(t, 0, 0.35);
  const fadeOut = 1 - ramp(t, 14.2, 15);
  const g = fadeIn * fadeOut;
  outL[i] = (dry.L[i] + (plk.L[i] + pad.L[i] * duck[i]) * musicGain + rev.L[i] * 0.55) * g;
  outR[i] = (dry.R[i] + (plk.R[i] + pad.R[i] * duck[i]) * musicGain + rev.R[i] * 0.55) * g;
}

// Limitador suave (sin recortes duros) y filtro pasa-altos de 30 Hz para limpiar el subgrave
let pl = 0, pr = 0, hl = 0, hr = 0;
const hpa = Math.exp((-TAU * 30) / SR);
const pcm = Buffer.alloc(N * 4);
for (let i = 0; i < N; i++) {
  hl = hpa * (hl + outL[i] - pl); pl = outL[i];
  hr = hpa * (hr + outR[i] - pr); pr = outR[i];
  const l = Math.tanh(hl * 0.9) * 0.95, r = Math.tanh(hr * 0.9) * 0.95;
  pcm.writeInt16LE(Math.round(clamp(l, -1, 1) * 32767), i * 4);
  pcm.writeInt16LE(Math.round(clamp(r, -1, 1) * 32767), i * 4 + 2);
}

const header = Buffer.alloc(44);
header.write("RIFF", 0); header.writeUInt32LE(36 + pcm.length, 4); header.write("WAVE", 8);
header.write("fmt ", 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20);
header.writeUInt16LE(2, 22); header.writeUInt32LE(SR, 24); header.writeUInt32LE(SR * 4, 28);
header.writeUInt16LE(4, 32); header.writeUInt16LE(16, 34); header.write("data", 36);
header.writeUInt32LE(pcm.length, 40);
import { mkdirSync } from "node:fs";
mkdirSync(path.dirname(OUT), { recursive: true });
writeFileSync(OUT, Buffer.concat([header, pcm]));
console.log(`Pista escrita: ${OUT} (${DUR} s, ${SR} Hz, estéreo)`);
