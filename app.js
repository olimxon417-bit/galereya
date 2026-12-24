const $ = (s) => document.querySelector(s);
const KEY = "pinora:v3";
const ACCENTS = ["#6d3df5", "#e60023", "#0a84ff", "#12a150", "#f59e0b", "#ec4899"];

/* ---------- Holat (kichik ma'lumotlar: localStorage) ---------- */
const DEFAULTS = { boards: ["Sevimlilar"], saved: {}, likes: {}, comments: {}, notes: {}, hidden: [], edits: {}, theme: "auto", accent: ACCENTS[0], cols: 5 };
let state = JSON.parse(JSON.stringify(DEFAULTS)), store;
try { state = { ...state, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch {}

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch { toast("Brauzer xotirasi to'lgan, o'zgarish saqlanmadi"); }
  store?.sync(state).catch(() => toast("Server bilan aloqa yo'q: o'zgarish hali yuborilmadi"));
}

/* ---------- Rasmlar ---------- */
let mine = [], loaded = false; // foydalanuvchi qo'shgan rasmlar
const urls = new Map();
const urlOf = (r) => r.url || urls.get(r.id) || (urls.set(r.id, URL.createObjectURL(r.blob)), urls.get(r.id));
const blobOf = async (r) => r.blob || (await fetch(r.url)).blob();

async function loadData(live) {
  try {
    const data = await store.load(live ? () => state : undefined);
    const known = new Set(mine.map((r) => r.id));
    const list = data.pins.sort((a, b) => b.added - a.added);
    if (loaded) list.filter((r) => !known.has(r.id)).reverse().forEach((r) => rank.set(r.id, --newest)); // boshqa qurilmadan kelgani tepada
    mine = list; loaded = true;
    if (store.remote) Object.assign(state, JSON.parse(JSON.stringify(DEFAULTS)), data.state);
  } catch { toast("Ma'lumotlarni yuklab bo'lmadi"); }
}

/* Har safar sahifa yangilanganda tartib tasodifiy bo'ladi (sessiya davomida barqaror) */
const rank = new Map();
let newest = 0; // shu sessiyada yangi joylanganlar eng tepada turadi
const rankOf = (id) => { if (!rank.has(id)) rank.set(id, Math.random()); return rank.get(id); };

function allPins() {
  const mineP = mine.map((r) => ({ id: r.id, title: r.title, author: r.author, image: urlOf(r), mine: true, type: r.type || "image", w: r.w, h: r.h, added: r.added, size: r.size ?? r.blob.size, pal: r.pal, ext: r.ext, unplayable: r.unplayable }));
  const seeds = (window.SEED_PINS || [])
    .filter((p) => !state.hidden.includes(p.id))
    .map((p) => ({ ...p, ...state.edits[p.id] }));
  return [...mineP, ...seeds].sort((a, b) => rankOf(a.id) - rankOf(b.id));
}

/* ---------- Yordamchilar ---------- */
let view = "home", current = null;

function toast(message) {
  const el = $("#toast");
  (document.querySelector("dialog[open]") || document.body).append(el);
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove("show"), 2500);
}

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

// randomUUID faqat HTTPS/localhost da bor, shuning uchun zaxira usul kerak
const uid = () => crypto.randomUUID?.() || Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
const fmt = (b) => (b > 1e6 ? (b / 1e6).toFixed(1) + " MB" : Math.max(1, Math.round(b / 1e3)) + " KB");

/* ---------- Ikonkalar ---------- */
function ic(name) {
  const ns = "http://www.w3.org/2000/svg", s = document.createElementNS(ns, "svg"), u = document.createElementNS(ns, "use");
  s.setAttribute("class", "ic"); s.setAttribute("aria-hidden", "true"); u.setAttribute("href", "#i-" + name); s.append(u);
  return s;
}

