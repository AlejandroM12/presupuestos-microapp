# Administración

Panel global del propietario del SaaS en `/admin`, separado del dashboard de los clientes (`/dashboard`). No es público: para cualquier persona sin rol ADMIN responde 404.

## Roles y acceso

- Roles: `USER` (por defecto) y `ADMIN`. **No existe administrador por defecto** ni forma de autoasignarse el rol desde la aplicación: el panel no tiene ninguna pantalla ni acción que modifique roles (sin escalamiento de privilegios). Las cortesías otorgan **acceso a funciones**, nunca el rol.
- El rol se lee de la base de datos en cada solicitud (layout, páginas, acciones de servidor y `/api/admin/*`); no se guarda en el token de sesión. Quitar el rol corta el acceso en la siguiente solicitud.
- Otorgar el rol (una cuenta existente), en el VPS:
  `docker exec presupuestos-db psql -U presupuestos -d presupuestos -c "UPDATE users SET role='ADMIN' WHERE email='tu@email';"`
  o `node scripts/grant-admin.mjs tu@email` (registra `ADMIN_ROLE_GRANT` en la auditoría). Quitar: UPDATE con `'USER'`. Las altas/bajas hechas por SQL no quedan en la auditoría de la aplicación; anotarlas.
- Una cuenta ADMIN no puede eliminarse desde Configuración mientras conserve el rol.
- Las cuentas con rol ven el enlace "Administración" en el dashboard (lleva a `/admin`).
- Cada página, acción y API llama a `requireAdminUser()` / `requireAdminApi()` (`src/server/auth/admin.ts`). No se confía solo en el layout: en Next.js los segmentos se renderizan en paralelo.

## Pantallas

| Ruta | Para qué |
| --- | --- |
| `/admin` | Resumen comercial: usuarios, altas (7/30 días y serie diaria), ingresos, MRR, conversión, planes, actividad y últimos registros/pagos/acciones |
| `/admin/usuarios` | Listado paginado con búsqueda (email/nombre) y filtros (gratis, Pro, Pack, con cortesía, administradores) |
| `/admin/usuarios/[id]` | Ficha: plan efectivo y **origen del acceso**, cuenta, uso, cortesías, suscripciones, pagos, plantillas privadas y auditoría de esa cuenta |
| `/admin/suscripciones` | Suscripciones reales de Mercado Pago, filtros por estado y plan, último cobro y fin de período |
| `/admin/pagos` | Pagos reales, webhooks (sin su contenido), conciliación e inconsistencias |
| `/admin/cortesias` | Otorgar y revocar Pro o Pack Premium de cortesía, e historial |
| `/admin/plantillas` | Plantillas privadas (ver más abajo) |
| `/admin/auditoria` | Acciones administrativas con filtro por tipo y paginación |
| `/admin/sistema` | Estado de integraciones (solo configurado sí/no), base de datos, migraciones y actividad de facturación |
| `GET/POST /api/admin/templates/[id]/preview` | PDF de muestra. Solo ADMIN, con límite de 60/min |

Todas las secciones tienen skeleton de carga (`loading.tsx`), pantalla de error con reintento (`error.tsx`) y estados vacíos.

## Cortesías (beneficios de acceso)

Tabla `access_benefits` (`prisma/schema/benefits.prisma`), **independiente de pagos y suscripciones**.

