import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { Resend } from "resend";
import { z } from "zod";
import { isChatMessagingEnabled } from "@/lib/chat/chatMessagesEnabled";
import { RESEND_FROM } from "@/lib/email/resendFrom";
import { SITE_URL } from "@/lib/site-url";
import { createSupabaseWithBearer, getBearerToken } from "@/lib/supabaseRoute";

type Kind = "apply" | "chat";
const applicationBody = z.object({ applicationId: z.string().uuid() }).strict();
const messageBody = z.object({ messageId: z.string().uuid() }).strict();

function result(status: number) {
  return Response.json({ ok: status === 200 }, { status, headers: { "Cache-Control": "no-store" } });
}

// Content-Length がない場合もID一件分の上限を適用する。
export async function readBody(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const bytes = new Uint8Array(1024);
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (size + value.byteLength > bytes.length) {
        await reader.cancel();
        return null;
      }
      bytes.set(value, size);
      size += value.byteLength;
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size)));
  } catch {
    return null;
  }
}

export function recent(createdAt: string) {
  const age = Date.now() - Date.parse(createdAt);
  return age >= -30_000 && age <= 5 * 60_000;
}

export function verified(user: User | null): user is User {
  return (
    !!user?.id &&
    !user.is_anonymous &&
    !user.deleted_at &&
    !!user.email_confirmed_at &&
    (!user.banned_until || Date.parse(user.banned_until) <= Date.now())
  );
}

// 申込・メッセージは本人の RLS で取得し、送信者と送信方向も確認する。
async function readEvent(db: SupabaseClient, kind: Kind, id: string, senderId: string) {
  let applicationId = id;
  let fromClub = false;
  if (kind === "chat") {
    const { data: msg, error } = await db
      .from("application_messages")
      .select("application_id,sender_id,is_from_club,created_at")
      .eq("id", id)
      .eq("sender_id", senderId)
      .maybeSingle();
    if (
      error ||
      !msg ||
      msg.sender_id !== senderId ||
      typeof msg.is_from_club !== "boolean" ||
      !recent(msg.created_at)
    )
      return null;
    applicationId = msg.application_id;
    fromClub = msg.is_from_club;
  }

  const { data: app, error } = await db
    .from("applications")
    .select("id,user_id,organization_id,status,source,is_chat_only,created_at")
    .eq("id", applicationId)
    .maybeSingle();
  if (error || !app?.user_id || !app.organization_id || (!fromClub && app.user_id !== senderId))
    return null;
  if (kind === "apply") {
    if (
      app.is_chat_only !== false ||
      app.source !== "ProofLoop" ||
      app.status !== "active" ||
      !recent(app.created_at)
    )
      return null;
  } else {
    const question = app.is_chat_only === true && app.source === "Message" && app.status === "chat";
    const entry =
      app.source === "ProofLoop" && ["active", "accepted", "rejected", "no_reply"].includes(app.status);
    if (!question && !entry) return null;
  }
  // 受付終了後も、承認が有効な団体とは既存のやり取りを継続できる。
  const check = kind === "apply" ? "club_accepts_applications" : "club_has_active_recipients";
  const { data: open, error: checkError } = await db.rpc(check, {
    p_org: app.organization_id,
  });
  if (checkError || open !== true) return null;
  return {
    fromClub,
    applicationId,
    orgId: String(app.organization_id),
    applicantId: String(app.user_id),
  };
}

type Event = NonNullable<Awaited<ReturnType<typeof readEvent>>>;

// 受信者の特定のみ管理権限で実施。プロフィールの自己申告メールは使用しない。
async function findRecipient(admin: SupabaseClient, event: Event, senderId: string) {
  const { data, error } = await admin
    .from("organization_members")
    .select("user_id,role,can_manage_applications")
    .eq("organization_id", event.orgId)
    .or("role.eq.owner,can_manage_applications.eq.true")
    .order("user_id");
  if (error || !data) return null;
  const staff = data.filter((m) => m.role === "owner" || m.can_manage_applications === true);
  if (event.fromClub && !staff.some((m) => m.user_id === senderId)) return null;

  // 宛先は一人。担当者が複数ならオーナーを優先し、同一イベントで順序を固定する。
  const candidates = event.fromClub
    ? [event.applicantId]
    : staff
        .sort((a, b) => Number(b.role === "owner") - Number(a.role === "owner"))
        .map((m) => m.user_id);
  for (const id of candidates) {
    if (!id || id === senderId) continue;
    const { data: account, error: accountError } = await admin.auth.admin.getUserById(id);
    if (accountError && accountError.status !== 404) return null;
    if (!verified(account?.user) || account.user.id !== id) continue;
    const address = z.string().email().max(254).safeParse(account.user.email);
    if (address.success) return address.data;
  }
  return null;
}

function mail(kind: Kind, event: Event, origin: string) {
  const path = kind === "apply" ? "/club/ats" : event.fromClub ? "/mypage/messages" : "/club/messages";
  const url = new URL(path, origin);
  if (!event.fromClub) url.searchParams.set("orgId", event.orgId);
  if (kind === "chat") url.searchParams.set("app", event.applicationId);
  const title = kind === "apply" ? "新しいエントリーが届きました" : "新しいメッセージが届きました";
  return {
    subject: `【ProofLoop】${title}`,
    text: `${title}。\nProofLoopにログインして内容をご確認ください。\n\n${url.href}\n\nこのメールは自動送信です。`,
  };
}

export async function sendNotification(request: Request, kind: Kind) {
  try {
    if (kind === "chat" && !isChatMessagingEnabled(process.env.NEXT_PUBLIC_CHAT_MESSAGES_ENABLED))
      return result(403);
    const token = getBearerToken(request);
    if (!token || /[\s,]/.test(token)) return result(401);
    if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json")
      return result(415);
    if (Number(request.headers.get("content-length")) > 1024) return result(413);
    const body = await readBody(request);
    const record = kind === "apply" ? applicationBody.safeParse(body) : messageBody.safeParse(body);
    if (!record.success) return result(400);
    const id = (
      "applicationId" in record.data ? record.data.applicationId : record.data.messageId
    ).toLowerCase();

    const site = new URL(SITE_URL);
    if (site.protocol !== "https:" && !(site.protocol === "http:" && site.hostname === "localhost"))
      return result(503);
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    const apiKey = process.env.RESEND_API_KEY?.trim();
    if (!url || !serviceKey || !apiKey) return result(503);
    const db = createSupabaseWithBearer(token);
    const { data, error } = await db.auth.getUser(token);
    if (error || !verified(data.user)) return result(401);
    const event = await readEvent(db, kind, id, data.user.id);
    if (!event) return result(403);
    const admin = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    const recipient = await findRecipient(admin, event, data.user.id);
    if (!recipient) return result(403);

    // 初回と同じ DB レコードに対する再試行は Resend でも同じキーにする。
    const sent = await new Resend(apiKey).emails.send(
      { from: RESEND_FROM, to: recipient, ...mail(kind, event, site.origin) },
      { idempotencyKey: `proofloop/${kind}/${id}` },
    );
    return result(!sent.error && sent.data?.id ? 200 : 502);
  } catch {
    // 受信者情報・事業者のエラー詳細は送信者に返さない。
    return result(503);
  }
}