/* ---------- Oynalar: telefonning "orqaga" tugmasi oynani yopadi ---------- */
function openDialog(d) {
  if (d.open) return;
  if (!history.state?.modal) history.pushState({ modal: true }, "");
  d.showModal();
}
addEventListener("popstate", () => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
document.querySelectorAll("dialog").forEach((d) => {
  d.addEventListener("close", () => { if (!document.querySelector("dialog[open]") && history.state?.modal) history.back(); });
  let outside = false; // fonga bosilsa yopiladi
  d.addEventListener("pointerdown", (e) => (outside = e.target === d));
  d.addEventListener("click", (e) => { if (outside && e.target === d) d.close(); });
});

/* ---------- Bosh sahifa ---------- */
function visiblePins() {
  const q = $("#search").value.trim().toLowerCase();
  return allPins().filter((p) => {
    const inView = view === "home" || (view === "videos" && p.type === "video") || (view === "saved" ? state.saved[p.id] : state.saved[p.id] === view.slice(6));
    return inView && `${p.title} ${p.author} ${state.notes[p.id] || ""}`.toLowerCase().includes(q);
  });
}

function render() {
  const tab = (id, label) => el("button", {
    className: id === view ? "active" : "",
    onclick: () => { view = id; render(); scrollTo(0, 0); },
  }, ...[].concat(label));
  $("#tabs").replaceChildren(
    tab("home", "Bosh sahifa"), tab("videos", [ic("play"), "Videolar"]), tab("saved", "Saqlanganlar"),
    ...state.boards.map((b) => tab("board:" + b, b)),
    el("button", { onclick: addBoard }, ic("plus"), "Doska"),
  );
  const x = $("#tabs").scrollLeft;
  const pins = visiblePins();
  const loop = view === "home" && !$("#search").value.trim() && pins.length >= BATCH; // qidiruvda takrorlanmaydi
  Object.assign(feed, { list: pins, queue: [], first: true, last: null, loop, count: 0 });
  const n = colCount();
  feed.cols = Array.from({ length: n }, () => el("div", { className: "col" }));
  feed.heights = Array(n).fill(0);
  $("#grid").replaceChildren(...feed.cols);
  appendBatch();
  $("#tabs").scrollLeft = x;
  $("#empty").hidden = pins.length > 0;
  $("#empty").textContent = allPins().length ? "Bu yerda hozircha pin yo'q." : "Hali rasm yo'q. Sozlamalar → Rasm qo'shish.";
}

const isVideo = (p) => p.type === "video";
function media(p, cls) {
  const m = isVideo(p)
    ? el("video", { src: p.image + "#t=0.1", muted: true, loop: true, playsInline: true, preload: "metadata" })
    : el("img", { src: p.image, alt: p.title, loading: "lazy", decoding: "async" });
  if (p.w && p.h) m.style.aspectRatio = `${p.w} / ${p.h}`; // joy oldindan band: sakramaydi
  if (p.pal) m.style.background = p.pal[0]; // yuklanguncha rasm rangida turadi
  if (cls) m.className = cls;
  return m;
}

function card(pin) {
  const img = media(pin);
  const badge = isVideo(pin) ? el("i", { className: "badge" }, ic(pin.unplayable ? "warn" : "play"), pin.unplayable ? (pin.ext || "video").toUpperCase() : "Video") : "";
  const on = !!state.saved[pin.id];
  const save = el("button", {
    className: "primary save" + (on ? " on" : ""), ariaLabel: on ? "Saqlangan" : "Saqlash",
    onclick: (e) => { e.stopPropagation(); toggleSave(pin, state.boards[0]); },
  }, ic("mark"), el("b", { className: "lbl", textContent: on ? "Saqlangan" : "Saqlash" }));
  const small = el("small", { textContent: ago(pin.added) }, state.notes[pin.id] ? ic("note") : "");
  const c = el("article", { className: "card", tabIndex: 0, onclick: () => openPin(pin), onkeydown: (e) => { if (e.key === "Enter" && e.target === c) openPin(pin); } }, img, badge, save, el("span", {}, pin.title, small));
  c.dataset.id = pin.id;
  if (isVideo(pin)) {
    c.onpointerenter = (e) => e.pointerType === "mouse" && img.play().catch(() => {});
    c.onpointerleave = (e) => { if (e.pointerType === "mouse") { img.pause(); img.currentTime = 0.1; } };
  }
  return c;
}

function toggleSave(pin, board) {
  if (state.saved[pin.id]) delete state.saved[pin.id]; else state.saved[pin.id] = board;
  persist();
  if (view === "home" || view === "videos") syncCards(pin.id); else render(); // lenta joyida qoladi
  if ($("#pin").open) renderPin();
}

function addBoard() {
  const name = prompt("Doska nomi:")?.trim();
  if (!name || state.boards.includes(name)) return;
  state.boards.push(name);
  persist(); render();
}

/* ---------- Sana ---------- */
const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
// Intl "uz-UZ" ba'zi telefonlarda "M12" chiqaradi, shuning uchun qo'lda
const dateFmt = { format: (t) => { const d = new Date(t), z = (n) => String(n).padStart(2, "0"); return `${d.getDate()}-${MONTHS[d.getMonth()]}, ${d.getFullYear()}, ${z(d.getHours())}:${z(d.getMinutes())}`; } };
function ago(t) {
  if (!t) return "";
  let v = (Date.now() - t) / 6e4;
  if (v < 1) return "hozirgina";
  for (const [step, name] of [[60, "daqiqa"], [24, "soat"], [30, "kun"], [12, "oy"], [Infinity, "yil"]]) {
    if (v < step) return `${Math.floor(v)} ${name} oldin`;
    v /= step;
  }
}

/* ---------- Cheksiz lenta: masonry + IntersectionObserver ---------- */
const BATCH = 16;
const feed = { list: [], queue: [], first: true, last: null, cols: [], heights: [] };
const sentinel = $("#sentinel");
const colCount = () => Math.max(1, Math.min(innerWidth <= 700 ? 2 : state.cols, Math.floor(innerWidth / 160)));
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

/** Keyingi n ta pinni beradi; ro'yxat tugasa yangidan aralashtirib boshlaydi. */
function take(n) {
  const out = [];
  while (out.length < n) {
    if (!feed.queue.length) {
      feed.queue = feed.first ? [...feed.list] : shuffle([...feed.list]); // 1-aylanish: sessiya tartibi
      feed.first = false;
      if (feed.queue.length > 1 && feed.queue[0].id === feed.last?.id) feed.queue.push(feed.queue.shift());
    }
    out.push((feed.last = feed.queue.shift()));
  }
  return out;
}

/** Har bir pinni eng past ustunga qo'yadi (w/h nisbatidan balandlik taxmin qilinadi). */
function appendBatch() {
  const n = feed.loop ? BATCH : Math.min(BATCH, feed.list.length - feed.count);
  if (n <= 0) return;
  feed.count += n;
  for (const pin of take(n)) {
    const k = feed.heights.indexOf(Math.min(...feed.heights));
    feed.cols[k].append(card(pin));
    feed.heights[k] += (pin.w && pin.h ? pin.h / pin.w : 1.3) * 100 + 14;
  }
  sentinelObs.unobserve(sentinel); sentinelObs.observe(sentinel); // ekranda qolsa yana yuklaydi
}
const sentinelObs = new IntersectionObserver((e) => e[0].isIntersecting && appendBatch(), { rootMargin: "1500px 0px" });

function syncCards(id) {
  const on = !!state.saved[id], label = on ? "Saqlangan" : "Saqlash";
  document.querySelectorAll(`.card[data-id="${CSS.escape(id)}"] .save`).forEach((b) => {
    b.classList.toggle("on", on); b.ariaLabel = label; b.querySelector(".lbl").textContent = label;
  });
}
let resizeTimer, lastCols = colCount();
addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (colCount() !== lastCols) { lastCols = colCount(); render(); } }, 200);
});

