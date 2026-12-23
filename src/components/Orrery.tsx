"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Change, Company, Sector } from "@/lib/types";
import { isRecent, month, raisedLabel, sectorColor, sectorPalette, sectorVar, shortDate, STATUS_LABEL } from "@/lib/format";

/*
 * The orrery. One sun (the thesis), one orbit per sector, one planet riding
 * each orbit with its companies as moons, and a brass outer ring for exits.
 *
 * Every movement carries data:
 *  - moon size  = capital raised (log scale), hollow = awaiting its first check
 *  - teal pulse = a round recorded in this edition
 *  - brass trail = an exit recorded in this edition travelling from its sector
 *    out to the exits ring
 * One orchestrated entrance (orbits ink in, planets, moons, then the exit
 * travels), then slow, continuous orbiting. Reduced motion draws the final state.
 */

type Props = {
  sectors: Sector[];
  companies: Company[];
  changes: Change[];
  thesisName: string;
  belief?: string;
  thesis?: string;
  editionDate?: string;
  hidden?: string[];
  compact?: boolean;
};

type Hit = { kind: "moon" | "planet" | "exit" | "sun"; x: number; y: number; r: number; company?: Company; sector?: Sector };

/* The canvas reads its colours and faces from the page's CSS variables, so the
   theme switch restyles the plate as well as the page. */
type Palette = {
  theme: string; ink: string; ink2: string; line: string; brass: string; teal: string; paper: string;
  gargantua: string; label: string; title: string; titleCase: (s: string) => string; dark: boolean;
};
function readPalette(): Palette {
  const cs = getComputedStyle(document.documentElement);
  const v = (n: string, f: string) => cs.getPropertyValue(n).trim() || f;
  const theme = document.documentElement.dataset.theme || "paper";
  const mission = theme !== "paper";
  return {
    theme,
    ink: v("--ink", "#0F1B2D"),
    ink2: v("--ink-2", "#37445A"),
    line: v("--line", "#C9D1DC"),
    brass: v("--brass", "#85570A"),
    teal: v("--teal", "#17796F"),
    paper: v("--paper", "#EEF1F5"),
    gargantua: v("--gargantua", "#f2d8a7"),
    label: mission ? "Inter, system-ui, sans-serif" : "Onest, system-ui, sans-serif",
    title: mission ? "Jost, Futura, sans-serif" : "Newsreader, Georgia, serif",
    titleCase: mission ? (x: string) => x.toUpperCase() : (x: string) => x,
    dark: theme === "deepspace",
  };
}


const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.pow(1 - t, 3));
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

function moonRadius(c: Company) {
  if (!c.raisedUsdM) return 2.6;
  return Math.max(2.3, Math.min(6.5, 1.8 + 1.4 * Math.log10(1 + c.raisedUsdM)));
}

const NONE: string[] = [];

