import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { fail, json, readBody, withSample } from "@/lib/http";
import { createPair, getState } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = await readBody(req);
    const name = typeof body.displayName === "string" ? body.displayName : "";
    const db = getDb();
    const created = await createPair(db, name);
    const state = withSample(await getState(db, created.inviteCode, created.playerId));
    return json({ playerId: created.playerId, state });
  } catch (error) {
    return fail(error);
  }
}