/* ---------- Rasm rangiga moslashuvchi oyna ---------- */
const palettes = new Map();
const hex2rgb = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
function rgb2hsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d / (1 - Math.abs(2 * l - 1)), l];
}
const hsl = (h, s, l) => `hsl(${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`;

/** Rasm/video kadridan 3 ta asosiy rangni (#rrggbb) ajratadi. CORS bo'lsa xato tashlaydi. */
function samplePalette(src) {
  const c = el("canvas", { width: 32, height: 32 }), x = c.getContext("2d", { willReadFrequently: true });
  x.drawImage(src, 0, 0, 32, 32);
  const d = x.getImageData(0, 0, 32, 32).data, bins = new Map();
  for (let i = 0; i < d.length; i += 4) {
    const k = ((d[i] >> 5) << 6) | ((d[i + 1] >> 5) << 3) | (d[i + 2] >> 5), b = bins.get(k) || [0, 0, 0, 0];
    b[0]++; b[1] += d[i]; b[2] += d[i + 1]; b[3] += d[i + 2]; bins.set(k, b);
  }
  const p = [...bins.values()].sort((a, b) => b[0] - a[0]).slice(0, 3)
    .map(([n, r, g, b]) => "#" + [r, g, b].map((v) => Math.round(v / n).toString(16).padStart(2, "0")).join(""));
  while (p.length < 3) p.push(p[0]);
  return p;
}
const blobPalette = async (blob) => { try { return samplePalette(await createImageBitmap(blob)); } catch { return undefined; } };

/** Oynaning fon, matn va tugma ranglarini palitraga moslaydi (null = asl holat). */
function applyTheme(pal) {
  const st = $("#pin").style;
  if (!pal) return ["--bg", "--text", "--soft", "--accent", "--deep"].forEach((k) => st.removeProperty(k));
  const [h, s, l] = rgb2hsl(hex2rgb(pal[0])), light = l > 0.6, sat = Math.min(s, 0.5);
  const [ah, as] = pal.map((c) => rgb2hsl(hex2rgb(c))).sort((a, b) => b[1] - a[1])[0];
  st.setProperty("--bg", hsl(h, sat * 0.7, light ? 0.92 : 0.13));
  st.setProperty("--text", hsl(h, 0.2, light ? 0.1 : 0.95));
  st.setProperty("--soft", hsl(h, sat * 0.6, light ? 0.84 : 0.22));
  st.setProperty("--accent", hsl(ah, Math.max(as, 0.55), light ? 0.4 : 0.52));
  st.setProperty("--deep", hsl(h, sat, 0.07));
}

