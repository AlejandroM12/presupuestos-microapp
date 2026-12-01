# Serie «Internet tiene herramientas que nadie te cuenta» — Episodio 1: Photopea

**Estado: propuesta para aprobar. No se renderizó el video final.**

## 1. Concepto visual

**«Las botas de 1916 que cambian de color en vivo.»**
Una foto real de unas botas deportivas vintage (museo, fondo liso, dominio público CC0) se abre en Photopea. Con la varita mágica se selecciona todo el cuero marrón de una sola vez y, con Matiz/Saturación, **el color cambia en tiempo real** mientras se desliza el control: marrón → azul eléctrico → rojo → verde. Después se suma un título con sombra y se muestra un **antes/después deslizante**.

Por qué esta demostración:

- El efecto es instantáneo y se entiende sin sonido: la foto cambia de color delante de los ojos.
- Es un resultado de «retoque profesional» que la gente asocia con Photoshop (el gancho de la serie).
- Usa herramientas básicas, gratuitas y comprobadas (ver evidencia), no funciones de IA ni de pago.
- **El primer segundo** muestra el resultado final (botas azules con título), no un logo.

### Gancho y cierre (los del brief)
- Gancho: «Esta página te deja editar archivos de Photoshop sin instalar Photoshop.»
- Cierre: «Se llama Photopea. Seguinos en @atajolab.tools para descubrir más herramientas.»

## 2. Guion (≈ 28 s, voz argentina)

| Tiempo | Narración | Subtítulo animado (palabras clave) |
| --- | --- | --- |
| 0:00–0:04 | «Esta página te deja editar archivos de Photoshop… sin instalar Photoshop.» | **EDITÁ ARCHIVOS DE PHOTOSHOP** / SIN INSTALAR NADA |
| 0:04–0:07 | «Abrís tu foto… o un PSD con capas.» | ABRÍ TU FOTO O UN PSD |
| 0:07–0:11 | «Elegís el cuero con la varita mágica…» | VARITA MÁGICA |
| 0:11–0:16 | «…y le cambiás el color en vivo.» | **¡EL COLOR, EN VIVO!** |
| 0:16–0:20 | «Sumás texto, sombras, capas…» | TEXTO · SOMBRAS · CAPAS |
| 0:20–0:23 | «Mirá el antes… y el después.» | ANTES / DESPUÉS |
| 0:23–0:28 | «Se llama Photopea. Seguinos en arroba atajolab punto tools para descubrir más herramientas.» | **PHOTOPEA** · Seguinos en **@atajolab.tools** |

Texto del cierre en pantalla (discreto): «Photopea es gratis con publicidad y no está afiliado a AtajoLab».

## 3. Storyboard

Formato 1080×1920. La grabación es 16:10; cada plano es un **recorte con movimiento de cámara digital** sobre la captura real (el editor completo nunca se muestra chico). Zonas seguras: subtítulos y elementos clave entre y = 330 y y = 1500 y x = 70–930 (como en los videos anteriores).

| # | Tiempo | Plano (qué se ve) | Cámara | Sonido |
| --- | --- | --- | --- | --- |
| 1 | 0:00–0:01.3 | **El resultado**: botas azules con título «RETRO 1916» ocupando la pantalla (cuadro final real, exportado de Photopea). | Zoom lento hacia las puntas | Golpe grave suave + subida de música |
| 2 | 0:01.3–0:04 | Pantalla de inicio de Photopea con la fila de formatos **.PSD .AI .XD .FIG .sketch .PDF RAW** (la ve cualquiera que entra). Subtítulo con el gancho. | Corte seco; push-in a la fila de formatos | «whoosh» corto |
| 3 | 0:04–0:07 | La foto aparece abierta; el panel de **Capas** muestra «Background». | Del lienzo al panel de capas | pop suave |
| 4 | 0:07–0:11 | **Varita mágica**: clic sobre el cuero; las «hormigas» marcan todo el marrón (puntas, franjas, talones). | Zoom a la bota, cursor animado | tic de selección |
| 5 | 0:11–0:16 | **Ctrl+U Matiz/Saturación**: el control se desliza y las botas pasan por azul, rojo, verde y vuelven al azul elegido. Cada color se ve unos cuadros. | Plano medio de las botas + inserto del cuadro de diálogo | barrido ascendente con cada color |
| 6 | 0:16–0:20 | Herramienta **Texto**: se escribe «RETRO 1916»; aparece la capa nueva; se activa **sombra** (estilo de capa). | Pan del lienzo al panel de capas | tecleo suave, pop |
| 7 | 0:20–0:23 | **Antes/después**: divisor que se desliza sobre la foto original vs. la editada (dos capturas reales). | Fijo, divisor animado | whoosh |
| 8 | 0:23–0:28 | Cierre: resultado grande, «PHOTOPEA» y llamada a seguir **@atajolab.tools** con el logo de AtajoLab discreto y la aclaración de no afiliación. | Zoom out lento | destello suave final |

