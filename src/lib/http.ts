import { NextRequest, NextResponse } from "next/server";
import { GameError } from "./errors";
import { parseInviteCode, parseUuid } from "./game";
import { isSampleData } from "./sample-flag";
import type { GameState, PublicState } from "./types";

const NO_STORE = { "cache-control": "no-store" };

export function json(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export function withSample(state: GameState): PublicState {
  return { ...state, sample: isSampleData() };
}

export function assertWrite(req: NextRequest): void {
  const site = req.headers.get("sec-fetch-site");
  if (site === "same-origin" || site === "none") return;
  if (site == null) {
    const origin = req.headers.get("origin");
    if (origin == null || origin === "null") throw new GameError(403, "A kérést elutasítottuk.");
    return;
  }
  throw new GameError(403, "A kérést elutasítottuk.");
}

export async function readBody(req: NextRequest): Promise<Record<string, unknown>> {
  assertWrite(req);
  const type = (req.headers.get("content-type") ?? "").toLowerCase();
  if (!type.includes("application/json")) throw new GameError(415, "Érvénytelen kérés.");
  const claimed = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(claimed) && claimed > 10_000) throw new GameError(413, "Túl nagy kérés.");
  const text = await req.text();
  if (text.length > 10_000) throw new GameError(413, "Túl nagy kérés.");
  if (!text.trim()) return {};
  try {
    const data = JSON.parse(text) as unknown;
    if (typeof data !== "object" || data === null || Array.isArray(data)) {
      throw new GameError(400, "Érvénytelen kérés.");
    }
    return data as Record<string, unknown>;
  } catch (error) {
    if (error instanceof GameError) throw error;
    throw new GameError(400, "Érvénytelen kérés.");
  }
}

export function sessionOf(req: NextRequest): { code: string; playerId: string } {
  const code = parseInviteCode(req.headers.get("x-nightshift-code"));
  const playerId = parseUuid(req.headers.get("x-nightshift-player"));
  if (!code || !playerId) throw new GameError(401, "Ismeretlen munkamenet.");
  return { code, playerId };
}

export function missionIdOf(value: string): string {
  const id = parseUuid(value);
  if (!id) throw new GameError(404, "Nincs ilyen küldetés.");
  return id;
}

export function fail(error: unknown): NextResponse {
  if (error instanceof GameError) return json({ error: error.message }, error.status);
  console.error("nightshift request failed");
  return json({ error: "Váratlan hiba." }, 500);
}
