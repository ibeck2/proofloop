"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { toast } from "sonner";
import { UserPlus } from "lucide-react";
import { Button, Input, Badge } from "@/components/ui";
import { useClubOrganization } from "@/contexts/ClubOrganizationContext";
import type {
  OrganizationMemberPermissions,
  OrganizationMemberRole,
  OrganizationMemberRow,
} from "@/lib/types/organizationMember";

type ProfileRow = {
  id: string;
  full_name: string | null;
  display_name: string | null;
  email: string | null;
};

type InvitationRow = {
  id: string;
  email: string;
  role: string;
  created_at: string;
};

const DEFAULT_PERMISSIONS: OrganizationMemberPermissions = {
  can_edit_profile: false,
  can_manage_posts: true,
  can_manage_members: false,
  can_manage_applications: false,
  can_manage_finance: false,
};

const PERMISSION_LABELS: Array<{
  key: keyof OrganizationMemberPermissions;
  label: string;
}> = [
  { key: "can_edit_profile", label: "プロフィール編集" },
  { key: "can_manage_posts", label: "投稿管理" },
  { key: "can_manage_members", label: "メンバー管理" },
  { key: "can_manage_applications", label: "応募者管理" },
  { key: "can_manage_finance", label: "会計・財務の管理（会計担当）" },
];

function roleLabel(role: string): string {
  const r = role.toLowerCase();
  if (r === "owner") return "Owner（代表者）";
  if (r === "admin") return "Admin（一般管理者）";
  // claim を「限定」で承認された代表。035 で DB の check 制約が 'member' を
  // 許すようになり、この画面に実際に並ぶようになった。
  if (r === "member") return "Member（限定）";
  return role;
}

function permissionLabel(
  key: keyof OrganizationMemberPermissions,
  enabled: boolean
): string {
  const base = PERMISSION_LABELS.find((p) => p.key === key)?.label ?? key;
  return `${enabled ? "ON" : "OFF"}: ${base}`;
}

/**
 * 役職の色分け：新しい色相は足さず、components/home/OrganizationField.tsx と同じ
 * 「紺の階調」を再利用する（owner=最も濃い、admin=一段階薄い）。ドット＋テキストで表し、
 * 背景色は塗らない（seal/ink の6色制約はUIの塗り面のみが対象のため、この階調はデータ表現として許容）。
 */
const ROLE_TONES: Record<string, string> = {
  owner: "#002B5C",
  admin: "#33587F",
};

function RoleTag({ role }: { role: string }) {
  const tone = ROLE_TONES[role.toLowerCase()] ?? "#7391AF";
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-bold text-graphite">
      <span
        aria-hidden="true"
        className="inline-block h-2 w-2 shrink-0 rounded-full"
        style={{ backgroundColor: tone }}
      />
      {roleLabel(role)}
    </span>
  );
}

