"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { NIGHT_MISSIONS, SURPRISE_PLACES } from "@/lib/catalog";
import { GameError } from "@/lib/errors";
import { acceptShared, createSharedPair, joinSharedPair, journalShared, loadShared, markShared, parsePairCode, surpriseShared } from "@/lib/remote-store";
import { BASE_PATH, SITE_URL } from "@/lib/site";
import type { PublicMission, PublicState } from "@/lib/types";
import { CityMap } from "@/components/city-map";

const SESSION_KEY = "nightshift.session.v1";

type Session = { inviteCode: string; playerId: string };
type InstallPrompt = Event & { prompt: () => Promise<void> };

function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<Session>;
    const inviteCode = parsePairCode(data.inviteCode);
    if (!inviteCode || typeof data.playerId !== "string") return null;
    if (!/^[0-9a-f-]{36}$/.test(data.playerId)) return null;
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

function InstallLink({ prompt }: { prompt: InstallPrompt | null }) {
  return (
    <a
      className="ns-btn ghost ns-install"
      href={SITE_URL}
      onClick={(event) => {
        if (!prompt) return;
        event.preventDefault();
        void prompt.prompt();
      }}
    >
      mobil app letöltése
    </a>
  );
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
  const lock = useRef(false);

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPrompt);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register(BASE_PATH + "/sw.js", { scope: BASE_PATH + "/" });
    }
    const saved = loadSession();
    if (!saved) return () => window.removeEventListener("beforeinstallprompt", onPrompt);
    setSession(saved);
    let cancel = false;
    loadShared(saved.inviteCode, saved.playerId)
      .then((next) => {
        if (!cancel) setState(next);
      })
      .catch((reason: Error & { status?: number }) => {
        if (cancel) return;
        if (reason instanceof GameError && reason.status === 401) {
          localStorage.removeItem(SESSION_KEY);
          setSession(null);
        } else {
          setError(reason.message);
        }
      });
    return () => {
      cancel = true;
      window.removeEventListener("beforeinstallprompt", onPrompt);
    };
  }, []);

  useEffect(() => {
    if (!session) return;
    let cancel = false;
    const tick = () => {
      if (cancel || lock.current || document.hidden) return;
      void loadShared(session.inviteCode, session.playerId)
        .then((next) => {
          if (!cancel) setState(next);
        })
        .catch(() => undefined);
    };
    const timer = window.setInterval(tick, 8000);
    return () => {
      cancel = true;
      window.clearInterval(timer);
    };
  }, [session]);

  async function run(action: () => Promise<void>): Promise<boolean> {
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

  async function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await run(async () => {
      const data = await createSharedPair(String(form.get("displayName") ?? ""));
      const next = { inviteCode: data.state.inviteCode, playerId: data.playerId };
      saveSession(next);
      setSession(next);
      setState(data.state);
    });
  }

  async function onJoin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await run(async () => {
      const data = await joinSharedPair(String(form.get("inviteCode") ?? ""), String(form.get("displayName") ?? ""));
      const next = { inviteCode: data.state.inviteCode, playerId: data.playerId };
      saveSession(next);
      setSession(next);
      setState(data.state);
    });
  }

  async function refresh(action: () => Promise<PublicState>): Promise<boolean> {
    if (!session) return false;
    return run(async () => {
      setState(await action());
    });
  }

  if (session && !state) {
    return (
      <main className="ns-app">
        <p className="ns-eyebrow">Budapest</p>
        <p className="ns-brand">Nightshift</p>
        <InstallLink prompt={installPrompt} />
        <p>Nyitom az éjszakát…</p>
        {error ? <p className="ns-alert" role="alert">{error}</p> : null}
      </main>
    );
  }

  if (state && session) {
    return (
      <Dashboard
        state={state}
        error={error}
        pending={pending}
        copied={copied}
        armLeave={armLeave}
        note={note}
        memory={memory}
        placeKey={placeKey}
        onNote={setNote}
        onMemory={setMemory}
        onPlace={setPlaceKey}
        onMark={(id) => void refresh(() => markShared(session.inviteCode, session.playerId, id))}
        onAccept={(id) => void refresh(() => acceptShared(session.inviteCode, session.playerId, id))}
        onSurprise={() => {
          void refresh(() => surpriseShared(session.inviteCode, session.playerId, placeKey, note)).then((ok) => {
            if (ok) setNote("");
          });
        }}
        onJournal={() => {
          void refresh(() => journalShared(session.inviteCode, session.playerId, memory)).then((ok) => {
            if (ok) setMemory("");
          });
        }}
        installPrompt={installPrompt}
        onCopy={() => {
          void navigator.clipboard.writeText(state.inviteCode).then(
            () => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1600);
            },
            () => setCopied(false),
          );
        }}
        onLeave={() => {
          if (!armLeave) {
            setArmLeave(true);
            return;
          }
          localStorage.removeItem(SESSION_KEY);
          setSession(null);
          setState(null);
          setArmLeave(false);
        }}
      />
    );
  }

  return (
    <main className="ns-app">
      <header>
        <p className="ns-eyebrow">Budapest · éjszaka</p>
        <h1 className="ns-brand">Nightshift</h1>
        <p className="ns-lead">Két telefon, egy éjszaka.</p>
      </header>
      <InstallLink prompt={installPrompt} />
      {error ? <p className="ns-alert" role="alert">{error}</p> : null}
      <CityMap
        pins={NIGHT_MISSIONS.map((mission) => ({
          id: mission.slug,
          name: mission.placeName,
          lat: mission.lat,
          lng: mission.lng,
        }))}
      />
      <section className="ns-card">
        <h2>Pár indítása</h2>
        <form className="ns-stack" onSubmit={(event) => void onCreate(event)}>
          <label>
            A neved
            <input name="displayName" maxLength={32} autoComplete="nickname" required disabled={pending} />
          </label>
          <button className="ns-btn" type="submit" disabled={pending}>Pár indítása</button>
        </form>
      </section>
      <p className="ns-or">vagy</p>
      <section className="ns-card">
        <h2>Csatlakozás</h2>
        <form className="ns-stack" onSubmit={(event) => void onJoin(event)}>
          <label>
            Meghívó kód
            <input
              name="inviteCode"
              maxLength={12}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              required
              disabled={pending}
            />
          </label>
          <label>
            A neved
            <input name="displayName" maxLength={32} autoComplete="nickname" required disabled={pending} />
          </label>
          <button className="ns-btn" type="submit" disabled={pending}>Csatlakozom</button>
        </form>
      </section>
      <section className="ns-stack">
        <h2>A budapesti éjszaka</h2>
        {NIGHT_MISSIONS.map((mission) => (
          <article key={mission.slug} className="ns-place">
            <p className="ns-kicker">{mission.placeName}</p>
            <strong>{mission.title}</strong>
            <p>{mission.body}</p>
            <p className="ns-xp">+{mission.xp} XP</p>
          </article>
        ))}
      </section>
    </main>
  );
}

