import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { fail, json, readBody, sessionOf, withSample } from "@/lib/http";
import { addJournal } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = await readBody(req);
    const session = sessionOf(req);
    const state = await addJournal(getDb(), session.code, session.playerId, body.body);
    return json(withSample(state));
  } catch (error) {
    return fail(error);
  }
}
