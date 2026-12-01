import Link from "next/link";
import { ChevronLeft, ChevronRight, TriangleAlert } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Formato (zona horaria de Argentina, igual que el resto del producto)
// ---------------------------------------------------------------------------

const TZ = "America/Argentina/Buenos_Aires";

export const fmtDate = (d: Date | null | undefined) =>
  d
    ? new Intl.DateTimeFormat("es-AR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        timeZone: TZ,
      }).format(d)
    : "—";

export const fmtDateTime = (d: Date | null | undefined) =>
  d
    ? new Intl.DateTimeFormat("es-AR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: TZ,
      }).format(d)
    : "—";

export const fmtMoney = (n: number) =>
  new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  }).format(n);

export const fmtInt = (n: number) => new Intl.NumberFormat("es-AR").format(n);

export const fmtPercent = (n: number | null) =>
  n === null ? "—" : `${n.toLocaleString("es-AR")} %`;

// ---------------------------------------------------------------------------
// Bloques de interfaz
// ---------------------------------------------------------------------------

type Tone = "neutral" | "ok" | "warn" | "error" | "info" | "brand";

const TONE: Record<Tone, string> = {
  neutral: "bg-muted text-muted-foreground",
  ok: "bg-emerald-50 text-emerald-800",
  warn: "bg-amber-50 text-amber-900",
  error: "bg-red-50 text-red-800",
  info: "bg-blue-50 text-blue-800",
  brand: "bg-orange-50 text-brand-strong",
};

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium",
        TONE[tone],
      )}
    >
      {children}
    </span>
  );
}

export function StatCard({
  label,
  value,
  hint,
  tone,
  testId,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "brand";
  testId?: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-white p-4" data-testid={testId}>
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-1 font-display text-2xl font-semibold tabular-nums",
          tone === "brand" ? "text-brand-strong" : "text-ink",
        )}
      >
        {value}
      </p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function Section({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-8">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-semibold text-ink">{title}</h2>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function TableShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-white">
      <table className="w-full min-w-[34rem] text-left text-sm">{children}</table>
    </div>
  );
}

export function THead({ cols }: { cols: string[] }) {
  return (
    <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
      <tr>
        {cols.map((c) => (
          <th key={c} scope="col" className="whitespace-nowrap p-3 font-medium">
            {c}
          </th>
        ))}
      </tr>
    </thead>
  );
}

export const TBody = ({ children }: { children: React.ReactNode }) => (
  <tbody className="divide-y divide-border">{children}</tbody>
);

export function Td({ className, children }: { className?: string; children?: React.ReactNode }) {
  return <td className={cn("p-3 align-middle", className)}>{children}</td>;
}

/** Fila de «sin resultados» dentro de una tabla. */
export function EmptyRow({ cols, text }: { cols: number; text: string }) {
  return (
    <tr>
      <td colSpan={cols} className="px-4 py-10 text-center text-sm text-muted-foreground">
        {text}
      </td>
    </tr>
  );
}

