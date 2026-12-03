"use client";

import { useEffect, useState } from "react";

const API = process.env.NEXT_PUBLIC_GAPGRAM_API || "http://127.0.0.1:8787";

function formatTime(value) {
  return new Intl.DateTimeFormat("fa-IR", {
    dateStyle: "short",
    timeStyle: "short"
  }).format(new Date(value));
}

function Bars({ title, data }) {
  const entries = Object.entries(data || {});
  const max = Math.max(1, ...entries.map((entry) => entry[1]));
  return (
    <section className="panel">
      <h2>{title}</h2>
      {entries.length === 0 ? <p>هنوز داده‌ای نیست.</p> : entries.map(([name, count]) => (
        <div className="row" key={name}>
          <span>{name}</span>
          <strong>{count}</strong>
          <span style={{ width: `${Math.round((count / max) * 72)}px`, height: 8, background: "#e2a15a", borderRadius: 99 }} />
        </div>
      ))}
    </section>
  );
}

export default function Page() {
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [stats, setStats] = useState(null);

  useEffect(() => {
    const saved = window.localStorage.getItem("gapgram-token");
    if (saved) setToken(saved);
  }, []);

  useEffect(() => {
    if (!token) return undefined;
    let stopped = false;
    const load = async () => {
      const response = await fetch(API + "/api/stats", {
        headers: { Authorization: "Bearer " + token }
      });
      if (response.status === 401) {
        window.localStorage.removeItem("gapgram-token");
        if (!stopped) setToken("");
        return;
      }
      const body = await response.json();
      if (!stopped) setStats(body);
    };
    load();
    const timer = setInterval(load, 10000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [token]);

  async function login(event) {
    event.preventDefault();
    setError("");
    const response = await fetch(API + "/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password })
    });
    const body = await response.json();
    if (!response.ok) {
      setError(body.error || "ورود ناموفق بود");
      return;
    }
    window.localStorage.setItem("gapgram-token", body.token);
    setToken(body.token);
  }

  if (!token) {
    return (
      <form onSubmit={login}>
        <h1>GapGram</h1>
        <p>رمز پنل را وارد کنید. رمز پیش‌فرض gapgram است.</p>
        <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoFocus />
        <button type="submit">ورود</button>
        {error ? <p className="error">{error}</p> : null}
      </form>
    );
  }

  const cards = [
    ["کل نصب‌ها", stats ? stats.total : "…"],
    ["آنلاین", stats ? stats.online : "…"],
    ["فعال ۲۴ ساعت", stats ? stats.activeDay : "…"],
    ["فعال ۷ روز", stats ? stats.activeWeek : "…"],
    ["نصب امروز", stats ? stats.newDay : "…"]
  ];

  return (
    <main>
      <header>
        <div>
          <h1>GapGram</h1>
          <p>آمار نصب و وضعیت دستگاه‌ها. نشست تلگرام و شماره در این پنل ذخیره نمی‌شود.</p>
        </div>
        <button style={{ width: "auto" }} onClick={() => { window.localStorage.removeItem("gapgram-token"); setToken(""); }}>خروج</button>
      </header>
      <section className="grid">
        {cards.map(([label, value]) => (
          <article className="card" key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
          </article>
        ))}
      </section>
      <div className="panels">
        <Bars title="نسخه اپ" data={stats && stats.versions} />
        <Bars title="اندروید" data={stats && stats.android} />
      </div>
      <section className="panel">
        <h2>دستگاه‌ها</h2>
        <table>
          <thead>
            <tr>
              <th>وضعیت</th>
              <th>مدل</th>
              <th>نسخه</th>
              <th>پکیج</th>
              <th>آخرین دیدار</th>
              <th>پینگ</th>
            </tr>
          </thead>
          <tbody>
            {(stats ? stats.installs : []).map((item) => (
              <tr key={item.installId}>
                <td className={"status " + item.status}>{item.status === "online" ? "آنلاین" : "آفلاین"}</td>
                <td>{item.deviceModel}</td>
                <td>{item.appVersion}</td>
                <td>{item.packageName}</td>
                <td>{formatTime(item.lastSeen)}</td>
                <td>{item.pings}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {stats && stats.installs.length === 0 ? <p>هنوز نصبی ثبت نشده است.</p> : null}
      </section>
    </main>
  );
}
