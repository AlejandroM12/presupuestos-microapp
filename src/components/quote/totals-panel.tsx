"use client";

import {
  useFieldArray,
  type Control,
  type FieldErrors,
  type UseFormRegister,
} from "react-hook-form";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, TextField } from "@/components/ui/fields";
import { newId } from "@/domain/quote/defaults";
import type { QuoteDraft } from "@/domain/quote/schema";
import type { QuoteTotals } from "@/domain/quote/types";
import { formatMoney } from "@/lib/format";
import { Collapsible } from "./collapsible";

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div
      className={
        strong
          ? "flex items-baseline justify-between gap-6 font-semibold text-ink"
          : "flex justify-between gap-6 text-sm text-muted-foreground"
      }
    >
      <dt className={strong ? "font-display text-base" : undefined}>{label}</dt>
      <dd className={strong ? "font-mono text-xl" : "font-mono text-ink"}>{value}</dd>
    </div>
  );
}

/** Subtotal, ajustes y total siempre junto a los conceptos; los ajustes se editan plegados. */
export function TotalsPanel({
  control,
  register,
  errors,
  totals,
  currency,
  open,
  onOpenChange,
  summary,
}: {
  control: Control<QuoteDraft>;
  register: UseFormRegister<QuoteDraft>;
  errors: FieldErrors<QuoteDraft>;
  totals: QuoteTotals;
  currency: "ARS" | "USD";
  open: boolean;
  onOpenChange: (open: boolean) => void;
  summary: string;
}) {
  const { fields, append, remove } = useFieldArray({ control, name: "taxes", keyName: "_k" });
  const money = (v: string) => formatMoney(v, currency);

  return (
    <div className="mt-4 grid gap-4 border-t border-border pt-4 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,22rem)]">
      <Collapsible
        id="adjustments"
        title="Descuentos, recargos e impuestos"
        summary={summary}
        open={open}
        onOpenChange={onOpenChange}
        className="self-start"
      >
        <p className="mb-3 text-sm text-muted-foreground">
          Los impuestos son manuales: ingresás el porcentaje o monto que corresponda.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          {(["globalDiscount", "surcharge"] as const).map((key) => (
            <div key={key} className="grid grid-cols-[1fr_6.5rem] items-end gap-2">
              <TextField
                id={`${key}-value`}
                label={key === "globalDiscount" ? "Descuento global" : "Recargo global"}
                inputMode="decimal"
                error={errors[key]?.value?.message}
                {...register(`${key}.value`)}
              />
              <Select
                aria-label={key === "globalDiscount" ? "Tipo de descuento" : "Tipo de recargo"}
                {...register(`${key}.type`)}
              >
                <option value="percent">%</option>
                <option value="fixed">Monto</option>
              </Select>
            </div>
          ))}
        </div>
        <ul className="mt-4 space-y-3">
          {fields.map((field, i) => (
            <li key={field._k} className="grid grid-cols-[1fr_5.5rem_5.5rem_auto] items-end gap-2">
              <TextField
                id={`tax-${i}-label`}
                label="Impuesto"
                placeholder="IVA"
                error={errors.taxes?.[i]?.label?.message}
                {...register(`taxes.${i}.label`)}
              />
              <TextField
                id={`tax-${i}-value`}
                label="Valor"
                inputMode="decimal"
                error={errors.taxes?.[i]?.value?.message}
                {...register(`taxes.${i}.value`)}
              />
              <Select aria-label="Tipo de impuesto" {...register(`taxes.${i}.type`)}>
                <option value="percent">%</option>
                <option value="fixed">Monto</option>
              </Select>
              <Button
                type="button"
                variant="ghost"
                size="icon-lg"
                className="size-11"
                aria-label={`Quitar impuesto ${i + 1}`}
                onClick={() => remove(i)}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="mt-4 h-10"
          disabled={fields.length >= 10}
          onClick={() => append({ id: newId(), label: "IVA", type: "percent", value: "21" })}
        >
          <Plus data-icon="inline-start" /> Agregar impuesto
        </Button>
      </Collapsible>

      <dl className="space-y-1.5 self-start rounded-xl bg-muted/50 p-4" data-testid="totals">
        <Row label="Subtotal" value={money(totals.subtotal)} />
        {Number(totals.globalDiscount) > 0 && (
          <Row label="Descuento" value={`- ${money(totals.globalDiscount)}`} />
        )}
        {Number(totals.surcharge) > 0 && <Row label="Recargo" value={money(totals.surcharge)} />}
        {totals.taxes.map((t) => (
          <Row key={t.id} label={t.label} value={money(t.amount)} />
        ))}
        <div className="mt-2 border-t border-border pt-2">
          <Row label={`Total ${currency}`} value={money(totals.total)} strong />
        </div>
      </dl>
    </div>
  );
}