function themeFor(p) {
  const known = p.pal || palettes.get(p.id);
  if (known) return applyTheme(known);
  applyTheme(null);
  const node = isVideo(p) ? $("#pin-video") : $("#pin-img");
  const run = () => { try { const pl = samplePalette(node); palettes.set(p.id, pl); if (current?.id === p.id) applyTheme(pl); } catch {} };
  if (isVideo(p)) node.addEventListener("loadeddata", run, { once: true });
  else node.complete && node.naturalWidth ? run() : node.addEventListener("load", run, { once: true });
}

/* ---------- Izoh va zametkalar ---------- */
const cm = (c) => (typeof c === "string" ? { text: c } : c); // eski (matn) va yangi ({text, at}) izohlar
let noteTimer;
function setNote(id, text) {
  text.trim() ? (state.notes[id] = text) : delete state.notes[id];
  clearTimeout(noteTimer); noteTimer = setTimeout(persist, 300);
}

/* ---------- Pin oynasi ---------- */
function openPin(pin) { current = pin; openDialog($("#pin")); renderPin(); $("#pin").scrollTop = $(".detail").scrollTop = $(".info").scrollTop = 0; }
$("#pin").addEventListener("close", () => { const v = $("#pin-video"); v.pause(); v.removeAttribute("src"); v.load(); applyTheme(null); });
$("#pin-video").onerror = () => ($("#pin-warn").hidden = false);
$("#pin-note").oninput = (e) => setNote(current.id, e.target.value);

function renderPin() {
  const p = current;
  const v = isVideo(p);
  $("#pin-img").hidden = v; $("#pin-video").hidden = !v;
  const amb = $("#pin-ambient"); amb.hidden = v; v ? amb.removeAttribute("src") : (amb.src = p.image);
  if (v) { if ($("#pin-video").getAttribute("src") !== p.image) $("#pin-video").src = p.image; } else $("#pin-img").src = p.image;
  $("#pin-title").textContent = p.title;
  $("#pin-author").textContent = "Toifa: " + p.author;
  $("#pin-link").href = p.image;
  $("#pin-date").textContent = p.added ? `${dateFmt.format(p.added)} · ${ago(p.added)}` : "Sana noma'lum";
  $("#pin-date").dateTime = p.added ? new Date(p.added).toISOString() : "";
  $("#pin-spec").textContent = [p.w && p.h && `${p.w} × ${p.h}`, p.size && fmt(p.size)].filter(Boolean).join(" · ");
  themeFor(p);
  $("#pin-warn").hidden = !(v && p.unplayable);
  const nt = $("#pin-note"); if (document.activeElement !== nt) nt.value = state.notes[p.id] || "";
  const rec = mine.find((r) => r.id === p.id);
  const ext = rec?.ext || (v ? "mp4" : rec?.blob?.type.split("/")[1] || p.image.split(".").pop());
  $("#pin-link").download = p.title.replace(/[^\p{L}\p{N}_-]+/gu, "_") + "." + ext.replace("jpeg", "jpg");
  $("#pin-board").replaceChildren(...state.boards.map((b) => el("option", { textContent: b, selected: state.saved[p.id] === b })));
  $("#pin-save").replaceChildren(ic("mark"), state.saved[p.id] ? "Saqlangan" : "Saqlash");
  $("#pin-save").classList.toggle("on", !!state.saved[p.id]);
  $("#pin-like").replaceChildren(ic("heart"), state.likes[p.id] ? "Yoqdi" : "Yoqtirish");
  $("#pin-like").classList.toggle("on", !!state.likes[p.id]);
  $("#comments").replaceChildren(...(state.comments[p.id] || []).map((c) => el("li", { textContent: cm(c).text })));
}

async function removePins(ids) {
  for (const id of ids) {
    if (mine.some((r) => r.id === id)) { await store.remove(id); URL.revokeObjectURL(urls.get(id)); urls.delete(id); }
    else if (!state.hidden.includes(id)) state.hidden.push(id);
    for (const k of ["saved", "likes", "comments", "edits", "notes"]) delete state[k][id];
  }
  mine = mine.filter((r) => !ids.includes(r.id));
  persist(); render();
}

$("#pin-save").onclick = () => toggleSave(current, $("#pin-board").value);
$("#pin-board").onchange = (e) => { if (state.saved[current.id]) { state.saved[current.id] = e.target.value; persist(); render(); } };
$("#pin-like").onclick = () => { state.likes[current.id] = !state.likes[current.id]; persist(); renderPin(); };
$("#pin-delete").onclick = async () => {
  if (!confirm("Pin o'chirilsinmi?")) return;
  await removePins([current.id]);
  $("#pin").close();
};
$("#comment").onsubmit = (e) => {
  e.preventDefault();
  const text = e.target.text.value.trim();
  if (!text) return;
  (state.comments[current.id] ||= []).push({ text, at: Date.now() });
  persist(); e.target.reset(); renderPin();
};
let searchTimer;
$("#search").oninput = () => { clearTimeout(searchTimer); searchTimer = setTimeout(render, 150); };
$("#search").onkeydown = (e) => e.key === "Enter" && e.target.blur(); // klaviaturani yopadi
$("#shuffle").onclick = () => { rank.clear(); render(); toast("Aralashtirildi"); };
document.querySelectorAll("[data-close]").forEach((b) => (b.onclick = () => b.closest("dialog").close()));

