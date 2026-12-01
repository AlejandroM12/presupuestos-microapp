import { describe, expect, it } from "vitest";
import { calculateTotals } from "./calculations";
import {
  appendItems,
  groupNames,
  groupRuns,
  moveItem,
  renameGroup,
  setItemGroup,
  usesGroups,
} from "./groups";
import {
  buildImportRows,
  parseImportText,
  rowHasError,
  swapAmbiguous,
  tokenize,
  validateImportRow,
} from "./import";
import { nextQuoteNumber } from "./numbering";
import { parseLocalizedNumber } from "./numbers";
import { quoteItemSchema } from "./schema";

const n = (s: string, max?: number) => parseLocalizedNumber(s, max);

describe("números es-AR", () => {
  it("acepta 1.250,50 y 1250.50 con el mismo resultado", () => {
    for (const t of ["1.250,50", "1250.50", "1,250.50", "$ 1.250,50", "1250,5"]) {
      const r = n(t);
      expect(r.ok && r.value, t).toBe(t === "1250,5" ? "1250.5" : "1250.50");
      expect(r.ok && r.ambiguous, t).toBe(false);
    }
    expect(n("1.250.000")).toMatchObject({ ok: true, value: "1250000" });
    expect(n("1,250,000")).toMatchObject({ ok: true, value: "1250000" });
  });

  it("detecta lo ambiguo (1.250 / 1,250) y propone ambas lecturas", () => {
    expect(n("1.250")).toMatchObject({ ok: true, ambiguous: true, value: "1250", alt: "1.250" });
    expect(n("1,250")).toMatchObject({ ok: true, ambiguous: true, value: "1.250", alt: "1250" });
    // Con ceros a la izquierda o más de 3 dígitos no hay duda: es decimal.
    expect(n("0,125")).toMatchObject({ value: "0.125", ambiguous: false });
    expect(n("0.125")).toMatchObject({ value: "0.125", ambiguous: false });
    expect(n("1234,567")).toMatchObject({ value: "1234.567", ambiguous: false });
    expect(n("12,5")).toMatchObject({ value: "12.5", ambiguous: false });
  });

  it("limita decimales redondeando (hasta tres en precios) y avisa", () => {
    expect(n("12,3456", 3)).toMatchObject({ ok: true, value: "12.346", rounded: true });
    expect(n("12,345", 3)).toMatchObject({ value: "12.345", rounded: false });
  });

  it("rechaza texto, formatos mezclados y vacíos", () => {
    for (const t of ["abc", "12a", "1.2.3,4", "1,2,3.4", "", "  ", "1..2", ","]) {
      expect(n(t).ok, t).toBe(false);
    }
  });
});

describe("conceptos: esquema y compatibilidad", () => {
  const base = {
    id: "a",
    description: "x",
    quantity: "1",
    unit: "u",
    unitPrice: "1",
    discountPercent: "0",
  };
  it("los conceptos sin grupo (presupuestos viejos) siguen siendo válidos", () => {
    const parsed = quoteItemSchema.parse(base);
    expect(parsed.group).toBe("");
  });
  it("acepta grupo y limita su longitud", () => {
    expect(quoteItemSchema.parse({ ...base, group: " Materiales " }).group).toBe("Materiales");
    expect(quoteItemSchema.safeParse({ ...base, group: "x".repeat(61) }).success).toBe(false);
  });
  it("conserva la precisión con tres decimales en el cálculo", () => {
    const t = calculateTotals({
      items: [{ ...base, quantity: "3", unitPrice: "12.345" }],
      globalDiscount: { type: "percent", value: "0" },
      surcharge: { type: "percent", value: "0" },
      taxes: [],
    });
    expect(t.lines[0].amount).toBe("37.04"); // 37,035 redondea half-up al final de la línea
  });
});

