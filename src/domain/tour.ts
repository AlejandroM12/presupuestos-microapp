import { z } from "zod";

/** Guía interactiva del editor. Estado por cuenta: {status, step}; nulo = todavía no la vio. */
export const TOUR_STEP_COUNT = 6;

export const tourStateSchema = z
  .object({
    status: z.enum(["in_progress", "completed", "skipped"]),
    step: z
      .number()
      .int()
      .min(0)
      .max(TOUR_STEP_COUNT - 1),
  })
  .strict();
export type TourState = z.infer<typeof tourStateSchema>;

/** Lee lo guardado sin confiar en el formato (valores viejos o manipulados se ignoran). */
export function parseTourState(raw: unknown): TourState | null {
  const parsed = tourStateSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export interface TourStepContent {
  id: "business" | "customer" | "items" | "import" | "design" | "actions";
  /** Valor del atributo data-tour del elemento real que se resalta. */
  target: string;
  title: string;
  text: string;
}

export const TOUR_STEPS: TourStepContent[] = [
  {
    id: "business",
    target: "business",
    title: "Tu negocio",
    text: "Cargá el nombre de tu negocio, tu teléfono y tu logo. Se guardan para tus próximos presupuestos.",
  },
  {
    id: "customer",
    target: "customer",
    title: "Tu cliente",
    text: "Escribí el nombre del cliente y qué trabajo vas a hacer. Si dejás el título vacío, lo completamos por vos.",
  },
  {
    id: "items",
    target: "item-first",
    title: "Conceptos, cantidades y precios",
    text: "Sumá cada material o servicio con su cantidad y su precio. Con Enter pasás a la fila siguiente y el total se actualiza solo.",
  },
  {
    id: "import",
    target: "items-toolbar",
    title: "Importar y agrupar",
    text: "¿Tenés la lista en Excel? Pegala con «Importar lista». Con «Agrupar» separás materiales y mano de obra, cada uno con su subtotal.",
  },
  {
    id: "design",
    target: "design",
    title: "Diseño y vista previa",
    text: "Elegí el diseño y el color. Los diseños con candado son Premium: los podés ver, pero para descargarlos hace falta el Pack. La vista previa está al lado (en el celular, en la pestaña «Vista previa»).",
  },
  {
    id: "actions",
    target: "actions",
    title: "Descargá y compartí",
    text: "Cuando esté listo, descargá el PDF o mandalo por WhatsApp. Acá siempre ves el total.",
  },
];

// ---------------------------------------------------------------------------
// Posicionamiento del globo (puro, para poder probarlo)
// ---------------------------------------------------------------------------

export interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}
export type Placement = "bottom" | "top" | "right" | "left" | "corner";

export interface PlacementResult {
  placement: Placement;
  top: number;
  left: number;
}

const GAP = 12;
const MARGIN = 12;

/**
 * Elige dónde poner el globo: primero abajo, luego arriba, a la derecha y a la izquierda del
 * elemento; la primera opción que entra completa en la pantalla (descontando barras fijas).
 * Si ninguna entra (elemento muy grande), queda en una esquina sin tapar la parte superior.
 */
export function placeTooltip(
  target: Box,
  tip: { width: number; height: number },
  viewport: { width: number; height: number },
  insets: { top: number; bottom: number },
  order: Placement[] = ["bottom", "top", "right", "left"],
): PlacementResult {
  const minTop = insets.top + MARGIN;
  const maxBottom = viewport.height - insets.bottom - MARGIN;
  const clampLeft = (x: number) =>
    Math.max(MARGIN, Math.min(x, viewport.width - tip.width - MARGIN));
  const clampTop = (y: number) => Math.max(minTop, Math.min(y, maxBottom - tip.height));

  for (const placement of order) {
    if (placement === "bottom") {
      const top = target.top + target.height + GAP;
      if (top + tip.height <= maxBottom) {
        return { placement, top, left: clampLeft(target.left + target.width / 2 - tip.width / 2) };
      }
    } else if (placement === "top") {
      const top = target.top - GAP - tip.height;
      if (top >= minTop) {
        return { placement, top, left: clampLeft(target.left + target.width / 2 - tip.width / 2) };
      }
    } else if (placement === "right") {
      const left = target.left + target.width + GAP;
      if (left + tip.width <= viewport.width - MARGIN) {
        return { placement, left, top: clampTop(target.top + target.height / 2 - tip.height / 2) };
      }
    } else if (placement === "left") {
      const left = target.left - GAP - tip.width;
      if (left >= MARGIN) {
        return { placement, left, top: clampTop(target.top + target.height / 2 - tip.height / 2) };
      }
    }
  }
  return {
    placement: "corner",
    left: clampLeft(viewport.width - tip.width - MARGIN),
    top: clampTop(maxBottom - tip.height),
  };
}

/** Desplazamiento vertical necesario para que el elemento quede visible en la zona libre. */
export function scrollDelta(
  target: Pick<Box, "top" | "height">,
  viewportHeight: number,
  insets: { top: number; bottom: number },
): number {
  const available = viewportHeight - insets.top - insets.bottom;
  const visible =
    target.top >= insets.top && target.top + target.height <= viewportHeight - insets.bottom;
  if (visible) return 0;
  return target.height <= available
    ? target.top - insets.top - (available - target.height) / 2
    : target.top - insets.top;
}
