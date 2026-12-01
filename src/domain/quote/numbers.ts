import { D } from "./decimal";

/**
 * Lectura de números escritos "a la argentina" (1.250,50) o "a la inglesa" (1,250.50 / 1250.50).
 * El resultado siempre es un decimal canónico con punto ("1250.50"), que es lo que acepta el
 * esquema del presupuesto. Los casos que admiten dos lecturas (1.250 / 1,250) se devuelven con
 * una interpretación por defecto y la alternativa, para que la interfaz pregunte en vez de
 * adivinar en silencio.
 */
export type NumberParse =
  | { ok: true; value: string; ambiguous: false; rounded: boolean }
  | { ok: true; value: string; ambiguous: true; alt: string; rounded: boolean }
  | { ok: false; reason: string };

const GROUP = /^\d{1,3}$/;

function stripGroups(int: string, sep: string): string | null {
  const parts = int.split(sep);
  if (!GROUP.test(parts[0])) return null;
  if (!parts.slice(1).every((p) => /^\d{3}$/.test(p))) return null;
  return parts.join("");
}

function limitDecimals(value: string, max: number): { value: string; rounded: boolean } {
  const [, dec = ""] = value.split(".");
  if (dec.length <= max) return { value, rounded: false };
  return { value: new D(value).toDecimalPlaces(max, D.ROUND_HALF_UP).toFixed(), rounded: true };
}

export function parseLocalizedNumber(raw: string, maxDecimals = 4): NumberParse {
  let s = raw
    .replace(/[\s  ]/g, "")
    .replace(/^(ars|usd|us\$|\$)/i, "")
    .replace(/^\+/, "");
  if (s === "") return { ok: false, reason: "Está vacío" };
  const negative = s.startsWith("-");
  if (negative) s = s.slice(1);
  if (!/^[\d.,]+$/.test(s)) return { ok: false, reason: "No es un número" };
  const sign = negative ? "-" : "";

  const dots = (s.match(/\./g) ?? []).length;
  const commas = (s.match(/,/g) ?? []).length;
  const finish = (v: string, alt?: string): NumberParse => {
    const main = limitDecimals(v, maxDecimals);
    if (alt === undefined) {
      return { ok: true, value: sign + main.value, ambiguous: false, rounded: main.rounded };
    }
    return {
      ok: true,
      value: sign + main.value,
      ambiguous: true,
      alt: sign + limitDecimals(alt, maxDecimals).value,
      rounded: main.rounded,
    };
  };

  if (dots === 0 && commas === 0) return finish(s);

  if (dots > 0 && commas > 0) {
    // El último separador es el decimal; el otro agrupa miles.
    const decSep = s.lastIndexOf(".") > s.lastIndexOf(",") ? "." : ",";
    const thSep = decSep === "." ? "," : ".";
    const at = s.lastIndexOf(decSep);
    const int = stripGroups(s.slice(0, at), thSep);
    const dec = s.slice(at + 1);
    if (int === null || !/^\d+$/.test(dec) || s.split(decSep).length !== 2) {
      return { ok: false, reason: "Formato de número no reconocido" };
    }
    return finish(`${int}.${dec}`);
  }

  const sep = dots > 0 ? "." : ",";
  const count = dots > 0 ? dots : commas;
  if (count > 1) {
    // Varias veces el mismo separador: solo puede ser agrupación de miles (1.250.000).
    const int = stripGroups(s, sep);
    if (int === null) return { ok: false, reason: "Formato de número no reconocido" };
    return finish(int);
  }

  const [int, dec] = s.split(sep);
  if (int === "" || dec === "") return { ok: false, reason: "Formato de número no reconocido" };
  if (dec.length === 3 && GROUP.test(int) && !int.startsWith("0")) {
    // 1.250 / 1,250: puede ser mil doscientos cincuenta o uno con 250 milésimas.
    const asThousands = `${int}${dec}`;
    const asDecimal = `${int}.${dec}`;
    // En es-AR el punto agrupa miles y la coma es decimal.
    return sep === "." ? finish(asThousands, asDecimal) : finish(asDecimal, asThousands);
  }
  return finish(`${int}.${dec}`);
}

/** Texto canónico mostrado al editar: sin separador de miles, con coma decimal (es-AR). */
export function toEditableNumber(canonical: string): string {
  return canonical.replace(".", ",");
}
