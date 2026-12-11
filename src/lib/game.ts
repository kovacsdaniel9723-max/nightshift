import type { PublicAchievement } from "./types";

const LEVEL_NAMES = ["Alkonypár", "Utcai őrség", "Hídlámpa", "Tetőpont", "Éjjeliőr", "Városfény", "Hajnal"];
const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const MAX_TASK_LENGTH = 240;
export const MAX_PLACE_LENGTH = 60;

const BOUNDS = { south: 47.475, north: 47.545, west: 19.02, east: 19.095 };

export type LevelProgress = {
  level: number;
  name: string;
  current: number;
  span: number;
};

export type MarkState = {
  playerIds: string[];
  marks: string[];
  awarded: boolean;
  reward: number;
  xp: number;
};

export function levelFromXp(xp: number): LevelProgress {
  const safe = Math.max(0, Math.floor(Number.isFinite(xp) ? xp : 0));
  const span = 100;
  const level = 1 + Math.floor(safe / span);
  const name = LEVEL_NAMES[Math.min(level, LEVEL_NAMES.length) - 1] ?? "Hajnal";
  return { level, name, current: safe % span, span };
}

export function shouldAward(playerCount: number, markCount: number, alreadyAwarded: boolean): boolean {
  return !alreadyAwarded && playerCount >= 2 && markCount >= playerCount;
}

export function applyMark(state: MarkState, playerId: string): MarkState {
  if (!state.playerIds.includes(playerId)) return state;
  const marks = state.marks.includes(playerId) ? state.marks.slice() : state.marks.concat(playerId);
  if (!shouldAward(state.playerIds.length, marks.length, state.awarded)) {
    return { ...state, marks };
  }
  return { ...state, marks, awarded: true, xp: state.xp + state.reward };
}

export function missionVisibility(
  mission: { isSurprise: boolean; accepted: boolean; authorId: string | null },
  viewerId: string,
): "full" | "sealed" {
  if (mission.isSurprise && !mission.accepted && mission.authorId !== viewerId) return "sealed";
  return "full";
}

export function project(lat: number, lng: number): { x: number; y: number } {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return { x: 50, y: 50 };
  const x = ((lng - BOUNDS.west) / (BOUNDS.east - BOUNDS.west)) * 100;
  const y = ((BOUNDS.north - lat) / (BOUNDS.north - BOUNDS.south)) * 100;
  return {
    x: Math.min(96, Math.max(4, x)),
    y: Math.min(94, Math.max(6, y)),
  };
}

export function parseInviteCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = value.trim().toUpperCase().replace(/[\s-]/g, "");
  if (code.length !== 8) return null;
  for (const char of code) {
    if (!INVITE_ALPHABET.includes(char)) return null;
  }
  return code;
}

export function parseUuid(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const id = value.trim().toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)) return null;
  return id;
}

export function cleanName(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const text = input.replace(/\u0000/g, "").trim().replace(/\s+/g, " ");
  if (!/^[\p{L}\p{N} .'-]{1,32}$/u.test(text)) return null;
  return text;
}

export function cleanNote(input: unknown, max: number): string | null {
  if (typeof input !== "string") return null;
  const text = input.replace(/\u0000/g, "").trim();
  if (text.length < 1 || text.length > max) return null;
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F<>]/.test(text)) return null;
  return text;
}

export function readOptionalNote(input: unknown, max: number): { ok: true; value: string | null } | { ok: false } {
  if (input == null) return { ok: true, value: null };
  if (typeof input !== "string") return { ok: false };
  if (input.trim() === "") return { ok: true, value: null };
  const text = cleanNote(input, max);
  if (!text) return { ok: false };
  return { ok: true, value: text };
}

export function computeAchievements(input: {
  playerCount: number;
  completedSlugs: string[];
  completedPlaceKeys?: string[];
  journalCount: number;
  acceptedSurprises: number;
  level: number;
}): PublicAchievement[] {
  const done = new Set(input.completedSlugs);
  const visited = new Set([...done, ...(input.completedPlaceKeys ?? [])]);
  const defs: { id: string; title: string; body: string; unlocked: boolean }[] = [
    {
      id: "kettesben",
      title: "Kettesben",
      body: "Mindketten a pártokban vagytok.",
      unlocked: input.playerCount >= 2,
    },
    {
      id: "elso-feny",
      title: "Első fény",
      body: "Az első küldetéseteket együtt zártátok.",
      unlocked: done.size >= 1,
    },
    {
      id: "hidfo",
      title: "Hídfő",
      body: "Átmentetek a Lánchídon.",
      unlocked: visited.has("lanchid"),
    },
    {
      id: "romok",
      title: "Romok között",
      body: "Voltatok egy romkocsmában.",
      unlocked: visited.has("romkocsma"),
    },
    {
      id: "hegyteto",
      title: "Hegytető",
      body: "Fent voltatok a Gellért-hegyen.",
      unlocked: visited.has("gellert"),
    },
    {
      id: "naplo",
      title: "Közös lap",
      body: "Van már egy közös emléketek.",
      unlocked: input.journalCount >= 1,
    },
    {
      id: "meglepetes",
      title: "Meglepetés",
      body: "Egy rejtett küldetés napvilágra került.",
      unlocked: input.acceptedSurprises >= 1,
    },
    {
      id: "jaror",
      title: "Éjszakai járőr",
      body: "Három küldetést zártatok együtt.",
      unlocked: done.size >= 3,
    },
    {
      id: "szint",
      title: "Városi fény",
      body: "Elértétek a harmadik szintet.",
      unlocked: input.level >= 3,
    },
  ];
  return defs;
}
