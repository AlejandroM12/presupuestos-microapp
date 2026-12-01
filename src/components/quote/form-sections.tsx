"use client";

import { useRef, useState } from "react";
import type { FieldErrors, UseFormRegister, UseFormSetValue, UseFormWatch } from "react-hook-form";
import { ImagePlus, Pencil, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Select, TextAreaField, TextField } from "@/components/ui/fields";
import type { QuoteDraft } from "@/domain/quote/schema";
import type { RecentCustomer } from "@/lib/business-storage";
import { LogoError, processLogoFile } from "@/lib/logo-image";
import { Collapsible } from "./collapsible";

export interface SectionProps {
  register: UseFormRegister<QuoteDraft>;
  errors: FieldErrors<QuoteDraft>;
}

// ---------------------------------------------------------------------------
// Tarjeta del negocio: resumen editable (los datos se conservan entre presupuestos)
// ---------------------------------------------------------------------------

export function BusinessCard({
  register,
  errors,
  watch,
  setValue,
  open,
  onOpenChange,
}: SectionProps & {
  watch: UseFormWatch<QuoteDraft>;
  setValue: UseFormSetValue<QuoteDraft>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const e = errors.issuer;
  const issuer = watch("issuer");
  const fileRef = useRef<HTMLInputElement>(null);
  const [logoError, setLogoError] = useState("");
  const hasExtra = !!(
    issuer?.professionalName ||
    issuer?.whatsapp ||
    issuer?.email ||
    issuer?.taxId ||
    issuer?.address ||
    issuer?.website
  );
  const [moreOpen, setMoreOpen] = useState(hasExtra);
  const extraErrors = !!(
    e?.professionalName ||
    e?.whatsapp ||
    e?.email ||
    e?.taxId ||
    e?.address ||
    e?.website
  );
  const showMore = moreOpen || extraErrors;

  async function onLogo(file: File | undefined) {
    if (!file) return;
    setLogoError("");
    try {
      setValue("issuer.logo", await processLogoFile(file), { shouldDirty: true });
    } catch (err) {
      setLogoError(err instanceof LogoError ? err.message : "No pudimos cargar el logo.");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const contact = [issuer?.professionalName, issuer?.phone || issuer?.whatsapp, issuer?.email]
    .filter(Boolean)
    .join(" · ");

  return (
    <section
      className="rounded-xl border border-border bg-white"
      data-testid="business-card"
      data-tour="business"
    >
      <div className="flex items-center gap-3 px-4 py-3 sm:px-5">
        <div className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg border border-dashed border-border bg-muted/40">
          {issuer?.logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={issuer.logo}
              alt="Logo cargado"
              className="max-h-full max-w-full object-contain"
            />
          ) : (
            <ImagePlus className="size-5 text-muted-foreground" aria-hidden />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-base font-semibold text-ink">Tu negocio</h2>
          <p className="truncate text-sm text-muted-foreground" data-testid="business-summary">
            {issuer?.businessName ? (
              <>
                <span className="font-medium text-ink">{issuer.businessName}</span>
                {contact ? ` · ${contact}` : ""}
              </>
            ) : (
              "Completá el nombre comercial para que aparezca en el presupuesto."
            )}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-10 shrink-0 px-3"
          aria-expanded={open}
          aria-controls="business-panel"
          onClick={() => onOpenChange(!open)}
        >
          <Pencil data-icon="inline-start" /> {open ? "Cerrar" : "Editar"}
        </Button>
      </div>
      <div
        id="business-panel"
        hidden={!open}
        className="border-t border-border px-4 pb-5 pt-4 sm:px-5"
      >
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <TextField
            id="issuer-business"
            label="Nombre comercial"
            autoComplete="organization"
            error={e?.businessName?.message}
            {...register("issuer.businessName")}
          />
          <TextField
            id="issuer-phone"
            type="tel"
            label="Teléfono"
            autoComplete="tel"
            error={e?.phone?.message}
            {...register("issuer.phone")}
          />
          <div>
            <span className="mb-1.5 block text-xs font-medium text-ink">Logo</span>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              id="logo-file"
              aria-label="Archivo del logo"
              onChange={(ev) => onLogo(ev.target.files?.[0])}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="h-10"
                onClick={() => fileRef.current?.click()}
              >
                {issuer?.logo ? "Cambiar logo" : "Subir logo"}
              </Button>
              {issuer?.logo && (
                <Button
                  type="button"
                  variant="ghost"
                  size="lg"
                  className="h-10"
                  onClick={() => setValue("issuer.logo", "", { shouldDirty: true })}
                >
                  <X data-icon="inline-start" /> Quitar
                </Button>
              )}
              <span className="text-xs text-muted-foreground">PNG, JPG o WebP, hasta 2 MB.</span>
            </div>
            {logoError && (
              <p role="alert" className="text-xs text-destructive">
                {logoError}
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          aria-expanded={showMore}
          aria-controls="business-more"
          onClick={() => setMoreOpen((v) => !v)}
          className="mt-3 min-h-9 text-sm font-medium text-brand-strong underline-offset-4 hover:underline"
        >
          {showMore
            ? "Ocultar datos adicionales"
            : "Más datos del negocio (contacto, CUIT, dirección, web)"}
        </button>
        <div
          id="business-more"
          hidden={!showMore}
          className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
        >
          <TextField
            id="issuer-professional"
            label="Nombre del profesional"
            autoComplete="name"
            error={e?.professionalName?.message}
            {...register("issuer.professionalName")}
          />
          <TextField
            id="issuer-whatsapp"
            type="tel"
            label="WhatsApp"
            placeholder="+54 9 11 5555-1234"
            error={e?.whatsapp?.message}
            {...register("issuer.whatsapp")}
          />
          <TextField
            id="issuer-email"
            type="email"
            inputMode="email"
            label="Email"
            autoComplete="email"
            error={e?.email?.message}
            {...register("issuer.email")}
          />
          <TextField
            id="issuer-taxid"
            label="CUIT (opcional)"
            error={e?.taxId?.message}
            {...register("issuer.taxId")}
          />
          <TextField
            id="issuer-address"
            label="Dirección (opcional)"
            error={e?.address?.message}
            {...register("issuer.address")}
          />
          <TextField
            id="issuer-website"
            label="Sitio web (opcional)"
            inputMode="url"
            error={e?.website?.message}
            {...register("issuer.website")}
          />
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Estos datos se conservan para tus próximos presupuestos en este dispositivo.
        </p>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Lo esencial: cliente, título y descripción del trabajo
// ---------------------------------------------------------------------------

export function EssentialsCard({
  register,
  errors,
  titlePlaceholder,
  saved,
  recent,
  customerId,
  onPickSaved,
  onPickRecent,
  moreOpen,
  onMoreOpenChange,
}: SectionProps & {
  titlePlaceholder: string;
  saved: { id: string; name: string; company: string }[];
  recent: RecentCustomer[];
  customerId: string | null;
  onPickSaved: (id: string) => void;
  onPickRecent: (index: number) => void;
  moreOpen: boolean;
  onMoreOpenChange: (open: boolean) => void;
}) {
  const e = errors.customer;
  return (
    <section
      className="rounded-xl border border-border bg-white p-4 sm:p-5"
      data-testid="essentials"
      data-tour="customer"
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          {saved.length > 0 ? (
            <Field label="Cliente guardado" htmlFor="saved-customer">
              <Select
                id="saved-customer"
                value={customerId ?? ""}
                onChange={(ev) => onPickSaved(ev.target.value)}
              >
                <option value="">Escribir los datos a mano</option>
                {saved.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.company ? ` · ${c.company}` : ""}
                  </option>
                ))}
              </Select>
            </Field>
          ) : recent.length > 0 ? (
            <Field label="Cliente reciente" htmlFor="recent-customer">
              <Select
                id="recent-customer"
                value=""
                onChange={(ev) => ev.target.value !== "" && onPickRecent(Number(ev.target.value))}
              >
                <option value="">Elegir un cliente anterior…</option>
                {recent.map((c, i) => (
                  <option key={`${c.name}-${c.email}-${i}`} value={i}>
                    {c.name}
                    {c.company ? ` · ${c.company}` : ""}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <TextField
            id="customer-name"
            label="Nombre"
            error={e?.name?.message}
            {...register("customer.name")}
          />
        </div>
        <div className="space-y-4">
          <TextField
            id="q-title"
            label="Título"
            placeholder={titlePlaceholder}
            error={errors.title?.message}
            hint="Si lo dejás vacío usamos el sugerido."
            {...register("title")}
          />
        </div>
      </div>
      <TextAreaField
        id="q-description"
        label="Descripción del trabajo"
        wrapperClassName="mt-4"
        placeholder="Ej.: Reemplazo de tomas e interruptores en cocina y living"
        className="min-h-16"
        error={errors.description?.message}
        {...register("description")}
      />
      <button
        type="button"
        aria-expanded={moreOpen}
        aria-controls="customer-more"
        onClick={() => onMoreOpenChange(!moreOpen)}
        className="mt-3 min-h-9 text-sm font-medium text-brand-strong underline-offset-4 hover:underline"
      >
        {moreOpen ? "Ocultar datos del cliente" : "Más datos del cliente (empresa, contacto, CUIT)"}
      </button>
      <div
        id="customer-more"
        hidden={!moreOpen}
        className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
      >
        <TextField
          id="customer-company"
          label="Empresa (opcional)"
          error={e?.company?.message}
          {...register("customer.company")}
        />
        <TextField
          id="customer-email"
          type="email"
          inputMode="email"
          label="Email"
          error={e?.email?.message}
          {...register("customer.email")}
        />
        <TextField
          id="customer-phone"
          type="tel"
          label="Teléfono"
          error={e?.phone?.message}
          {...register("customer.phone")}
        />
        <TextField
          id="customer-address"
          label="Dirección (opcional)"
          error={e?.address?.message}
          {...register("customer.address")}
        />
        <TextField
          id="customer-taxid"
          label="CUIT/DNI (opcional)"
          error={e?.taxId?.message}
          {...register("customer.taxId")}
        />
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Detalles del presupuesto (plegado: número, fecha, validez, moneda, condiciones)
// ---------------------------------------------------------------------------

export function DetailsCard({
  register,
  errors,
  open,
  onOpenChange,
  summary,
  numberHint,
}: SectionProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  summary: string;
  numberHint?: string;
}) {
  return (
    <Collapsible
      id="details"
      title="Detalles y condiciones"
      summary={summary}
      open={open}
      onOpenChange={onOpenChange}
      testId="details-card"
    >
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <TextField
          id="q-number"
          label="Número"
          hint={numberHint}
          error={errors.number?.message}
          {...register("number")}
        />
        <TextField
          id="q-date"
          type="date"
          label="Fecha"
          error={errors.date?.message}
          {...register("date")}
        />
        <TextField
          id="q-validity"
          type="number"
          min={1}
          max={365}
          inputMode="numeric"
          label="Validez (días)"
          error={errors.validityDays?.message}
          {...register("validityDays", { valueAsNumber: true })}
        />
        <Field label="Moneda" htmlFor="q-currency" error={errors.currency?.message}>
          <Select id="q-currency" {...register("currency")}>
            <option value="ARS">ARS · Peso argentino</option>
            <option value="USD">USD · Dólar estadounidense</option>
          </Select>
        </Field>
        <TextField
          id="q-delivery"
          label="Plazo de entrega o ejecución"
          wrapperClassName="sm:col-span-2"
          error={errors.deliveryTime?.message}
          {...register("deliveryTime")}
        />
        <TextField
          id="q-payment"
          label="Forma de pago"
          wrapperClassName="sm:col-span-2"
          placeholder="Ej.: 50% al aprobar, 50% al finalizar"
          error={errors.paymentTerms?.message}
          {...register("paymentTerms")}
        />
        <TextAreaField
          id="q-notes"
          label="Observaciones"
          wrapperClassName="sm:col-span-2"
          error={errors.notes?.message}
          {...register("notes")}
        />
        <TextAreaField
          id="q-terms"
          label="Condiciones comerciales"
          wrapperClassName="sm:col-span-2"
          error={errors.terms?.message}
          {...register("terms")}
        />
      </div>
    </Collapsible>
  );
}
