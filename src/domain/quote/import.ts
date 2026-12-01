import { newId } from "./defaults";
import { MAX_GROUP_NAME } from "./groups";
import { parseLocalizedNumber } from "./numbers";
import type { QuoteItemInput } from "./types";

/**
 * Importación de conceptos desde texto pegado, Excel / Google Sheets (portapapeles) y CSV.
 * Todo corre en el navegador: no usa IA ni servicios externos.
 */

export type ImportField =
  "description" | "quantity" | "unit" | "unitPrice" | "discountPercent" | "group" | "ignore";

export const FIELD_LABEL: Record<ImportField, string> = {
  description: "Descripción",
  quantity: "Cantidad",
  unit: "Unidad",
  unitPrice: "Precio unitario",
  discountPercent: "Descuento %",
  group: "Grupo",
  ignore: "Ignorar",
};

export type Delimiter = "\t" | ";" | "|" | "," | "line";

export interface ParsedText {
  rows: string[][];
  delimiter: Delimiter;
  /** La primera fila son títulos de columna (no se importa como concepto). */
  header: boolean;
  /** Campo asignado a cada columna. */
  columns: ImportField[];
  /** false cuando la asignación es una suposición que conviene revisar. */
  confident: boolean;
}

const MAX_PRICE_DECIMALS = 3;
const MAX_QTY_DECIMALS = 4;
const MAX_DESCRIPTION = 500;
const MAX_UNIT = 40;

// ---------------------------------------------------------------------------
// Lectura de texto delimitado (comillas estilo CSV, también las de Excel)
// ---------------------------------------------------------------------------

export function tokenize(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const pushCell = () => {
    row.push(cell);
    cell = "";
  };
  const pushRow = () => {
    pushCell();
    if (row.some((c) => c.trim() !== "")) rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === delimiter) pushCell();
    else if (ch === "\n") pushRow();
    else cell += ch;
  }
  pushRow();
  return rows;
}

function normalizeText(text: string): string {
  return text.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
}

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const HEADERS: Record<Exclude<ImportField, "ignore">, string[]> = {
  description: [
    "descripcion",
    "detalle",
    "concepto",
    "producto",
    "material",
    "materiales",
    "item",
    "articulo",
    "nombre",
    "trabajo",
    "tarea",
  ],
  quantity: ["cantidad", "cant", "qty", "cantidades"],
  unit: ["unidad", "un", "um", "u m", "medida", "unid"],
  unitPrice: [
    "precio",
    "precio unitario",
    "precio unit",
    "p unitario",
    "p unit",
    "unitario",
    "valor unitario",
    "valor",
    "costo",
    "costo unitario",
    "pu",
  ],
  discountPercent: ["descuento", "dto", "bonificacion", "bonif", "desc"],
  group: ["grupo", "rubro", "categoria", "seccion", "tipo", "capitulo"],
};
const TOTAL_HEADERS = ["total", "importe", "subtotal", "monto", "precio total"];

function headerField(cell: string): ImportField | null {
  const n = norm(cell);
  if (!n) return null;
  if (TOTAL_HEADERS.includes(n)) return "ignore";
  for (const [field, words] of Object.entries(HEADERS)) {
    if (words.includes(n)) return field as ImportField;
  }
  return null;
}

const isNumeric = (cell: string) => {
  const t = cell.trim();
  return t !== "" && parseLocalizedNumber(t).ok;
};

function modal(counts: number[]): { value: number; share: number } {
  const freq = new Map<number, number>();
  for (const c of counts) freq.set(c, (freq.get(c) ?? 0) + 1);
  let best = { value: 0, share: 0, n: 0 };
  for (const [value, n] of freq) if (n > best.n) best = { value, share: n / counts.length, n };
  return { value: best.value, share: best.share };
}

