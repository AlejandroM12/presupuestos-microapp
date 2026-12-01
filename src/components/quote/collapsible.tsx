"use client";

import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Sección plegable. El contenido queda montado (solo oculto) para que los campos sigan
 * registrados en el formulario, se validen y se pueda llevar el foco a un error.
 */
export function Collapsible({
  id,
  title,
  summary,
  open,
  onOpenChange,
  children,
  className,
  testId,
}: {
  id: string;
  title: string;
  /** Resumen visible con la sección cerrada. */
  summary?: React.ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <section
      className={cn("rounded-xl border border-border bg-white", className)}
      data-testid={testId}
    >
      <h2 className="font-display text-base font-semibold text-ink">
        <button
          type="button"
          id={`${id}-toggle`}
          aria-expanded={open}
          aria-controls={`${id}-panel`}
          onClick={() => onOpenChange(!open)}
          className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/40 sm:px-5"
        >
          <span className="min-w-0">
            <span className="block">{title}</span>
            {!open && summary ? (
              <span className="mt-0.5 block truncate text-sm font-normal text-muted-foreground">
                {summary}
              </span>
            ) : null}
          </span>
          <ChevronDown
            className={cn(
              "size-4 shrink-0 text-muted-foreground transition-transform",
              open && "rotate-180",
            )}
            aria-hidden
          />
        </button>
      </h2>
      <div
        id={`${id}-panel`}
        role="region"
        aria-labelledby={`${id}-toggle`}
        hidden={!open}
        className="px-4 pb-5 sm:px-5"
      >
        {children}
      </div>
    </section>
  );
}
