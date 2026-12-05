import { createHash, timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { authConfigured, signSession } from "@/lib/token";

function same(a: string, b: string) {
  const left = createHash("sha256").update(a).digest();
  const right = createHash("sha256").update(b).digest();
  return timingSafeEqual(left, right);
}

function credentials() {
  if (process.env.NODE_ENV === "production") {
    const user = process.env.ADMIN_USER || "";
    const pass = process.env.ADMIN_PASSWORD || "";
    if (!user || pass.length < 8 || !authConfigured()) return null;
    return { user, pass };
  }
  return {
    user: process.env.ADMIN_USER || "admin",
    pass: process.env.ADMIN_PASSWORD || "admin123",
  };
}

export async function POST(request: Request) {
  const expected = credentials();
  if (!expected) {
    return NextResponse.json({ error: "ورود در حالت تولید پیکربندی نشده است" }, { status: 500 });
  }

  let body: { username?: unknown; password?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "درخواست نامعتبر است" }, { status: 400 });
  }

  const username = typeof body.username === "string" ? body.username : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!same(username, expected.user) || !same(password, expected.pass)) {
    return NextResponse.json({ error: "نام کاربری یا رمز نادرست است" }, { status: 401 });
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set("gap_session", await signSession(expected.user), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
    secure: process.env.PANEL_SECURE === "1",
  });
  return response;
}
