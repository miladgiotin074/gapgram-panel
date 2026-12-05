import { randomBytes } from "crypto";
import { existsSync, readFileSync, writeFileSync } from "fs";

const envPath = process.argv[2];
if (!envPath) {
  console.error("env path is required");
  process.exit(1);
}

const existing = {};
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, "utf8").split(/\n/)) {
    const splitAt = line.indexOf("=");
    if (splitAt <= 0 || line.startsWith("#")) continue;
    const key = line.slice(0, splitAt).trim();
    let value = line.slice(splitAt + 1).trim();
    try {
      value = JSON.parse(value);
    } catch {
      value = value.replace(/^["']|["']$/g, "");
    }
    existing[key] = String(value);
  }
}

const complete = Boolean(
  existing.ADMIN_PASSWORD &&
  existing.ADMIN_SECRET &&
  existing.ADMIN_SECRET.length >= 16 &&
  existing.INGEST_KEY
);
const user = existing.ADMIN_USER || "admin";
const password = existing.ADMIN_PASSWORD || existing.PANEL_PASSWORD || randomBytes(18).toString("base64url");
const secret = existing.ADMIN_SECRET && existing.ADMIN_SECRET.length >= 16
  ? existing.ADMIN_SECRET
  : randomBytes(32).toString("hex");
const ingest = existing.INGEST_KEY || existing.GAPGRAM_INGEST_TOKEN || randomBytes(24).toString("hex");
const port = existing.PORT || existing.WEB_PORT || "3000";

if (!complete) {
  const body = [
    "ADMIN_USER=" + JSON.stringify(user),
    "ADMIN_PASSWORD=" + JSON.stringify(password),
    "ADMIN_SECRET=" + JSON.stringify(secret),
    "INGEST_KEY=" + JSON.stringify(ingest),
    "PORT=" + JSON.stringify(String(port)),
    "PANEL_SECURE=" + JSON.stringify(existing.PANEL_SECURE === "1" ? "1" : "0"),
    ""
  ].join("\n");
  writeFileSync(envPath, body, { mode: 0o600 });
}

process.stdout.write(JSON.stringify({
  created: !complete,
  user,
  password,
  ingest,
  port: String(port)
}));
