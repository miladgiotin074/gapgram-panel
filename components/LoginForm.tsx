"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function LoginForm({ hint }: { hint: boolean }) {
  const router = useRouter();
  const [username, setUsername] = useState(hint ? "admin" : "");
  const [password, setPassword] = useState(hint ? "admin123" : "");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    setPending(false);
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error || "ورود انجام نشد");
      return;
    }
    router.push("/");
    router.refresh();
  }

  return (
    <main className="login-page">
      <section className="card login-card">
        <div className="brand">
          <div className="mark">پ</div>
          <div>
            <h1>پنل مدیریت</h1>
            <p>تلگرام غیررسمی</p>
          </div>
        </div>
        <h2>ورود</h2>
        <p className="hint">نصب‌ها و سشن‌های فعال اینجاست.</p>
        <form onSubmit={onSubmit}>
          <input aria-label="نام کاربری" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="نام کاربری" autoComplete="username" />
          <input aria-label="رمز" type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="رمز" autoComplete="current-password" />
          <button className="primary" type="submit" disabled={pending}>{pending ? "در حال ورود" : "ورود"}</button>
          <p className="error">{error}</p>
        </form>
      </section>
    </main>
  );
}
