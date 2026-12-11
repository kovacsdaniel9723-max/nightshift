import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { GameError } from "@/lib/errors";
import { parseInviteCode } from "@/lib/game";
import { fail, json, readBody, withSample } from "@/lib/http";
import { getState, joinPair } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = await readBody(req);
    const code = parseInviteCode(body.inviteCode);
    if (!code) throw new GameError(404, "Nincs ilyen meghívó.");
    const name = typeof body.displayName === "string" ? body.displayName : "";
    const db = getDb();
    const joined = await joinPair(db, code, name);
    const state = withSample(await getState(db, code, joined.playerId));
    return json({ playerId: joined.playerId, state });
  } catch (error) {
    return fail(error);
  }
}
