export const fmtKm = (n) =>
  n == null ? "–" : (Math.round(n * 10) / 10).toLocaleString("nb-NO", { maximumFractionDigits: 1 });

/** «2 turer: 12,8 og 1,8 km» i den rekkefølgen de ble løpt. Null når det bare er én tur. */
export function runsText(runs) {
  if (runs.length < 2) return null;
  const km = [...runs].reverse().map((r) => fmtKm(r.km));
  return `${km.length} turer: ${km.slice(0, -1).join(", ")} og ${km.at(-1)} km`;
}

export const DAY_SHORT = ["Man", "Tir", "Ons", "Tor", "Fre", "Lør", "Søn"];
export const DAY_LONG = ["Mandag", "Tirsdag", "Onsdag", "Torsdag", "Fredag", "Lørdag", "Søndag"];
