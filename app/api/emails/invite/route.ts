import { Resend } from "resend";
import { NextResponse } from "next/server";
import {
  createSupabaseWithBearer,
  getBearerToken,
} from "@/lib/supabaseRoute";
import { RESEND_FROM } from "@/lib/email/resendFrom";
import { mayGrant, mayUseInvitation } from "@/lib/clubInvitations";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function sanitizeSubjectPart(text: string): string {
  return text.replace(/[\r\n\u0000]/g, " ").trim().slice(0, 80) || "団体";
}

function buildInviteEmailHtml(
  inviterName: string,
  organizationName: string,
  inviteUrl: string
): string {
  const inviter = escapeHtml(inviterName || "団体管理者");
  const org = escapeHtml(organizationName || "団体");
  const safeUrl = escapeHtml(inviteUrl);

  return `
<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f1f5f9;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 4px 24px rgba(15,23,42,0.08);">
          <tr>
            <td style="padding:32px;">
              <p style="margin:0 0 16px;font-size:16px;line-height:1.7;color:#334155;">
                <strong style="color:#0f172a;">${inviter}</strong>さんからの招待です。以下のリンクをクリックして、チームに参加してください。
              </p>
              <p style="margin:0 0 24px;font-size:14px;line-height:1.7;color:#64748b;">
                （※アカウントをお持ちでない方は、リンク先の案内に従って新規登録をお願いします）
              </p>
              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 auto;">
                <tr>
                  <td style="border-radius:8px;background:#0f766e;">
                    <a href="${safeUrl}" style="display:inline-block;padding:12px 24px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;">参加する</a>
                  </td>
                </tr>
              </table>
              <p style="margin:24px 0 0;font-size:12px;line-height:1.6;color:#94a3b8;">
                団体: ${org} / ProofLoop
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`.trim();
}

const invitationFields =
  "id, email, token, role, invited_by, can_edit_profile, can_manage_posts, can_manage_members, can_manage_applications, can_manage_finance";

function failure(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

export async function POST(request: Request) {
  try {
    const bearer = getBearerToken(request);
    if (!bearer) return failure("ログインしてください。", 401);
    const supabase = createSupabaseWithBearer(bearer);
    const { data: { user }, error: userErr } = await supabase.auth.getUser(bearer);
    if (userErr || !user) return failure("もう一度ログインしてください。", 401);

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return failure("招待の入力内容をご確認ください。", 400);
    const b = body as Record<string, unknown>;
    const organizationId = typeof b.organization_id === "string" ? b.organization_id.trim() : "";
    const mode = b.mode ?? "create";
    if (!organizationId || !["create", "resend", "link"].some((value) => value === mode)) {
      return failure("団体または招待方法を確認してください。", 400);
    }

    const { data: membership, error: memErr } = await supabase
      .from("organization_members")
      .select("role, can_manage_members, can_manage_finance")
      .eq("organization_id", organizationId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (memErr || !membership) return failure("この団体の招待権限がありません。", 403);
    const actor = {
      id: user.id,
      role: membership.role,
      people: membership.role === "owner" || membership.role === "admin" || membership.can_manage_members === true,
      finance: membership.role === "owner" || membership.can_manage_finance === true,
    };
    if (!actor.people) return failure("この団体の招待権限がありません。", 403);

    const { data: org, error: orgErr } = await supabase
      .from("organizations")
      .select("name, is_approved")
      .eq("id", organizationId)
      .maybeSingle();
    if (orgErr || !org || org.is_approved !== true) return failure("招待可能な団体が見つかりません。", 403);

    // A retry is bound to the original record, including its recipient and permissions.
    let invitation;
    if (mode === "resend") {
      if (typeof b.invitation_id !== "string" || !b.invitation_id) {
        return failure("再送する招待を選んでください。", 400);
      }
      const { data, error } = await supabase.from("club_invitations")
        .select(invitationFields)
        .eq("organization_id", organizationId)
        .eq("id", b.invitation_id)
        .maybeSingle();
      if (error || !data) return failure("この招待は取り消し済みか、既に使用されています。", 409);
      if (!mayUseInvitation(actor, data)) return failure("この招待を再送できません。", 403);
      invitation = data;
    } else {
      const email = typeof b.email === "string" ? b.email.trim().toLowerCase() : "";
      if (email.length > 254 || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) {
        return failure("メールアドレスを1件入力してください。", 400);
      }
      if (email === user.email?.trim().toLowerCase()) return failure("ご自身は招待できません。", 400);
      const grant = {
        role: typeof b.role === "string" ? b.role.trim().toLowerCase() : "member",
        can_edit_profile: b.can_edit_profile === true,
        can_manage_posts: b.can_manage_posts === true,
        can_manage_members: b.can_manage_members === true,
        can_manage_applications: b.can_manage_applications === true,
        can_manage_finance: b.can_manage_finance === true,
      };
      if (!mayGrant(actor, grant)) return failure("この権限で招待することはできません。", 403);
      // The acceptance RPC matches the signed-in user's verified email.
      const { data, error } = await supabase.from("club_invitations")
        .insert({ organization_id: organizationId, invited_by: user.id, email, ...grant })
        .select(invitationFields)
        .single();
      if (error?.code === "23505") return failure("既に招待中です。招待一覧でURLをコピーするか、メールを再送してください。", 409);
      if (error?.code === "42501") return failure("招待する権限がありません。", 403);
      if (error || !data) return failure("招待を作成できませんでした。一覧を更新してください。", 400);
      invitation = data;
    }

    // Persisting and delivering are distinct outcomes. Never recreate a pending invite on mail failure.
    const saved = { ok: true, invitationId: invitation.id, sent: false };
    if (mode === "link") return NextResponse.json(saved);
    const apiKey = process.env.RESEND_API_KEY;
    if (apiKey) {
      try {
        const { data: profile } = await supabase.from("profiles")
          .select("full_name, display_name").eq("id", user.id).maybeSingle();
        const inviterName = profile?.full_name?.trim() || profile?.display_name?.trim() ||
          user.email?.split("@")[0] || "団体管理者";
        const name = org.name?.trim() || "団体";
        const origin = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || new URL(request.url).origin;
        const url = `${origin}/invite/${encodeURIComponent(invitation.token)}`;
        const resend = new Resend(apiKey);
        const { data, error } = await resend.emails.send({
          from: RESEND_FROM,
          to: invitation.email,
          subject: `【ProofLoop】${sanitizeSubjectPart(name)}からの招待`,
          html: buildInviteEmailHtml(inviterName, name, url),
        });
        if (!error && data?.id) return NextResponse.json({ ...saved, sent: true, id: data.id });
      } catch {
        // Keep the original link available for manual sharing or another delivery attempt.
      }
    }
    return NextResponse.json({ ...saved, warning: "メールを送信できませんでした。招待URLを共有するか、再送してください。" });
  } catch {
    return failure("処理結果を確認できませんでした。招待一覧を確認してください。", 500);
  }
}
