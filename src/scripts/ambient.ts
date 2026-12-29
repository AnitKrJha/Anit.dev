/*
 * Ambient effects for anit.dev.
 *
 *  1. Background: a slow, low-contrast field of warm and cool light behind the
 *     page, rendered at a quarter of screen resolution at about 30 fps.
 *     A click sends a wave out across the whole background.
 *  2. Living border: one hairline frame drawn by a shader around whatever
 *     [data-glow] element the pointer rests on. It breathes with noise, swells
 *     under the pointer, and travels and reshapes (position, size, corner
 *     radius) between items of the same group.
 *
 * All follow the light/dark theme (the `.dark` class on <html>).
 * Hover and clicks use event delegation, so nothing needs rebinding after a
 * view-transition page swap.
 *
 * Still background and no border shader: reduced motion, touch screens, no WebGL.
 * Then <html> gets `.no-bg` and/or `.no-glow`, and CSS paints plain stand-ins.
 */

type Uniforms = Record<string, WebGLUniformLocation | null>;

const root = document.documentElement;
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const fine = matchMedia("(hover: hover) and (pointer: fine)");
const isDark = () => root.classList.contains("dark");

// View transitions copy <html>'s class list from the next page, so fallback flags are re-applied after each swap.
const flags = new Set<string>();
const flag = (name: string) => {
  flags.add(name);
  root.classList.add(name);
};
document.addEventListener("astro:after-swap", () => flags.forEach((f) => root.classList.add(f)));

const VERT = `
  attribute vec2 aPos;
  void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const NOISE = `
  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
