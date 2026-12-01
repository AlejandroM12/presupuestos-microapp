import { CircleCheck, CircleMinus, TriangleAlert } from "lucide-react";
import { PageHeader } from "@/components/dashboard/ui";
import { Badge, fmtDateTime, fmtInt, Section, StatCard } from "@/components/admin/ui";
import { requireAdminUser } from "@/server/auth/admin";
import { getSystemStatus, type CheckState } from "@/services/admin-system";

const ICON = {
  ok: <CircleCheck className="size-4 text-emerald-700" aria-hidden />,
  warn: <TriangleAlert className="size-4 text-amber-700" aria-hidden />,
  off: <CircleMinus className="size-4 text-muted-foreground" aria-hidden />,
} satisfies Record<CheckState, React.ReactNode>;

const TONE = { ok: "ok", warn: "warn", off: "neutral" } as const;
const WORD = { ok: "Activo", warn: "Atención", off: "Inactivo" } as const;

const mb = (n: number | null) => (n === null ? "—" : `${(n / 1_048_576).toFixed(1)} MB`);

export default async function AdminSystemPage() {
  await requireAdminUser();
  const s = await getSystemStatus();
  const p = s.processes;

  return (
    <>
      <PageHeader
        title="Sistema"
        description="Estado de las integraciones y de los procesos de facturación. Nunca se muestran valores secretos: solo si están configurados."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Base de datos"
          value={s.database.ok ? "Operativa" : "Sin conexión"}
          hint={
            s.database.latencyMs !== null
              ? `${s.database.latencyMs} ms · ${mb(s.database.sizeBytes)}`
              : undefined
          }
          testId="sys-db"
        />
        <StatCard
          label="Migraciones aplicadas"
          value={s.migrations ? fmtInt(s.migrations.applied) : "—"}
          hint={s.migrations?.latest ?? "No disponible"}
        />
        <StatCard
          label="Pagos"
          value={s.paymentsEnabled ? "Habilitados" : "Deshabilitados"}
          hint="Según credenciales de Mercado Pago"
        />
        <StatCard
          label="Webhooks con error (24 h)"
          value={fmtInt(p.failedWebhooks24h)}
          hint={p.failedWebhooks24h === 0 ? "Sin errores" : "Ver Pagos"}
        />
      </div>

      <Section title="Integraciones">
        <ul
          className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-white"
          data-testid="integration-list"
        >
          {s.checks.map((c) => (
            <li key={c.key} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              {ICON[c.state]}
              <span className="min-w-0 flex-1 basis-56 font-medium text-ink">{c.label}</span>
              <span className="text-muted-foreground">{c.detail}</span>
              <Badge tone={TONE[c.state]}>{WORD[c.state]}</Badge>
            </li>
          ))}
        </ul>
      </Section>

      <Section
        title="Procesos de facturación"
        description="Última actividad registrada en la base."
      >
        <dl className="grid gap-3 rounded-xl border border-border bg-white p-4 text-sm sm:grid-cols-2">
          <Row label="Último webhook recibido" value={fmtDateTime(p.lastWebhookAt)} />
          <Row label="Último webhook procesado" value={fmtDateTime(p.lastWebhookProcessedAt)} />
          <Row label="Último pago actualizado" value={fmtDateTime(p.lastPaymentAt)} />
          <Row
            label="Última suscripción actualizada"
            value={fmtDateTime(p.lastSubscriptionUpdateAt)}
          />
        </dl>
        <p className="mt-2 text-xs text-muted-foreground">
          La tarea de conciliación (cron) no guarda un historial de ejecuciones en la aplicación: su
          funcionamiento se verifica con los logs del servidor y con las inconsistencias de Pagos.
        </p>
      </Section>
      <p className="mt-6 text-xs text-muted-foreground">
        Actualizado: {fmtDateTime(s.generatedAt)}
      </p>
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium text-ink">{value}</dd>
    </div>
  );
}
