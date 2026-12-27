"use client";

import { useEffect, useRef } from "react";

/* Vendetavla – bakgrunnen på dagens kort.
   Et skrått rutenett av logoprikker (−12°). Fra venstre mot høyre går økta fra start til slutt.
   Hver prikk har to sider: pulsfargen og lyset. Et mykt støyfelt bestemmer hvilken side som vises. */

const SK = Math.tan((12 * Math.PI) / 180);
const LIGHT = [255, 222, 170];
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

function paint(ctx, W, H, t, s) {
  const cols = Math.round(clamp(s.minutes / 6.5, 9, 22)); // lengre økt → flere, mindre prikker
  const p = W / cols;
  const flock = 2 + s.sd / 6; // ujevn puls → mindre flokker
  const speed = s.mean / 146; // hardere økt → raskere vending
  const size = p * 0.82;
  const r = size * 0.11;

  ctx.clearRect(0, 0, W, H);
  for (let j = 0; j * p < H + p; j++) {
    const y = (j + 0.5) * p;
    for (let i = -4; i < cols + 5; i++) {
      const x = (i + 0.5) * p - (y - H / 2) * SK;
      if (x < -p || x > W + p) continue;
      const u = clamp(x / W);
      const v = y / W;
      const field =
        noise(u * flock + t * 0.16 * speed, v * flock * 1.1 - t * 0.1 * speed + 1000) +
        0.15 * Math.sin(t * 0.5 * speed + u * 4);
      const k = Math.cos(smooth((field - 0.38) / 0.24) * Math.PI); // 1 = pulssiden, −1 = lyssiden
      const c = pulseColor(at(s.hr, u));
      ctx.fillStyle = css(k > 0 ? mix(c, DEEP, 0.1) : mix(c, LIGHT, 0.42));
      ctx.save();
      ctx.translate(x, y);
      ctx.transform(Math.max(0.04, Math.abs(k)), 0, -SK, 1, 0, 0);
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(-size / 2, -size / 2, size, size, r);
      else ctx.rect(-size / 2, -size / 2, size, size);
      ctx.fill();
      ctx.restore();
    }
  }
}

export function FlipBoard({ data }) {
  const ref = useRef(null);

  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext("2d");
    if (!ctx) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let W = 0, H = 0, raf = 0, last = 0, t = 3, visible = true;

    const size = () => {
      const d = Math.min(2, window.devicePixelRatio || 1);
      W = cv.clientWidth;
      H = cv.clientHeight;
      cv.width = W * d;
      cv.height = H * d;
      ctx.setTransform(d, 0, 0, d, 0, 0);
      if (W && H) paint(ctx, W, H, t, data);
    };
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      if (now - last < 30) return; // ca. 30 bilder i sekundet holder, og sparer batteri
      t += Math.min(0.1, (now - last) / 1000);
      last = now;
      if (W && H) paint(ctx, W, H, t, data);
    };
    // Står stille når kortet er utenfor skjermen eller fanen er skjult
    const sync = () => {
      cancelAnimationFrame(raf);
      if (!still && visible && !document.hidden) raf = requestAnimationFrame(loop);
    };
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
    };
  }, [data]);

  const stops = Array.from({ length: 13 }, (_, i) => css(pulseColor(at(data.hr, i / 12))));
  return (
    <div className="imprint" style={{ background: `linear-gradient(102deg, ${stops.join(", ")})` }} aria-hidden>
      <canvas ref={ref} />
    </div>
  );
}
