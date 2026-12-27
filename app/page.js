import { getRuns, stravaConfigured } from "../lib/strava";
import {
  plan,
  weekFor,
  todayPlan,
  daysToRace,
  phaseIndex,
  estimateRun,
  estimateThreshold,
  fmtMin,
  fmtPace,
  rotationFor,
  setRestDays,
  isRestDay,
  strengthFor,
  legsModeFor,
  rotationKeyFor,
  upcomingRotation,
  activeRoundStart,
  seasonWeeks,
  zoneOf,
} from "../lib/plan";
import { osloToday, addDays, mondayOf, weekday, isoWeekNumber, shortDate, formatDuration, formatPace } from "../lib/time";
import { fmtKm, DAY_SHORT, DAY_LONG } from "../lib/format";
import { coachLine, paceStatus } from "../lib/coach";
import { CountUp, SectionNav, WeekSwitch, RestButton, GoalConfetti, SunChip, StrengthBlock, SplitLogo } from "./ui";
import { routePath } from "../lib/route";
import { getRestDays, storeConfigured } from "../lib/store";
import { RotationInfoButton, RotationTrack } from "./rotation-sheet";

export const revalidate = 600; // hent Strava på nytt hvert 10. minutt

const RUN_ZONE = { easy: 2, long: 2, quality: 4 };

const NAV = [
  { id: "idag", label: "I dag" },
  { id: "uka", label: "Uka" },
  { id: "rotasjon", label: "Rotasjon" },
  { id: "sesong", label: "Sesong" },
  { id: "okter", label: "Øktene" },
  { id: "turer", label: "Turer" },
];

function runEst(d) {
  if (!d?.run || !d.km) return null;
  const e = estimateRun(d.run, d.km);
  return { mid: e.mid, low: e.low, high: e.high, pace: e.pace };
}

function Level({ n, label }) {
  return (
    <span className="lvl" aria-label={`Belastning ${n} av 3`}>
      <span className="lvl-bars" aria-hidden>
        {[1, 2, 3].map((i) => (
          <i key={i} className={i <= n ? "on" : ""} />
        ))}
      </span>
      {label && <span className="lvl-l">{label}</span>}
    </span>
  );
}

const STR_SHORT = { push: "Push", pull: "Pull", legs: "Legs" };

function strengthText(d) {
  const r = rotationFor(rotationKeyFor(d.strength), d.date);
  if (!r) return d.strengthLabel;
  const mod = d.strength === "legs" && r.intensity === "moderat" ? "moderat · " : "";
  return `${STR_SHORT[d.strength]} · ${mod}${r.name}`;
}

/** Løpeseksjonen for én dag. Vises alltid: løpt tur (planlagt eller ikke), planlagt tur, eller tom. */
function DayRun({ d, dayRuns, today }) {
  const got = dayRuns.reduce((s, r) => s + r.km, 0);
  if (got > 0) {
    const time = dayRuns.reduce((s, r) => s + r.movingTime, 0);
    return (
      <>
        <p className="day-done">
          ✓ {fmtKm(got)} km <span className="day-est">· {formatDuration(time)}</span>
        </p>
        <p className="day-note">{d.run ? `Planlagt ${fmtKm(d.km)} km` : "Utenom planen"}</p>
      </>
    );
  }
  if (!d.run) return <p className="day-run day-off">{d.extra ?? (d.date < today ? "Ingen løping" : "Ikke planlagt")}</p>;
  if (d.date < today) return <p className="day-run day-off">Ikke løpt · planlagt {fmtKm(d.km)} km</p>;
  const est = runEst(d);
  return (
    <p className={`day-run z${RUN_ZONE[d.run]}`}>
      <span className="zdot" />
      {d.runLabel} {fmtKm(d.km)} km
      {est && <span className="day-est"> · ≈ {fmtMin(est.mid)}</span>}
    </p>
  );
}

