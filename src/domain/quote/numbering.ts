const MAX_LEN = 30;

/**
 * Siguiente número de presupuesto a partir del último usado: suma 1 al último tramo numérico
 * conservando ceros y prefijos ("0009" → "0010", "A-099" → "A-100"). Nunca devuelve un número
 * ya usado ("taken"), por lo que no genera duplicados; no cambia ningún número existente.
 */
export function nextQuoteNumber(
  last: string | null | undefined,
  taken: Iterable<string> = [],
): string {
  const used = new Set([...taken].map((n) => n.trim()));
  const base = (last ?? "").trim();
  const match = /^(.*?)(\d+)(\D*)$/.exec(base);
  let candidate = match ? bump(match) : base ? `${base.slice(0, MAX_LEN - 5)}-0002` : "0001";
  for (let i = 0; i < 10_000 && used.has(candidate); i++) {
    const m = /^(.*?)(\d+)(\D*)$/.exec(candidate);
    candidate = m ? bump(m) : `${candidate.slice(0, MAX_LEN - 5)}-0002`;
  }
  return candidate;
}

function bump(m: RegExpExecArray): string {
  const [, prefix, digits, suffix] = m;
  const next = increment(digits);
  const out = `${prefix}${next}${suffix}`;
  return out.length <= MAX_LEN ? out : `${prefix}${next}`.slice(-MAX_LEN);
}

/** Suma 1 a una cadena de dígitos conservando los ceros a la izquierda. */
function increment(digits: string): string {
  const out = digits.split("");
  for (let i = out.length - 1; i >= 0; i--) {
    if (out[i] === "9") out[i] = "0";
    else {
      out[i] = String(Number(out[i]) + 1);
      return out.join("");
    }
  }
  return `1${out.join("")}`;
}
