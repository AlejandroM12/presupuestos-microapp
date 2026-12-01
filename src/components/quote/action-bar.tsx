"use client";

import { useEffect, useRef, useState } from "react";
import {
  Cloud,
  Download,
  Eraser,
  FilePlus2,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Share2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface ActionBarProps {
  total: string;
  currency: "ARS" | "USD";
  count: number;
  authenticated: boolean;
  cloudFeatures: boolean;
  quoteId: string | null;
  readOnly: boolean;
  busy: boolean;
  cloudBusy: boolean;
  nativeShare: boolean;
  downloadDisabled: boolean;
  /** Texto de uso del plan (descargas restantes). */
  usage: string;
  onDownload: () => void;
  onShare: () => void;
  onWhatsapp: () => void;
  onSave: () => void;
  onNew: () => void;
  onClear: () => void;
}

/** Con el teclado virtual abierto la barra inferior se oculta para no tapar el campo. */
function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => setOpen(vv.height < window.innerHeight * 0.75);
    update();
    vv.addEventListener("resize", update);
    return () => vv.removeEventListener("resize", update);
  }, []);
  return open;
}

/**
 * Total y acciones principales siempre a la vista: barra fija arriba en escritorio y abajo en
 * el celular, sin importar cuántos conceptos tenga el presupuesto.
 */
export function ActionBar(p: ActionBarProps) {
  const keyboard = useKeyboardOpen();
  const [menu, setMenu] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => {
      if (!menuRef.current?.contains(e.target as Node)) {
        setMenu(false);
        setConfirmClear(false);
      }
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [menu]);

  const downloadLabel = p.authenticated ? "Descargar PDF" : "Crear cuenta para descargar";
  const item =
    "flex min-h-11 w-full items-center gap-2 rounded-md px-3 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none";

  return (
    <div
      role="region"
      aria-label="Total y acciones"
      data-testid="action-bar"
      data-tour="actions"
      className={cn(
        "z-30 border-border bg-background/95 backdrop-blur",
        "max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:border-t max-lg:pb-[env(safe-area-inset-bottom)]",
        "lg:sticky lg:top-14 lg:border-b",
        keyboard && "max-lg:hidden",
      )}
    >
      <div className="mx-auto flex max-w-[1500px] items-center gap-3 px-4 py-2 sm:px-6">
        <div className="min-w-0 flex-1 sm:flex-none sm:shrink-0" data-testid="bar-total">
          <p className="truncate text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Total {p.currency} · {p.count} concepto{p.count === 1 ? "" : "s"}
          </p>
          <p className="truncate font-mono text-base font-semibold leading-tight text-ink sm:text-xl">
            {formatMoney(p.total, p.currency)}
          </p>
        </div>
        <p
          role="status"
          data-testid="download-usage"
          className="sr-only text-xs text-muted-foreground xl:not-sr-only xl:block xl:min-w-0 xl:flex-1 xl:truncate"
        >
          {p.usage}
        </p>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <Button
            type="button"
            size="lg"
            className="h-11 px-3 sm:px-4 lg:h-10"
            aria-label={downloadLabel}
            disabled={p.busy || p.downloadDisabled}
            onClick={p.onDownload}
          >
            {p.busy ? (
              <Loader2 className="animate-spin" data-icon="inline-start" />
            ) : (
              <Download data-icon="inline-start" />
            )}
            <span className="hidden sm:inline">{downloadLabel}</span>
            <span className="sm:hidden">{p.authenticated ? "Descargar" : "Descargar"}</span>
          </Button>
          {p.nativeShare && (
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="h-11 min-w-11 px-3 max-sm:hidden lg:h-10"
              aria-label="Compartir PDF"
              disabled={p.busy || p.downloadDisabled}
              onClick={p.onShare}
            >
              <Share2 data-icon="inline-start" />{" "}
              <span className="hidden md:inline">Compartir PDF</span>
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="lg"
            className={cn("h-11 min-w-11 px-3 lg:h-10", p.cloudFeatures && "max-sm:hidden")}
            aria-label="WhatsApp"
            onClick={p.onWhatsapp}
          >
            <MessageCircle data-icon="inline-start" />{" "}
            <span className="hidden md:inline">WhatsApp</span>
          </Button>
          {p.cloudFeatures && (
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="h-11 min-w-11 px-3 lg:h-10"
              aria-label={p.quoteId ? "Guardar cambios" : "Guardar en la nube"}
              disabled={p.cloudBusy || p.readOnly}
              onClick={p.onSave}
            >
              {p.cloudBusy ? (
                <Loader2 className="animate-spin" data-icon="inline-start" />
              ) : (
                <Cloud data-icon="inline-start" />
              )}
              <span className="hidden lg:inline">
                {p.quoteId ? "Guardar cambios" : "Guardar en la nube"}
              </span>
            </Button>
          )}
          <div ref={menuRef} className="relative">
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="size-11 lg:size-10"
              aria-label="Más acciones"
              aria-haspopup="menu"
              aria-expanded={menu}
              onClick={() => setMenu((v) => !v)}
            >
              <MoreHorizontal />
            </Button>
            {menu && (
              <div
                role="menu"
                onKeyDown={(e) => e.key === "Escape" && (setMenu(false), setConfirmClear(false))}
                className="absolute bottom-full right-0 z-40 mb-2 w-72 rounded-lg border border-border bg-white p-1 shadow-lg lg:bottom-auto lg:top-full lg:mb-0 lg:mt-2"
              >
                {p.nativeShare && (
                  <button
                    type="button"
                    role="menuitem"
                    className={cn(item, "sm:hidden")}
                    disabled={p.busy || p.downloadDisabled}
                    onClick={() => {
                      setMenu(false);
                      p.onShare();
                    }}
                  >
                    <Share2 className="size-4" aria-hidden /> Compartir PDF
                  </button>
                )}
                {p.cloudFeatures && (
                  <button
                    type="button"
                    role="menuitem"
                    className={cn(item, "sm:hidden")}
                    onClick={() => {
                      setMenu(false);
                      p.onWhatsapp();
                    }}
                  >
                    <MessageCircle className="size-4" aria-hidden /> WhatsApp
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  className={item}
                  onClick={() => {
                    setMenu(false);
                    p.onNew();
                  }}
                >
                  <FilePlus2 className="size-4" aria-hidden />
                  <span>
                    Nuevo presupuesto
                    <span className="block text-xs text-muted-foreground">
                      Conserva tu negocio, logo y condiciones.
                    </span>
                  </span>
                </button>
                {!p.quoteId &&
                  (confirmClear ? (
                    <div className="space-y-2 p-3">
                      <p className="text-sm text-ink">
                        Se borra el borrador, los datos de tu negocio, el logo y los clientes
                        recientes de este dispositivo.
                      </p>
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          variant="destructive"
                          size="lg"
                          className="h-10"
                          onClick={() => {
                            setMenu(false);
                            setConfirmClear(false);
                            p.onClear();
                          }}
                        >
                          Sí, borrar todo
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="lg"
                          className="h-10"
                          onClick={() => setConfirmClear(false)}
                        >
                          Cancelar
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      role="menuitem"
                      className={cn(item, "text-destructive")}
                      onClick={() => setConfirmClear(true)}
                    >
                      <Eraser className="size-4" aria-hidden />
                      <span>
                        Borrar todos mis datos
                        <span className="block text-xs text-muted-foreground">
                          Incluye negocio y logo guardados.
                        </span>
                      </span>
                    </button>
                  ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
