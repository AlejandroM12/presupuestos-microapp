import { PageHeader } from "@/components/dashboard/ui";
import {
  Badge,
  EmptyRow,
  FilterChips,
  fmtDateTime,
  Pagination,
  TableShell,
  TBody,
  Td,
  THead,
} from "@/components/admin/ui";
import { requireAdminUser } from "@/server/auth/admin";
import {
  AUDIT_ACTIONS,
  AUDIT_LABEL,
  AUDIT_PAGE_SIZE,
  listAudit,
  parseAuditAction,
  summarizeMetadata,
} from "@/services/admin-audit";
import { parsePage } from "@/services/admin-users";

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ action?: string; page?: string }>;
}) {
  await requireAdminUser();
  const sp = await searchParams;
  const action = parseAuditAction(sp.action);
  const r = await listAudit({ action, page: parsePage(sp.page) });
  const params = { action };

  return (
    <>
      <PageHeader
        title="Auditoría"
        description="Acciones administrativas, de la más reciente a la más antigua. Las altas y bajas de rol hechas por SQL no quedan acá."
      />
      <div className="mb-4">
        <FilterChips
          base="/admin/auditoria"
          params={params}
          name="action"
          current={action}
          options={[
            { value: "all", label: "Todas" },
            ...AUDIT_ACTIONS.map((a) => ({ value: a, label: AUDIT_LABEL[a] })),
          ]}
        />
      </div>
      <TableShell>
        <THead cols={["Fecha", "Administrador", "Acción", "Objeto", "Detalle"]} />
        <TBody>
          {r.items.length === 0 && (
            <EmptyRow cols={5} text="Sin acciones registradas con ese filtro." />
          )}
          {r.items.map((l) => (
            <tr key={l.id} data-testid="audit-row">
              <Td className="whitespace-nowrap text-muted-foreground">
                {fmtDateTime(l.createdAt)}
              </Td>
              <Td className="max-w-48 truncate">{l.actor.email}</Td>
              <Td>
                <Badge tone={l.action.startsWith("BENEFIT") ? "brand" : "neutral"}>
                  {AUDIT_LABEL[l.action]}
                </Badge>
              </Td>
              <Td className="break-all text-xs text-muted-foreground">
                {l.targetType} {l.targetId.slice(0, 8)}…
              </Td>
              <Td className="max-w-72 truncate text-xs text-muted-foreground">
                {summarizeMetadata(l.metadata)}
              </Td>
            </tr>
          ))}
        </TBody>
      </TableShell>
      <Pagination
        base="/admin/auditoria"
        params={params}
        page={r.page}
        pages={r.pages}
        total={r.total}
        pageSize={AUDIT_PAGE_SIZE}
      />
    </>
  );
}
