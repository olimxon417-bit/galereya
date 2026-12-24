// Ma'lumotlar qatlami: server bo'lsa umumiy (barcha qurilmalar), bo'lmasa shu brauzerda.
const SHARED = ["boards", "saved", "likes", "comments", "notes", "edits", "hidden", "theme", "accent", "cols"];
const OUTBOX = "pinora:outbox";
const clientId = Math.random().toString(36).slice(2);

async function request(url, options = {}) {
  const res = await fetch(url, { ...options, headers: { "X-Client": clientId, ...options.headers } });
  if (res.status === 401) location.reload();
  if (!res.ok) throw Object.assign(new Error(res.status), { status: res.status });
  return res.json();
}

function idb(mode, fn) {
  idb.open ||= new Promise((ok, no) => {
    const r = indexedDB.open("pinora", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("pins", { keyPath: "id" });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
  return idb.open.then((d) => new Promise((ok, no) => {
    const tx = d.transaction("pins", mode), req = fn(tx.objectStore("pins"));
    tx.oncomplete = () => ok(req.result);
    tx.onerror = tx.onabort = () => no(tx.error);
  }));
}

const localStore = {
  remote: false,
  load: async () => ({ pins: await idb("readonly", (s) => s.getAll()) }),
  add: (rec) => idb("readwrite", (s) => s.put(rec)),
  update: (rec) => idb("readwrite", (s) => s.put(rec)),
  remove: (id) => idb("readwrite", (s) => s.delete(id)),
  clear: () => idb("readwrite", (s) => s.clear()),
  sync: async () => {},
};

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const copy = (v) => JSON.parse(JSON.stringify(v));
const snapshot = (state) => copy(Object.fromEntries(SHARED.map((k) => [k, state[k]])));
const isMap = (v) => v && typeof v === "object" && !Array.isArray(v);
const minus = (a, b) => a.filter((x) => !b.some((y) => same(x, y)));

/** Faqat o'zgargan yozuvlar: [kalit, id, yangi, eski]. Ro'yxatlarda "+"/"-" amallari. */
function diff(base, next) {
  const ops = [];
  for (const key of SHARED) {
    const a = base[key], b = next[key];
    if (same(a, b) || b === undefined) continue;
    if (Array.isArray(b)) {
      const add = minus(b, a || []), del = minus(a || [], b);
      if (add.length) ops.push([key, "+", add]);
      if (del.length) ops.push([key, "-", del]);
    } else if (isMap(b)) {
      for (const id of new Set([...Object.keys(b), ...Object.keys(a || {})]))
        if (!same(a?.[id], b[id])) ops.push([key, id, b[id] ?? null, a?.[id] ?? null]);
    } else ops.push([key, null, b]);
  }
  return ops;
}

/** Server ham, brauzer ham shu qoida bilan qo'llaydi. Izohlar birlashtiriladi, ustidan yozilmaydi. */
function applyOps(state, ops) {
  for (const [key, id, value, old] of ops) {
    if (!SHARED.includes(key) || id === "__proto__") continue;
    if (id === null) state[key] = value;
    else if (id === "+") state[key] = [...(state[key] || []), ...minus(value, state[key] || [])];
    else if (id === "-") state[key] = minus(state[key] || [], value);
    else {
      const map = (state[key] ||= {});
      let next = value;
      if (key === "comments" && value) { // boshqa qurilma qo'shgan izoh saqlanib qoladi
        const now = map[id] || [], removed = minus(old || [], value);
        next = same(now, old || []) ? value : [...minus(now, removed), ...minus(minus(value, old || []), now)];
      }
      if (next === null || (Array.isArray(next) && !next.length)) delete map[id]; else map[id] = next;
    }
  }
  return state;
}

let base = {}, outbox = [], chain = Promise.resolve();
try { outbox = JSON.parse(localStorage.getItem(OUTBOX) || "[]"); } catch {}
const keep = () => { try { localStorage.setItem(OUTBOX, JSON.stringify(outbox)); } catch {} };

/** Yangi o'zgarishlarni navbatga yozadi (sahifa yopilsa ham yo'qolmaydi). */
function queueOps(state) {
  const next = snapshot(state), ops = diff(base, next);
  base = next;
  if (ops.length) { outbox.push(...ops); keep(); }
}
function flush() {
  return (chain = chain.catch(() => {}).then(async () => {
    while (outbox.length) {
      const n = outbox.length;
      try { await request("api/state", { method: "POST", body: JSON.stringify(outbox.slice(0, n)) }); }
      catch (e) { if (e.status !== 400 && e.status !== 413) throw e; } // yaroqsiz amal navbatni to'sib qo'ymasin
      outbox.splice(0, n); keep();
    }
  }));
}

const remoteStore = {
  remote: true,
  version: null,
  async load(current) {
    await flush();
    const data = await request("api/library");
    if (current) queueOps(current()); // yuklash paytida qilingan o'zgarish ham saqlanadi
    applyOps(data.state, outbox);
    base = { ...base, ...copy(data.state) };
    this.version = data.v;
    return data;
  },
  add: (rec) => request("api/pins?meta=" + encodeURIComponent(JSON.stringify({ ...rec, blob: undefined })), { method: "POST", body: rec.blob }),
  update: (rec) => request("api/pins/" + rec.id, { method: "PATCH", body: JSON.stringify(rec) }),
  remove: (id) => request("api/pins/" + id, { method: "DELETE" }),
  clear: () => request("api/pins", { method: "DELETE" }),
  sync(state) { queueOps(state); return flush(); },
  info: () => request("api/info"),
  /** Jonli aloqa (SSE) + har 4 soniyada tekshiruv: tunnel/proksi SSE ni o'tkazmasa ham ishlaydi. */
  watch(changed, status) {
    let busy = false;
    const check = async () => {
      if (busy || document.hidden) return;
      busy = true;
      try {
        await flush();
        const { v } = await request("api/version");
        if (v !== this.version) await changed();
        status(true);
      } catch { status(false); }
      busy = false;
    };
    new EventSource("api/events").onmessage = check;
    setInterval(check, 4000);
    addEventListener("online", check);
    addEventListener("offline", () => status(false));
    document.addEventListener("visibilitychange", check);
  },
};

async function createStore(current) {
  base = snapshot(current);
  try {
    const res = await fetch("api/library");
    if (res.ok && (await res.json()).app === "pinora") return remoteStore;
  } catch {} // file:// yoki oddiy statik hosting
  return localStore;
}

if (typeof module !== "undefined") module.exports = { applyOps };