export function ErrorNote({ children }: { children: React.ReactNode }) {
  return (
    <p
      role="alert"
      data-testid="admin-note-error"
      className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
    >
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

export function OkNote({ children }: { children: React.ReactNode }) {
  return (
    <p
      role="status"
      className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
    >
      {children}
    </p>
  );
}

/** Construye un enlace conservando los filtros actuales. */
export function hrefWith(
  base: string,
  params: Record<string, string | number | undefined>,
  override: Record<string, string | number | undefined>,
): string {
  const merged = { ...params, ...override };
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(merged)) {
    if (v === undefined || v === "" || v === "all" || (k.endsWith("page") && Number(v) <= 1))
      continue;
    qs.set(k, String(v));
  }
  const s = qs.toString();
  return s ? `${base}?${s}` : base;
}

export function Pagination({
  base,
  params,
  page,
  pages,
  total,
  pageSize,
  pageParam = "page",
}: {
  pageParam?: string;
  base: string;
  params: Record<string, string | number | undefined>;
  page: number;
  pages: number;
  total: number;
  pageSize: number;
}) {
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
      <p data-testid="pagination-summary">
        {total === 0 ? "Sin resultados" : `${fmtInt(from)}–${fmtInt(to)} de ${fmtInt(total)}`}
      </p>
      <div className="flex items-center gap-2">
        {page > 1 ? (
          <Link
            href={hrefWith(base, params, { [pageParam]: page - 1 })}
            className={buttonVariants({ variant: "outline", size: "lg" })}
          >
            <ChevronLeft data-icon="inline-start" /> Anterior
          </Link>
        ) : (
          <span className={cn(buttonVariants({ variant: "outline", size: "lg" }), "opacity-50")}>
            <ChevronLeft data-icon="inline-start" /> Anterior
          </span>
        )}
        <span>
          Página {page} de {pages}
        </span>
        {page < pages ? (
          <Link
            href={hrefWith(base, params, { [pageParam]: page + 1 })}
            className={buttonVariants({ variant: "outline", size: "lg" })}
          >
            Siguiente <ChevronRight data-icon="inline-end" />
          </Link>
        ) : (
          <span className={cn(buttonVariants({ variant: "outline", size: "lg" }), "opacity-50")}>
            Siguiente <ChevronRight data-icon="inline-end" />
          </span>
        )}
      </div>
    </div>
  );
}

/** Chips de filtro que navegan por enlace (funcionan sin JavaScript). */
export function FilterChips({
  base,
  params,
  name,
  options,
  current,
  pageParam = "page",
}: {
  pageParam?: string;
  base: string;
  params: Record<string, string | number | undefined>;
  name: string;
  options: { value: string; label: string; count?: number }[];
  current: string;
}) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Filtrar por ${name}`}>
      {options.map((o) => {
        const active = o.value === current;
        return (
          <Link
            key={o.value}
            href={hrefWith(base, params, { [name]: o.value, [pageParam]: 1 })}
            aria-current={active ? "true" : undefined}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
              active
                ? "border-ink bg-ink text-white"
                : "border-border bg-white text-muted-foreground hover:bg-muted",
            )}
          >
            {o.label}
            {o.count !== undefined && <span className="ml-1.5 opacity-70">{fmtInt(o.count)}</span>}
          </Link>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Skeletons (loading.tsx)
// ---------------------------------------------------------------------------

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-lg bg-muted", className)} />;
}

export function PageSkeleton({ stats = 0, rows = 8 }: { stats?: number; rows?: number }) {
  return (
    <div role="status" aria-busy="true" aria-label="Cargando" data-testid="admin-skeleton">
      <Skeleton className="mb-2 h-8 w-56" />
      <Skeleton className="mb-6 h-4 w-80 max-w-full" />
      {stats > 0 && (
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: stats }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      )}
      <div className="space-y-2 rounded-xl border border-border bg-white p-3">
        {Array.from({ length: rows }).map((_, i) => (
          <Skeleton key={i} className="h-9" />
        ))}
      </div>
      <span className="sr-only">Cargando…</span>
    </div>
  );
}

/** Pantalla de error de una sección (error.tsx): no muestra detalles técnicos. */
export function SectionError({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-red-200 bg-red-50 px-6 py-10 text-center"
      data-testid="admin-error"
    >
      <p className="font-display text-lg font-semibold text-red-900">
        No se pudo cargar esta sección
      </p>
      <p className="mx-auto mt-1 max-w-md text-sm text-red-800">
        Ocurrió un error al consultar los datos. No se modificó nada. Probá de nuevo; si persiste,
        revisá la sección Sistema.
      </p>
      <button
        type="button"
        onClick={onRetry}
        className={cn(buttonVariants({ variant: "outline", size: "lg" }), "mt-4")}
      >
        Reintentar
      </button>
    </div>
  );
}
