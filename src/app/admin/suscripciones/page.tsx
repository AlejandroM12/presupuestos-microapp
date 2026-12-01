import Link from "next/link";
import { PageHeader } from "@/components/dashboard/ui";
import {
  Badge,
  EmptyRow,
  FilterChips,
  fmtDate,
  fmtMoney,
  Pagination,
  TableShell,
  TBody,
  Td,
  THead,
} from "@/components/admin/ui";
import { SUB_PLAN_LABEL, SUB_STATUS_LABEL, subscriptionTone } from "@/components/admin/labels";
import { requireAdminUser } from "@/server/auth/admin";
import {
  BILLING_PAGE_SIZE,
  listSubscriptions,
  parseSubPlan,
  parseSubStatus,
} from "@/services/admin-billing";
import { parsePage } from "@/services/admin-users";

export default async function AdminSubscriptionsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; plan?: string; page?: string }>;
}) {
  await requireAdminUser();
  const sp = await searchParams;
  const status = parseSubStatus(sp.status);
  const plan = parseSubPlan(sp.plan);
  const r = await listSubscriptions({ status, plan, page: parsePage(sp.page) });
  const params = { status, plan };
  const total = Object.values(r.counts).reduce((a, b) => a + b, 0);

  return (
    <>
      <PageHeader
        title="Suscripciones"
        description="Suscripciones Pro reales de Mercado Pago. Las cortesías no aparecen acá: se gestionan en Cortesías."
      />
      <div className="mb-3 space-y-2">
        <FilterChips
          base="/admin/suscripciones"
          params={params}
          name="status"
          current={status}
          options={[
            { value: "all", label: "Todas", count: total },
            ...(Object.keys(SUB_STATUS_LABEL) as (keyof typeof SUB_STATUS_LABEL)[]).map((s) => ({
              value: s,
              label: SUB_STATUS_LABEL[s],
              count: r.counts[s],
            })),
          ]}
        />
        <FilterChips
          base="/admin/suscripciones"
          params={params}
          name="plan"
          current={plan}
          options={[
            { value: "all", label: "Todos los planes" },
            { value: "MONTHLY", label: "Mensual" },
            { value: "YEARLY", label: "Anual" },
          ]}
        />
      </div>
      <TableShell>
        <THead cols={["Cuenta", "Plan", "Estado", "Último cobro", "Fin del período", "Creada"]} />
        <TBody>
          {r.items.length === 0 && (
            <EmptyRow
              cols={6}
              text={
                status !== "all" || plan !== "all"
                  ? "Ninguna suscripción coincide con los filtros."
                  : "Todavía no hay suscripciones."
              }
            />
          )}
          {r.items.map((s) => (
            <tr key={s.id} data-testid="sub-row">
              <Td className="max-w-56 truncate">
                {s.user ? (
                  <Link href={`/admin/usuarios/${s.user.id}`} className="text-ink hover:underline">
                    {s.user.email}
                  </Link>
                ) : (
                  <span className="text-muted-foreground">Cuenta eliminada</span>
                )}
              </Td>
              <Td>{SUB_PLAN_LABEL[s.plan]}</Td>
              <Td>
                <Badge tone={subscriptionTone(s.status)}>{SUB_STATUS_LABEL[s.status]}</Badge>
                {!s.linkedToProvider && s.status !== "EXPIRED" && (
                  <span className="ml-1.5">
                    <Badge tone="warn">Sin vínculo MP</Badge>
                  </span>
                )}
              </Td>
              <Td className="font-mono">
                {s.lastCharge
                  ? `${fmtMoney(s.lastCharge.amount)} · ${fmtDate(s.lastCharge.at)}`
                  : "—"}
              </Td>
              <Td className="whitespace-nowrap">{fmtDate(s.currentPeriodEnd)}</Td>
              <Td className="whitespace-nowrap text-muted-foreground">{fmtDate(s.createdAt)}</Td>
            </tr>
          ))}
        </TBody>
      </TableShell>
      <Pagination
        base="/admin/suscripciones"
        params={params}
        page={r.page}
        pages={r.pages}
        total={r.total}
        pageSize={BILLING_PAGE_SIZE}
      />
    </>
  );
}
