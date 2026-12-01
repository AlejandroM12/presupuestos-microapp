import { FREE_TEMPLATE_ID } from "@/domain/templates";
import { nextQuoteNumber } from "./numbering";
import type { QuoteDraft } from "./schema";
import type { QuoteItemInput } from "./types";

export function newId(): string {
  return globalThis.crypto.randomUUID();
}

export function todayIso(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function emptyItem(): QuoteItemInput {
  return {
    id: newId(),
    description: "",
    quantity: "1",
    unit: "Unidad",
    unitPrice: "0",
    discountPercent: "0",
    group: "",
  };
}

export function defaultQuote(date: Date = new Date()): QuoteDraft {
  return {
    number: "0001",
    date: todayIso(date),
    validityDays: 15,
    title: "",
    description: "",
    currency: "ARS",
    notes: "",
    terms: "",
    deliveryTime: "",
    paymentTerms: "",
    issuer: {
      businessName: "",
      professionalName: "",
      logo: "",
      email: "",
      phone: "",
      whatsapp: "",
      address: "",
      taxId: "",
      website: "",
    },
    customer: { name: "", company: "", email: "", phone: "", address: "", taxId: "" },
    items: [emptyItem()],
    globalDiscount: { type: "percent", value: "0" },
    surcharge: { type: "percent", value: "0" },
    taxes: [],
    templateId: FREE_TEMPLATE_ID,
    accentColor: "",
    customFieldValues: {},
  };
}

/** Fecha de vencimiento (ISO) a partir de la fecha del presupuesto y su validez. */
export function validUntil(dateIso: string, validityDays: number): string {
  const [y, m, d] = dateIso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + validityDays));
  return date.toISOString().slice(0, 10);
}

/**
 * Presupuesto nuevo que conserva lo que se repite (negocio, logo, moneda, validez, condiciones,
 * impuestos y diseño) y cambia lo propio de cada trabajo. El número es el siguiente al último
 * y nunca coincide con uno ya usado.
 */
export function newQuoteFrom(
  prev: QuoteDraft,
  taken: Iterable<string> = [],
  date: Date = new Date(),
): QuoteDraft {
  const base = defaultQuote(date);
  return {
    ...base,
    number: nextQuoteNumber(prev.number, [...taken, prev.number]),
    currency: prev.currency,
    validityDays: prev.validityDays,
    paymentTerms: prev.paymentTerms,
    terms: prev.terms,
    issuer: { ...prev.issuer },
    taxes: (prev.taxes ?? []).map((t) => ({ ...t, id: newId() })),
    templateId: prev.templateId,
    accentColor: prev.accentColor,
  };
}

/** Fila que la persona agregó pero no completó: sin descripción, sin precio y sin descuento. */
export function isBlankItem(
  item: Pick<QuoteItemInput, "description" | "unitPrice" | "discountPercent">,
): boolean {
  const zero = (v: string | undefined) =>
    (v ?? "").trim() === "" || Number(String(v).replace(",", ".")) === 0;
  return item.description.trim() === "" && zero(item.unitPrice) && zero(item.discountPercent);
}

/**
 * Quita las filas en blanco para validar, previsualizar y exportar. Si todas están en blanco se
 * devuelven tal cual, para que el error "Agregá al menos un concepto" siga apuntando al lugar correcto.
 */
export function withoutBlankItems<
  T extends Pick<QuoteItemInput, "description" | "unitPrice" | "discountPercent">,
>(items: T[]): T[] {
  const kept = items.filter((i) => !isBlankItem(i));
  return kept.length > 0 ? kept : items;
}
