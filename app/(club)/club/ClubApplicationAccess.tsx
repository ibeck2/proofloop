"use client";

import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useClubOrganization } from "@/contexts/ClubOrganizationContext";
import { supabase } from "@/lib/supabase";
import type { ApplicationWithProfile } from "@/lib/types/application";

type ApplicationRow = Omit<ApplicationWithProfile, "profiles">;
type SharedProfile = NonNullable<ApplicationWithProfile["profiles"]>;

/** 応募時に共有した項目だけを取得。問い合わせと手動追加には結合しない。 */
export async function attachApplicantProfiles(
  orgId: string,
  rows: ApplicationRow[],
): Promise<ApplicationWithProfile[]> {
  const profiles = new Map<string, SharedProfile>();
  if (rows.some((row) => row.user_id && !row.is_chat_only)) {
    const { data, error } = await supabase.rpc("club_applicant_profiles", { p_org: orgId });
    if (error) {
      toast.error("応募者のプロフィールを取得できませんでした。再読み込みしてください。");
    } else {
      for (const p of (data ?? []) as SharedProfile[]) profiles.set(p.id, p);
    }
  }
  return rows.map((row) => ({
    ...row,
    profiles: row.user_id && !row.is_chat_only ? profiles.get(row.user_id) ?? null : null,
  }));
}

/** 本人の応募履歴が、担当権限のないメンバーの団体画面に出るのを避ける。 */
export default function ClubApplicationAccess({ children }: { children: ReactNode }) {
  const { loading, activeOrgId, activeRole, memberships } = useClubOrganization();
  if (loading) return <p className="p-6 text-graphite">読み込み中…</p>;
  if (!activeOrgId) return children; // 各画面の未所属案内
  const membership = memberships.find((m) => m.organizationId === activeOrgId);
  // 切り替えた団体で、直前の応募一覧や詳細が一瞬でも表示されないよう再マウント。
  return (
    <PermissionCheck key={`${activeOrgId}:${membership?.membershipId}:${activeRole}`} orgId={activeOrgId}>
      {children}
    </PermissionCheck>
  );
}

function PermissionCheck({ orgId, children }: { orgId: string; children: ReactNode }) {
  const [access, setAccess] = useState<"pending" | "allowed" | "denied" | "error">("pending");

  useEffect(() => {
    let request = 0;
    const check = async () => {
      const id = ++request;
      const { data, error } = await supabase.rpc("can_view_org_applications", { p_org: orgId });
      if (request === id) setAccess(error ? "error" : data === true ? "allowed" : "denied");
    };
    void check();
    window.addEventListener("focus", check);
    return () => {
      request++;
      window.removeEventListener("focus", check);
    };
  }, [orgId]);

  if (access === "allowed") return children;
  if (access === "pending") return <p className="p-6 text-graphite">応募の閲覧権限を確認中…</p>;
  return (
    <p role="alert" className="m-6 rounded-lg border border-rule bg-mist p-5 text-sm text-ink">
      {access === "error"
        ? "権限を確認できませんでした。再読み込みしてください。"
        : "現在、この団体の応募情報は閲覧できません。応募を管理するには代表者または応募担当者の権限が必要です。"}
    </p>
  );
}
