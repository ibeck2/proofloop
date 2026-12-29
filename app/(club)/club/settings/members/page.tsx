"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { toast } from "sonner";
import { UserPlus } from "lucide-react";
import { Button, Input, Badge } from "@/components/ui";
import { useClubSync } from "@/lib/clubSync";
import {
  NO_MEMBER_PERMISSIONS as DEFAULT_PERMISSIONS,
  mayGrant, mayUseInvitation,
  type InviteActor,
} from "@/lib/clubInvitations";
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

type VersionedMember = OrganizationMemberRow & { pl_revision: number };

type InvitationRow = OrganizationMemberPermissions & {
  token: string;
  invited_by: string;
  id: string;
  email: string;
  role: string;
  created_at: string;
};

const PERMISSION_LABELS: Array<{
  key: keyof OrganizationMemberPermissions;
  label: string;
}> = [
  { key: "can_edit_profile", label: "プロフィール編集" },
  { key: "can_manage_posts", label: "投稿管理" },
  { key: "can_manage_members", label: "メンバー管理" },
  { key: "can_manage_applications", label: "応募者管理" },
  { key: "can_manage_finance", label: "会計の閲覧・編集・領収書・Excel出力" },
];

function roleLabel(role: string): string {
  const r = role.toLowerCase();
  if (r === "owner") return "Owner（代表者）";
  if (r === "admin") return "Admin（一般管理者）";
  if (r === "member") return "Member（一般部員）";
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
    activeRole, access, actorId,
    hasNoMemberships,
    isReady,
  } = useClubOrganization();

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

  if (!access || !actorId || !activeRole) return <p className="p-6">所属を確認中…</p>;
  if (!access.people) {
    return <ReadOnlyRoster key={`${actorId}:${orgId}`} actorId={actorId} orgId={orgId} orgName={orgName} />;
  }

  const actor = { id: actorId, role: activeRole, people: access.people, finance: access.finance };
  return <MemberList key={`${actor.id}:${orgId}:${activeRole}`} actor={actor} orgId={orgId} orgName={orgName ?? "団体"} />;
}

type RosterRow = Pick<OrganizationMemberRow, "user_id" | "role" | "title"> & { name: string };

