"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { CityMap } from "@/components/city-map";
import { Icon } from "@/components/icon";
import { findSurprise, NIGHT_MISSIONS, SURPRISE_PLACES } from "@/lib/catalog";
import { GameError } from "@/lib/errors";
import {
  acceptShared,
  createSharedPair,
  joinSharedPair,
  journalShared,
  loadShared,
  markShared,
  parsePairCode,
  surpriseShared,
} from "@/lib/remote-store";
import { BASE_PATH, SITE_URL } from "@/lib/site";
import type { PublicMission, PublicState } from "@/lib/types";

const SESSION_KEY = "nightshift.session.v1";
type Session = { inviteCode: string; playerId: string };
type InstallPrompt = Event & { prompt: () => Promise<void> };
type Screen = "missions" | "map" | "history";
type Filter = "all" | "received" | "sent" | "done";
type Panel = "pair" | "new" | null;
const tones = ["pink", "amber", "cyan"] as const;

function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<Session>;
    const inviteCode = parsePairCode(data.inviteCode);
    if (!inviteCode || typeof data.playerId !== "string" || !/^[0-9a-f-]{36}$/.test(data.playerId)) return null;
    return { inviteCode, playerId: data.playerId };
  } catch {
    return null;
  }
}

function saveSession(session: Session) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

function formatWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("hu-HU", {
    timeZone: "Europe/Budapest",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function HomeClient() {
  const [session, setSession] = useState<Session | null>(null);
  const [state, setState] = useState<PublicState | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [armLeave, setArmLeave] = useState(false);
  const [note, setNote] = useState("");
  const [memory, setMemory] = useState("");
  const [placeKey, setPlaceKey] = useState(SURPRISE_PLACES[0]?.key ?? "");
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt | null>(null);
  const [screen, setScreen] = useState<Screen>("missions");
  const [filter, setFilter] = useState<Filter>("all");
  const [panel, setPanel] = useState<Panel>(null);
  const [zoom, setZoom] = useState(1);
  const [clock, setClock] = useState("Helyi idő");
  const lock = useRef(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPrompt);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register(BASE_PATH + "/sw.js", { scope: BASE_PATH + "/" });
    const tick = () => {
      setClock("Helyi idő · " + new Intl.DateTimeFormat("hu-HU", { timeZone: "Europe/Budapest", hour: "2-digit", minute: "2-digit" }).format(new Date()));
    };
    tick();
    const clockId = window.setInterval(tick, 30000);
    const saved = loadSession();
    if (!saved) {
      return () => {
        window.removeEventListener("beforeinstallprompt", onPrompt);
        window.clearInterval(clockId);
      };
    }
    setSession(saved);
    let cancel = false;
    loadShared(saved.inviteCode, saved.playerId)
      .then((next) => { if (!cancel) setState(next); })
      .catch((reason: unknown) => {
        if (cancel) return;
        if (reason instanceof GameError && reason.status === 401) {
          localStorage.removeItem(SESSION_KEY);
          setSession(null);
        } else {
          setError(reason instanceof Error ? reason.message : "Váratlan hiba.");
        }
      });
    return () => {
      cancel = true;
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.clearInterval(clockId);
    };
  }, []);

  useEffect(() => {
    if (!session) return;
    let cancel = false;
    const timer = window.setInterval(() => {
      if (cancel || lock.current || document.hidden) return;
      void loadShared(session.inviteCode, session.playerId).then((next) => { if (!cancel) setState(next); }).catch(() => undefined);
    }, 8000);
    return () => { cancel = true; window.clearInterval(timer); };
  }, [session]);

  useEffect(() => {
    document.body.dataset.view = screen;
  }, [screen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (panel && !dialog.open) dialog.showModal();
    if (!panel && dialog.open) dialog.close();
  }, [panel]);

  async function run(action: () => Promise<void>) {
    if (lock.current) return false;
    lock.current = true;
    setError("");
    setPending(true);
    try {
      await action();
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Váratlan hiba.");
      return false;
    } finally {
      lock.current = false;
      setPending(false);
    }
  }

  const you = state?.players.find((player) => player.isYou);
  const other = state?.players.find((player) => !player.isYou);
  const missions = state?.missions ?? NIGHT_MISSIONS.map((mission) => ({
    id: mission.slug,
    sealed: false,
    isSurprise: false,
    title: mission.title,
    placeName: mission.placeName,
    body: mission.body,
    lat: mission.lat,
    lng: mission.lng,
    xpReward: mission.xp,
    authorName: null,
    accepted: true,
    youMarked: false,
    partnerMarked: false,
    complete: false,
  }));
  const activeCount = state ? missions.filter((mission) => !mission.complete && !mission.sealed).length : missions.length;
  const doneCount = state ? missions.filter((mission) => mission.complete).length : 0;
  const xp = state?.xp ?? 0;
  const visible = missions.filter((mission) => {
    if (screen === "history" || filter === "done") return mission.complete;
    if (!state) return filter === "all";
    if (mission.complete) return false;
    if (filter === "received") return mission.isSurprise && mission.authorName !== you?.displayName;
    if (filter === "sent") return mission.isSurprise && mission.authorName === you?.displayName;
    return true;
  });
  const pins = missions.flatMap((mission) => {
    if (mission.sealed || mission.lat == null || mission.lng == null || !mission.placeName) return [];
    return [{ id: mission.id, name: mission.placeName, lat: mission.lat, lng: mission.lng, done: mission.complete }];
  });

  function openNew() {
    setPanel("new");
  }

  const chosen = findSurprise(placeKey);

  return (
    <>
      <aside className="sidebar">
        <button className="brand" type="button" onClick={() => setScreen("missions")}>
          <span className="brand-mark"><Icon name="zap" /></span>
          <span><strong>NIGHTSHIFT</strong><small>BUDAPEST</small></span>
        </button>
        <div className="nav-caption">MENÜ</div>
        <nav aria-label="Főmenü">
          <button className={screen === "missions" ? "nav-link active" : "nav-link"} type="button" onClick={() => setScreen("missions")}><Icon name="target" />Küldetések</button>
          <button className={screen === "map" ? "nav-link active" : "nav-link"} type="button" onClick={() => setScreen("map")}><Icon name="map" />Térkép</button>
          <button className={screen === "history" ? "nav-link active" : "nav-link"} type="button" onClick={() => setScreen("history")}><Icon name="history" />Előzmények</button>
        </nav>
        <div className="nav-caption team-caption">CSAPAT</div>
        <nav>
          <button className="nav-link" type="button" onClick={() => setPanel("pair")}><Icon name="users" />Telefon párosítása</button>
        </nav>
        <div className="sidebar-foot">
          <div className="city-status"><span className="live-dot" /><span><strong>Budapest</strong><small>{clock}</small></span><Icon name="map-pin" /></div>
          <div className="profile">
            <span className="avatar">{(you?.displayName || "N").slice(0, 1).toUpperCase()}</span>
            <span><strong>{you?.displayName || "Nightshift"}</strong><small>{session ? "Küldetésnapló" : "Mintaküldetések"}</small></span>
          </div>
          <a className="install-link" href={SITE_URL} onClick={(event) => { if (!installPrompt) return; event.preventDefault(); void installPrompt.prompt(); }}>mobil app letöltése</a>
        </div>
      </aside>
      <div className="shell">
        <header className="topbar">
          <div className="crumb">
            <Icon name="grid" />
            <span>Irányítópult</span>
            <span className="slash">/</span>
            <strong>{screen === "map" ? "Térkép" : screen === "history" ? "Előzmények" : "Küldetések"}</strong>
            <span className="mobile-brand">NIGHTSHIFT<span> BUDAPEST</span></span>
          </div>
          <div className="top-actions">
            <button className="pair-btn" type="button" onClick={() => setPanel("pair")}><Icon name="link" />{session ? "Párosítva" : "Párosítás"}</button>
          </div>
        </header>
        <main>
          <section className="hero">
            <div className="hero-content">
              <div className="hero-kicker"><Icon name="map-pin" /> BUDAPEST, HU</div>
              <h1>KÜLDETÉS<span>NAPLÓ</span></h1>
              <p>A hétköznapokból küldetés. A város a tiétek.</p>
              <button className="primary" type="button" onClick={openNew}><Icon name="plus" /> Új küldetés</button>
            </div>
          </section>
          <section className="stats" aria-label="Küldetések összesítése">
            <button className="stat pink" type="button" onClick={() => { setScreen("missions"); setFilter("all"); }}><span className="stat-icon"><Icon name="target" /></span><span><small>Aktív küldetések</small><strong>{activeCount}</strong></span></button>
            <button className="stat cyan" type="button" onClick={() => setScreen("history")}><span className="stat-icon"><Icon name="circle-check" /></span><span><small>Teljesítve</small><strong>{doneCount}</strong></span></button>
            <button className="stat amber" type="button" onClick={() => setScreen("history")}><span className="stat-icon"><Icon name="trophy" /></span><span><small>Összegyűjtött XP</small><strong>{xp} <em>XP</em></strong></span></button>
          </section>
          <div className="dashboard">
            <section className="mission-section">
              <div className="section-title">
                <h2>{screen === "history" ? "TELJESÍTETT KÜLDETÉSEK" : "KÜLDETÉSEK"}</h2>
                <button className="text-btn" type="button" onClick={openNew}><Icon name="plus" /> Új küldetés</button>
              </div>
              <div className="filters">
                {(["all", "received", "sent", "done"] as Filter[]).map((item) => (
                  <button key={item} type="button" className={filter === item ? "selected" : ""} onClick={() => { setFilter(item); if (item === "done") setScreen("history"); else if (screen === "history") setScreen("missions"); }}>
                    {item === "all" ? "Összes" : item === "received" ? "Kapott" : item === "sent" ? "Elküldött" : "Teljesítve"}
                  </button>
                ))}
              </div>
              <div className="mission-list">
                {visible.length === 0 ? <div className="empty">Ebben a nézetben még nincs küldetés.</div> : null}
                {visible.map((mission, index) => (
                  <MissionCard
                    key={mission.id}
                    mission={mission}
                    tone={tones[index % tones.length]}
                    paired={Boolean(session)}
                    pending={pending}
                    onOpen={() => { if (!session) setPanel("pair"); }}
                    onAccept={() => { if (!session) return; void run(async () => setState(await acceptShared(session.inviteCode, session.playerId, mission.id))); }}
                    onMark={() => { if (!session) return; void run(async () => setState(await markShared(session.inviteCode, session.playerId, mission.id))); }}
                  />
                ))}
              </div>
              {screen === "history" && state ? (
                <div className="journal-block">
                  <div className="section-title"><h2>KÖZÖS NAPLÓ</h2></div>
                  <div className="journal-list">
                    {state.journal.length === 0 ? <div className="empty">Még nincs bejegyzés.</div> : null}
                    {state.journal.map((entry) => (
                      <article key={entry.id} className="journal-entry">
                        <strong>{entry.authorName}</strong>
                        <small>{formatWhen(entry.createdAt)}</small>
                        <p>{entry.body}</p>
                      </article>
                    ))}
                  </div>
                  <form className="form-grid" style={{ marginTop: 12 }} onSubmit={(event) => {
                    event.preventDefault();
                    if (!session) return;
                    void run(async () => {
                      setState(await journalShared(session.inviteCode, session.playerId, memory));
                      setMemory("");
                    });
                  }}>
                    <label className="field">Emlék<textarea value={memory} maxLength={400} onChange={(event) => setMemory(event.target.value)} /></label>
                    <button className="primary" type="submit" disabled={pending}>Bejegyzés</button>
                  </form>
                </div>
              ) : null}
            </section>
            <section className="map-section">
              <div className="section-title">
                <h2>BUDAPEST TÉRKÉP</h2>
                <button className="text-btn" id="map-open" type="button" onClick={() => setScreen("map")}><Icon name="expand" /> Nagyítás</button>
              </div>
              <div className="map-card">
                <div className="map">
                  <div className="map-stage" style={{ transform: "scale(" + zoom + ")" }}>
                    <CityMap pins={pins} onSelect={(id) => { if (!/^[0-9a-z-]{2,40}$/i.test(id)) return; document.getElementById("m-" + id)?.scrollIntoView({ behavior: "smooth", block: "center" }); setScreen("missions"); }} />
                  </div>
                  <div className="map-controls">
                    <button type="button" aria-label="Térkép nagyítása" onClick={() => setZoom((value) => Math.min(1.4, value + 0.15))}><Icon name="plus" /></button>
                    <button type="button" aria-label="Térkép kicsinyítése" onClick={() => setZoom((value) => Math.max(1, value - 0.15))}><Icon name="minus" /></button>
                    <button type="button" aria-label="Térkép visszaállítása" onClick={() => setZoom(1)}><Icon name="crosshair" /></button>
                  </div>
                </div>
                <div className="map-foot"><span><i /><strong>{pins.length} helyszín</strong></span><span><Icon name="map-pin" /> Budapest, Magyarország</span></div>
              </div>
              <button className="partner-card" type="button" onClick={() => setPanel("pair")}>
                <span className="partner-icon"><Icon name="users" /></span>
                <span><strong>{other ? "Párosított telefonok" : "Játsszatok ketten"}</strong><small>{other ? you?.displayName + " és " + other.displayName : "Küldjetek egymásnak küldetéseket."}</small></span>
                <Icon name="chevron-right" />
              </button>
            </section>
          </div>
        </main>
      </div>
      <nav className="mobile-nav" aria-label="Mobil főmenü">
        <button className={screen === "missions" ? "active" : ""} type="button" onClick={() => setScreen("missions")}><Icon name="target" />Küldetések</button>
        <button className={screen === "map" ? "active" : ""} type="button" onClick={() => setScreen("map")}><Icon name="map" />Térkép</button>
        <button className="mobile-new" type="button" aria-label="Új küldetés" onClick={openNew}><Icon name="plus" /></button>
        <button className={screen === "history" ? "active" : ""} type="button" onClick={() => setScreen("history")}><Icon name="history" />Előzmények</button>
        <button type="button" onClick={() => setPanel("pair")}><Icon name="users" />Csapat</button>
      </nav>
      <dialog ref={dialogRef} onClose={() => setPanel(null)}>
        <div id="dialog-body">
          <div className="dialog-head">
            <h2 className="dialog-title">{panel === "new" ? "ÚJ KÜLDETÉS" : "TELEFON PÁROSÍTÁSA"}</h2>
            <button className="icon-btn" type="button" aria-label="Bezárás" onClick={() => setPanel(null)}><Icon name="x" /></button>
          </div>
          {panel === "pair" && !session ? (
            <>
              <p className="dialog-copy">Hozz létre meghívót az első telefonon, majd a másikon add meg a kódot.</p>
              <form className="form-grid" onSubmit={(event: FormEvent<HTMLFormElement>) => {
                event.preventDefault();
                const name = String(new FormData(event.currentTarget).get("displayName") ?? "");
                void run(async () => {
                  const data = await createSharedPair(name);
                  const next = { inviteCode: data.state.inviteCode, playerId: data.playerId };
                  saveSession(next);
                  setSession(next);
                  setState(data.state);
                });
              }}>
                <label className="field">A neved<input name="displayName" maxLength={32} autoComplete="nickname" required /></label>
                <button className="primary" type="submit" disabled={pending}><Icon name="link" /> Párosító kód létrehozása</button>
              </form>
              <form className="form-grid" style={{ marginTop: 16 }} onSubmit={(event: FormEvent<HTMLFormElement>) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                void run(async () => {
                  const data = await joinSharedPair(String(form.get("inviteCode") ?? ""), String(form.get("displayName") ?? ""));
                  const next = { inviteCode: data.state.inviteCode, playerId: data.playerId };
                  saveSession(next);
                  setSession(next);
                  setState(data.state);
                  setPanel(null);
                });
              }}>
                <label className="field">Párosító kód<input name="inviteCode" maxLength={12} autoCapitalize="characters" autoComplete="off" required /></label>
                <label className="field">A neved<input name="displayName" maxLength={32} autoComplete="nickname" required /></label>
                <button className="secondary" type="submit" disabled={pending}>Csatlakozás</button>
              </form>
            </>
          ) : null}
          {panel === "pair" && session && state ? (
            <>
              <p className="dialog-copy">A másik telefonon nyisd meg ugyanezt az appot, és add meg a kódot.</p>
              <div className="pair-code">{state.inviteCode}</div>
              <div className="form-actions">
                <button className="primary" type="button" onClick={() => { void navigator.clipboard.writeText(state.inviteCode).then(() => setCopied(true)); }}><Icon name="copy" /> {copied ? "Másolva" : "Kód másolása"}</button>
                <button className="secondary" type="button" onClick={() => {
                  if (!armLeave) { setArmLeave(true); return; }
                  localStorage.removeItem(SESSION_KEY);
                  setSession(null);
                  setState(null);
                  setArmLeave(false);
                  setPanel(null);
                }}>{armLeave ? "Igen, ezen a telefonon" : "Kapcsolat bontása ezen a telefonon"}</button>
              </div>
            </>
          ) : null}
          {panel === "new" && !session ? (
            <>
              <p className="dialog-copy">Egy rejtett küldetést a párod kap meg. Előbb kösd össze a két telefont.</p>
              <form className="form-grid" onSubmit={(event: FormEvent<HTMLFormElement>) => {
                event.preventDefault();
                const name = String(new FormData(event.currentTarget).get("displayName") ?? "");
                void run(async () => {
                  const data = await createSharedPair(name);
                  const next = { inviteCode: data.state.inviteCode, playerId: data.playerId };
                  saveSession(next);
                  setSession(next);
                  setState(data.state);
                });
              }}>
                <label className="field">A neved<input name="displayName" maxLength={32} autoComplete="nickname" required /></label>
                <button className="primary" type="submit" disabled={pending}><Icon name="link" /> Párosító kód létrehozása</button>
              </form>
            </>
          ) : null}
          {panel === "new" && session && chosen ? (
            <form className="form-grid" onSubmit={(event) => {
              event.preventDefault();
              void run(async () => {
                setState(await surpriseShared(session.inviteCode, session.playerId, placeKey, note));
                setNote("");
                setPanel(null);
              });
            }}>
              <p className="dialog-copy">Válassz egy budapesti helyet. A párod a részleteket csak akkor látja, ha elfogadja.</p>
              <div className="quest-picks">
                {SURPRISE_PLACES.map((place) => (
                  <button key={place.key} type="button" className={place.key === placeKey ? "quest-pick selected" : "quest-pick"} onClick={() => setPlaceKey(place.key)}>
                    <strong>{place.placeName}</strong>
                    <small>{place.title} · +{place.xp} XP</small>
                  </button>
                ))}
              </div>
              <div className="quest-preview">
                <strong>{chosen.title}</strong>
                <p>{chosen.body}</p>
                <span className="xp">+{chosen.xp} XP</span>
              </div>
              <label className="field">Saját mondat<textarea value={note} maxLength={180} onChange={(event) => setNote(event.target.value)} /></label>
              <button className="primary" type="submit" disabled={pending}><Icon name="heart" /> Elrejtem a páromnak</button>
            </form>
          ) : null}
          <p className="form-error" role="alert">{error}</p>
          <a className="install-link" href={SITE_URL} onClick={(event) => { if (!installPrompt) return; event.preventDefault(); void installPrompt.prompt(); }}>mobil app letöltése</a>
        </div>
      </dialog>
      {error && !panel ? <div id="toast" role="status">{error}</div> : null}
    </>
  );
}

