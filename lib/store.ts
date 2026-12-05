import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";

export const ACTIVE_MS = 15 * 60 * 1000;

export type Install = {
  deviceId: string;
  appVersion: string;
  platform: string;
  createdAt: string;
};

export type Session = {
  deviceId: string;
  appVersion: string;
  platform: string;
  createdAt: string;
  lastSeen: string;
};

export type Store = {
  demo: boolean;
  installs: Install[];
  sessions: Session[];
};

export type IngestEvent =
  | { type: "install"; deviceId: string; appVersion: string; platform: string }
  | { type: "heartbeat"; deviceId: string; appVersion: string; platform: string };

const file = path.join(process.cwd(), "data", "store.json");

let chain: Promise<unknown> = Promise.resolve();

function locked<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn);
  chain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

function seed(): Store {
  const now = Date.now();
  const versions = ["10.14.5", "10.15.0", "10.15.1"];
  const installs: Install[] = [];
  let n = 0;
  for (let day = 13; day >= 0; day--) {
    const count = day === 0 ? 14 : 4 + ((day * 3) % 9);
    for (let i = 0; i < count; i++) {
      n += 1;
      const ts = now - day * 86_400_000 - (i * 37 + day) * 60_000;
      installs.push({
        deviceId: `and-${n.toString(16).padStart(6, "0")}`,
        appVersion: versions[n % versions.length],
        platform: n % 11 === 0 ? "android-x86" : "android",
        createdAt: new Date(ts).toISOString(),
      });
    }
  }

  const sessions: Session[] = installs.slice(-40).map((install, index) => {
    const lastSeen =
      index < 12
        ? now - (index + 1) * 60_000
        : index < 28
          ? now - (2 + index) * 3_600_000
          : now - (2 + index) * 86_400_000;
    return {
      deviceId: install.deviceId,
      appVersion: install.appVersion,
      platform: install.platform,
      createdAt: install.createdAt,
      lastSeen: new Date(lastSeen).toISOString(),
    };
  });

  return { demo: true, installs, sessions };
}

async function read(): Promise<Store> {
  try {
    const parsed = JSON.parse(await readFile(file, "utf8")) as Store;
    if (!Array.isArray(parsed.installs) || !Array.isArray(parsed.sessions)) {
      throw new Error("invalid store");
    }
    return { demo: Boolean(parsed.demo), installs: parsed.installs, sessions: parsed.sessions };
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException).code === "ENOENT";
    if (!missing && !(error instanceof SyntaxError) && !(error instanceof Error && error.message === "invalid store")) {
      throw error;
    }
    const seeded = seed();
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(seeded, null, 2));
    return seeded;
  }
}

async function write(store: Store) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(store));
}

function dropDemo(store: Store) {
  if (!store.demo) return;
  store.demo = false;
  store.installs = [];
  store.sessions = [];
}

function touchSession(store: Store, deviceId: string, appVersion: string, platform: string, seen: string) {
  const found = store.sessions.find((session) => session.deviceId === deviceId);
  if (found) {
    found.lastSeen = seen;
    found.appVersion = appVersion;
    found.platform = platform;
    return;
  }
  store.sessions.push({ deviceId, appVersion, platform, createdAt: seen, lastSeen: seen });
}

export function applyEvent(store: Store, event: IngestEvent, seen = new Date().toISOString()) {
  if (event.type === "install") {
    if (!store.installs.some((install) => install.deviceId === event.deviceId)) {
      store.installs.push({
        deviceId: event.deviceId,
        appVersion: event.appVersion,
        platform: event.platform,
        createdAt: seen,
      });
    }
    touchSession(store, event.deviceId, event.appVersion, event.platform, seen);
    return;
  }
  touchSession(store, event.deviceId, event.appVersion, event.platform, seen);
}

export function readStore() {
  return locked(() => read());
}

export function mutateStore<T>(fn: (store: Store) => T) {
  return locked(async () => {
    const store = await read();
    const result = fn(store);
    await write(store);
    return result;
  });
}

export function ingest(events: IngestEvent[]) {
  return mutateStore((store) => {
    dropDemo(store);
    const seen = new Date().toISOString();
    for (const event of events) applyEvent(store, event, seen);
    return { demo: store.demo, accepted: events.length };
  });
}

export function clearDemo() {
  return mutateStore((store) => {
    store.demo = false;
    store.installs = [];
    store.sessions = [];
    return { ok: true };
  });
}

export function tehranDay(ts: number) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(ts));
}

export function buildStats(store: Store) {
  const now = Date.now();
  const today = tehranDay(now);
  const yesterday = tehranDay(now - 86_400_000);
  const installsToday = store.installs.filter((item) => tehranDay(Date.parse(item.createdAt)) === today).length;
  const installsYesterday = store.installs.filter((item) => tehranDay(Date.parse(item.createdAt)) === yesterday).length;

  const series = Array.from({ length: 14 }, (_, index) => {
    const ts = now - (13 - index) * 86_400_000;
    const day = tehranDay(ts);
    return {
      date: day,
      installs: store.installs.filter((item) => tehranDay(Date.parse(item.createdAt)) === day).length,
    };
  });

  const sessions = [...store.sessions]
    .map((session) => {
      const age = now - Date.parse(session.lastSeen);
      return {
        ...session,
        active: age >= 0 && age < ACTIVE_MS,
        recent: age >= 0 && age < 86_400_000,
      };
    })
    .sort((a, b) => Date.parse(b.lastSeen) - Date.parse(a.lastSeen));

  const platforms = new Map<string, number>();
  const versions = new Map<string, number>();
  for (const install of store.installs) {
    platforms.set(install.platform, (platforms.get(install.platform) || 0) + 1);
    versions.set(install.appVersion, (versions.get(install.appVersion) || 0) + 1);
  }

  return {
    demo: store.demo,
    generatedAt: new Date(now).toISOString(),
    totals: {
      installs: store.installs.length,
      installsToday,
      installsYesterday,
      installsWeek: series.slice(-7).reduce((sum, day) => sum + day.installs, 0),
      activeSessions: sessions.filter((session) => session.active).length,
      sessions24h: sessions.filter((session) => session.recent).length,
      totalSessions: sessions.length,
    },
    series,
    platforms: [...platforms.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count),
    versions: [...versions.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count),
    sessions: sessions.slice(0, 200),
    recentInstalls: [...store.installs]
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, 200),
  };
}
