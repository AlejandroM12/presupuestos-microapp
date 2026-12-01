# Audio de `tiktok-lanzamiento-01-audio.mp4`

## Origen y licencia

**Todo el audio es original y se sintetiza localmente con `make-audio.mjs`.** No se usó ninguna pista, muestra, loop, banco de sonidos, librería de audio, servicio ni modelo de generación de terceros: cada sonido (púas, colchón, bajo, bombo, hi-hat, barridos de ruido, golpes, destello final) es matemática pura (ondas senoidales y ruido pseudoaleatorio con semilla fija) escrita en este repositorio. La melodía es un arpegio sobre una progresión de acordes genérica (Am–F–C–G…), sin relación con ninguna obra existente.

- Autoría: código de este repositorio; pertenece a AtajoLab.
- Licencia de uso: libre para uso comercial y publicitario propio (TikTok, Instagram, etc.). No hay terceros con derechos ni atribución obligatoria.
- Reproducible: la semilla es fija, así que el mismo script genera siempre el mismo audio.

Como no hay material de terceros, no corresponde registrar la pista en Content ID ni en bibliotecas de música; si alguna plataforma la marcara por error, el origen documentado es este archivo.

## Contenido y sincronía

120 BPM (1 compás = 2 s), de modo que los cortes de escena (3 s, 8 s y 12 s) caen sobre pulsos.

| Tiempo | Música | Efectos |
| --- | --- | --- |
| 0–3 s | Colchón suave y púas en negras | Dos «pops» suaves cuando entran el mensaje informal (0,5 s) y el presupuesto profesional (1,2 s) |
| 3–8 s | Entra el pulso (bombo suave, hi-hat, bajo) y arpegio en corcheas | Barrido + golpe grave en el corte 2→3 |
| 8–12 s | Más presencia del arpegio y el bajo | Barrido + golpe en el corte 3→4 |
| 12–15 s | Resolución en Do mayor | Barrido y golpe más marcado a los 12 s, «pop» al aparecer el botón (12,7 s) y destello suave de tres notas con la URL (13,2 s). Fundido de salida desde 14,2 s |

## Mezcla

- Normalización EBU R128 de dos pasadas: **−14 LUFS integrados**, pico real máximo **−1,5 dBTP** (medido: −13,9 LUFS; pico de muestra −3,3 dBFS, sin recortes).
- Limitador suave (`tanh`) y pasa-altos de 30 Hz en el master.
- Exportación AAC-LC, 48 kHz, estéreo, 192 kb/s.
- La imagen no se vuelve a codificar: el flujo de video se copia del original (`-c:v copy`), así que es idéntico bit a bit.

## Regenerar

```bash
node marketing/video-src/audio/make-audio.mjs     # escribe .build/pista.wav
FFMPEG=ruta/a/ffmpeg.exe node marketing/video-src/audio/mux-audio.mjs
```

Para ajustar la mezcla (niveles, tempo, acordes) editar `make-audio.mjs`.
