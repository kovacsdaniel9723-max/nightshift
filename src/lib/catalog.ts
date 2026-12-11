export type MissionTemplate = {
  slug: string;
  title: string;
  placeName: string;
  body: string;
  lat: number;
  lng: number;
  xp: number;
};

export type SurprisePlace = {
  key: string;
  title: string;
  placeName: string;
  body: string;
  lat: number;
  lng: number;
  xp: number;
};

export const NIGHT_MISSIONS: MissionTemplate[] = [
  {
    slug: "bazilika",
    title: "Közös szó",
    placeName: "Szent István-bazilika",
    body: "Álljatok a bazilika elé, nézzetek fel a kupolára, és válasszatok egy közös szót az estére.",
    lat: 47.50093,
    lng: 19.05389,
    xp: 30,
  },
  {
    slug: "romkocsma",
    title: "Egy dal a romokban",
    placeName: "Szimpla Kert",
    body: "Térjetek be a Szimplába, a Kazinczy utcai romkocsmába. Igyatok valamit, és válasszatok egy dalt a mai estére.",
    lat: 47.49698,
    lng: 19.06336,
    xp: 45,
  },
  {
    slug: "parlament",
    title: "Fény a vízen",
    placeName: "Parlament",
    body: "A Kossuth tér felől nézzétek meg a kivilágított Parlamentet. Egy mondatban mondjátok el, milyen a Duna este.",
    lat: 47.50712,
    lng: 19.04559,
    xp: 40,
  },
  {
    slug: "lanchid",
    title: "Megállni a közepén",
    placeName: "Lánchíd",
    body: "Sétáljatok át a Lánchídon. A közepén álljatok meg, és mondjátok el, mi tetszik ma a másikban.",
    lat: 47.49899,
    lng: 19.04364,
    xp: 40,
  },
  {
    slug: "halaszbastya",
    title: "A hidak innen",
    placeName: "Halászbástya",
    body: "Menjetek fel a Halászbástyára. Keressetek egy pontot, ahonnan mindketten látjátok a hidakat.",
    lat: 47.50217,
    lng: 19.03483,
    xp: 50,
  },
  {
    slug: "var",
    title: "Egy pad a Várban",
    placeName: "Budai Vár",
    body: "A Budai Várban üljetek le egy padra. Találjatok ki egy következő közös estét, egyetlen mondatban.",
    lat: 47.49611,
    lng: 19.03956,
    xp: 45,
  },
  {
    slug: "gellert",
    title: "A hegy tetején",
    placeName: "Gellért-hegy",
    body: "Sétáljatok fel a Gellért-hegyre, a Citadelláig. Onnan mutassátok meg egymásnak a kedvenc hidatokat.",
    lat: 47.48694,
    lng: 19.04639,
    xp: 60,
  },
  {
    slug: "szabadsaghid",
    title: "Történet a hídon",
    placeName: "Szabadság híd",
    body: "Menjetek át a Szabadság hídon. A közepén cseréljetek egy apró történetet a hétről.",
    lat: 47.48556,
    lng: 19.05528,
    xp: 35,
  },
  {
    slug: "margitsziget",
    title: "Köszönet a lámpánál",
    placeName: "Margitsziget",
    body: "Sétáljatok be a Margitszigetre a zenélő kúthoz. Egy lámpa alatt mondjatok köszönetet a másiknak valamiért.",
    lat: 47.5262,
    lng: 19.0518,
    xp: 50,
  },
];

export const SURPRISE_PLACES: SurprisePlace[] = [
  {
    key: "erzsebet-hid",
    title: "Átölelni a hídfőnél",
    placeName: "Erzsébet híd",
    body: "Sétáljatok át az Erzsébet hídon, és a pesti hídfőnél öleljétek meg egymást.",
    lat: 47.49006,
    lng: 19.04889,
    xp: 40,
  },
  {
    key: "hosok-tere",
    title: "Egy hős a téren",
    placeName: "Hősök tere",
    body: "Álljatok a Hősök terén az oszlopok elé. Mondjatok egy hőst a másik életéből.",
    lat: 47.51496,
    lng: 19.07778,
    xp: 40,
  },
  {
    key: "opera",
    title: "Egy sor az Operánál",
    placeName: "Operaház",
    body: "Az Andrássy úton, az Operaház előtt hallgassátok a várost, aztán dúdoljatok egy sort bármiből.",
    lat: 47.50265,
    lng: 19.05837,
    xp: 35,
  },
  {
    key: "vigado",
    title: "Hajó a korzón",
    placeName: "Vigadó tér",
    body: "A Vigadónál, a Dunakorzón válasszatok egy hajót, és találjatok ki neki egy úticélt.",
    lat: 47.4959,
    lng: 19.0493,
    xp: 35,
  },
  {
    key: "instant",
    title: "Sarok az Instantban",
    placeName: "Instant-Fogas",
    body: "Az Instant-Fogasban, az Akácfa utcában keressetek egy nyugodt sarkot. Ki mosolygott ma először?",
    lat: 47.50042,
    lng: 19.06315,
    xp: 45,
  },
];

export function findSurprise(key: string): SurprisePlace | null {
  return SURPRISE_PLACES.find((place) => place.key === key) ?? null;
}
