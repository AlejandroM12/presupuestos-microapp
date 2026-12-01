"use client";

import { useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { ArrowLeft, FileUp, TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  FIELD_LABEL,
  buildImportRows,
  parseImportText,
  readTextFile,
  rowHasError,
  swapAmbiguous,
  toQuoteItems,
  validateImportRow,
  type ImportField,
  type ImportRow,
  type ParsedText,
} from "@/domain/quote/import";
import { MAX_ITEMS } from "@/domain/quote/schema";
import type { QuoteItemInput } from "@/domain/quote/types";
import { cn } from "@/lib/utils";

const FIELD_OPTIONS = Object.keys(FIELD_LABEL) as ImportField[];
const MAX_FILE_BYTES = 2 * 1024 * 1024;

/** Campo que se confirma al salir (o con Enter): así no se pisa lo que se está escribiendo. */
function CellInput({
  value,
  onCommit,
  ...rest
}: Omit<ComponentProps<"input">, "value" | "onChange" | "defaultValue"> & {
  value: string;
  onCommit: (value: string) => void;
}) {
  return (
    <input
      key={value}
      defaultValue={value}
      {...rest}
      onBlur={(e) => e.target.value !== value && onCommit(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
    />
  );
}

const cellCls =
  "block h-10 w-full rounded-md border border-input bg-white px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 aria-invalid:border-destructive";

/**
 * Importación masiva: texto pegado, Excel / Google Sheets (portapapeles), CSV y listados
 * separados por tabulaciones o punto y coma. Se revisa en una vista previa editable antes de
 * agregar nada, y los conceptos nuevos se suman a los existentes.
 */
export function ImportDialog({
  open,
  onClose,
  existing,
  onImport,
}: {
  open: boolean;
  onClose: () => void;
  /** Cantidad de conceptos actuales (para respetar el máximo). */
  existing: number;
  onImport: (items: (QuoteItemInput & { group: string })[]) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState("");
  const [parsed, setParsed] = useState<ParsedText | null>(null);
  const [columns, setColumns] = useState<ImportField[]>([]);
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [fileError, setFileError] = useState("");

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  function reset() {
    setText("");
    setParsed(null);
    setColumns([]);
    setRows([]);
    setFileError("");
  }
  function close() {
    reset();
    onClose();
  }

  function analyze(source: string) {
    const p = parseImportText(source);
    setParsed(p);
    setColumns(p.columns);
    setRows(buildImportRows(p, p.columns));
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setFileError("");
    if (file.size > MAX_FILE_BYTES) {
      setFileError("El archivo es demasiado grande (máximo 2 MB).");
      return;
    }
    try {
      const content = await readTextFile(file);
      setText(content);
      analyze(content);
    } catch {
      setFileError("No pudimos leer el archivo. Probá guardarlo como CSV (UTF-8).");
    }
  }

  function remap(index: number, field: ImportField) {
    if (!parsed) return;
    const next = columns.slice();
    // Un campo solo puede asignarse a una columna.
    if (field !== "ignore")
      next.forEach((f, i) => f === field && i !== index && (next[i] = "ignore"));
    next[index] = field;
    setColumns(next);
    setRows(buildImportRows(parsed, next));
  }
  function toggleHeader(header: boolean) {
    if (!parsed) return;
    const p = { ...parsed, header };
    setParsed(p);
    setRows(buildImportRows(p, columns));
  }

  const room = Math.max(0, MAX_ITEMS - existing);
  const accepted = rows.slice(0, room);
  const hidden = rows.length - accepted.length;
  const errorCount = accepted.filter(rowHasError).length;
  const ambiguousRows = accepted.filter((r) => r.issues.some((i) => i.level === "ambiguous"));
  const warnCount = accepted.filter((r) => r.issues.some((i) => i.level === "warning")).length;
  const ncols = useMemo(
    () => (parsed ? Math.max(0, ...parsed.rows.map((r) => r.length)) : 0),
    [parsed],
  );

  function update(id: string, patch: Partial<ImportRow>) {
    setRows((prev) => prev.map((r) => (r.id === id ? validateImportRow({ ...r, ...patch }) : r)));
  }
  function resolveAll(kind: "thousands" | "decimal") {
    setRows((prev) =>
      prev.map((r) => {
        let row = r;
        for (const field of ["quantity", "unitPrice"] as const) {
          const amb = row.issues.find((i) => i.field === field && i.level === "ambiguous");
          if (!amb || row.alts[field] === undefined) continue;
          const value = row[field];
          // El valor actual es "miles" cuando no tiene punto decimal; la alternativa es la otra lectura.
          const isThousands = !value.includes(".");
          if ((kind === "thousands") !== isThousands) row = swapAmbiguous(row, field);
          else
            row = validateImportRow({ ...row, resolved: { ...row.resolved, [field]: row[field] } });
        }
        return row;
      }),
    );
  }

  function confirm() {
    onImport(toQuoteItems(accepted));
    close();
  }

  return (
    <dialog
      ref={ref}
      onClose={() => open && close()}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      aria-labelledby="import-title"
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-background p-0 text-foreground backdrop:bg-black/40 sm:m-auto sm:h-auto sm:max-h-[90dvh] sm:w-[min(1100px,96vw)] sm:rounded-xl"
    >
      <div className="flex h-dvh flex-col sm:h-auto sm:max-h-[90dvh]">
        <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-6">
          <h2 id="import-title" className="font-display text-lg font-semibold text-ink">
            Importar conceptos
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="icon-lg"
            className="size-11"
            aria-label="Cerrar"
            onClick={close}
          >
            <X />
          </Button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
          {!parsed ? (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Pegá filas desde Excel o Google Sheets, un listado de texto, o elegí un archivo CSV.
                Vas a poder revisar todo antes de agregarlo; lo que ya cargaste no se pierde.
              </p>
              <label htmlFor="import-text" className="block text-xs font-medium text-ink">
                Pegá tu lista acá
              </label>
              <textarea
                id="import-text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                onPaste={(e) => {
                  const pasted = e.clipboardData.getData("text/plain");
                  if (/[\n\t]/.test(pasted.trim())) {
                    e.preventDefault();
                    setText(pasted);
                    analyze(pasted);
                  }
                }}
                rows={9}
                placeholder={
                  "Descripción\tCantidad\tUnidad\tPrecio\nCable 2,5 mm²\t3\tRollo\t98.500,50\nLlave térmica 20 A\t4\tUnidad\t14.800"
                }
                className="block w-full rounded-lg border border-input bg-white p-3 font-mono text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
              />
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  size="lg"
                  className="h-10 px-4"
                  disabled={!text.trim()}
                  onClick={() => analyze(text)}
                >
                  Revisar lista
                </Button>
                <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-border px-3 text-sm font-medium hover:bg-muted">
                  <FileUp className="size-4" aria-hidden />
                  Elegir archivo CSV
                  <input
                    type="file"
                    accept=".csv,.tsv,.txt,text/csv,text/plain"
                    className="sr-only"
                    aria-label="Archivo CSV"
                    onChange={(e) => {
                      void onFile(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>
              {fileError && (
                <p role="alert" className="text-sm text-destructive">
                  {fileError}
                </p>
              )}
              <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                <li>Columnas separadas por tabulación (Excel), punto y coma o coma.</li>
                <li>Aceptamos 1.250,50 y 1250.50. Los precios admiten hasta tres decimales.</li>
                <li>También podés pegar renglones sueltos: «10 x Cable 2,5 mm $1.250,50».</li>
              </ul>
            </div>
          ) : (
            <div className="space-y-4">
              {rows.length === 0 ? (
                <p role="status" className="rounded-lg border border-border bg-white p-4 text-sm">
                  No encontramos filas para importar. Revisá el texto o volvé a pegarlo.
                </p>
              ) : (
                <>
                  <div className="rounded-lg border border-border bg-white p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-medium text-ink">
                        ¿Qué es cada columna?{" "}
                        {!parsed.confident && (
                          <span className="font-normal text-amber-800">
                            Revisá la asignación automática.
                          </span>
                        )}
                      </p>
                      {parsed.delimiter !== "line" && (
                        <label className="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            className="size-4 accent-[var(--brand)]"
                            checked={parsed.header}
                            onChange={(e) => toggleHeader(e.target.checked)}
                          />
                          La primera fila son títulos
                        </label>
                      )}
                    </div>
                    <div
                      className="mt-2 grid gap-2 sm:[grid-template-columns:repeat(var(--n),minmax(0,1fr))]"
                      style={{ "--n": Math.min(ncols, 6) } as React.CSSProperties}
                    >
                      {Array.from({ length: Math.min(ncols, 6) }, (_, i) => (
                        <div key={i}>
                          <label
                            htmlFor={`col-${i}`}
                            className="mb-1 block truncate text-xs text-muted-foreground"
                          >
                            Columna {i + 1}
                            {parsed.header ? `: ${parsed.rows[0]?.[i] ?? ""}` : ""}
                          </label>
                          <select
                            id={`col-${i}`}
                            value={columns[i] ?? "ignore"}
                            onChange={(e) => remap(i, e.target.value as ImportField)}
                            className={cellCls}
                          >
                            {FIELD_OPTIONS.map((f) => (
                              <option key={f} value={f}>
                                {FIELD_LABEL[f]}
                              </option>
                            ))}
                          </select>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div
                    role="status"
                    className="flex flex-wrap gap-x-4 gap-y-1 text-sm"
                    data-testid="import-summary"
                  >
                    <span className="font-medium text-ink">
                      {accepted.length - errorCount} listo
                      {accepted.length - errorCount === 1 ? "" : "s"}
                    </span>
                    {errorCount > 0 && (
                      <span className="text-destructive">{errorCount} con errores</span>
                    )}
                    {ambiguousRows.length > 0 && (
                      <span className="text-amber-800">
                        {ambiguousRows.length} con valores ambiguos
                      </span>
                    )}
                    {warnCount > 0 && (
                      <span className="text-amber-800">{warnCount} con avisos</span>
                    )}
                    {hidden > 0 && (
                      <span className="text-destructive">
                        {hidden} no entran: el máximo es {MAX_ITEMS} conceptos.
                      </span>
                    )}
                  </div>

                  {ambiguousRows.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                      <TriangleAlert className="size-4 shrink-0" aria-hidden />
                      <span className="min-w-0 basis-full sm:basis-0 sm:flex-1">
                        Hay números como 1.250 que pueden leerse de dos formas. Usamos la más
                        probable (en Argentina el punto separa miles). Podés cambiarla fila por fila
                        o todas juntas.
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="lg"
                        className="h-9"
                        onClick={() => resolveAll("thousands")}
                      >
                        Todos como miles
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="lg"
                        className="h-9"
                        onClick={() => resolveAll("decimal")}
                      >
                        Todos como decimales
                      </Button>
                    </div>
                  )}

                  <ul className="space-y-2" data-testid="import-rows">
                    {accepted.map((r, i) => {
                      const err = (f: string) =>
                        r.issues.some((x) => x.field === f && x.level === "error");
                      const bad = rowHasError(r);
                      return (
                        <li
                          key={r.id}
                          data-testid="import-row"
                          className={cn(
                            "grid grid-cols-12 gap-1.5 rounded-lg border bg-white p-2 lg:items-center",
                            bad
                              ? "border-destructive/50"
                              : r.issues.length
                                ? "border-amber-300"
                                : "border-border",
                          )}
                        >
                          <span className="col-span-12 text-xs text-muted-foreground lg:hidden">
                            Fila {i + 1}
                          </span>
                          <CellInput
                            aria-label={`Descripción de la fila ${i + 1}`}
                            aria-invalid={err("description") || undefined}
                            value={r.description}
                            onCommit={(v) => update(r.id, { description: v })}
                            className={cn(cellCls, "col-span-12 lg:col-span-4")}
                          />
                          <CellInput
                            aria-label={`Cantidad de la fila ${i + 1}`}
                            aria-invalid={err("quantity") || undefined}
                            inputMode="decimal"
                            value={r.quantity.replace(".", ",")}
                            onCommit={(v) =>
                              update(r.id, {
                                quantity: v,
                                resolved: { ...r.resolved, quantity: undefined },
                              })
                            }
                            className={cn(cellCls, "col-span-3 lg:col-span-1 lg:text-right")}
                          />
                          <CellInput
                            aria-label={`Unidad de la fila ${i + 1}`}
                            value={r.unit}
                            onCommit={(v) => update(r.id, { unit: v })}
                            className={cn(cellCls, "col-span-4 lg:col-span-2")}
                          />
                          <CellInput
                            aria-label={`Precio de la fila ${i + 1}`}
                            aria-invalid={err("unitPrice") || undefined}
                            inputMode="decimal"
                            value={r.unitPrice.replace(".", ",")}
                            onCommit={(v) =>
                              update(r.id, {
                                unitPrice: v,
                                resolved: { ...r.resolved, unitPrice: undefined },
                              })
                            }
                            className={cn(cellCls, "col-span-5 lg:col-span-2 lg:text-right")}
                          />
                          <CellInput
                            aria-label={`Grupo de la fila ${i + 1}`}
                            placeholder="Grupo"
                            value={r.group}
                            onCommit={(v) => update(r.id, { group: v })}
                            className={cn(cellCls, "col-span-10 lg:col-span-2")}
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-lg"
                            className="col-span-2 size-10 justify-self-end lg:col-span-1"
                            aria-label={`Quitar la fila ${i + 1}`}
                            onClick={() => setRows((prev) => prev.filter((x) => x.id !== r.id))}
                          >
                            <X />
                          </Button>
                          {r.issues.length > 0 && (
                            <div className="col-span-12 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                              {r.issues.map((iss, k) => (
                                <span
                                  key={k}
                                  className={
                                    iss.level === "error" ? "text-destructive" : "text-amber-800"
                                  }
                                >
                                  {iss.message}
                                  {iss.level === "ambiguous" &&
                                    (iss.field === "quantity" || iss.field === "unitPrice") && (
                                      <button
                                        type="button"
                                        className="ml-1.5 font-medium underline underline-offset-2"
                                        onClick={() =>
                                          setRows((prev) =>
                                            prev.map((x) =>
                                              x.id === r.id
                                                ? swapAmbiguous(
                                                    x,
                                                    iss.field as "quantity" | "unitPrice",
                                                  )
                                                : x,
                                            ),
                                          )
                                        }
                                      >
                                        Usar{" "}
                                        {r.alts[iss.field as "quantity" | "unitPrice"]?.replace(
                                          ".",
                                          ",",
                                        )}
                                      </button>
                                    )}
                                </span>
                              ))}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </div>
          )}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 sm:px-6">
          {parsed ? (
            <Button
              type="button"
              variant="ghost"
              size="lg"
              className="h-10"
              onClick={() => setParsed(null)}
            >
              <ArrowLeft data-icon="inline-start" /> Volver
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="lg" className="h-10 px-4" onClick={close}>
              Cancelar
            </Button>
            {parsed && (
              <Button
                type="button"
                size="lg"
                className="h-10 px-4"
                disabled={accepted.length === 0 || errorCount > 0}
                onClick={confirm}
              >
                Agregar {accepted.length} concepto{accepted.length === 1 ? "" : "s"}
              </Button>
            )}
          </div>
        </footer>
      </div>
    </dialog>
  );
}
