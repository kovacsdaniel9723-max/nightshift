import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { fail, json, sessionOf, withSample } from "@/lib/http";
import { getState } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const session = sessionOf(req);
    return json(withSample(await getState(getDb(), session.code, session.playerId)));
  } catch (error) {
    return fail(error);
  }
}
