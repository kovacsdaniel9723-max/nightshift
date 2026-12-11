import { SITE_URL } from "./site";
import type { PublicMission } from "./types";

export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function nearestFirst<T extends { lat: number | null; lng: number | null }>(
  items: T[],
  lat: number,
  lng: number,
): T[] {
  return items
    .map((item, index) => ({
      item,
      index,
      km: item.lat == null || item.lng == null ? Number.POSITIVE_INFINITY : distanceKm(lat, lng, item.lat, item.lng),
    }))
    .sort((a, b) => a.km - b.km || a.index - b.index)
    .map((entry) => entry.item);
}

export function inviteUrl(code: string): string {
  return SITE_URL + "?code=" + encodeURIComponent(code);
}

export type SeenState = { sealed: string[]; partnerMarks: number; completes: number };

export function seenFrom(missions: PublicMission[]): SeenState {
  return {
    sealed: missions.filter((mission) => mission.sealed).map((mission) => mission.id).sort(),
    partnerMarks: missions.filter((mission) => mission.partnerMarked).length,
    completes: missions.filter((mission) => mission.complete).length,
  };
}

export function notices(seen: SeenState | null, next: SeenState): string[] {
  if (!seen) return [];
  const notes: string[] = [];
  const known = new Set(seen.sealed);
  if (next.sealed.some((id) => !known.has(id))) notes.push("Rejtett küldetés érkezett.");
  if (next.partnerMarks > seen.partnerMarks) notes.push("A párod kész egy küldetéssel.");
  if (next.completes > seen.completes) notes.push("Közös küldetés zárult.");
  return notes;
}
