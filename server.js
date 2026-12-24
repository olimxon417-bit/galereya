// Pinora serveri (Node 18+, qo'shimcha paketlarsiz): umumiy galereya barcha qurilmalarda.
const http = require("node:http"), fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto"), os = require("node:os");
const { pipeline } = require("node:stream/promises");
const { Transform } = require("node:stream");

const { applyOps } = require("./store.js");
const PORT = +process.env.PORT || 3000, MAX = 500e6;
const ROOT = __dirname, DATA = process.env.DATA_DIR || path.join(ROOT, "data"), UP = path.join(DATA, "uploads");
fs.mkdirSync(UP, { recursive: true });

const readJson = (f, fallback) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { if (e.code === "ENOENT") return fallback; throw e; } };
const DB = path.join(DATA, "db.json");
const db = readJson(DB, { pins: [], state: {} });
const save = () => { fs.writeFileSync(DB + ".tmp", JSON.stringify(db)); fs.renameSync(DB + ".tmp", DB); };

const passFile = path.join(DATA, "password.txt");
if (!process.env.PINORA_PASSWORD && !fs.existsSync(passFile)) fs.writeFileSync(passFile, crypto.randomBytes(5).toString("hex"));
const PASSWORD = process.env.PINORA_PASSWORD || fs.readFileSync(passFile, "utf8").trim();
const TOKEN = crypto.createHmac("sha256", PASSWORD).update("pinora").digest("hex");

const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", avif: "image/avif", bmp: "image/bmp", svg: "image/svg+xml", heic: "image/heic", mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm", ogv: "video/ogg", mov: "video/quicktime", mkv: "video/x-matroska", avi: "video/x-msvideo", wmv: "video/x-ms-wmv", flv: "video/x-flv", "3gp": "video/3gpp", mpg: "video/mpeg", mpeg: "video/mpeg" };
const MEDIA = /^(jpe?g|png|gif|webp|avif|bmp|svg|heic|mp4|m4v|webm|ogv|mov|mkv|avi|wmv|flv|f4v|3gp|3g2|mpe?g|mts|m2ts|vob|asf|rm|rmvb|divx)$/;
const PUBLIC = /^(index\.html|style\.css|app\.js|intro\.js|intro\.css|logo\.svg|store\.js|pins\.js|images\/[\w-]+\.jpg)$/;