describe("grupos", () => {
  const it_ = (id: string, group = "") => ({ id, group });
  const amounts = ["10.00", "5.50", "2.25", "1.00"];

  it("calcula tramos con subtotales", () => {
    const runs = groupRuns([it_("a", "Mat"), it_("b", "Mat"), it_("c", "MO"), it_("d")], amounts);
    expect(runs.map((r) => [r.group, r.start, r.end, r.subtotal])).toEqual([
      ["Mat", 0, 2, "15.50"],
      ["MO", 2, 3, "2.25"],
      ["", 3, 4, "1.00"],
    ]);
  });

  it("sin grupos no se muestran encabezados", () => {
    expect(usesGroups([it_("a"), it_("b")])).toBe(false);
    expect(usesGroups([it_("a", "Mat")])).toBe(true);
    expect(groupNames([it_("a", "X"), it_("b", "Y"), it_("c", "X")])).toEqual(["X", "Y"]);
  });

  it("mover cruzando un borde adopta el grupo vecino y no fragmenta", () => {
    const items = [it_("a", "Mat"), it_("b", "Mat"), it_("c", "MO")];
    const moved = moveItem(items, 2, -1);
    expect(moved.map((i) => `${i.id}:${i.group}`)).toEqual(["a:Mat", "c:Mat", "b:Mat"]);
    expect(moveItem(items, 0, -1)).toBe(items);
  });

  it("asignar grupo lo ubica al final de ese tramo o al final si es nuevo", () => {
    const items = [it_("a", "Mat"), it_("b"), it_("c", "Mat")];
    expect(setItemGroup(items, 1, "Mat").map((i) => i.id)).toEqual(["a", "c", "b"]);
    expect(setItemGroup(items, 0, "Nuevo").map((i) => `${i.id}:${i.group}`)).toEqual([
      "b:",
      "c:Mat",
      "a:Nuevo",
    ]);
  });

  it("renombrar unifica tramos y agregar importados respeta los existentes", () => {
    const items = [it_("a", "X"), it_("b", "Y")];
    expect(renameGroup(items, "Y", "X").map((i) => i.id)).toEqual(["a", "b"]);
    const out = appendItems(items, [it_("n1", "X"), it_("n2", "Z"), it_("n3")]);
    expect(out.map((i) => i.id)).toEqual(["a", "n1", "b", "n2", "n3"]);
    expect(appendItems(items, [])).toEqual(items); // no se pierde nada
  });
});

describe("numeración", () => {
  it("incrementa conservando ceros y prefijos", () => {
    expect(nextQuoteNumber("0001")).toBe("0002");
    expect(nextQuoteNumber("0099")).toBe("0100");
    expect(nextQuoteNumber("9999")).toBe("10000");
    expect(nextQuoteNumber("A-009")).toBe("A-010");
    expect(nextQuoteNumber("2026/041-B")).toBe("2026/042-B");
  });
  it("no repite números usados y arranca en 0001", () => {
    expect(nextQuoteNumber("0001", ["0002", "0003"])).toBe("0004");
    expect(nextQuoteNumber(null)).toBe("0001");
    expect(nextQuoteNumber("ABC")).toBe("ABC-0002");
    expect(nextQuoteNumber("ABC", ["ABC-0002"])).toBe("ABC-0003");
  });
});

describe("importación: lectura de texto", () => {
  it("Excel / Google Sheets (tabulaciones) con encabezado y formatos argentinos", () => {
    const text =
      "Descripción\tCant.\tUnidad\tPrecio unitario\tTotal\nCable 2,5 mm²\t3\tRollo\t98.500,50\t295.501,50\nLlave térmica 20 A\t4\tUnidad\t14.800\t59.200";
    const p = parseImportText(text);
    expect(p.delimiter).toBe("\t");
    expect(p.header).toBe(true);
    expect(p.columns).toEqual(["description", "quantity", "unit", "unitPrice", "ignore"]);
    const rows = buildImportRows(p);
    expect(rows.map((r) => [r.description, r.quantity, r.unit, r.unitPrice])).toEqual([
      ["Cable 2,5 mm²", "3", "Rollo", "98500.50"],
      ["Llave térmica 20 A", "4", "Unidad", "14800"],
    ]);
    // 14.800 es ambiguo (14800 o 14,8): se pregunta en vez de adivinar en silencio.
    expect(rows[1].issues.some((i) => i.level === "ambiguous" && i.field === "unitPrice")).toBe(
      true,
    );
  });

  it("CSV con punto y coma, comillas, BOM y fin de línea de Windows", () => {
    const csv =
      '﻿grupo;descripcion;cantidad;precio\r\nMateriales;"Caja 5x10; embutir";18;950,125\r\nMano de obra;Tendido;3;95.000\r\n';
    const p = parseImportText(csv);
    expect(p.delimiter).toBe(";");
    const rows = buildImportRows(p);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      group: "Materiales",
      description: "Caja 5x10; embutir",
      quantity: "18",
      unitPrice: "950.125",
    });
    expect(rows[1].unitPrice).toBe("95000");
  });

  it("CSV con comas solo si hay columnas parejas; el decimal con coma no parte la línea", () => {
    expect(
      parseImportText("descripcion,cantidad,precio\nCable,2,1500\nTermica,1,9000").delimiter,
    ).toBe(",");
    const plain = parseImportText("Cable 2,5 mm\nLlave 20 A\nCaño 3/4");
    expect(plain.delimiter).toBe("line");
    expect(plain.rows.map((r) => r[0])).toEqual(["Cable 2,5 mm", "Llave 20 A", "Caño 3/4"]);
  });

  it("sin encabezado infiere descripción, cantidad y precio", () => {
    const p = parseImportText("Cable unipolar\t10\t1250,50\nTomacorriente\t4\t4100");
    expect(p.header).toBe(false);
    expect(p.columns).toEqual(["description", "quantity", "unitPrice"]);
    expect(buildImportRows(p).map((r) => r.unitPrice)).toEqual(["1250.50", "4100"]);
  });

  it("detecta una columna total (cantidad × precio) y la ignora", () => {
    const p = parseImportText("Cable\t2\t100\t200\nLlave\t3\t50\t150");
    expect(p.columns).toEqual(["description", "quantity", "unitPrice", "ignore"]);
  });

  it("texto libre: '10 x Cable $1.250,50' y líneas sin precio", () => {
    const rows = buildImportRows(parseImportText("10 x Cable 2,5 mm $1.250,50\nCinta aisladora"));
    expect(rows[0]).toMatchObject({
      description: "Cable 2,5 mm",
      quantity: "10",
      unitPrice: "1250.50",
    });
    expect(rows[1]).toMatchObject({
      description: "Cinta aisladora",
      quantity: "1",
      unitPrice: "0",
    });
    expect(rows[1].issues.some((i) => i.level === "warning")).toBe(true);
  });

  it("tokeniza comillas dobles escapadas y saltos de línea dentro de una celda", () => {
    expect(tokenize('a\t"b ""c""\nd"\te', "\t")).toEqual([["a", 'b "c"\nd', "e"]]);
  });

  it("texto vacío no produce filas", () => {
    expect(parseImportText("  \n ").rows).toEqual([]);
  });
});