`;

function program(gl: WebGLRenderingContext, frag: string, names: string[]) {
  const compile = (type: number, src: string) => {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? "compile");
    return sh;
  };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, frag));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? "link");
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, "aPos");
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const u: Uniforms = {};
  for (const n of names) u[n] = gl.getUniformLocation(prog, n);
  return u;
}

/* Theme colours, linear-ish RGB 0..1. Kept in one place so both shaders agree. */
const THEMES = {
  dark: {
    ground: [12 / 255, 12 / 255, 11 / 255],
    // on near-black, thin wide glows turn brown and warm + teal overlaps turn olive,
    // so dark keeps the glow concentrated: little base glow, a redder ember, a bluer teal
    lift: [0.064, 0.062, 0.06], liftAmt: 0.55,
    warm: [1.0, 0.36, 0.14], warmAmt: 0.15,
    cool: [0.2, 0.76, 0.82], coolAmt: 0.095,
    floor: 0.25, overlap: 1.0,
    // living border: ember -> sand -> teal, hot spot goes toward white
    a: [1.0, 0.44, 0.18], b: [0.97, 0.9, 0.76], c: [0.27, 0.83, 0.75], hot: [1, 1, 1], glow: 1.0,
  },
  light: {
    ground: [243 / 255, 240 / 255, 233 / 255],
    lift: [1.0, 0.995, 0.985], liftAmt: 0.35,
    warm: [1.0, 0.58, 0.32], warmAmt: 0.44,
    cool: [0.4, 0.8, 0.76], coolAmt: 0.32,
    floor: 1.0, overlap: 0.85,
    // on paper: vivid ember -> gold -> teal, hot spot goes toward deep ember
    a: [0.97, 0.4, 0.1], b: [0.92, 0.62, 0.16], c: [0.0, 0.6, 0.55], hot: [0.78, 0.24, 0.04], glow: 0.9,
  },
};
const theme = () => (isDark() ? THEMES.dark : THEMES.light);

/* ─── 1. Background ────────────────────────────────────────────────────── */

function startBackground(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("webgl", { alpha: false, antialias: false, depth: false });
  if (!ctx) return false;
  const gl: WebGLRenderingContext = ctx;

  const frag = `
    precision mediump float;
    uniform vec2 uRes;
    uniform float uTime;
    uniform vec3 uGround, uLift, uWarm, uCool;
    uniform float uLiftAmt, uWarmAmt, uCoolAmt;
    uniform float uFloor;    // how much always-on glow the lights carry (lifts the quiet moments)
    uniform float uOverlap;  // how strongly warm pushes cool out where both are present
    uniform vec3 uMouse;   // xy in uv, z presence 0..1
    uniform vec4 uRip[3];  // click waves: xy in uv, z age (s, < 0 = off), w seed 0..1
    ${NOISE}
    float fbm(vec2 p) {
      float v = 0.0, a = 0.5;
      for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.02 + 17.1; a *= 0.5; }
      return v;
    }
    // a soft vortex: light swirls around c and gathers under it
    vec2 stir(vec2 p, vec2 c, float r2, float amt, float spin) {
      vec2 d = p - c;
      float k = exp(-dot(d, d) / r2) * amt;
      return p + vec2(-d.y, d.x) * k * spin + d * k * 0.15;
    }
    void main() {
      vec2 uv = gl_FragCoord.xy / uRes;
      vec2 A = vec2(uRes.x / uRes.y, 1.0) * 1.4;
      vec2 p = uv * A;
      float T = uTime;
      float t = T * 0.09;

      // two lights wander on slow, never-repeating paths and stir the field on their own
      vec2 s1 = vec2(0.5 + 0.34 * sin(T * 0.071) + 0.08 * sin(T * 0.23), 0.62 + 0.22 * cos(T * 0.053));
      vec2 s2 = vec2(0.5 + 0.38 * cos(T * 0.047 + 2.0), 0.45 + 0.28 * sin(T * 0.061 + 1.3) + 0.06 * cos(T * 0.19));
      p = stir(p, s1 * A, 0.32, 1.0, 0.55);
      p = stir(p, s2 * A, 0.26, 1.0, -0.45);

      // the pointer stirs it too
      vec2 dm = p - uMouse.xy * A;
      float pull = exp(-dot(dm, dm) / 0.22) * uMouse.z;
      p += vec2(-dm.y, dm.x) * pull * 0.45 + dm * pull * 0.15;

      // clicks: a wave packet runs out across the whole screen, like a drop on still water.
      // It bends the light it passes through (a clean refraction, not a smoky fold),
      // and its crest catches a little light. Each click varies speed, wavelength and tint.
      float crest = 0.0, crestWarm = 0.0;
      for (int i = 0; i < 3; i++) {
        vec4 r = uRip[i];
        if (r.z < 0.0) continue;
        float sd = r.w;
        float speed = mix(0.85, 1.35, fract(sd * 7.13));
        float freq = mix(16.0, 30.0, fract(sd * 3.71));
        float spread = mix(0.12, 0.22, fract(sd * 5.29));
        vec2 dr = p - r.xy * A;
        float rd = length(dr);
        float x = rd - r.z * speed;                       // distance behind the front
        float env = exp(-pow(x / spread, 2.0)) * step(-spread * 2.0, x);
        float fade = exp(-r.z * 0.55) / (1.0 + rd * 0.8) * smoothstep(0.0, 0.15, r.z);
        float wave = sin(x * freq) * env * fade;
        vec2 dir = dr / max(rd, 1e-3);
        p += dir * wave * 0.03;
        float c = max(wave, 0.0) * env;
        crest += c;
        crestWarm += c * step(0.5, fract(sd * 11.0));
      }

      // domain-warped noise: folds of light that keep moving
      vec2 w = vec2(fbm(p + vec2(0.0, t)), fbm(p + vec2(5.2, 1.3) - t * 0.8));
      float f = fbm(p + 2.6 * w + vec2(t * 0.6, -t * 0.4));
      float breathe = 0.82 + 0.18 * sin(T * 0.5) * sin(T * 0.17 + 1.0);
      float near1 = exp(-dot(uv - s1, uv - s1) / 0.06);
      float near2 = exp(-dot(uv - s2, uv - s2) / 0.05);
      // Folds keep their full contrast. The wandering lights always carry a glow of their own,
      // so the field never empties out, and a soft knee rounds off the brightest peaks.
      float warm = (smoothstep(0.4, 0.86, f) * (1.0 + 0.6 * near1) + (0.35 * near1 + 0.07) * uFloor) * breathe;
      float cool = (smoothstep(0.46, 0.9, w.y) * (1.0 + 0.6 * near2) + (0.3 * near2 + 0.05) * uFloor);
      warm = 1.25 * (1.0 - exp(-warm * 1.15));
      cool = 1.2 * (1.0 - exp(-cool * 1.2)) * (1.0 - min(warm, 1.0) * uOverlap);

      // light weighted to the upper middle, and toward the pointer
      float v = smoothstep(1.35, 0.1, length((uv - vec2(0.5, 0.62)) * vec2(1.1, 1.0)));
      float where = clamp(v + pull * 0.9, 0.0, 1.0);

      vec3 col = mix(uGround, uLift, uLiftAmt * v);
      col = mix(col, uWarm, clamp(warm * (1.0 + pull) * uWarmAmt * where, 0.0, 1.0));
      col = mix(col, uCool, clamp(cool * uCoolAmt * where, 0.0, 1.0));
      // wave crests: a thin line of light, warm or cool per click
      float cw = clamp(crest, 0.0, 1.0);
      col = mix(col, mix(uCool, uWarm, clamp(crestWarm / max(crest, 1e-3), 0.0, 1.0)), cw * (uWarmAmt + uCoolAmt) * 0.9);
      col = mix(col, uLift, cw * uLiftAmt * 0.5);
      gl_FragColor = vec4(col, 1.0);
    }
  `;

  let u: Uniforms;
  try {
    u = program(gl, frag, [
      "uRes", "uTime", "uGround", "uLift", "uWarm", "uCool", "uLiftAmt", "uWarmAmt", "uCoolAmt", "uFloor", "uOverlap", "uMouse", "uRip",
    ]);
  } catch (err) {
    console.warn("ambient: background shader unavailable", err);
    return false;
  }

  const SCALE = 0.25;
  const FRAME = 1000 / 30;
  const start = performance.now() - 40000; // begin mid-drift
  let raf = 0, last = 0;

  const setTheme = () => {
    const th = theme();
    gl.uniform3fv(u.uGround, th.ground);
    gl.uniform3fv(u.uLift, th.lift);
    gl.uniform1f(u.uLiftAmt, th.liftAmt);
    gl.uniform3fv(u.uWarm, th.warm);
    gl.uniform3fv(u.uCool, th.cool);
    gl.uniform1f(u.uWarmAmt, th.warmAmt);
    gl.uniform1f(u.uCoolAmt, th.coolAmt);
    gl.uniform1f(u.uFloor, th.floor);
    gl.uniform1f(u.uOverlap, th.overlap);
  };
  // pointer, in uv space (GL origin bottom-left); eased so the light follows lazily
  const m = { x: 0.5, y: 0.6, sx: 0.5, sy: 0.6, on: 0, son: 0 };
  const waves = [0, 1, 2].map(() => ({ x: 0.5, y: 0.5, at: -1e9, seed: 0 }));
  let nextWave = 0;
  const waveData = new Float32Array(12);
  let lastT = performance.now();
  const draw = (now: number) => {
    const dt = Math.min((now - lastT) / 1000, 0.1);
    lastT = now;
    const k = 1 - Math.exp(-dt * 2.6);
    m.sx += (m.x - m.sx) * k;
    m.sy += (m.y - m.sy) * k;
    m.son += (m.on - m.son) * (1 - Math.exp(-dt * 1.8));
    gl.uniform1f(u.uTime, (now - start) / 1000);
    gl.uniform3f(u.uMouse, m.sx, m.sy, m.son);
    waves.forEach((w, i) => {
      const age = (now - w.at) / 1000;
      waveData.set([w.x, w.y, age < 6 ? age : -1, w.seed], i * 4);
    });
    gl.uniform4fv(u.uRip, waveData);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  addEventListener("pointermove", (e) => {
    m.x = e.clientX / innerWidth;
    m.y = 1 - e.clientY / innerHeight;
    m.on = e.pointerType === "mouse" ? 1 : 0.7;
  }, { passive: true });
  document.documentElement.addEventListener("pointerleave", () => { m.on = 0; });
  addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const w = waves[nextWave];
    nextWave = (nextWave + 1) % waves.length;
    w.x = e.clientX / innerWidth;
    w.y = 1 - e.clientY / innerHeight;
    w.at = performance.now();
    w.seed = Math.random();
  }, { passive: true });
  const resize = () => {
    canvas.width = Math.max(1, Math.round(innerWidth * SCALE));
    canvas.height = Math.max(1, Math.round(innerHeight * SCALE));
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(u.uRes, canvas.width, canvas.height);
    draw(performance.now());
  };
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    if (now - last < FRAME) return;
    last = now;
    draw(now);
  };
  const update = () => {
    cancelAnimationFrame(raf);
    if (!reduce.matches) raf = requestAnimationFrame(loop);
    else draw(performance.now());
  };

  setTheme();
  resize();
  update();
  canvas.classList.add("is-live");

  addEventListener("resize", resize);
  reduce.addEventListener("change", update);
  fine.addEventListener("change", update);
  new MutationObserver(() => {
    setTheme();
    draw(performance.now());
  }).observe(root, { attributes: true, attributeFilter: ["class"] });
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    cancelAnimationFrame(raf);
    canvas.classList.remove("is-live");
    flag("no-bg");
  });
  return true;
}

/* ─── 2. Living border ─────────────────────────────────────────────────── */

/*
 * The frame only travels inside one group (a list, a card grid, a row of buttons).
 * The canvas is moved into that group and positioned inside it, so it scrolls
 * with the page natively instead of being re-placed every frame. Moving to
 * another group makes the frame fade in fresh there instead of flying across.
 *
 * A group is the nearest [data-glow-group], otherwise the nearest ancestor (up to
 * three levels) that holds more than one [data-glow], otherwise the parent.
 */
function groupOf(el: HTMLElement): HTMLElement {
  const explicit = el.closest<HTMLElement>("[data-glow-group]");
  if (explicit) return explicit;
  let node = el.parentElement;
  for (let i = 0; node && i < 3; i++, node = node.parentElement) {
    if (node.querySelectorAll("[data-glow]").length > 1) return node;
  }
  return el.parentElement ?? el;
}

function startGlow() {
  if (!fine.matches || reduce.matches) return false;
  const canvas = document.createElement("canvas");
  canvas.className = "glow-canvas";
  canvas.setAttribute("aria-hidden", "true");
  const ctx = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false });
  if (!ctx) return false;
  const gl: WebGLRenderingContext = ctx;

  const frag = `
    precision highp float;
    uniform float uTime;
    uniform vec4  uRect;    // centre xy, half size xy (device px, GL origin bottom-left)
    uniform float uRadius;
    uniform vec2  uMouse;
    uniform float uOn;      // 0..1 presence
    uniform float uMotion;  // 0..1 how fast the frame is travelling
    uniform float uDpr;
    uniform vec3  uA, uB, uC, uHot;
    uniform float uGlow;
    ${NOISE}
    float fbm(vec2 p) {
      float v = 0.0, a = 0.5;
      for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 11.7; a *= 0.5; }
      return v;
    }
    float sdRoundBox(vec2 p, vec2 b, float r) {
      r = min(r, min(b.x, b.y));
      vec2 q = abs(p) - b + r;
      return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
    }
    vec3 palette(float t) {
      t = fract(t) * 3.0;
      if (t < 1.0) return mix(uA, uB, smoothstep(0.0, 1.0, t));
      if (t < 2.0) return mix(uB, uC, smoothstep(0.0, 1.0, t - 1.0));
      return mix(uC, uA, smoothstep(0.0, 1.0, t - 2.0));
    }
    void main() {
      float s = uDpr;
      vec2 p = gl_FragCoord.xy;
      vec2 q = p - uRect.xy;
      float d = sdRoundBox(q, uRect.zw, uRadius * s);

      // slow organic breathing along the edge; stronger while travelling
      float n = fbm(q / (90.0 * s) + vec2(uTime * 0.13, -uTime * 0.09));
      float wobble = (n - 0.5) * (3.0 + 16.0 * uMotion) * s;

      // the pointer pushes the edge out and sends small ripples along it
      float md = length(p - uMouse);
      float near = exp(-(md * md) / (2.0 * pow(64.0 * s, 2.0)));
      float ripple = sin(md / (8.0 * s) - uTime * 5.0) * exp(-md / (90.0 * s)) * 1.4 * s;

      float e = d - wobble - near * 6.0 * s - ripple;
      float ae = abs(e);

      float halfW = (0.55 + 0.5 * near) * s;
      float line = 1.0 - smoothstep(halfW, halfW + 1.0 * s, ae);
      float glow = (exp(-ae / (7.0 * s)) * 0.22 + exp(-ae / (28.0 * s)) * 0.07) * uGlow;
      float inside = 1.0 - smoothstep(-1.0 * s, 1.0 * s, e);
      float wash = inside * near * 0.05 * uGlow;

      float ang = atan(q.y, q.x) / 6.2831853;
      vec3 col = palette(ang + uTime * 0.05 + n * 0.4);
      col = mix(col, uHot, near * 0.45);

      float a = clamp((line * (0.6 + 0.4 * near) + glow * (0.5 + 0.9 * near) + wash) * uOn, 0.0, 1.0);
      gl_FragColor = vec4(col * a, a);
    }
  `;

  let u: Uniforms;
  try {
    u = program(gl, frag, [
      "uTime", "uRect", "uRadius", "uMouse", "uRip", "uOn", "uMotion", "uDpr", "uA", "uB", "uC", "uHot", "uGlow",
    ]);
  } catch (err) {
    console.warn("ambient: border shader unavailable", err);
    return false;
  }

  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0, 0, 0, 0);

  const setTheme = () => {
    const th = theme();
    gl.uniform3fv(u.uA, th.a);
    gl.uniform3fv(u.uB, th.b);
    gl.uniform3fv(u.uC, th.c);
    gl.uniform3fv(u.uHot, th.hot);
    gl.uniform1f(u.uGlow, th.glow);
  };

  const PAD = 56; // room around the group for the glow and the pointer bulge (css px)
  const MAX_SIDE = 4096; // device px
  let dpr = 1, W = 0, H = 0;
  // Frame and pointer are kept relative to the group, which scrolls with the page.
  const frame = { x: 0, y: 0, w: 0, h: 0, r: 16 };
  const mouse = { x: -1e4, y: -1e4, sx: -1e4, sy: -1e4 };
  const client = { x: -1, y: -1 };
  let active: HTMLElement | null = null;
  let group: HTMLElement | null = null;
  let on = 0, motion = 0, running = false, last = 0;
  const t0 = performance.now();
  let lastScissor: [number, number, number, number] | null = null;

  const clearAll = () => {
    gl.disable(gl.SCISSOR_TEST);
    gl.clear(gl.COLOR_BUFFER_BIT);
    lastScissor = null;
  };

  const fit = () => {
    if (!group) return;
    const g = group.getBoundingClientRect();
    const cw = g.width + PAD * 2, ch = g.height + PAD * 2;
    dpr = Math.min(devicePixelRatio || 1, 2, MAX_SIDE / cw, MAX_SIDE / ch);
    const w = Math.max(1, Math.round(cw * dpr)), h = Math.max(1, Math.round(ch * dpr));
    canvas.style.width = `${cw}px`;
    canvas.style.height = `${ch}px`;
    if (w !== W || h !== H) {
      W = canvas.width = w;
      H = canvas.height = h;
      gl.viewport(0, 0, W, H);
    }
    clearAll();
  };
  const ro = new ResizeObserver(() => { fit(); wake(); });

  const moveTo = (g: HTMLElement) => {
    ro.disconnect();
    group = g;
    if (getComputedStyle(g).position === "static") g.style.position = "relative";
    g.append(canvas);
    ro.observe(g);
    fit();
  };

  // Item box relative to the group, plus PAD (the canvas's own offset).
  const targetBox = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const g = group!.getBoundingClientRect();
    const rad = parseFloat(el.dataset.glowRadius || "16");
    return {
      x: r.left - g.left + PAD, y: r.top - g.top + PAD, w: r.width, h: r.height,
      r: Math.min(rad, r.height / 2, r.width / 2),
    };
  };

  const setActive = (el: HTMLElement | null) => {
    if (el === active) return;
    if (el) {
      const g = groupOf(el);
      if (g !== group) {
        on = 0;
        motion = 0;
        moveTo(g);
      }
      if (on < 0.05) Object.assign(frame, targetBox(el)); // appear in place, don't fly in
    }
    active = el;
    wake();
  };

  const hit = () => {
    if (client.x < 0) return;
    const el = document.elementFromPoint(client.x, client.y)?.closest<HTMLElement>("[data-glow]") ?? null;
    setActive(el);
  };

  // Delegated, so it keeps working after view-transition swaps.
  document.addEventListener("pointerover", (e) => {
    setActive((e.target as Element | null)?.closest<HTMLElement>("[data-glow]") ?? null);
  });
  document.documentElement.addEventListener("pointerleave", () => {
    client.x = -1;
    setActive(null);
  });
  addEventListener("pointermove", (e) => {
    client.x = e.clientX;
    client.y = e.clientY;
  }, { passive: true });
  // While scrolling under a still pointer, hover events can lag: hit-test once per frame instead.
  let scrollQueued = false;
  addEventListener("scroll", () => {
    if (scrollQueued) return;
    scrollQueued = true;
    requestAnimationFrame(() => {
      scrollQueued = false;
      hit();
    });
  }, { passive: true });

  function wake() {
    if (running) return;
    running = true;
    last = performance.now();
    requestAnimationFrame(tick);
  }

  function tick(now: number) {
    const dt = Math.min((now - last) / 1000, 1 / 20);
    last = now;
    if (active && !active.isConnected) active = null;

    const goal = active ? 1 : 0;
    on += (goal - on) * (1 - Math.exp(-dt * (goal > on ? 12 : 8)));

    let speed = 0;
    if (active && group) {
      const t = targetBox(active);
      const k = 1 - Math.exp(-dt * 16);
      const px = frame.x + frame.w / 2, py = frame.y + frame.h / 2;
      frame.x += (t.x - frame.x) * k;
      frame.y += (t.y - frame.y) * k;
      frame.w += (t.w - frame.w) * k;
      frame.h += (t.h - frame.h) * k;
      frame.r += (t.r - frame.r) * k;
      speed = Math.hypot(frame.x + frame.w / 2 - px, frame.y + frame.h / 2 - py) / Math.max(dt, 1e-3);
    }
    const m = Math.min(speed / 1800, 1);
    motion += (m - motion) * (1 - Math.exp(-dt * (m > motion ? 14 : 4)));

    if (group && client.x >= 0) {
      const g = group.getBoundingClientRect();
      mouse.x = client.x - g.left + PAD;
      mouse.y = client.y - g.top + PAD;
      if (mouse.sx < -1e3) { mouse.sx = mouse.x; mouse.sy = mouse.y; }
    }
    const km = 1 - Math.exp(-dt * 20);
    mouse.sx += (mouse.x - mouse.sx) * km;
    mouse.sy += (mouse.y - mouse.sy) * km;

    if (group) draw((now - t0) / 1000);

    if (!active && on < 0.004) {
      clearAll();
      running = false;
      return;
    }
    requestAnimationFrame(tick);
  }

  function draw(time: number) {
    // canvas css px -> device px with GL's bottom-left origin
    const pad = 64;
    const sx = Math.max(0, Math.floor((frame.x - pad) * dpr));
    const sy = Math.max(0, Math.floor(H - (frame.y + frame.h + pad) * dpr));
    const sw = Math.min(W, Math.ceil((frame.x + frame.w + pad) * dpr)) - sx;
    const sh = Math.min(H, Math.ceil(H - (frame.y - pad) * dpr)) - sy;

    // only touch the area around the frame: wipe last frame's box, then paint this one
    gl.enable(gl.SCISSOR_TEST);
    if (lastScissor) {
      gl.scissor(...lastScissor);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    if (sw <= 0 || sh <= 0) { lastScissor = null; return; }
    gl.scissor(sx, sy, sw, sh);
    gl.clear(gl.COLOR_BUFFER_BIT);
    lastScissor = [sx, sy, sw, sh];

    gl.uniform1f(u.uTime, time);
    gl.uniform4f(u.uRect, (frame.x + frame.w / 2) * dpr, H - (frame.y + frame.h / 2) * dpr, (frame.w / 2) * dpr, (frame.h / 2) * dpr);
    gl.uniform1f(u.uRadius, frame.r);
    gl.uniform2f(u.uMouse, mouse.sx * dpr, H - mouse.sy * dpr);
    gl.uniform1f(u.uOn, on);
    gl.uniform1f(u.uMotion, motion);
    gl.uniform1f(u.uDpr, dpr);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  setTheme();
  canvas.style.setProperty("--glow-pad", `${PAD}px`);

  addEventListener("resize", () => { fit(); wake(); });
  document.addEventListener("astro:before-swap", () => {
    setActive(null);
    on = 0;
    ro.disconnect();
    canvas.remove();
    group = null;
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden) setActive(null); });
  new MutationObserver(setTheme).observe(root, { attributes: true, attributeFilter: ["class"] });
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    canvas.remove();
    flag("no-glow");
  });
  return true;
}

/* ─── Boot (module scripts run once, even with view transitions) ──────── */

const bg = document.querySelector<HTMLCanvasElement>(".bg-canvas");
if (!bg || !startBackground(bg)) flag("no-bg");
if (!startGlow()) flag("no-glow");

export {};
