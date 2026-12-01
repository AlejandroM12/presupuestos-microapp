"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CircleHelp } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  TOUR_STEPS,
  TOUR_STEP_COUNT,
  placeTooltip,
  scrollDelta,
  type Box,
  type Placement,
  type TourState,
} from "@/domain/tour";
import { useMediaQuery } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Estado de la guía (se guarda por cuenta; sin cuenta solo vive en la pantalla)
// ---------------------------------------------------------------------------

export function useTour({
  initial,
  authenticated,
  autoWelcome,
}: {
  initial: TourState | null;
  authenticated: boolean;
  autoWelcome: boolean;
}) {
  const [saved, setSaved] = useState<TourState | null>(initial);
  const [welcome, setWelcome] = useState(false);
  const [active, setActive] = useState<number | null>(null);
  const [resumeShown, setResumeShown] = useState(initial?.status === "in_progress");

  const persist = useCallback(
    (state: TourState) => {
      setSaved(state);
      if (!authenticated) return;
      void fetch("/api/me/tour", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(state),
        keepalive: true,
      }).catch(() => {
        /* la guía nunca bloquea el editor: si falla el guardado, se reintenta en el próximo paso */
      });
    },
    [authenticated],
  );

  // Bienvenida solo para cuentas que nunca vieron la guía (nunca para visitas anónimas).
  useEffect(() => {
    if (!authenticated || !autoWelcome || initial !== null) return;
    const timer = setTimeout(() => setWelcome(true), 600);
    return () => clearTimeout(timer);
  }, [authenticated, autoWelcome, initial]);

  const startAt = useCallback(
    (step: number) => {
      setWelcome(false);
      setResumeShown(false);
      setActive(step);
      persist({ status: "in_progress", step });
    },
    [persist],
  );

  return {
    saved,
    welcome,
    active,
    resume: resumeShown && active === null && saved?.status === "in_progress",
    startAt,
    goTo: (step: number) => {
      setActive(step);
      persist({ status: "in_progress", step });
    },
    finish: () => {
      setActive(null);
      persist({ status: "completed", step: TOUR_STEP_COUNT - 1 });
    },
    skip: () => {
      setWelcome(false);
      setResumeShown(false);
      setActive(null);
      persist({ status: "skipped", step: active ?? saved?.step ?? 0 });
    },
    /** Cierra el recorrido sin descartarlo: queda para retomarlo. */
    pause: () => {
      setActive(null);
      setResumeShown(true);
    },
    dismissResume: () => setResumeShown(false),
  };
}

// ---------------------------------------------------------------------------
// Bienvenida
// ---------------------------------------------------------------------------

export function TourWelcome({
  open,
  onStart,
  onSkip,
}: {
  open: boolean;
  onStart: () => void;
  onSkip: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby="tour-welcome-title"
      aria-describedby="tour-welcome-text"
      data-testid="tour-welcome"
      onCancel={(e) => {
        e.preventDefault();
        onSkip();
      }}
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl border border-border bg-white p-6 text-foreground shadow-2xl backdrop:bg-black/40"
    >
      <p className="text-xs font-semibold uppercase tracking-wider text-brand-strong">
        Guía rápida
      </p>
      <h2 id="tour-welcome-title" className="mt-1 font-display text-2xl font-semibold text-ink">
        ¡Bienvenido a AtajoLab!
      </h2>
      <p id="tour-welcome-text" className="mt-2 text-sm text-muted-foreground">
        Armemos tu primer presupuesto juntos. Son 6 pasos cortos y podés escribir en el editor
        mientras te guiamos.
      </p>
      <div className="mt-5 flex flex-col gap-2">
        <Button type="button" size="lg" className="h-11 w-full" autoFocus onClick={onStart}>
          Crear mi primer presupuesto
        </Button>
        <Button type="button" variant="ghost" size="lg" className="h-11 w-full" onClick={onSkip}>
          Omitir guía
        </Button>
      </div>
    </dialog>
  );
}

// ---------------------------------------------------------------------------
// Recorrido: spotlight + globo
// ---------------------------------------------------------------------------

const PAD = 6;
const PREFERRED: Record<string, Placement[]> = {
  design: ["left", "bottom", "top", "right"],
};

