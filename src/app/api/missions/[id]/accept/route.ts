import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { assertWrite, fail, json, missionIdOf, sessionOf, withSample } from "@/lib/http";
import { acceptSurprise } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    assertWrite(req);
    const session = sessionOf(req);
    const { id } = await context.params;
    const state = await acceptSurprise(getDb(), session.code, session.playerId, missionIdOf(id));
    return json(withSample(state));
  } catch (error) {
    return fail(error);
  }
}
