// Logohoppet som ren matematikk, så prikken på dagens kort kan hoppe i takt med prikken i logoen.
// Tidene følger logoHop() i app/ui.js: sats → parabel opp → parabel ned → landing med ettersvingning.

export const HOP_EVENT = "split-hop";

export function hopTiming({ h = 0.4, A = 170, settle = 320 } = {}) {
  const f = Math.sqrt(h / 0.4); // lufttid ∝ √høyde
  const up = Math.round(250 * f);
  const land = A + up + Math.round(210 * f);
  return { up, land, total: land + settle };
}

const smooth = (x) => x * x * (3 - 2 * x);

/** Interpoler mellom [ms, x, y]-punkter med myk overgang. */
function keyed(points, ms) {
  const i = points.findIndex(([t]) => ms <= t);
  if (i <= 0) return points[i < 0 ? points.length - 1 : 0].slice(1);
  const [t0, x0, y0] = points[i - 1];
  const [t1, x1, y1] = points[i];
  const q = smooth((ms - t0) / (t1 - t0 || 1));
  return [x0 + (x1 - x0) * q, y0 + (y1 - y0) * q];
}

/** Posisjon ms ut i hoppet: løft (i em, som i logoen), vinkel rundt loddrett akse og klem/strekk. */
export function hopPose(ms, opts = {}) {
  const { h = 0.4, spin = 360, A = 170 } = opts;
  const { up, land, total } = hopTiming(opts);
  const k = Math.min(1.1, Math.max(0.45, h / 0.4));
  const s = (x, y) => [1 + (x - 1) * k, 1 + (y - 1) * k];

  let lift = 0;
  if (ms > A && ms <= A + up) lift = h * (1 - (1 - (ms - A) / up) ** 2);
  else if (ms > A + up && ms < land) lift = h * (1 - ((ms - A - up) / (land - A - up)) ** 2);

  // Snurren er ferdig like før landing
  const q = Math.min(1, Math.max(0, (ms - A - 30) / (land - 70 - A)));
  const angle = ((spin * Math.PI) / 180) * (1 - (1 - q) ** 2);

  const [sx, sy] = keyed(
    [
      [0, 1, 1],
      [A, ...s(1.2, 0.72)],
      [A + 70, ...s(0.86, 1.22)],
      [A + up, 1, 1],
      [land - 15, ...s(0.93, 1.1)],
      [land + 50, ...s(1.18, 0.8)],
      [land + 170, ...s(0.97, 1.03)],
      [total, 1, 1],
    ].filter(([t], i, a) => i === 0 || t > a[i - 1][0]),
    ms
  );
  return { lift, angle, sx, sy };
}
