import Link from "next/link";
import { PageHeader } from "@/components/dashboard/ui";
import {
  Badge,
  EmptyRow,
  fmtDateTime,
  fmtInt,
  fmtMoney,
  fmtPercent,
  Section,
  StatCard,
  TableShell,
  TBody,
  Td,
  THead,
} from "@/components/admin/ui";
import { requireAdminUser } from "@/server/auth/admin";
import { AUDIT_LABEL } from "@/services/admin-audit";
import { getAdminOverview } from "@/services/admin-metrics";
import { PAYMENT_KIND_LABEL, PAYMENT_STATUS_LABEL, paymentTone } from "@/components/admin/labels";

export default async function AdminOverviewPage() {
  await requireAdminUser();
  const o = await getAdminOverview();
  const max = Math.max(1, ...o.users.series.map((s) => s.count));

  return (
    <>
      <PageHeader
        title="Resumen"
        description="Métricas reales del negocio. Los ingresos y el MRR excluyen las cortesías."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Usuarios registrados"
          value={fmtInt(o.users.total)}
          hint={`+${fmtInt(o.users.last7)} en 7 días · +${fmtInt(o.users.last30)} en 30 días`}
          testId="stat-users"
        />
        <StatCard
          label="MRR (suscripciones reales)"
          value={fmtMoney(o.mrr.value)}
          hint={`${fmtInt(o.mrr.activeSubscriptions)} suscripción(es) activa(s)`}
          tone="brand"
          testId="stat-mrr"
        />
        <StatCard
          label="Ingresos últimos 30 días"
          value={fmtMoney(o.revenue.last30)}
          hint={`Este mes: ${fmtMoney(o.revenue.thisMonth)}`}
          testId="stat-revenue30"
        />
        <StatCard
          label="Ingresos acumulados"
          value={fmtMoney(o.revenue.total)}
          hint={`${fmtInt(o.revenue.approvedCount)} pago(s) aprobado(s)`}
          testId="stat-revenue-total"
        />
      </div>

      <Section title="Registros" description="Altas por día en los últimos 30 días (UTC).">
        <div className="rounded-xl border border-border bg-white p-4">
          <div
            className="flex h-28 items-end gap-[3px]"
            role="img"
            aria-label={`Altas diarias de los últimos 30 días. Total: ${o.users.last30}`}
            data-testid="signup-chart"
          >
            {o.users.series.map((s) => (
              <div
                key={s.day}
                className="flex h-full flex-1 items-end"
                title={`${s.day}: ${s.count}`}
              >
                <div
                  className="w-full rounded-t bg-brand"
                  style={{
                    height: s.count === 0 ? "2px" : `${Math.max(6, (s.count / max) * 100)}%`,
                    opacity: s.count === 0 ? 0.25 : 1,
                  }}
                />
              </div>
            ))}
          </div>
          <p className="mt-2 flex justify-between text-xs text-muted-foreground">
            <span>{o.users.series[0]?.day}</span>
            <span>{o.users.series[o.users.series.length - 1]?.day}</span>
          </p>
        </div>
      </Section>

      <Section
        title="Planes y conversión"
        description="Cuentas con acceso pago frente a cortesías (las cortesías no son ingresos)."
      >
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            label="Pro pago vigente"
            value={fmtInt(o.plans.proPaid)}
            hint="Suscripciones reales con período pagado"
          />
          <StatCard
            label="Pack Premium comprado"
            value={fmtInt(o.plans.packOwners)}
            hint="Compras reales"
          />
          <StatCard
            label="Cortesías Pro vigentes"
            value={fmtInt(o.plans.courtesyPro)}
            hint="No generan ingresos"
          />
          <StatCard
            label="Cortesías Pack vigentes"
            value={fmtInt(o.plans.courtesyPack)}
            hint="No generan ingresos"
          />
          <StatCard
            label="Conversión a pago (histórica)"
            value={fmtPercent(o.conversion.payersRate)}
            hint={`${fmtInt(o.conversion.payers)} cuenta(s) con un pago aprobado de ${fmtInt(o.users.total)}`}
            testId="stat-conversion"
          />
          <StatCard
            label="Conversión de altas de 30 días"
            value={fmtPercent(o.conversion.cohort30Rate)}
            hint={`${fmtInt(o.conversion.cohort30Payers)} de ${fmtInt(o.conversion.cohort30Users)} registradas en 30 días`}
          />
          <StatCard
            label="Ingresos por Pack"
            value={fmtMoney(o.revenue.packTotal)}
            hint="Pagos aprobados"
          />
          <StatCard
            label="Ingresos por suscripción"
            value={fmtMoney(o.revenue.subscriptionTotal)}
            hint={`Reembolsado: ${fmtMoney(o.revenue.refundedTotal)}`}
          />
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Los importes se agrupan por la fecha de creación del pago. El MRR cuenta solo
          suscripciones en estado activo con período pagado vigente, mensualiza las anuales y usa el
          último importe efectivamente cobrado.
        </p>
      </Section>

      <Section title="Actividad (últimos 30 días)">
        <div className="grid grid-cols-3 gap-3">
          <StatCard label="Presupuestos creados" value={fmtInt(o.activity.quotes30)} />
          <StatCard label="PDF descargados" value={fmtInt(o.activity.downloads30)} />
          <StatCard label="Cuentas con descargas" value={fmtInt(o.activity.activeUsers30)} />
        </div>
      </Section>

      <div className="grid gap-0">
        <Section title="Últimos registros">
          <TableShell>
            <THead cols={["Email", "Rol", "Alta"]} />
            <TBody>
              {o.activity.recentUsers.length === 0 && (
                <EmptyRow cols={3} text="Todavía no hay usuarios." />
              )}
              {o.activity.recentUsers.map((u) => (
                <tr key={u.id}>
                  <Td className="max-w-56 truncate">
                    <Link
                      href={`/admin/usuarios/${u.id}`}
                      className="font-medium text-ink hover:underline"
                    >
                      {u.email}
                    </Link>
                  </Td>
                  <Td>{u.role === "ADMIN" ? <Badge tone="brand">ADMIN</Badge> : "Usuario"}</Td>
                  <Td className="whitespace-nowrap text-muted-foreground">
                    {fmtDateTime(u.createdAt)}
                  </Td>
                </tr>
              ))}
            </TBody>
          </TableShell>
        </Section>

        <Section
          title="Últimos pagos"
          actions={
            <Link href="/admin/pagos" className="text-sm text-brand-strong hover:underline">
              Ver todos
            </Link>
          }
        >
          <TableShell>
            <THead cols={["Concepto", "Importe", "Estado", "Fecha"]} />
            <TBody>
              {o.activity.recentPayments.length === 0 && (
                <EmptyRow cols={4} text="Todavía no hay pagos registrados." />
              )}
              {o.activity.recentPayments.map((p) => (
                <tr key={p.id}>
                  <Td>{PAYMENT_KIND_LABEL[p.kind as keyof typeof PAYMENT_KIND_LABEL]}</Td>
                  <Td className="font-mono">{fmtMoney(p.amount)}</Td>
                  <Td>
                    <Badge tone={paymentTone(p.status)}>
                      {PAYMENT_STATUS_LABEL[p.status as keyof typeof PAYMENT_STATUS_LABEL]}
                    </Badge>
                  </Td>
                  <Td className="whitespace-nowrap text-muted-foreground">
                    {fmtDateTime(p.createdAt)}
                  </Td>
                </tr>
              ))}
            </TBody>
          </TableShell>
        </Section>
      </div>

      <Section
        title="Actividad administrativa reciente"
        actions={
          <Link href="/admin/auditoria" className="text-sm text-brand-strong hover:underline">
            Ver auditoría
          </Link>
        }
      >
        <TableShell>
          <THead cols={["Acción", "Administrador", "Fecha"]} />
          <TBody>
            {o.activity.recentAudit.length === 0 && (
              <EmptyRow cols={3} text="Sin acciones administrativas registradas." />
            )}
            {o.activity.recentAudit.map((a) => (
              <tr key={a.id}>
                <Td>{AUDIT_LABEL[a.action as keyof typeof AUDIT_LABEL] ?? a.action}</Td>
                <Td className="max-w-56 truncate text-muted-foreground">{a.actor}</Td>
                <Td className="whitespace-nowrap text-muted-foreground">
                  {fmtDateTime(a.createdAt)}
                </Td>
              </tr>
            ))}
          </TBody>
        </TableShell>
      </Section>
      <p className="mt-6 text-xs text-muted-foreground">
        Actualizado: {fmtDateTime(o.generatedAt)}
      </p>
    </>
  );
}
