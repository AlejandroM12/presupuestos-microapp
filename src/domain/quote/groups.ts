import { D } from "./decimal";

export const MAX_GROUP_NAME = 60;
export const GROUP_PRESETS = ["Materiales", "Mano de obra", "Servicios"] as const;

interface Grouped {
  group?: string;
}

const norm = (g: string | undefined) => (g ?? "").trim();

export interface GroupRun {
  /** Nombre del grupo ("" = conceptos sin grupo). */
  group: string;
  /** Primer índice del tramo. */
  start: number;
  /** Índice siguiente al último (exclusivo). */
  end: number;
  /** Suma de importes del tramo con 2 decimales. */
  subtotal: string;
}

/** Tramos consecutivos de conceptos con el mismo grupo. */
export function groupRuns(items: Grouped[], amounts: string[]): GroupRun[] {
  const runs: GroupRun[] = [];
  let sum = new D(0);
  items.forEach((item, i) => {
    const g = norm(item.group);
    const last = runs[runs.length - 1];
    if (last && last.group === g) {
      last.end = i + 1;
    } else {
      if (last) last.subtotal = sum.toFixed(2);
      sum = new D(0);
      runs.push({ group: g, start: i, end: i + 1, subtotal: "0.00" });
    }
    sum = sum.plus(amounts[i] ?? "0");
  });
  const last = runs[runs.length - 1];
  if (last) last.subtotal = sum.toFixed(2);
  return runs;
}

/** Hay al menos un concepto con grupo: recién ahí se muestran encabezados y subtotales. */
export function usesGroups(items: Grouped[]): boolean {
  return items.some((i) => norm(i.group) !== "");
}

/** Nombres de grupo existentes, en orden de aparición. */
export function groupNames(items: Grouped[]): string[] {
  const seen: string[] = [];
  for (const i of items) {
    const g = norm(i.group);
    if (g && !seen.includes(g)) seen.push(g);
  }
  return seen;
}

/**
 * Mueve un concepto una posición. Si cruza el borde de otro grupo, pasa a ese grupo: así los
 * grupos siempre quedan en tramos continuos y nunca se fragmentan.
 */
export function moveItem<T extends Grouped>(items: T[], index: number, dir: -1 | 1): T[] {
  const target = index + dir;
  if (target < 0 || target >= items.length) return items;
  const next = items.slice();
  const [moved] = next.splice(index, 1);
  const neighbour = items[target];
  const crossed = norm(neighbour.group) !== norm(moved.group);
  next.splice(target, 0, crossed ? { ...moved, group: norm(neighbour.group) } : moved);
  return next;
}

/** Asigna un grupo y ubica el concepto al final del tramo de ese grupo (o al final si es nuevo). */
export function setItemGroup<T extends Grouped>(items: T[], index: number, group: string): T[] {
  const name = norm(group).slice(0, MAX_GROUP_NAME);
  if (norm(items[index].group) === name) return items;
  const moved = { ...items[index], group: name };
  const rest = items.filter((_, i) => i !== index);
  let at = -1;
  rest.forEach((it, i) => {
    if (norm(it.group) === name) at = i;
  });
  const pos = at === -1 ? rest.length : at + 1;
  rest.splice(pos, 0, moved);
  return rest;
}

/** Renombra un grupo; si el nuevo nombre ya existe, los tramos se unifican. */
export function renameGroup<T extends Grouped>(items: T[], from: string, to: string): T[] {
  const name = norm(to).slice(0, MAX_GROUP_NAME);
  const renamed = items.map((i) => (norm(i.group) === from ? { ...i, group: name } : i));
  return consolidateGroups(renamed);
}

/** Reagrupa en tramos continuos respetando el orden de aparición de cada grupo. */
export function consolidateGroups<T extends Grouped>(items: T[]): T[] {
  const order: string[] = [];
  for (const i of items) {
    const g = norm(i.group);
    if (!order.includes(g)) order.push(g);
  }
  return order.flatMap((g) => items.filter((i) => norm(i.group) === g));
}

/** Agrega conceptos nuevos sin perder los existentes; cada uno entra al final de su grupo. */
export function appendItems<T extends Grouped>(items: T[], incoming: T[]): T[] {
  let out = items.slice();
  for (const item of incoming) {
    const g = norm(item.group);
    let at = -1;
    out.forEach((it, i) => {
      if (norm(it.group) === g) at = i;
    });
    if (at === -1) out = [...out, item];
    else out.splice(at + 1, 0, item);
  }
  return out;
}
