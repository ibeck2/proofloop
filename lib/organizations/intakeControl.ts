import type { SupabaseClient } from "@supabase/supabase-js";

export type IntakeView = {
  status: string;
  detail: string;
  /** 次の操作で設定する値。null の場合は閲覧のみ。 */
  next: boolean | null;
};

export const intakeReadError =
  "受付状況を確認できません。最新の状態を読み直してください。";

// 076 の設定値と、学生ページでリアルタイムに確認する受付可否を区別する。
// 設定がオンでも凍結・担当不在・承認取消時には受付中と表示しない。
export async function fetchIntakeView(
  client: SupabaseClient,
  orgId: string,
  owner: boolean,
): Promise<IntakeView> {
  const [settings, publicStatus] = await Promise.all([
    client
      .from("organizations")
      .select("applications_open, claim_status")
      .eq("id", orgId)
      .single(),
    client.rpc("club_accepts_applications", { p_org: orgId }),
  ]);
  const open = settings.data?.applications_open;
  const claimed = settings.data?.claim_status === "claimed";
  const accepting = publicStatus.data;

  if (
    settings.error ||
    publicStatus.error ||
    typeof open !== "boolean" ||
    typeof accepting !== "boolean" ||
    (accepting && (!open || !claimed))
  ) {
    throw new Error(intakeReadError);
  }

  if (!claimed) {
    return {
      status: "受付停止中",
      detail:
        settings.data?.claim_status === "frozen"
          ? "団体の管理が一時停止されています。運営にお問い合わせください。"
          : "受付開始には団体代表者の承認が必要です。",
      next: null,
    };
  }
  if (open && !accepting) {
    return {
      status: "受付保留中",
      detail:
        "受付設定はオンです。団体の承認状況と応募担当者のメール認証を確認してください。",
      next: owner ? false : null,
    };
  }
  return {
    status: accepting ? "受付中" : "受付停止中",
    detail: !owner
      ? "受付設定を変更できるのは代表者のみです。"
      : accepting
        ? "団体ページから応募できます。受付を停止しても、既存の応募者の選考は続けられます。"
        : "受付を開始すると、学生が団体ページから入会に応募できます。",
    next: owner ? !open : null,
  };
}

export async function setIntakeOpen(
  client: SupabaseClient,
  orgId: string,
  open: boolean,
): Promise<string | null> {
  const { data, error } = await client.rpc("set_club_applications_open", {
    p_org: orgId,
    p_open: open,
  });
  if (!error && data?.ok === true && data.applications_open === open)
    return null;
  if (!error && data?.error === "forbidden")
    return "受付設定を変更できるのは代表者のみです。";
  if (!error && data?.error === "unavailable") {
    return "変更できません。団体の承認状況と応募担当者のメール認証を確認してください。";
  }
  return "変更結果を確認できません。最新の状態を読み直してください。";
}
