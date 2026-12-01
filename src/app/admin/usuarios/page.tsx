import Link from "next/link";
import { Search } from "lucide-react";
import { PageHeader } from "@/components/dashboard/ui";
import {
  Badge,
  EmptyRow,
  FilterChips,
  fmtDate,
  Pagination,
  TableShell,
  TBody,
  Td,
  THead,
} from "@/components/admin/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/fields";
import { ORIGIN_LABEL, PLAN_LABEL } from "@/domain/benefits";
import { requireAdminUser } from "@/server/auth/admin";
import { listUsers, parsePage, parseUserFilter, USER_PAGE_SIZE } from "@/services/admin-users";

const FILTERS = [
  { value: "all", label: "Todos" },
  { value: "free", label: "Gratis" },
  { value: "pro", label: "Pro" },
  { value: "pack", label: "Pack" },
  { value: "courtesy", label: "Con cortesía" },
  { value: "admin", label: "Administradores" },
];

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; filter?: string; page?: string }>;
}) {
  await requireAdminUser();
  const sp = await searchParams;
  const filter = parseUserFilter(sp.filter);
  const q = (sp.q ?? "").trim().slice(0, 100);
  const result = await listUsers({ q, filter, page: parsePage(sp.page) });
  const params = { q, filter };

  return (
    <>
      <PageHeader
        title="Usuarios"
        description="Cuentas registradas, su plan efectivo y el origen del acceso."
      />

      <form method="get" className="mb-3 flex flex-wrap gap-2" role="search">
        {filter !== "all" && <input type="hidden" name="filter" value={filter} />}
        <div className="relative min-w-0 flex-1 basis-64">
          <Search
            className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground"
            aria-hidden
          />
          <Input
            name="q"
            defaultValue={q}
            placeholder="Buscar por email o nombre"
            aria-label="Buscar usuarios"
            className="pl-9"
            maxLength={100}
          />
        </div>
        <Button type="submit" size="lg" className="h-10 px-4">
          Buscar
        </Button>
      </form>
      <div className="mb-4">
        <FilterChips
          base="/admin/usuarios"
          params={params}
          name="filter"
          options={FILTERS}
          current={filter}
        />
      </div>

      <TableShell>
        <THead cols={["Email", "Plan", "Origen", "Presupuestos", "Alta"]} />
        <TBody>
          {result.items.length === 0 && (
            <EmptyRow
              cols={5}
              text={
                q || filter !== "all"
                  ? "Ningún usuario coincide con los filtros."
                  : "Todavía no hay usuarios."
              }
            />
          )}
          {result.items.map((u) => (
            <tr key={u.id} data-testid="user-row">
              <Td className="max-w-64">
                <Link
                  href={`/admin/usuarios/${u.id}`}
                  className="block truncate font-medium text-ink hover:underline"
                >
                  {u.email}
                </Link>
                {u.name && (
                  <span className="block truncate text-xs text-muted-foreground">{u.name}</span>
                )}
              </Td>
              <Td>
                <Badge
                  tone={
                    u.access.plan === "pro"
                      ? "brand"
                      : u.access.plan === "pack"
                        ? "info"
                        : "neutral"
                  }
                >
                  {PLAN_LABEL[u.access.plan]}
                </Badge>
                {u.role === "ADMIN" && (
                  <span className="ml-1.5">
                    <Badge tone="ok">ADMIN</Badge>
                  </span>
                )}
              </Td>
              <Td className="text-muted-foreground">
                {u.access.origins.map((o) => ORIGIN_LABEL[o]).join(" + ")}
              </Td>
              <Td className="tabular-nums">{u.quotes}</Td>
              <Td className="whitespace-nowrap text-muted-foreground">{fmtDate(u.createdAt)}</Td>
            </tr>
          ))}
        </TBody>
      </TableShell>
      <Pagination
        base="/admin/usuarios"
        params={params}
        page={result.page}
        pages={result.pages}
        total={result.total}
        pageSize={USER_PAGE_SIZE}
      />
    </>
  );
}
