import type { Company, ObservatoryData, Sector } from "@/lib/types";
import { domain, longDate, month, monthLong, nextMonday, raisedLabel, sectorVar, shortDate, usd } from "@/lib/format";

/* ---------- Money: one row per orbit, each company a dot on a log scale ---------- */

export function MoneyStrip({ companies, sectors }: { companies: Company[]; sectors: Sector[] }) {
  const W = 1000, padL = 170, padR = 30, top = 20;
  const min = 1, max = 3000;
  const x = (m: number) => padL + ((Math.log10(Math.max(min, m)) - Math.log10(min)) / (Math.log10(max) - Math.log10(min))) * (W - padL - padR);
  const ticks = [1, 10, 100, 1000];
  // Label every company: lanes above and below the line, first lane that has room.
  const LANES = [-14, 28, -38, 52, -62, 76];
  const charW = 7.4;
  const rows = sectors.map((s) => {
    const list = companies
      .filter((c) => c.sector === s.id && c.raisedUsdM)
      .sort((a, b) => (a.raisedUsdM || 0) - (b.raisedUsdM || 0));
    const used: [number, number][][] = LANES.map(() => []);
    const placed = list.map((c) => {
      const cx = x(c.raisedUsdM!);
      const w = c.name.length * charW;
      let lx = Math.min(Math.max(cx, padL + w / 2), W - padR - w / 2 + 20);
      let lane = 0;
      for (; lane < LANES.length; lane++) {
        const [l, r] = [lx - w / 2 - 6, lx + w / 2 + 6];
        if (!used[lane].some(([a, b]) => l < b && r > a)) break;
      }
      if (lane === LANES.length) { lane = LANES.length - 1; lx = cx; }
      used[lane].push([lx - w / 2 - 6, lx + w / 2 + 6]);
      return { c, cx, lx, lane };
    });
    const lanesUsed = Math.max(0, ...placed.map((p) => p.lane));
    const above = Math.max(18, ...placed.filter((p) => LANES[p.lane] < 0).map((p) => -LANES[p.lane] + 14));
    const below = Math.max(26, ...placed.filter((p) => LANES[p.lane] > 0).map((p) => LANES[p.lane] + 6));
    return { s, placed, above, below, lanesUsed,
      pending: companies.filter((c) => c.sector === s.id && !c.raisedUsdM && c.status !== "exited").length };
  });
  let y = top;
  const layout = rows.map((r) => { const cy = y + r.above; y = cy + r.below + 14; return { ...r, cy }; });
  const H = y + 24;
  return (
    <figure className="money">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Capital raised per company by orbit, on a logarithmic scale from one million to three billion dollars">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={top - 6} y2={H - 28} className="grid" />
            <text x={x(t)} y={H - 8} textAnchor="middle" className="tick">{t >= 1000 ? `$${t / 1000}B` : `$${t}M`}</text>
          </g>
        ))}
        {layout.map(({ s, placed, cy, pending }) => (
          <g key={s.id}>
            <text x={0} y={cy + 5} className="row-label">{s.short}</text>
            {pending > 0 && <text x={0} y={cy + 22} className="row-sub">{pending} without figures</text>}
            <line x1={padL} x2={W - padR} y1={cy} y2={cy} className="baseline" />
            {placed.map(({ c, cx, lx, lane }) => {
              const exited = c.status === "exited";
              const dy = LANES[lane];
              return (
                <g key={c.name}>
                  {(Math.abs(dy) > 28 || Math.abs(lx - cx) > 4) && (() => {
                    // run the leader to the near edge of the label, not through it
                    const w = c.name.length * charW;
                    const ex = Math.min(Math.max(cx, lx - w / 2), lx + w / 2);
                    return <line x1={cx} y1={cy + (dy < 0 ? -7 : 7)} x2={ex} y2={cy + dy + (dy < 0 ? 5 : -13)} className="leader" />;
                  })()}
                  {c.raisedBasis === "latest_round" ? (
                    <circle cx={cx} cy={cy} r={5.5} style={{ fill: "var(--paper)", stroke: exited ? "var(--brass)" : sectorVar(s.id) }} strokeWidth={2}>
                      <title>{`${c.name}: ${raisedLabel(c)} (latest round only)`}</title>
                    </circle>
                  ) : (
                    <circle cx={cx} cy={cy} r={exited ? 6.5 : 6} style={{ fill: exited ? "var(--brass)" : sectorVar(s.id), stroke: "var(--paper)" }} strokeWidth={1.5}>
                      <title>{`${c.name}: ${raisedLabel(c)} raised${exited ? " (exit)" : ""}`}</title>
                    </circle>
                  )}
                  <text x={lx} y={cy + dy} textAnchor="middle" className={exited ? "dot-label exited" : "dot-label"}>{c.name}</text>
                </g>
              );
            })}
          </g>
        ))}
      </svg>
      <figcaption>Total disclosed capital raised, converted to dollars at approximate rates for placement only. Hollow dots are the latest round alone, where earlier rounds aren&apos;t yet totalled; brass dots are exits. Hover a dot for the figure as reported.</figcaption>
      <ul className="money-list" aria-label="Capital raised by company">
        {sectors.map((s) => (
          <li key={s.id}>
            <span className="ml-sector"><span className="dot" style={{ background: sectorVar(s.id) }} aria-hidden />{s.short}</span>
            <span className="ml-items">
              {companies.filter((c) => c.sector === s.id && c.raisedUsdM)
                .sort((a, b) => (b.raisedUsdM || 0) - (a.raisedUsdM || 0))
                .map((c) => `${c.name} ${raisedLabel(c)}`).join(" · ")}
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

/* ---------- Where: cities by count ---------- */

export function Where({ companies: all, sectors }: { companies: Company[]; sectors: Sector[] }) {
  const companies = all.filter((c) => c.status !== "exited" && c.status !== "shut_down");
  const byCity = new Map<string, Company[]>();
  companies.forEach((c) => {
    const k = c.geo || "Unknown";
    byCity.set(k, [...(byCity.get(k) || []), c]);
  });
  const rows = [...byCity.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const maxN = rows[0]?.[1].length || 1;
  const europe = companies.filter((c) => !/, US$|Israel/.test(c.geo || "")).length;
  return (
    <div className="where">
      <p className="lede-sm">
        {europe} of {companies.length} are built in the UK or Europe. London leads with {byCity.get("London, UK")?.length || 0}.
      </p>
      <ol className="bars">
        {rows.map(([city, list]) => (
          <li key={city}>
            <span className="bar-label">{city.replace(", UK", "").replace(", US", ", US")}</span>
            <span className="bar-track" aria-hidden>
              {list.map((c) => (
                <span key={c.name} className="bar-seg" title={c.name}
                  style={{ width: `${100 / maxN}%`, background: c.status === "exited" ? "var(--brass)" : sectorVar(c.sector) }} />
              ))}
            </span>
            <span className="bar-n">{list.length}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/* ---------- This edition ---------- */

export const editionHref = (month: string) => `/editions/${month}.pdf`;
const NUM = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
const count = (n: number, one: string, many: string) => `${NUM[n] ?? n} ${n === 1 ? one : many}`;

/** The weekly checks rolled up by calendar month, newest first. */
function months(data: ObservatoryData) {
  const history = data.history ?? data.changes.map((c) => ({ ...c, edition: data.edition?.date ?? "" }));
  const keys = [...new Set(data.editions.map((e) => e.date.slice(0, 7)))].sort().reverse();
  return keys.map((key) => {
    const eds = data.editions.filter((e) => e.date.startsWith(key));
    return {
      key,
      checks: eds.length,
      seed: eds.some((e) => e.kind === "seed"),
      changes: history.filter((c) => c.edition.startsWith(key)),
      report: (data.reports ?? []).some((r) => r.month === key) ? editionHref(key) : null,
    };
  });
}

function ChangeList({ changes }: { changes: ObservatoryData["changes"] }) {
  return (
    <ol className="changes">
      {changes.map((c) => (
        <li key={c.company + c.kind + c.headline}>
          <span className={`kind kind-${c.kind}`}>{c.kind === "exit" ? "Exit" : c.kind === "round" ? "Round" : c.kind === "shutdown" ? "Shut down" : c.kind === "added" ? "Joined" : "Note"}</span>
          <span className="ch-head">{c.headline}</span>
          <span className="ch-meta">
            <span className="dot" style={{ background: c.kind === "exit" ? "var(--brass)" : sectorVar(c.sector) }} aria-hidden />
            {month(c.date)}
            {c.source && <> <a href={c.source} target="_blank" rel="noreferrer">{domain(c.source)}</a></>}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function ThisEdition({ data }: { data: ObservatoryData }) {
  const e = data.edition;
  if (!e) return <p>The first weekly run hasn&apos;t published yet.</p>;
  const all = months(data);
  const now = all[0];
  const name = monthLong(now.key).split(" ")[0];
  const held = data.heldForReview;
  const checks = count(now.checks, "weekly check", "weekly checks").toLowerCase();
  const lead = now.changes.length
    ? `${name} so far: ${count(now.changes.length, "change", "changes").toLowerCase()} across ${checks}.`
    : `A quiet ${name}: ${checks} and nothing to record.`;
  const shown = all.filter((m) => m.changes.length > 0).slice(0, 3);
  const pdfs = all.filter((m) => m.report);
  return (
    <div className="edition">
      <p className="lede-sm">
        {lead}
        {held > 0 && ` ${count(held, "reported change is", "reported changes are")} held until a source confirms ${held === 1 ? "it" : "them"}.`}
      </p>
      {pdfs.length > 0 && (
        <p className="report-link">
          <span>Monthly edition (PDF)</span>
          {pdfs.slice(0, 6).map((m) => (
            <a key={m.key} href={m.report!}>{monthLong(m.key)}</a>
          ))}
        </p>
      )}
      {e.note && <p className="fine">{e.note}</p>}
      {shown.map((m, i) => (
        <details className="month" key={m.key} open={i === 0 && m.changes.length <= 4}>
          <summary className="month-head">
            {monthLong(m.key)} <span>{count(m.changes.length, "change", "changes").toLowerCase()}</span>
          </summary>
          <ChangeList changes={m.changes} />
        </details>
      ))}
      <p className="fine">
        Last checked {longDate(e.date)}; next check {longDate(nextMonday(e.date))}. A change is recorded only when the page it cites says so.
      </p>
    </div>
  );
}

/* ---------- Orbits ---------- */

export function Orbits({ companies, sectors }: { companies: Company[]; sectors: Sector[] }) {
  return (
    <div className="orbits">
      {sectors.map((s) => {
        const list = companies.filter((c) => c.sector === s.id && c.status !== "exited");
        const cap = list.reduce((a, c) => a + (c.raisedUsdM || 0), 0);
        return (
          <article key={s.id} className="orbit">
            <h3><span className="dot" style={{ background: sectorVar(s.id) }} aria-hidden />{s.name}</h3>
            <p>{s.description}</p>
            <p className="orbit-facts">
              {list.length} companies{cap > 0 && `, ${usd(cap)} raised`}
            </p>
            <p className="orbit-names">{list.map((c) => c.name).join(", ")}</p>
          </article>
        );
      })}
    </div>
  );
}

/* ---------- Exits ---------- */

export function Exits({ companies }: { companies: Company[] }) {
  const exits = companies.filter((c) => c.status === "exited");
  if (!exits.length) return <p className="lede-sm">No exits recorded yet. When the weekly run finds one, the company moves to the brass ring.</p>;
  return (
    <ul className="exits">
      {exits.map((c) => (
        <li key={c.name}>
          <span className="ex-name">{c.name}</span>
          <span className="ex-arrow" aria-hidden>to</span>
          <span className="ex-acq">{c.exit?.acquirer || "Undisclosed"}</span>
          <span className="ex-meta">
            {c.exit?.type === "ipo" ? "Listing" : "Acquisition"}
            {c.exit?.state === "announced" ? ", agreed and pending completion" : c.exit?.state ? `, ${c.exit.state}` : ""}, {month(c.exit?.date)}. {c.exit?.value && c.exit.value !== "Not disclosed" ? `${c.exit.value}. ` : "Terms not disclosed. "}
            {c.exit?.source && <a href={c.exit.source} target="_blank" rel="noreferrer">{domain(c.exit.source)}</a>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/* ---------- M&A: what the companies on the map are buying ---------- */

export function Deals({ companies }: { companies: Company[] }) {
  const buyers = companies
    .filter((c) => (c.acquisitions?.length ?? 0) > 0)
    .map((c) => ({ ...c, deals: [...c.acquisitions!].sort((x, y) => y.date.localeCompare(x.date)) }))
    .sort((x, y) => y.deals.length - x.deals.length || x.name.localeCompare(y.name));
  if (buyers.length === 0) return <p className="fine">No acquisitions by companies on the map are on record yet.</p>;
  const total = buyers.reduce((n, c) => n + c.deals.length, 0);
  const own = (c: (typeof buyers)[number]) => c.deals.filter((d) => d.core).length;
  const reading = (c: (typeof buyers)[number]) => {
    const k = own(c), n = c.deals.length;
    return `${k === 0 ? "none" : k === n ? "all" : count(k, "", "").trim().toLowerCase()} in its own market`;
  };
  return (
    <div className="edition deals">
      <p className="lede-sm">
        {`${count(buyers.length, "company", "companies")} on the map ${buyers.length === 1 ? "has" : "have"} made ${count(total, "acquisition", "acquisitions").toLowerCase()} on record. `}
        An acquisition is read as in the buyer&apos;s own market when the target sold into it, and as adjacent when it did not.
      </p>
      {buyers.map((c) => (
        <details className="month" key={c.name}>
          <summary className="month-head">
            <span className="dot" style={{ background: sectorVar(c.sector) }} aria-hidden />
            {c.name} <span>{count(c.deals.length, "acquisition", "acquisitions").toLowerCase()}, {reading(c)}</span>
          </summary>
          <ol className="changes">
            {c.deals.map((d) => (
              <li key={d.target}>
                <span className="kind">{d.core ? "Own market" : "Adjacent"}</span>
                <span className="ch-head">{d.target}</span>
                {d.what && <span className="ch-what">{d.what}</span>}
                <span className="ch-meta">
                  {month(d.date)}
                  {d.field && <> · {d.field}</>}
                  {" "}<a href={d.source} target="_blank" rel="noreferrer">{domain(d.source)}</a>
                </span>
              </li>
            ))}
          </ol>
        </details>
      ))}
    </div>
  );
}

/* ---------- Method ---------- */

export function Method({ data }: { data: ObservatoryData }) {
  const live = data.companies.filter((c) => c.status !== "exited");
  const pending = live.filter((c) => c.verifiedBy === "pending").length;
  return (
    <div className="method">
      <ol className="flow">
        <li>
          <h4>One interests file</h4>
          <p>A belief, the orbits, the signals worth trusting, how to score, and any companies to leave off. Swap the file and every step below re-orients.</p>
        </li>
        <li>
          <h4>Refresh, each week</h4>
          <p>Each tracked company is searched for a new round, an exit or a shutdown since it was last checked. Pending names get their first figures.</p>
        </li>
        <li>
          <h4>Source check</h4>
          <p>A change is applied only if the page it cites states the amount or the acquirer right next to the company&apos;s name. Anything else is held for a person{data.heldForReview ? `; ${data.heldForReview} are held now` : ""}.</p>
        </li>
        <li>
          <h4>Scout and radar</h4>
          <p>Web searches shaped by the interests file, plus up to twelve other sources (some need a free key), find new candidates and score them on its rubric. The strongest join the map with no figures, drawn hollow until the next refresh source-checks them; the rest wait in an inbox for a person.</p>
        </li>
        <li>
          <h4>Publish</h4>
          <p>The tracker and a dated edition are committed to the repository. This page reads them within the hour.</p>
        </li>
      </ol>
      <dl className="method-facts">
        <div><dt>Schedule</dt><dd>{data.method.schedule}</dd></div>
        {data.audit && (
          <div><dt>Figures matched to their source</dt><dd>{data.audit.passed} of {data.audit.checked}, {shortDate(data.audit.date)}{data.audit.unreadable ? ` (${data.audit.unreadable} source${data.audit.unreadable === 1 ? "" : "s"} couldn't be fetched)` : ""}</dd></div>
        )}
        {pending > 0 && <div><dt>Awaiting first check</dt><dd>{pending} of {live.length}</dd></div>}
        <div><dt>Lenses applied to new candidates</dt><dd>{data.thesis.lenses.join(", ")}</dd></div>
        <div><dt>Data published</dt><dd>{shortDate(data.generatedAt)}</dd></div>
      </dl>
    </div>
  );
}

export function Editions({ data }: { data: ObservatoryData }) {
  return (
    <ol className="editions">
      {months(data).map((m) => (
        <li key={m.key}>
          <span className="ed-no">{monthLong(m.key)}</span>
          <span className="ed-date">{count(m.checks, "weekly check", "weekly checks")}</span>
          <span className="ed-sum">
            {m.seed ? "Re-oriented to the current thesis; " : ""}
            {count(m.changes.length, "change", "changes").toLowerCase()}
            {m.report && <> · <a href={m.report}>Edition (PDF)</a></>}
          </span>
          {m.changes.length > 0 && (
            <span className="ed-heads">
              {m.changes.slice(0, 4).map((c) => c.headline).join(". ")}.
              {m.changes.length > 4 && ` And ${m.changes.length - 4} more.`}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}


/* The calls ledger: what was said, when, and what has happened since.
   Each card states how its date can be checked and what would make it wrong. */
function callDate(d: string): string {
  return d.length > 7 ? longDate(d) : monthLong(d);
}

export function Calls({ data }: { data: ObservatoryData }) {
  const calls = data.calls || [];
  if (!calls.length) return null;
  const label: Record<string, string> = { "open": "Open", "early support": "Early support", "played out": "Played out", "wrong": "Wrong" };
  return (
    <>
      <div className="calls">
        {calls.map((c) => (
          <article key={c.id} className={`call call-${c.status.replace(" ", "-")}`} style={{ ["--oc" as string]: sectorVar(c.sector) }}>
            <p className="call-top">
              <span className="call-status">{label[c.status] || c.status}</span>
              <span>{callDate(c.date)}</span>
            </p>
            <h3>{c.title}</h3>
            <p className="call-text">{c.call}</p>
            <div className="call-out">
              <p className="call-k">{c.outcome ? `What happened, ${callDate(c.outcome.date)}` : "What has happened"}</p>
              <p>
                {c.outcome ? c.outcome.text : "Nothing yet. This one is open."}
                {c.outcome?.source && <> <a href={c.outcome.source} target="_blank" rel="noreferrer">{domain(c.outcome.source)}</a></>}
              </p>
            </div>
            <p className="call-caveat">{c.caveat}</p>
            <p className="call-dated">{c.dated === "public record" ? "Dated by the public commit history." : "Dated by the author."}</p>
          </article>
        ))}
      </div>
      <p className="fine">A call is recorded when it is made and never edited afterwards; only its outcome is added. Wrong calls stay on the page.</p>
    </>
  );
}