function ReadOnlyRoster({ orgId, orgName, actorId }: {
  orgId: string; orgName: string | null; actorId: string;
}) {
  const [rows, setRows] = useState<RosterRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const request = useRef(0);
  const refresh = useCallback(async () => {
    const current = ++request.current;
    try {
      const result = await supabase.from("organization_members")
        .select("user_id, role, title").eq("organization_id", orgId).order("role").order("id");
      if (result.error) throw result.error;
      const members = result.data ?? [];
      const names = new Map<string, string>();
      if (members.length) {
        const profiles = await supabase.from("profiles")
          .select("id, full_name, display_name").in("id", members.map((m) => m.user_id));
        if (profiles.error) throw profiles.error;
        for (const p of profiles.data ?? []) {
          names.set(p.id, p.full_name?.trim() || p.display_name?.trim());
        }
      }
      if (current !== request.current) return;
      setRows(members.map((m) => ({ ...m, name: names.get(m.user_id) || "氏名未設定" })));
      setFailed(false);
    } catch {
      if (current === request.current) {
        setFailed(true);
        window.dispatchEvent(new Event("club-refresh-failed"));
      }
    }
  }, [orgId]);
  useEffect(() => {
    void refresh();
    return () => { request.current++; };
  }, [refresh]);
  useClubSync(orgId, "members", refresh);

  return (
    <div className="p-6 lg:p-10 max-w-3xl mx-auto w-full">
      <h1 className="font-mincho text-ink text-2xl font-bold">部員名簿</h1>
      <p className="mt-1 text-sm text-graphite">{orgName} {rows && `・${rows.length}名`}</p>
      {failed && (
        <div role="alert" className="mt-4 text-seal">
          名簿を更新できませんでした。
          <button className="underline" onClick={() => void refresh()}>再読み込み</button>
        </div>
      )}
      {!failed && !rows && <p className="mt-4">読み込み中…</p>}
      <ul className="mt-6 divide-y divide-rule rounded-lg border border-rule">
        {rows?.map((m) => (
          <li key={m.user_id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
            <span>{m.name}{actorId === m.user_id && "（自分）"}{m.title && ` ／ ${m.title}`}</span>
            <RoleTag role={m.role} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function MemberList({ actor, orgId, orgName }: { actor: InviteActor; orgId: string; orgName: string }) {
  const [members, setMembers] = useState<VersionedMember[]>([]);
  const [profilesByUserId, setProfilesByUserId] = useState<
    Record<string, ProfileRow>
  >({});
  const [invitations, setInvitations] = useState<InvitationRow[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<OrganizationMemberRole>("member");
  const [invitePermissions, setInvitePermissions] =
    useState<OrganizationMemberPermissions>(DEFAULT_PERMISSIONS);
  const [inviteSubmitting, setInviteSubmitting] = useState(false);
  const [editingMember, setEditingMember] = useState<VersionedMember | null>(
    null
  );
  const [editRole, setEditRole] = useState<OrganizationMemberRole>("member");
  const [editTitle, setEditTitle] = useState("");
  const [editPermissions, setEditPermissions] =
    useState<OrganizationMemberPermissions>(DEFAULT_PERMISSIONS);
  const [editSubmitting, setEditSubmitting] = useState(false);

  const [pendingId, setPendingId] = useState<string | null>(null);
  const [sharingId, setSharingId] = useState<string | null>(null);
  const [listError, setListError] = useState(false);
  const request = useRef(0);
  const posting = useRef(false);
  const isOwner = actor.role === "owner";
  const isDelegated = actor.role === "member";
  const isSelf = (m: VersionedMember) => m.user_id === actor.id;
  const canEdit = (m: VersionedMember) =>
    isOwner || (actor.role === "admin" && (isSelf(m) || m.role === "member"));

  const loadLists = useCallback(async () => {
    const current = ++request.current;
    try {
      const [roster, pending] = await Promise.all([
        supabase.from("organization_members")
          .select("id, user_id, role, title, pl_revision, can_edit_profile, can_manage_posts, can_manage_members, can_manage_applications, can_manage_finance")
          .eq("organization_id", orgId).order("role").order("id"),
        supabase.from("club_invitations")
          .select("id, email, role, token, invited_by, created_at, can_edit_profile, can_manage_posts, can_manage_members, can_manage_applications, can_manage_finance")
          .eq("organization_id", orgId).order("created_at", { ascending: false }),
      ]);
      if (current !== request.current) return;
      if (roster.error || pending.error) throw new Error("list");
      const list = (roster.data ?? []) as VersionedMember[];
      const ids = list.map((m) => m.user_id);
      const profiles: Record<string, ProfileRow> = {};
      let profilesFailed = false;
      if (ids.length) {
        const result = await supabase.from("profiles")
          .select("id, full_name, display_name, email").in("id", ids);
        if (current !== request.current) return;
        profilesFailed = Boolean(result.error);
        for (const p of (result.data ?? []) as ProfileRow[]) profiles[p.id] = p;
      }
      setMembers(list);
      setProfilesByUserId(profiles);
      setInvitations((pending.data ?? []) as InvitationRow[]);
      setListError(profilesFailed);
      if (profilesFailed) window.dispatchEvent(new Event("club-refresh-failed"));
    } catch {
      if (current === request.current) {
        setListError(true);
        window.dispatchEvent(new Event("club-refresh-failed"));
      }
    } finally {
      if (current === request.current) setListLoading(false);
    }
  }, [orgId]);

  useEffect(() => {
    void loadLists();
    return () => { request.current++; };
  }, [loadLists]);
  useClubSync(orgId, "members", loadLists);

  const displayNameForUser = (userId: string) => {
    const p = profilesByUserId[userId];
    return p?.full_name?.trim() || p?.display_name?.trim() || p?.email?.trim() ||
      `氏名未設定（${userId.slice(0, 8)}）`;
  };
  const latest = editingMember ? members.find((m) => m.id === editingMember.id) : null;
  const stale = editingMember && latest?.pl_revision !== editingMember.pl_revision;

  const openEditModal = (member: VersionedMember) => {
    if (!canEdit(member)) return;
    setEditingMember(member);
    setEditRole(member.role as OrganizationMemberRole);
    setEditTitle(member.title ?? "");
    setEditPermissions({
      can_edit_profile: member.can_edit_profile,
      can_manage_posts: member.can_manage_posts,
      can_manage_members: member.can_manage_members,
      can_manage_applications: member.can_manage_applications,
      can_manage_finance: member.can_manage_finance,
    });
  };

  const changeMember = async (member: VersionedMember, remove: boolean) => {
    if (posting.current || !canEdit(member)) return;
    if (remove && (!isOwner || isSelf(member) ||
      !window.confirm(`${displayNameForUser(member.user_id)} さんの「${orgName}」への所属を解除しますか？ 他の団体とアカウントはそのまま残ります。`))) return;
    const title = editTitle.trim() || null;
    const grant = { role: editRole, ...editPermissions };
    const retainingFinance = actor.role === "admin" && member.role === "member" &&
      grant.role === "member" && member.can_manage_finance === grant.can_manage_finance;
    if (!remove && !isSelf(member) && !retainingFinance && !mayGrant(actor, grant)) {
      toast.error("付与できる権限をご確認ください。");
      return;
    }
    posting.current = true;
    setEditSubmitting(true);
    try {
      const table = supabase.from("organization_members");
      const write = remove ? table.delete() :
        table.update(isSelf(member) ? { title } : { title, ...grant });
      const { data, error } = await write
        .eq("organization_id", orgId)
        .eq("id", member.id)
        .eq("user_id", member.user_id)
        .eq("pl_revision", member.pl_revision)
        .select("id").maybeSingle();
      if (error || !data) {
        toast.error("更新できませんでした。最新の所属と権限を確認してください。");
      } else {
        toast.success(remove ? "所属を解除しました。" : "メンバー情報を更新しました。");
        setEditingMember(null);
      }
    } catch {
      toast.error("変更結果を確認できませんでした。一覧をご確認ください。");
    } finally {
      await loadLists();
      setEditSubmitting(false);
      posting.current = false;
    }
  };

  const invite = async (mode: "create" | "link" | "resend", row?: InvitationRow) => {
    if (posting.current || (row && !mayUseInvitation(actor, row))) return;
    posting.current = true;
    setInviteSubmitting(true);
    setPendingId(row?.id ?? null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session || session.user.id !== actor.id) {
        toast.error("再度ログインし、現在の所属を確認してください。");
        return;
      }
      const res = await fetch("/api/emails/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({
          mode, organization_id: orgId,
          ...(row ? { invitation_id: row.id } :
            { email: inviteEmail.trim(), role: inviteRole, ...invitePermissions }),
        }),
      });
      const result = await res.json();
      if (!res.ok || !result.ok) {
        toast.error(result.error || "招待を確認できませんでした。");
        return;
      }
      if (result.sent) toast.success("招待メールを送信しました。");
      else {
        setSharingId(result.invitationId);
        if (result.warning) toast.warning(result.warning);
        else toast.success("招待URLを発行しました。招待中の一覧からコピーできます。");
      }
      if (!row) {
        setModalOpen(false);
        setInviteEmail("");
        setInviteRole("member");
        setInvitePermissions(DEFAULT_PERMISSIONS);
      }
    } catch {
      toast.error("招待結果を確認できませんでした。再試行の前に招待中の一覧をご確認ください。");
    } finally {
      await loadLists();
      setPendingId(null);
      setInviteSubmitting(false);
      posting.current = false;
    }
  };

  const handleCancelInvite = async (row: InvitationRow) => {
    if (posting.current || !mayUseInvitation(actor, row) ||
      !window.confirm(`${row.email} への招待を取り消しますか？ 共有済みのリンクは無効になります。`)) return;
    posting.current = true;
    setPendingId(row.id);
    try {
      const { data, error } = await supabase.from("club_invitations")
        .delete().eq("organization_id", orgId).eq("id", row.id)
        .eq("token", row.token).select("id").maybeSingle();
      if (error || !data) toast.error("取り消しできませんでした。最新の一覧をご確認ください。");
      else toast.success("招待を取り消しました。");
    } catch {
      toast.error("取り消しの結果を確認できませんでした。");
    } finally {
      await loadLists();
      setPendingId(null);
      posting.current = false;
    }
  };

  const urlFor = (row: InvitationRow) => `${window.location.origin}/invite/${encodeURIComponent(row.token)}`;
  const copyInvitation = async (row: InvitationRow) => {
    try {
      await navigator.clipboard.writeText(urlFor(row));
      toast.success("招待URLをコピーしました。招待した本人にだけ共有してください。");
    } catch {
      setSharingId(row.id);
      toast.info("下の招待URLを選択してコピーしてください。");
    }
  };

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
          onClick={() => setModalOpen(true)}
          disabled={Boolean(pendingId)}
        >
          <UserPlus className="w-4 h-4" aria-hidden="true" />
          メンバーを招待
        </Button>
      </div>

      {listError && (
        <div role="alert" className="mb-4 rounded border border-rule p-3 text-sm text-seal">
          一部の情報を取得できませんでした。
          <button className="font-bold underline" onClick={() => void loadLists()}>一覧を再読み込み</button>
        </div>
      )}
      {isDelegated && <p className="mb-4 text-sm">一般部員を招待できます。権限の変更は代表者か一般管理者に依頼してください。</p>}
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
                      {isSelf(m) && "（自分）"}
                      {profilesByUserId[m.user_id]?.email && profilesByUserId[m.user_id]?.email !== displayNameForUser(m.user_id) && (
                        <span className="ml-2 text-xs font-normal text-graphite/70">{profilesByUserId[m.user_id].email}</span>
                      )}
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
                        variant={permissionEnabled(m.role, key, m[key]) ? "primary" : "default"}
                      >
                        {permissionLabel(key, permissionEnabled(m.role, key, m[key]))}
                      </Badge>
                    ))}
                  </div>
                  {canEdit(m) && <div className="flex justify-end">

                    <Button
                      type="button"
                      variant="outlineMuted"
                      size="sm"
                      onClick={() => openEditModal(m)}
                    >
                      {isSelf(m) ? "役職を編集" : "権限を編集"}
                    </Button>
                  </div>}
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
                  {mayUseInvitation(actor, inv) && (
                    <div className="flex flex-col items-end gap-2">
                      <div className="flex flex-wrap gap-2">
                        <Button type="button" variant="outlineMuted" size="sm" disabled={Boolean(pendingId)} onClick={() => void copyInvitation(inv)}>
                          URLをコピー
                        </Button>
                        <Button type="button" variant="outlineMuted" size="sm" disabled={Boolean(pendingId)} onClick={() => void invite("resend", inv)}>
                          {pendingId === inv.id ? "処理中…" : "メール再送"}
                        </Button>
                        <Button type="button" variant="outlineMuted" size="sm" disabled={Boolean(pendingId)} onClick={() => void handleCancelInvite(inv)}>
                          招待を取り消す
                        </Button>
                      </div>
                      {sharingId === inv.id && (
                        <label className="w-full text-xs text-ink">
                          招待された本人にだけ共有してください
                          <Input readOnly className="w-full" value={urlFor(inv)} onFocus={(e) => e.target.select()} />
                        </label>
                      )}
                    </div>
                  )}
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
            className="bg-paper rounded-lg shadow-xl max-h-[90dvh] overflow-y-auto max-w-md w-full p-6 border border-rule"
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
            <form onSubmit={(e) => {
              e.preventDefault();
              const button = (e.nativeEvent as SubmitEvent).submitter;
              void invite(button?.getAttribute("value") === "link" ? "link" : "create");
            }} className="space-y-4">
              <p className="rounded-md border border-rule border-l-4 border-l-ink bg-mist px-3 py-2 text-sm text-ink">
                招待先のアドレスで本人確認を済ませた方が参加できます。未登録の方は招待URLから新規登録できます。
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
                  disabled={!isOwner}
                  onChange={(e) => setInviteRole(e.target.value as OrganizationMemberRole)}
                  className="w-full border border-rule rounded-md px-3 py-2 bg-paper text-graphite"
                >
                  <option value="member">Member（一般部員）</option>
                  {isOwner && <option value="admin">Admin（一般管理者）</option>}
                  {isOwner && <option value="owner">Owner（代表者）</option>}
                </select>
                <p className="text-xs text-graphite/70 mt-2 leading-relaxed">
                  {roleHint(inviteRole)}
                </p>
              </div>
              {!isDelegated && <PermissionFields actor={actor} role={inviteRole} permissions={invitePermissions} onChange={setInvitePermissions} />}
              <div className="flex flex-wrap gap-2 justify-end pt-2">
                <Button
                  type="button"
                  variant="outlineMuted"
                  disabled={inviteSubmitting}
                  onClick={() => setModalOpen(false)}
                >
                  閉じる
                </Button>
                <Button type="submit" value="link" size="sm" variant="outlineMuted" disabled={inviteSubmitting}>
                  URLのみ発行
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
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
            className="bg-paper rounded-lg shadow-xl max-h-[90dvh] overflow-y-auto max-w-md w-full p-6 border border-rule"
            role="dialog"
            aria-modal="true"
            aria-labelledby="member-edit-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h2
              id="member-edit-modal-title"
              className="text-lg font-bold text-ink mb-4"
            >
              {isSelf(editingMember) ? "役職を編集" : "権限を編集"}
            </h2>
            <p className="text-sm text-graphite mb-3">
              {displayNameForUser(editingMember.user_id)}
            </p>
            {stale && (
              <div role="alert" className="mb-4 border border-rule p-3 text-sm text-seal">
                {latest ? "他の担当者が変更しました。入力内容を残しています。最新の設定を確認してください。" : "所属が解除されたため保存できません。"}
                {latest && canEdit(latest) && (
                  <button type="button" className="block underline" onClick={() => openEditModal(latest)}>
                    入力を破棄して最新の設定を読み込む
                  </button>
                )}
              </div>
            )}
            <form onSubmit={(e) => { e.preventDefault(); if (!stale) void changeMember(editingMember, false); }} className="space-y-4">
              {!isSelf(editingMember) && (
                <div>
                  <label htmlFor="edit-role" className="block text-sm font-bold text-ink mb-1">権限</label>
                  <select
                    id="edit-role"
                    value={editRole}
                    disabled={!isOwner}
                    onChange={(e) => setEditRole(e.target.value as OrganizationMemberRole)}
                    className="w-full border border-rule rounded-md px-3 py-2 bg-paper text-graphite"
                  >
                    <option value="member">Member（一般部員）</option>
                    {isOwner && <option value="admin">Admin（一般管理者）</option>}
                    {isOwner && <option value="owner">Owner（代表者）</option>}
                  </select>
                  <p className="mt-1 text-xs">{roleHint(editRole)}</p>
                </div>
              )}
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
                  団体内での呼び名を記録できます。役職名の変更は権限に影響しません。
                </p>
              </div>
              {!isSelf(editingMember) && <PermissionFields actor={actor} role={editRole} permissions={editPermissions} onChange={setEditPermissions} />}
              {isOwner && !isSelf(editingMember) && (
                <button type="button" className="text-sm text-seal underline" disabled={editSubmitting || Boolean(stale)}
                  onClick={() => void changeMember(editingMember, true)}>所属を解除</button>
              )}
              <div className="flex flex-wrap gap-2 justify-end pt-2">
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
                  disabled={editSubmitting || Boolean(stale)}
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


function roleHint(role: OrganizationMemberRole) {
  if (role === "owner") return "全権限があり、代表者・一般管理者の任命と所属解除ができます。";
  if (role === "admin") return "日常業務と一般部員の管理ができます。会計・財務は個別に許可します。";
  return "担当する業務のみ許可してください。役割の変更は代表者が行います。";
}

function permissionEnabled(role: string, key: keyof OrganizationMemberPermissions, flag: boolean) {
  return role === "owner" || (role === "admin" && key !== "can_manage_finance") || flag;
}

function PermissionFields({ actor, role, permissions, onChange }: {
  actor: InviteActor;
  role: OrganizationMemberRole;
  permissions: OrganizationMemberPermissions;
  onChange: (next: OrganizationMemberPermissions) => void;
}) {
  return (
    <fieldset>
      <legend className="block text-sm font-bold text-ink mb-1">詳細権限</legend>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {PERMISSION_LABELS.map(({ key, label }) => (
          <label key={key} className="inline-flex items-center gap-2 rounded border border-rule px-3 py-2 text-sm text-graphite">
            <input
              type="checkbox"
              checked={permissionEnabled(role, key, permissions[key])}
              disabled={permissionEnabled(role, key, false) || (!actor.finance && key === "can_manage_finance")}
              onChange={(e) => onChange({ ...permissions, [key]: e.target.checked })}
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