/* ---------- Ko'rinish (mavzu, rang, ustunlar) ---------- */
const dark = matchMedia("(prefers-color-scheme: dark)");
function applyLook() {
  const isDark = state.theme === "dark" || (state.theme === "auto" && dark.matches);
  document.documentElement.classList.toggle("dark", isDark);
  $('meta[name="theme-color"]').content = isDark ? "#121016" : "#ffffff";
  document.documentElement.style.setProperty("--accent", state.accent);
  document.documentElement.style.setProperty("--cols", state.cols);
}
dark.onchange = applyLook;
$("#theme").onclick = () => {
  state.theme = document.documentElement.classList.contains("dark") ? "light" : "dark";
  persist(); applyLook(); syncLook();
};

function syncLook() {
  $("#o-theme").value = state.theme;
  $("#o-cols").value = state.cols;
  $("#o-cols-v").textContent = state.cols;
  $("#o-accent").replaceChildren(...ACCENTS.map((c) => el("button", {
    className: c === state.accent ? "on" : "", style: `background:${c}`, ariaLabel: c,
    onclick: () => { state.accent = c; persist(); applyLook(); syncLook(); },
  })));
}
$("#o-theme").onchange = (e) => { state.theme = e.target.value; persist(); applyLook(); };
$("#o-cols").oninput = (e) => { state.cols = +e.target.value; $("#o-cols-v").textContent = state.cols; persist(); applyLook(); };

/* ---------- Sozlamalar ---------- */
function openSettings(tab = "add") {
  openDialog($("#settings"));
  showTab(tab);
}
function showTab(tab) {
  document.querySelectorAll("#s-tabs button").forEach((b) => b.classList.toggle("active", b.dataset.tab === (tab === "edit" ? "manage" : tab)));
  document.querySelectorAll("[data-pane]").forEach((p) => (p.hidden = p.dataset.pane !== tab));
  if (tab === "add") syncCats();
  if (tab === "manage") renderManage();
  if (tab === "edit") renderEditor();
  if (tab === "look") syncLook();
  if (tab === "data") renderUsage();
}
document.querySelectorAll("#s-tabs button").forEach((b) => (b.onclick = () => showTab(b.dataset.tab)));
$("#open-settings").onclick = () => openSettings("manage");
$("#create").onclick = () => openSettings("add");

function syncCats() {
  const cats = [...new Set(allPins().map((p) => p.author))];
  $("#cats").replaceChildren(...cats.map((c) => el("option", { value: c })));
}

/* --- Rasm qo'shish --- */
let queue = [];
const VIDEO_EXT = /\.(mp4|m4v|mov|webm|mkv|avi|wmv|flv|f4v|3gp|3g2|mpg|mpeg|ogv|mts|m2ts|vob|asf|rm|rmvb|divx)$/i;
const MIME = { mkv: "video/x-matroska", avi: "video/x-msvideo", mov: "video/quicktime", wmv: "video/x-ms-wmv", flv: "video/x-flv", "3gp": "video/3gpp", m4v: "video/x-m4v", mpg: "video/mpeg" };
/** MIME bo'sh bo'lsa (mkv, avi...) kengaytmaga qarab aniqlaydi. */
const kind = (f) => (f.type.startsWith("video/") || VIDEO_EXT.test(f.name) ? "video" : f.type.startsWith("image/") ? "image" : null);

function addFiles(list) {
  const imgs = [...list].filter(kind);
  if (!imgs.length) return toast("Faqat rasm yoki video fayllari qabul qilinadi");
  const big = imgs.find((f) => kind(f) === "video" && f.size > 150e6);
  if (big) toast(`"${big.name}" katta (${fmt(big.size)}): brauzer xotirasiga sig'masligi mumkin`);
  for (const f of imgs) queue.push({ file: f, kind: kind(f), title: f.name.replace(/\.[^.]+$/, "").slice(0, 60) || "Rasm", url: URL.createObjectURL(f) });
  renderQueue();
}

function renderQueue() {
  $("#queue").replaceChildren(...queue.map((q, i) => el("div", { className: "q" },
    q.kind === "video" ? el("video", { src: q.url + "#t=0.1", muted: true, preload: "metadata" }) : el("img", { src: q.url, alt: "" }),
    el("input", { value: q.title, placeholder: "Sarlavha", oninput: (e) => (q.title = e.target.value) }),
    el("small", { textContent: `${q.kind === "video" ? q.file.name.split(".").pop().toUpperCase() + " · " : ""}${fmt(q.file.size)}` }),
    el("button", { ariaLabel: "Olib tashlash", onclick: () => { URL.revokeObjectURL(q.url); queue.splice(i, 1); renderQueue(); } }, ic("x")),
  )));
  $("#queue-go").disabled = !queue.length;
  $("#queue-go").textContent = queue.length ? `Joylash (${queue.length})` : "Joylash";
}