const send = (res, code, body, type = "application/json") => { res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store" }); res.end(typeof body === "string" ? body : JSON.stringify(body)); };
async function body(req, limit = 5e6) {
  const chunks = []; let n = 0;
  for await (const c of req) { if ((n += c.length) > limit) throw Object.assign(new Error("katta"), { code: 413 }); chunks.push(c); }
  return Buffer.concat(chunks).toString("utf8");
}

/** Faylni Range bilan beradi (iPhone/Safari videoni faqat shunday ijro etadi). */
function file(req, res, full, extra = {}) {
  fs.stat(full, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, { error: "topilmadi" });
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
    let start = 0, end = st.size - 1, code = 200;
    if (m && (m[1] || m[2])) {
      if (m[1]) { start = +m[1]; if (m[2]) end = Math.min(+m[2], end); }
      else start = Math.max(0, st.size - +m[2]);
      if (start > end) { res.writeHead(416, { "Content-Range": `bytes */${st.size}` }); return res.end(); }
      code = 206; extra["Content-Range"] = `bytes ${start}-${end}/${st.size}`;
    }
    res.writeHead(code, { "Content-Type": TYPES[path.extname(full).slice(1)] || "application/octet-stream", "Content-Length": end - start + 1, "Accept-Ranges": "bytes", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-cache", ...extra });
    if (req.method === "HEAD" || !st.size) return res.end();
    pipeline(fs.createReadStream(full, { start, end }), res).catch(() => {});
  });
}

const clients = new Set();
let rev = Date.now(); // har o'zgarishda oshadi
const changed = () => { save(); rev++; for (const c of clients) c.write("data: 1\n\n"); };
setInterval(() => { for (const c of clients) c.write(": ping\n\n"); }, 25_000).unref();
const clean = (m) => Object.fromEntries(Object.entries({ title: String, author: String, type: String, w: Number, h: Number, added: Number, pal: Array.from, unplayable: Boolean }).filter(([k]) => m[k] != null).map(([k, f]) => [k, f(m[k])]));
const drop = (p) => fs.rmSync(path.join(UP, path.basename(p.url)), { force: true });

let failures = 0;
setInterval(() => (failures = 0), 60_000).unref();
const LOGIN = `<!doctype html><html lang="uz"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#070707"><title>Pinora</title><link rel="icon" href="/logo.svg" type="image/svg+xml">
<style>*{box-sizing:border-box}body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#070707 radial-gradient(520px circle at 50% 34%,#f3c02f1f,transparent) ;color:#f6efdd;font:16px system-ui,sans-serif;color-scheme:dark}
form{display:grid;gap:14px;width:min(320px,88vw);text-align:center}form>*{animation:up .9s cubic-bezier(.16,1,.3,1) both}
img{justify-self:center;width:112px;height:112px}h1{margin:0 0 12px;font-size:28px;font-weight:600;letter-spacing:.3em;text-indent:.3em;animation-delay:.08s}
input,button{font:inherit;border-radius:99px;padding:14px 20px;text-align:center}input{background:#151412;color:inherit;border:1px solid #f3c02f40;animation-delay:.16s}
input:focus{outline:2px solid #f3c02f;outline-offset:2px}button{border:0;background:#f3c02f;color:#171200;font-weight:700;cursor:pointer;animation-delay:.24s}
@keyframes up{from{opacity:0;transform:translateY(16px)}}@media(prefers-reduced-motion:reduce){form>*{animation:none}}</style>
<body><form method="post" action="/login"><img src="/logo.svg" alt=""><h1>Pinora</h1><input type="password" name="p" placeholder="Parol" aria-label="Parol" required autofocus><button>Kirish</button></form>`;

async function handle(req, res) {
  const url = new URL(req.url, "http://x"), p = decodeURIComponent(url.pathname).slice(1) || "index.html", method = req.method;
  if (p === "login" && method === "POST") {
    if (failures >= 10) return send(res, 429, "1 daqiqadan keyin urinib ko'ring", "text/plain; charset=utf-8");
    if (new URLSearchParams(await body(req, 1e4)).get("p") !== PASSWORD) { failures++; return send(res, 401, LOGIN, TYPES.html); }
    res.writeHead(303, { Location: "/", "Set-Cookie": `pinora=${TOKEN}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000` });
    return res.end();
  }
  if (p === "logo.svg") return file(req, res, path.join(ROOT, p)); // parol sahifasi ham ko'rsatadi
  if (!(req.headers.cookie || "").split("; ").includes("pinora=" + TOKEN)) return send(res, p === "index.html" ? 200 : 401, LOGIN, TYPES.html);

  if (p === "api/library") return send(res, 200, { app: "pinora", v: rev, ...db });
  if (p === "api/version") return send(res, 200, { v: rev });
  if (p === "api/info") return send(res, 200, { urls: Object.values(os.networkInterfaces()).flat().filter((n) => n.family === "IPv4" && !n.internal).map((n) => `http://${n.address}:${PORT}`) });
  if (p === "api/events") {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" }); res.write("retry: 3000\n\n");
    clients.add(res); return req.on("close", () => clients.delete(res));
  }
  if (p === "api/state" && method === "POST") {
    applyOps(db.state, JSON.parse(await body(req)));
    changed(); return send(res, 200, { ok: true });
  }
  if (p === "api/pins" && method === "POST") {
    const m = JSON.parse(url.searchParams.get("meta")), ext = String(m.ext).toLowerCase();
    if (!MEDIA.test(ext) || !/^[\w-]{1,64}$/.test(m.id) || m.id.startsWith("img-")) return send(res, 400, { error: "yaroqsiz fayl" });
    const name = `${m.id}.${ext}`, tmp = path.join(UP, `${crypto.randomUUID()}.tmp`);
    let size = 0;
    const meter = new Transform({ transform(c, _, cb) { size += c.length; cb(size > MAX ? new Error("katta") : null, c); } });
    try { await pipeline(req, meter, fs.createWriteStream(tmp)); } catch (e) { fs.rmSync(tmp, { force: true }); return send(res, 413, { error: e.message }); }
    db.pins.filter((x) => x.id === m.id).forEach(drop);
    fs.renameSync(tmp, path.join(UP, name));
    const pin = { ...clean(m), id: m.id, ext, size, url: "uploads/" + name };
    db.pins = [pin, ...db.pins.filter((x) => x.id !== m.id)];
    changed(); return send(res, 201, pin);
  }
  if (p === "api/pins" && method === "DELETE") { db.pins.forEach(drop); db.pins = []; changed(); return send(res, 200, { ok: true }); }
  if (p.startsWith("api/pins/")) {
    const pin = db.pins.find((x) => x.id === p.slice(9));
    if (!pin) return send(res, 404, { error: "topilmadi" });
    if (method === "PATCH") Object.assign(pin, clean(JSON.parse(await body(req))));
    else if (method === "DELETE") { drop(pin); db.pins = db.pins.filter((x) => x !== pin); }
    else return send(res, 405, {});
    changed(); return send(res, 200, { ok: true });
  }
  if (/^uploads\/[\w-]+\.\w+$/.test(p)) return file(req, res, path.join(UP, p.slice(8)), { "Content-Security-Policy": "sandbox" });
  if (PUBLIC.test(p)) return file(req, res, path.join(ROOT, p));
  send(res, 404, { error: "topilmadi" });
}

http.createServer((req, res) => handle(req, res).catch((e) => { console.error(e.message); if (!res.headersSent) send(res, e.code === 413 ? 413 : 400, { error: "so'rov xato" }); }))
  .listen(PORT, "0.0.0.0", () => {
    console.log(`\nPinora ishga tushdi. Parol: ${PASSWORD}\n  Shu kompyuterda:  http://localhost:${PORT}`);
    for (const n of Object.values(os.networkInterfaces()).flat()) if (n.family === "IPv4" && !n.internal) console.log(`  Boshqa qurilmada: http://${n.address}:${PORT}`);
  });
