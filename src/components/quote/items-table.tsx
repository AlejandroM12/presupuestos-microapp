"use client";

import {
  Fragment,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import {
  useFieldArray,
  useWatch,
  type Control,
  type FieldErrors,
  type UseFormGetValues,
  type UseFormRegister,
  type UseFormSetValue,
} from "react-hook-form";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  FileUp,
  GripVertical,
  Layers,
  MoreVertical,
  Plus,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { emptyItem } from "@/domain/quote/defaults";
import {
  GROUP_PRESETS,
  groupNames,
  groupRuns,
  moveItem,
  renameGroup,
  setItemGroup,
  usesGroups,
  type GroupRun,
} from "@/domain/quote/groups";
import { parseLocalizedNumber } from "@/domain/quote/numbers";
import { MAX_ITEMS, type QuoteDraft } from "@/domain/quote/schema";
import { SUGGESTED_UNITS } from "@/domain/quote/types";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

type Item = QuoteDraft["items"][number];
type FieldKey = "desc" | "qty" | "unit" | "price" | "disc";
const FIELD_NAME = {
  desc: "description",
  qty: "quantity",
  unit: "unit",
  price: "unitPrice",
  disc: "discountPercent",
} as const;

const GRID_NO_DISC = "@2xl:grid-cols-[1.25rem_minmax(0,1fr)_5rem_7rem_7.5rem_7.5rem_2.25rem]";
const GRID_DISC = "@2xl:grid-cols-[1.25rem_minmax(0,1fr)_5rem_7rem_7.5rem_5rem_7.5rem_2.25rem]";

const cell =
  "block w-full rounded-lg border border-input bg-white px-2.5 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground/70 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 aria-invalid:border-destructive h-11 @2xl:h-9 @2xl:px-2";

type RowError = Record<string, { message?: string } | undefined> | undefined;

interface RowOps {
  key: (e: KeyboardEvent<HTMLInputElement>, index: number, col: FieldKey) => void;
  duplicate: (index: number) => void;
  remove: (index: number) => void;
  move: (index: number, dir: -1 | 1) => void;
  setGroup: (index: number, group: string) => void;
  dragStart: (index: number) => void;
  dragOver: (index: number) => void;
  drop: (index: number) => void;
}

// ---------------------------------------------------------------------------
// Fila de concepto
// ---------------------------------------------------------------------------

interface RowProps {
  field: Item;
  index: number;
  count: number;
  showDiscount: boolean;
  amount: string;
  currency: "ARS" | "USD";
  error: RowError;
  groups: string[];
  dropTarget: boolean;
  control: Control<QuoteDraft>;
  register: UseFormRegister<QuoteDraft>;
  setValue: UseFormSetValue<QuoteDraft>;
  ops: RowOps;
}

const ItemRow = memo(function ItemRow({
  field,
  index,
  count,
  showDiscount,
  amount,
  currency,
  error,
  groups,
  dropTarget,
  control,
  register,
  setValue,
  ops,
}: RowProps) {
  const [menu, setMenu] = useState(false);
  const [newGroup, setNewGroup] = useState(false);
  const [note, setNote] = useState<{
    text: string;
    field?: "quantity" | "unitPrice";
    alt?: string;
  } | null>(null);
  const edited = useRef<Partial<Record<FieldKey, boolean>>>({});
  const menuRef = useRef<HTMLDivElement>(null);

  const price = useWatch({ control, name: `items.${index}.unitPrice` });
  const desc = useWatch({ control, name: `items.${index}.description` });
  const isZero = !!String(desc ?? "").trim() && Number(String(price ?? "").replace(",", ".")) === 0;

  const base = `items.${index}` as const;
  const id = (c: FieldKey) => `item-${index}-${c}`;
  const messages = [
    error?.description?.message,
    error?.quantity?.message,
    error?.unit?.message,
    error?.unitPrice?.message,
    error?.discountPercent?.message,
  ].filter(Boolean) as string[];
  const msgId = `item-${index}-msg`;

  function input(
    col: FieldKey,
    label: string,
    extra: { inputMode?: "decimal"; list?: string; placeholder?: string; className?: string },
  ) {
    const name = `${base}.${FIELD_NAME[col]}` as const;
    const reg = register(name);
    const numeric = col === "qty" || col === "price";
    const invalid = !!error?.[FIELD_NAME[col]];
    return (
      <input
        {...reg}
        id={id(col)}
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={messages.length ? msgId : undefined}
        autoComplete="off"
        inputMode={extra.inputMode}
        list={extra.list}
        placeholder={extra.placeholder}
        className={cn(cell, extra.className)}
        onChange={(e) => {
          edited.current[col] = true;
          setNote(null);
          return reg.onChange(e);
        }}
        onFocus={() => {
          edited.current[col] = false;
        }}
        onBlur={(e) => {
          void reg.onBlur(e);
          if (numeric && edited.current[col])
            normalize(col === "qty" ? "quantity" : "unitPrice", e.target.value);
        }}
        onKeyDown={(e) => ops.key(e, index, col)}
      />
    );
  }

  /** Limpia formatos como 1.250,50 al salir del campo y pregunta ante lo ambiguo. */
  function normalize(field: "quantity" | "unitPrice", raw: string) {
    if (!raw.trim()) return;
    const max = field === "unitPrice" ? 3 : 4;
    const p = parseLocalizedNumber(raw, max);
    if (!p.ok) return;
    const name = `${base}.${field}` as const;
    const strict = /^-?\d+([.,]\d+)?$/.test(raw.trim());
    if (p.ambiguous) {
      setValue(name, p.value, { shouldDirty: true, shouldValidate: true });
      setNote({
        text: `Interpretamos «${raw.trim()}» como ${p.value.replace(".", ",")}.`,
        field,
        alt: p.alt,
      });
      return;
    }
    if (p.rounded)
      setNote({ text: `Se redondeó a ${max} decimales: ${p.value.replace(".", ",")}.` });
    if (!strict || p.rounded) setValue(name, p.value, { shouldDirty: true, shouldValidate: true });
  }

  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [menu]);

  const label = `concepto ${index + 1}`;
  const mItem =
    "flex min-h-10 w-full items-center gap-2 rounded-md px-2.5 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none disabled:opacity-40";

  return (
    <li
      role="group"
      aria-label={`Concepto ${index + 1}`}
      data-testid="item-row"
      data-tour={index === 0 ? "item-first" : undefined}
      onDragOver={(e) => {
        e.preventDefault();
        ops.dragOver(index);
      }}
      onDrop={(e) => {
        e.preventDefault();
        ops.drop(index);
      }}
      className={cn(
        "relative grid grid-cols-12 gap-x-1.5 gap-y-1.5 rounded-lg border border-border bg-white p-2",
        "@2xl:items-center @2xl:gap-x-2 @2xl:rounded-none @2xl:border-0 @2xl:border-b @2xl:border-border/70 @2xl:px-1 @2xl:py-1",
        showDiscount ? GRID_DISC : GRID_NO_DISC,
        dropTarget && "ring-2 ring-brand",
      )}
    >
      <span
        draggable
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", String(index));
          ops.dragStart(index);
        }}
        aria-hidden
        title="Arrastrar para reordenar"
        className="hidden cursor-grab place-items-center text-muted-foreground @2xl:grid"
      >
        <GripVertical className="size-4" />
      </span>

      <div className="order-1 col-span-10 @2xl:order-none @2xl:col-span-1">
        {input("desc", "Descripción", { placeholder: "Descripción del concepto" })}
      </div>
      <div className="order-3 col-span-3 @2xl:order-none @2xl:col-span-1">
        {input("qty", "Cantidad", {
          inputMode: "decimal",
          placeholder: "Cant.",
          className: "@2xl:text-right",
        })}
      </div>
      <div className="order-4 col-span-4 @2xl:order-none @2xl:col-span-1">
        {input("unit", "Unidad", { list: "unit-options", placeholder: "Unidad" })}
      </div>
      <div className="order-5 col-span-5 @2xl:order-none @2xl:col-span-1">
        {input("price", "Precio unitario", {
          inputMode: "decimal",
          placeholder: "Precio",
          className: "@2xl:text-right",
        })}
      </div>
      {showDiscount && (
        <div className="order-6 col-span-5 @2xl:order-none @2xl:col-span-1">
          {input("disc", "Descuento %", {
            inputMode: "decimal",
            placeholder: "Dto. %",
            className: "@2xl:text-right",
          })}
        </div>
      )}
      <p
        className={cn(
          "order-7 self-center text-right font-mono text-sm font-semibold text-ink @2xl:order-none @2xl:col-span-1",
          showDiscount ? "col-span-7" : "col-span-12",
        )}
        aria-label={`Importe del concepto ${index + 1}`}
      >
        <span className="mr-2 font-sans text-xs font-normal text-muted-foreground @2xl:hidden">
          Importe
        </span>
        {formatMoney(amount, currency)}
      </p>

      <div
        ref={menuRef}
        className="relative order-2 col-span-2 justify-self-end @2xl:order-none @2xl:col-span-1"
      >
        <Button
          type="button"
          variant="ghost"
          size="icon-lg"
          className="size-11 @2xl:size-9"
          aria-label={`Acciones del ${label}`}
          aria-haspopup="menu"
          aria-expanded={menu}
          onClick={() => setMenu((v) => !v)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setMenu(false);
          }}
        >
          <MoreVertical />
        </Button>
        {menu && (
          <div
            role="menu"
            className="absolute right-0 top-full z-30 mt-1 w-56 rounded-lg border border-border bg-white p-1 shadow-lg"
            onKeyDown={(e) => {
              if (e.key === "Escape") setMenu(false);
            }}
          >
            <button
              type="button"
              role="menuitem"
              className={mItem}
              disabled={index === 0}
              aria-label={`Subir ${label}`}
              onClick={() => {
                ops.move(index, -1);
                setMenu(false);
              }}
            >
              <ArrowUp className="size-4" aria-hidden /> Subir
            </button>
            <button
              type="button"
              role="menuitem"
              className={mItem}
              disabled={index === count - 1}
              aria-label={`Bajar ${label}`}
              onClick={() => {
                ops.move(index, 1);
                setMenu(false);
              }}
            >
              <ArrowDown className="size-4" aria-hidden /> Bajar
            </button>
            <button
              type="button"
              role="menuitem"
              className={mItem}
              disabled={count >= MAX_ITEMS}
              aria-label={`Duplicar ${label}`}
              onClick={() => {
                ops.duplicate(index);
                setMenu(false);
              }}
            >
              <Copy className="size-4" aria-hidden /> Duplicar
            </button>
            <div className="px-2.5 py-1.5">
              <label
                htmlFor={`item-${index}-group`}
                className="mb-1 block text-xs text-muted-foreground"
              >
                Mover a un grupo
              </label>
              <select
                id={`item-${index}-group`}
                className="h-10 w-full rounded-md border border-input bg-white px-2 text-sm"
                value={newGroup ? "__new__" : (field.group ?? "")}
                onChange={(e) => {
                  if (e.target.value === "__new__") setNewGroup(true);
                  else {
                    setNewGroup(false);
                    ops.setGroup(index, e.target.value);
                    setMenu(false);
                  }
                }}
              >
                <option value="">Sin grupo</option>
                {groups.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
                {GROUP_PRESETS.filter((p) => !groups.includes(p)).map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
                <option value="__new__">Nuevo grupo…</option>
              </select>
              {newGroup && (
                <input
                  autoFocus
                  aria-label="Nombre del nuevo grupo"
                  maxLength={60}
                  placeholder="Nombre y Enter"
                  className="mt-1.5 h-10 w-full rounded-md border border-input px-2 text-sm"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      const v = e.currentTarget.value.trim();
                      if (v) {
                        ops.setGroup(index, v);
                        setNewGroup(false);
                        setMenu(false);
                      }
                    }
                  }}
                />
              )}
            </div>
            <button
              type="button"
              role="menuitem"
              className={cn(mItem, "text-destructive")}
              disabled={count === 1}
              aria-label={`Eliminar ${label}`}
              onClick={() => {
                ops.remove(index);
                setMenu(false);
              }}
            >
              <Trash2 className="size-4" aria-hidden /> Eliminar
            </button>
          </div>
        )}
      </div>

      {(messages.length > 0 || note || isZero) && (
        <p
          id={msgId}
          role={messages.length ? "alert" : "status"}
          className={cn(
            "order-8 col-span-12 flex flex-wrap items-center gap-x-2 text-xs @2xl:col-span-full @2xl:px-6",
            messages.length ? "text-destructive" : "text-amber-800",
          )}
        >
          {messages.length > 0 ? (
            messages.join(" · ")
          ) : (
            <>
              <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
              {note ? note.text : "Precio 0: revisá si es correcto."}
              {note?.field && note.alt && (
                <button
                  type="button"
                  className="font-medium underline underline-offset-2"
                  onClick={() => {
                    setValue(`${base}.${note.field!}`, note.alt!.replace(".", ","), {
                      shouldDirty: true,
                      shouldValidate: true,
                    });
                    setNote(null);
                  }}
                >
                  Usar {note.alt.replace(".", ",")}
                </button>
              )}
            </>
          )}
        </p>
      )}
    </li>
  );
});