Identidad de AtajoLab: marca discreta abajo-izquierda en todo el video (pequeña, sin estorbar), colores marino/naranja en subtítulos y cierre, mismas tipografías (Bricolage + Inter).

## 4. Producción (qué se reutiliza)

| Recurso existente | Uso |
| --- | --- |
| `marketing/video-src/render.mjs` + composición HTML por cuadro (Playwright) | Mismo motor de render determinista; nueva composición con recortes de cámara |
| `marketing/video-src/audio/make-audio.mjs` y `mux-audio.mjs` | Música original sintetizada (nueva pista, otro tempo) y efectos (whoosh, pop, chime), normalización −14 LUFS |
| FFmpeg 6.1 (instalado en `tmp/ffmpeg-tools`, fuera del proyecto) | Codificación H.264 + AAC |
| Fuentes Bricolage/Inter, paleta, zonas seguras, builder de portadas | Subtítulos, cierre y portada |
| **Nuevo**: grabación de Photopea con Playwright cuadro a cuadro | Captura real del editor, con cursor dibujado por nosotros (la captura no incluye cursor) |
| **Nuevo**: voz local **Piper `es_AR-daniela-high`** | Narración en español argentino, offline |
| **Nuevo**: subtítulos animados por palabra | Dentro de la composición HTML |

Render estimado: ~900 cuadros; 5–10 minutos en tu PC, sin GPU dedicada.

## 5. Limitaciones detectadas (probadas hoy)

1. **Funciones de IA de Photopea** (Select → Subject, Remove BG): al probarlas no ejecutaron nada en el navegador automatizado y no puedo afirmar que sean gratuitas. **No se usan ni se mencionan.** La demo usa solo varita mágica, Matiz/Saturación, texto y estilos de capa (funcionan; ver `evidencia/`).
2. **Publicidad de terceros**: la versión gratuita muestra una columna de anuncios a la derecha (en las pruebas aparecieron anuncios de bebida alcohólica y de salud). **Se recorta fuera de cuadro** y se aclara «gratis con publicidad». Photopea también tiene un plan pago que quita los anuncios: no se afirma que todo sea gratis sin condiciones.
3. **Idioma**: por defecto la interfaz está en inglés. Se puede cambiar a español desde Preferencias (a verificar al grabar; si no resulta, se deja en inglés y los subtítulos en español explican cada paso).
4. **Diálogo de abrir archivo**: el selector nativo de Windows no se puede grabar. La foto se carga inyectándola en el campo de archivos de la página (el resultado en pantalla es el real; el clic en el diálogo se omite).
5. **«Archivos de Photoshop»**: Photopea abre PSD y muestra los formatos en su pantalla de inicio; la demo edita una **foto**, no un PSD de Adobe (no hay un PSD de uso libre que lo justifique). Se evita afirmar que se abrió un PSD concreto: el guion dice «tu foto o un PSD con capas».
6. **Sin permiso expreso de Photopea**: mostrar la interfaz en un video comentado es usual, pero no pedimos autorización ni hay relación comercial. El video declara que no hay afiliación. Si querés cobertura legal total, conviene escribirles antes de publicar.
7. **No pude escuchar la voz**: solo verifiqué que se genera. Dejé una muestra (`muestra-voz-es_AR-daniela.wav`) para que la escuches antes de aprobar. Si no te convence, la alternativa local es la voz de Windows «Helena» (acento de España, más robótica) o grabar vos la narración.
8. Hay que confirmar al grabar que el control de Matiz se pueda animar de forma limpia (se hará por valores escritos para que el cambio sea suave y repetible).

## 6. Licencias previstas

Ver `fuentes-y-licencias.md`. Resumen: foto CC0 (Bata Shoe Museum, Wikimedia Commons); voz con Piper (MIT) y modelo entrenado con un conjunto de datos CC BY-SA 4.0 (se acredita); música y efectos originales sintetizados; sin música ni imágenes de terceros.

## 7. Qué necesito que apruebes

- [ ] La demo: **recolorear las botas** + texto con sombra + antes/después.
- [ ] La voz: **Piper es_AR** (escuchá la muestra) u otra alternativa.
- [ ] Duración ≈ 28 s y textos del guion.
- [ ] Aclaraciones «gratis con publicidad / sin afiliación».
- [ ] Que el título del texto sobre la foto sea «RETRO 1916» (u otro).
