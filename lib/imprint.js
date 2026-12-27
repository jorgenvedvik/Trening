// Avtrykk av siste økt: bakgrunnen på dagens kort, regnet ut fra treningsdataene.
//   én ribbe          = 3 minutter (lang økt → mange, tynne ribber)
//   fargen            = pulsen (rav = rolig, signaloransje = sone 2/3, rød = hardt)
//   ribbens bredde    = distansen på de tre minuttene (raskere = bredere)
//   den mørke bølgen  = terrenget (mølle = flatt)
//   glansen i ribbene = kadensen (høyere = skarpere)

const SLICE = 180;
const MIN_RIBS = 5;
const MAX_RIBS = 60;

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);

const RAMP = [
  [115, [255, 166, 92]],
  [140, [255, 126, 56]],
  [158, [255, 77, 26]],
  [180, [222, 36, 52]],
];

function pulseColor(hr) {
  const i = Math.max(1, RAMP.findIndex(([h]) => hr <= h));
  const [h1, c1] = hr > RAMP.at(-1)[0] ? RAMP.at(-1) : RAMP[i];
  const [h0, c0] = hr > RAMP.at(-1)[0] ? RAMP.at(-1) : RAMP[i - 1];
  const t = h1 === h0 ? 1 : clamp((hr - h0) / (h1 - h0));
  return `rgb(${c0.map((v, k) => Math.round(v + (c1[k] - v) * t)).join(",")})`;
}

/** Fyll hull med nærmeste kjente verdi, og glatt lett mot naboene. */
function fillSmooth(values, fallback) {
  const known = values.map((v, i) => (v == null ? -1 : i)).filter((i) => i >= 0);
  if (!known.length) return values.map(() => fallback);
  const full = values.map((v, i) => v ?? values[known.reduce((a, b) => (Math.abs(b - i) < Math.abs(a - i) ? b : a))]);
  return full.map((v, i) => ((full[i - 1] ?? v) + 2 * v + (full[i + 1] ?? v)) / 4);
}

/**
 * @param run     økta fra getRuns()
 * @param streams { time, distance, heartrate, altitude, cadence } eller null
 * @returns liste med ribber { w, from, to, y, gloss }
 */
export function runImprint(run, streams, maxHr) {
  if (!run?.movingTime) return null;
  const time = streams?.time ?? [];
  const total = time.at(-1) || run.movingTime;
  const n = Math.round(clamp(total / SLICE, MIN_RIBS, MAX_RIBS));
  const slots = Array.from({ length: n }, () => ({ hr: [], alt: [], cad: [], dist: [] }));
  time.forEach((t, i) => {
    const s = slots[Math.min(n - 1, Math.floor((t / total) * n))];
    const hr = streams.heartrate?.[i];
    if (hr > 60 && hr <= maxHr) s.hr.push(hr); // over makspuls er støy fra beltet
    if (streams.altitude?.[i] != null) s.alt.push(streams.altitude[i]);
    if (streams.cadence?.[i] > 40) s.cad.push(streams.cadence[i] * 2);
    if (streams.distance?.[i] != null) s.dist.push(streams.distance[i]);
  });

  const hr = fillSmooth(slots.map((s) => mean(s.hr)), run.avgHr ?? 150);
  const alt = fillSmooth(slots.map((s) => mean(s.alt)), 0);
  const cad = fillSmooth(slots.map((s) => mean(s.cad)), run.cadence ?? 160);
  const dist = fillSmooth(slots.map((s) => (s.dist.length > 1 ? s.dist.at(-1) - s.dist[0] : null)), 1);

  const lo = Math.min(...alt);
  // Minst 60 høydemeter for fullt utslag, så flate turer faktisk ser flate ut
  const span = Math.max(60, Math.max(...alt) - lo);
  const avgDist = mean(dist) || 1;

  return hr.map((h, i) => ({
    w: Math.round(clamp(dist[i] / avgDist, 0.5, 1.8) * 100) / 100,
    from: pulseColor(h),
    to: pulseColor(hr[i + 1] ?? h),
    y: Math.round(58 - 44 * ((alt[i] - lo) / span)),
    gloss: Math.round((0.05 + 0.13 * clamp((cad[i] - 130) / 45)) * 100) / 100,
  }));
}