function Dashboard(props: {
  state: PublicState;
  error: string;
  pending: boolean;
  copied: boolean;
  armLeave: boolean;
  note: string;
  memory: string;
  placeKey: string;
  onNote: (value: string) => void;
  onMemory: (value: string) => void;
  onPlace: (value: string) => void;
  onMark: (id: string) => void;
  onAccept: (id: string) => void;
  onSurprise: () => void;
  onJournal: () => void;
  onCopy: () => void;
  onLeave: () => void;
  installPrompt: InstallPrompt | null;
}) {
  const { state } = props;
  const you = state.players.find((player) => player.isYou);
  const other = state.players.find((player) => !player.isYou);
  const names = other ? (you?.displayName ?? "") + " és " + other.displayName : (you?.displayName ?? "Nightshift");
  const width = state.levelSpan > 0 ? (state.levelCurrent / state.levelSpan) * 100 : 0;
  const pins = state.missions.flatMap((mission) => {
    if (mission.sealed || mission.lat == null || mission.lng == null || !mission.placeName) return [];
    return [{ id: mission.id, name: mission.placeName, lat: mission.lat, lng: mission.lng, done: mission.complete }];
  });
  return (
    <main className="ns-app">
      <header>
        <p className="ns-eyebrow">Nightshift · Budapest</p>
        <h1>{names}</h1>
        <p className="ns-lead">Közös szint {state.level} · {state.levelName}</p>
      </header>
      <InstallLink prompt={props.installPrompt} />
      {props.error ? <p className="ns-alert" role="alert">{props.error}</p> : null}
      <section className="ns-card">
        <div className="ns-codebar">
          <p className="ns-code">{state.inviteCode}</p>
          <button className="ns-btn ghost" type="button" onClick={props.onCopy}>{props.copied ? "Másolva" : "Másolás"}</button>
        </div>
        <div className="ns-people">
          {state.players.map((player) => (
            <span key={player.displayName}>{player.displayName}{player.isYou ? " · te" : ""}</span>
          ))}
          {!other ? <span>Várakozás a párodra</span> : null}
        </div>
        <div className="ns-meter">
          <div
            className="ns-bar"
            role="meter"
            aria-label="Szint előrehaladás"
            aria-valuemin={0}
            aria-valuemax={state.levelSpan}
            aria-valuenow={state.levelCurrent}
          >
            <span style={{ width: width + "%" }} />
          </div>
          <p className="ns-xp">{state.xp} közös XP</p>
        </div>
      </section>
      <CityMap
        pins={pins}
        onSelect={(id) => {
          if (!/^[0-9a-f-]{36}$/.test(id)) return;
          document.getElementById("m-" + id)?.scrollIntoView({ behavior: "smooth", block: "center" });
        }}
      />
      <section className="ns-stack">
        <h2>Küldetések</h2>
        {state.missions.map((mission) => (
          <MissionCard
            key={mission.id}
            mission={mission}
            waiting={!other}
            pending={props.pending}
            onMark={() => props.onMark(mission.id)}
            onAccept={() => props.onAccept(mission.id)}
          />
        ))}
      </section>
      <section className="ns-card">
        <h2>Rejtett küldetés</h2>
        <form
          className="ns-stack"
          onSubmit={(event) => {
            event.preventDefault();
            props.onSurprise();
          }}
        >
          <label>
            Hely
            <select value={props.placeKey} onChange={(event) => props.onPlace(event.target.value)} disabled={props.pending}>
              {SURPRISE_PLACES.map((place) => (
                <option key={place.key} value={place.key}>{place.placeName}</option>
              ))}
            </select>
          </label>
          <label>
            Üzenet
            <textarea
              value={props.note}
              maxLength={180}
              onChange={(event) => props.onNote(event.target.value)}
              disabled={props.pending}
            />
          </label>
          <button className="ns-btn" type="submit" disabled={props.pending}>Meglepetés elrejtése</button>
        </form>
      </section>
      <section className="ns-stack">
        <h2>Eredmények</h2>
        <ul className="ns-achievements">
          {state.achievements.map((item) => (
            <li key={item.id} className={item.unlocked ? "is-on" : "is-off"}>
              <span className="ns-mark" aria-hidden="true">{item.unlocked ? "●" : "○"}</span>
              <strong>{item.title}</strong>
              <em>{item.body}</em>
            </li>
          ))}
        </ul>
      </section>
      <section className="ns-card">
        <h2>Közös napló</h2>
        {state.journal.length === 0 ? <p className="ns-empty">Még nincs bejegyzés.</p> : null}
        {state.journal.map((entry) => (
          <article key={entry.id} className="ns-journal">
            <strong>{entry.authorName}</strong>
            <time dateTime={entry.createdAt}>{formatWhen(entry.createdAt)}</time>
            <p>{entry.body}</p>
          </article>
        ))}
        <form
          className="ns-stack"
          onSubmit={(event) => {
            event.preventDefault();
            props.onJournal();
          }}
        >
          <label>
            Emlék
            <textarea
              value={props.memory}
              maxLength={400}
              onChange={(event) => props.onMemory(event.target.value)}
              disabled={props.pending}
            />
          </label>
          <button className="ns-btn" type="submit" disabled={props.pending}>Bejegyzés</button>
        </form>
      </section>
      <button className="ns-btn ghost ns-leave" type="button" onClick={props.onLeave}>
        {props.armLeave ? "Igen, ezen a telefonon" : "Elfelejtem ezen a telefonon"}
      </button>
    </main>
  );
}

