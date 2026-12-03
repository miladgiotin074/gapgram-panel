const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const express = require("express");

const PORT = Number(process.env.API_PORT || 8787);
const PANEL_PASSWORD = process.env.PANEL_PASSWORD || "gapgram";
const INGEST_TOKEN = process.env.GAPGRAM_INGEST_TOKEN || "gapgram-ingest";
const PANEL_TOKEN = crypto.createHash("sha256").update("gapgram-panel:" + PANEL_PASSWORD).digest("hex");
const DATA_FILE = path.join(__dirname, "..", "data", "installs.json");

function readDb() {
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  } catch (error) {
    return { installs: {} };
  }
}

function writeDb(db) {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2));
}

function summarize(db) {
  const now = Date.now();
  const installs = Object.values(db.installs || {});
  const within = (ms) => installs.filter((item) => now - item.lastSeen <= ms).length;
  const versions = {};
  const android = {};
  for (const item of installs) {
    versions[item.appVersion || "unknown"] = (versions[item.appVersion || "unknown"] || 0) + 1;
    android[item.androidRelease || "unknown"] = (android[item.androidRelease || "unknown"] || 0) + 1;
  }
  return {
    total: installs.length,
    online: within(2 * 60 * 1000),
    activeDay: within(24 * 60 * 60 * 1000),
    activeWeek: within(7 * 24 * 60 * 60 * 1000),
    newDay: installs.filter((item) => now - item.firstSeen <= 24 * 60 * 60 * 1000).length,
    versions,
    android,
    installs: installs
      .sort((a, b) => b.lastSeen - a.lastSeen)
      .slice(0, 200)
      .map((item) => ({
        ...item,
        status: now - item.lastSeen <= 2 * 60 * 1000 ? "online" : "offline"
      }))
  };
}

const app = express();
app.use(express.json({ limit: "32kb" }));
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  if (req.method === "OPTIONS") {
    res.sendStatus(204);
    return;
  }
  next();
});

function requirePanel(req, res, next) {
  const header = req.get("authorization") || "";
  if (header !== "Bearer " + PANEL_TOKEN) {
    res.status(401).json({ error: "unauthorized" });
    return;
  }
  next();
}

app.get("/api/health", (req, res) => {
  res.json({ ok: true });
});

app.post("/api/login", (req, res) => {
  if (!req.body || req.body.password !== PANEL_PASSWORD) {
    res.status(401).json({ error: "رمز پنل اشتباه است" });
    return;
  }
  res.json({ token: PANEL_TOKEN });
});

app.post("/api/v1/ping", (req, res) => {
  const body = req.body || {};
  if (body.token !== INGEST_TOKEN || typeof body.installId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.installId)) {
    res.status(400).json({ error: "bad ping" });
    return;
  }
  const db = readDb();
  const previous = db.installs[body.installId];
  const now = Date.now();
  db.installs[body.installId] = {
    installId: body.installId,
    firstSeen: previous ? previous.firstSeen : now,
    lastSeen: now,
    pings: previous ? previous.pings + 1 : 1,
    appVersion: String(body.appVersion || "").slice(0, 40),
    androidRelease: String(body.androidRelease || "").slice(0, 20),
    sdk: Number(body.sdk) || 0,
    deviceModel: String(body.deviceModel || "").slice(0, 80),
    packageName: String(body.packageName || "").slice(0, 80)
  };
  writeDb(db);
  res.json({ ok: true });
});

app.get("/api/stats", requirePanel, (req, res) => {
  res.json(summarize(readDb()));
});

app.listen(PORT, "0.0.0.0", () => {
  console.log("GapGram API http://0.0.0.0:" + PORT);
});
