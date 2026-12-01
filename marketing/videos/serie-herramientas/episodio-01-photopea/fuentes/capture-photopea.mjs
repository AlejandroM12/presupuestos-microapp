// Graba, cuadro a cuadro (30 fps), una sesión REAL de Photopea (https://www.photopea.com):
// abre una foto, selecciona el cuero con la varita mágica, cambia el color con Matiz/Saturación,
// agrega un texto y le aplica sombra. Cada cuadro avanza un paso guionado y toma una captura, así el
// resultado no depende de la velocidad de la máquina. La captura excluye la columna de anuncios
// de terceros (solo se guarda el área x 0–1100 de la aplicación). El cursor no se captura: se guarda
// su posición en cursor.json y se dibuja en la composición.
//
// Uso: node capture-photopea.mjs <foto.jpg>      Salida: .frames/p0000.jpg … + cursor.json + marcas.json
import { chromium } from "@playwright/test";
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, ".frames");
const PHOTO = path.resolve(process.argv[2]);
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const FPS = 30;
const CLIP = { x: 0, y: 0, width: 1100, height: 800 };

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
await page.goto("https://www.photopea.com", { waitUntil: "domcontentloaded" });
await page.getByRole("button", { name: "Start using Photopea" }).first().click();
await page.waitForTimeout(6000);

const sleep = (ms) => page.waitForTimeout(ms);
const clickText = async (txt) => {
  const pos = await page.evaluate((t) => {
    const e = [...document.querySelectorAll("*")].find((x) => x.children.length === 0 && x.offsetParent && x.textContent.trim() === t);
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];
  }, txt);
  if (!pos) throw new Error("No se encontró: " + txt);
  await page.mouse.click(pos[0], pos[1]);
  return pos;
};
const textPos = (txt) =>
  page.evaluate((t) => {
    const e = [...document.querySelectorAll("*")].find((x) => x.children.length === 0 && x.offsetParent && x.textContent.trim() === t);
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];
  }, txt);

// ---------------------------------------------------------------- preparación (fuera de cámara)
await page.locator('input[type="file"]').first().setInputFiles(PHOTO);
await sleep(4000);
await page.mouse.click(19, 175); await sleep(400);            // varita mágica
await page.mouse.click(716, 48);                              // contigüidad desactivada
await page.mouse.click(580, 48, { clickCount: 3 }); await page.keyboard.type("45"); await page.keyboard.press("Enter");
await page.mouse.click(12, 679); await sleep(900);            // color frontal
await page.mouse.click(492, 461, { clickCount: 3 }); await page.keyboard.type("f08a3c"); await page.keyboard.press("Enter");
await clickText("OK"); await sleep(400);
await page.mouse.click(19, 491); await sleep(600);            // herramienta de texto
await page.mouse.click(310, 48, { clickCount: 3 }); await page.keyboard.type("72"); await page.keyboard.press("Enter");
await page.mouse.click(377, 48); await sleep(800);
await page.mouse.click(492, 461, { clickCount: 3 }); await page.keyboard.type("f08a3c"); await page.keyboard.press("Enter");
await clickText("OK"); await sleep(400);
await page.mouse.click(19, 83); await sleep(400);             // herramienta mover
await page.mouse.click(153, 80); await sleep(1500);            // cierra el documento de prueba (vuelve al inicio)
await page.screenshot({ path: path.join(OUT, "setup-inicio.png"), clip: CLIP });

// ---------------------------------------------------------------- grabación
let n = 0;
let mx = 640, my = 420, mdown = false, mvis = false;
const cursor = [];
const marks = {};
const frame = async () => {
  await page.screenshot({ path: path.join(OUT, `p${String(n).padStart(4, "0")}.jpg`), type: "jpeg", quality: 88, clip: CLIP });
  cursor.push([mx, my, mdown ? 1 : 0, mvis ? 1 : 0]);
  n++;
};
const hold = async (frames) => {
  const src = path.join(OUT, `p${String(n - 1).padStart(4, "0")}.jpg`);
  for (let i = 0; i < frames; i++) {
    copyFileSync(src, path.join(OUT, `p${String(n).padStart(4, "0")}.jpg`));
    cursor.push([mx, my, mdown ? 1 : 0, mvis ? 1 : 0]);
    n++;
  }
};
const untilT = async (t) => { while (n < Math.round(t * FPS)) await frame(); };
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const glide = async (x, y, secs) => {
  mvis = true;
  const x0 = mx, y0 = my, k = Math.max(1, Math.round(secs * FPS));
  for (let i = 1; i <= k; i++) {
    const e = ease(i / k);
    mx = x0 + (x - x0) * e; my = y0 + (y - y0) * e;
    await page.mouse.move(mx, my);
    await frame();
  }
};
const click = async () => {
  mdown = true; await page.mouse.down(); await frame();
  mdown = false; await page.mouse.up(); await sleep(120); await frame();
};
const setRanges = (hue, sat) =>
  page.evaluate(([h, s]) => {
    const r = [...document.querySelectorAll("input[type=range]")].filter((e) => e.offsetParent);
    const set = (el, v) => { el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); };
    set(r[0], h); set(r[1], s);
  }, [hue, sat]);