export default function ClubMembersSettingsPage() {
  const {
    loading: ctxLoading,
    activeOrgId: orgId,
    activeOrgName: orgName,
    activeRole,
    hasNoMemberships,
    isReady,
  } = useClubOrganization();

  const [members, setMembers] = useState<OrganizationMemberRow[]>([]);
  const [profilesByUserId, setProfilesByUserId] = useState<
    Record<string, ProfileRow>
  >({});
  const [invitations, setInvitations] = useState<InvitationRow[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<OrganizationMemberRole>("admin");
  const [invitePermissions, setInvitePermissions] =
    useState<OrganizationMemberPermissions>(DEFAULT_PERMISSIONS);
  const [inviteSubmitting, setInviteSubmitting] = useState(false);
  const [cancelingId, setCancelingId] = useState<string | null>(null);
  const [editingMember, setEditingMember] = useState<OrganizationMemberRow | null>(
    null
  );
  const [editRole, setEditRole] = useState<OrganizationMemberRole | "member">("admin");
  const [editTitle, setEditTitle] = useState("");
  const [editPermissions, setEditPermissions] =
    useState<OrganizationMemberPermissions>(DEFAULT_PERMISSIONS);
  const [editSubmitting, setEditSubmitting] = useState(false);

  const isOwner = activeRole === "owner";
  const canManage = isOwner || activeRole === "admin";

  const loadLists = useCallback(async () => {
    if (!orgId) return;
    setListLoading(true);
    try {
      const { data: memData, error: memErr } = await supabase
        .from("organization_members")
        .select(
          "id, user_id, role, title, can_edit_profile, can_manage_posts, can_manage_members, can_manage_applications, can_manage_finance"
        )
        .eq("organization_id", orgId)
        .order("role", { ascending: true });

      if (memErr) {
        console.error(memErr);
        toast.error("メンバー一覧の取得に失敗しました");
        setMembers([]);
        setProfilesByUserId({});
      } else {
        const list = ((memData ?? []) as Array<
          Partial<OrganizationMemberRow> & { id: string; user_id: string; role: string }
        >).map((m) => ({
          id: m.id,
          user_id: m.user_id,
          role: m.role,
          title: m.title ?? null,
          can_edit_profile: m.can_edit_profile ?? DEFAULT_PERMISSIONS.can_edit_profile,
          can_manage_posts: m.can_manage_posts ?? DEFAULT_PERMISSIONS.can_manage_posts,
          can_manage_members: m.can_manage_members ?? DEFAULT_PERMISSIONS.can_manage_members,
          can_manage_applications:
            m.role === "owner" || m.can_manage_applications === true,
          can_manage_finance:
            m.can_manage_finance ?? DEFAULT_PERMISSIONS.can_manage_finance,
        }));
        setMembers(list);
        const ids = list.map((m) => m.user_id).filter(Boolean);
        if (ids.length === 0) {
          setProfilesByUserId({});
        } else {
          const { data: profData, error: profErr } = await supabase
            .from("profiles")
            .select("id, full_name, display_name, email")
            .in("id", ids);
          if (profErr) {
            console.error(profErr);
            toast.error("プロフィールの取得に失敗しました");
            setProfilesByUserId({});
          } else {
            const map: Record<string, ProfileRow> = {};
            for (const p of (profData ?? []) as ProfileRow[]) {
              map[p.id] = p;
            }
            setProfilesByUserId(map);
          }
        }
      }

      const { data: invData, error: invErr } = await supabase
        .from("organization_invitations")
        .select("id, email, role, created_at")
        .eq("organization_id", orgId)
        .order("created_at", { ascending: false });

      if (invErr) {
        console.error(invErr);
        toast.error("招待一覧の取得に失敗しました");
        setInvitations([]);
      } else {
        setInvitations((invData ?? []) as InvitationRow[]);
      }
    } finally {
      setListLoading(false);
    }
  }, [orgId]);

  useEffect(() => {
    if (!orgId || !canManage) return;
    loadLists();
  }, [orgId, canManage, loadLists]);

  const displayNameForUser = (userId: string) => {
    const p = profilesByUserId[userId];
    const name =
      p?.full_name?.trim() ||
      p?.display_name?.trim() ||
      p?.email?.trim() ||
      null;
    return name || "（氏名未設定）";
  };

  const openEditModal = (member: OrganizationMemberRow) => {
    setEditingMember(member);
    setEditRole(member.role === "owner" || member.role === "member" ? member.role : "admin");
    setEditTitle(member.title ?? "");
    setEditPermissions({
      can_edit_profile: member.can_edit_profile,
      can_manage_posts: member.can_manage_posts,
      can_manage_members: member.can_manage_members,
      can_manage_applications: member.can_manage_applications,
      can_manage_finance: member.can_manage_finance,
    });
  };

  const handleSaveMemberPermissions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    setEditSubmitting(true);
    try {
      const trimmedTitle = editTitle.trim() || null;
      const changes = {
        role: editRole,
        title: trimmedTitle,
        ...editPermissions,
        can_manage_applications: editRole === "owner" || editPermissions.can_manage_applications,
      };
      const { data: saved, error } = await supabase
        .from("organization_members")
        .update(changes)
        .eq("id", editingMember.id)
        .eq("organization_id", orgId)
        .select("id")
        .maybeSingle();
      if (error || !saved) {
        toast.error("権限を更新できませんでした。メンバーとご自身の権限をご確認ください。");
        return;
      }
      setMembers((prev) =>
        prev.map((m) =>
          m.id === editingMember.id
            ? { ...m, ...changes }
            : m
        )
      );
      toast.success("メンバー権限を更新しました");
      setEditingMember(null);
    } finally {
      setEditSubmitting(false);
    }
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = inviteEmail.trim();
    if (!email) {
      toast.error("メールアドレスを入力してください");
      return;
    }
    if (!orgId || !orgName) return;

    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token) {
      toast.error("ログインセッションが無効です");
      return;
    }

    const { data: prof } = await supabase
      .from("profiles")
      .select("full_name, display_name")
      .eq("id", session.user.id)
      .maybeSingle();

    const inviterName =
      (prof as { full_name?: string | null; display_name?: string | null } | null)
        ?.full_name?.trim() ||
      (prof as { full_name?: string | null; display_name?: string | null } | null)
        ?.display_name?.trim() ||
      session.user.email?.split("@")[0] ||
      "";

    setInviteSubmitting(true);
    try {
      const res = await fetch("/api/emails/invite", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          organization_id: orgId,
          email,
          role: inviteRole,
          ...invitePermissions,
          inviterName,
          organizationName: orgName,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!res.ok) {
        toast.error(json.error || "招待の送信に失敗しました");
        return;
      }
      toast.success("招待メールを送信しました");
      setModalOpen(false);
      setInviteEmail("");
      setInviteRole("admin");
      setInvitePermissions(DEFAULT_PERMISSIONS);
      await loadLists();
    } catch {
      toast.error("招待の送信に失敗しました");
    } finally {
      setInviteSubmitting(false);
    }
  };

  const handleCancelInvite = async (id: string) => {
    setCancelingId(id);
    try {
      const { error } = await supabase
        .from("organization_invitations")
        .delete()
        .eq("id", id);
      if (error) {
        toast.error(error.message || "キャンセルに失敗しました");
        return;
      }
      toast.success("招待を取り消しました");
      await loadLists();
    } finally {
      setCancelingId(null);
    }
  };

  if (ctxLoading) {
    return (
      <div className="p-6 lg:p-10 flex items-center justify-center min-h-[200px]">
        <p className="text-graphite/70">読み込み中...</p>
      </div>
    );
  }

  if (hasNoMemberships || !isReady || !orgId) {
    return (
      <div className="p-6 lg:p-10">
        <div className="rounded-lg border border-rule border-l-4 border-l-ink bg-mist p-6 text-center">
          <p className="text-ink font-bold">
            管理できる団体がありません
          </p>
        </div>
      </div>
    );
  }

  if (!canManage) {
    return (
      <div className="p-6 lg:p-10 max-w-3xl mx-auto w-full">
        <h1 className="font-mincho text-ink text-2xl font-bold tracking-tight">
          メンバー管理
        </h1>
        <p className="mt-4 text-graphite">
          メンバー管理は代表者（Owner）または一般管理者（Admin）のみが利用できます。
        </p>
      </div>
    );
  }

  return (
    <div className="p-6 lg:p-10 max-w-3xl mx-auto w-full">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
        <div>
          <h1 className="font-mincho text-ink text-2xl font-bold tracking-tight">
            メンバー管理
          </h1>
          {orgName && (
            <p className="text-graphite text-sm mt-1">
              {orgName}
            </p>
          )}
        </div>
        <Button
          type="button"
          variant="primary"
          className="shrink-0 inline-flex items-center gap-2"
          onClick={() => {
            setInviteRole("admin");
            setInvitePermissions(DEFAULT_PERMISSIONS);
            setModalOpen(true);
          }}
        >
          <UserPlus className="w-4 h-4" aria-hidden="true" />
          メンバーを招待
        </Button>
      </div>

      <section className="mb-10">
        <h2 className="text-lg font-bold text-ink mb-3">
          現在のメンバー
        </h2>
        <div className="bg-paper border border-rule rounded-lg overflow-hidden">
          {listLoading ? (
            <p className="p-4 text-graphite/70 text-sm">読み込み中...</p>
          ) : members.length === 0 ? (
            <p className="p-4 text-graphite/70 text-sm">メンバーがいません</p>
          ) : (
            <ul className="divide-y divide-rule">
              {members.map((m) => (
                <li
                  key={m.id}
                  className="px-4 py-3 flex flex-col gap-2"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <span className="font-medium text-ink">
                      {displayNameForUser(m.user_id)}
                      {m.title && (
                        <span className="ml-1.5 text-xs font-normal text-graphite/70">
                          （{m.title}）
                        </span>
                      )}
                    </span>
                    <RoleTag role={m.role} />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(
                      Object.keys(DEFAULT_PERMISSIONS) as Array<
                        keyof OrganizationMemberPermissions
                      >
                    ).map((key) => (
                      <Badge
                        key={`${m.id}-${key}`}
                        variant={m[key] ? "primary" : "default"}
                      >
                        {permissionLabel(key, m[key])}
                      </Badge>
                    ))}
                  </div>
                  <div className="flex justify-end">
                    {isOwner || !m.can_manage_applications ? (
                      <Button
                        type="button"
                        variant="outlineMuted"
                        size="sm"
                        onClick={() => openEditModal(m)}
                      >
                        権限を編集
                      </Button>
                    ) : (
                      <span className="text-xs text-graphite/70">代表者のみ編集できます</span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="mb-10">
        <h2 className="text-lg font-bold text-ink mb-3">
          招待中
        </h2>
        <div className="bg-paper border border-rule rounded-lg overflow-hidden">
          {listLoading ? (
            <p className="p-4 text-graphite/70 text-sm">読み込み中...</p>
          ) : invitations.length === 0 ? (
            <p className="p-4 text-graphite/70 text-sm">招待中のメンバーはいません</p>
          ) : (
            <ul className="divide-y divide-rule">
              {invitations.map((inv) => (
                <li
                  key={inv.id}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div>
                    <p className="font-medium text-ink">
                      {inv.email}
                    </p>
                    <RoleTag role={inv.role} />
                  </div>
                  <Button
                    type="button"
                    variant="outlineMuted"
                    className="shrink-0"
                    disabled={cancelingId === inv.id}
                    onClick={() => handleCancelInvite(inv.id)}
                  >
                    {cancelingId === inv.id ? "処理中..." : "キャンセル"}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
          role="presentation"
          onClick={() => !inviteSubmitting && setModalOpen(false)}
        >
          <div
            className="bg-paper rounded-lg shadow-xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-6 border border-rule"
            role="dialog"
            aria-modal="true"
            aria-labelledby="invite-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h2
              id="invite-modal-title"
              className="text-lg font-bold text-ink mb-4"
            >
              メンバーを招待
            </h2>
            <form onSubmit={handleSendInvite} className="space-y-4">
              <p className="rounded-md border border-rule border-l-4 border-l-ink bg-mist px-3 py-2 text-sm text-ink">
                ※招待する相手が、すでにProofLoopにアカウント登録（サインアップ）していることを確認してください。
              </p>
              <div>
                <label
                  htmlFor="invite-email"
                  className="block text-sm font-bold text-ink mb-1"
                >
                  メールアドレス <span className="text-seal">*</span>
                </label>
                <Input
                  id="invite-email"
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="example@univ.ac.jp"
                  className="w-full"
                />
              </div>
              <div>
                <label
                  htmlFor="invite-role"
                  className="block text-sm font-bold text-ink mb-1"
                >
                  権限
                </label>
                <select
                  id="invite-role"
                  value={inviteRole}
                  onChange={(e) =>
                    setInviteRole(e.target.value as OrganizationMemberRole)
                  }
                  className="w-full border border-rule rounded-md px-3 py-2 bg-paper text-graphite"
                >
                  <option value="admin">Admin（一般管理者）</option>
                  <option value="owner" disabled={activeRole !== "owner"}>
                    Owner（代表者）— 代表者のみ
                  </option>
                </select>
                <p className="text-xs text-graphite/70 mt-2 leading-relaxed">
                  代表者は応募者情報とメッセージを確認できます。一般管理者が確認するには、
                  代表者が「応募者管理」を有効にしてください。
                </p>
                {activeRole !== "owner" && (
                  <p className="text-xs text-ink font-bold mt-2">
                    代表者と応募担当者の招待は代表者のみが行えます。
                  </p>
                )}
              </div>
              <div>
                <p className="block text-sm font-bold text-ink mb-1">
                  付与する詳細権限
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {PERMISSION_LABELS.map((perm) => (
                    <label
                      key={perm.key}
                      className="inline-flex items-center gap-2 rounded border border-rule px-3 py-2 text-sm text-graphite"
                    >
                      <input
                        type="checkbox"
                        disabled={perm.key === "can_manage_applications" && (!isOwner || inviteRole === "owner")}
                        checked={(perm.key === "can_manage_applications" && inviteRole === "owner") || invitePermissions[perm.key]}
                        onChange={(e) =>
                          setInvitePermissions((prev) => ({
                            ...prev,
                            [perm.key]: e.target.checked,
                          }))
                        }
                      />
                      {perm.label}
                    </label>
                  ))}
                </div>
              </div>
              <div className="flex gap-2 justify-end pt-2">
                <Button
                  type="button"
                  variant="outlineMuted"
                  disabled={inviteSubmitting}
                  onClick={() => setModalOpen(false)}
                >
                  閉じる
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={inviteSubmitting}
                >
                  {inviteSubmitting ? "送信中..." : "招待を送信"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editingMember && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
          role="presentation"
          onClick={() => !editSubmitting && setEditingMember(null)}
        >
          <div
            className="bg-paper rounded-lg shadow-xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-6 border border-rule"
            role="dialog"
            aria-modal="true"
            aria-labelledby="member-edit-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h2
              id="member-edit-modal-title"
              className="text-lg font-bold text-ink mb-4"
            >
              権限を編集
            </h2>
            <p className="text-sm text-graphite mb-3">
              {displayNameForUser(editingMember.user_id)}
            </p>
            <form onSubmit={handleSaveMemberPermissions} className="space-y-4">
              <div>
                <label className="block text-sm font-bold text-ink mb-1">
                  権限
                </label>
                <select
                  value={editRole}
                  onChange={(e) => {
                    setEditRole(e.target.value as OrganizationMemberRole | "member");
                    if (editRole === "owner") {
                      setEditPermissions((prev) => ({ ...prev, can_manage_applications: false }));
                    }
                  }}
                  className="w-full border border-rule rounded-md px-3 py-2 bg-paper text-graphite"
                >
                  {editingMember.role === "member" && <option value="member">Member（限定）</option>}
                  <option value="admin">Admin（一般管理者）</option>
                  <option value="owner" disabled={!isOwner}>
                    Owner（代表者）— 代表者のみ
                  </option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="edit-title"
                  className="block text-sm font-bold text-ink mb-1"
                >
                  役職
                </label>
                <Input
                  id="edit-title"
                  list="member-title-suggestions"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  placeholder="例：キャプテン、会計担当、新歓隊長"
                  className="w-full"
                />
                <datalist id="member-title-suggestions">
                  {Array.from(
                    new Set(
                      members
                        .map((mem) => mem.title?.trim())
                        .filter((t): t is string => Boolean(t))
                    )
                  ).map((t) => (
                    <option key={t} value={t} />
                  ))}
                </datalist>
                <p className="mt-1 text-xs text-graphite/70">
                  権限（Admin/Owner）とは別に、団体内での呼び名を自由に記録できます。
                </p>
              </div>
              <div>
                <p className="block text-sm font-bold text-ink mb-1">
                  詳細権限
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {PERMISSION_LABELS.map((perm) => (
                    <label
                      key={`edit-${perm.key}`}
                      className="inline-flex items-center gap-2 rounded border border-rule px-3 py-2 text-sm text-graphite"
                    >
                      <input
                        type="checkbox"
                        disabled={perm.key === "can_manage_applications" && (!isOwner || editRole === "owner")}
                        checked={(perm.key === "can_manage_applications" && editRole === "owner") || editPermissions[perm.key]}
                        onChange={(e) =>
                          setEditPermissions((prev) => ({
                            ...prev,
                            [perm.key]: e.target.checked,
                          }))
                        }
                      />
                      {perm.label}
                    </label>
                  ))}
                </div>
              </div>
              <div className="flex gap-2 justify-end pt-2">
                <Button
                  type="button"
                  variant="outlineMuted"
                  disabled={editSubmitting}
                  onClick={() => setEditingMember(null)}
                >
                  閉じる
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={editSubmitting}
                >
                  {editSubmitting ? "保存中..." : "保存"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
