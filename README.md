<div align="center">

# AtajoLab Presupuestos

**Creá presupuestos profesionales en minutos, descargalos en PDF y compartilos con tus clientes.**

[![CI](https://github.com/AlejandroM12/presupuestos-microapp/actions/workflows/ci.yml/badge.svg)](https://github.com/AlejandroM12/presupuestos-microapp/actions/workflows/ci.yml)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=000)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=fff)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=fff)

[**Probar la app →**](https://presupuestos.atajolab.com.ar) · [**Sitio de AtajoLab**](https://atajolab.com.ar) · [Crear un presupuesto sin registrarte](https://presupuestos.atajolab.com.ar/crear)

<img src="marketing/capturas/landing-escritorio.png" alt="Página principal de AtajoLab Presupuestos" width="860">

</div>

---

## ¿Qué es?

AtajoLab Presupuestos es una microapp web, parte del ecosistema [AtajoLab](https://atajolab.com.ar), pensada para profesionales y pequeños negocios (talleres, construcción, técnicos, servicios en general) que necesitan armar presupuestos prolijos sin planillas ni herramientas complejas.

Está **en producción** en <https://presupuestos.atajolab.com.ar>. Podés armar y previsualizar un presupuesto sin cuenta; para descargar el PDF final necesitás una cuenta gratuita.

> Los PDF son **presupuestos comerciales**: no son facturas ni tienen validez fiscal. La facturación electrónica (ARCA) no está implementada.

## Capturas

Todas las capturas usan datos ficticios.

| Editor con vista previa en vivo | Editor en móvil |
| --- | --- |
| <img src="marketing/capturas/editor-escritorio.png" alt="Editor de presupuestos en escritorio" width="520"> | <img src="marketing/capturas/editor-movil-vista-previa.png" alt="Vista previa del presupuesto en móvil" width="200"> |

### Seis diseños de PDF

| Minimalista (gratuito) | Moderno | Comercial |
| --- | --- | --- |
| <img src="public/ejemplos/diseno-minimalista.webp" alt="Diseño Minimalista" width="260"> | <img src="public/ejemplos/diseno-moderno.webp" alt="Diseño Moderno" width="260"> | <img src="public/ejemplos/diseno-comercial.webp" alt="Diseño Comercial" width="260"> |
| **Ejecutivo** | **Técnico** | **Creativo** |
| <img src="public/ejemplos/diseno-ejecutivo.webp" alt="Diseño Ejecutivo" width="260"> | <img src="public/ejemplos/diseno-tecnico.webp" alt="Diseño Técnico" width="260"> | <img src="public/ejemplos/diseno-creativo.webp" alt="Diseño Creativo" width="260"> |

## Funcionalidades

- **Editor sin registro** (`/crear`): emisor, cliente, conceptos (agregar, duplicar, reordenar, eliminar), descuentos, recargos e impuestos manuales, ARS/USD, vista previa y borrador guardado en el navegador.
- **Cálculo con precisión decimal** (`decimal.js`, redondeo half-up por línea y por componente), cubierto por pruebas.
- **PDF A4 real** generado en el servidor con `@react-pdf/renderer` (no capturas de pantalla), con paginación, encabezado de continuación y seis diseños.
- **Compartir**: enlace de WhatsApp con el resumen (el PDF se adjunta manualmente) y menú nativo de compartir del dispositivo.
- **Cuentas y seguridad**: registro, login, recuperación de contraseña por correo, sesiones invalidables.
- **Dashboard** (Pro): historial en la nube, clientes, estados, duplicar presupuestos, datos del negocio, exportación y eliminación de cuenta.
- **Plantillas personalizadas** (servicio aparte, a cotizar): diseños privados por negocio, definidos de forma declarativa y asignados por cuenta. Se gestionan desde el panel `/admin`, con roles, versionado, auditoría y vista previa fiel del PDF. Ver [`docs/custom-templates.md`](docs/custom-templates.md).
- **Páginas por rubro** (`/para/talleres`, `/para/construccion`, `/para/tecnicos`), SEO, Open Graph, sitemap y robots.

## Modelo gratuito, Pack Premium y Pro

Precios en pesos argentinos, definidos en un único archivo ([`src/lib/config/plans.ts`](src/lib/config/plans.ts)).

| | Gratis | Pack Premium | Pro |
| --- | --- | --- | --- |
| Precio | $0 | $9.900 ARS, pago único | $5.900 ARS/mes o $59.000 ARS/año |
| Editor y vista previa | Sí | Sí | Sí |
| Descargas de PDF final | 3 por mes | 20 por mes | Uso razonable |
| Diseño Minimalista | Sí, con marca discreta de AtajoLab | Sí | Sí |
| 5 diseños premium | Solo vista previa | Sí, permanente y sin marca | Sí, sin marca |
| Colores personalizados | No | Sí | Sí |
| Historial en la nube, clientes, estados, duplicar | No | No | Sí |

- El límite mensual se aplica **en el servidor**, por usuario y mes, con reserva atómica; la vista previa no consume cupo.
- Pro es de uso razonable: no bloquea por debajo de un umbral de revisión; existen un límite por hora y un tope técnico mensual contra abuso, publicados en `/legal/uso-razonable`.
- Al cancelar Pro se conservan la cuenta, el Pack y los presupuestos (en modo lectura); las funciones Pro terminan al finalizar el período pagado.

Detalle completo en [`docs/plans.md`](docs/plans.md).

## Stack

| Capa | Tecnología |
| --- | --- |
| Framework | Next.js 16 (App Router), React 19, TypeScript |
| UI | Tailwind CSS 4, Base UI, shadcn, Lucide |
| Formularios y validación | React Hook Form, Zod |
| Base de datos | PostgreSQL 17, Prisma 7 (esquema por archivos, migraciones versionadas) |
| Autenticación | Auth.js (next-auth v5 beta), contraseñas con argon2id (`@node-rs/argon2`) |
| PDF | `@react-pdf/renderer` (generación) y `pdfjs-dist` (vista previa fiel) |
| Dinero | `decimal.js` |
| Pagos | Mercado Pago (SDK oficial `mercadopago`) |
| Correos | Resend |
| Pruebas | Vitest (unidad e integración con PostgreSQL), Playwright (E2E) |
| Despliegue | Docker, Docker Compose, Caddy, GitHub Actions + GHCR |

## Arquitectura

Monolito modular en Next.js con PostgreSQL. Sin microservicios ni colas externas.

```
src/
  app/            Rutas, páginas, server actions y route handlers
  components/     UI (marketing, editor, dashboard, billing)
  domain/         Lógica de negocio pura y probada: cálculo, permisos, suscripciones
  services/       Casos de uso con persistencia: presupuestos, clientes, billing, PDF
  integrations/   Adaptadores externos: Mercado Pago, Resend
  server/         Infra: base de datos, autorización, rate limiting
  lib/config/     Planes, precios y límites
prisma/schema/    Esquema por dominio (auth, quotes, billing, custom-templates)
deploy/           Compose de producción, Caddy, scripts de despliegue y backup
```

Decisiones destacadas (detalle en [`docs/architecture.md`](docs/architecture.md)):

- **Permisos calculados en el servidor** con una función pura (`domain/entitlements.ts`); el cliente solo muestra lo que informa la API y cada acción se revalida.
- **Límite de descargas atómico**: lock transaccional por usuario (`pg_advisory_xact_lock`); si el PDF falla, la reserva se libera.
- **Snapshots**: cada presupuesto guarda los datos de emisor y cliente al momento de guardarse.
- **Modo lectura** sin Pro vigente: se pueden ver y descargar los presupuestos guardados, pero no editarlos.

## Seguridad

- Contraseñas con **argon2id**; sesiones con `sessionVersion` para invalidarlas al cambiar la contraseña.
- Encabezados HTTP: CSP, HSTS, `X-Frame-Options`, `nosniff`, COOP.
- Rate limiting en registro, login y generación de PDF (en memoria, válido para una réplica; ver [`docs/security-audit.md`](docs/security-audit.md)).
- Webhooks con **firma HMAC** verificada, tolerancia de 5 minutos e idempotencia.
- No se almacenan datos de tarjeta: el cobro ocurre en Mercado Pago.
- Rutas de administración devuelven 404 a quien no es administrador.
- **Panel de administración global** (`/admin`, solo rol ADMIN): resumen comercial (registros, ingresos, MRR, conversión), usuarios con ficha, suscripciones, pagos y conciliación, cortesías Pro/Pack con vencimiento y auditoría, plantillas privadas, auditoría ampliada y estado del sistema. Las cortesías son un modelo independiente de pagos y suscripciones, y no cuentan en ingresos ni MRR. Ver [`docs/admin.md`](docs/admin.md).
- CI con **auditoría de dependencias** (`pnpm audit`) y **escaneo de secretos** (gitleaks) sobre todo el historial.
- Los secretos viven solo en variables de entorno del servidor; el repositorio incluye únicamente archivos `.env.example`.

## Integraciones

### Mercado Pago

- **Pack Premium**: Checkout Pro (pago único). **Pro**: suscripciones (preapproval) mensual o anual.
- **Webhook** `POST /api/webhooks/mercadopago`: valida la firma, registra el evento y **consulta el estado real a la API del proveedor**; el cuerpo del webhook nunca se toma como verdad. Idempotente.
- Se valida que importe y moneda coincidan con lo esperado antes de activar cualquier acceso. Reembolsos y contracargos revocan el beneficio.
- La página de retorno `/pago/resultado` **no activa nada por sí sola**: informa el estado verificado contra la API.
- **Conciliación**: un cron horario (`POST /api/cron/billing`, protegido por secreto) revisa pagos y suscripciones y corrige los que quedaron sin procesar por un webhook perdido.
- Compuerta comercial `SALES_ENABLED`/`SALES_ALLOWLIST` para abrir o cerrar ventas sin desplegar código.

Detalle: [`docs/mercadopago.md`](docs/mercadopago.md).

### Resend

Correos transaccionales: recuperación y cambio de contraseña, compra del Pack, activación y cancelación de Pro, cobro rechazado. Plantillas HTML responsive con versión de texto. Sin credenciales no se envía nada. Detalle: [`docs/resend.md`](docs/resend.md).

### Estado de validación de pagos

El circuito de pagos está implementado y probado con un doble del proveedor y con verificaciones contra la API de Mercado Pago (creación de preferencias y suscripciones, firma del webhook). **Un cobro real completo —pago, webhook real, activación, reembolso y renovación de suscripción— todavía no fue validado de punta a punta.** El estado actualizado está en [`docs/PRODUCTION_CHECKLIST.md`](docs/PRODUCTION_CHECKLIST.md) y [`docs/LANZAMIENTO.md`](docs/LANZAMIENTO.md).

## Pruebas y calidad

| Comando | Qué hace |
| --- | --- |
| `pnpm lint` | ESLint |
| `pnpm typecheck` | TypeScript (`tsc --noEmit`) |
| `pnpm test` | Vitest: unidad e integración (las de base requieren `TEST_DATABASE_URL`) |
| `pnpm build && E2E_PROD=1 pnpm test:e2e` | Playwright contra el build de producción |

La última ejecución local de `pnpm test` con base de pruebas: **356 pruebas pasadas, 4 omitidas a propósito** (generadores de muestras de PDF; ver [`docs/development.md`](docs/development.md)). Hay además 14 especificaciones E2E (autenticación, editor, plan gratuito, accesos premium, pagos, seguridad, plantillas privadas, panel de administración y cortesías, responsive).

El CI (GitHub Actions) ejecuta lint, tipos, pruebas con PostgreSQL, build, E2E, auditoría de dependencias, escaneo de secretos y validación del Compose de producción.

## Instalación local

Requisitos: **Node 24**, **pnpm 11** y **Docker** (para PostgreSQL).

```bash
pnpm install
docker compose -f docker-compose.dev.yml up -d        # PostgreSQL de desarrollo (puerto 54329)
cp .env.example .env                                  # completar DATABASE_URL, AUTH_SECRET y APP_URL
pnpm exec prisma migrate deploy
pnpm dev                                              # http://localhost:3000
```

Sin credenciales de Mercado Pago ni Resend la app funciona: los pagos quedan deshabilitados y los correos se imprimen en consola. Para las pruebas de integración, crear la base de pruebas y definir `TEST_DATABASE_URL` (guía completa en [`docs/development.md`](docs/development.md)).

## Despliegue

Imagen Docker construida por GitHub Actions y publicada en GHCR; en producción corre con Docker Compose detrás de Caddy (HTTPS), con PostgreSQL en red interna, healthcheck (`/api/health`), backups automáticos, monitoreo, y scripts de despliegue y rollback. El despliegue es manual a propósito.

Ver [`docs/deploy.md`](docs/deploy.md), [`docs/backups.md`](docs/backups.md) y [`docs/monitoring.md`](docs/monitoring.md).

## Documentación

| Tema | Documento |
| --- | --- |
| Arquitectura | [`docs/architecture.md`](docs/architecture.md) |
| Desarrollo local | [`docs/development.md`](docs/development.md) |
| Planes y permisos | [`docs/plans.md`](docs/plans.md) |
| Mercado Pago · Resend | [`docs/mercadopago.md`](docs/mercadopago.md) · [`docs/resend.md`](docs/resend.md) |
| Despliegue · Backups · Monitoreo | [`docs/deploy.md`](docs/deploy.md) · [`docs/backups.md`](docs/backups.md) · [`docs/monitoring.md`](docs/monitoring.md) |
| Panel de administración, cortesías y plantillas personalizadas | [`docs/custom-templates.md`](docs/custom-templates.md) · [`docs/admin.md`](docs/admin.md) |
| Seguridad y retención de datos | [`docs/security-audit.md`](docs/security-audit.md) · [`docs/retention.md`](docs/retention.md) |
| Estado de producción y lanzamiento | [`docs/PRODUCTION_CHECKLIST.md`](docs/PRODUCTION_CHECKLIST.md) · [`docs/LANZAMIENTO.md`](docs/LANZAMIENTO.md) |
| Marketing y campañas | [`docs/MARKETING.md`](docs/MARKETING.md) |
| Requisitos legales y fiscales | [`docs/REQUISITOS_LEGALES_FISCALES.md`](docs/REQUISITOS_LEGALES_FISCALES.md) |

## Enlaces

- Producto: <https://presupuestos.atajolab.com.ar>
- AtajoLab: <https://atajolab.com.ar>

---

<div align="center">

Hecho por **[AtajoLab](https://atajolab.com.ar)** · Software simple para negocios reales.

</div>
