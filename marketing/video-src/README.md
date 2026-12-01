# Fuentes del video `tiktok-lanzamiento-01.mp4`

Video de 15 s, 1080×1920, 30 fps, H.264. `tiktok-lanzamiento-01.mp4` es la versión **sin audio** y `tiktok-lanzamiento-01-audio.mp4` la versión con música y efectos originales (ver `audio/README.md`).

| Archivo | Para qué sirve |
| --- | --- |
| `capture-editor.mjs` | Graba cuadro a cuadro una interacción real con el editor publicado (Playwright, iPhone-like 390×780 @2x). Salida en `.frames/` (no se versiona) |
| `compose.html` | Composición de las 4 escenas (textos, tiempos, colores). Se calcula todo a partir del tiempo |
| `render.mjs` | Renderiza `compose.html` con Playwright y arma el MP4 con FFmpeg |
| `assets/video-minimalista.pdf` / `.png` | PDF real (plantilla gratuita Minimalista) con los mismos datos que se escriben en el editor. Lo genera `src/services/pdf/marketing-samples.test.ts` |

## Regenerar

```bash
# 1. (si cambian los datos) PDF de muestra: PDF_MARKETING_DIR=tmp/pdf pnpm vitest run src/services/pdf/marketing-samples.test.ts
#    y convertirlo: node scripts/pdf-to-images.mjs <carpeta con video-minimalista.pdf> marketing/video-src/assets --scale 2.6 --format png
# 2. Grabar el editor real
node marketing/video-src/capture-editor.mjs
# 3. Renderizar (necesita ffmpeg; si no está en el PATH: FFMPEG=ruta/a/ffmpeg.exe)
node marketing/video-src/render.mjs
# Para revisar solo algunos cuadros: node marketing/video-src/render.mjs --frames=0,100,300
```

Los datos del documento son ficticios. El mensaje «informal» de la escena 1 es una ilustración (no una pantalla del producto).

## Versión 2 (`tiktok-lanzamiento-01-v2.mp4`, con audio)

Presupuesto más completo (logo, descripción, 4 conceptos, plazo y forma de pago) y escena 3 con «cámara» sobre el PDF real.

```bash
node marketing/video-src/capture-editor-v2.mjs
node marketing/video-src/render.mjs --compose=compose-v2.html --editor=editor-v2 --out=../video-src/.build-v2-silent.mp4
node marketing/video-src/audio/make-audio.mjs
FFMPEG=ruta/a/ffmpeg.exe node marketing/video-src/audio/mux-audio.mjs --src=marketing/video-src/.build-v2-silent.mp4 --out=tiktok-lanzamiento-01-v2.mp4
```

Fuentes: `compose-v2.html`, `capture-editor-v2.mjs`, `assets/video-minimalista-v2.{pdf,png}` y `assets/logo-demo.png` (logo ficticio generado por `marketing-samples.test.ts`).

## Portada y video con portada

```bash
node marketing/video-src/build-cover.mjs      # marketing/portadas/*.png (1080×1920 y 1080×1440), fuente: cover.html
node marketing/video-src/render.mjs --compose=compose-v2-cover.html --editor=editor-v2 --out=../video-src/.build-v2cover-silent.mp4
FFMPEG=ruta/a/ffmpeg.exe node marketing/video-src/audio/mux-audio.mjs --src=marketing/video-src/.build-v2cover-silent.mp4 --out=tiktok-lanzamiento-01-v2-cover.mp4
```

`tiktok-lanzamiento-01-v2-cover.mp4` es idéntico a v2 (mismo audio, 15 s) salvo que la portada cubre los primeros 0,5 s y se disuelve en 0,13 s sobre la escena 1, que sigue su animación por debajo.