function videoMeta(file) {
  return new Promise((ok, no) => {
    const v = el("video", { preload: "metadata", muted: true }), u = URL.createObjectURL(file);
    v.onloadedmetadata = () => { ok({ w: v.videoWidth, h: v.videoHeight }); URL.revokeObjectURL(u); };
    v.onerror = () => { URL.revokeObjectURL(u); no(new Error("video")); };
    v.src = u;
    setTimeout(() => v.onerror?.(), 8000); // brauzer o'qiy olmasa osilib qolmasin
  });
}

async function imageMeta(file) {
  try { const b = await createImageBitmap(file); return { w: b.width, h: b.height }; } catch { return {}; }
}

async function compress(file, max) {
  if (!max || /gif|svg/.test(file.type) || file.type.startsWith("video/")) return file;
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return file; // brauzer o'qiy olmaydigan format asl holida saqlanadi
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = el("canvas", { width: Math.round(bmp.width * scale), height: Math.round(bmp.height * scale) });
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  const to = (type) => new Promise((ok) => c.toBlob(ok, type, 0.85));
  let blob = await to("image/webp");
  if (blob?.type !== "image/webp") blob = await to(file.type === "image/png" ? "image/png" : "image/jpeg"); // Safari/iPhone
  return blob && blob.size < file.size ? blob : file;
}

$("#queue-go").onclick = async () => {
  const cat = $("#add-cat").value.trim() || "Mening rasmlarim", max = +$("#add-q").value;
  const prog = $("#prog"); prog.hidden = false; prog.max = queue.length; prog.value = 0;
  $("#queue-go").disabled = true;
  let ok = 0;
  const failed = [];
  for (const q of [...queue]) {
    try {
      const video = q.kind === "video", ext = q.file.name.split(".").pop().toLowerCase();
      const blob = video
        ? (q.file.type ? q.file : new Blob([q.file], { type: MIME[ext] || "video/" + ext }))
        : await compress(q.file, max);
      const rec = { id: uid(), title: q.title.trim() || (video ? "Video" : "Rasm"), author: cat, blob, type: video ? "video" : "image", pal: video ? undefined : await blobPalette(blob), ...(video ? { ext, ...(await videoMeta(blob).catch(() => ({ unplayable: true }))) } : await imageMeta(blob)), added: Date.now() };
      rec.size = blob.size; rec.ext ||= blob.type.split("/")[1] || q.file.name.split(".").pop().toLowerCase();
      const saved = (await store.add(rec)) || rec; mine.unshift(saved); rank.set(rec.id, --newest); ok++; URL.revokeObjectURL(q.url);
    } catch (e) { failed.push(q); toast(`"${q.title}" saqlanmadi: ${e.name === "QuotaExceededError" ? "joy yetmadi" : "xatolik"}`); }
    prog.value++;
  }
  queue = failed; // yuborilmaganlar qayta urinish uchun qoladi
  prog.hidden = true; renderQueue(); syncCats(); view = "home"; render();
  toast(failed.length ? `${ok} ta joylandi, ${failed.length} ta qoldi: qayta bosing` : `${ok} ta fayl joylandi`);
};
$("#queue-clear").onclick = () => { queue.forEach((q) => URL.revokeObjectURL(q.url)); queue = []; renderQueue(); };

