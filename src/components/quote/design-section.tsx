"use client";

import { Eye, Lock } from "lucide-react";
import type { UseFormSetValue } from "react-hook-form";
import { BuyPackButton } from "@/components/billing/buy-pack-button";
import { TemplateThumb } from "@/components/marketing/template-thumb";
import { Button } from "@/components/ui/button";
import type { Entitlements } from "@/domain/entitlements";
import type { QuoteDraft } from "@/domain/quote/schema";
import { TEMPLATES } from "@/domain/templates";
import type { PrivateTemplateMeta } from "@/lib/use-private-templates";
import { cn } from "@/lib/utils";

interface Props {
  templateId: string;
  accentColor: string;
  entitlements: Entitlements;
  /** Con las compras cerradas no se ofrece comprar el Pack. */
  purchasesOpen: boolean;
  privateTemplates?: PrivateTemplateMeta[];
  setValue: UseFormSetValue<QuoteDraft>;
  onPreview: () => void;
  previewBusy: boolean;
}

/**
 * Diseño y color del PDF en un solo panel, junto a la vista previa. Los diseños gratuitos y
 * premium se distinguen con una etiqueta; el aviso comercial aparece solo al elegir uno bloqueado.
 */
export function DesignSection({
  templateId,
  accentColor,
  entitlements,
  purchasesOpen,
  privateTemplates = [],
  setValue,
  onPreview,
  previewBusy,
}: Props) {
  const privateSelected = privateTemplates.find((t) => t.id === templateId);
  const selected = privateSelected
    ? { id: privateSelected.id, name: privateSelected.name, accent: privateSelected.accent }
    : (TEMPLATES.find((t) => t.id === templateId) ?? TEMPLATES[0]);
  const locked = !entitlements.templates.includes(selected.id);
  const colorValue = /^#[0-9a-f]{6}$/i.test(accentColor) ? accentColor : selected.accent;

  return (
    <section
      aria-label="Diseño del PDF"
      className="rounded-xl border border-border bg-white p-3"
      data-testid="design-panel"
      data-tour="design"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-sm font-semibold text-ink">
          Diseño del PDF ·{" "}
          <span className="font-normal text-muted-foreground">{selected.name}</span>
        </h2>
        <div className="flex items-center gap-2">
          <label htmlFor="accent-color" className="text-xs font-medium text-ink">
            Color
          </label>
          <input
            id="accent-color"
            aria-label="Color de acento"
            type="color"
            value={colorValue}
            disabled={!entitlements.allowCustomColor}
            title={
              entitlements.allowCustomColor
                ? "Color de acento"
                : "Personalizar el color es parte del Pack Premium"
            }
            onChange={(e) => setValue("accentColor", e.target.value, { shouldDirty: true })}
            className="h-9 w-11 cursor-pointer rounded border border-input bg-white p-1 disabled:cursor-not-allowed disabled:opacity-50"
          />
          {entitlements.allowCustomColor ? (
            accentColor && (
              <button
                type="button"
                className="min-h-9 text-xs text-muted-foreground underline underline-offset-2"
                onClick={() => setValue("accentColor", "", { shouldDirty: true })}
              >
                Restablecer
              </button>
            )
          ) : (
            <Lock
              className="size-3.5 text-muted-foreground"
              aria-label="Color personalizable con el Pack Premium"
            />
          )}
        </div>
      </div>

      <div
        role="radiogroup"
        aria-label="Diseño del PDF"
        className="-mx-1 mt-2 flex gap-2 overflow-x-auto px-1 pb-1"
      >
        {TEMPLATES.map((t) => {
          const isLocked = !entitlements.templates.includes(t.id);
          const active = t.id === templateId;
          return (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={`${t.name}${t.tier === "premium" ? " (premium)" : " (gratis)"}`}
              onClick={() => setValue("templateId", t.id, { shouldDirty: true })}
              className={cn(
                "w-[4.5rem] shrink-0 rounded-lg p-1 text-left outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/40",
                active ? "bg-ink/5 ring-2 ring-ink" : "hover:bg-muted",
              )}
            >
              <TemplateThumb template={t} />
              <span className="mt-1 flex items-center gap-0.5 text-[10px] font-medium leading-tight text-ink">
                {t.name}
                {isLocked && (
                  <Lock className="size-2.5 shrink-0 text-muted-foreground" aria-hidden />
                )}
              </span>
              <span
                className={cn(
                  "text-[9px] font-semibold uppercase tracking-wide",
                  isLocked ? "text-brand-strong" : "text-emerald-700",
                )}
              >
                {t.tier === "premium" ? (isLocked ? "Premium" : "Incluido") : "Gratis"}
              </span>
            </button>
          );
        })}
        {privateTemplates.map((t) => (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={t.id === templateId}
            onClick={() => setValue("templateId", t.id, { shouldDirty: true })}
            className={cn(
              "flex h-auto min-h-16 w-24 shrink-0 flex-col justify-between rounded-lg border p-2 text-left text-[11px] font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
              t.id === templateId
                ? "border-ink bg-ink/5 ring-2 ring-ink"
                : "border-border hover:bg-muted",
            )}
          >
            <span
              aria-hidden
              className="size-2.5 rounded-full"
              style={{ backgroundColor: t.accent }}
            />
            {t.name}
            <span className="text-[9px] font-semibold uppercase tracking-wide text-muted-foreground">
              Privada
            </span>
          </button>
        ))}
      </div>

      {locked && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-muted/50 p-2.5 text-xs text-ink">
          <Lock className="size-3.5 shrink-0 text-brand" aria-hidden />
          <p className="min-w-0 flex-1">
            <strong>{selected.name}</strong> es un diseño premium: podés ver cómo queda con tus
            datos.
          </p>
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-9"
            disabled={previewBusy}
            onClick={onPreview}
          >
            <Eye data-icon="inline-start" /> Ver vista previa
          </Button>
          {purchasesOpen && (
            <BuyPackButton authenticated={entitlements.authenticated} returnTo="/crear" />
          )}
        </div>
      )}
    </section>
  );
}
