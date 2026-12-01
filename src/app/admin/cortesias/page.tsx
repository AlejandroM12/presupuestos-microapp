import Link from "next/link";
import { Card, PageHeader } from "@/components/dashboard/ui";
import {
  Badge,
  EmptyRow,
  ErrorNote,
  FilterChips,
  fmtDate,
  OkNote,
  Pagination,
  Section,
  TableShell,
  TBody,
  Td,
  THead,
} from "@/components/admin/ui";
import { BENEFIT_STATUS_LABEL, benefitTone } from "@/components/admin/labels";
import { RevokeBenefitForm } from "@/components/admin/revoke-benefit-form";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/fields";
import { BENEFIT_LABEL } from "@/domain/benefits";
import { requireAdminUser } from "@/server/auth/admin";
import { parsePage } from "@/services/admin-users";
import { BENEFIT_PAGE_SIZE, listBenefits, type BenefitFilter } from "@/services/benefits";
import { grantBenefitAction, revokeBenefitAction } from "./actions";

const STATUSES: BenefitFilter[] = ["all", "active", "scheduled", "expired", "revoked"];
const OK: Record<string, string> = {
  pro: "Cortesía Pro otorgada.",
  pack: "Cortesía Pack Premium otorgada.",
  revoked: "Cortesía revocada. El acceso se cortó de inmediato.",
};

export default async function AdminBenefitsPage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string;
    page?: string;
    error?: string;
    ok?: string;
    email?: string;
  }>;
}) {
  await requireAdminUser();
  const sp = await searchParams;
  const status = STATUSES.find((s) => s === sp.status) ?? "all";
  const list = await listBenefits({ status, page: parsePage(sp.page) });
  const params = { status };

  return (
    <>
      <PageHeader
        title="Cortesías"
        description="Acceso Pro o Pack Premium sin cobro. No crea pagos ni suscripciones, no cuenta en ingresos ni MRR y convive con las compras reales."
      />
      {sp.error && <ErrorNote>{sp.error}</ErrorNote>}
      {sp.ok && OK[sp.ok] && <OkNote>{OK[sp.ok]}</OkNote>}

      <Card>
        <h2 className="mb-3 font-display text-lg font-semibold text-ink">Otorgar cortesía</h2>
        <form
          action={grantBenefitAction}
          className="grid gap-3 sm:grid-cols-2"
          data-testid="grant-form"
        >
          <Field label="Email de la cuenta" htmlFor="email" hint="La cuenta debe estar registrada.">
            <Input
              id="email"
              name="email"
              type="email"
              required
              defaultValue={sp.email ?? ""}
              autoComplete="off"
            />
          </Field>
          <Field label="Beneficio" htmlFor="kind">
            <Select id="kind" name="kind" defaultValue="PRO">
              <option value="PRO">Pro</option>
              <option value="PREMIUM_PACK">Pack Premium</option>
            </Select>
          </Field>
          <Field
            label="Duración en días"
            htmlFor="days"
            hint="Dejalo vacío o tildá «permanente» para que no venza (máx. 3650)."
          >
            <Input
              id="days"
              name="days"
              inputMode="numeric"
              pattern="[0-9]*"
              placeholder="Ej.: 30"
            />
          </Field>
          <div className="flex items-end pb-2">
            <label className="flex items-center gap-2 text-sm text-ink">
              <input type="checkbox" name="permanent" className="size-4 accent-[var(--brand)]" />{" "}
              Permanente
            </label>
          </div>
          <Field
            label="Motivo (obligatorio, queda auditado)"
            htmlFor="reason"
            className="sm:col-span-2"
          >
            <Input
              id="reason"
              name="reason"
              required
              minLength={5}
              maxLength={300}
              placeholder="Ej.: Beta tester, compensación por incidente…"
            />
          </Field>
          <div className="sm:col-span-2">
            <Button type="submit" size="lg" className="h-10 px-5">
              Otorgar cortesía
            </Button>
          </div>
        </form>
      </Card>

      <Section title="Historial de cortesías">
        <div className="mb-3">
          <FilterChips
            base="/admin/cortesias"
            params={params}
            name="status"
            current={status}
            options={[
              { value: "all", label: "Todas" },
              { value: "active", label: "Vigentes" },
              { value: "scheduled", label: "Programadas" },
              { value: "expired", label: "Vencidas" },
              { value: "revoked", label: "Revocadas" },
            ]}
          />
        </div>
        <TableShell>
          <THead cols={["Cuenta", "Beneficio", "Estado", "Vence", "Motivo", "Otorgada por", ""]} />
          <TBody>
            {list.items.length === 0 && (
              <EmptyRow
                cols={7}
                text={
                  status === "all"
                    ? "Todavía no se otorgó ninguna cortesía."
                    : "No hay cortesías con ese estado."
                }
              />
            )}
            {list.items.map((b) => (
              <tr key={b.id} data-testid="benefit-row">
                <Td className="max-w-52 truncate">
                  <Link href={`/admin/usuarios/${b.user.id}`} className="text-ink hover:underline">
                    {b.user.email}
                  </Link>
                </Td>
                <Td>{BENEFIT_LABEL[b.kind]}</Td>
                <Td>
                  <Badge tone={benefitTone(b.status)}>{BENEFIT_STATUS_LABEL[b.status]}</Badge>
                </Td>
                <Td className="whitespace-nowrap">
                  {b.expiresAt ? fmtDate(b.expiresAt) : "Permanente"}
                </Td>
                <Td className="max-w-56 truncate">
                  {b.reason}
                  {b.revokeReason && (
                    <span className="block text-xs text-red-800">Revocada: {b.revokeReason}</span>
                  )}
                </Td>
                <Td className="max-w-40 truncate text-muted-foreground">{b.grantedBy.email}</Td>
                <Td>
                  {(b.status === "active" || b.status === "scheduled") && (
                    <RevokeBenefitForm
                      action={revokeBenefitAction}
                      benefitId={b.id}
                      label={`${BENEFIT_LABEL[b.kind]} de ${b.user.email}`}
                    />
                  )}
                </Td>
              </tr>
            ))}
          </TBody>
        </TableShell>
        <Pagination
          base="/admin/cortesias"
          params={params}
          page={list.page}
          pages={list.pages}
          total={list.total}
          pageSize={BENEFIT_PAGE_SIZE}
        />
      </Section>
    </>
  );
}