export default function Orrery({ sectors, companies, changes, thesisName, belief, thesis, editionDate, hidden = NONE, compact = false }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hitsRef = useRef<Hit[]>([]);
  const clockRef = useRef<number | null>(null); // survives data changes so the intro plays once
  const orbitRef = useRef(0);                    // orbital time, also survives data changes
  const renderRef = useRef<(() => void) | null>(null); // on-demand render (reduced motion)
  const palRef = useRef<Palette | null>(null);
  const [themeTick, setThemeTick] = useState(0);
  useEffect(() => {
    const mo = new MutationObserver(() => setThemeTick((n) => n + 1));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => mo.disconnect();
  }, []);
  const zoomRef = useRef({ target: null as string | null, last: null as string | null, k: 0 });
  const hoverRef = useRef<string | null>(null);
  const [hover, setHover] = useState<{ hit: Hit; x: number; y: number } | null>(null);
  const [zoomed, setZoomed] = useState<string | null>(null);
  const [thesisOpen, setThesisOpen] = useState(false);
  const nameSide = useRef<Record<string, number>>({});

  // The browser's own Back button returns to the full map instead of leaving the site:
  // opening a sector or the thesis adds one history entry, and going back closes it.
  const pushedRef = useRef(false);
  const open = zoomed != null || thesisOpen;
  useEffect(() => {
    if (compact) return;
    if (open && !pushedRef.current) {
      window.history.pushState({ ...(window.history.state || {}), orrery: true }, "");
      pushedRef.current = true;
    } else if (!open && pushedRef.current) {
      pushedRef.current = false;
      if (window.history.state && window.history.state.orrery) window.history.back();
    }
  }, [open, compact]);
  useEffect(() => {
    if (compact) return;
    const onPop = () => {
      pushedRef.current = false;
      setZoomed(null);
      setThesisOpen(false);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [compact]);
  // The orbit cards further down the page open a sector on the map.
  useEffect(() => {
    const onZoom = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      if (sectors.some((s) => s.id === id)) { setThesisOpen(false); setZoomed(id); }
    };
    window.addEventListener("observatory:zoom", onZoom);
    return () => window.removeEventListener("observatory:zoom", onZoom);
  }, [sectors]);
  const [extraHidden, setExtraHidden] = useState<string[]>([]);

  // Embedding pages (the desks) can hide a reader's own portfolio:
  // ?hide=A,B on the embed URL, or postMessage({type:"observatory:hide", names:[...]}).
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.data && e.data.type === "observatory:hide" && Array.isArray(e.data.names)) {
        setExtraHidden(e.data.names.map((n: unknown) => String(n)));
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  const hiddenSet = useMemo(
    () => new Set([...hidden, ...extraHidden].map((n) => n.toLowerCase().trim())),
    [hidden, extraHidden],
  );
  const visible = useMemo(() => companies.filter((c) => !hiddenSet.has(c.name.toLowerCase())), [companies, hiddenSet]);
  const live = useMemo(() => visible.filter((c) => c.status !== "exited" && c.status !== "shut_down"), [visible]);
  const exits = useMemo(() => visible.filter((c) => c.status === "exited"), [visible]);
  // Pulse only rounds that are actually recent (within six weeks of the edition).
  const pulsing = useMemo(
    () => new Set(changes.filter((ch) => ch.kind === "round" && isRecent(ch.date, editionDate))
      .map((ch) => ch.company.toLowerCase())),
    [changes, editionDate],
  );
  const travelling = useMemo(
    () => new Set(changes.filter((ch) => ch.kind === "exit").map((ch) => ch.company.toLowerCase())),
    [changes],
  );

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return () => {};
    const ctx = canvas.getContext("2d");
    if (!ctx) return () => {};

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const pal = (palRef.current = readPalette());
    const col = (id: string) => sectorPalette(sectorColor(sectors, id), pal.theme);
    // A fixed field of stars for the night theme: seeded, static, drawn once per frame, never twinkling.
    const stars = Array.from({ length: 140 }, (_, i) => {
      const r = Math.sin(i * 12.9898) * 43758.5453;
      const r2 = Math.sin(i * 78.233) * 12543.123;
      return { x: r - Math.floor(r), y: r2 - Math.floor(r2), a: 0.15 + ((i * 37) % 10) / 22, s: i % 9 === 0 ? 1.3 : 0.7 };
    });
    let W = 0, H = 0, dpr = 1;
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = wrap.clientWidth;
      H = wrap.clientHeight;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.width = `${W}px`;
      canvas.style.height = `${H}px`;
    };
    resize();
    const ro = new ResizeObserver(() => {
      resize();
      if (reduce) renderRef.current?.();
    });
    ro.observe(wrap);

    const n = sectors.length;
    const bySector = sectors.map((s) => live.filter((c) => c.sector === s.id));
    // Evenly spaced bearings, handed out so neighbouring orbits sit well apart: with seven, every third one.
    const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
    const count = Math.max(1, sectors.length);
    const hop = [0, 1, -1, 2, -2, 3].map((d) => Math.round(count * 0.382) + d).find((h) => h > 0 && gcd(h, count) === 1) ?? 1;
    const phase0 = sectors.map((_, i) => -0.6 + ((i * hop) % count) * ((Math.PI * 2) / count));
    const exitHome = new Map(exits.map((c, i) => [c.name, (i / Math.max(1, exits.length)) * Math.PI * 2 + 2.2]));

    let raf = 0;
    let inView = true;
    let disposed = false;
    let last = performance.now();
    let clock = clockRef.current ?? (reduce ? 40 : 0); // seconds since load; reduced motion starts after the intro
    const pathTrail: Record<string, { x: number; y: number }[]> = {};

    // One loop only: (re)start it when visible and the tab is showing; never stack a second.
    const shouldRun = () => !disposed && !reduce && inView && !document.hidden;
    const start = () => {
      cancelAnimationFrame(raf);
      if (shouldRun()) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    };
    const vis = new IntersectionObserver(([e]) => {
      inView = e.isIntersecting;
      start();
    });
    vis.observe(wrap);
    const onVis = () => start();
    document.addEventListener("visibilitychange", onVis);

    function frame(now: number) {
      if (!shouldRun() || !ctx) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      clock += dt;
      clockRef.current = clock;
      const z = zoomRef.current;
      z.k += ((z.target ? 1 : 0) - z.k) * Math.min(1, dt * 4);
      orbitRef.current += dt * (1 - 0.92 * z.k);
      render();
      raf = requestAnimationFrame(frame);
    }

    // Text with a rim of the page colour, so a line or a dot behind it never cuts through the letters.
    function halo(text: string, x: number, y: number) {
      if (!ctx) return;
      ctx.lineJoin = "round";
      ctx.strokeStyle = pal.paper;
      ctx.lineWidth = 3;
      ctx.strokeText(text, x, y);
      ctx.lineWidth = 1;
      ctx.fillText(text, x, y);
    }

    // Draw text on the side that keeps it inside the plate.
    // Given the boxes already drawn, a name that would land on one steps up or down until it is clear.
    function label(text: string, x: number, y: number, preferRight: boolean, gap: number, placed?: [number, number, number, number][]) {
      if (!ctx) return;
      const w = ctx.measureText(text).width;
      const right = preferRight ? x + gap + w <= W - 4 : !(x - gap - w >= 4);
      if (placed) {
        const x0 = right ? x + gap : x - gap - w;
        const free = (yy: number) => placed.every((b) => x0 > b[2] + 4 || x0 + w < b[0] - 4 || yy - 11 > b[3] || yy + 4 < b[1]);
        const step = [0, 7, -7, 14, -14, 21, -21, 28, -28].find((d) => free(y + d)) ?? 0;
        y += step;
        placed.push([x0, y - 11, x0 + w, y + 4]);
      }
      ctx.textAlign = right ? "left" : "right";
      ctx.fillText(text, right ? x + gap : x - gap, y);
    }

    function render() {
      if (!ctx) return;
      const orbitTime = orbitRef.current;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      if (pal.dark) {
        ctx.fillStyle = "#f5f5f7";
        for (const st of stars) {
          ctx.globalAlpha = st.a * 0.55;
          ctx.fillRect(st.x * W, st.y * H, st.s, st.s);
        }
        ctx.globalAlpha = 1;
      }

      const narrow = W < 600;
      // On phones width is scarce and height is not: look straight down, and sit below the orbit buttons.
      const tall = narrow && !compact;
      const TILT = tall ? 1 : narrow ? 0.8 : 0.56;
      const topPad = 152, footPad = 30;
      const sizeK = narrow ? 0.78 : 1;
      const cx = W / 2;
      const maxRx = tall ? Math.min(W * 0.47, (H - topPad - footPad) / 2) : Math.min(W * (narrow ? 0.45 : 0.485), (H * 0.43) / TILT);
      const cy = tall ? topPad + (H - topPad - footPad) / 2 : H / 2 + (compact ? 0 : H * 0.02);
      const rxOf = (i: number) => maxRx * (n === 1 ? 0.55 : 0.32 + (0.82 - 0.32) * (i / (n - 1)));
      const exitRx = maxRx * 0.985;

      // Planet positions (needed before the camera so we can centre a zoomed planet).
      const planets = sectors.map((s, i) => {
        const rx = rxOf(i);
        // Every orbit turns at the same slow rate, so the arrangement holds and two orbits never pile up.
        const th = phase0[i] + orbitTime * 0.018;
        return { s, i, rx, th, x: cx + rx * Math.cos(th), y: cy + rx * TILT * Math.sin(th), depth: Math.sin(th) };
      });

      // Camera
      const z = zoomRef.current;
      // Keep the last focus while zooming back out, so the camera eases home.
      const focusId = z.target || (z.k > 0.01 ? z.last : null);
      const focus = planets.find((p) => p.s.id === focusId);
      const k = ease(z.k);
      const scale = 1 + k * (compact ? 1.8 : 2.2);
      const fx = focus ? focus.x : cx, fy = focus ? focus.y : cy;
      const tx = cx - fx * scale, ty = cy - fy * scale;
      const toScreen = (x: number, y: number) => ({ x: x * scale + tx, y: y * scale + ty });

      const hits: Hit[] = [];
      const t = clock;
      const orbitsIn = (i: number) => ease(clamp01((t - 0.15 - i * 0.12) / 1.0));
      const planetsIn = (i: number) => ease(clamp01((t - 0.7 - i * 0.12) / 0.6));
      const moonsIn = (i: number, j: number) => ease(clamp01((t - 1.3 - i * 0.18 - j * 0.04) / 0.45));

      // ---- Orbits (ink in as a sweep) ----
      ctx.lineWidth = 1;
      for (let i = 0; i < n; i++) {
        const p = orbitsIn(i);
        if (p <= 0) continue;
        const dim = focus && focus.i !== i ? 1 - 0.65 * k : 1;
        ctx.strokeStyle = pal.line;
        ctx.globalAlpha = dim;
        ctx.beginPath();
        const steps = 160;
        for (let s = 0; s <= steps * p; s++) {
          const a = -Math.PI / 2 + (s / steps) * Math.PI * 2;
          const q = toScreen(cx + rxOf(i) * Math.cos(a), cy + rxOf(i) * TILT * Math.sin(a));
          if (s === 0) ctx.moveTo(q.x, q.y);
          else ctx.lineTo(q.x, q.y);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      // Exits ring: brass, dashed
      {
        const p = orbitsIn(n);
        if (p > 0) {
          ctx.save();
          ctx.setLineDash([2, 5]);
          ctx.strokeStyle = pal.brass;
          ctx.globalAlpha = 0.6 * (1 - 0.6 * k);
          ctx.beginPath();
          const steps = 200;
          for (let s = 0; s <= steps * p; s++) {
            const a = -Math.PI / 2 + (s / steps) * Math.PI * 2;
            const q = toScreen(cx + exitRx * Math.cos(a), cy + exitRx * TILT * Math.sin(a));
            if (s === 0) ctx.moveTo(q.x, q.y);
            else ctx.lineTo(q.x, q.y);
          }
          ctx.stroke();
          ctx.restore();
          ctx.globalAlpha = 1;
          if (p >= 1 && !focus && !narrow) {
            const q = toScreen(cx + exitRx * Math.cos(-0.55), cy + exitRx * TILT * Math.sin(-0.55));
            ctx.font = `500 12px ${pal.label}`;
            ctx.fillStyle = pal.brass;
            label(`Exits ${exits.length}`, q.x, q.y - 6, true, 8);
          }
        }
      }

      // ---- Sun (the thesis) ----
      {
        const q = toScreen(cx, cy);
        const a = ease(clamp01(t / 0.6));
        ctx.globalAlpha = a * (1 - 0.6 * k);
        const sc = Math.min(scale, 1.6);
        if (pal.theme !== "paper") {
          // Gargantua: a black hole with its accretion light, the one light source on the screen.
          const R = (narrow ? 11 : thesis ? 17 : 12.5) * sc;
          const g = ctx.createRadialGradient(q.x, q.y, R * 0.9, q.x, q.y, R * 2.6);
          g.addColorStop(0, pal.gargantua);
          g.addColorStop(0.18, pal.gargantua);
          g.addColorStop(1, "rgba(242,216,167,0)");
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(q.x, q.y, R * 2.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = pal.gargantua;
          ctx.lineWidth = 2.2 * sc;
          ctx.beginPath();
          ctx.ellipse(q.x, q.y, R * 2.3, R * 0.42, -0.08, 0, Math.PI * 2);
          ctx.stroke();
          ctx.lineWidth = 1;
          ctx.fillStyle = "#000";
          ctx.beginPath();
          ctx.arc(q.x, q.y, R, 0, Math.PI * 2);
          ctx.fill();
          // the near side of the disc crosses in front of the hole
          ctx.strokeStyle = pal.gargantua;
          ctx.lineWidth = 2.2 * sc;
          ctx.beginPath();
          ctx.ellipse(q.x, q.y, R * 2.3, R * 0.42, -0.08, 0.05 * Math.PI, 0.95 * Math.PI);
          ctx.stroke();
          ctx.lineWidth = 1;
        } else {
          ctx.fillStyle = pal.ink;
          ctx.beginPath();
          ctx.arc(q.x, q.y, (thesis ? (narrow ? 7.5 : 10) : 5.5) * sc, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = pal.line;
          ctx.beginPath();
          ctx.arc(q.x, q.y, (thesis ? (narrow ? 15 : 20) : 14) * sc, 0, Math.PI * 2);
          ctx.stroke();
        }
        if (thesis && !focus) {
          // A still ring around the centre marks it as the one thing on the map to press.
          const base = (pal.theme !== "paper" ? 30 : 20) * sc * (narrow ? 0.75 : 1);
          const ph = 0.35;
          ctx.globalAlpha = a * (1 - ph) * 0.5;
          ctx.strokeStyle = pal.theme !== "paper" ? pal.gargantua : pal.ink;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(q.x, q.y, base + ph * 16 * sc, 0, Math.PI * 2);
          ctx.stroke();
          ctx.lineWidth = 1;
          ctx.globalAlpha = a * (1 - 0.6 * k);
          hits.push({ kind: "sun", x: q.x, y: q.y, r: (narrow ? 38 : 40) * sc });
        }
        ctx.globalAlpha = 1;
      }

      // ---- Collect drawables, sort back-to-front by depth ----
      type D = { depth: number; draw: () => void };
      const queue: D[] = [];
      const names: { text: string; x: number; y: number; right: boolean; gap: number }[] = [];

      planets.forEach((pl) => {
        const color = col(pl.s.id);
        const appear = planetsIn(pl.i);
        if (appear <= 0) return;
        const dim = focus && focus.i !== pl.i ? 1 - 0.78 * k : 1;
        const depthScale = 0.86 + 0.14 * ((pl.depth + 1) / 2);
        const pr = (compact ? 9 : 11) * sizeK * depthScale * Math.min(scale, 2.1) * (0.4 + 0.6 * appear);
        const P = toScreen(pl.x, pl.y);
        const moons = bySector[pl.i];
        const localR = (17 + moons.length * 2.9) * depthScale * sizeK;

        queue.push({
          depth: pl.depth,
          draw: () => {
            ctx.globalAlpha = dim * appear;
            // the system's halo, so a planet and its moons read as one body
            ctx.fillStyle = color;
            ctx.globalAlpha = dim * appear * 0.07;
            ctx.beginPath();
            ctx.ellipse(P.x, P.y, localR * 1.25 * scale, localR * 0.95 * scale, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = dim * appear;
            // planet
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(P.x, P.y, pr, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = pal.paper;
            ctx.lineWidth = 1.5;
            ctx.stroke();
            ctx.lineWidth = 1;
            hits.push({ kind: "planet", x: P.x, y: P.y, r: pr + 6, sector: pl.s });
            // moon orbit (local)
            ctx.strokeStyle = pal.line;
            ctx.globalAlpha = dim * appear * 0.6;
            ctx.beginPath();
            ctx.ellipse(P.x, P.y, localR * scale, localR * 0.7 * scale, 0, 0, Math.PI * 2);
            ctx.stroke();
            // label
            const labelFocus = !!focus && focus.i === pl.i && k > 0.5;
            // moons
            const named: [number, number, number, number][] = [];
            moons.forEach((c, j) => {
              const ma = moonsIn(pl.i, j);
              if (ma <= 0) return;
              const phi = (j / moons.length) * Math.PI * 2 + orbitTime * 0.12 + pl.i;
              const mx = pl.x + localR * Math.cos(phi);
              const my = pl.y + localR * 0.7 * Math.sin(phi);
              const M = toScreen(mx, my);
              const mr = moonRadius(c) * sizeK * Math.min(Math.max(scale * 0.75, 1), 1.9) * ma;
              const pending = c.verifiedBy === "pending";
              const isHover = hoverRef.current === c.name;
              ctx.globalAlpha = dim * ma;
              if (pending) {
                ctx.strokeStyle = color;
                ctx.lineWidth = 1.2;
                ctx.beginPath();
                ctx.arc(M.x, M.y, mr, 0, Math.PI * 2);
                ctx.stroke();
                ctx.lineWidth = 1;
              } else {
                ctx.fillStyle = color;
                ctx.beginPath();
                ctx.arc(M.x, M.y, mr, 0, Math.PI * 2);
                ctx.fill();
              }
              if (c.status === "leader") {
                ctx.strokeStyle = color;
                ctx.beginPath();
                ctx.arc(M.x, M.y, mr + 3, 0, Math.PI * 2);
                ctx.stroke();
              }
              if (isHover) {
                ctx.strokeStyle = pal.ink;
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.arc(M.x, M.y, mr + 4.5, 0, Math.PI * 2);
                ctx.stroke();
                ctx.lineWidth = 1;
              }
              // pulse for this edition's rounds
              if (!reduce && pulsing.has(c.name.toLowerCase()) && t > 3.2) {
                const cyc = ((t - 3.2 + j * 0.37) % 2.8) / 2.8;
                ctx.strokeStyle = pal.teal;
                ctx.globalAlpha = 0.75 * (1 - cyc) * dim;
                ctx.lineWidth = 1.4;
                ctx.beginPath();
                ctx.arc(M.x, M.y, mr + 2 + cyc * 18, 0, Math.PI * 2);
                ctx.stroke();
                ctx.lineWidth = 1;
                ctx.globalAlpha = dim * ma;
              } else if (reduce && pulsing.has(c.name.toLowerCase())) {
                ctx.strokeStyle = pal.teal;
                ctx.beginPath();
                ctx.arc(M.x, M.y, mr + 4, 0, Math.PI * 2);
                ctx.stroke();
              }
              const rank = moons.filter((m) => (m.raisedUsdM || 0) > (c.raisedUsdM || 0)).length;
              const biggest = rank < (W >= 1000 && !compact ? 2 : 1);
              if (!labelFocus && !isHover && biggest && !narrow && k < 0.05 && t > 2.6 && (c.raisedUsdM || 0) > 0) {
                names.push({ text: c.name, x: M.x, y: M.y + 4, right: M.x > P.x, gap: mr + (pulsing.has(c.name.toLowerCase()) ? 12 : 5) });
              }
              if (labelFocus || (focus == null && isHover)) {
                ctx.font = `500 ${labelFocus ? 12.5 : 12}px ${pal.label}`;
                ctx.fillStyle = pal.ink;
                label(c.name, M.x, M.y + 4, M.x > P.x, mr + 6, labelFocus ? named : undefined);
              }
              hits.push({ kind: "moon", x: M.x, y: M.y, r: Math.max(mr, 4) + 5, company: c, sector: pl.s });
              ctx.globalAlpha = 1;
            });
            if (labelFocus) {
              ctx.font = `500 15px ${pal.title}`;
              ctx.fillStyle = pal.ink;
              ctx.textAlign = "center";
              ctx.fillText(pal.titleCase(pl.s.name), P.x, P.y - localR * 0.7 * scale - 18);
            }
            ctx.globalAlpha = 1;
          },
        });
      });

      // ---- Exits: settled on the brass ring, or travelling there this edition ----
      exits.forEach((c, j) => {
        const home = (exitHome.get(c.name) || 0) + orbitTime * 0.012;
        const hx = cx + exitRx * Math.cos(home);
        const hy = cy + exitRx * TILT * Math.sin(home);
        let x = hx, y = hy;
        const sIndex = sectors.findIndex((s) => s.id === c.sector);
        const travel = travelling.has(c.name.toLowerCase()) && !reduce;
        const start = 2.7 + j * 0.5;
        const dur = 2.6;
        let prog = 1;
        if (travel) {
          prog = ease(clamp01((t - start) / dur));
          const from = planets[sIndex] || planets[0];
          // a gentle outward arc from the sector's planet to its slot on the ring
          const mx = (from.x + hx) / 2 + (hy - from.y) * 0.25;
          const my = (from.y + hy) / 2 - (hx - from.x) * 0.25 * TILT - 30;
          const u = prog;
          x = (1 - u) * (1 - u) * from.x + 2 * (1 - u) * u * mx + u * u * hx;
          y = (1 - u) * (1 - u) * from.y + 2 * (1 - u) * u * my + u * u * hy;
          const trail = (pathTrail[c.name] ||= []);
          if (t > start && t < start + dur + 0.1) trail.push({ x, y });
          if (trail.length > 90) trail.shift();
        }
        if (t < (travel ? start : 2.2)) return;
        const depth = Math.sin(home);
        queue.push({
          depth,
          draw: () => {
            const dim = 1 - 0.65 * k;
            const trail = pathTrail[c.name];
            if (trail && trail.length > 1) {
              const fade = 1 - clamp01((t - (start + dur)) / 6);
              if (fade > 0) {
                for (let s = 1; s < trail.length; s++) {
                  const a = toScreen(trail[s - 1].x, trail[s - 1].y);
                  const b = toScreen(trail[s].x, trail[s].y);
                  ctx.strokeStyle = pal.brass;
                  ctx.globalAlpha = (s / trail.length) * 0.6 * fade * dim;
                  ctx.lineWidth = 1.4;
                  ctx.beginPath();
                  ctx.moveTo(a.x, a.y);
                  ctx.lineTo(b.x, b.y);
                  ctx.stroke();
                }
                ctx.lineWidth = 1;
              }
            }
            const E = toScreen(x, y);
            const r = moonRadius(c) + 0.5;
            ctx.globalAlpha = dim;
            ctx.fillStyle = pal.brass;
            ctx.beginPath();
            ctx.arc(E.x, E.y, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = pal.paper;
            ctx.lineWidth = 1.5;
            ctx.stroke();
            ctx.lineWidth = 1;
            if (prog >= 1 && !focus && !narrow) {
              const name = c.exit?.acquirer ? `${c.name} → ${c.exit.acquirer}` : c.name;
              ctx.font = `500 12px ${pal.label}`;
              ctx.fillStyle = pal.brass;
              label(name, E.x, E.y + 4, E.x > cx, r + 7);
            }
            ctx.globalAlpha = 1;
            hits.push({ kind: "exit", x: E.x, y: E.y, r: r + 6, company: c });
          },
        });
      });

      queue.sort((a, b) => a.depth - b.depth).forEach((d) => d.draw());

      // ---- Orbit names ----
      // Drawn last, each on whichever side of its orbit is clear of the other names, the centre and the
      // other orbits. A name keeps its side until another is clearly better, so it never flickers.
      if (k < 0.5) {
        type Box = [number, number, number, number];
        const hit = (a: Box, b: Box) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
        const sun = toScreen(cx, cy);
        const wide = !narrow && !!thesis;
        const taken: Box[] = [wide ? [sun.x - 72, sun.y - 20, sun.x + 72, sun.y + (pal.theme !== "paper" ? 92 : 78)] : [sun.x - 38, sun.y - 16, sun.x + 38, sun.y + 40]];
        const bodies = planets.map((pl) => {
          const P = toScreen(pl.x, pl.y);
          const R = (17 + bySector[pl.i].length * 2.9) * (0.86 + 0.14 * ((pl.depth + 1) / 2)) * sizeK * scale;
          return { P, rx: R + 4, ry: R * 0.7 + 4 };
        });
        ctx.font = `500 ${narrow ? 12 : compact ? 11.5 : 12.5}px ${pal.label}`;
        ctx.textAlign = "left";
        planets.map((pl) => pl.i).sort((a, b) => bySector[b].length - bySector[a].length).forEach((i) => {
          const pl = planets[i], { P, rx, ry } = bodies[i];
          const appear = planetsIn(i);
          if (appear <= 0) return;
          const text = `${pl.s.short || pl.s.name}  ${bySector[i].length}`;
          const w = ctx.measureText(text).width;
          const spots: [number, number][] = [
            [P.x - w / 2, P.y - ry - 5], [P.x - w / 2, P.y + ry + 13],
            [P.x + rx + 3, P.y + 4], [P.x - rx - 3 - w, P.y + 4],
            [P.x + rx * 0.3, P.y - ry - 5], [P.x - rx * 0.3 - w, P.y - ry - 5],
            [P.x + rx * 0.3, P.y + ry + 13], [P.x - rx * 0.3 - w, P.y + ry + 13],
          ];
          const cost = spots.map(([x0, y0], side) => {
            const x = Math.max(4, Math.min(W - 4 - w, x0));
            const b: Box = [x - 3, y0 - 11, x + w + 3, y0 + 4];
            let c = side * 3 + (tall && b[1] < topPad - 12 ? 4000 : 0);
            for (const o of taken) c += hit(b, o) * 12;
            bodies.forEach((o) => { c += hit(b, [o.P.x - o.rx, o.P.y - o.ry, o.P.x + o.rx, o.P.y + o.ry]); });
            return c - (nameSide.current[pl.s.id] === side ? 60 : 0);
          });
          const side = cost.indexOf(Math.min(...cost));
          nameSide.current[pl.s.id] = side;
          const x = Math.max(4, Math.min(W - 4 - w, spots[side][0])), y = spots[side][1];
          taken.push([x - 3, y - 11, x + w + 3, y + 4]);
          ctx.globalAlpha = appear * (1 - 2 * k);
          ctx.fillStyle = pal.ink;
          halo(text, x, y);
        });
        // The largest companies are named where there is room, on either side of their dot; otherwise not at all.
        ctx.font = `400 11px ${pal.label}`;
        ctx.fillStyle = pal.ink2;
        ctx.globalAlpha = 1 - 2 * k;
        names.forEach((m) => {
          const w = ctx.measureText(m.text).width;
          for (const right of [m.right, !m.right]) {
            const x = right ? m.x + m.gap : m.x - m.gap - w;
            const b: Box = [x - 3, m.y - 10, x + w + 3, m.y + 4];
            if (x < 4 || x + w > W - 4 || taken.some((o) => hit(b, o) > 0)) continue;
            taken.push(b);
            halo(m.text, x, m.y);
            break;
          }
        });
        ctx.globalAlpha = 1;
      }
      // ---- The centre's own label, over everything that passes behind it ----
      {
        const q = toScreen(cx, cy);
        ctx.globalAlpha = ease(clamp01(t / 0.6)) * (1 - 0.6 * k);
        if (!focus && !narrow) {
          const mission = pal.theme !== "paper";
          ctx.font = mission ? `400 ${compact ? 12 : thesis ? 14 : 13}px ${pal.title}` : `400 ${compact ? 14 : thesis ? 19 : 16}px ${pal.title}`;
          if (mission && "letterSpacing" in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "0.32em";
          ctx.fillStyle = pal.ink;
          ctx.textAlign = "center";
          const ty = q.y + (thesis ? (mission ? 62 : 48) : mission ? 44 : 34);
          const name = thesis ? "The thesis" : thesisName;
          halo(pal.titleCase(name), q.x, ty);
          const tw = ctx.measureText(pal.titleCase(name)).width - (mission ? 4 : 0);
          if ("letterSpacing" in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "0px";
          if (thesis) {
            // Underlined like a link, with the instruction beneath: the centre is the way in to the argument.
            const on = hoverRef.current === "\u2609";
            ctx.strokeStyle = pal.ink;
            ctx.lineWidth = on ? 1.6 : 1;
            ctx.beginPath();
            ctx.moveTo(q.x - tw / 2, ty + 5);
            ctx.lineTo(q.x + tw / 2, ty + 5);
            ctx.stroke();
            ctx.lineWidth = 1;
            ctx.font = `500 12px ${pal.label}`;
            ctx.fillStyle = pal.ink2;
            halo("Click here", q.x, ty + 23);
            hits.push({ kind: "sun", x: q.x, y: ty + 6, r: Math.max(34, tw / 2 + 8) });
          }
        } else if (!focus && narrow && thesis) {
          ctx.font = `500 12px ${pal.label}`;
          ctx.fillStyle = pal.ink;
          ctx.textAlign = "center";
          halo("The thesis", q.x, q.y + 31);
          const tw = ctx.measureText("The thesis").width;
          ctx.strokeStyle = pal.ink;
          ctx.beginPath();
          ctx.moveTo(q.x - tw / 2, q.y + 34.5);
          ctx.lineTo(q.x + tw / 2, q.y + 34.5);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
      hitsRef.current = hits;
    }

    renderRef.current = render;
    if (reduce) {
      zoomRef.current.k = zoomRef.current.target ? 1 : 0;
      render();
    }
    start();
    return () => {
      disposed = true;
      renderRef.current = null;
      cancelAnimationFrame(raf);
      ro.disconnect();
      vis.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [sectors, live, exits, pulsing, travelling, thesisName, thesis, compact, themeTick]);

  useEffect(() => {
    zoomRef.current.target = zoomed;
    if (zoomed) zoomRef.current.last = zoomed;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      zoomRef.current.k = zoomed ? 1 : 0;
      renderRef.current?.();
    }
  }, [zoomed]);

  useEffect(() => draw(), [draw]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setZoomed(null); setThesisOpen(false); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const pick = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const x = clientX - rect.left, y = clientY - rect.top;
    let best: Hit | null = null, bestD = Infinity;
    for (const h of hitsRef.current) {
      const d = Math.hypot(h.x - x, h.y - y);
      // moons and exits win over planets when overlapping
      const bias = h.kind === "planet" ? 4 : 0;
      if (d < h.r && d + bias < bestD) {
        best = h;
        bestD = d + bias;
      }
    }
    return best ? { hit: best, x, y } : null;
  };

  const onMove = (e: React.PointerEvent) => {
    const p = pick(e.clientX, e.clientY);
    const before = hoverRef.current;
    hoverRef.current = p?.hit.kind === "sun" ? "\u2609" : p?.hit.company?.name || null;
    if (before !== hoverRef.current) renderRef.current && window.matchMedia("(prefers-reduced-motion: reduce)").matches && renderRef.current();
    setHover(p);
    if (canvasRef.current) canvasRef.current.style.cursor = p ? "pointer" : "default";
  };

  const onClick = (e: React.MouseEvent) => {
    if (thesisOpen) { setThesisOpen(false); return; }
    const p = pick(e.clientX, e.clientY);
    if (!p) {
      if (zoomed) setZoomed(null);
      return;
    }
    if (p.hit.kind === "sun") { setHover(null); setThesisOpen(true); return; }
    if (p.hit.kind === "planet" && p.hit.sector) setZoomed(zoomed === p.hit.sector.id ? null : p.hit.sector.id);
    else if (p.hit.kind === "moon" && p.hit.sector && !zoomed) setZoomed(p.hit.sector.id);
    else setHover(p);
  };

  const zoomSector = sectors.find((s) => s.id === zoomed);
  const card = hover?.hit.company;
  const cardSector = hover?.hit.sector || sectors.find((s) => s.id === card?.sector);

  return (
    <div className={compact ? "orrery orrery--compact" : "orrery"} ref={wrapRef}>
      <canvas
        ref={canvasRef}
        onPointerMove={onMove}
        onPointerLeave={() => {
          hoverRef.current = null;
          setHover(null);
        }}
        onClick={onClick}
        role="img"
        aria-label={`Orrery of ${visible.length} companies across ${sectors.length} sectors, with ${exits.length} exits on the outer ring. The full list is in the table below.`}
      />
      <div className="orrery-sectors" role="group" aria-label="Zoom into a sector">
        {zoomed && (
          <button type="button" className="orrery-back" onClick={() => setZoomed(null)}>
            <span aria-hidden>&larr;</span> Back
          </button>
        )}
        {sectors.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={zoomed === s.id}
            onClick={() => setZoomed(zoomed === s.id ? null : s.id)}
          >
            <span className="dot" style={{ background: sectorVar(s.id) }} aria-hidden />
            {s.short || s.name}
          </button>
        ))}
      </div>
      {zoomSector && !compact && <p className="orrery-zoomnote">{zoomSector.description}</p>}
      <div className="orrery-key" aria-hidden>
        <span><i className="k-fill" />Size is capital raised</span>
        {live.some((c) => c.verifiedBy === "pending") && <span><i className="k-ring" />Awaiting first check</span>}
        {pulsing.size > 0 && <span><i className="k-pulse" />Round in the last six weeks</span>}
        {exits.length > 0 && <span><i className="k-exit" />Agreed or completed exit</span>}
      </div>
      {thesisOpen && thesis && (
        <div className="orrery-thesis" role="dialog" aria-label="The thesis">
          <button type="button" className="ot-close" onClick={() => setThesisOpen(false)}>
            <span aria-hidden>&larr;</span> Back
          </button>
          <p className="ot-kicker">The thesis</p>
          {belief && <p className="ot-belief">{belief}</p>}
          <p className="ot-body">{thesis}</p>
        </div>
      )}
      {hover && card && (
        <div
          className="orrery-card"
          style={{
            left: Math.min(hover.x + 16, (wrapRef.current?.clientWidth || 0) - 300),
            top: Math.max(8, hover.y - 20),
          }}
          role="status"
        >
          <p className="oc-name">{card.name}</p>
          <p className="oc-meta">
            <span className="dot" style={{ background: card.status === "exited" ? "var(--brass)" : sectorVar(card.sector) }} />
            {card.status === "exited" ? (card.exit?.state === "announced" ? "Being acquired" : "Exited") : cardSector?.name}
            {card.geo ? `, ${card.geo}` : ""}
          </p>
          <p className="oc-desc">{card.description}</p>
          <dl>
            {card.stage && <><dt>Stage</dt><dd>{card.stage}</dd></>}
            {card.raised && <><dt>Raised</dt><dd>{raisedLabel(card)}{card.raisedBasis === "latest_round" ? " (latest round)" : ""}</dd></>}
            {card.lastRound?.amount && (
              <><dt>Last round</dt><dd>{card.lastRound.amount}{card.lastRound.date ? `, ${month(card.lastRound.date)}` : ""}</dd></>
            )}
            {card.exit?.acquirer && <><dt>Acquirer</dt><dd>{card.exit.acquirer}{card.exit.date ? `, ${month(card.exit.date)}` : ""}{card.exit.state === "announced" ? " (pending)" : ""}</dd></>}
            {card.status !== "tracking" && card.status !== "exited" && <><dt>Status</dt><dd>{STATUS_LABEL[card.status]}</dd></>}
          </dl>
          <p className="oc-check">
            {card.verifiedBy === "pending" ? "Awaiting its first weekly check" : `Checked against source ${shortDate(card.lastVerified)}`}
          </p>
        </div>
      )}
    </div>
  );
}
