import { BUDAPEST_PLACES as places } from "./places";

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
    ...places.bazilika,
    title: "Közös szó",
    body: "Álljatok a bazilika elé, nézzetek fel a kupolára, és válasszatok egy közös szót az estére.",
    xp: 30,
  },
  {
    slug: "romkocsma",
    ...places.romkocsma,
    title: "Egy dal a romokban",
    body: "Térjetek be a Szimplába, a Kazinczy utcai romkocsmába. Igyatok valamit, és válasszatok egy dalt a mai estére.",
    xp: 45,
  },
  {
    slug: "parlament",
    ...places.parlament,
    title: "Fény a vízen",
    body: "A Kossuth tér felől nézzétek meg a kivilágított Parlamentet. Egy mondatban mondjátok el, milyen a Duna este.",
    xp: 40,
  },
  {
    slug: "lanchid",
    ...places.lanchid,
    title: "Megállni a közepén",
    body: "Sétáljatok át a Lánchídon. A közepén álljatok meg, és mondjátok el, mi tetszik ma a másikban.",
    xp: 40,
  },
  {
    slug: "halaszbastya",
    ...places.halaszbastya,
    title: "A hidak innen",
    body: "Menjetek fel a Halászbástyára. Keressetek egy pontot, ahonnan mindketten látjátok a hidakat.",
    xp: 50,
  },
  {
    slug: "var",
    ...places.var,
    title: "Egy pad a Várban",
    body: "A Budai Várban üljetek le egy padra. Találjatok ki egy következő közös estét, egyetlen mondatban.",
    xp: 45,
  },
  {
    slug: "gellert",
    ...places.gellert,
    title: "A hegy tetején",
    body: "Sétáljatok fel a Gellért-hegyre, a Citadelláig. Onnan mutassátok meg egymásnak a kedvenc hidatokat.",
    xp: 60,
  },
  {
    slug: "szabadsaghid",
    ...places.szabadsaghid,
    title: "Történet a hídon",
    body: "Menjetek át a Szabadság hídon. A közepén cseréljetek egy apró történetet a hétről.",
    xp: 35,
  },
  {
    slug: "margitsziget",
    ...places.margitsziget,
    title: "Köszönet a lámpánál",
    body: "Sétáljatok be a Margitszigetre a zenélő kúthoz. Egy lámpa alatt mondjatok köszönetet a másiknak valamiért.",
    xp: 50,
  },
];

export const SURPRISE_PLACES: SurprisePlace[] = [
  {
    key: "erzsebet-hid",
    ...places["erzsebet-hid"],
    title: "Átölelni a hídfőnél",
    body: "Sétáljatok át az Erzsébet hídon, és a pesti hídfőnél öleljétek meg egymást.",
    xp: 40,
  },
  {
    key: "hosok-tere",
    ...places["hosok-tere"],
    title: "Egy hős a téren",
    body: "Álljatok a Hősök terén az oszlopok elé. Mondjatok egy hőst a másik életéből.",
    xp: 40,
  },
  {
    key: "opera",
    ...places.opera,
    title: "Egy sor az Operánál",
    body: "Az Andrássy úton, az Operaház előtt hallgassátok a várost, aztán dúdoljatok egy sort bármiből.",
    xp: 35,
  },
  {
    key: "vigado",
    ...places.vigado,
    title: "Hajó a korzón",
    body: "A Vigadónál, a Dunakorzón válasszatok egy hajót, és találjatok ki neki egy úticélt.",
    xp: 35,
  },
  {
    key: "instant",
    ...places.instant,
    title: "Sarok az Instantban",
    body: "Az Instant-Fogasban, az Akácfa utcában keressetek egy nyugodt sarkot. Ki mosolygott ma először?",
    xp: 45,
  },
];

export function findSurprise(key: string): SurprisePlace | null {
  return SURPRISE_PLACES.find((place) => place.key === key) ?? null;
}