function detectDelimiter(text: string): { delimiter: Delimiter; rows: string[][] } {
  for (const d of ["\t", ";", "|", ","] as const) {
    if (!text.includes(d)) continue;
    const rows = tokenize(text, d);
    if (rows.length === 0) continue;
    const { value, share } = modal(rows.map((r) => r.length));
    if (value < 2 || share < 0.7) continue;
    if (d === ",") {
      // La coma también es el decimal argentino: solo se acepta como separador si hay 3+
      // columnas parejas o si la primera fila son títulos conocidos.
      const headerish = rows[0].filter((c) => headerField(c) !== null).length >= 2;
      if (value < 3 && !headerish) continue;
    }
    return { delimiter: d, rows };
  }
  return { delimiter: "line", rows: tokenize(text, "\u0000") };
}

// ---------------------------------------------------------------------------
// Detección de columnas
// ---------------------------------------------------------------------------

function inferColumns(
  rows: string[][],
  ncols: number,
): { columns: ImportField[]; confident: boolean } {
  const columns: ImportField[] = Array(ncols).fill("ignore");
  const stats = Array.from({ length: ncols }, (_, c) => {
    const cells = rows.map((r) => (r[c] ?? "").trim()).filter(Boolean);
    const numeric = cells.filter(isNumeric).length;
    const avgLen = cells.length ? cells.reduce((n, x) => n + x.length, 0) / cells.length : 0;
    return { c, numeric: cells.length ? numeric / cells.length : 0, avgLen, filled: cells.length };
  });
  const textCols = stats.filter((s) => s.numeric < 0.8 && s.filled > 0);
  const numCols = stats.filter((s) => s.numeric >= 0.8);
  let confident = true;

  const desc = [...textCols].sort((a, b) => b.avgLen - a.avgLen)[0];
  if (desc) columns[desc.c] = "description";
  else confident = false;
  const others = textCols.filter((s) => s !== desc);
  for (const s of others) {
    if (s.avgLen <= 12 && !columns.includes("unit")) columns[s.c] = "unit";
    else if (!columns.includes("group")) {
      columns[s.c] = "group";
      confident = false;
    }
  }

  if (numCols.length === 1) {
    columns[numCols[0].c] = "unitPrice";
    confident = false;
  } else if (numCols.length >= 2) {
    columns[numCols[0].c] = "quantity";
    columns[numCols[1].c] = "unitPrice";
    if (numCols[2]) {
      const q = numCols[0].c;
      const p = numCols[1].c;
      const t = numCols[2].c;
      let matches = 0;
      let inPct = 0;
      for (const r of rows) {
        const nq = parseLocalizedNumber(r[q] ?? "");
        const np = parseLocalizedNumber(r[p] ?? "");
        const nt = parseLocalizedNumber(r[t] ?? "");
        if (nq.ok && np.ok && nt.ok) {
          const total = Number(nq.value) * Number(np.value);
          if (Math.abs(total - Number(nt.value)) <= Math.max(0.011, total * 0.001)) matches++;
          if (Number(nt.value) >= 0 && Number(nt.value) <= 100) inPct++;
        }
      }
      if (matches / rows.length >= 0.7) columns[t] = "ignore";
      else if (inPct / rows.length >= 0.9) columns[t] = "discountPercent";
      else confident = false;
    }
    if (numCols.length > 3) confident = false;
  } else confident = false;
  return { columns, confident };
}

// ---------------------------------------------------------------------------
// Texto libre de una sola columna: "10 x Cable 2,5 mm $1.250,50"
// ---------------------------------------------------------------------------

function parseLine(line: string): string[] {
  let text = line.trim();
  let qty = "";
  let price = "";
  const lead = /^(\d+(?:[.,]\d+)?)\s*[x×]\s+(.*)$/i.exec(text);
  if (lead) {
    qty = lead[1];
    text = lead[2];
  }
  const tail = /^(.*?)\s*(?:[:\-–]\s*)?(?:\$|ars\s*)\s*(\d[\d.,]*)\s*$/i.exec(text);
  if (tail && tail[1]) {
    text = tail[1];
    price = tail[2];
  }
  const trail = /^(.*?)\s*[x×]\s*(\d+(?:[.,]\d+)?)$/i.exec(text);
  if (!qty && trail && trail[1]) {
    text = trail[1];
    qty = trail[2];
  }
  return [text.trim(), qty, price];
}