describe("importación: validación y ambigüedad", () => {
  const raw = {
    id: "1",
    description: "Cable",
    quantity: "2",
    unit: "",
    unitPrice: "1.250",
    discountPercent: "",
    group: "",
  };

  it("marca ambiguo, permite elegir y recuerda la elección", () => {
    const row = validateImportRow(raw);
    expect(row.unitPrice).toBe("1250");
    expect(row.issues.map((i) => i.level)).toEqual(["ambiguous"]);
    const flipped = swapAmbiguous(row, "unitPrice");
    expect(flipped.unitPrice).toBe("1.250");
    expect(flipped.issues).toEqual([]); // ya resuelto: no vuelve a preguntar
    expect(swapAmbiguous(flipped, "unitPrice").unitPrice).toBe("1250");
  });

  it("señala errores y advierte precio cero sin bloquear", () => {
    expect(rowHasError(validateImportRow({ ...raw, description: " " }))).toBe(true);
    expect(rowHasError(validateImportRow({ ...raw, quantity: "0" }))).toBe(true);
    expect(rowHasError(validateImportRow({ ...raw, quantity: "abc" }))).toBe(true);
    expect(rowHasError(validateImportRow({ ...raw, unitPrice: "-5" }))).toBe(true);
    expect(rowHasError(validateImportRow({ ...raw, discountPercent: "120" }))).toBe(true);
    const zero = validateImportRow({ ...raw, unitPrice: "0" });
    expect(rowHasError(zero)).toBe(false);
    expect(zero.issues.map((i) => i.message)).toContain("Precio 0");
  });

  it("cada fila resultante cumple el esquema del concepto", () => {
    const row = validateImportRow({ ...raw, unitPrice: "950,125" });
    const ok = quoteItemSchema.safeParse({ ...row, unit: row.unit });
    expect(ok.success).toBe(true);
    expect(row.unit).toBe("Unidad");
  });
});

describe("filas en blanco", () => {
  const blank = {
    id: "b",
    description: " ",
    quantity: "1",
    unit: "Unidad",
    unitPrice: "0",
    discountPercent: "0",
  };
  const full = { ...blank, id: "f", description: "Cable", unitPrice: "100" };
  it("se descartan al exportar si hay al menos un concepto completo", async () => {
    const { withoutBlankItems, isBlankItem } = await import("./defaults");
    expect(isBlankItem(blank)).toBe(true);
    expect(isBlankItem({ ...blank, unitPrice: "5" })).toBe(false);
    expect(withoutBlankItems([full, blank]).map((i) => i.id)).toEqual(["f"]);
    // Con todo en blanco no se oculta el problema: se conserva para que el error aparezca.
    expect(withoutBlankItems([blank]).map((i) => i.id)).toEqual(["b"]);
  });
  it("un precio con formato argentino ya se suma en el total mientras se escribe", () => {
    const t = calculateTotals({
      items: [{ ...full, quantity: "2", unitPrice: "1.500,50" }],
      globalDiscount: { type: "percent", value: "0" },
      surcharge: { type: "percent", value: "0" },
      taxes: [],
    });
    expect(t.total).toBe("3001.00");
  });
});
