import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import RequestMemo from "@/components/RequestMemo";
import ThemeSwitch from "@/components/ThemeSwitch";
import { getObservatory } from "@/lib/data";
import { domain, longDate, month, monthLong, raisedLabel, sectorStyles, sectorVar, STATUS_LABEL } from "@/lib/format";
import { slug } from "@/lib/slug";

export const revalidate = 3600;

type Props = { params: Promise<{ slug: string }> };

async function load(s: string) {
  const { data } = await getObservatory();
  const company = data.companies.find((c) => slug(c.name) === s);
  return { data, company };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug: s } = await params;
  const { company } = await load(s);
  if (!company) return { title: "Not on the map" };
  const title = `${company.name} on The Observatory`;
  return {
    title, description: company.description,
    alternates: { canonical: `/company/${s}` },
    openGraph: { title, description: company.description, url: `/company/${s}`, type: "article" },
  };
}

const MOAT: Record<string, string> = {
  "regulatory or approval": "Regulatory or approval", data: "Data", workflow: "Workflow", network: "Network", none: "None named",
};

export default async function CompanyPage({ params }: Props) {
  const { slug: s } = await params;
  const { data, company: c } = await load(s);
  if (!c) notFound();
  const sector = data.thesis.sectors.find((x) => x.id === c.sector);
  const memo = data.memos?.[s];
  const written = data.writtenMemos?.[s];
  const record = (data.history || []).filter((h) => h.company === c.name).sort((a, b) => (b.edition || "").localeCompare(a.edition || ""));
  const peers = data.companies.filter((x) => x.sector === c.sector && x.name !== c.name && x.status !== "exited")
    .sort((a, b) => (b.raisedUsdM || 0) - (a.raisedUsdM || 0)).slice(0, 6);
  const exited = c.status === "exited";
  // Each fact once: when the note already gives the round, the strip leaves it out; its source is in the list below.
  const roundInNote = !exited && !!c.note && !!c.lastRound?.amount && c.note.includes(c.lastRound.amount);
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: sectorStyles(data.thesis.sectors) }} />
      <header className="topbar">
        <div className="wrap topbar-in">
          <Link className="wordmark" href="/">The Observatory</Link>
          <nav aria-label="Sections">
            <Link href="/"><span aria-hidden>&larr;</span> The map</Link>
            <Link href="/#companies">Every company</Link>
            <Link href="/#calls">Calls</Link>
          </nav>
          <ThemeSwitch />
        </div>
      </header>
      <main className="cpage" style={{ ["--oc" as string]: exited ? "var(--brass)" : sectorVar(c.sector) }}>
        <div className="wrap">
          <p className="cp-kicker">
            <span className="cp-orbit"><span className="dot" style={{ background: "var(--oc)" }} aria-hidden />{sector?.name || c.sector}</span>
            {c.geo && <span>{c.geo}</span>}
            {c.founded && <span>Founded {c.founded}</span>}
          </p>
          <h1>{c.name}</h1>
          <p className="belief">{c.description}</p>

          <dl className="cp-facts">
            <div><dt>Stage</dt><dd>{exited ? (c.exit?.state === "announced" ? "Being acquired" : "Acquired") : c.stage || "Not yet checked"}</dd></div>
            <div><dt>Raised</dt><dd>{c.raised ? raisedLabel(c) : "Undisclosed"}</dd></div>
            {!roundInNote && (
            <div>
              <dt>{exited ? "Exit" : "Last round"}</dt>
              <dd>
                {exited && c.exit ? (
                  <>To {c.exit.acquirer}, {month(c.exit.date)} {c.exit.source && <a href={c.exit.source} target="_blank" rel="noreferrer">{domain(c.exit.source)}</a>}</>
                ) : c.lastRound?.amount ? (
                  <>{c.lastRound.amount} {c.lastRound.round}, {month(c.lastRound.date)}{c.lastRound.valuation ? ` at ${c.lastRound.valuation}` : ""} {c.lastRound.source && <a href={c.lastRound.source} target="_blank" rel="noreferrer">{domain(c.lastRound.source)}</a>}</>
                ) : "None on record"}
              </dd>
            </div>
            )}
            <div><dt>Last checked</dt><dd>{c.verifiedBy === "pending" ? "Pending its first check" : longDate(c.lastVerified)}</dd></div>
          </dl>

          <div className="cp-grid">
            <section className="cp-main">
              <h2>On the record</h2>
              {c.note && <p className="cp-note">{c.note}</p>}
              {c.investors?.length > 0 && !c.investors.every((i) => (c.note || "").includes(i)) && <p><span className="lbl">Investors</span> {c.investors.join(", ")}</p>}
              {c.status !== "tracking" && !exited && <p><span className="lbl">Status</span> {STATUS_LABEL[c.status]}</p>}
              {(c.acquisitions?.length ?? 0) > 0 && (
                <>
                  <h3>What it has bought</h3>
                  <ol className="changes">
                    {[...c.acquisitions!].sort((a, b) => b.date.localeCompare(a.date)).map((d) => (
                      <li key={d.target}>
                        <span className="kind">{d.core ? "Own market" : "Adjacent"}</span>
                        <span className="ch-head">{d.target}</span>
                        {d.what && <span className="ch-what">{d.what}</span>}
                        <span className="ch-meta">{month(d.date)} <a href={d.source} target="_blank" rel="noreferrer">{domain(d.source)}</a></span>
                      </li>
                    ))}
                  </ol>
                </>
              )}
              {record.length > 0 && (
                <>
                  <h3>Changes recorded here</h3>
                  <ol className="changes">
                    {record.map((h, i) => (
                      <li key={i}>
                        <span className="kind">{h.kind === "added" ? "Joined" : h.kind === "round" ? "Round" : h.kind === "exit" ? "Exit" : "Note"}</span>
                        <span className="ch-head">{h.headline}</span>
                        <span className="ch-meta">{h.edition ? longDate(h.edition) : month(h.date)} {h.source && <a href={h.source} target="_blank" rel="noreferrer">{domain(h.source)}</a>}</span>
                      </li>
                    ))}
                  </ol>
                </>
              )}
              <h3>Sources</h3>
              <ul className="cp-sources">
                {c.website && <li><a href={c.website} target="_blank" rel="noreferrer">{domain(c.website)}</a> <span>company site</span></li>}
                {(c.sources || []).filter((u) => !c.website || domain(u) !== domain(c.website)).map((u) => <li key={u}><a href={u} target="_blank" rel="noreferrer">{domain(u)}</a></li>)}
              </ul>
            </section>

            <aside className="cp-memo">
              <h2>Memo</h2>
              {written ? (
                <p className="cp-written"><strong>A written memo exists</strong> ({written.title.toLowerCase()}, {monthLong(written.date)}). It is shared on request.</p>
              ) : (
                <p className="cp-written">No written memo yet. Ask for one and it goes on the list.</p>
              )}
              <RequestMemo company={c.name} email={data.contact?.email} linkedin={data.contact?.linkedin} has={!!written} />
              {memo && (
                <div className="mini">
                  <p className="mini-k">Mini-memo, {longDate(memo.date)}</p>
                  <p className="mini-by">Written by the agent from the public record above, and not yet by a person. The facts are the record&apos;s; the questions and what has to be true are its reading.</p>
                  <h4>The permission</h4>
                  <p>{memo.permission}</p>
                  <h4>Why it is on the map</h4>
                  <p>{memo.fit}</p>
                  {memo.moat && <p className="mini-moat"><span className="lbl">Moat</span> {MOAT[memo.moat] || memo.moat}</p>}
                  {memo.mustBeTrue?.length > 0 && (<><h4>What has to be true</h4><ul>{memo.mustBeTrue.map((x) => <li key={x}>{x}</li>)}</ul></>)}
                  {memo.questions?.length > 0 && (<><h4>Open questions</h4><ul>{memo.questions.map((x) => <li key={x}>{x}</li>)}</ul></>)}
                  {memo.acquirers && (<><h4>Who might buy it</h4><p>{memo.acquirers}</p></>)}
                </div>
              )}
            </aside>
          </div>

          {peers.length > 0 && (
            <p className="cp-peers">
              <span className="lbl">Also in {sector?.short || "this orbit"}</span>{" "}
              {peers.map((p, i) => <span key={p.name}>{i > 0 && ", "}<Link href={`/company/${slug(p.name)}`}>{p.name}</Link></span>)}
            </p>
          )}
          <p className="fine">Figures are public reports, linked at source; nothing here is investment advice.</p>
        </div>
      </main>
    </>
  );
}