function MissionCard({
  mission,
  waiting,
  pending,
  onMark,
  onAccept,
}: {
  mission: PublicMission;
  waiting: boolean;
  pending: boolean;
  onMark: () => void;
  onAccept: () => void;
}) {
  if (mission.sealed) {
    return (
      <article className="ns-mission" id={"m-" + mission.id}>
        <p className="ns-kicker">Meglepetés</p>
        <h3>Rejtett küldetés</h3>
        <p>{mission.authorName ? mission.authorName + " hagyta." : "A párod hagyta."}</p>
        <button className="ns-btn" type="button" onClick={onAccept} disabled={pending}>Elfogadom</button>
      </article>
    );
  }
  const canMark = !mission.complete && !mission.youMarked && (!mission.isSurprise || mission.accepted);
  let status = "";
  if (mission.complete) status = "Közösen kész.";
  else if (mission.youMarked && waiting) status = "Számodra kész. A párod még nem érkezett.";
  else if (mission.youMarked) status = "Számodra kész. A párodra vár.";
  else if (mission.partnerMarked) status = "A párod kész.";
  else if (mission.isSurprise && !mission.accepted) status = "Rejtve, amíg a párod el nem fogadja.";
  return (
    <article className="ns-mission" id={"m-" + mission.id}>
      <p className="ns-kicker">{mission.placeName}</p>
      <h3>{mission.title}</h3>
      <p>{mission.body}</p>
      {mission.xpReward != null ? <p className="ns-xp">+{mission.xpReward} XP</p> : null}
      {status ? <p className="ns-status">{status}</p> : null}
      {canMark ? (
        <button className="ns-btn" type="button" onClick={onMark} disabled={pending}>Megcsináltam</button>
      ) : null}
    </article>
  );
}