const drop = $("#drop");
drop.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("#files").click(); } };
$("#files").onchange = (e) => { addFiles(e.target.files); e.target.value = ""; };
$("#vfiles").onchange = (e) => { addFiles(e.target.files); e.target.value = ""; };
["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
drop.addEventListener("drop", (e) => addFiles(e.dataTransfer.files));
document.addEventListener("paste", (e) => { if ($("#settings").open) addFiles(e.clipboardData.files); });

/* --- Galereya boshqaruvi --- */
const selected = new Set();

function renderManage() {
  const q = $("#m-search").value.trim().toLowerCase(), f = $("#m-filter").value;
  const list = allPins().filter((p) => (f === "all" || (f === "mine") === !!p.mine) && `${p.title} ${p.author}`.toLowerCase().includes(q));
  $("#manage-grid").replaceChildren(...list.map((p) => { const open = () => { $("#settings").close(); openPin(p); }; return el("div", { className: "m" },
    (isVideo(p) ? el("video", { src: p.image + "#t=0.1", muted: true, preload: "metadata", onclick: open }) : el("img", { src: p.image, alt: p.title, loading: "lazy", onclick: open })),
    el("input", { type: "checkbox", checked: selected.has(p.id), ariaLabel: "Tanlash", onchange: (e) => { e.target.checked ? selected.add(p.id) : selected.delete(p.id); updateCount(); } }),
    p.mine ? el("em", { textContent: isVideo(p) ? "Video" : "Yangi" }) : "",
    el("input", { type: "text", value: p.title, ariaLabel: "Sarlavha", onchange: (e) => renameImage(p, e.target.value.trim() || p.title) }),
    el("button", { className: "edit", onclick: () => openEditor(p.id) }, ic("edit"), "Tahrirlash", state.notes[p.id] ? ic("note") : "", ...(state.comments[p.id]?.length ? [ic("chat"), String(state.comments[p.id].length)] : [])),
  ); }));
  $("#m-count").dataset.total = list.length; updateCount();
}
function updateCount() { $("#m-count").textContent = `${selected.size} tanlandi · ${$("#m-count").dataset.total || 0} ta`; }

async function renameImage(p, title) {
  if (p.mine) { const r = mine.find((x) => x.id === p.id); await store.update({ ...r, title }); r.title = title; }
  else (state.edits[p.id] ||= {}).title = title;
  persist();
  document.querySelectorAll(`.card[data-id="${CSS.escape(p.id)}"] span`).forEach((s) => (s.firstChild.nodeValue = title));
}
$("#m-search").oninput = $("#m-filter").onchange = renderManage;
$("#m-all").onclick = () => {
  const boxes = [...document.querySelectorAll("#manage-grid input[type=checkbox]")];
  const every = boxes.length && boxes.every((b) => b.checked);
  boxes.forEach((b) => { b.checked = !every; b.onchange({ target: b }); });
};
$("#m-del").onclick = async () => {
  if (!selected.size) return toast("Avval rasmlarni tanlang");
  if (!confirm(`${selected.size} ta rasm o'chirilsinmi?`)) return;
  await removePins([...selected]); selected.clear(); renderManage();
};

/* --- Pin tahrirlagichi (Galereya → ✎): sarlavha, toifa, zametka, izohlar --- */
let editing = null;
const pinById = (id) => allPins().find((p) => p.id === id);
const openEditor = (id) => { editing = id; showTab("edit"); };

function renderEditor() {
  const p = pinById(editing);
  if (!p) return showTab("manage");
  $("#e-media").replaceChildren(media(p));
  $("#e-title").value = p.title; $("#e-cat").value = p.author; $("#e-note").value = state.notes[p.id] || "";
  $("#e-date").textContent = p.added ? `Joylangan: ${dateFmt.format(p.added)} · ${ago(p.added)}` : "";
  renderEditorComments();
}

function renderEditorComments() {
  const list = state.comments[editing] || [];
  $("#e-ccount").textContent = list.length ? `(${list.length})` : "";
  $("#e-clear").hidden = !list.length;
  $("#e-comments").replaceChildren(...(list.length ? list.map((c, i) => el("li", {},
    el("input", { value: cm(c).text, ariaLabel: "Izoh matni", onchange: (e) => editComment(i, e.target.value) }),
    el("small", { textContent: ago(cm(c).at) }),
    el("button", { className: "danger", ariaLabel: "Izohni o'chirish", onclick: () => deleteComment(i) }, ic("x")),
  )) : [el("li", { className: "muted", textContent: "Hozircha izoh yo'q" })]));
}

function editComment(i, text) {
  text = text.trim();
  if (!text) return deleteComment(i);
  state.comments[editing][i] = { ...cm(state.comments[editing][i]), text };
  persist(); toast("Izoh yangilandi");
}
function deleteComment(i) {
  state.comments[editing].splice(i, 1);
  if (!state.comments[editing].length) delete state.comments[editing];
  persist(); renderEditorComments();
}
async function setCategory(p, author) {
  if (p.mine) { const r = mine.find((x) => x.id === p.id); await store.update({ ...r, author }); r.author = author; }
  else (state.edits[p.id] ||= {}).author = author;
  persist(); render();
}
$("#e-back").onclick = () => showTab("manage");
$("#e-title").onchange = (e) => { const p = pinById(editing); renameImage(p, e.target.value.trim() || p.title); };
$("#e-cat").onchange = (e) => setCategory(pinById(editing), e.target.value.trim() || "Mening rasmlarim");
$("#e-note").oninput = (e) => setNote(editing, e.target.value);
$("#e-form").onsubmit = (e) => {
  e.preventDefault();
  (state.comments[editing] ||= []).push({ text: e.target.text.value.trim(), at: Date.now() });
  persist(); e.target.reset(); renderEditorComments();
};
$("#e-clear").onclick = () => { if (confirm("Barcha izohlar o'chirilsinmi?")) { delete state.comments[editing]; persist(); renderEditorComments(); } };
$("#e-delete").onclick = async () => { if (!confirm("Pin o'chirilsinmi?")) return; await removePins([editing]); showTab("manage"); };

/* --- Ma'lumotlar --- */
async function renderDevices() {
  const box = $("#devices");
  if (!store?.remote) return box.replaceChildren("Sinxronlash o'chiq. Qurilmalar bog'lanishi uchun saytni server orqali oching: node server.js");
  let list = [];
  try { list = (await store.info()).urls; } catch {}
  if (!/^(localhost|127\.)/.test(location.hostname)) list = [location.origin];
  box.replaceChildren("Sinxronlash yoqilgan. Boshqa qurilmada shu manzilni oching va o'sha parolni kiriting:", ...list.map((u) => el("a", { href: u, textContent: u })));
}

async function renderUsage() {
  renderDevices();
  const bytes = mine.reduce((s, r) => s + (r.size ?? r.blob.size), 0);
  let extra = "";
  try { const e = await navigator.storage.estimate(); extra = ` · brauzer limiti ≈ ${fmt(e.quota)}`; } catch {}
  $("#usage").textContent = `Siz qo'shgan rasmlar: ${mine.length} ta (${fmt(bytes)})${extra}. Standart rasmlar: ${(window.SEED_PINS || []).length - state.hidden.length} ta.`;
}

const blobToUrl = (b) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); });