/** Én rotasjon: neste økt → bane med fire steg → kalender. */
function RotationBlock({ rkey, today, roundStart }) {
  const rot = plan.rotations[rkey];
  // Alle rotasjonene viser samme runde (push → legs → pull), så stegnummeret er likt
  const list = upcomingRotation(rkey, roundStart ?? today, 7);
  const next = list[0];
  if (!next) return null;
  const started = plan.split.sync ? true : today >= rot.anchorDate;
  const done = next.date < today;
  const items = rot.test ? [...rot.cycle, rot.test] : rot.cycle;
  const nextTest = rot.testEvery ? upcomingRotation(rkey, today, rot.testEvery * rot.cycle.length + 1).find((x) => x.item.isTest) : null;
  const testText = nextTest
    ? `${nextTest.date === today ? "i dag" : `${DAY_LONG[weekday(nextTest.date) - 1].toLowerCase()} ${shortDate(nextTest.date)}`} · hver ${rot.testEvery}. runde, i stedet for steg 1`
    : null;
  return (
    <div className="rot-block">
      <h3 className="rot-h">{rot.title}</h3>
      <div className="bk">
        <article className="bk-next">
          <p className="eyebrow">
            {done
              ? `Gjort · ${DAY_LONG[weekday(next.date) - 1].toLowerCase()} ${shortDate(next.date)}`
              : next.date === today
              ? "I dag"
              : `${started ? "Neste" : "Starter"} ${rot.noun} · ${DAY_LONG[weekday(next.date) - 1].toLowerCase()} ${shortDate(next.date)}`}
          </p>
          <h4 className="bk-name">{next.item.name}</h4>
          <p className="bk-dose">{next.item.dose}</p>
          <p className="bk-cue">{next.item.cue}</p>
          <RotationInfoButton rkey={rkey} index={next.item.isTest ? rot.cycle.length : next.item.index} />
          <Level n={next.item.level} label={next.item.intensity} />
          <span className="bk-num" aria-hidden>
            {String(next.item.index + 1).padStart(2, "0")}
          </span>
        </article>
        <div className="bk-side">
          <div className="card bk-track-card">
            <RotationTrack
              rkey={rkey}
              title={rot.title}
              items={items}
              activeIndex={next.item.index}
              testIndex={rot.test ? rot.cycle.length : -1}
              testText={testText}
            />
          </div>
          <div className="card bk-cal">
            <p className="eyebrow">Deretter</p>
            <ol>
              {list.slice(1, 7).map((p) => (
                <li key={p.date}>
                  <span className="bk-d">
                    {DAY_SHORT[weekday(p.date) - 1]} {shortDate(p.date)}
                  </span>
                  <span className="bk-v">{p.item.name}</span>
                  <Level n={p.item.level} />
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}

export default async function Page() {
  const today = osloToday();
  setRestDays([...(plan.split.restDays ?? []), ...(await getRestDays())]);
  const monday = mondayOf(today);
  const { runs, source, updated, error } = await getRuns(addDays(monday, -7 * 7));

  const week = weekFor(today);
  const tPlan = todayPlan(today);
  const weekRuns = runs.filter((r) => r.date >= monday && r.date <= addDays(monday, 6));
  const weekKm = Math.round(weekRuns.reduce((s, r) => s + r.km, 0) * 10) / 10;
  const target = week?.km ?? null;
  const remaining = target ? Math.max(0, target - weekKm) : null;

  const todaysRuns = runs.filter((r) => r.date === today);
  const doneToday = todaysRuns.length > 0;
  const doneTodayKm = todaysRuns.reduce((s, r) => s + r.km, 0);

  // Forventet km så langt i uka (dager som er passert + i dag hvis løpt)
  const expected = week
    ? week.days.filter((d) => d.run && (d.date < today || (d.date === today && doneToday))).reduce((s, d) => s + d.km, 0)
    : null;
  const status = week ? paceStatus(weekKm - expected) : null;

  const tomorrow = addDays(today, 1);
  const tomorrowStr = strengthFor(tomorrow);
  const coach = coachLine({
    tPlan,
    doneToday,
    doneTodayKm,
    week,
    restToday: isRestDay(today),
    tomorrowLabel: tomorrowStr === "legs" ? `Legs (${legsModeFor(tomorrow)})` : plan.strength[tomorrowStr]?.title,
  });
  const tEst = runEst(tPlan);
  const thr = estimateThreshold();
  const SPLIT_NAME = { push: "Push", legs: "Legs", pull: "Pull", rest: "Hvile" };
  const tBench = tPlan ? rotationFor(rotationKeyFor(tPlan.strength), tPlan.date) : null;
  const weekMin = week ? week.days.reduce((s, d) => s + (runEst(d)?.mid ?? 0), 0) : 0;
  const runDays = week ? week.days.filter((d) => d.run) : [];
  // Fremdriftslinja følger dagene jeg faktisk løp, så planlagte turer som gjenstår, så det som mangler opp til målet
  const segs = (week?.days ?? []).flatMap((d) => {
    const got = weekRuns.filter((r) => r.date === d.date).reduce((s, r) => s + r.km, 0);
    if (got > 0) return [{ key: d.day, label: DAY_SHORT[d.day - 1], km: got, done: true, today: d.date === today }];
    if (d.run && d.date >= today) return [{ key: d.day, label: DAY_SHORT[d.day - 1], km: d.km }];
    return [];
  });
  const gap = (target ?? 0) - segs.reduce((s, x) => s + x.km, 0);
  if (gap >= 0.5) segs.push({ key: "rest", label: "Rest", km: gap });

  const todayWd = weekday(today);
  // Siste tur med rute tegnes bak dagens kort i stedet for fartsstripene (endene klippet, bare tegneflate-koordinater)
  const routeRun = runs.find((r) => r.polyline);
  const route = routeRun ? routePath(routeRun.polyline, 360, 260) : null;
  // Uker man kan bla i: forrige, denne og fire fram
  const OFFSET_LABEL = { "-1": "Forrige uke", 0: "Denne uka", 1: "Neste uke" };
  const weekViews = [-1, 0, 1, 2, 3, 4]
    .map((o) => ({ offset: o, week: weekFor(addDays(monday, 7 * o)) }))
    .filter((v) => v.week)
    .map((v) => ({
      ...v,
      label: OFFSET_LABEL[v.offset] ?? `Om ${v.offset} uker`,
      maxKm: Math.max(
        ...v.week.days.map((d) => d.km ?? 0),
        ...runs.filter((r) => r.date >= v.week.start && r.date <= v.week.end).map((r) => r.km),
        1
      ),
    }));
  // Alltid denne uka først, også på søndag – ellers forsvinner ukas turer fra visningen
  const defaultOffset = 0;

  const nextWeek = weekFor(addDays(monday, 7));
  const nextRun =
    [...(week?.days ?? []), ...(nextWeek?.days ?? [])].find(
      (d) => d.run && (d.date > today || (d.date === today && !doneToday))
    ) ?? null;
  const season = seasonWeeks(today, runs, 7, 4);
  const seasonMax = Math.max(...season.map((s) => Math.max(s.km ?? 0, s.target ?? 0)), 10);
  const raceDays = daysToRace(today);
  const curPhase = phaseIndex(today);

  return (
    <>
      {/* ---------- Topplinje ---------- */}
      <header className="bar">
        <div className="bar-in">
          <SplitLogo />
          <SectionNav items={NAV} />
          <SunChip />
          <div className="count" title={`${plan.race.name} ${plan.race.date}`}>
            <b>{raceDays}</b>
            <span>
              dager til
              <br />
              {plan.race.name}
            </span>
          </div>
        </div>
      </header>

      <GoalConfetti weekStart={monday} reached={Boolean(target && weekKm >= target)} km={weekKm} />
      <main className="wrap">
        {/* ---------- I dag ---------- */}
        <section id="idag" className="hero anchor">
          <article className={`today rise ${route ? "has-route" : ""}`} style={{ "--i": 0 }}>
            {route && (
              <svg className="route" viewBox={`0 0 ${route.w} ${route.h}`} preserveAspectRatio="xMidYMid meet" aria-hidden>
                <path className="route-line" d={route.d} pathLength="1" />
              </svg>
            )}
            <p className="eyebrow">
              {DAY_LONG[todayWd - 1]} {shortDate(today)} · uke {isoWeekNumber(today)}
            </p>
            <h1 className="today-head">{coach.head}</h1>
            <p className="today-body">{coach.body}</p>

            <div className="today-blocks">
              {tPlan && (
                <StrengthBlock date={tPlan.date} active={["push", "legs", "pull"].includes(tPlan.strength)}>
                  <p className="tb-k">Styrke{todayWd <= 5 ? " · etter jobb" : ""}</p>
                  <p className="tb-v">{SPLIT_NAME[tPlan.strength] ?? tPlan.strengthLabel}</p>
                  <p className="tb-s">
                    {tBench
                      ? `${tPlan.strength === "legs" && tBench.intensity === "moderat" ? "Moderat · " : ""}${tBench.name}`
                      : tPlan.strength === "legs"
                      ? `${legsModeFor(tPlan.date) === "tung" ? "Tung" : "Moderat"} økt`
                      : " "}
                  </p>
                </StrengthBlock>
              )}
              {tPlan?.run || doneToday ? (
                <div className={`tb ${doneToday ? "tb-done" : ""}`}>
                  <p className="tb-k">Løping{!tPlan?.run ? " · utenom planen" : tPlan.run === "long" ? " · på dagtid" : " · på kvelden"}</p>
                  <p className="tb-v">
                    {doneToday ? `✓ ${fmtKm(doneTodayKm)} km` : `${fmtKm(tPlan.km)} km`}
                    {!doneToday && tEst && <span className="tb-time"> ≈ {fmtMin(tEst.mid)}</span>}
                  </p>
                  <p className="tb-s">
                    {doneToday
                      ? [
                          formatDuration(todaysRuns.reduce((s, r) => s + r.movingTime, 0)),
                          formatPace(todaysRuns.reduce((s, r) => s + r.movingTime, 0), doneTodayKm),
                          todaysRuns[0]?.avgHr ? `snittpuls ${todaysRuns[0].avgHr}` : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")
                      : tPlan.run === "quality"
                      ? `eller terskel ${thr.step.label} ≈ ${fmtMin(thr.total)}`
                      : `${fmtPace(tEst.pace)}/km · sone 2 · under 160`}
                  </p>
                </div>
              ) : (
                <div className="tb tb-off">
                  <p className="tb-k">Løping</p>
                  <p className="tb-v">Fri</p>
                  <p className="tb-s">{tPlan?.extra ?? "Beina hviler"}</p>
                </div>
              )}
            </div>
            {tPlan && today >= plan.split.anchorDate && (
              <RestButton date={today} isRest={isRestDay(today)} enabled={storeConfigured()} />
            )}
          </article>

          <article className="km card rise" style={{ "--i": 1 }}>
            <div className="km-top">
              <p className="eyebrow">Km denne uka</p>
              {week && (
                <span className={`chip ${week.deload ? "chip-calm" : ""}`}>
                  <span>
                    Planuke {week.number}
                    {week.deload ? " · deload" : ""}
                  </span>
                </span>
              )}
            </div>
            <p className="km-num">
              <span className="km-now">
                <CountUp value={weekKm} />
              </span>
              <span className="km-of">/ {fmtKm(target)}</span>
            </p>

            {/* Segmentert fremdrift: én skrå blokk per tur, bredde = km */}
            <div className="segs" aria-label={`${fmtKm(weekKm)} av ${fmtKm(target)} km`}>
              {segs.map((x, i) => (
                <div key={x.key} className="seg" style={{ flexGrow: x.km, "--i": i }}>
                  <div className="seg-track">
                    <div className={`seg-fill ${x.today ? "seg-today" : ""}`} style={{ "--f": x.done ? 1 : 0 }} />
                  </div>
                  <span className="seg-lab">
                    {x.label} <em>{fmtKm(x.km)}</em>
                  </span>
                </div>
              ))}
            </div>

            <dl className="km-stats">
              <div>
                <dt>Igjen</dt>
                <dd>{fmtKm(remaining)} km</dd>
              </div>
              <div>
                <dt>Turer</dt>
                <dd>
                  {weekRuns.length}/{runDays.length}
                </dd>
              </div>
              <div>
                <dt>Løpetid</dt>
                <dd>≈ {fmtMin(weekMin)}</dd>
              </div>
            </dl>
            {status && <p className={`status status-${status.tone}`}>{status.text}</p>}
            {nextRun && (
              <p className="next">
                <span className="eyebrow">{nextRun.date === today ? "I kveld" : "Neste tur"}</span>
                <b>
                  {nextRun.date === today ? "" : `${DAY_SHORT[nextRun.day - 1]}${nextRun.date > addDays(monday, 6) ? " " + shortDate(nextRun.date) : ""} · `}
                  {nextRun.runLabel} {fmtKm(nextRun.km)} km
                </b>
                <span>≈ {fmtMin(runEst(nextRun).mid)}</span>
              </p>
            )}
          </article>
        </section>

        {/* ---------- Uka (bla mellom uker) ---------- */}
        {weekViews.length > 0 && (
          <section id="uka" className="sec anchor">
            <WeekSwitch
              initial={weekViews.findIndex((v) => v.offset === defaultOffset)}
              weeks={weekViews.map((v) => ({
                key: v.week.start,
                label: v.label,
                sub: `${shortDate(v.week.start)}–${shortDate(v.week.end)} · ${v.week.km} km · langtur ${v.week.long} km${v.week.deload ? " · deload" : ""}${v.week.draft ? " · foreløpig" : ""}`,
                content: (
                  <ol className="week">
                    {v.week.days.map((d, i) => {
                      const dayRuns = runs.filter((r) => r.date === d.date);
                      const got = dayRuns.reduce((s, r) => s + r.km, 0);
                      const isToday = d.date === today;
                      const past = d.date < today;
                      return (
                        <li key={d.day} className={`day rise ${isToday ? "day-now" : ""} ${past ? "day-past" : ""}`} style={{ "--i": i }}>
                          <div className="day-meta">
                            <p className="day-name">{DAY_SHORT[d.day - 1]}</p>
                            <p className="day-date">{shortDate(d.date)}</p>
                          </div>
                          <div className="day-gauge" aria-hidden>
                            {d.km > 0 && <div className="g-plan" style={{ "--h": d.km / v.maxKm }} />}
                            {got > 0 && <div className="g-done" style={{ "--h": got / v.maxKm, "--i": i }} />}
                          </div>
                          <div className="day-body">
                            <div className="day-sec">
                              <p className="day-k">Styrke</p>
                              <p className="day-str">{strengthText(d)}</p>
                            </div>
                            <div className="day-sec">
                              <p className="day-k">Løping</p>
                              <div className="day-sec-run">
                                <DayRun d={d} dayRuns={dayRuns} today={today} />
                              </div>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                ),
              }))}
            />
          </section>
        )}

        {/* ---------- Rotasjoner ---------- */}
        <section id="rotasjon" className="sec anchor">
          <div className="sec-head">
            <h2>Rotasjon</h2>
            <p>Fast rekkefølge. Benk på push-dager, pullups på pull-dager, og beina på legdager – bare én tung legday per runde.</p>
          </div>
          <div className="rots">
            {Object.keys(plan.rotations).map((k) => (
              <RotationBlock key={k} rkey={k} today={today} roundStart={plan.split.sync ? activeRoundStart(today) : null} />
            ))}
          </div>
        </section>

        {/* ---------- Sesong ---------- */}
        <section id="sesong" className="sec anchor">
          <div className="sec-head">
            <h2>Sesongen</h2>
            <p>Faktiske km mot ukesmålet – og ukene som kommer.</p>
          </div>
          <div className="card season">
            <div className="chart">
              {season.map((w, i) => {
                const hit = w.target && w.km != null && w.km >= w.target * 0.95;
                return (
                  <div key={w.start} className={`col col-${w.state}`} title={`Uke fra ${shortDate(w.start)}: ${w.km ?? "–"} av ${w.target ?? "–"} km`}>
                    <div className="col-area">
                      {w.target && w.state === "future" && <div className="col-ghost" style={{ "--h": w.target / seasonMax }} />}
                      {w.km != null && (
                        <div className={`col-b ${w.state === "now" ? "col-bn" : hit ? "col-bh" : ""}`} style={{ "--h": w.km / seasonMax, "--i": i }} />
                      )}
                      {w.target && w.state !== "future" && <div className="col-t" style={{ "--h": w.target / seasonMax }} />}
                    </div>
                    <p className="col-v">{w.km != null ? fmtKm(w.km) : w.target ?? "–"}</p>
                    <p className="col-l">
                      {shortDate(w.start)}
                      {w.deload && <i className="col-dl">D</i>}
                    </p>
                  </div>
                );
              })}
            </div>
            <p className="legend">
              <span><i className="lg lg-h" /> Mål nådd</span>
              <span><i className="lg lg-b" /> Under mål</span>
              <span><i className="lg lg-n" /> Denne uka</span>
              <span><i className="lg lg-g" /> Kommende mål</span>
              <span><i className="lg-d">D</i> Deload</span>
            </p>

            <ol className="phases">
              {plan.phases.map((p, i) => (
                <li key={p.label} className={i === curPhase ? "ph-now" : i < curPhase ? "ph-past" : ""}>
                  <p className="ph-l">{p.label}</p>
                  <p className="ph-t">{p.text}</p>
                </li>
              ))}
            </ol>

            <details className="tbl">
              <summary>Alle ukesmål</summary>
              <table>
                <thead>
                  <tr>
                    <th>Uke</th>
                    <th>Fra</th>
                    <th className="num">Km</th>
                    <th className="num">Langtur</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {plan.weeks.map((w, i) => (
                    <tr key={w.start} className={w.start === monday ? "tr-now" : w.start < monday ? "tr-past" : ""}>
                      <td>{i + 1}</td>
                      <td className="nowrap">{shortDate(w.start)}</td>
                      <td className="num">{w.km}</td>
                      <td className="num">{w.long}</td>
                      <td className="tags">
                        {w.deload && (
                          <span className="chip chip-calm">
                            <span>deload</span>
                          </span>
                        )}{" "}
                        {w.draft && (
                          <span className="chip chip-ghost">
                            <span>foreløpig</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </div>
        </section>

        {/* ---------- Øktene + soner ---------- */}
        <section id="okter" className="sec anchor">
          <div className="sec-head">
            <h2>Øktene</h2>
            <p>Pulsen styrer. Farten er bare et resultat.</p>
          </div>
          <div className="sessions">
            {["easy", "quality", "long"].map((k) => {
              const s = plan.runSessions[k];
              return (
                <article key={k} className={`card ses z${RUN_ZONE[k]}`}>
                  <p className="ses-z">
                    <span className="zdot" />
                    Sone {RUN_ZONE[k]}
                  </p>
                  <h3>{s.title.replace(" (når det står på planen)", "")}</h3>
                  <p className="ses-pace">
                    {k === "quality"
                      ? `Drag ~${fmtPace(plan.paces.threshold.sec)}/km · ${s.warmupMin} min opp, ${s.cooldownMin} min ned`
                      : `~${fmtPace(plan.paces[k].sec)}/km`}
                  </p>
                  <ul className="pts">
                    {s.points.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                  {s.progression && (
                    <ol className="prog">
                      {s.progression.map((p, i) => {
                        const e = estimateThreshold(i);
                        return (
                          <li key={p.label} className={i === s.currentStep ? "prog-now" : i < s.currentStep ? "prog-done" : ""}>
                            <span className="prog-l">{p.label}</span>
                            <span className="prog-t">≈ {fmtMin(e.total)}</span>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </article>
              );
            })}
          </div>

          <div className="rules">
            <article className="card">
              <p className="eyebrow">Pulssoner · maks {plan.athlete.maxHr}</p>
              <div className="zbar" aria-hidden>
                {plan.athlete.zones.map((z, i) => (
                  <span key={z.zone} className={`zb z${i + 1}`} style={{ flexGrow: z.max - z.min }} />
                ))}
              </div>
              <ul className="zones">
                {plan.athlete.zones.map((z, i) => (
                  <li key={z.zone} className={`z${i + 1}`}>
                    <span className="zdot" />
                    <b>{z.zone}</b>
                    <span className="zr">
                      {z.min}–{z.max}
                    </span>
                    <span className="zu">{z.use}</span>
                  </li>
                ))}
              </ul>
            </article>
            <article className="card">
              <p className="eyebrow">{["Null", "Én", "To", "Tre", "Fire", "Fem"][plan.checkpoints.length] ?? plan.checkpoints.length} regler</p>
              <ol className="checks">
                {plan.checkpoints.map((c, i) => (
                  <li key={c.title}>
                    <span className="ck-n">{i + 1}</span>
                    <div>
                      <b>{c.title}</b>
                      <p>{c.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </article>
          </div>
        </section>

        {/* ---------- Turer ---------- */}
        <section id="turer" className="sec anchor">
          <div className="sec-head">
            <h2>Siste turer</h2>
            <p>Prikken viser sonen for snittpulsen. Kadens under 165 er markert.</p>
          </div>
          <ol className="runs card">
            <li className="run run-h" aria-hidden>
              <span>Dato</span>
              <span>Tur</span>
              <span className="r">Puls</span>
              <span className="r">Kadens</span>
              <span className="r">Km</span>
            </li>
            {runs.slice(0, 10).map((r) => {
              const z = zoneOf(r.avgHr);
              return (
                <li key={`${r.date}-${r.name}`} className="run">
                  <span className="run-d">{shortDate(r.date)}</span>
                  <div className="run-n">
                    <p>{r.name}</p>
                    <span>
                      {formatDuration(r.movingTime)} · {formatPace(r.movingTime, r.km)}
                      {r.elevation ? ` · ${r.elevation} hm` : ""}
                    </span>
                  </div>
                  <span className={`run-hr ${z ? `z${z}` : ""}`}>
                    {z && <span className="zdot" />}
                    {r.avgHr ?? "–"}
                  </span>
                  <span className={`run-c ${r.cadence && r.cadence < 165 ? "low" : ""}`}>{r.cadence ?? "–"}</span>
                  <span className="run-km">
                    {fmtKm(r.km)}
                    <small> km</small>
                  </span>
                </li>
              );
            })}
          </ol>
        </section>

        <footer className="foot">
          {source === "strava" ? (
            <p>
              <span className="live" /> Live fra Strava
            </p>
          ) : (
            <p>
              Viser lagrede data fra {updated}.{" "}
              {stravaConfigured() ? <>Strava svarte ikke ({error}).</> : <a href="/api/strava/connect">Koble til Strava →</a>}
            </p>
          )}
        </footer>
      </main>
    </>
  );
}