const wrap = (h) => ((((h + 180) % 360) + 360) % 360) - 180;
const lerp = (a, b, x) => a + (b - a) * x;

// Escena 2 (1.3–3.4): pantalla de inicio de Photopea, con los formatos que abre
await frame();
await hold(Math.round(2.2 * FPS) - n);

// Escena 3 (3.4–6.4): se abre la foto
marks.abrirFoto = n / FPS;
await page.locator('input[type="file"]').first().setInputFiles(PHOTO);
await sleep(300);
for (let i = 0; i < 24; i++) { await sleep(60); await frame(); }
await untilT(3.4);
await hold(Math.round(4.5 * FPS) - n);

// Escena 4 (6.4–9.4): varita mágica sobre el cuero
await glide(19, 175, 0.55); await click();                    // elige la herramienta
await glide(230, 625, 0.75); marks.clicVarita = n / FPS;
await click(); await sleep(500);
await untilT(7.3);

// Escena 5 (9.4–15.0): Matiz/Saturación en vivo
await page.keyboard.press("Control+u"); await sleep(500);
marks.dialogoMatiz = n / FPS;
await untilT(7.5);
await glide(250, 164, 0.3);
mdown = true; await page.mouse.down();
{
  const k = Math.round(0.45 * FPS);
  for (let i = 1; i <= k; i++) {
    mx = lerp(250, 745, ease(i / k)); my = 164;
    await page.mouse.move(mx, my); await frame();
  }
}
mdown = false; await page.mouse.up(); await sleep(200);
await untilT(8.3);
marks.barridoInicio = n / FPS;
// Recorrido de color: marrón → rojo → verde → azul (y un poco más de saturación)
const keys = [[8.3, 0, 0], [8.8, -35, 10], [9.5, 70, 20], [10.3, 125, 30], [11.1, 190, 45], [11.7, 190, 45]];
while (n < Math.round(11.7 * FPS)) {
  const t = n / FPS;
  let k = 0; while (k < keys.length - 2 && t > keys[k + 1][0]) k++;
  const x = ease(Math.min(1, Math.max(0, (t - keys[k][0]) / (keys[k + 1][0] - keys[k][0]))));
  await setRanges(wrap(lerp(keys[k][1], keys[k + 1][1], x)), lerp(keys[k][2], keys[k + 1][2], x));
  await sleep(40);
  await frame();
}
const ok = await textPos("OK");
await glide(ok[0], ok[1], 0.35); await click();               // OK
await sleep(300);
await page.keyboard.press("Control+d"); await sleep(300);     // quitar selección
await untilT(12.4);

// Escena 6 (15.0–19.5): texto y sombra
await glide(19, 491, 0.4); await click();                     // herramienta Texto
marks.antesDelTexto = n / FPS;
await glide(110, 150, 0.35); await click(); await sleep(250);
for (const ch of "RETRO") { await page.keyboard.type(ch); await sleep(40); await frame(); await frame(); await frame(); }
marks.textoEscrito = n / FPS;
await untilT(14.6);
await glide(19, 83, 0.3); await click();                      // mover: confirma el texto
await sleep(300);
const fx = [956, 783];
await glide(fx[0], fx[1], 0.35); await click(); await sleep(200);
await glide(963, 722, 0.3); marks.sombra = n / FPS; await click(); await sleep(800);
await untilT(15.4);
const ok2 = await textPos("OK");
await glide(ok2[0], ok2[1], 0.3); await click(); await sleep(400);
mvis = false;
await untilT(16.2);
// Resultado final limpio (sin cursor), para el gancho, el antes/después y el cierre
await page.mouse.move(700, 790); await sleep(300);
await page.screenshot({ path: path.join(OUT, "final-ui.png"), clip: CLIP });
await browser.close();
writeFileSync(path.join(here, "cursor.json"), JSON.stringify(cursor));
writeFileSync(path.join(here, "marcas.json"), JSON.stringify({ ...marks, cuadros: n }, null, 2));
console.log("Cuadros:", n, marks);
