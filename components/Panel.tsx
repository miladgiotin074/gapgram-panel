"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { dayLabel, dayNum, fmt, when } from "@/components/format";
import type { Stats, View } from "@/components/types";

const LINKS: { href: string; view: View; label: string }[] = [
  { href: "/", view: "overview", label: "نمای کلی" },
  { href: "/installs", view: "installs", label: "نصب‌ها" },
  { href: "/sessions", view: "sessions", label: "سشن‌ها" },
];

const TITLES: Record<View, string> = {
  overview: "نمای کلی",
  installs: "نصب‌ها",
  sessions: "سشن‌های فعال",
};

export function Panel({ view }: { view: View }) {
  const router = useRouter();
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");

  async function load() {
    const response = await fetch("/api/stats", { cache: "no-store" });
    if (response.status === 401) {
      router.push("/login");
      return;
    }
    if (!response.ok) {
      setError("آمار خوانده نشد");
      return;
    }
    setStats((await response.json()) as Stats);
    setError("");
  }

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 15000);
    return () => window.clearInterval(timer);
  }, []);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  async function clearDemo() {
    if (!window.confirm("داده‌های نمونه پاک شود؟")) return;
    await fetch("/api/demo/clear", { method: "POST" });
    await load();
  }

  const installs = useMemo(() => {
    const items = stats?.recentInstalls || [];
    const needle = query.trim().toLowerCase();
    if (!needle) return items;
    return items.filter((item) => `${item.deviceId} ${item.platform} ${item.appVersion}`.toLowerCase().includes(needle));
  }, [stats, query]);

  const sessions = useMemo(() => {
    const items = stats?.sessions || [];
    const needle = query.trim().toLowerCase();
    if (!needle) return items;
    return items.filter((item) => `${item.deviceId} ${item.platform}`.toLowerCase().includes(needle));
  }, [stats, query]);

  const maxInstalls = Math.max(1, ...(stats?.series.map((day) => day.installs) || [1]));
  const delta = (stats?.totals.installsToday || 0) - (stats?.totals.installsYesterday || 0);

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="mark">پ</div>
          <div>
            <h1>پنل مدیریت</h1>
            <p>تلگرام غیررسمی</p>
          </div>
        </div>
        <nav className="nav">
          {LINKS.map((link) => (
            <Link key={link.href} href={link.href} className={link.view === view ? "active" : ""}>
              {link.label}
            </Link>
          ))}
        </nav>
        <button className="logout" type="button" onClick={() => void logout()}>خروج</button>
      </aside>
      <main className="main">
        <header className="top">
          <div>
            <h2>{TITLES[view]}</h2>
            <p>{stats ? `به‌روزرسانی ${when(stats.generatedAt)}` : "در حال خواندن آمار"}</p>
          </div>
        </header>
        {error ? <p className="error">{error}</p> : null}
        {stats?.demo ? (
          <div className="banner">
            <p>این اعداد نمونه‌اند تا شکل پنل را ببینید. اولین گزارش واقعی از اپ، جای آن‌ها را می‌گیرد.</p>
            <button type="button" onClick={() => void clearDemo()}>پاک کردن نمونه</button>
          </div>
        ) : null}
        {!stats ? <section className="card">در حال بارگذاری</section> : null}
        {stats && view === "overview" ? (
          <>
            <section className="stats">
              <article className="card">
                <p className="label">نصب‌ها</p>
                <p className="value">{fmt(stats.totals.installs)}</p>
                <p className="hint">{fmt(stats.totals.installsWeek)} نصب در ۷ روز اخیر</p>
              </article>
              <article className="card">
                <p className="label">نصب امروز</p>
                <p className="value">{fmt(stats.totals.installsToday)}</p>
                <p className="hint">{delta >= 0 ? `${fmt(delta)} بیشتر از دیروز` : `${fmt(Math.abs(delta))} کمتر از دیروز`}</p>
              </article>
              <article className="card">
                <p className="label">سشن فعال</p>
                <p className="value live">{fmt(stats.totals.activeSessions)}</p>
                <p className="hint">{fmt(stats.totals.sessions24h)} سشن در ۲۴ ساعت گذشته</p>
              </article>
            </section>
            <section className="grid">
              <article className="card">
                <h3 className="section-title">نصب ۱۴ روز اخیر</h3>
                <div className="bars">
                  {stats.series.map((day) => (
                    <div className="bar-col" key={day.date} title={`${dayLabel(day.date)}: ${fmt(day.installs)}`}>
                      <div className="bar" style={{ height: `${Math.max(6, (day.installs / maxInstalls) * 150)}px` }} />
                      <span>{dayNum(day.date)}</span>
                    </div>
                  ))}
                </div>
              </article>
              <article className="card">
                <h3 className="section-title">پلتفرم نصب</h3>
                <div className="split">
                  {stats.platforms.map((item) => (
                    <div key={item.name}>
                      <div className="row">
                        <strong>{item.name}</strong>
                        <span>{fmt(item.count)}</span>
                      </div>
                      <div className="meter"><span style={{ width: `${(item.count / Math.max(1, stats.totals.installs)) * 100}%` }} /></div>
                    </div>
                  ))}
                  {stats.platforms.length === 0 ? <p className="empty">هنوز نصبی ثبت نشده است.</p> : null}
                </div>
              </article>
            </section>
            <article className="card" style={{ marginTop: 14 }}>
                <h3 className="section-title">سشن‌های تازه</h3>
                <div className="split">
                  {stats.sessions.slice(0, 6).map((item) => (
                    <div className="row" key={item.deviceId}>
                      <span>{item.deviceId}</span>
                      <span className={item.active ? "pill" : "pill idle"}><i className="dot" />{item.active ? "فعال" : when(item.lastSeen)}</span>
                    </div>
                  ))}
                  {stats.sessions.length === 0 ? <p className="empty">سشنی ثبت نشده است.</p> : null}
                </div>
            </article>
          </>
        ) : null}
        {stats && view === "installs" ? (
          <section className="card">
            <div className="tools">
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="جستجوی شناسه، نسخه یا پلتفرم" />
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>شناسه نصب</th><th>نسخه</th><th>پلتفرم</th><th>زمان</th></tr>
                </thead>
                <tbody>
                  {installs.map((item) => (
                    <tr key={item.deviceId}>
                      <td>{item.deviceId}</td>
                      <td>{item.appVersion}</td>
                      <td>{item.platform}</td>
                      <td>{when(item.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {installs.length === 0 ? <p className="empty">نصبی برای نمایش نیست.</p> : null}
            </div>
          </section>
        ) : null}
        {stats && view === "sessions" ? (
          <section className="card">
            <div className="tools">
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="جستجوی سشن" />
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>دستگاه</th><th>وضعیت</th><th>نسخه</th><th>پلتفرم</th><th>آخرین بازدید</th></tr>
                </thead>
                <tbody>
                  {sessions.map((item) => (
                    <tr key={item.deviceId}>
                      <td>{item.deviceId}</td>
                      <td><span className={item.active ? "pill" : "pill idle"}><i className="dot" />{item.active ? "فعال" : "خاموش"}</span></td>
                      <td>{item.appVersion}</td>
                      <td>{item.platform}</td>
                      <td>{when(item.lastSeen)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {sessions.length === 0 ? <p className="empty">سشنی ثبت نشده است.</p> : null}
            </div>
          </section>
        ) : null}
      </main>
    </div>
  );
}
