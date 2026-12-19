import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { Resend } from "resend";
import { z } from "zod";
import { readBody, recent, verified } from "@/lib/email/notifyServer";
import { RESEND_FROM } from "@/lib/email/resendFrom";
import { revalidateOrganizationPage } from "@/lib/organizations/revalidatePage";
import { SITE_URL } from "@/lib/site-url";
import { createSupabaseWithBearer, getBearerToken } from "@/lib/supabaseRoute";

export const runtime = "nodejs";
const input = z.object({ requestId: z.string().uuid() }).strict();
const approved = z.object({ ok: z.literal(true), organization_id: z.string().uuid() });

function response(status: number, emailSent = false) {
  return Response.json(
    { ok: status === 200, emailSent },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

async function emailApplicant(db: SupabaseClient, requestId: string, orgId: string) {
  const { data: row, error } = await db
    .from("organization_admin_requests")
    .select("user_id,organization_id,status,updated_at")
    .eq("id", requestId)
    .eq("status", "approved")
    .eq("organization_id", orgId)
    .maybeSingle();
  if (
    error ||
    !row?.user_id ||
    row.status !== "approved" ||
    row.organization_id !== orgId ||
    !recent(row.updated_at)
  )
    return false;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!url || !key || !apiKey) return false;
  const admin = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  const { data: account, error: authError } = await admin.auth.admin.getUserById(row.user_id);
  if (authError || !verified(account.user) || account.user.id !== row.user_id) return false;
  const address = z.string().email().max(254).safeParse(account.user.email);
  const link = new URL("/mypage", SITE_URL);
  if (
    !address.success ||
    (link.protocol !== "https:" && !(link.protocol === "http:" && link.hostname === "localhost"))
  )
    return false;
  const { data, error: sendError } = await new Resend(apiKey).emails.send(
    {
      from: RESEND_FROM,
      to: address.data,
      subject: "【ProofLoop】団体管理者の申請が承認されました",
      text: `団体管理者の申請が承認されました。\nマイページから団体の管理画面を開き、受付設定をご確認ください。\n\n${link.href}\n\nこのメールは自動送信です。`,
    },
    { idempotencyKey: `proofloop/approve/${requestId}` },
  );
  return !sendError && !!data?.id;
}

export async function POST(request: Request) {
  try {
    const token = getBearerToken(request);
    if (!token || /[\s,]/.test(token)) return response(401);
    if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json")
      return response(415);
    const parsed = input.safeParse(await readBody(request));
    if (!parsed.success) return response(400);
    const requestId = parsed.data.requestId.toLowerCase();
    const db = createSupabaseWithBearer(token);
    const { data: auth, error: authError } = await db.auth.getUser(token);
    if (authError || !verified(auth.user)) return response(401);
    const { data: isAdmin, error: adminError } = await db.rpc("is_system_admin");
    if (adminError || isAdmin !== true) return response(403);
    // 運営本人の権限で一度だけ承認する。処理済みの申請は RPC 側でも拒否される。
    const { data, error } = await db.rpc("approve_admin_request", { target_request_id: requestId });
    const outcome = approved.safeParse(data);
    if (error || !outcome.success) return response(409);
    const orgId = outcome.data.organization_id;
    // ここからは承認確定済み。キャッシュ更新・通知の失敗を承認エラーにしない。
    try {
      revalidateOrganizationPage(orgId);
    } catch {
      console.warn("承認した団体のページは次回の自動更新で反映されます。");
    }
    return response(200, await emailApplicant(db, requestId, orgId).catch(() => false));
  } catch {
    return response(503);
  }
}
