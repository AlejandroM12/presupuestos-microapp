"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Eye, Layers, Pencil, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { Logo } from "@/components/marketing/logo";
import { calculateTotals } from "@/domain/quote/calculations";
import {
  defaultQuote,
  isBlankItem,
  newQuoteFrom,
  withoutBlankItems,
} from "@/domain/quote/defaults";
import { appendItems } from "@/domain/quote/groups";
import { nextQuoteNumber } from "@/domain/quote/numbering";
import { applyProfile, type ProfileDefaults } from "@/domain/quote/profile";
import { TOUR_STEP_COUNT, type TourState } from "@/domain/tour";
import { TEMPLATES } from "@/domain/templates";
import { MAX_ITEMS, quoteSchema, type Quote, type QuoteDraft } from "@/domain/quote/schema";
import type { QuoteItemInput } from "@/domain/quote/types";
import { buildWhatsappMessage, buildWhatsappUrl } from "@/domain/quote/whatsapp";
import {
  clearBusiness,
  loadBusiness,
  rememberCustomer,
  saveBusiness,
  type RecentCustomer,
} from "@/lib/business-storage";
import { clearDraft, loadDraft, saveDraft } from "@/lib/draft-storage";
import {
  canShareFilesNatively,
  PdfRequestError,
  requestQuotePdf,
  saveBlob,
  sharePdfNatively,
} from "@/lib/pdf-client";
import { LIMITS } from "@/lib/config/plans";
import { looksLikeCustomTemplateId } from "@/domain/custom-template/access";
import { isFirst, track } from "@/lib/analytics/client";
import { useEntitlements } from "@/lib/use-entitlements";
import { useMediaQuery } from "@/lib/use-media-query";
import { usePrivateTemplates } from "@/lib/use-private-templates";
import { cn } from "@/lib/utils";
import { ActionBar } from "./action-bar";
import { Collapsible } from "./collapsible";
import { CustomFieldsSection } from "./custom-fields-section";
import { DesignSection } from "./design-section";
import { BusinessCard, DetailsCard, EssentialsCard } from "./form-sections";
import { FitToWidth } from "./fit-to-width";
import { ImportDialog } from "./import-dialog";
import { ItemsTable } from "./items-table";
import { PdfPreview } from "./pdf-preview";
import { QuotePreview } from "./quote-preview";
import { TotalsPanel } from "./totals-panel";
import { HelpMenu, TourOverlay, TourResume, TourWelcome, useTour } from "./tour";

type Loaded = { quote: QuoteDraft; restored: boolean; savedAt: string };

export interface SavedCustomer {
  id: string;
  name: string;
  company: string;
  email: string;
  phone: string;
  address: string;
  taxId: string;
}

export interface EditorCloud {
  /** Presupuesto guardado que se está editando (null si es uno nuevo). */
  quoteId: string | null;
  draft: QuoteDraft | null;
  customerId: string | null;
  profile: ProfileDefaults | null;
  customers: SavedCustomer[];
  /** Números de presupuesto ya usados (más recientes primero), para no repetirlos. */
  numbers: string[];
  /** Diseño elegido desde la galería (?template=). */
  templateId: string | null;
  /** Se pidió un presupuesto por id pero no existe o no es del usuario. */
  notFound: boolean;
  /** Estado de la guía de la cuenta (null = no la vio); ausente = visita anónima. */
  tour?: TourState | null;
  /** Mostrar la bienvenida automáticamente a cuentas que nunca vieron la guía. */
  autoTour?: boolean;
}

/** Datos del negocio guardados en este dispositivo, aplicados a un presupuesto sin emisor. */
function applyBusiness(
  quote: QuoteDraft,
  b: ReturnType<typeof loadBusiness>,
  fresh: boolean,
): QuoteDraft {
  if (!b.issuer?.businessName) return quote;
  const next: QuoteDraft = { ...quote, issuer: { ...quote.issuer, ...b.issuer } };
  if (fresh) {
    next.currency = b.currency ?? next.currency;
    next.validityDays = b.validityDays ?? next.validityDays;
    next.paymentTerms = next.paymentTerms || b.paymentTerms || "";
    next.terms = next.terms || b.terms || "";
    if (b.taxes?.length && !(next.taxes ?? []).length) next.taxes = b.taxes;
  }
  return next;
}