- Tipos: `PRO` y `PREMIUM_PACK`. Permanentes (sin vencimiento) o temporales (1 a 3650 días). Motivo obligatorio.
- **No crea pagos ni suscripciones.** No toca a Mercado Pago y el cron de conciliación (`/api/cron/billing`) nunca las lee ni las modifica.
- **Resolución centralizada**: `loadAccessContext` (`src/services/access.ts`) combina compra real del Pack, suscripciones reales y cortesías vigentes con `resolveAccessSources` (`src/domain/benefits.ts`). Todo lo demás (guards, PDF, `/api/me/entitlements`, dashboard) sigue leyendo los entitlements de ahí, sin cambios.
- Coexisten con compras reales: si se vence o reembolsa lo pagado, la cortesía vigente mantiene el acceso, y al revés. Una cortesía Pack no impide comprar el Pack real; el plan se muestra como "Pro (cortesía)" o "De cortesía" en "Mi plan".
- Vigencia: activa desde `startsAt` hasta `expiresAt` (exclusivo) mientras no esté revocada. Los vencimientos se evalúan en cada solicitud: no hace falta ningún proceso para que venzan.
- Solo una cortesía vigente por cuenta y tipo (bajo lock transaccional); para cambiarla, revocar y otorgar otra. El historial nunca se borra.
- **Revocar** pide confirmación explícita (segundo paso) y motivo, corta el acceso al instante y queda auditado.
- Se incluyen en la exportación de datos de la cuenta y se eliminan junto con ella.

## Métricas e ingresos

Salen exclusivamente de tablas reales (`users`, `payments`, `subscriptions`, `template_purchases`, `quotes`, `download_usage`):

- **Ingresos** = suma de pagos `APPROVED` (los reembolsados salen del total y se muestran aparte). Se agrupan por fecha de creación del pago. Las cortesías no generan pagos, así que nunca suman.
- **MRR** = suscripciones en estado `ACTIVE` con período pagado vigente; las anuales se dividen por 12; se usa el último importe efectivamente cobrado. Excluye canceladas, vencidas, pendientes, con cobro fallido y sin cobro aprobado.
- **Conversión** = cuentas con al menos un pago aprobado / cuentas registradas (histórica y de las altas de los últimos 30 días). Sin base devuelve "—", no un valor inventado.
- Las cortesías se informan en un contador aparte y rotuladas como "no generan ingresos".

## Auditoría

Eventos: crear, editar, activar, archivar y duplicar plantillas; asignar y revocar plantillas; **otorgar y revocar cortesías**; **consulta de la ficha de un usuario** (`USER_VIEW`); y alta/baja de rol por script. Cada registro guarda administrador, fecha, objeto y metadatos acotados. En pantalla solo se muestran claves conocidas y de texto corto.

## Privacidad y seguridad

- Se muestran emails, planes, pagos y fechas. No se muestran contraseñas, hashes, tokens, el contenido de los presupuestos ni los datos de los clientes de cada cuenta, ni el cuerpo de los webhooks.
- `/admin/sistema` nunca devuelve valores de variables de entorno: solo si están definidas.
- Filtros y búsquedas pasan por listas blancas y consultas parametrizadas de Prisma.
- Las acciones de servidor validan rol, esquema (Zod) y estado antes de operar; la operación y su auditoría son una sola transacción.

## Plantillas privadas

Consola para gestionar plantillas privadas (nacen en borrador, se activan creando la versión 1, cada cambio posterior publica una versión nueva, y archivar las retira). Asignar/revocar es por email de la cuenta; revocar pide un motivo. Las plantillas privadas se conservan al cancelar Pro y no cambian el límite de descargas del plan.

El formulario cubre estilo (acento, tipografía, encabezado, tabla, totales, pie), secciones y campos (tipo, obligatorio, valor por defecto, ayuda, ficha destacada, unidad, anticipo), valida con el mismo esquema Zod que el servidor, genera una vista previa PDF real y ofrece un modo avanzado (JSON). El identificador técnico de un campo queda fijo tras crearlo.

## Operación segura

- No compartir la cuenta ADMIN; usar una cuenta personal con contraseña robusta.
- Revisar periódicamente `SELECT email FROM users WHERE role='ADMIN';`.
- La tarea de conciliación no guarda historial de ejecuciones; `/admin/sistema` lo indica y la verificación sigue siendo por logs (`deploy/scripts/monitor.sh`).
- Las plantillas de demostración (`e2e/fixtures/demo-templates.ts`) son solo para pruebas.
