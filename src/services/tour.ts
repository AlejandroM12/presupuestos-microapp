import type { Prisma } from "@/generated/prisma/client";
import { parseTourState, tourStateSchema, type TourState } from "@/domain/tour";
import { db } from "@/server/db";

/** Estado de la guía del editor de una cuenta (null = todavía no la vio). */
export async function getTourState(userId: string): Promise<TourState | null> {
  const row = await db.user.findUnique({ where: { id: userId }, select: { tourState: true } });
  return parseTourState(row?.tourState);
}

/** Guarda el estado validado. Solo toca la columna de la guía de esa cuenta. */
export async function saveTourState(userId: string, input: unknown): Promise<TourState> {
  const state = tourStateSchema.parse(input);
  await db.user.update({
    where: { id: userId },
    data: { tourState: state as Prisma.InputJsonValue },
  });
  return state;
}
