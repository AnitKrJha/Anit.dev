/*
 * Small playful interactions. All delegated from `document`, so they keep working after
 * view-transition page swaps without rebinding.
 *
 *  - [data-wave]      the letters inside (.ltr) do one wave when the pointer arrives or on tap
 *  - [data-age]       shows the age for the YYYY-MM-DD birth date in the attribute
 *  - [data-parallax]  the image inside drifts a few pixels toward the pointer
 *  - [data-preview]   a row shows its cover image floating beside the pointer
 *
 * Under reduced motion only the age runs.
 */

const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const fine = matchMedia("(hover: hover) and (pointer: fine)");
const closest = <T extends Element = HTMLElement>(t: EventTarget | null, sel: string) =>
  t instanceof Element ? (t.closest(sel) as T | null) : null;

/* ─── Age ─────────────────────────────────────────────────────────────── */

function ageOn(birth: string, on = new Date()) {
  const [y, m, d] = birth.split("-").map(Number);
  const had = on.getMonth() + 1 > m || (on.getMonth() + 1 === m && on.getDate() >= d);
  return on.getFullYear() - y - (had ? 0 : 1);
}
const refreshAges = () => {
  document.querySelectorAll<HTMLElement>("[data-age]").forEach((el) => {
    const age = ageOn(el.dataset.age!);
    if (Number.isFinite(age)) el.textContent = String(age);
  });
};
refreshAges();
document.addEventListener("astro:page-load", refreshAges);

/* ─── Letter wave ─────────────────────────────────────────────────────── */

const wave = (el: HTMLElement) => {
  if (reduce.matches || el.classList.contains("is-waving")) return;
  const count = el.querySelectorAll(".ltr").length;
  el.classList.add("is-waving");
  setTimeout(() => el.classList.remove("is-waving"), count * 28 + 700);
};
let lastWave: HTMLElement | null = null;
document.addEventListener("pointerover", (e) => {
  const el = closest(e.target, "[data-wave]");
  if (el && el !== lastWave) wave(el);
  lastWave = el;
});
document.addEventListener("click", (e) => {
  const el = closest(e.target, "[data-wave]");
  if (el) wave(el);
});

/* ─── Cover drift ─────────────────────────────────────────────────────── */

document.addEventListener("pointermove", (e) => {
  if (!fine.matches || reduce.matches) return;
  const el = closest(e.target, "[data-parallax]");
  if (!el) return;
  const r = el.getBoundingClientRect();
  el.style.setProperty("--px", (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3));
  el.style.setProperty("--py", (((e.clientY - r.top) / r.height) * 2 - 1).toFixed(3));
}, { passive: true });
document.addEventListener("pointerout", (e) => {
  const el = closest(e.target, "[data-parallax]");
  if (el && !el.contains(e.relatedTarget as Node | null)) {
    el.style.setProperty("--px", "0");
    el.style.setProperty("--py", "0");
  }
});

/* ─── Floating preview ────────────────────────────────────────────────── */

const peek = document.createElement("div");
peek.className = "peek";
peek.setAttribute("aria-hidden", "true");
const peekImg = document.createElement("img");
peekImg.alt = "";
peekImg.decoding = "async";
peek.append(peekImg);
document.body.append(peek);
document.addEventListener("astro:after-swap", () => {
  if (!peek.isConnected) document.body.append(peek);
});

const pos = { x: 0, y: 0, sx: 0, sy: 0, rot: 0 };
let peekRow: HTMLElement | null = null;
let raf = 0, last = 0;

const follow = (now: number) => {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  const k = 1 - Math.exp(-dt * 12);
  const vx = (pos.x - pos.sx) * k;
  pos.sx += vx;
  pos.sy += (pos.y - pos.sy) * k;
  // sway with horizontal speed, settle back to a slight resting tilt
  const target = Math.max(-10, Math.min(10, vx * 0.9)) + 2;
  pos.rot += (target - pos.rot) * (1 - Math.exp(-dt * 8));
  peek.style.transform = `translate3d(${pos.sx + 28}px, ${pos.sy - 70}px, 0) rotate(${pos.rot.toFixed(2)}deg)`;
  if (peekRow || peek.classList.contains("is-on")) raf = requestAnimationFrame(follow);
  else raf = 0;
};

const showPeek = (row: HTMLElement | null) => {
  if (row === peekRow) return;
  peekRow = row;
  if (!row) {
    peek.classList.remove("is-on");
    return;
  }
  peekImg.src = row.dataset.preview!;
  peek.classList.add("is-on");
  if (!raf) {
    pos.sx = pos.x;
    pos.sy = pos.y;
    last = performance.now();
    raf = requestAnimationFrame(follow);
  }
};

document.addEventListener("pointermove", (e) => {
  pos.x = e.clientX;
  pos.y = e.clientY;
}, { passive: true });
document.addEventListener("pointerover", (e) => {
  if (!fine.matches || reduce.matches) return;
  showPeek(closest(e.target, "[data-preview]"));
});
document.documentElement.addEventListener("pointerleave", () => showPeek(null));
document.addEventListener("astro:before-swap", () => showPeek(null));
addEventListener("scroll", () => {
  if (peekRow && !peekRow.matches(":hover")) showPeek(null);
}, { passive: true });

export {};
