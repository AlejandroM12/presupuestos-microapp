import type { QuoteDraft } from "@/domain/quote/schema";

/**
 * Datos que se repiten entre presupuestos (negocio, logo, condiciones, último número y clientes
 * recientes). Viven aparte del borrador para que "Nuevo presupuesto" no los pierda.
 */
const KEY = "atajolab-presupuestos:business:v1";
const MAX_RECENT = 12;

export interface RecentCustomer {
  name: string;
  company: string;
  email: string;
  phone: string;
  address: string;
  taxId: string;
}

export interface StoredBusiness {
  issuer?: QuoteDraft["issuer"];
  currency?: QuoteDraft["currency"];
  validityDays?: number;
  paymentTerms?: string;
  terms?: string;
  taxes?: QuoteDraft["taxes"];
  lastNumber?: string;
  recentCustomers?: RecentCustomer[];
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function loadBusiness(): StoredBusiness {
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return isObject(parsed) ? (parsed as StoredBusiness) : {};
  } catch {
    return {};
  }
}

export function saveBusiness(patch: StoredBusiness): boolean {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ ...loadBusiness(), ...patch }));
    return true;
  } catch {
    return false;
  }
}

export function clearBusiness(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* almacenamiento no disponible */
  }
}

/** Guarda el cliente al frente de la lista de recientes (sin duplicar por nombre + email). */
export function rememberCustomer(c: RecentCustomer): void {
  if (!c.name.trim()) return;
  const key = (x: RecentCustomer) =>
    `${x.name.trim().toLowerCase()}|${x.email.trim().toLowerCase()}`;
  const rest = (loadBusiness().recentCustomers ?? []).filter((x) => key(x) !== key(c));
  saveBusiness({ recentCustomers: [c, ...rest].slice(0, MAX_RECENT) });
}
