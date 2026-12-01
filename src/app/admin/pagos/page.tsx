import Link from "next/link";
import { CircleCheck, TriangleAlert } from "lucide-react";
import { PageHeader } from "@/components/dashboard/ui";
import {
  Badge,
  EmptyRow,
  FilterChips,
  fmtDateTime,
  fmtInt,
  fmtMoney,
  Pagination,
  Section,
  TableShell,
  TBody,
  Td,
  THead,
} from "@/components/admin/ui";
import {
  PAYMENT_KIND_LABEL,
  PAYMENT_STATUS_LABEL,
  WEBHOOK_STATUS_LABEL,
  paymentTone,
  webhookTone,
} from "@/components/admin/labels";
import { requireAdminUser } from "@/server/auth/admin";
import {
  BILLING_PAGE_SIZE,
  getReconciliation,
  listPayments,
  listWebhooks,
  parsePayKind,
  parsePayStatus,
  parseWebhookStatus,
} from "@/services/admin-billing";
import { parsePage } from "@/services/admin-users";

export default async function AdminPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string;
    kind?: string;
    page?: string;
    wh?: string;
    whpage?: string;
  }>;
}) {
  await requireAdminUser();
  const sp = await searchParams;
  const status = parsePayStatus(sp.status);
  const kind = parsePayKind(sp.kind);
  const wh = parseWebhookStatus(sp.wh);
  const [pay, hooks, rec] = await Promise.all([
    listPayments({ status, kind, page: parsePage(sp.page) }),
    listWebhooks({ status: wh, page: parsePage(sp.whpage) }),
    getReconciliation(),
  ]);
  const payParams = { status, kind, wh, whpage: sp.whpage };
  const hookParams = { status, kind, wh, page: sp.page };
  const payTotal = Object.values(pay.counts).reduce((a, b) => a + b, 0);
  const hookTotal = Object.values(hooks.counts).reduce((a, b) => a + b, 0);
  const problems = rec.issues.filter((i) => i.count > 0);

  return (
    <>
      <PageHeader
        title="Pagos"
        description="Pagos reales registrados por Mercado Pago, sus notificaciones y el estado de la conciliación."
      />

      <Section
        title="Conciliación y errores"
        description="Casos que requieren atención o que el cron de conciliación debería resolver."
      >
        {problems.length === 0 ? (
          <p
            className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
            data-testid="reconciliation-ok"
          >
            <CircleCheck className="size-4" aria-hidden /> Sin inconsistencias ni pendientes de
            conciliación.
          </p>
        ) : (
          <ul className="space-y-2" data-testid="reconciliation-issues">
            {problems.map((i) => (
              <li
                key={i.key}
                className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${i.severity === "error" ? "border-red-200 bg-red-50 text-red-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}
              >
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                <div>
                  <p className="font-medium">
                    {i.label}: {fmtInt(i.count)}
                  </p>
                  <p className="text-xs opacity-80">{i.hint}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Pagos">
        <div className="mb-3 space-y-2">
          <FilterChips
            base="/admin/pagos"
            params={payParams}
            name="status"
            current={status}
            options={[
              { value: "all", label: "Todos", count: payTotal },
              ...(Object.keys(PAYMENT_STATUS_LABEL) as (keyof typeof PAYMENT_STATUS_LABEL)[]).map(
                (s) => ({
                  value: s,
                  label: PAYMENT_STATUS_LABEL[s],
                  count: pay.counts[s],
                }),
              ),
            ]}
          />
          <FilterChips
            base="/admin/pagos"
            params={payParams}
            name="kind"
            current={kind}
            options={[
              { value: "all", label: "Todos los conceptos" },
              { value: "PREMIUM_PACK", label: "Pack Premium" },
              { value: "SUBSCRIPTION", label: "Suscripción Pro" },
            ]}
          />
        </div>
        <TableShell>
          <THead cols={["Fecha", "Cuenta", "Concepto", "Importe", "Estado", "Estado en MP"]} />
          <TBody>
            {pay.items.length === 0 && (
              <EmptyRow
                cols={6}
                text={
                  status !== "all" || kind !== "all"
                    ? "Ningún pago coincide con los filtros."
                    : "Todavía no hay pagos registrados."
                }
              />
            )}
            {pay.items.map((p) => (
              <tr key={p.id} data-testid="payment-row">
                <Td className="whitespace-nowrap text-muted-foreground">
                  {fmtDateTime(p.createdAt)}
                </Td>
                <Td className="max-w-56 truncate">
                  {p.user ? (
                    <Link
                      href={`/admin/usuarios/${p.user.id}`}
                      className="text-ink hover:underline"
                    >
                      {p.user.email}
                    </Link>
                  ) : (
                    <span className="text-muted-foreground">Cuenta eliminada</span>
                  )}
                </Td>
                <Td>{PAYMENT_KIND_LABEL[p.kind]}</Td>
                <Td className="font-mono">{fmtMoney(p.amount)}</Td>
                <Td>
                  <Badge tone={paymentTone(p.status)}>{PAYMENT_STATUS_LABEL[p.status]}</Badge>
                </Td>
                <Td className="text-xs text-muted-foreground">{p.providerStatus || "—"}</Td>
              </tr>
            ))}
          </TBody>
        </TableShell>
        <Pagination
          base="/admin/pagos"
          params={payParams}
          page={pay.page}
          pages={pay.pages}
          total={pay.total}
          pageSize={BILLING_PAGE_SIZE}
        />
      </Section>

      <Section
        title="Webhooks de Mercado Pago"
        description="Notificaciones entrantes. No se muestra su contenido."
      >
        <div className="mb-3">
          <FilterChips
            base="/admin/pagos"
            params={hookParams}
            name="wh"
            pageParam="whpage"
            current={wh}
            options={[
              { value: "all", label: "Todos", count: hookTotal },
              ...(Object.keys(WEBHOOK_STATUS_LABEL) as (keyof typeof WEBHOOK_STATUS_LABEL)[]).map(
                (s) => ({
                  value: s,
                  label: WEBHOOK_STATUS_LABEL[s],
                  count: hooks.counts[s],
                }),
              ),
            ]}
          />
        </div>
        <TableShell>
          <THead cols={["Recibido", "Tipo", "Estado", "Intentos", "Error"]} />
          <TBody>
            {hooks.items.length === 0 && (
              <EmptyRow
                cols={5}
                text={
                  wh !== "all"
                    ? "Ningún webhook coincide con el filtro."
                    : "Todavía no se recibió ningún webhook."
                }
              />
            )}
            {hooks.items.map((h) => (
              <tr key={h.id} data-testid="webhook-row">
                <Td className="whitespace-nowrap text-muted-foreground">
                  {fmtDateTime(h.receivedAt)}
                </Td>
                <Td className="font-mono text-xs">{h.type}</Td>
                <Td>
                  <Badge tone={webhookTone(h.status)}>{WEBHOOK_STATUS_LABEL[h.status]}</Badge>
                </Td>
                <Td className="tabular-nums">{h.attempts}</Td>
                <Td className="max-w-72 truncate text-xs text-red-800">{h.error ?? ""}</Td>
              </tr>
            ))}
          </TBody>
        </TableShell>
        <Pagination
          base="/admin/pagos"
          pageParam="whpage"
          params={hookParams}
          page={hooks.page}
          pages={hooks.pages}
          total={hooks.total}
          pageSize={BILLING_PAGE_SIZE}
        />
      </Section>
    </>
  );
}