$("#d-export").onclick = async () => {
  const data = { app: "pinora", v: 3, state, mine: await Promise.all(mine.map(async (r) => ({ ...r, url: undefined, blob: await blobToUrl(await blobOf(r)) }))) };
  const a = el("a", { href: URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" })), download: `pinora-zaxira-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.append(a); a.click(); a.remove(); toast("Zaxira nusxa yuklab olindi");
};
$("#d-import").onchange = async (e) => {
  try {
    const data = JSON.parse(await e.target.files[0].text());
    if (data.app !== "pinora") throw 0;
    state = { ...state, ...data.state }; persist();
    for (const r of data.mine) { r.blob = await (await fetch(r.blob)).blob(); r.size = r.blob.size; r.ext ||= r.blob.type.split("/")[1]; await store.add(r); }
    await loadData(); applyLook(); render(); renderUsage(); toast("Zaxira tiklandi");
  } catch { toast("Fayl noto'g'ri yoki buzilgan"); }
  e.target.value = "";
};
$("#d-restore").onclick = () => { state.hidden = []; persist(); render(); renderUsage(); toast("Standart rasmlar qaytarildi"); };
$("#d-wipe").onclick = async () => {
  if (!confirm("Siz qo'shgan BARCHA rasmlar o'chirilsinmi?")) return;
  await store.clear(); urls.forEach((u) => URL.revokeObjectURL(u)); urls.clear(); mine = [];
  render(); renderUsage(); toast("Rasmlaringiz o'chirildi");
};
$("#d-reset").onclick = async () => {
  if (!confirm("Hamma narsa (rasmlar, saqlanganlar, izohlar, sozlamalar) asl holatga qaytsinmi?")) return;
  await store.clear(); state = JSON.parse(JSON.stringify(DEFAULTS)); await store.sync(state); localStorage.removeItem(KEY); location.reload();
};

/* ---------- Ishga tushirish ---------- */
let stale = false; // oyna ochiq paytda kelgan o'zgarish: lenta yopilgach chiziladi
const signature = () => JSON.stringify([mine.map((r) => [r.id, r.title, r.author]), state.saved, state.boards, state.hidden, state.edits, state.notes, state.cols]);
function redrawFeed() {
  stale = false;
  const y = scrollY;
  $("#grid").classList.add("quiet"); // qayta chizishda miltillamaydi
  lastCols = colCount(); render();
  for (let i = 0; i < 20 && document.body.scrollHeight < y + innerHeight; i++) appendBatch();
  scrollTo(0, y);
}
/** Boshqa qurilmadagi o'zgarishni ochiq oynalarga ham darhol qo'llaydi. */
async function refresh() {
  const before = signature();
  await loadData(true); applyLook();
  if (signature() !== before) stale = true;
  if ($("#pin").open) {
    const p = pinById(current.id);
    if (p) { current = p; renderPin(); }
    else { $("#pin").close(); toast("Bu pin boshqa qurilmada o'chirildi"); }
  }
  if ($("#settings").open && !$("#settings section").contains(document.activeElement?.closest("input,textarea,select"))) {
    const pane = document.querySelector("[data-pane]:not([hidden])").dataset.pane;
    if (pane !== "add") showTab(pane);
  }
  if (stale && !document.querySelector("dialog[open]")) redrawFeed();
}
function status(online) {
  $("#net").hidden = online;
}
document.querySelectorAll("dialog").forEach((d) => d.addEventListener("close", () => { document.body.append($("#toast")); stale && redrawFeed(); }));
addEventListener("unhandledrejection", () => toast("Amal bajarilmadi: server bilan aloqani tekshiring"));

applyLook();
(async () => {
  store = await createStore(state);
  await loadData(); applyLook(); render();
  store.watch?.(refresh, status);
})();
