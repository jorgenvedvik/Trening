"use client";

import { useEffect, useRef } from "react";
import { HOP_EVENT, hopPose, hopTiming } from "../lib/hop";

/* Vendetavla – bakgrunnen på dagens kort.
   Et skrått rutenett av logoprikker (−12°). Fra venstre mot høyre går økta fra start til slutt.
   Hver prikk har to sider: pulsfargen og lyset. Et mykt støyfelt bestemmer hvilken side som vises.
   Når prikken i logoen hopper, svarer en prikk på tavla med samme hopp, og naboene gir etter når den lander. */

const SK = Math.tan((12 * Math.PI) / 180);
const LIGHT = [255, 222, 170];
const HOPPER = [255, 241, 216];
const NIGHT = [20, 15, 14]; // bunnen i mørk modus, samme som i globals.css
const SIGNAL = [255, 77, 26];

/* Lyst: prikker i pulsfarge på en oransje bunn, og hopperen er lys.
   Mørkt: samme regler, men prikkene gløder svakt i mørket, og hopperen er signaloransje som i logoen. */
const THEMES = {
  light: { pulse: (c) => mix(c, DEEP, 0.1), light: (c) => mix(c, LIGHT, 0.42), hopper: HOPPER },
  dark: { pulse: (c) => mix(NIGHT, c, 0.2), light: (c) => mix(NIGHT, c, 0.5), hopper: SIGNAL },
};
const DEEP = [120, 8, 24];
const RAMP = [
  [115, [255, 158, 84]],
  [140, [255, 118, 50]],
  [158, [255, 77, 26]],
  [180, [234, 48, 48]],
];

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (x) => {
  x = clamp(x);
  return x * x * (3 - 2 * x);
};
const mix = (a, b, t) => a.map((v, k) => lerp(v, b[k], t));
const css = (c) => `rgb(${c.map(Math.round).join(",")})`;

function pulseColor(h) {
  const i = RAMP.findIndex(([x]) => h <= x);
  if (i < 0) return RAMP.at(-1)[1];
  if (i === 0) return RAMP[0][1];
  const [a, ca] = RAMP[i - 1];
  const [b, cb] = RAMP[i];
  return mix(ca, cb, (h - a) / (b - a));
}

const at = (arr, u) => {
  const x = clamp(u) * (arr.length - 1);
  const i = Math.floor(x);
  return lerp(arr[i], arr[Math.min(arr.length - 1, i + 1)], x - i);
};

/** Mykt støyfelt 0–1: tilfeldige tall i et rutenett, jevnet ut imellom. */
const hash = (n) => {
  const x = Math.sin(n * 127.1 + 31.7) * 43758.5453;
  return x - Math.floor(x);
};
function noise(x, y) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const f = smooth(x - i);
  const g = smooth(y - j);
  const h = (a, b) => hash(a + b * 57);
  return lerp(lerp(h(i, j), h(i + 1, j), f), lerp(h(i, j + 1), h(i + 1, j + 1), f), g);
}

/** Rutenettet for en økt: 20 min ≈ 8 kolonner, 50 ≈ 13, 2,5 t ≈ 22. Rotkurven gjør korte økter tydelig ulike. */
function gridFor(W, H, s) {
  const cols = Math.round(clamp(22 * Math.sqrt(s.minutes / 150), 6, 26));
  const p = W / cols;
  return { cols, p, size: p * 0.82, rows: Math.ceil(H / p) + 1 };
}
const tileX = (i, y, p, H) => (i + 0.5) * p - (y - H / 2) * SK;

function tile(ctx, x, y, size, sx, sy, color) {
  ctx.fillStyle = css(color);
  ctx.save();
  ctx.translate(x, y + size / 2); // klem og strekk fra bunnen, som i logoen
  ctx.transform(Math.max(0.04, sx), 0, -SK * sy, sy, 0, 0);
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(-size / 2, -size, size, size, size * 0.11);
  else ctx.rect(-size / 2, -size, size, size);
  ctx.fill();
  ctx.restore();
}

function paint(ctx, W, H, t, s, hop, theme) {
  const { cols, p, size, rows } = gridFor(W, H, s);
  const flock = 2 + s.sd / 6; // ujevn puls → mindre flokker
  // Tempoet dobles for hvert 14. slag: rolig tur på 142 ≈ 0,8×, terskel på 155 ≈ 1,6×, intervaller ≈ 2,6×
  const speed = clamp(2 ** ((s.mean - 146) / 14), 0.5, 2.6);
  const since = hop ? hop.ms - hopTiming(hop.opts).land : -1;

  ctx.clearRect(0, 0, W, H);
  for (let j = 0; j < rows; j++) {
    const y = (j + 0.5) * p;
    for (let i = -4; i < cols + 5; i++) {
      const x = tileX(i, y, p, H);
      if (x < -p || x > W + p) continue;
      if (hop && hop.i === i && hop.j === j) continue;
      const u = clamp(x / W);
      const v = y / W;
      const field =
        noise(u * flock + t * 0.16 * speed, v * flock * 1.1 - t * 0.1 * speed + 1000) +
        0.15 * Math.sin(t * 0.5 * speed + u * 4);
      const k = Math.cos(smooth((field - 0.38) / 0.24) * Math.PI); // 1 = pulssiden, −1 = lyssiden
      const c = pulseColor(at(s.hr, u));
      // Landingen sender en liten dempet bølge ut til naboene
      let push = 0;
      if (since > 0) {
        const d = Math.hypot(i - hop.i, j - hop.j);
        const ms = since - (d - 1) * 45;
        if (d < 3.6 && ms > 0) push = (size * 0.2 * Math.exp(-ms / 130) * Math.sin(ms / 48)) / d;
      }
      tile(ctx, x, y + push, size, Math.abs(k), 1, k > 0 ? theme.pulse(c) : theme.light(c));
    }
  }

  if (hop) {
    const y = (hop.j + 0.5) * p;
    const { total } = hopTiming(hop.opts);
    const pose = hopPose(hop.ms, hop.opts);
    const glow = smooth(hop.ms / 140) * smooth((total + FADE - hop.ms) / FADE);
    const base = theme.pulse(pulseColor(at(s.hr, clamp(tileX(hop.i, y, p, H) / W))));
    // Prikken i logoen er 0,2 em bred, så løftet blir like høyt i forhold til størrelsen
    tile(ctx, tileX(hop.i, y, p, H), y - (pose.lift / 0.2) * size, size, Math.abs(Math.cos(pose.angle)) * pose.sx, pose.sy, mix(base, theme.hopper, glow));
  }
}
const FADE = 700; // prikken gløder litt etter landing før den glir inn i tavla igjen

