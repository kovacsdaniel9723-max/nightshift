import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { fail, json, readBody, sessionOf, withSample } from "@/lib/http";
import { leaveSurprise } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = await readBody(req);
    const session = sessionOf(req);
    const placeKey = typeof body.placeKey === "string" ? body.placeKey : "";
    const state = await leaveSurprise(getDb(), session.code, session.playerId, placeKey, body.note);
    return json(withSample(state));
  } catch (error) {
    return fail(error);
  }
}
