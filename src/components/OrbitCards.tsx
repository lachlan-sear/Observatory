"use client";

import type { Company, Sector } from "@/lib/types";
import { sectorVar, usd } from "@/lib/format";

/* One card per orbit: a small picture of the orbit itself (one moon per company,
   sized by capital raised), then what it is. "Open" zooms the map above into it. */

function Glyph({ list }: { list: Company[] }) {
  const cx = 110, cy = 62, rx = 84, ry = 34;
  const sorted = [...list].sort((a, b) => (b.raisedUsdM || 0) - (a.raisedUsdM || 0));
  const n = sorted.length;
  return (
    <svg viewBox="0 0 220 124" className="oc-glyph" aria-hidden>
      <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="none" stroke="currentColor" strokeOpacity="0.35" />
      <ellipse cx={cx} cy={cy} rx={rx * 0.52} ry={ry * 0.52} fill="none" stroke="currentColor" strokeOpacity="0.2" />
      <circle cx={cx} cy={cy} r={13} fill="currentColor" />
      {sorted.map((c, i) => {
        // Alternate sides so the largest moons sit apart rather than bunched together.
        const slot = i % 2 === 0 ? i / 2 : n - (i + 1) / 2;
        const a = -Math.PI / 2 + ((slot + 0.5) / n) * Math.PI * 2;
        const r = c.raisedUsdM ? Math.max(2.4, Math.min(8, 1.6 + 1.9 * Math.log10(1 + c.raisedUsdM))) : 2.4;
        return <circle key={c.name} cx={cx + rx * Math.cos(a)} cy={cy + ry * Math.sin(a)} r={r} fill="currentColor" />;
      })}
    </svg>
  );
}

export default function OrbitCards({ companies, sectors }: { companies: Company[]; sectors: Sector[] }) {
  const open = (id: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    window.dispatchEvent(new CustomEvent("observatory:zoom", { detail: id }));
    document.querySelector(".orrery")?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  return (
    <div className="ocards">
      {sectors.map((s, i) => {
        const list = companies.filter((c) => c.sector === s.id && c.status !== "exited");
        const cap = list.reduce((a, c) => a + (c.raisedUsdM || 0), 0);
        return (
          <a key={s.id} href="#top" className="ocard" style={{ ["--oc" as string]: sectorVar(s.id) }} onClick={open(s.id)}>
            <span className="ocard-top">
              <span>{String(i + 1).padStart(2, "0")}</span>
              <span>{list.length} {list.length === 1 ? "company" : "companies"}</span>
            </span>
            <Glyph list={list} />
            <span className="ocard-name">{s.name}</span>
            <span className="ocard-desc">{s.description}</span>
            <span className="ocard-foot">
              <span>{cap > 0 ? `${usd(cap)} raised` : "Funding undisclosed"}</span>
              <span className="ocard-open">Open <span aria-hidden>&rarr;</span></span>
            </span>
          </a>
        );
      })}
    </div>
  );
}