/** Velg en prikk som har fri plass å hoppe på: ikke bak tekst, bokser eller knapp. */
function pickTile(cv, W, H, s) {
  const { cols, p, size, rows } = gridFor(W, H, s);
  const o = cv.getBoundingClientRect();
  const card = cv.closest(".today");
  const boxes = [...card.querySelectorAll(".tb, .rest-btn, .rest-form")].map((el) => el.getBoundingClientRect());
  const text = [...card.querySelectorAll(".eyebrow, .today-head, .today-body")].flatMap((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return [...range.getClientRects()];
  });
  const hits = (list, x, top, bottom) =>
    list.some((r) => x + size * 0.6 > r.left - o.left && x - size * 0.6 < r.right - o.left && bottom > r.top - o.top && top < r.bottom - o.top);
  const free = [];
  const ok = [];
  for (let j = 1; j < rows; j++) {
    const y = (j + 0.5) * p;
    if (y + size / 2 > H) continue;
    for (let i = -4; i < cols + 5; i++) {
      const x = tileX(i, y, p, H);
      if (x < size * 0.7 || x > W - size * 0.7) continue;
      const top = y - size * 2.7;
      if (hits(boxes, x, y - size / 2, y + size / 2)) continue;
      if (hits(text, x, y - size / 2, y + size / 2)) continue;
      ok.push({ i, j });
      if (top > 0 && !hits(boxes, x, top, y) && !hits(text, x, top, y)) free.push({ i, j });
    }
  }
  const list = free.length ? free : ok;
  return list[Math.floor(Math.random() * list.length)] ?? null;
}

export function FlipBoard({ data }) {
  const ref = useRef(null);

  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext("2d");
    if (!ctx) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dark = window.matchMedia("(prefers-color-scheme: dark)");
    let theme = dark.matches ? THEMES.dark : THEMES.light;
    let W = 0, H = 0, raf = 0, last = 0, t = 3, visible = true, hop = null;

    const size = () => {
      const d = Math.min(2, window.devicePixelRatio || 1);
      W = cv.clientWidth;
      H = cv.clientHeight;
      cv.width = W * d;
      cv.height = H * d;
      ctx.setTransform(d, 0, 0, d, 0, 0);
      if (W && H) paint(ctx, W, H, t, data, hop, theme);
    };
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      if (!hop && now - last < 30) return; // ca. 30 bilder i sekundet holder, og sparer batteri. Hoppet får full fart.
      t += Math.min(0.1, (now - last) / 1000);
      last = now;
      if (hop) {
        hop.ms = now - hop.start;
        if (hop.ms > hopTiming(hop.opts).total + FADE) hop = null;
      }
      if (W && H) paint(ctx, W, H, t, data, hop, theme);
    };
    // Står stille når kortet er utenfor skjermen eller fanen er skjult
    const sync = () => {
      cancelAnimationFrame(raf);
      if (!still && visible && !document.hidden) raf = requestAnimationFrame(loop);
    };
    const onHop = (e) => {
      if (still || !visible || document.hidden || !W) return;
      // Dobbelthopp: samme prikk fortsetter
      const spot = hop ?? pickTile(cv, W, H, data);
      if (spot) hop = { i: spot.i, j: spot.j, opts: e.detail, start: performance.now(), ms: 0 };
    };
    window.addEventListener(HOP_EVENT, onHop);
    const onTheme = () => {
      theme = dark.matches ? THEMES.dark : THEMES.light;
      if (W && H) paint(ctx, W, H, t, data, hop, theme);
    };
    dark.addEventListener("change", onTheme);
    const ro = new ResizeObserver(size);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      sync();
    });
    ro.observe(cv);
    io.observe(cv);
    document.addEventListener("visibilitychange", sync);
    size();
    cv.classList.add("on");
    sync();
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener(HOP_EVENT, onHop);
      dark.removeEventListener("change", onTheme);
    };
  }, [data]);

  const stops = Array.from({ length: 13 }, (_, i) => css(pulseColor(at(data.hr, i / 12))));
  return (
    <div className="imprint" style={{ background: `linear-gradient(102deg, ${stops.join(", ")})` }} aria-hidden>
      <canvas ref={ref} />
    </div>
  );
}
