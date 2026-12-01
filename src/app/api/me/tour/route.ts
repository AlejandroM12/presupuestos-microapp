import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { readJson, toErrorResponse } from "@/server/api";
import { requireApiUser } from "@/server/guards";
import { RateLimiter } from "@/server/rate-limit";
import { getTourState, saveTourState } from "@/services/tour";

export const runtime = "nodejs";

const limiter = new RateLimiter(120, 60_000);

export async function GET() {
  try {
    const user = await requireApiUser();
    return NextResponse.json(
      { tour: await getTourState(user.id) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function PUT(request: Request) {
  try {
    const user = await requireApiUser();
    if (!limiter.check(user.id).allowed) {
      return NextResponse.json({ error: "Demasiadas solicitudes." }, { status: 429 });
    }
    const tour = await saveTourState(user.id, await readJson(request, 1_000));
    return NextResponse.json({ tour });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
    }
    return toErrorResponse(error);
  }
}
