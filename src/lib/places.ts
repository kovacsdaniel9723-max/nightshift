export const BUDAPEST_PLACES = {
  bazilika: { placeName: "Szent István-bazilika", lat: 47.50093, lng: 19.05389 },
  romkocsma: { placeName: "Szimpla Kert", lat: 47.49698, lng: 19.06336 },
  parlament: { placeName: "Parlament", lat: 47.50712, lng: 19.04559 },
  lanchid: { placeName: "Lánchíd", lat: 47.49899, lng: 19.04364 },
  halaszbastya: { placeName: "Halászbástya", lat: 47.50217, lng: 19.03483 },
  var: { placeName: "Budai Vár", lat: 47.49611, lng: 19.03956 },
  gellert: { placeName: "Gellért-hegy", lat: 47.48694, lng: 19.04639 },
  szabadsaghid: { placeName: "Szabadság híd", lat: 47.48556, lng: 19.05528 },
  margitsziget: { placeName: "Margitsziget", lat: 47.5262, lng: 19.0518 },
  "erzsebet-hid": { placeName: "Erzsébet híd", lat: 47.49006, lng: 19.04889 },
  "hosok-tere": { placeName: "Hősök tere", lat: 47.51496, lng: 19.07778 },
  opera: { placeName: "Operaház", lat: 47.50265, lng: 19.05837 },
  vigado: { placeName: "Vigadó tér", lat: 47.4959, lng: 19.0493 },
  instant: { placeName: "Instant-Fogas", lat: 47.50042, lng: 19.06315 },
} as const;

export function findPlace(name: string) {
  const normalize = (text: string) => text.normalize("NFC").toLocaleLowerCase("hu-HU");
  const selected = Object.entries(BUDAPEST_PLACES).find(([, place]) => normalize(place.placeName) === normalize(name));
  return selected ? { key: selected[0], ...selected[1] } : null;
}
