import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { deleteTestUsers } from "@/test/cleanup";
import { getTourState, saveTourState } from "./tour";

const enabled = !!process.env.TEST_DATABASE_URL;
const DOMAIN = "@tour-test.example";

describe.skipIf(!enabled)("guía del editor: persistencia por cuenta (PostgreSQL)", () => {
  let a: string;
  let b: string;
  beforeAll(async () => {
    const mk = (n: string) =>
      db.user.create({ data: { email: `${n}${DOMAIN}`, passwordHash: "x" } }).then((u) => u.id);
    a = await mk("a");
    b = await mk("b");
  });
  afterAll(() => deleteTestUsers(DOMAIN));

  it("una cuenta nueva no tiene estado (se le muestra la bienvenida)", async () => {
    expect(await getTourState(a)).toBeNull();
  });

  it("guarda el avance, lo retoma y lo reinicia", async () => {
    await saveTourState(a, { status: "in_progress", step: 3 });
    expect(await getTourState(a)).toEqual({ status: "in_progress", step: 3 });
    await saveTourState(a, { status: "completed", step: 5 });
    expect(await getTourState(a)).toEqual({ status: "completed", step: 5 });
    await saveTourState(a, { status: "in_progress", step: 0 });
    expect(await getTourState(a)).toEqual({ status: "in_progress", step: 0 });
  });

  it("es independiente por cuenta y no toca otras columnas", async () => {
    expect(await getTourState(b)).toBeNull();
    const before = await db.user.findUniqueOrThrow({
      where: { id: a },
      select: { role: true, email: true, sessionVersion: true },
    });
    await saveTourState(a, { status: "skipped", step: 1 });
    const after = await db.user.findUniqueOrThrow({
      where: { id: a },
      select: { role: true, email: true, sessionVersion: true },
    });
    expect(after).toEqual(before);
    expect(await getTourState(b)).toBeNull();
  });

  it("rechaza estados inválidos y los valores corruptos se leen como ausentes", async () => {
    await expect(saveTourState(a, { status: "admin", step: 0 })).rejects.toThrow();
    await expect(saveTourState(a, { status: "skipped", step: 99 })).rejects.toThrow();
    await db.user.update({ where: { id: b }, data: { tourState: { status: "raro" } } });
    expect(await getTourState(b)).toBeNull();
  });
});