// ---------------------------------------------------------------------------
// Encabezado de grupo
// ---------------------------------------------------------------------------

function GroupHeader({
  run,
  currency,
  onRename,
  onUngroup,
}: {
  run: GroupRun;
  currency: "ARS" | "USD";
  onRename: (from: string, to: string) => void;
  onUngroup: (group: string) => void;
}) {
  const [name, setName] = useState(run.group);
  return (
    <li
      className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-muted/70 px-2 py-1.5 first:mt-0"
      data-testid="group-header"
    >
      <Layers className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <input
        value={name}
        maxLength={60}
        aria-label={`Nombre del grupo ${run.group}`}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => name.trim() !== run.group && onRename(run.group, name)}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur();
        }}
        className="h-9 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 text-sm font-semibold text-ink hover:border-input focus-visible:border-ring focus-visible:bg-white focus-visible:outline-none"
      />
      <span className="font-mono text-sm text-muted-foreground" data-testid="group-subtotal">
        Subtotal {formatMoney(run.subtotal, currency)}
      </span>
      <button
        type="button"
        onClick={() => onUngroup(run.group)}
        className="min-h-9 px-1 text-xs text-muted-foreground underline underline-offset-2 hover:text-ink"
        aria-label={`Quitar el grupo ${run.group}`}
      >
        Quitar grupo
      </button>
    </li>
  );
}