export function QuoteEditor({ cloud }: { cloud?: EditorCloud }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const initialized = useRef(false);

  useEffect(() => {
    // Se inicializa una sola vez: un refresco del servidor no debe pisar lo que se está editando.
    if (initialized.current) return;
    initialized.current = true;
    let next: Loaded;
    if (cloud?.draft) {
      // Se edita un presupuesto guardado: no se mezcla con el borrador local.
      next = { quote: cloud.draft, restored: false, savedAt: "" };
    } else {
      const stored = loadDraft();
      const business = loadBusiness();
      let quote = stored ? stored.quote : defaultQuote();
      // Sesión iniciada: se precargan los datos del negocio en un presupuesto sin emisor.
      if (cloud?.profile && !quote.issuer.businessName) quote = applyProfile(quote, cloud.profile);
      else if (!quote.issuer.businessName) quote = applyBusiness(quote, business, !stored);
      if (!stored) {
        // Presupuesto nuevo: el número sigue al último usado (en la nube o en este dispositivo).
        const last = cloud?.numbers?.[0] ?? business.lastNumber;
        if (last) quote = { ...quote, number: nextQuoteNumber(last, cloud?.numbers ?? []) };
      }
      next = { quote, restored: !!stored, savedAt: stored?.savedAt ?? "" };
    }
    if (
      cloud?.templateId &&
      (TEMPLATES.some((t) => t.id === cloud.templateId) ||
        looksLikeCustomTemplateId(cloud.templateId))
    ) {
      next = { ...next, quote: { ...next.quote, templateId: cloud.templateId } };
    }
    setLoaded(next);
  }, [cloud]);

  if (!loaded) {
    return (
      <div
        className="grid min-h-[60vh] place-items-center text-sm text-muted-foreground"
        role="status"
      >
        Cargando editor…
      </div>
    );
  }
  return <EditorForm initial={loaded.quote} restored={loaded.restored} cloud={cloud} />;
}

type Issue = { path: string; message: string };
const SECTION_RANK: Record<string, number> = {
  issuer: 0,
  customer: 1,
  title: 1,
  description: 1,
  items: 2,
  taxes: 4,
  globalDiscount: 4,
  surcharge: 4,
};

function buildIssues(error: { issues: { path: PropertyKey[]; message: string }[] }): Issue[] {
  return error.issues
    .map((i) => ({ path: i.path.map(String).join("."), message: i.message }))
    .sort(
      (a, b) =>
        (SECTION_RANK[a.path.split(".")[0]] ?? 3) - (SECTION_RANK[b.path.split(".")[0]] ?? 3),
    );
}

const isPriceZero = (i: { description?: string; unitPrice?: string }) =>
  !!String(i.description ?? "").trim() && Number(String(i.unitPrice ?? "").replace(",", ".")) === 0;

