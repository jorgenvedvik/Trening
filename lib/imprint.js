// Vendetavla på dagens kort: gjør siste økt om til tallene som styrer mønsteret.
// Selve animasjonen ligger i app/flip-board.js.

const N = 48; // økta deles i 48 like lange tidsbiter

const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;

/** Fyll hull med nærmeste kjente verdi, og glatt lett mot naboene. */
function fillSmooth(values, fallback) {
  const known = values.map((v, i) => (v == null ? -1 : i)).filter((i) => i >= 0);
  if (!known.length) return values.map(() => fallback);
  const full = values.map((v, i) => v ?? values[known.reduce((a, b) => (Math.abs(b - i) < Math.abs(a - i) ? b : a))]);
  return full.map((v, i) => ((full[i - 1] ?? v) + 2 * v + (full[i + 1] ?? v)) / 4);
}

/**
 * @param run     økta fra getRuns()
 * @param streams { time, heartrate } eller null (da brukes snittpulsen)
 * @returns { hr: puls per tidsbit, mean, sd, minutes }
 */
export function runImprint(run, streams, maxHr) {
  if (!run?.movingTime) return null;
  const time = streams?.time ?? [];
  const total = time.at(-1) || run.movingTime;
  const slots = Array.from({ length: N }, () => []);
  time.forEach((t, i) => {
    const hr = streams.heartrate?.[i];
    // Over makspuls er støy fra beltet
    if (hr > 60 && hr <= maxHr) slots[Math.min(N - 1, Math.floor((t / total) * N))].push(hr);
  });
  const hr = fillSmooth(slots.map((s) => (s.length ? mean(s) : null)), run.avgHr ?? 150).map(Math.round);
  const m = mean(hr);
  return {
    hr,
    mean: Math.round(m),
    sd: Math.round(Math.sqrt(mean(hr.map((h) => (h - m) ** 2))) * 10) / 10,
    minutes: Math.round(total / 60),
  };
}