// ---------------------------------------------------------------------------
// Tabla
// ---------------------------------------------------------------------------

export interface ItemsTableProps {
  control: Control<QuoteDraft>;
  register: UseFormRegister<QuoteDraft>;
  getValues: UseFormGetValues<QuoteDraft>;
  setValue: UseFormSetValue<QuoteDraft>;
  errors: FieldErrors<QuoteDraft>;
  /** Importe de cada línea (mismo orden que los conceptos). */
  amounts: string[];
  currency: "ARS" | "USD";
  onImport: () => void;
  /** Pedido externo de foco: se lleva el cursor al campo indicado. */
  focusRequest: { index: number; col: FieldKey; nonce: number } | null;
}

export function ItemsTable({
  control,
  register,
  getValues,
  setValue,
  errors,
  amounts,
  currency,
  onImport,
  focusRequest,
}: ItemsTableProps) {
  const { fields, append, replace } = useFieldArray({ control, name: "items", keyName: "_k" });
  const [showDiscount, setShowDiscount] = useState(false);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const pending = useRef<{ index: number; col: FieldKey } | null>(null);
  const lastNonce = useRef(0);

  const items = fields as unknown as Item[];
  const grouped = usesGroups(items);
  const runs = useMemo(() => (grouped ? groupRuns(items, amounts) : []), [grouped, items, amounts]);
  const names = useMemo(() => groupNames(items), [items]);

  // Con descuentos cargados (p. ej. al importar) la columna se muestra sola.
  const anyDiscount = useMemo(
    () => items.some((i) => Number(String(i.discountPercent ?? "0").replace(",", ".")) > 0),
    [items],
  );
  const discountShown = showDiscount || anyDiscount;

  // Lleva el foco a donde corresponda tras una operación estructural.
  useEffect(() => {
    if (!pending.current) return;
    const { index, col } = pending.current;
    pending.current = null;
    document.getElementById(`item-${index}-${col}`)?.focus();
  }, [fields]);
  useEffect(() => {
    if (focusRequest && focusRequest.nonce !== lastNonce.current) {
      lastNonce.current = focusRequest.nonce;
      document.getElementById(`item-${focusRequest.index}-${focusRequest.col}`)?.focus();
    }
  }, [focusRequest]);

  const current = useCallback(() => getValues("items") as Item[], [getValues]);
  const apply = useCallback(
    (next: Item[], focus?: { index: number; col: FieldKey }) => {
      pending.current = focus ?? null;
      replace(next);
    },
    [replace],
  );

  const addRow = useCallback(
    (group?: string) => {
      const now = current();
      if (now.length >= MAX_ITEMS) return;
      pending.current = { index: now.length, col: "desc" };
      append({ ...emptyItem(), group: group ?? now[now.length - 1]?.group ?? "" });
    },
    [append, current],
  );

  const opsRef = useRef<RowOps>(null as unknown as RowOps);
  const latestOps: RowOps = {
    key: (e, index, col) => {
      const now = current();
      if (e.key === "Enter") {
        e.preventDefault();
        if (index < now.length - 1) document.getElementById(`item-${index + 1}-${col}`)?.focus();
        else if (String(now[index]?.description ?? "").trim()) {
          if (now.length < MAX_ITEMS) addRow(now[index].group ?? "");
        } else document.getElementById(`item-${index}-desc`)?.focus();
      } else if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        e.preventDefault();
        opsRef.current.move(index, e.key === "ArrowUp" ? -1 : 1);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
        e.preventDefault();
        opsRef.current.duplicate(index);
      }
    },
    duplicate: (index) => {
      const now = current();
      if (now.length >= MAX_ITEMS) return;
      const copy = { ...now[index], id: globalThis.crypto.randomUUID() };
      apply([...now.slice(0, index + 1), copy, ...now.slice(index + 1)], {
        index: index + 1,
        col: "desc",
      });
    },
    remove: (index) => {
      const now = current();
      if (now.length <= 1) return;
      apply(
        now.filter((_, i) => i !== index),
        { index: Math.min(index, now.length - 2), col: "desc" },
      );
    },
    move: (index, dir) => {
      const now = current();
      const next = moveItem(now, index, dir);
      if (next !== now) apply(next, { index: index + dir, col: "desc" });
    },
    setGroup: (index, group) => {
      const now = current();
      const next = setItemGroup(now, index, group);
      const moved = next.findIndex((i) => i.id === now[index].id);
      apply(next, { index: Math.max(0, moved), col: "desc" });
    },
    dragStart: (index) => setDragFrom(index),
    dragOver: (index) => setDropAt(index),
    drop: (index) => {
      const from = dragFrom;
      setDragFrom(null);
      setDropAt(null);
      if (from === null || from === index) return;
      const now = current();
      const moved = { ...now[from], group: now[index].group ?? "" };
      const rest = now.filter((_, i) => i !== from);
      rest.splice(index, 0, moved);
      apply(rest);
    },
  };
  useLayoutEffect(() => {
    opsRef.current = latestOps;
  });
  const ops = useMemo<RowOps>(
    () => ({
      key: (e, i, c) => opsRef.current.key(e, i, c),
      duplicate: (i) => opsRef.current.duplicate(i),
      remove: (i) => opsRef.current.remove(i),
      move: (i, d) => opsRef.current.move(i, d),
      setGroup: (i, g) => opsRef.current.setGroup(i, g),
      dragStart: (i) => opsRef.current.dragStart(i),
      dragOver: (i) => opsRef.current.dragOver(i),
      drop: (i) => opsRef.current.drop(i),
    }),
    [],
  );

  const addGroup = () => {
    const now = current();
    if (now.length >= MAX_ITEMS) return;
    if (!usesGroups(now)) {
      // Primer uso: lo cargado hasta ahora son los materiales y se abre "Mano de obra".
      const next = [
        ...now.map((i) => ({ ...i, group: "Materiales" })),
        { ...emptyItem(), group: "Mano de obra" },
      ];
      apply(next, { index: next.length - 1, col: "desc" });
      return;
    }
    const existing = groupNames(now);
    const name = GROUP_PRESETS.find((p) => !existing.includes(p)) ?? `Grupo ${existing.length + 1}`;
    apply([...now, { ...emptyItem(), group: name }], { index: now.length, col: "desc" });
  };

  const rename = (from: string, to: string) => apply(renameGroup(current(), from, to));
  const ungroup = (group: string) =>
    apply(current().map((i) => ((i.group ?? "").trim() === group ? { ...i, group: "" } : i)));

  const full = fields.length >= MAX_ITEMS;
  const runStart = new Map(runs.map((r) => [r.start, r]));
  const rowGrid = discountShown ? GRID_DISC : GRID_NO_DISC;

  return (
    <div className="@container">
      <datalist id="unit-options">
        {[...SUGGESTED_UNITS, "Rollo", "Caja", "Bolsa", "Visita"].map((u) => (
          <option key={u} value={u} />
        ))}
      </datalist>

      <div className="mb-3 flex flex-wrap items-center gap-2" data-tour="items-toolbar">
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-10 px-3"
          aria-label="Agregar concepto"
          disabled={full}
          onClick={() => addRow()}
        >
          <Plus data-icon="inline-start" /> Agregar
          <span className="hidden sm:inline">&nbsp;concepto</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-10 px-3"
          aria-label="Importar lista"
          disabled={full}
          onClick={onImport}
        >
          <FileUp data-icon="inline-start" /> Importar
          <span className="hidden sm:inline">&nbsp;lista</span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="lg"
          className="h-10 px-3"
          aria-label={grouped ? "Agregar grupo" : "Agrupar conceptos (materiales, mano de obra…)"}
          title={grouped ? "Agregar grupo" : "Agrupar en materiales, mano de obra, servicios…"}
          disabled={full}
          onClick={addGroup}
        >
          <Layers data-icon="inline-start" /> {grouped ? "Agregar grupo" : "Agrupar"}
        </Button>
        {!anyDiscount && (
          <button
            type="button"
            aria-pressed={showDiscount}
            onClick={() => setShowDiscount((v) => !v)}
            className="ml-auto min-h-9 px-1 text-xs text-muted-foreground underline underline-offset-2 hover:text-ink"
          >
            {showDiscount ? "Ocultar dto. por concepto" : "Dto. por concepto"}
          </button>
        )}
      </div>

      <div
        aria-hidden
        className={cn(
          "sticky top-[6.5rem] z-10 lg:top-[7.5rem] hidden gap-x-2 border-b border-border bg-white px-1 py-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground @2xl:grid",
          rowGrid,
        )}
      >
        <span />
        <span>Descripción</span>
        <span className="text-right">Cant.</span>
        <span>Unidad</span>
        <span className="text-right">Precio unit.</span>
        {discountShown && <span className="text-right">Dto. %</span>}
        <span className="text-right">Importe</span>
        <span />
      </div>

      <ul className="space-y-2 @2xl:space-y-0" data-testid="items-list">
        {fields.map((field, index) => {
          const start = runStart.get(index);
          return (
            <Fragment key={field._k}>
              {start && start.group !== "" && (
                <GroupHeader
                  key={start.group}
                  run={start}
                  currency={currency}
                  onRename={rename}
                  onUngroup={ungroup}
                />
              )}
              <ItemRow
                field={field as unknown as Item}
                index={index}
                count={fields.length}
                showDiscount={discountShown}
                amount={amounts[index] ?? "0.00"}
                currency={currency}
                error={errors.items?.[index] as unknown as RowError}
                groups={names}
                dropTarget={dragFrom !== null && dropAt === index && dragFrom !== index}
                control={control}
                register={register}
                setValue={setValue}
                ops={ops}
              />
            </Fragment>
          );
        })}
      </ul>

      {errors.items?.root?.message || errors.items?.message ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {errors.items?.root?.message ?? errors.items?.message}
        </p>
      ) : null}

      {fields.length >= 6 && (
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="mt-3 h-10 px-3"
          disabled={full}
          onClick={() => addRow()}
        >
          <Plus data-icon="inline-start" /> Agregar otro concepto
        </Button>
      )}
      <p className="mt-2 text-xs text-muted-foreground">
        {full
          ? `Llegaste al máximo de ${MAX_ITEMS} conceptos.`
          : "Con Enter pasás a la fila siguiente (o creás una nueva). Alt + ↑/↓ reordena y Ctrl + D duplica."}
      </p>
    </div>
  );
}