export function TourOverlay({
  step,
  suspended,
  extra,
  prepare,
  onPrev,
  onNext,
  onSkip,
  onPause,
  onFinish,
}: {
  step: number;
  suspended: boolean;
  /** Texto adicional del paso (por ejemplo, las descargas disponibles del plan). */
  extra?: string;
  /** Abre las secciones o pestañas necesarias antes de resaltar el elemento. */
  prepare: (stepId: (typeof TOUR_STEPS)[number]["id"]) => void | Promise<void>;
  onPrev: () => void;
  onNext: () => void;
  onSkip: () => void;
  onPause: () => void;
  onFinish: () => void;
}) {
  const content = TOUR_STEPS[step];
  const mobile = useMediaQuery("(max-width: 639px)", false);
  const desktop = useMediaQuery("(min-width: 1024px)", true);
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)", false);
  const [box, setBox] = useState<Box | null>(null);
  const [tip, setTip] = useState({ width: 344, height: 230 });
  const tipRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<HTMLElement | null>(null);

  const insets = useMemo(
    () =>
      mobile ? { top: 112, bottom: tip.height + 100 } : { top: desktop ? 136 : 112, bottom: 16 },
    [mobile, desktop, tip.height],
  );
  const insetsRef = useRef(insets);
  useEffect(() => {
    insetsRef.current = insets;
  }, [insets]);

  // Mide el globo para posicionarlo sin que se salga de la pantalla.
  useEffect(() => {
    const el = tipRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setTip((t) =>
        Math.abs(t.width - r.width) > 1 || Math.abs(t.height - r.height) > 1
          ? { width: r.width, height: r.height }
          : t,
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [step]);

  // Resalta el elemento real: abre lo que haga falta, lo trae a la vista y sigue sus cambios.
  useEffect(() => {
    if (suspended) return;
    let cancelled = false;
    let raf = 0;
    let ro: ResizeObserver | null = null;
    let interval: ReturnType<typeof setInterval> | undefined;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const el = targetRef.current;
        if (!el || !el.isConnected) return setBox(null);
        const r = el.getBoundingClientRect();
        setBox((prev) =>
          prev &&
          prev.top === r.top &&
          prev.left === r.left &&
          prev.width === r.width &&
          prev.height === r.height
            ? prev
            : { top: r.top, left: r.left, width: r.width, height: r.height },
        );
      });
    };
    (async () => {
      await prepare(content.id);
      await new Promise((r) => setTimeout(r, 80));
      if (cancelled) return;
      const el = document.querySelector<HTMLElement>(`[data-tour="${content.target}"]`);
      targetRef.current = el;
      if (el) {
        const delta = scrollDelta(
          el.getBoundingClientRect(),
          window.innerHeight,
          insetsRef.current,
        );
        if (delta) window.scrollBy({ top: delta, behavior: reduced ? "auto" : "smooth" });
        ro = new ResizeObserver(update);
        ro.observe(el);
      }
      update();
      window.addEventListener("scroll", update, true);
      window.addEventListener("resize", update);
      interval = setInterval(update, 400);
    })();
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      ro?.disconnect();
      if (interval) clearInterval(interval);
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [step, suspended, content.id, content.target, prepare, reduced]);

  // Esc pausa la guía (sin descartarla); las flechas navegan cuando el foco está en el globo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const active = document.activeElement;
      if (active === document.body || tipRef.current?.contains(active)) onPause();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onPause]);

  useEffect(() => {
    if (step === 0) tipRef.current?.focus();
  }, [step]);

  if (suspended) return null;
  const last = step === TOUR_STEP_COUNT - 1;
  const place = box
    ? placeTooltip(
        box,
        tip,
        { width: window.innerWidth, height: window.innerHeight },
        insets,
        PREFERRED[content.target],
      )
    : null;
  const style: React.CSSProperties = mobile
    ? { left: 12, right: 12, bottom: "calc(4.75rem + env(safe-area-inset-bottom) + 0.5rem)" }
    : place
      ? { top: place.top, left: place.left }
      : { right: 16, bottom: 16 };

  return (
    <>
      {box ? (
        <div
          aria-hidden
          data-testid="tour-spotlight"
          className="pointer-events-none fixed z-[60] rounded-xl motion-safe:transition-all motion-safe:duration-200"
          style={{
            top: box.top - PAD,
            left: box.left - PAD,
            width: box.width + PAD * 2,
            height: box.height + PAD * 2,
            boxShadow: "0 0 0 9999px rgba(20,33,61,0.5), 0 0 0 3px #ec6100",
          }}
        />
      ) : (
        <div
          aria-hidden
          className="pointer-events-none fixed inset-0 z-[60] bg-[rgba(20,33,61,0.5)]"
        />
      )}

      <div
        ref={tipRef}
        role="dialog"
        aria-modal="false"
        aria-labelledby="tour-title"
        aria-describedby="tour-text"
        data-testid="tour-tooltip"
        data-placement={mobile ? "dock" : (place?.placement ?? "corner")}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") (last ? onFinish : onNext)();
          if (e.key === "ArrowLeft" && step > 0) onPrev();
        }}
        style={style}
        className={cn(
          "fixed z-[70] rounded-xl border border-border bg-white p-4 text-foreground shadow-2xl outline-none",
          mobile ? "" : "w-[21.5rem]",
        )}
      >
        <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
          <span data-testid="tour-progress" className="font-medium">
            Paso {step + 1} de {TOUR_STEP_COUNT}
          </span>
          <span aria-hidden className="flex gap-1">
            {TOUR_STEPS.map((s, i) => (
              <span
                key={s.id}
                className={cn("h-1.5 w-5 rounded-full", i <= step ? "bg-brand" : "bg-muted")}
              />
            ))}
          </span>
        </div>
        <h2 id="tour-title" className="mt-2 font-display text-base font-semibold text-ink">
          {content.title}
        </h2>
        <p id="tour-text" className="mt-1 text-sm text-muted-foreground">
          {content.text}
        </p>
        {extra && <p className="mt-1.5 text-sm font-medium text-ink">{extra}</p>}
        <p className="sr-only" role="status">
          Paso {step + 1} de {TOUR_STEP_COUNT}: {content.title}
        </p>
        <div className="mt-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onSkip}
            className="min-h-11 px-1 text-sm text-muted-foreground underline underline-offset-2 hover:text-ink"
          >
            Omitir
          </button>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="h-11 px-3 sm:h-10"
              disabled={step === 0}
              onClick={onPrev}
            >
              Anterior
            </Button>
            <Button
              type="button"
              size="lg"
              className="h-11 px-4 sm:h-10"
              onClick={last ? onFinish : onNext}
            >
              {last ? "Finalizar" : "Siguiente"}
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Retomar y ayuda
// ---------------------------------------------------------------------------

