/**
 * GET /api/cron/cert-daily-safrot — 📧 شهايد إيميل «سفروت» (`lib/safrot.ts`): نفس دورة «شهايد النهارده»
 * (`/api/cron/cert-daily`) على حسابه (`GDRIVE3_REFRESH_TOKEN`) وفي جدوله لوحده. دورة لوحدها عشان أي عطل فيها مايأثرش
 * على شهايد محمد ولا وقتها. درايف: قراية بس، والمتشارك معاه بس. الحماية: `CRON_SECRET` زي باقي الدورات.
 */
import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/voiceHealth";
import { getDriveAccessToken, driveListPage, driveDownloadPdf } from "@/lib/gdrive";
import { certDailyTick } from "@/lib/certDailyJob";
import { extractPdfText } from "@/lib/pdfText";
import { insertNewCerts, pendingCerts, saveParsedCert, cleanupCerts } from "@/lib/certDailyStore";
import { runCertPush } from "@/lib/certPushStore";
import { safrotConfigured, SAFROT_TABLE as T, SAFROT_SHARED_ONLY } from "@/lib/safrot";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const revalidate = 0;
export const maxDuration = 60;

const FIELDS = "nextPageToken,files(id,name,createdTime,owners(displayName,emailAddress),lastModifyingUser(displayName,emailAddress))";
/** أكبر شهادة بنقراها (الشهايد صفحة واحدة — أي حاجة أكبر غلط). */
const MAX_BYTES = 15 * 1024 * 1024;

export async function GET(req: Request) {
  if (!cronAuthorized(req.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!safrotConfigured()) return NextResponse.json({ skipped: "not_configured" });
  const token = await getDriveAccessToken("safrot");
  if (!token) return NextResponse.json({ error: "drive_unavailable" }, { status: 502 });

  try {
    const out = await certDailyTick({
      now: () => new Date(),
      listRange: async (fromIso, toIso, pageToken) => {
        const q = `mimeType='application/pdf' and trashed=false and ${SAFROT_SHARED_ONLY} and createdTime >= '${fromIso}'`
          + (toIso ? ` and createdTime < '${toIso}'` : "");
        const r = await driveListPage(q, token, { fields: FIELDS, orderBy: "createdTime", pageToken, timeoutMs: 20_000 });
        if (!r.ok) throw new Error("drive_failed");
        return { files: r.files, next: r.next };
      },
      insertNew: (rows) => insertNewCerts(rows, T),
      pending: (fromDay, limit) => pendingCerts(fromDay, limit, T),
      download: async (fileId) => {
        const buf = await driveDownloadPdf(fileId, token, { maxBytes: MAX_BYTES });
        return buf ? new Uint8Array(buf) : null;
      },
      extractText: extractPdfText,
      saveParsed: (fileId, fields, tries, done) => saveParsedCert(fileId, fields, tries, done, T),
      cleanup: (beforeDay) => cleanupCerts(beforeDay, T),
      budgetMs: 40_000,
      concurrency: 8,
    });
    const push = await runCertPush("safrot").catch((e) => ({ action: "error", error: String((e as Error)?.message ?? e) }));
    return NextResponse.json({ ...out, push }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (e) {
    // الجدول لسه ماتعملش (docs/sql/cert-safrot.sql) أو درايف/الداتابيز ماردّوش
    return NextResponse.json({ error: (e as Error)?.message || "error" }, { status: 500 });
  }
}
