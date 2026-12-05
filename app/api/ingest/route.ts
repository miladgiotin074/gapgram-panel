import { createHash, timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { ingest, type IngestEvent } from "@/lib/store";

export const dynamic = "force-dynamic";

const DEVICE = /^[a-zA-Z0-9_-]{6,64}$/;

function same(a: string, b: string) {
  const left = createHash("sha256").update(a).digest();
  const right = createHash("sha256").update(b).digest();
  return timingSafeEqual(left, right);
}

function text(value: unknown, max: number) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001f]/g, "").trim().slice(0, max);
}

function parseEvent(input: unknown): IngestEvent | null {
  if (!input || typeof input !== "object") return null;
  const event = input as Record<string, unknown>;
  const platform = text(event.platform, 24) || "android";
  const appVersion = text(event.appVersion, 32) || "unknown";

  if (event.type === "install" || event.type === "heartbeat") {
    const deviceId = text(event.deviceId, 64);
    if (!DEVICE.test(deviceId)) return null;
    return { type: event.type, deviceId, appVersion, platform };
  }

  return null;
}

export async function POST(request: Request) {
  const configured =
    process.env.NODE_ENV === "production" ? process.env.INGEST_KEY || "" : process.env.INGEST_KEY || "gap-local-ingest-key";
  if (!configured || configured.length < 8) {
    return NextResponse.json({ error: "ingest key is not configured" }, { status: 500 });
  }

  const provided = request.headers.get("x-ingest-key") || "";
  if (!same(provided, configured)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const rawEvents = Array.isArray((body as { events?: unknown }).events)
    ? (body as { events: unknown[] }).events
    : [body];
  if (rawEvents.length > 200) {
    return NextResponse.json({ error: "too many events" }, { status: 400 });
  }

  const events = rawEvents.map(parseEvent).filter((event): event is IngestEvent => event !== null);
  if (events.length === 0) {
    return NextResponse.json({ error: "no valid events" }, { status: 400 });
  }

  const result = await ingest(events);
  return NextResponse.json({ ...result, rejected: rawEvents.length - events.length });
}