export function TourResume({
  step,
  onResume,
  onDismiss,
}: {
  step: number;
  onResume: () => void;
  onDismiss: () => void;
}) {
  return (
    <div
      role="status"
      data-testid="tour-resume"
      className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] left-3 z-[55] flex max-w-[calc(100vw-1.5rem)] flex-wrap items-center gap-2 rounded-xl border border-border bg-white p-3 text-sm shadow-lg lg:bottom-4"
    >
      <span className="min-w-0 flex-1 text-ink">
        Dejaste la guía en el paso {step + 1} de {TOUR_STEP_COUNT}.
      </span>
      <Button type="button" size="lg" className="h-10" onClick={onResume}>
        Retomar
      </Button>
      <Button type="button" variant="ghost" size="lg" className="h-10" onClick={onDismiss}>
        Descartar
      </Button>
    </div>
  );
}

export function HelpMenu({
  inProgressStep,
  onRestart,
  onResume,
}: {
  inProgressStep: number | null;
  onRestart: () => void;
  onResume: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);
  const item =
    "flex min-h-11 w-full items-center rounded-md px-3 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none";
  return (
    <div ref={ref} className="relative">
      <Button
        type="button"
        variant="ghost"
        size="icon-lg"
        className="size-11 text-muted-foreground"
        aria-label="Ayuda: guía del editor"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
      >
        <CircleHelp />
      </Button>
      {open && (
        <div
          role="menu"
          onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
          className="absolute right-0 top-full z-40 mt-1 w-64 rounded-lg border border-border bg-white p-1 shadow-lg"
        >
          {inProgressStep !== null && (
            <button
              type="button"
              role="menuitem"
              className={item}
              onClick={() => {
                setOpen(false);
                onResume();
              }}
            >
              Retomar la guía (paso {inProgressStep + 1} de {TOUR_STEP_COUNT})
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            className={item}
            onClick={() => {
              setOpen(false);
              onRestart();
            }}
          >
            Ver la guía paso a paso
          </button>
        </div>
      )}
    </div>
  );
}
