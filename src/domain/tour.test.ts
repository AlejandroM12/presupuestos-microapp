import { describe, expect, it } from "vitest";
import { TOUR_STEPS, TOUR_STEP_COUNT, parseTourState, placeTooltip, scrollDelta } from "./tour";

describe("estado de la guía", () => {
  it("acepta solo estados válidos y descarta el resto", () => {
    expect(parseTourState({ status: "in_progress", step: 2 })).toEqual({
      status: "in_progress",
      step: 2,
    });
    expect(parseTourState({ status: "completed", step: 5 })).toEqual({
      status: "completed",
      step: 5,
    });
    for (const bad of [
      null,
      undefined,
      {},
      { status: "x", step: 0 },
      { status: "skipped", step: 6 },
      { status: "skipped", step: -1 },
      { status: "skipped", step: 1.5 },
      { status: "skipped", step: 0, extra: 1 },
      "skipped",
    ]) {
      expect(parseTourState(bad), JSON.stringify(bad)).toBeNull();
    }
  });
});

describe("pasos", () => {
  it("son 6, con destinos únicos y textos breves", () => {
    expect(TOUR_STEPS).toHaveLength(TOUR_STEP_COUNT);
    expect(new Set(TOUR_STEPS.map((s) => s.id)).size).toBe(6);
    expect(new Set(TOUR_STEPS.map((s) => s.target)).size).toBe(6);
    for (const s of TOUR_STEPS) expect(s.text.length).toBeLessThan(260);
  });
});

describe("posicionamiento del globo", () => {
  const vp = { width: 1440, height: 900 };
  const insets = { top: 136, bottom: 16 };
  const tip = { width: 344, height: 220 };

  it("prefiere abajo si entra y queda dentro de la pantalla", () => {
    const r = placeTooltip({ top: 200, left: 100, width: 400, height: 100 }, tip, vp, insets);
    expect(r.placement).toBe("bottom");
    expect(r.top).toBeGreaterThan(300);
    expect(r.left).toBeGreaterThanOrEqual(12);
  });

  it("si abajo no entra, usa arriba; si tampoco, a un costado", () => {
    expect(
      placeTooltip({ top: 700, left: 500, width: 300, height: 100 }, tip, vp, insets).placement,
    ).toBe("top");
    const side = placeTooltip({ top: 150, left: 100, width: 400, height: 740 }, tip, vp, insets);
    expect(side.placement).toBe("right");
    expect(side.top).toBeGreaterThanOrEqual(insets.top);
  });

  it("nunca se sale de la pantalla (incluso con el elemento pegado al borde)", () => {
    for (const target of [
      { top: 150, left: 0, width: 50, height: 30 },
      { top: 150, left: 1400, width: 40, height: 30 },
      { top: 800, left: 700, width: 600, height: 90 },
      { top: 140, left: 12, width: 1400, height: 760 },
    ]) {
      const r = placeTooltip(target, tip, vp, insets);
      expect(r.left).toBeGreaterThanOrEqual(12);
      expect(r.left + tip.width).toBeLessThanOrEqual(vp.width - 12);
      expect(r.top).toBeGreaterThanOrEqual(insets.top);
      expect(r.top + tip.height).toBeLessThanOrEqual(vp.height - insets.bottom);
    }
  });

  it("respeta el orden preferido (panel de diseño a la derecha → globo a la izquierda)", () => {
    const r = placeTooltip({ top: 160, left: 1000, width: 420, height: 180 }, tip, vp, insets, [
      "left",
      "bottom",
      "top",
      "right",
    ]);
    expect(r.placement).toBe("left");
  });
});

describe("desplazamiento", () => {
  const insets = { top: 136, bottom: 16 };
  it("no mueve nada si el elemento ya se ve", () => {
    expect(scrollDelta({ top: 300, height: 100 }, 900, insets)).toBe(0);
  });
  it("centra un elemento que entra y alinea arriba uno más alto que la zona libre", () => {
    expect(scrollDelta({ top: 1200, height: 100 }, 900, insets)).toBe(740);
    expect(scrollDelta({ top: 1200, height: 2000 }, 900, insets)).toBe(1200 - 136);
    expect(scrollDelta({ top: -400, height: 100 }, 900, insets)).toBeLessThan(0);
  });
});