function EditorForm({
  initial,
  restored,
  cloud,
}: {
  initial: QuoteDraft;
  restored: boolean;
  cloud?: EditorCloud;
}) {
  const form = useForm<QuoteDraft, unknown, Quote>({
    resolver: zodResolver(quoteSchema),
    defaultValues: initial,
    mode: "onTouched",
  });
  const { register, control, formState, watch, setValue, getValues, reset } = form;
  const [tab, setTab] = useState<"edit" | "preview">("edit");
  const [previewMode, setPreviewMode] = useState<"fast" | "pdf">("fast");
  const [savedLabel, setSavedLabel] = useState(restored ? "Borrador recuperado" : "");
  const [saveFailed, setSaveFailed] = useState(false);
  const [shareError, setShareError] = useState("");
  const [issues, setIssues] = useState<Issue[]>([]);
  const [notice, setNotice] = useState("");
  const [done, setDone] = useState(false);
  const [restoredShown, setRestoredShown] = useState(true);
  const [zeroPrompt, setZeroPrompt] = useState<"download" | "share" | "whatsapp" | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [nativeShare, setNativeShare] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [businessOpen, setBusinessOpen] = useState(!initial.issuer.businessName);
  const [customerMoreOpen, setCustomerMoreOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [focusReq, setFocusReq] = useState<{
    index: number;
    col: "desc" | "price";
    nonce: number;
  } | null>(null);
  const { entitlements, purchasesOpen, refresh: refreshEntitlements } = useEntitlements();
  const { templates: privateTemplates } = usePrivateTemplates(entitlements.authenticated);
  const router = useRouter();
  const quoteId = cloud?.quoteId ?? null;
  const [customerId, setCustomerId] = useState<string | null>(cloud?.customerId ?? null);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [recent, setRecent] = useState<RecentCustomer[]>([]);
  const readOnly = !!quoteId && !entitlements.cloudFeatures;
  const taken = useMemo(() => cloud?.numbers ?? [], [cloud?.numbers]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- depende de APIs del navegador
    setNativeShare(canShareFilesNatively());
    setRecent(loadBusiness().recentCustomers ?? []);
  }, []);

  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const values = useWatch({ control }) as QuoteDraft;
  const deferredRaw = useDeferredValue(values);
  // Las filas agregadas pero sin completar no cuentan para validar, previsualizar ni exportar.
  const deferred = useMemo(
    () => ({
      ...deferredRaw,
      // El título es opcional: la vista previa usa el sugerido igual que la descarga.
      title: deferredRaw.title?.trim()
        ? deferredRaw.title
        : deferredRaw.customer?.name?.trim()
          ? `Presupuesto para ${deferredRaw.customer.name.trim()}`
          : "Presupuesto",
      items: withoutBlankItems(deferredRaw.items ?? []),
    }),
    [deferredRaw],
  );

  // Medición de activación (sin contenido del presupuesto): inicio del editor y primer presupuesto válido.
  useEffect(() => {
    track("editor_start");
  }, []);
  const quoteIsValid = useMemo(() => quoteSchema.safeParse(deferred).success, [deferred]);
  useEffect(() => {
    if (quoteIsValid && isFirst("quote_valid")) track("quote_first_valid");
  }, [quoteIsValid]);

  const calcInput = (v: QuoteDraft) => ({
    items: v.items ?? [],
    globalDiscount: v.globalDiscount ?? { type: "percent" as const, value: "0" },
    surcharge: v.surcharge ?? { type: "percent" as const, value: "0" },
    taxes: v.taxes ?? [],
  });
  const totals = useMemo(
    () => calculateTotals(calcInput(values)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- depende de estos campos puntuales
    [values.items, values.globalDiscount, values.surcharge, values.taxes],
  );
  const deferredTotals = useMemo(
    () => calculateTotals(calcInput(deferred)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- depende de estos campos puntuales
    [deferred.items, deferred.globalDiscount, deferred.surcharge, deferred.taxes],
  );
  const amounts = useMemo(() => totals.lines.map((l) => l.amount), [totals]);
  const zeroIndexes = useMemo(
    () => (values.items ?? []).flatMap((i, n) => (isPriceZero(i) ? [n] : [])),
    [values.items],
  );

  // ---- Autoguardado confiable: con pausa de tipeo, al ocultar la pestaña y al salir ----
  const persistBusiness = useCallback((q: QuoteDraft) => {
    if (!q.issuer?.businessName?.trim()) return;
    saveBusiness({
      issuer: q.issuer,
      currency: q.currency,
      validityDays: q.validityDays,
      paymentTerms: q.paymentTerms,
      terms: q.terms,
      taxes: q.taxes,
    });
  }, []);
  const flush = useCallback(() => {
    if (quoteId) return; // los presupuestos de la nube no pisan el borrador local
    const q = getValues() as QuoteDraft;
    const ok = saveDraft(q);
    persistBusiness(q);
    setSaveFailed(!ok);
    setSavedLabel(ok ? "Borrador guardado en este dispositivo" : "No se pudo guardar el borrador");
  }, [getValues, persistBusiness, quoteId]);

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (quoteId) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(flush, 500);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [values, quoteId, flush]);
  useEffect(() => {
    const onHide = () => document.visibilityState === "hidden" && flush();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flush);
    };
  }, [flush]);

  const activePrivate = privateTemplates.find((t) => t.id === values.templateId);
  const designLocked = !entitlements.templates.includes(values.templateId);
  const currency = values.currency === "USD" ? "USD" : "ARS";
  const suggestedTitle = values.customer?.name?.trim()
    ? `Presupuesto para ${values.customer.name.trim()}`
    : "Presupuesto";
  const exhausted = entitlements.authenticated && entitlements.downloadsRemaining === 0;
  const duplicateNumber =
    !!values.number && taken.filter((n) => n === values.number).length > (quoteId ? 1 : 0);

  const usage = !entitlements.authenticated
    ? `Podés armar y previsualizar sin cuenta. Para descargar el PDF necesitás una cuenta gratuita (${LIMITS.freeMonthlyDownloads} descargas por mes).`
    : entitlements.downloadLimit === null
      ? "Plan Pro: descargas con uso razonable."
      : entitlements.downloadsRemaining > 0
        ? `Te quedan ${entitlements.downloadsRemaining} de ${entitlements.downloadLimit} descargas este mes.`
        : `Usaste tus ${entitlements.downloadLimit} descargas de este mes.`;

  const detailsSummary = [
    `N.º ${values.number || "—"}`,
    values.date ? values.date.split("-").reverse().join("/") : "",
    `válido ${values.validityDays || "—"} días`,
    currency,
  ]
    .filter(Boolean)
    .join(" · ");
  const adjustSummary =
    [
      Number(values.globalDiscount?.value) > 0 ? "Descuento" : "",
      Number(values.surcharge?.value) > 0 ? "Recargo" : "",
      ...(values.taxes ?? []).map(
        (t) => `${t.label} ${t.value}${t.type === "percent" ? " %" : ""}`,
      ),
    ]
      .filter(Boolean)
      .join(" · ") || "Sin descuentos ni impuestos";

  // ---- Validación: errores junto a los campos, foco y scroll al primero ----
  function openSectionFor(path: string) {
    const root = path.split(".")[0];
    if (root === "issuer") setBusinessOpen(true);
    else if (root === "customer" && path !== "customer.name") setCustomerMoreOpen(true);
    else if (
      [
        "number",
        "date",
        "validityDays",
        "currency",
        "deliveryTime",
        "paymentTerms",
        "notes",
        "terms",
      ].includes(root)
    )
      setDetailsOpen(true);
    else if (["taxes", "globalDiscount", "surcharge"].includes(root)) setAdjustOpen(true);
  }
  function focusPath(path: string) {
    openSectionFor(path);
    setTab("edit");
    setTimeout(() => {
      const el =
        document.querySelector<HTMLElement>(`[name="${path}"]`) ?? document.getElementById(path);
      if (!el) return;
      el.scrollIntoView({ block: "center", behavior: "smooth" });
      el.focus({ preventScroll: true });
    }, 60);
  }

  /** Valida el formulario; si es inválido muestra el resumen y lleva el foco al primer error. */
  async function validQuote(action: string): Promise<Quote | null> {
    setShareError("");
    setIssues([]);
    if (!String(getValues("title") ?? "").trim())
      setValue("title", suggestedTitle, { shouldDirty: true });
    const rows = (getValues("items") ?? []) as QuoteItemInput[];
    const cleaned = withoutBlankItems(rows);
    if (cleaned.length !== rows.length) setValue("items", cleaned, { shouldDirty: true });
    const valid = await form.trigger();
    const parsed = quoteSchema.safeParse(getValues());
    if (!valid || !parsed.success) {
      const list = parsed.success ? [] : buildIssues(parsed.error);
      setIssues(list.slice(0, 8));
      setShareError(`Completá los campos obligatorios para ${action}.`);
      if (list[0]) focusPath(list[0].path);
      else setTab("edit");
      return null;
    }
    return parsed.data;
  }

  function markIssued(q: Quote) {
    saveBusiness({ lastNumber: q.number });
    rememberCustomer(q.customer);
    setRecent(loadBusiness().recentCustomers ?? []);
  }

  async function perform(kind: "download" | "share" | "whatsapp", q: Quote) {
    if (kind === "whatsapp") {
      const message = buildWhatsappMessage({
        quote: q,
        total: calculateTotals(q).total,
        currency: q.currency,
      });
      window.open(buildWhatsappUrl(message, q.customer.phone), "_blank", "noopener,noreferrer");
      markIssued(q);
      return;
    }
    if (!entitlements.authenticated) {
      // El borrador ya está guardado en el navegador y se recupera al volver.
      saveDraft(getValues() as QuoteDraft);
      router.push("/registro?next=%2Fcrear");
      return;
    }
    setPdfBusy(true);
    try {
      const { blob, fileName } = await requestQuotePdf(q);
      if (kind === "share") {
        const message = buildWhatsappMessage({
          quote: q,
          total: calculateTotals(q).total,
          currency: q.currency,
        });
        if (await sharePdfNatively(blob, fileName, message)) {
          markIssued(q);
          setDone(true);
          void refreshEntitlements();
          return;
        }
      }
      saveBlob(blob, fileName);
      track("pdf_download", { first: isFirst("pdf") });
      markIssued(q);
      setDone(true);
      void refreshEntitlements();
    } catch (err) {
      setShareError(err instanceof PdfRequestError ? err.message : "No pudimos generar el PDF.");
      setTab("edit");
    } finally {
      setPdfBusy(false);
    }
  }

  /** Valida, advierte de precios en cero (sin bloquear) y ejecuta la acción. */
  async function guarded(kind: "download" | "share" | "whatsapp", skipZero = false) {
    const label =
      kind === "download"
        ? "descargar el PDF"
        : kind === "share"
          ? "compartir el PDF"
          : "compartir el presupuesto";
    const q = await validQuote(label);
    if (!q) return;
    if (!skipZero && zeroIndexes.length > 0) {
      setZeroPrompt(kind);
      return;
    }
    setZeroPrompt(null);
    await perform(kind, q);
  }

  async function saveToCloud() {
    const q = await validQuote("guardar el presupuesto");
    if (!q) return;
    setCloudBusy(true);
    setNotice("");
    try {
      const response = await fetch(quoteId ? `/api/quotes/${quoteId}` : "/api/quotes", {
        method: quoteId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quote: q, customerId }),
      });
      const data = (await response.json().catch(() => null)) as {
        id?: string;
        error?: string;
      } | null;
      if (!response.ok) {
        setShareError(data?.error ?? "No pudimos guardar el presupuesto.");
        setTab("edit");
      } else if (!quoteId && data?.id) {
        markIssued(q);
        clearDraft(); // ya vive en la nube: se descarta el borrador local
        router.replace(`/crear?id=${data.id}`);
      } else {
        markIssued(q);
        setNotice("Guardado en tu cuenta.");
      }
    } catch {
      setShareError("No hay conexión. Revisá tu internet e intentá otra vez.");
    }
    setCloudBusy(false);
  }

  function fillCustomer(c: RecentCustomer) {
    for (const key of ["name", "company", "email", "phone", "address", "taxId"] as const) {
      setValue(`customer.${key}`, c[key], { shouldDirty: true, shouldValidate: true });
    }
  }
  function pickSaved(id: string) {
    const c = cloud?.customers.find((x) => x.id === id);
    if (!c) {
      setCustomerId(null);
      return;
    }
    setCustomerId(c.id);
    fillCustomer(c);
  }

  /** Vista previa del PDF con marca de agua; se abre en una pestaña para que funcione en el celular. */
  async function previewDesign() {
    const q = await validQuote("ver la vista previa");
    if (!q) return;
    const win = window.open("", "_blank");
    setPdfBusy(true);
    try {
      const { blob } = await requestQuotePdf(q, { preview: true });
      const url = URL.createObjectURL(blob);
      if (win) win.location.href = url;
      else window.location.assign(url);
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      win?.close();
      setShareError(
        err instanceof PdfRequestError ? err.message : "No pudimos generar la vista previa.",
      );
      setTab("edit");
    } finally {
      setPdfBusy(false);
    }
  }

  /** Nuevo presupuesto: conserva negocio, logo y condiciones; cambia número, cliente y conceptos. */
  function startNew() {
    if (quoteId) {
      router.push("/crear");
      return;
    }
    if (saveTimer.current) clearTimeout(saveTimer.current);
    const prev = getValues() as QuoteDraft;
    persistBusiness(prev);
    clearDraft();
    reset(newQuoteFrom(prev, taken));
    setDone(false);
    setZeroPrompt(null);
    setIssues([]);
    setShareError("");
    setNotice("");
    setCustomerId(null);
    setSavedLabel("");
    setTab("edit");
    setTimeout(() => document.getElementById("customer-name")?.focus(), 50);
  }

  /** Borra todo: borrador, negocio, logo y clientes recientes de este dispositivo. */
  function clearAll() {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    clearDraft();
    clearBusiness();
    reset(defaultQuote());
    setRecent([]);
    setBusinessOpen(true);
    setSavedLabel("");
    setDone(false);
    setIssues([]);
    setShareError("");
  }

  function importItems(incoming: (QuoteItemInput & { group: string })[]) {
    const now = (getValues("items") ?? []) as QuoteItemInput[];
    // Las filas en blanco no se conservan: lo importado ocupa su lugar.
    const merged = appendItems(
      now.filter((i) => !isBlankItem(i)),
      incoming,
    ).slice(0, MAX_ITEMS);
    setValue("items", merged, { shouldDirty: true, shouldValidate: false });
    setNotice(`Se agregaron ${incoming.length} concepto${incoming.length === 1 ? "" : "s"}.`);
    const first = merged.findIndex((i) => i.id === incoming[0]?.id);
    setFocusReq({ index: Math.max(0, first), col: "desc", nonce: Date.now() });
  }

  const designPanel = (
    <DesignSection
      templateId={values.templateId}
      accentColor={values.accentColor ?? ""}
      entitlements={entitlements}
      purchasesOpen={purchasesOpen}
      privateTemplates={privateTemplates}
      setValue={setValue}
      onPreview={previewDesign}
      previewBusy={pdfBusy}
    />
  );

  const tour = useTour({
    initial: cloud?.tour ?? null,
    authenticated: cloud?.tour !== undefined,
    autoWelcome: !!cloud?.autoTour && !quoteId,
  });
  /** Abre lo que haga falta para que el elemento de cada paso sea visible. */
  const prepareTourStep = useCallback((id: string) => {
    setTab("edit");
    if (id === "business") setBusinessOpen(true);
  }, []);

  const banner = "rounded-lg border px-4 py-3 text-sm";

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 border-b border-border/70 bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1500px] items-center justify-between gap-3 px-4 sm:px-6">
          <Logo />
          <div className="flex items-center gap-2">
            <p
              className={cn(
                "sr-only text-xs sm:not-sr-only",
                saveFailed ? "font-medium text-destructive" : "text-muted-foreground",
              )}
              role="status"
            >
              {savedLabel}
            </p>
            <HelpMenu
              inProgressStep={tour.saved?.status === "in_progress" ? tour.saved.step : null}
              onRestart={() => tour.startAt(0)}
              onResume={() => tour.startAt(tour.saved?.step ?? 0)}
            />
            <Link
              href={entitlements.authenticated ? "/dashboard" : "/ingresar?next=/crear"}
              className={buttonVariants({ variant: "ghost", size: "lg" })}
            >
              {entitlements.authenticated ? "Mi cuenta" : "Ingresar"}
            </Link>
          </div>
        </div>
        <div
          className="mx-auto flex max-w-[1500px] gap-1 px-4 pb-2 sm:px-6 lg:hidden"
          role="tablist"
          aria-label="Vista"
        >
          {(
            [
              ["edit", "Editar", Pencil],
              ["preview", "Vista previa", Eye],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              role="tab"
              type="button"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={cn(
                "flex h-10 flex-1 items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors",
                tab === id ? "bg-ink text-white" : "bg-muted text-muted-foreground",
              )}
            >
              <Icon className="size-4" /> {label}
            </button>
          ))}
        </div>
      </header>

      <ActionBar
        total={totals.total}
        currency={currency}
        count={values.items?.length ?? 0}
        authenticated={entitlements.authenticated}
        cloudFeatures={entitlements.cloudFeatures}
        quoteId={quoteId}
        readOnly={readOnly}
        busy={pdfBusy}
        cloudBusy={cloudBusy}
        nativeShare={nativeShare}
        downloadDisabled={designLocked || exhausted}
        usage={usage}
        onDownload={() => guarded("download")}
        onShare={() => guarded("share")}
        onWhatsapp={() => guarded("whatsapp")}
        onSave={saveToCloud}
        onNew={startNew}
        onClear={clearAll}
      />

      <main className="mx-auto grid w-full max-w-[1500px] flex-1 gap-6 px-4 py-5 sm:px-6 max-lg:pb-28 lg:grid-cols-[minmax(0,1fr)_minmax(360px,440px)] xl:grid-cols-[minmax(0,1fr)_minmax(400px,480px)]">
        <form
          noValidate
          onSubmit={(e) => e.preventDefault()}
          className={cn("min-w-0 space-y-4", tab === "preview" && "hidden lg:block lg:space-y-4")}
          aria-label="Editor de presupuesto"
        >
          {shareError && (
            <div
              role="alert"
              className={cn(banner, "border-destructive/30 bg-destructive/5 text-destructive")}
              data-testid="error-summary"
            >
              <p className="font-medium">{shareError}</p>
              {issues.length > 0 && !quoteIsValid && (
                <ul className="mt-1.5 space-y-0.5">
                  {issues.map((i) => (
                    <li key={`${i.path}-${i.message}`}>
                      <button
                        type="button"
                        className="text-left underline underline-offset-2"
                        onClick={() => focusPath(i.path)}
                      >
                        {i.message}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {cloud?.notFound && (
            <p
              role="alert"
              className={cn(banner, "border-destructive/30 bg-destructive/5 text-destructive")}
            >
              No encontramos ese presupuesto en tu cuenta. Podés armar uno nuevo acá.
            </p>
          )}
          {readOnly && (
            <p role="status" className={cn(banner, "border-border bg-white text-ink")}>
              Modo lectura: tu plan Pro no está vigente, así que no podés guardar cambios en este
              presupuesto. Igual podés descargarlo.{" "}
              <Link href="/dashboard/plan" className="font-medium underline underline-offset-4">
                Ver plan Pro
              </Link>
            </p>
          )}
          {restored && restoredShown && (
            <p
              className={cn(
                banner,
                "flex items-center gap-3 border-border bg-white py-2 text-xs text-muted-foreground",
              )}
            >
              <span className="min-w-0 flex-1">
                {entitlements.authenticated
                  ? "Retomamos el borrador que dejaste en este dispositivo. Podés seguir editándolo o empezar uno nuevo desde el menú ⋯."
                  : "Recuperamos el borrador que tenías guardado en este dispositivo."}
              </span>
              <button
                type="button"
                className="min-h-9 shrink-0 px-2 font-medium text-ink underline underline-offset-2"
                onClick={() => setRestoredShown(false)}
              >
                Entendido
              </button>
            </p>
          )}
          {zeroPrompt && (
            <div
              role="alertdialog"
              aria-label="Conceptos con precio cero"
              className={cn(
                banner,
                "flex flex-wrap items-center gap-3 border-amber-300 bg-amber-50 text-amber-900",
              )}
              data-testid="zero-prompt"
            >
              <TriangleAlert className="size-4 shrink-0" aria-hidden />
              <p className="min-w-0 flex-1">
                Hay {zeroIndexes.length} concepto{zeroIndexes.length === 1 ? "" : "s"} con precio 0.
                Puede ser correcto (por ejemplo, un ítem incluido), pero conviene revisarlo.
              </p>
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="h-10"
                onClick={() => {
                  setZeroPrompt(null);
                  setTab("edit");
                  setFocusReq({ index: zeroIndexes[0], col: "price", nonce: Date.now() });
                }}
              >
                Revisar
              </Button>
              <Button
                type="button"
                size="lg"
                className="h-10"
                onClick={() => guarded(zeroPrompt, true)}
              >
                Continuar igual
              </Button>
            </div>
          )}
          {done && (
            <div
              role="status"
              className={cn(
                banner,
                "flex flex-wrap items-center gap-3 border-emerald-200 bg-emerald-50 text-emerald-900",
              )}
              data-testid="done-banner"
            >
              <CheckCircle2 className="size-4 shrink-0" aria-hidden />
              <p className="min-w-0 flex-1">
                Presupuesto listo. ¿Hacés otro? Conservamos tu negocio, tu logo y tus condiciones.
              </p>
              <Button type="button" size="lg" className="h-10" onClick={startNew}>
                Crear otro presupuesto
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="lg"
                className="h-10"
                onClick={() => setDone(false)}
              >
                Seguir editando
              </Button>
            </div>
          )}
          {notice && (
            <p
              role="status"
              className={cn(banner, "border-border bg-white text-ink")}
              data-testid="notice"
            >
              {notice}
            </p>
          )}

          <BusinessCard
            register={register}
            errors={formState.errors}
            watch={watch}
            setValue={setValue}
            open={businessOpen}
            onOpenChange={setBusinessOpen}
          />

          <EssentialsCard
            register={register}
            errors={formState.errors}
            titlePlaceholder={suggestedTitle}
            saved={entitlements.cloudFeatures ? (cloud?.customers ?? []) : []}
            recent={recent}
            customerId={customerId}
            onPickSaved={pickSaved}
            onPickRecent={(i) => recent[i] && fillCustomer(recent[i])}
            moreOpen={customerMoreOpen}
            onMoreOpenChange={setCustomerMoreOpen}
          />

          <section
            className="rounded-xl border border-border bg-white p-4 sm:p-5"
            aria-labelledby="items-heading"
            data-testid="items-card"
          >
            <div className="mb-3 flex items-center gap-2">
              <h2 id="items-heading" className="font-display text-lg font-semibold text-ink">
                Conceptos
              </h2>
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                {values.items?.length ?? 0}
              </span>
              {zeroIndexes.length > 0 && (
                <span className="inline-flex items-center gap-1 text-xs text-amber-800">
                  <Layers className="hidden" aria-hidden />
                  {zeroIndexes.length} con precio 0
                </span>
              )}
            </div>
            <ItemsTable
              control={control}
              register={register}
              getValues={getValues}
              setValue={setValue}
              errors={formState.errors}
              amounts={amounts}
              currency={currency}
              onImport={() => setImportOpen(true)}
              focusRequest={focusReq}
            />
            <TotalsPanel
              control={control}
              register={register}
              errors={formState.errors}
              totals={totals}
              currency={currency}
              open={adjustOpen}
              onOpenChange={setAdjustOpen}
              summary={adjustSummary}
            />
          </section>

          {!isDesktop && designPanel}

          <DetailsCard
            register={register}
            errors={formState.errors}
            open={detailsOpen}
            onOpenChange={setDetailsOpen}
            summary={detailsSummary}
            numberHint={duplicateNumber ? "Ya usaste este número en otro presupuesto." : undefined}
          />

          {activePrivate && (
            <Collapsible
              id="custom-fields"
              title={`Datos de «${activePrivate.name}»`}
              open
              onOpenChange={() => {}}
            >
              <CustomFieldsSection
                template={activePrivate}
                values={values.customFieldValues ?? {}}
                setValue={setValue}
                disabled={readOnly}
              />
            </Collapsible>
          )}
        </form>

        <aside
          className={cn(
            "min-w-0 space-y-3 lg:sticky lg:top-[7.5rem] lg:max-h-[calc(100dvh-8.25rem)] lg:self-start lg:overflow-y-auto",
            tab === "edit" && "hidden lg:block",
          )}
          aria-label="Vista previa y diseño"
        >
          {isDesktop && designPanel}

          {!activePrivate && (
            <div
              className="flex gap-1 rounded-lg bg-muted p-1 text-xs font-medium"
              role="group"
              aria-label="Tipo de vista previa"
            >
              {(
                [
                  ["fast", "Vista rápida"],
                  ["pdf", "Páginas del PDF"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={previewMode === id}
                  onClick={() => setPreviewMode(id)}
                  className={cn(
                    "min-h-9 flex-1 rounded-md px-2",
                    previewMode === id ? "bg-white text-ink shadow-sm" : "text-muted-foreground",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {activePrivate || previewMode === "pdf" ? (
            <PdfPreview quote={deferred} />
          ) : (
            <FitToWidth>
              <QuotePreview
                quote={{
                  ...deferred,
                  accentColor: entitlements.allowCustomColor ? deferred.accentColor : "",
                }}
                totals={deferredTotals}
              />
            </FitToWidth>
          )}

          <div className="mx-auto max-w-[640px] space-y-2 pb-2 text-xs text-muted-foreground">
            <p>{usage}</p>
            {exhausted && (
              <p>
                <Link
                  href="/#precios"
                  className="font-medium text-ink underline underline-offset-4"
                >
                  Ver planes
                </Link>
              </p>
            )}
            {entitlements.authenticated && !entitlements.cloudFeatures && (
              <p>
                Con el plan Pro guardás tus presupuestos en la nube, gestionás clientes y seguís su
                estado.{" "}
                <Link
                  href="/dashboard/plan"
                  className="font-medium text-ink underline underline-offset-4"
                >
                  Ver plan Pro
                </Link>
              </p>
            )}
            {designLocked && (
              <p className="text-ink">
                El diseño elegido es premium: para descargarlo necesitás el Pack Premium. Podés ver
                la vista previa arriba.
              </p>
            )}
            <p>
              WhatsApp abre un mensaje con el resumen. El PDF no se adjunta solo: descargalo y
              adjuntalo en la conversación.
            </p>
          </div>
        </aside>
      </main>

      <TourWelcome open={tour.welcome} onStart={() => tour.startAt(0)} onSkip={tour.skip} />
      {tour.active !== null && (
        <TourOverlay
          step={tour.active}
          suspended={importOpen}
          extra={tour.active === TOUR_STEP_COUNT - 1 ? usage : undefined}
          prepare={prepareTourStep}
          onPrev={() => tour.goTo(Math.max(0, (tour.active ?? 0) - 1))}
          onNext={() => tour.goTo(Math.min(TOUR_STEP_COUNT - 1, (tour.active ?? 0) + 1))}
          onSkip={tour.skip}
          onPause={tour.pause}
          onFinish={tour.finish}
        />
      )}
      {tour.resume && (
        <TourResume
          step={tour.saved?.step ?? 0}
          onResume={() => tour.startAt(tour.saved?.step ?? 0)}
          onDismiss={tour.skip}
        />
      )}
      <ImportDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        existing={(values.items ?? []).filter((i) => !isBlankItem(i)).length}
        onImport={importItems}
      />
    </div>
  );
}