/** Lee el texto y propone delimitador, encabezado y columnas. */
export function parseImportText(input: string): ParsedText {
  const text = normalizeText(input).trim();
  if (!text) return { rows: [], delimiter: "line", header: false, columns: [], confident: true };
  const { delimiter, rows: raw } = detectDelimiter(text);

  if (delimiter === "line") {
    const rows = raw.map((r) => parseLine(r[0] ?? "")).filter((r) => r[0]);
    return {
      rows,
      delimiter,
      header: false,
      columns: ["description", "quantity", "unitPrice"],
      confident: true,
    };
  }

  const ncols = Math.max(...raw.map((r) => r.length));
  const first = raw[0];
  const recognized = first.map(headerField);
  const hits = recognized.filter((f) => f !== null).length;
  const header =
    hits >= 2 || (hits === 1 && !first.some(isNumeric) && raw.length > 1 && raw[1].some(isNumeric));

  if (header) {
    const columns: ImportField[] = Array.from(
      { length: ncols },
      (_, c) => recognized[c] ?? "ignore",
    );
    // Un título sin reconocer en la columna más larga suele ser la descripción.
    if (!columns.includes("description")) {
      const body = raw.slice(1);
      const longest = Array.from({ length: ncols }, (_, c) => ({
        c,
        len: body.reduce((n, r) => n + (r[c] ?? "").length, 0),
        numeric: body.filter((r) => isNumeric(r[c] ?? "")).length,
      }))
        .filter((s) => columns[s.c] === "ignore" && s.numeric < body.length / 2)
        .sort((a, b) => b.len - a.len)[0];
      if (longest) columns[longest.c] = "description";
    }
    return {
      rows: raw,
      delimiter,
      header: true,
      columns,
      confident: columns.includes("description"),
    };
  }
  const { columns, confident } = inferColumns(raw, ncols);
  return { rows: raw, delimiter, header: false, columns, confident };
}

// ---------------------------------------------------------------------------
// Filas de importación (vista previa editable)
// ---------------------------------------------------------------------------

export type IssueField = Exclude<ImportField, "ignore">;
export interface ImportIssue {
  field: IssueField;
  level: "error" | "warning" | "ambiguous";
  message: string;
}

export interface ImportRow {
  id: string;
  description: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  discountPercent: string;
  group: string;
  issues: ImportIssue[];
  /** Otra lectura posible de un número ambiguo (1.250 → 1250 o 1,25). */
  alts: { quantity?: string; unitPrice?: string };
  /** Valores que la persona ya resolvió: no se vuelven a marcar como ambiguos. */
  resolved: { quantity?: string; unitPrice?: string };
}

const cell = (row: string[], columns: ImportField[], field: ImportField) => {
  const i = columns.indexOf(field);
  return i === -1 ? "" : (row[i] ?? "").trim();
};

