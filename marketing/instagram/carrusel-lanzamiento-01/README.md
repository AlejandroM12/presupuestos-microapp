# Carrusel de lanzamiento — Instagram @atajolab.tools

Cinco imágenes PNG de 1080 × 1350 px (4:5) para el feed. `preview-carrusel.png` muestra las cinco juntas.

Todo el material visual es real: el PDF es el de la plantilla gratuita **Minimalista** (el mismo del video v2) y las capturas son del editor publicado en `presupuestos.atajolab.com.ar` con datos ficticios. Lo único ilustrativo es el mensaje «informal» de la imagen 1, que representa cómo se manda hoy un presupuesto suelto (no es una pantalla del producto).

## Textos

| # | Archivo | Título | Subtítulo / apoyo |
| --- | --- | --- | --- |
| 1 | `01-gancho.png` | ¿Todavía hacés presupuestos a mano? | Hay una forma más simple. · «Deslizá →» · Informal / Profesional |
| 2 | `02-editor.png` | Completá los datos de tu trabajo | Tu negocio, cliente, servicios y precios. · 1 Tu negocio y tu logo · 2 Servicios y precios |
| 3 | `03-personalizacion.png` | Agregá tu logo y tus conceptos | Un presupuesto que represente a tu negocio. · 1 Tu logo · 2 Descripción · 3 Conceptos y precios · Plantilla Minimalista · gratis |
| 4 | `04-pdf.png` | Tu presupuesto listo en PDF | Con el total calculado automáticamente. · Descargalo y compartilo con tu cliente |
| 5 | `05-cta.png` | Empezá gratis | Creá tu próximo presupuesto en minutos. · CREÁ TU PRESUPUESTO GRATIS · presupuestos.atajolab.com.ar · Enlace en la bio · Armalo sin registrarte · PDF con cuenta gratuita |

## Qué se promete (y es cierto hoy en el plan gratuito)

- Armar el presupuesto sin registrarse (editor y vista previa).
- Subir el logo, escribir descripción, conceptos y precios; el total se calcula solo.
- Descargar el PDF con una cuenta gratuita (3 por mes) con la plantilla Minimalista.
- No se muestran precios, el Pack, plantillas premium, colores personalizados ni plantillas a medida.

## Recursos reutilizados

- `marketing/video-src/assets/video-minimalista-v2.png` — PDF real del video v2 (plantilla Minimalista, con logo, descripción, 4 conceptos, plazo y forma de pago).
- `marketing/video-src/assets/logo-demo.png` — logo ficticio generado por el proyecto (cargado en el editor para las capturas).
- Tipografías del producto (`assets/fonts/`: Bricolage Grotesque e Inter), colores y marca de las creatividades y del video.
- Estética y recursos de `marketing/creatividades/` y `marketing/portadas/` (fondo azul marino con brillo naranja). No se modificó ningún archivo existente.
- Capturas nuevas del editor (escritorio y celular) en `marketing/instagram/build/capturas/`, tomadas con `build/capture-editor-ig.mjs`; sus posiciones (`rects.json`) permiten resaltar los campos sin dibujar interfaz inventada.

## Publicación

1. Subí las cinco imágenes en orden (01 → 05) como un solo carrusel; Instagram admite 4:5 sin recortes.
2. Los números «1/5 … 5/5» y el «Deslizá →» ya están en las imágenes.
3. En el perfil, poné en la bio el enlace con UTM de Instagram orgánico (ver `marketing/textos/enlaces-utm.md`): `https://presupuestos.atajolab.com.ar/?utm_source=instagram&utm_medium=organic_social&utm_campaign=lanzamiento_01`. La imagen 5 dice «Enlace en la bio».
4. Texto sugerido para el pie:

   > ¿Todavía hacés presupuestos a mano? 📄 Con AtajoLab Presupuestos armás uno profesional en minutos: ponés tu logo, tus conceptos y precios, y descargás el PDF. Probalo gratis, sin tarjeta. Enlace en la bio 👆
   >
   > #presupuestos #emprendedores #pymes #oficios #freelance #herramientas

5. Verificá antes de publicar: ortografía, que las ventas sigan cerradas (no mencionar precios ni el Pack) y el enlace de la bio.

## Regenerar

```bash
node marketing/instagram/build/capture-editor-ig.mjs   # capturas reales (por defecto, producción)
node marketing/instagram/build/build-carrusel.mjs      # 5 imágenes + vista previa
```

La composición y los textos están en `marketing/instagram/build/carrusel.html`.
