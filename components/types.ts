export type Stats = {
  demo: boolean;
  generatedAt: string;
  totals: {
    installs: number;
    installsToday: number;
    installsYesterday: number;
    installsWeek: number;
    activeSessions: number;
    sessions24h: number;
    totalSessions: number;
  };
  series: { date: string; installs: number }[];
  platforms: { name: string; count: number }[];
  versions: { name: string; count: number }[];
  sessions: {
    deviceId: string;
    appVersion: string;
    platform: string;
    createdAt: string;
    lastSeen: string;
    active: boolean;
    recent: boolean;
  }[];
  recentInstalls: { deviceId: string; appVersion: string; platform: string; createdAt: string }[];
};

export type View = "overview" | "installs" | "sessions";