/** Interpreta y valida una fila a partir de sus textos. Sirve tanto al crear como al editar. */
export function validateImportRow(raw: {
  id: string;
  description: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  discountPercent: string;
  group: string;
  resolved?: ImportRow["resolved"];
  alts?: ImportRow["alts"];
}): ImportRow {
  const issues: ImportIssue[] = [];
  const resolved = raw.resolved ?? {};
  const alts: ImportRow["alts"] = { ...(raw.alts ?? {}) };
  const add = (field: IssueField, level: ImportIssue["level"], message: string) =>
    issues.push({ field, level, message });

  const description = raw.description.trim();
  if (!description) add("description", "error", "Falta la descripción");
  else if (description.length > MAX_DESCRIPTION)
    add("description", "error", `Máximo ${MAX_DESCRIPTION} caracteres`);

  const number = (
    field: "quantity" | "unitPrice" | "discountPercent",
    text: string,
    empty: string,
    max: number,
  ): string => {
    const t = text.trim();
    if (t === "") return empty;
    if (field !== "discountPercent" && resolved[field] === t) return t;
    const p = parseLocalizedNumber(t, max);
    if (!p.ok) {
      add(field, "error", p.reason === "No es un número" ? "No es un número" : p.reason);
      return t;
    }
    if (p.ambiguous && field !== "discountPercent") {
      alts[field] = p.alt;
      add(
        field,
        "ambiguous",
        `«${t}» puede ser ${p.value.replace(".", ",")} o ${p.alt.replace(".", ",")}`,
      );
    }
    if (p.rounded) add(field, "warning", `Se redondeó a ${max} decimales`);
    return p.value;
  };

  const quantity = number("quantity", raw.quantity, "1", MAX_QTY_DECIMALS);
  if (
    !issues.some((i) => i.field === "quantity" && i.level === "error") &&
    !(Number(quantity) > 0)
  ) {
    add("quantity", "error", "La cantidad debe ser mayor a 0");
  }
  const unitPrice = number("unitPrice", raw.unitPrice, "0", MAX_PRICE_DECIMALS);
  if (raw.unitPrice.trim() === "") add("unitPrice", "warning", "Sin precio: queda en 0");
  else if (!issues.some((i) => i.field === "unitPrice" && i.level === "error")) {
    if (Number(unitPrice) < 0) add("unitPrice", "error", "El precio no puede ser negativo");
    else if (Number(unitPrice) === 0) add("unitPrice", "warning", "Precio 0");
  }
  const discountPercent = number("discountPercent", raw.discountPercent, "0", MAX_QTY_DECIMALS);
  if (!issues.some((i) => i.field === "discountPercent" && i.level === "error")) {
    const d = Number(discountPercent);
    if (d < 0 || d > 100) add("discountPercent", "error", "Debe estar entre 0 y 100");
  }

  let unit = raw.unit.trim() || "Unidad";
  if (unit.length > MAX_UNIT) {
    add("unit", "error", `Máximo ${MAX_UNIT} caracteres`);
    unit = unit.slice(0, MAX_UNIT);
  }
  let group = raw.group.trim();
  if (group.length > MAX_GROUP_NAME) {
    add("group", "warning", `Se recortó a ${MAX_GROUP_NAME} caracteres`);
    group = group.slice(0, MAX_GROUP_NAME);
  }

  return {
    id: raw.id,
    description,
    quantity,
    unit,
    unitPrice,
    discountPercent,
    group,
    issues,
    alts,
    resolved,
  };
}

/** Convierte la tabla leída en filas validadas según la asignación de columnas. */
export function buildImportRows(
  parsed: ParsedText,
  columns: ImportField[] = parsed.columns,
): ImportRow[] {
  const data = parsed.header ? parsed.rows.slice(1) : parsed.rows;
  return data
    .filter((r) => r.some((c) => c.trim() !== ""))
    .map((r) =>
      validateImportRow({
        id: newId(),
        description: cell(r, columns, "description"),
        quantity: cell(r, columns, "quantity"),
        unit: cell(r, columns, "unit"),
        unitPrice: cell(r, columns, "unitPrice"),
        discountPercent: cell(r, columns, "discountPercent"),
        group: cell(r, columns, "group"),
      }),
    );
}

/** Cambia a la otra lectura de un número ambiguo (y recuerda la elección). */
export function swapAmbiguous(row: ImportRow, field: "quantity" | "unitPrice"): ImportRow {
  const alt = row.alts[field];
  if (alt === undefined) return row;
  return validateImportRow({
    ...row,
    [field]: alt,
    alts: { ...row.alts, [field]: row[field] },
    resolved: { ...row.resolved, [field]: alt },
  });
}

export const rowHasError = (row: ImportRow) => row.issues.some((i) => i.level === "error");

export function toQuoteItems(rows: ImportRow[]): (QuoteItemInput & { group: string })[] {
  return rows.map((r) => ({
    id: newId(),
    description: r.description,
    // Se guardan con coma decimal, como los escribe la gente en Argentina (el esquema acepta ambas).
    quantity: r.quantity.replace(".", ","),
    unit: r.unit,
    unitPrice: r.unitPrice.replace(".", ","),
    discountPercent: r.discountPercent.replace(".", ","),
    group: r.group,
  }));
}

/** Lee un archivo CSV/TXT (UTF-8 o, si falla, Windows-1252, habitual en Excel en español). */
export async function readTextFile(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder("windows-1252").decode(buffer);
  }
}
