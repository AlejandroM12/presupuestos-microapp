import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageHeader, Card } from "@/components/dashboard/ui";
import {
  Badge,
  EmptyRow,
  fmtDate,
  fmtDateTime,
  fmtInt,
  fmtMoney,
  Section,
  TableShell,
  TBody,
  Td,
  THead,
} from "@/components/admin/ui";
import {
  BENEFIT_STATUS_LABEL,
  PAYMENT_KIND_LABEL,
  PAYMENT_STATUS_LABEL,
  SUB_PLAN_LABEL,
  SUB_STATUS_LABEL,
  benefitTone,
  paymentTone,
  subscriptionTone,
} from "@/components/admin/labels";
import { BENEFIT_LABEL, ORIGIN_LABEL, PLAN_LABEL } from "@/domain/benefits";
import { isUuid } from "@/server/api";
import { requireAdminUser } from "@/server/auth/admin";
import { AUDIT_LABEL, recordUserView, summarizeMetadata } from "@/services/admin-audit";
import { getUserDetail } from "@/services/admin-users";

export default async function AdminUserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdminUser();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const d = await getUserDetail(id);
  if (!d) notFound();
  // Consultar la ficha de una cuenta ajena queda registrado.
  await recordUserView(admin.id, d.user.id);

  const { user, access, sources } = d;
  return (
    <>
      <Link
        href="/admin/usuarios"
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline"
      >
        <ArrowLeft className="size-3.5" aria-hidden /> Usuarios
      </Link>
      <PageHeader
        title={user.email}
        description={user.name ?? "Sin nombre cargado"}
        actions={
          <Link
            href={`/admin/cortesias?email=${encodeURIComponent(user.email)}`}
            className="rounded-lg border border-border bg-white px-3 py-2 text-sm font-medium text-ink hover:bg-muted"
          >
            Otorgar cortesía
          </Link>
        }
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="font-display text-lg font-semibold text-ink">Plan y acceso</h2>
          <p className="mt-2 text-3xl font-semibold text-ink" data-testid="detail-plan">
            {PLAN_LABEL[access.plan]}
          </p>
          <p className="text-sm text-muted-foreground" data-testid="detail-origin">
            Origen: {access.origins.map((o) => ORIGIN_LABEL[o]).join(" + ")}
          </p>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <Item label="Suscripción Pro paga" value={sources.subscriptionPro ? "Vigente" : "No"} />
            <Item label="Pack comprado" value={sources.purchasedPack ? "Sí" : "No"} />
            <Item
              label="Cortesía Pro"
              value={
                sources.courtesyPro
                  ? sources.courtesyProUntil
                    ? `Hasta ${fmtDate(sources.courtesyProUntil)}`
                    : "Permanente"
                  : "No"
              }
            />
            <Item
              label="Cortesía Pack"
              value={
                sources.courtesyPack
                  ? sources.courtesyPackUntil
                    ? `Hasta ${fmtDate(sources.courtesyPackUntil)}`
                    : "Permanente"
                  : "No"
              }
            />
          </dl>
        </Card>
        <Card>
          <h2 className="font-display text-lg font-semibold text-ink">Cuenta</h2>
          <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
            <Item label="Rol" value={user.role === "ADMIN" ? "Administrador" : "Usuario"} />
            <Item label="Alta" value={fmtDateTime(user.createdAt)} />
            <Item
              label="Email verificado"
              value={user.emailVerified ? fmtDate(user.emailVerified) : "No"}
            />
            <Item label="Presupuestos" value={fmtInt(d.usage.quotes)} />
            <Item label="Clientes cargados" value={fmtInt(d.usage.customers)} />
            <Item label="Descargas este mes" value={fmtInt(d.usage.downloadsMonth)} />
            <Item label="Descargas totales" value={fmtInt(d.usage.downloadsTotal)} />
            <Item label="Última descarga" value={fmtDateTime(d.usage.lastDownloadAt)} />
          </dl>
          <p className="mt-3 text-xs text-muted-foreground">
            No se muestra el contenido de los presupuestos ni los datos de los clientes de esta
            cuenta.
          </p>
        </Card>
      </div>

      <Section title="Cortesías">
        <TableShell>
          <THead cols={["Tipo", "Estado", "Desde", "Vence", "Motivo", "Otorgada por"]} />
          <TBody>
            {d.benefits.length === 0 && (
              <EmptyRow cols={6} text="Esta cuenta nunca tuvo cortesías." />
            )}
            {d.benefits.map((b) => (
              <tr key={b.id}>
                <Td>{BENEFIT_LABEL[b.kind]}</Td>
                <Td>
                  <Badge tone={benefitTone(b.status)}>{BENEFIT_STATUS_LABEL[b.status]}</Badge>
                </Td>
                <Td className="whitespace-nowrap">{fmtDate(b.startsAt)}</Td>
                <Td className="whitespace-nowrap">
                  {b.expiresAt ? fmtDate(b.expiresAt) : "Permanente"}
                </Td>
                <Td className="max-w-64 truncate">{b.reason}</Td>
                <Td className="text-muted-foreground">{b.grantedBy.email}</Td>
              </tr>
            ))}
          </TBody>
        </TableShell>
      </Section>

      <Section title="Suscripciones">
        <TableShell>
          <THead cols={["Plan", "Estado", "Fin del período", "Cancelada", "Creada"]} />
          <TBody>
            {d.subscriptions.length === 0 && <EmptyRow cols={5} text="Sin suscripciones." />}
            {d.subscriptions.map((s) => (
              <tr key={s.id}>
                <Td>{SUB_PLAN_LABEL[s.plan]}</Td>
                <Td>
                  <Badge tone={subscriptionTone(s.status)}>{SUB_STATUS_LABEL[s.status]}</Badge>
                </Td>
                <Td className="whitespace-nowrap">{fmtDate(s.currentPeriodEnd)}</Td>
                <Td className="whitespace-nowrap">{fmtDate(s.canceledAt)}</Td>
                <Td className="whitespace-nowrap text-muted-foreground">{fmtDate(s.createdAt)}</Td>
              </tr>
            ))}
          </TBody>
        </TableShell>
      </Section>

      <Section title="Pagos" description="Últimos 20.">
        <TableShell>
          <THead cols={["Concepto", "Importe", "Estado", "Fecha"]} />
          <TBody>
            {d.payments.length === 0 && <EmptyRow cols={4} text="Sin pagos registrados." />}
            {d.payments.map((p) => (
              <tr key={p.id}>
                <Td>{PAYMENT_KIND_LABEL[p.kind]}</Td>
                <Td className="font-mono">{fmtMoney(p.amount)}</Td>
                <Td>
                  <Badge tone={paymentTone(p.status)}>{PAYMENT_STATUS_LABEL[p.status]}</Badge>
                </Td>
                <Td className="whitespace-nowrap text-muted-foreground">
                  {fmtDateTime(p.createdAt)}
                </Td>
              </tr>
            ))}
          </TBody>
        </TableShell>
      </Section>

      <Section title="Plantillas privadas asignadas">
        <TableShell>
          <THead cols={["Plantilla", "Asignada"]} />
          <TBody>
            {d.assignments.length === 0 && <EmptyRow cols={2} text="Sin plantillas privadas." />}
            {d.assignments.map((a) => (
              <tr key={a.id}>
                <Td>
                  <Link
                    href={`/admin/plantillas/${a.templateId}`}
                    className="text-ink hover:underline"
                  >
                    {a.template.name}
                  </Link>
                </Td>
                <Td className="text-muted-foreground">{fmtDate(a.assignedAt)}</Td>
              </tr>
            ))}
          </TBody>
        </TableShell>
      </Section>

      <Section title="Actividad administrativa sobre esta cuenta">
        <TableShell>
          <THead cols={["Fecha", "Acción", "Administrador", "Detalle"]} />
          <TBody>
            {d.audit.length === 0 && <EmptyRow cols={4} text="Sin acciones registradas." />}
            {d.audit.map((a) => (
              <tr key={a.id}>
                <Td className="whitespace-nowrap">{fmtDateTime(a.createdAt)}</Td>
                <Td>{AUDIT_LABEL[a.action]}</Td>
                <Td className="text-muted-foreground">{a.actor.email}</Td>
                <Td className="max-w-72 truncate text-xs text-muted-foreground">
                  {summarizeMetadata(a.metadata)}
                </Td>
              </tr>
            ))}
          </TBody>
        </TableShell>
      </Section>
    </>
  );
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium text-ink">{value}</dd>
    </div>
  );
}