function MissionCard({
  mission,
  tone,
  paired,
  pending,
  onOpen,
  onAccept,
  onMark,
}: {
  mission: PublicMission;
  tone: "pink" | "amber" | "cyan";
  paired: boolean;
  pending: boolean;
  onOpen: () => void;
  onAccept: () => void;
  onMark: () => void;
}) {
  const sealed = mission.sealed;
  const badge = mission.complete
    ? "Teljesítve"
    : sealed
      ? "Rejtett"
      : mission.partnerMarked && !mission.youMarked
        ? "Rád vár"
        : mission.youMarked
          ? "Párodra vár"
          : "Nyitott";
  const canMark = paired && !sealed && !mission.complete && !mission.youMarked && (!mission.isSurprise || mission.accepted);
  return (
    <article className={"mission " + tone} id={"m-" + mission.id}>
      <div className="mission-top">
        <span className="mission-icon"><Icon name={sealed ? "heart" : mission.complete ? "circle-check" : "target"} /></span>
        <span className="mission-name">
          <strong>{sealed ? "REJTETT KÜLDETÉS" : mission.title}</strong>
          <small>{sealed ? (mission.authorName ? mission.authorName + " hagyta" : "A párod hagyta") : mission.isSurprise ? "Elküldött küldetés" : mission.placeName}</small>
        </span>
        <span className="badge">{badge}</span>
      </div>
      {mission.body ? <p>{mission.body}</p> : null}
      <div className="mission-foot">
        <span><Icon name="map-pin" />{sealed ? "Rejtett hely" : mission.placeName}</span>
        {mission.xpReward != null ? <span className="xp"><Icon name="zap" />+{mission.xpReward} XP</span> : <span className="xp"><Icon name="zap" />Rejtett</span>}
      </div>
      {sealed ? <button className="primary" type="button" style={{ marginTop: 10 }} disabled={pending} onClick={onAccept}>Kibontom</button> : null}
      {canMark ? <button className="primary" type="button" style={{ marginTop: 10 }} disabled={pending} onClick={onMark}>Kész vagyok</button> : null}
      {!paired ? <button className="text-btn" type="button" onClick={onOpen}>Ezt ketten játsszátok</button> : null}
    </article>
  );
}
