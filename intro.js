// Kirish animatsiyasi: chizilish -> quyosh chiqishi -> nurlar -> nom -> logotip header'ga uchib o'tadi.
(() => {
  const root = document.documentElement, intro = document.getElementById("intro");
  if (!root.classList.contains("intro")) return intro.remove();

  const OUT = "cubic-bezier(.16,1,.3,1)", IN_OUT = "cubic-bezier(.76,0,.24,1)";
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $$ = (s) => [...intro.querySelectorAll(s)];
  const mark = intro.querySelector(".i-mark"), timeline = [];
  let timer, leaving = false;

  const play = (node, frames, delay, duration, easing = OUT) => {
    const a = node.animate(frames, { delay, duration, easing, fill: "forwards" });
    timeline.push(a);
    return a;
  };
  const draw = (selector, delay, duration, step = 0) =>
    $$(selector).forEach((p) => play(p, { strokeDashoffset: [1, 0] }, delay + step * p.dataset.i, duration));

  draw(".d-eye", 150, 900, 0);                                                      // ko'z konturi
  play(intro.querySelector(".i-iris"), { transform: ["translateY(34px)", "translateY(0)"] }, 620, 1000); // quyosh chiqadi
  draw(".d-arc", 820, 800);                                                         // quyosh gardishi
  draw(".d-ray", 1250, 650, 110);                                                   // nurlar: chetdan tepaga
  play(intro.querySelector(".i-glow"), { opacity: [0, 1], transform: ["scale(.5)", "scale(1)"] }, 900, 1500);
  $$(".i-word span").forEach((s, i) =>
    play(s, { opacity: [0, 1], transform: ["translateY(14px)", "none"], filter: ["blur(8px)", "blur(0)"] }, 1450 + i * 60, 800));

  function remember() { try { sessionStorage.setItem("pinora:intro", "1"); } catch {} }

  function finish() {
    root.classList.remove("intro");
    intro.remove();
    removeEventListener("keydown", onKey);
    remember();
  }

  /** Platforma elementlarini ketma-ket paydo qiladi. */
  function revealPlatform() {
    const enter = (node, delay, y) =>
      node.animate({ opacity: [0, 1], translate: [`0 ${y}px`, "0 0"] }, { delay, duration: 700, easing: OUT, fill: "backwards" });
    document.querySelectorAll("header > :not(.logo), #tabs").forEach((n, i) => enter(n, 250 + i * 45, -10));
    [...document.querySelectorAll("#grid .card")]
      .map((n) => [n, n.getBoundingClientRect().top])
      .filter(([, top]) => top < innerHeight)
      .sort((a, b) => a[1] - b[1])
      .forEach(([n], i) => enter(n, 320 + Math.min(i, 14) * 55, 34));
  }

  async function leave() {
    if (leaving) return;
    leaving = true;
    clearTimeout(timer);
    timeline.forEach((a) => a.finish()); // o'tkazib yuborilsa ham logotip to'liq ko'rinadi
    intro.classList.add("leaving");
    const brand = document.getElementById("brand");
    const to = brand.getBoundingClientRect(), from = mark.getBoundingClientRect();
    if (calm || !to.width) {
      await intro.animate({ opacity: [1, 0] }, { duration: 300, fill: "forwards" }).finished;
      return finish();
    }
    revealPlatform();
    // logo.svg viewBox "95 61.5 136 136", kirish SVG'si "103 77 120 104" (markazi 163,129)
    const unit = to.width / 136, scale = unit / (from.width / 120);
    const x = to.left + (163 - 95) * unit - (from.left + from.width / 2);
    const y = to.top + (129 - 61.5) * unit - (from.top + from.height / 2);
    const out = { duration: 420, easing: "ease-out", fill: "forwards" };
    intro.querySelector(".i-glow").animate({ opacity: 0 }, out);
    intro.querySelector(".i-word").animate({ opacity: 0, transform: "translateY(12px)" }, out);
    intro.animate({ opacity: [1, 0] }, { pseudoElement: "::before", delay: 120, duration: 800, easing: IN_OUT, fill: "forwards" });
    const flight = mark.animate({ transform: ["none", `translate(${x}px, ${y}px) scale(${scale})`] },
      { duration: 1000, easing: IN_OUT, fill: "forwards" });
    await flight.finished;
    brand.style.opacity = 1;
    await mark.animate({ opacity: [1, 0] }, { duration: 220, fill: "forwards" }).finished;
    finish();
    brand.style.opacity = "";
  }

  /** Animatsiya tugagach, pinlar chizilgan bo'lsa o'tadi (sekin tarmoqda eng ko'pi ~2 s kutadi). */
  function whenReady(deadline) {
    if (document.querySelector("#grid .card, #empty:not([hidden])") || performance.now() > deadline) return leave();
    timer = setTimeout(() => whenReady(deadline), 100);
  }

  function onKey(e) { if (["Escape", "Enter", " "].includes(e.key)) { e.preventDefault(); leave(); } }
  const start = () => {
    if (calm) timeline.forEach((a) => a.finish());
    timer = setTimeout(() => whenReady(performance.now() + 2000), calm ? 700 : 3100);
    intro.addEventListener("click", leave);
    addEventListener("keydown", onKey);
  };
  intro.style.animation = "none"; // JS ishlayapti: CSS zaxirasi kerak emas
  // #brand va platforma DOM'i tayyor bo'lgach boshlanadi
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", start, { once: true }) : start();
})();
