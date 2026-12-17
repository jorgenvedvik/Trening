"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";

/* Infoark for rotasjonene (benk / pullups).
   – Stegene i «Rotasjonen»-kortet er knapper som åpner arket på riktig variant.
   – «Om økta» i det store kortet åpner arket via et vindus-event, så server-
     komponenten slipper å dele state.
   – Native <dialog>: Esc, fokusfelle og inert bakgrunn gratis.
   Mobil: bunnark som kan dras ned. Desktop: sentrert panel. */

const EVENT = "split:rot-info";
const CLOSE_MS = 220;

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

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Knapp i «neste økt»-kortet. */
export function RotationInfoButton({ rkey, index, label = "Om økta" }) {
  return (
    <button
      type="button"
      className="bk-about"
      aria-haspopup="dialog"
      onClick={() => window.dispatchEvent(new CustomEvent(EVENT, { detail: { rkey, index } }))}
    >
      {label}
      <span aria-hidden className="bk-about-arr">→</span>
    </button>
  );
}

/** Rotasjonsbanen (klikkbare steg) + testlinja + selve arket. */
export function RotationTrack({ rkey, title, items, activeIndex, testIndex = -1, testText = null }) {
  const dlg = useRef(null);
  const panel = useRef(null);
  const [open, setOpen] = useState(false);
  const [idx, setIdx] = useState(0);
  const [dir, setDir] = useState(0);
  const headingId = useId();
  const cycleLen = testIndex >= 0 ? items.length - 1 : items.length;

  const show = useCallback((i) => {
    setDir(0);
    setIdx(i);
    setOpen(true);
  }, []);

  // Åpning fra «Om økta»-knappen
  useEffect(() => {
    const on = (e) => e.detail?.rkey === rkey && show(e.detail.index);
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, [rkey, show]);

  useEffect(() => {
    const d = dlg.current;
    if (!d) return;
    if (open && !d.open) {
      d.removeAttribute("data-closing");
      d.showModal();
      document.documentElement.classList.add("rs-lock");
    }
  }, [open]);

  // Hold valgt fane synlig (mobil scroller fanene sideveis) og la fokus følge piltaster
  useEffect(() => {
    if (!open) return;
    const on = dlg.current?.querySelector(".rs-step.on");
    if (!on) return;
    on.scrollIntoView({ block: "nearest", inline: "nearest", behavior: reduced() ? "auto" : "smooth" });
    if (document.activeElement?.classList.contains("rs-step")) on.focus({ preventScroll: true });
    dlg.current.querySelector(".rs-scroll")?.scrollTo({ top: 0 });
  }, [idx, open]);

  const close = useCallback(() => {
    const d = dlg.current;
    if (!d?.open) return;
    const done = () => {
      d.close();
      d.removeAttribute("data-closing");
      if (panel.current) panel.current.style.transform = "";
      document.documentElement.classList.remove("rs-lock");
      setOpen(false);
    };
    if (reduced()) return done();
    d.setAttribute("data-closing", "");
    setTimeout(done, CLOSE_MS);
  }, []);

  const go = useCallback(
    (to) => {
      const n = (to + items.length) % items.length;
      if (n === idx) return;
      setDir(n > idx ? 1 : -1);
      setIdx(n);
    },
    [idx, items.length]
  );

  // Esc: animer ut i stedet for brå lukking
  const onCancel = (e) => {
    e.preventDefault();
    close();
  };

  // Klikk på bakteppet (selve <dialog>-elementet, utenfor innholdet) lukker
  const onClick = (e) => {
    if (e.target === dlg.current) close();
  };

  const onKey = (e) => {
    if (e.target.closest?.(".rs-steps") || e.target === dlg.current || e.target.closest?.(".rs-foot")) {
      if (e.key === "ArrowRight") { e.preventDefault(); go(idx + 1); }
      if (e.key === "ArrowLeft") { e.preventDefault(); go(idx - 1); }
    }
  };

  /* Dra ned for å lukke (bare bunnark / grov peker). */
  const drag = useRef(null);
  const onDown = (e) => {
    if (!window.matchMedia("(max-width: 560px)").matches) return;
    if (e.target.closest("button")) return;
    drag.current = { y: e.clientY, t: performance.now(), dy: 0 };
    panel.current.style.transition = "none";
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e) => {
    if (!drag.current) return;
    const dy = e.clientY - drag.current.y;
    // Motstand oppover, fri bevegelse nedover
    drag.current.dy = dy;
    panel.current.style.transform = `translateY(${dy > 0 ? dy : dy / 6}px)`;
  };
  const onUp = () => {
    if (!drag.current) return;
    const { dy, t } = drag.current;
    const v = dy / Math.max(1, performance.now() - t);
    drag.current = null;
    const p = panel.current;
    p.style.transition = "";
    if (dy > 110 || (dy > 30 && v > 0.6)) {
      p.style.transform = `translateY(${dy}px)`;
      close();
    } else {
      p.style.transform = "";
    }
  };

  /* Sveip sideveis på innholdet for å bla. */
  const swipe = useRef(null);
  const onBodyDown = (e) => {
    if (e.pointerType !== "touch") return;
    swipe.current = { x: e.clientX, y: e.clientY };
  };
  const onBodyUp = (e) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(idx + (dx < 0 ? 1 : -1));
  };

  const it = items[idx];
  const a = it?.about ?? {};
  const isTest = idx === testIndex;

  return (
    <>
      <div className="bk-track-top">
        <p className="eyebrow">Rotasjonen</p>
        <button type="button" className="bk-help" aria-haspopup="dialog" onClick={() => show(activeIndex)}>
          Om variantene
        </button>
      </div>
      <ol className="bk-track" style={{ gridTemplateColumns: `repeat(${cycleLen}, 1fr)` }}>
        {items.slice(0, cycleLen).map((c, i) => (
          <li key={c.key} className={i === activeIndex ? "on" : ""}>
            <button type="button" className="bk-track-btn" aria-haspopup="dialog" aria-label={`${i + 1}. ${c.name} – les mer`} onClick={() => show(i)}>
              <span className="bk-step">{i + 1}</span>
              <span className="bk-tag">{c.tag}</span>
              <Level n={c.level} />
            </button>
          </li>
        ))}
      </ol>
      {testText && testIndex >= 0 && (
        <p className="bk-test">
          <button type="button" className="bk-test-k" aria-haspopup="dialog" aria-label="1RM-test – les mer" onClick={() => show(testIndex)}>
            1RM-test
          </button>
          {testText}
        </p>
      )}

      <dialog ref={dlg} className="rs" aria-labelledby={headingId} onCancel={onCancel} onClick={onClick} onKeyDown={onKey}>
        {open && it && (
          <div className="rs-panel" ref={panel}>
            <div className="rs-top" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
              <span className="rs-grab" aria-hidden />
              <div className="rs-head">
                <p className="eyebrow">{title} · {isTest ? "Test" : `Steg ${idx + 1} av ${cycleLen}`}</p>
                <button type="button" className="rs-x" onClick={close} aria-label="Lukk">
                  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
                </button>
              </div>
              <div className="rs-steps" role="tablist" aria-label={`${title}: varianter`}>
                {items.map((c, i) => (
                  <button
                    key={c.key}
                    type="button"
                    role="tab"
                    aria-selected={i === idx}
                    tabIndex={i === idx ? 0 : -1}
                    className={`rs-step ${i === idx ? "on" : ""} ${i === testIndex ? "is-test" : ""}`}
                    onClick={() => go(i)}
                  >
                    <span className="rs-step-n">{i === testIndex ? "T" : i + 1}</span>
                    <span className="rs-step-t">{c.tag}</span>
                    {i === activeIndex && <span className="rs-step-now" aria-label="neste økt" />}
                  </button>
                ))}
              </div>
            </div>

            <div className="rs-scroll" onPointerDown={onBodyDown} onPointerUp={onBodyUp}>
              <article key={it.key} className="rs-body" data-dir={dir} role="tabpanel">
                <h2 id={headingId} className="rs-name">{it.name}</h2>
                <div className="rs-meta">
                  <span className="rs-dose">{it.dose}</span>
                  <Level n={it.level} label={it.intensity} />
                </div>
                {a.what && <p className="rs-what">{a.what}</p>}
                {a.why && (
                  <section className="rs-sec">
                    <h3>Hvorfor</h3>
                    <p>{a.why}</p>
                  </section>
                )}
                {a.how?.length > 0 && (
                  <section className="rs-sec">
                    <h3>Slik gjør du det</h3>
                    <ol className="rs-how">
                      {a.how.map((h) => <li key={h}>{h}</li>)}
                    </ol>
                  </section>
                )}
                {a.avoid?.length > 0 && (
                  <section className="rs-sec">
                    <h3>Unngå</h3>
                    <ul className="rs-avoid">
                      {a.avoid.map((h) => <li key={h}>{h}</li>)}
                    </ul>
                  </section>
                )}
                {a.progress && (
                  <p className="rs-prog">
                    <span className="rs-prog-k">Progresjon</span>
                    {a.progress}
                  </p>
                )}
              </article>
            </div>

            <div className="rs-foot">
              <button type="button" className="rs-nav" onClick={() => go(idx - 1)}>
                <span aria-hidden>←</span> {items[(idx - 1 + items.length) % items.length].tag}
              </button>
              <button type="button" className="rs-nav" onClick={() => go(idx + 1)}>
                {items[(idx + 1) % items.length].tag} <span aria-hidden>→</span>
              </button>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
