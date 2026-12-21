import { getEdition } from "@/lib/data";

/**
 * /editions/2026-12.pdf (or /editions/2026-12): the monthly edition, read from the
 * engine's data/reports/ so a new month appears without a redeploy.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ month: string }> }) {
  const { month: raw } = await params;
  const month = raw.replace(/\.pdf$/i, "");
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return new Response("Not found", { status: 404 });
  const pdf = await getEdition(month);
  if (!pdf) return new Response("That edition isn't published yet.", { status: 404 });
  return new Response(pdf, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="The Observatory - ${month}.pdf"`,
      "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
