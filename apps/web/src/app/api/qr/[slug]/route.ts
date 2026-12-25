import { getDb } from "@/server/db";
import { currentUserId } from "@/server/session";
import { campaignUrl, getCampaign, isAdmin, publicOrigin, qrPng, qrSvg } from "@/core/distribution";

/** Descarga del QR de una campaña (solo administradores). format = svg | png | png-transparent | svg-transparent */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const userId = await currentUserId();
  const db = await getDb();
  if (!userId || !(await isAdmin(db, userId))) return new Response("No encontrado", { status: 404 });
  const { slug } = await params;
  const c = await getCampaign(db, userId, slug).catch(() => null);
  if (!c) return new Response("No encontrado", { status: 404 });
  const url = campaignUrl(c);
  const format = new URL(req.url).searchParams.get("format") ?? "svg";
  const transparent = format.endsWith("-transparent");
  const tag = publicOrigin().production ? "" : "-STAGING";
  const headers = (type: string, ext: string) => ({
    "Content-Type": type,
    "Content-Disposition": `attachment; filename="dayflow-qr-${c.slug}${tag}${transparent ? "-transparente" : ""}.${ext}"`,
    "Cache-Control": "no-store",
  });
  if (format.startsWith("png")) return new Response(new Uint8Array(await qrPng(url, { transparent })), { headers: headers("image/png", "png") });
  return new Response(await qrSvg(url, { transparent }), { headers: headers("image/svg+xml", "svg") });
}
