"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/* On a laptop or desktop the page reads sideways, one section per screen, like a deck:
   arrows (on screen and on the keyboard) move between sections, and a section taller
   than the screen scrolls inside itself. The layout is CSS (main.pager, in globals.css),
   so it applies before this script runs; phones and tablets keep the ordinary long page. */

const WIDE = "(min-width: 900px) and (min-height: 560px)";

export default function Pager({ names }: { names: string[] }) {
  const [idx, setIdx] = useState(0);
  const idxRef = useRef(0);
  const glideUntil = useRef(0);
  const glideTo = useRef<number | null>(null);
  const ready = useRef(false);

  const main = () => document.querySelector<HTMLElement>("main.pager");
  const panels = () => Array.from(main()?.querySelectorAll<HTMLElement>(":scope > section") || []);

  const go = useCallback((i: number) => {
    const m = main();
    if (!m) return;
    const n = panels().length;
    const to = Math.max(0, Math.min(n - 1, i));
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Record the destination at once, so a second press mid-glide moves on from there.
    idxRef.current = to;
    setIdx(to);
    glideUntil.current = performance.now() + 1500;
    glideTo.current = to;
    m.scrollTo({ left: to * m.clientWidth, behavior: reduce ? "auto" : "smooth" });
  }, []);

  useEffect(() => {
    const m = main();
    if (!m) return;
    const mq = window.matchMedia(WIDE);

    const sync = () => {
      // Mid-glide the arrows have already said where we are going: wait until the page arrives
      // (or the glide has plainly stalled) before reading the position back.
      if (glideTo.current != null) {
        const arrived = Math.abs(m.scrollLeft - glideTo.current * m.clientWidth) < 4;
        if (!arrived && performance.now() < glideUntil.current) return;
        glideTo.current = null;
      }
      const i = Math.round(m.scrollLeft / Math.max(1, m.clientWidth));
      if (i !== idxRef.current) { idxRef.current = i; setIdx(i); }
    };
    let settle = 0;
    const onScroll = () => { sync(); window.clearTimeout(settle); settle = window.setTimeout(sync, 160); };

    const onResize = () => { if (mq.matches) m.scrollTo({ left: idxRef.current * m.clientWidth, behavior: "auto" }); };

    const onKey = (e: KeyboardEvent) => {
      if (!mq.matches || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (e.key === "ArrowRight") { e.preventDefault(); go(idxRef.current + 1); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); go(idxRef.current - 1); }
    };

    // Scrolling down past the end of a section carries on into the next one, so a reader
    // who only ever scrolls still sees the whole site.
    let acc = 0, lastWheel = 0, lockedAt = 0, locked = false;
    const onWheel = (e: WheelEvent) => {
      if (!mq.matches || e.ctrlKey) return;
      const now = performance.now();
      const gap = now - lastWheel;
      lastWheel = now;
      if (locked) {
        if (now - lockedAt > 700 && gap > 140) locked = false;
        else return;
      }
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) { acc = 0; return; }
      const p = panels()[idxRef.current];
      if (!p) return;
      // Leave a scrollable box under the pointer (the thesis panel, say) to scroll first.
      for (let el = e.target as HTMLElement | null; el && el !== p; el = el.parentElement) {
        if (el.scrollHeight > el.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(el).overflowY)) return;
      }
      const atEnd = p.scrollTop + p.clientHeight >= p.scrollHeight - 2;
      const atStart = p.scrollTop <= 1;
      const dir = e.deltaY > 0 ? 1 : -1;
      if ((dir > 0 && !atEnd) || (dir < 0 && !atStart) || gap > 400 || Math.sign(acc) === -dir) acc = 0;
      if ((dir > 0 && atEnd) || (dir < 0 && atStart)) {
        acc += e.deltaY;
        if (Math.abs(acc) > 90) {
          acc = 0; locked = true; lockedAt = now;
          go(idxRef.current + dir);
        }
      }
    };

    // A link to a section (…/#calls) opens on that screen.
    const fromHash = () => {
      const i = panels().findIndex((p) => `#${p.id}` === window.location.hash);
      if (i > 0 && mq.matches) { idxRef.current = i; setIdx(i); m.scrollTo({ left: i * m.clientWidth, behavior: "auto" }); }
      ready.current = true;
    };
    fromHash();
    m.addEventListener("scroll", onScroll, { passive: true });
    m.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("resize", onResize);
    window.addEventListener("keydown", onKey);
    sync();
    return () => {
      m.removeEventListener("scroll", onScroll);
      m.removeEventListener("wheel", onWheel);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKey);
      window.clearTimeout(settle);
    };
  }, [go]);

  // Mark the section you are on in the top navigation.
  useEffect(() => {
    const ps = panels();
    ps.forEach((p, i) => {
      if (i === idx) p.setAttribute("data-here", "");
      else if (p.hasAttribute("data-here")) { p.removeAttribute("data-here"); p.setAttribute("data-seen", ""); }
    });
    // Keep the section in the address, so a copied link opens on the same screen.
    if (ready.current && ps[idx] && window.matchMedia(WIDE).matches) {
      const hash = idx === 0 ? "" : `#${ps[idx].id}`;
      if (window.location.hash !== hash) window.history.replaceState(window.history.state, "", hash || window.location.pathname + window.location.search);
    }
    document.querySelectorAll<HTMLAnchorElement>('.topbar nav a[href^="#"]').forEach((a) => {
      const t = document.getElementById(a.getAttribute("href")!.slice(1));
      if (t && ps[idx] === t) a.setAttribute("aria-current", "true");
      else a.removeAttribute("aria-current");
    });
  }, [idx]);

  if (names.length < 2) return null;
  const prev = idx > 0 ? names[idx - 1] : null;
  const next = idx < names.length - 1 ? names[idx + 1] : null;
  return (
    <div className="dock" role="navigation" aria-label="Move between sections">
      <button type="button" className="dock-prev" onClick={() => go(idxRef.current - 1)} disabled={!prev} aria-label={prev ? `Back to ${prev}` : "Back"}>
        <span aria-hidden>&larr;</span>{prev && <span className="dock-name">{prev}</span>}
      </button>
      <span className="dock-count" aria-live="polite">{idx + 1} / {names.length}</span>
      <button type="button" className="dock-next" onClick={() => go(idxRef.current < names.length - 1 ? idxRef.current + 1 : 0)} aria-label={next ? `On to ${next}` : `Back to ${names[0]}`}>
        <span className="dock-name">{next || `Back to ${names[0].toLowerCase()}`}</span><span aria-hidden>{next ? "\u2192" : "\u21BA"}</span>
      </button>
    </div>
  );
}
