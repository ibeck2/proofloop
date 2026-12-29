"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ChevronRight, Plus, Mail, Users, ClipboardList, MessageCircle, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { asRows } from "@/lib/supabase-rows";
import {
  fetchMyOrganizationMemberships,
  normalizeJoinedRow,
  withOrgIdQuery,
  type OrganizationMembership,
} from "@/lib/organizationMembers";
import { Input, Button } from "@/components/ui";
import type { ApplicationWithOrg } from "@/lib/types/application";
import ChatRoom from "@/components/ChatRoom";

type OrgRow = {
  id: string;
  name: string | null;
  university: string | null;
  category: string | null;
};

type PendingRequest = {
  organization_id: string | null;
  new_org_name: string | null;
  new_org_university: string | null;
};
const norm = (v: string | null) => v?.trim().normalize("NFKC").toLowerCase() || "";

type Section = "entries" | "members" | "manage";
const sections = [
  ["entries", "入会の応募履歴"],
  ["members", "所属団体"],
  ["manage", "団体の管理者申請"],
] as const;

function MyOrganizations({ userId }: { userId: string }) {
  const [memberships, setMemberships] = useState<OrganizationMembership[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setMemberships(null);
    setFailed(false);
    fetchMyOrganizationMemberships(supabase, userId)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) setFailed(true);
        else setMemberships(data);
      })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [userId, attempt]);

  return (
    <div className="bg-paper rounded-lg border border-rule p-4 md:p-6">
      <h2 className="text-ink text-lg font-bold mb-3">所属団体</h2>
      {failed ? (
        <p role="alert" className="text-sm text-seal">
          所属団体を取得できませんでした。{" "}
          <button type="button" className="font-bold underline" onClick={() => setAttempt(n => n + 1)}>再読み込み</button>
        </p>
      ) : !memberships ? (
        <p role="status" className="text-sm">所属団体を読み込んでいます…</p>
      ) : memberships.length === 0 ? (
        <div className="text-sm leading-relaxed">
          <p>現在、このアカウントに登録された所属団体はありません。</p>
          <p className="mt-2">入会したい方は<Link href="/search" className="font-bold text-ink underline">団体を探す</Link>から応募できます。</p>
        </div>
      ) : (
        <ul className="divide-y divide-rule">
          {memberships.map(({ membershipId, organizationId, organization, role }) => {
            const name = organization?.name?.trim() || "団体名未設定";
            const description = [organization?.university, organization?.category].filter(Boolean).join(" · ");
            return (
              <li key={membershipId} className="flex flex-col gap-3 py-4 first:pt-1 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 break-words">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="min-w-0 font-bold text-ink">{name}</h3>
                    <span className="rounded bg-mist px-2 py-1 text-xs font-bold text-ink">
                      {role === "owner" ? "代表" : role === "admin" ? "管理担当" : "メンバー"}
                    </span>
                  </div>
                  {description && <p className="mt-1 text-sm text-graphite/75">{description}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-bold sm:shrink-0">
                  <Link href={"/organizations/" + encodeURIComponent(organizationId)}
                    className="inline-flex items-center min-h-11 text-ink underline">
                    <span className="sr-only">{name}の</span>団体ページ
                  </Link>
                  <Link href={withOrgIdQuery("/club/dashboard", organizationId)}
                    className="inline-flex items-center justify-center min-h-11 rounded bg-ink text-paper px-3">
                    <span className="sr-only">{name}の</span>管理画面を開く
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-4 pt-4 border-t border-rule text-sm leading-relaxed">
        <p>担当する団体が表示されない場合は、団体の管理者申請から運営に審査を依頼できます。</p>
        <a href="/mypage/applications#manage" className="inline-flex items-center min-h-11 font-bold text-ink underline">
          団体の登録・管理者申請へ
        </a>
      </div>
    </div>
  );
}

export default function MypageApplicationsPage() {
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchKeyword, setSearchKeyword] = useState("");
  const [searchResults, setSearchResults] = useState<OrgRow[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [entryApplications, setEntryApplications] = useState<ApplicationWithOrg[]>([]);
  const [entryApplicationsLoading, setEntryApplicationsLoading] = useState(true);
  const [messageModalApp, setMessageModalApp] = useState<ApplicationWithOrg | null>(null);
  const [unreadApplicationIds, setUnreadApplicationIds] = useState<Set<string>>(new Set());
  const [adminRequestModalOpen, setAdminRequestModalOpen] = useState(false);
  const [adminRequestMode, setAdminRequestMode] = useState<"existing" | "new">("existing");
  const [adminTargetOrg, setAdminTargetOrg] = useState<OrgRow | null>(null);
  const [adminSnsType, setAdminSnsType] = useState<string>("X (旧Twitter)");
  const [adminProofLink, setAdminProofLink] = useState("");
  const [requestedRole, setRequestedRole] = useState<"owner"|"admin">("admin");
  const [adminMessage, setAdminMessage] = useState("");
  const [newOrgName, setNewOrgName] = useState("");
  const [newOrgUniversity, setNewOrgUniversity] = useState("");
  const [adminSubmitting, setAdminSubmitting] = useState(false);
  const [section, setSection] = useState<Section>("entries");
  const [pending, setPending] = useState<PendingRequest[]>([]);
  const [requestsState, setRequestsState] = useState<"loading" | "ready" | "error">("loading");
  const [pendingAttempt, setPendingAttempt] = useState(0);
  const [entryAttempt, setEntryAttempt] = useState(0);
  const [entryFailed, setEntryFailed] = useState(false);
  const [unreadFailed, setUnreadFailed] = useState(false);
  const [searchFailed, setSearchFailed] = useState(false);
  const [formError, setFormError] = useState("");
  const locked = useRef(false);
  const searchVersion = useRef(0);
  const pendingAdminOrgIds = new Set(pending.map(r => r.organization_id).filter(Boolean));
  const pendingNew = pending.filter(r => !r.organization_id);
  const duplicateNew = pendingNew.some(r =>
    norm(r.new_org_name) === norm(newOrgName) && norm(r.new_org_university) === norm(newOrgUniversity)
  );

  useEffect(() => {
    const sync = () => {
      const hash = window.location.hash;
      setSection(hash === "#manage" ? "manage" : hash === "#members" ? "members" : "entries");
    };
    sync();
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    return () => {
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("popstate", sync);
    };
  }, []);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setRequestsState("loading");
    (async () => {
      try {
        const { data, error } = await supabase.from("organization_admin_requests")
          .select("organization_id,new_org_name,new_org_university,status")
          .eq("user_id", userId).eq("status", "pending");
        if (error) throw error;
        if (!cancelled) {
          setPending(data ?? []);
          setRequestsState("ready");
        }
      } catch {
        if (!cancelled) setRequestsState("error");
      }
    })();
    return () => { cancelled = true; };
  }, [userId, pendingAttempt]);

  const handleMarkedAsRead = useCallback((applicationId: string) => {
    setUnreadApplicationIds((prev) => {
      const n = new Set(prev);
      n.delete(applicationId);
      return n;
    });
  }, []);

  const closeMessageModal = useCallback(() => {
    setMessageModalApp(null);
  }, []);

  const openMessageModal = useCallback((app: ApplicationWithOrg) => {
    setMessageModalApp(app);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!cancelled) setUserId(user?.id ?? null);
      } catch {
        if (!cancelled) toast.error("ログイン状態を確認できませんでした");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!userId) {
      setEntryApplications([]);
      return;
    }
    let cancelled = false;
    setEntryApplicationsLoading(true);
    setEntryFailed(false);
    setUnreadFailed(false);
    (async () => {
      const { data, error } = await supabase
        .from("applications")
        .select(
          `
          id,
          user_id,
          organization_id,
          status,
          current_step,
          applicant_message,
          created_at,
          organizations (
            id,
            name,
            university,
            category,
            logo_url
          )
        `
        )
        .eq("user_id", userId)
        .or("is_chat_only.is.null,is_chat_only.eq.false")
        .order("created_at", { ascending: false });
      if (cancelled) return;
      if (error) {
        setEntryFailed(true);
        setEntryApplications([]);
        setEntryApplicationsLoading(false);
        return;
      }
      const list: ApplicationWithOrg[] = asRows<ApplicationWithOrg>(data).map((row) => ({
        id: row.id,
        user_id: row.user_id,
        organization_id: row.organization_id,
        status: row.status,
        current_step: row.current_step ?? "",
        applicant_message: row.applicant_message,
        created_at: row.created_at,
        organizations: normalizeJoinedRow(row.organizations),
      }));
      setEntryApplications(list);
      setEntryApplicationsLoading(false);

      const appIds = list.map((a) => a.id);
      if (appIds.length > 0) {
        try {
          const { data: unreadRows, error: unreadError } = await supabase
            .from("application_messages")
            .select("application_id")
            .in("application_id", appIds)
            .eq("is_from_club", true)
            .is("read_at", null);
          if (cancelled) return;
          if (unreadError) throw unreadError;
          setUnreadApplicationIds(new Set((unreadRows ?? []).map(r => r.application_id)));
        } catch {
          if (!cancelled) {
            setUnreadFailed(true);
            setUnreadApplicationIds(new Set());
          }
        }
      } else {
        setUnreadApplicationIds(new Set());
      }
    })().catch(() => {
      if (!cancelled) {
        setEntryFailed(true);
        setEntryApplicationsLoading(false);
      }
    });
    return () => { cancelled = true; };
  }, [userId, entryAttempt]);

  const clearSearch = (value: string) => {
    searchVersion.current++;
    setSearchKeyword(value);
    setIsSearching(false);
    setSearchFailed(false);
    setHasSearched(false);
    setSearchResults([]);
  };

  const runSearch = async () => {
    const keyword = searchKeyword.trim();
    if (!keyword || isSearching) return;
    const version = ++searchVersion.current;
    setIsSearching(true);
    setSearchFailed(false);
    setHasSearched(true);
    try {
      const { data: rows, error } = await supabase.from("organizations")
        .select("id, name, university, category").ilike("name", `%${keyword}%`).limit(20);
      if (error) throw error;
      if (version === searchVersion.current) setSearchResults(rows ?? []);
    } catch {
      if (version === searchVersion.current) setSearchFailed(true);
    } finally {
      if (version === searchVersion.current) setIsSearching(false);
    }
  };

  const openAdminRequestExisting = (org: OrgRow) => {
    setRequestedRole("admin");
    setAdminRequestMode("existing");
    setAdminTargetOrg(org);
    setAdminSnsType("X (旧Twitter)");
    setAdminProofLink("");
    setAdminMessage("");
    setNewOrgName("");
    setNewOrgUniversity("");
    setFormError("");
    setAdminRequestModalOpen(true);
  };

  const openAdminRequestNew = () => {
    setRequestedRole("owner");
    setAdminRequestMode("new");
    setAdminTargetOrg(null);
    setAdminSnsType("X (旧Twitter)");
    setAdminProofLink("");
    setAdminMessage("");
    setNewOrgName(searchKeyword.trim());
    setNewOrgUniversity("");
    setFormError("");
    setAdminRequestModalOpen(true);
  };

  const closeAdminRequestModal = () => {
    if (adminSubmitting) return;
    setAdminRequestModalOpen(false);
  };

  const handleAdminRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId) {
      toast.error("ログインしてください");
      return;
    }
    if (locked.current || requestsState !== "ready") return;
    const existing = adminRequestMode === "existing";
    if (existing && (!adminTargetOrg || pendingAdminOrgIds.has(adminTargetOrg.id))) return;
    if (!existing && (!newOrgName.trim() || !newOrgUniversity.trim() || duplicateNew)) return;
    if (!adminProofLink.trim()) return;
    try {
      if(!/^https?:\/\/\S+$/i.test(adminProofLink.trim())) throw new Error();
      const proof=new URL(adminProofLink.trim());
      if(!["https:","http:"].includes(proof.protocol) || proof.username || proof.password) throw new Error();
    } catch {
      setFormError("公式SNSやWebサイトのURLを、https:// または http:// から入力してください。");
      return;
    }
    locked.current = true;
    setAdminSubmitting(true);
    setFormError("");
    try {
      const request: PendingRequest = {
        organization_id: existing ? adminTargetOrg!.id : null,
        new_org_name: existing ? null : newOrgName.trim(),
        new_org_university: existing ? null : newOrgUniversity.trim(),
      };
      const { error } = await supabase.from("organization_admin_requests").insert({
        ...request, sns_type: adminSnsType, proof_link: adminProofLink.trim(),
        message: (requestedRole==="owner"?"【希望権限：代表者】":"【希望権限：管理者】")+"\n"+adminMessage.trim(), user_id: userId,
      });
      if (error?.code==="23505") {
        setPendingAttempt(n=>n+1);
        setFormError("この申請はすでに審査中です。重複した申請は作成していません。");
        return;
      }
      if (error) throw error;
      setPending(rows => [...rows, request]);
      setAdminRequestModalOpen(false);
      setAdminTargetOrg(null);
      setAdminProofLink("");
      setAdminMessage("");
      setAdminSnsType("X (旧Twitter)");
      setNewOrgName("");
      setNewOrgUniversity("");
      requestAnimationFrame(()=>document.getElementById("pending-status")?.focus());
    } catch {
      setFormError("申請を送信できませんでした。入力内容は残っています。送信済みでないか確認してからお試しください。");
    } finally {
      locked.current = false;
      setAdminSubmitting(false);
    }
  };

  if (loading) {
    return (
      <main className="max-w-[1160px] mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-7 pb-28">
        <p className="text-graphite/70 text-sm">読み込み中...</p>
      </main>
    );
  }

  if (!userId) {
    return (
      <main className="max-w-[1160px] mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-7 pb-28">
        <h1 className="text-ink text-2xl font-bold mb-3">{sections.find(([id]) => id === section)?.[1]}</h1>
        <p className="text-graphite text-sm">{section === "manage" ? "団体の代表者または担当者のアカウントでログインして、申請を続けてください。" : "ログインが必要です。"}</p>
        <div className="flex flex-wrap gap-3 mt-4 text-sm font-bold">
          <Link href={section === "manage" ? "/login?next=manage" : "/login"}
            className="inline-flex items-center justify-center rounded min-h-11 bg-ink text-paper px-4">ログイン</Link>
          <Link href={section === "manage" ? "/signup?next=manage" : "/signup"}
            className="inline-flex items-center justify-center rounded min-h-11 border border-ink text-ink px-4">新規登録</Link>
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-[1160px] mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-7 pb-28">
      <Link href="/mypage" className="text-sm font-bold text-ink hover:underline">← マイページ</Link>
      <h1 className="text-ink text-2xl font-bold my-5">応募・所属団体</h1>
      <nav aria-label="応募・所属団体・管理者申請" className="flex flex-wrap justify-between gap-x-2 text-xs sm:justify-start sm:gap-x-6 sm:text-sm font-bold mb-5 border-b border-rule">
        {sections.map(([id, label]) => (
          <a key={id} href={"#" + id} aria-current={section === id ? "location" : undefined}
            className="inline-flex items-center min-h-11 border-b-2 border-transparent text-graphite/70 aria-[current=location]:border-ink aria-[current=location]:text-ink">
            {label}
          </a>
        ))}
      </nav>

      <section id="members" hidden={section !== "members"} className="scroll-mt-36 mb-8">
        {section === "members" && <MyOrganizations key={userId} userId={userId} />}
      </section>

      <section id="manage" hidden={section !== "manage"} className="scroll-mt-36 bg-paper rounded-lg border border-rule p-4 md:p-6 mb-8">
        <h2 className="text-ink text-lg font-bold mb-2">団体を管理したい方へ</h2>
        <p className="text-sm leading-relaxed mb-4">初めて団体を管理する代表の方は、団体名を検索し「代表者」を選んで申請してください。運営が代表権を確認して承認すると、部員の招待と新歓の応募受付ができます。すでに代表がいる場合は、代表からの招待でも参加できます。
          入会したい方は<Link href="/search" className="font-bold text-ink underline">団体を探す</Link>から応募してください。</p>
        {requestsState === "error" ? (
          <p role="alert" className="text-seal text-sm mb-4">申請状況を確認できませんでした。 <button type="button" className="underline font-bold" onClick={() => setPendingAttempt(n => n + 1)}>再読み込み</button></p>
        ) : requestsState === "loading" ? <p role="status" className="text-sm mb-4">申請状況を確認中…</p> : pending.length > 0 && (
          <div id="pending-status" tabIndex={-1} role="status" className="bg-mist rounded p-3 text-sm mb-4 break-words scroll-mt-24">
            <strong className="text-ink">審査中の申請　{pending.length}件</strong>
            <p className="mt-1">運営が確認しています。審査完了までお待ちください。</p>
            {pendingNew.map((r, i) => <p key={i} className="mt-1">{r.new_org_name}（{r.new_org_university}）</p>)}
          </div>
        )}
        <form className="flex gap-2 mb-4" onSubmit={e => { e.preventDefault(); void runSearch(); }}>
          <Input type="search" value={searchKeyword} onChange={e => clearSearch(e.target.value)}
            aria-label="団体名で検索" placeholder="団体名で検索" className="min-w-0 flex-1" />
          <Button type="submit" disabled={!searchKeyword.trim() || isSearching} className="shrink-0 disabled:opacity-50">検索</Button>
        </form>
        {isSearching ? (
          <p className="text-graphite/70 text-sm py-6 text-center">検索中...</p>
        ) : searchFailed ? (
          <p role="alert" className="text-sm text-seal">検索に失敗しました。もう一度検索してください。</p>
        ) : hasSearched ? (
          searchResults.length === 0 ? (
            <p className="text-graphite/70 text-sm py-4 text-center">該当する団体はありません。別の名前で検索するか、新しい団体として申請できます。</p>
          ) : (
            <ul className="space-y-4">
              {searchResults.map((org) => (
                <li
                  key={org.id}
                  className="bg-paper border border-rule rounded p-5 shadow-sm hover:border-ink/30 transition-colors"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-ink font-bold text-base break-words">{org.name || "（団体名なし）"}</p>
                      <p className="text-graphite/70 text-sm mt-1">{org.university || "—"}</p>
                      {org.category && (
                        <span className="inline-block mt-2 text-xs font-medium text-graphite bg-mist px-2 py-0.5 rounded">
                          {org.category}
                        </span>
                      )}
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => openAdminRequestExisting(org)}
                      disabled={requestsState !== "ready" || pendingAdminOrgIds.has(org.id)}
                      className="shrink-0 w-full sm:w-auto"
                    >
                      {pendingAdminOrgIds.has(org.id) ? "申請審査中" : "この団体の管理者になる（申請）"}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )
        ) : null}
        <div className="mt-5 pt-4 border-t border-rule">
          <p className="text-sm text-graphite/70 mb-3">まだ掲載されていない団体は、こちらから申請できます。</p>
          <button type="button" disabled={requestsState !== "ready"} onClick={openAdminRequestNew}
            className="inline-flex items-center gap-2 text-sm font-bold text-ink disabled:opacity-50 hover:underline">
            <Plus className="w-4 h-4" aria-hidden="true" />新規団体として登録申請する
          </button>
        </div>
      </section>

      <section id="entries" hidden={section !== "entries"} className="scroll-mt-36 mb-10">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="text-ink text-lg font-bold">入会の応募履歴</h2>
          {entryApplications.length > 0 && (
            <Link
              href="/mypage/messages"
              className="inline-flex items-center gap-1.5 text-ink hover:underline font-medium text-sm"
            >
              <Mail className="w-5 h-5" aria-hidden="true" />
              すべてのメッセージを見る
            </Link>
          )}
        </div>
        <div className="bg-paper border border-rule/70 rounded-xl p-3 md:p-6">
          {unreadFailed && <p role="alert" className="mb-3 text-sm text-seal">未読状況を読み込めませんでした。<button className="underline" onClick={() => setEntryAttempt(n => n + 1)}>再読み込み</button></p>}
          {entryFailed ? (
            <p role="alert" className="text-sm text-seal">応募履歴を読み込めませんでした。<button className="underline font-bold" onClick={() => setEntryAttempt(n => n + 1)}>再読み込み</button></p>
          ) : entryApplicationsLoading ? (
            <div className="flex flex-col items-center justify-center py-10 px-4 rounded-lg bg-mist/80 border border-dashed border-rule">
              <p className="text-graphite/70 text-sm">読み込み中...</p>
            </div>
          ) : entryApplications.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 px-4 rounded-lg bg-mist/80 border border-dashed border-rule">
              <ClipboardList className="w-9 h-9 text-graphite/40 mb-2" aria-hidden="true" />
              <p className="text-graphite/70 text-sm text-center">エントリー中の団体はまだありません</p>
              <p className="text-graphite/70 text-xs mt-1">団体の詳細ページから応募できます。</p>
              <Link href="/search" className="mt-4 font-bold text-sm text-ink underline">団体を探す</Link>
            </div>
          ) : (
            <ul className="space-y-4">
              {entryApplications.map((app) => (
                <li key={app.id}>
                  <div className="bg-mist/50 border border-rule rounded-lg p-5 hover:border-ink/30 transition-colors">
                    <Link
                      href={`/organizations/${app.organization_id}`}
                      className="block hover:bg-mist -m-5 p-5 rounded-lg transition-colors relative"
                    >
                      {unreadApplicationIds.has(app.id) && (
                        <span className="absolute top-4 right-4 flex h-2.5 w-2.5 shrink-0" title="未読メッセージあり">
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ink opacity-75" />
                          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-ink" />
                        </span>
                      )}
                      <div className="flex gap-2 sm:gap-4">
                        {app.organizations?.logo_url ? (
                          <img
                            src={app.organizations.logo_url}
                            alt=""
                            className="w-14 h-14 rounded-full object-cover border border-rule flex-shrink-0"
                          />
                        ) : (
                          <div className="w-14 h-14 rounded-full bg-rule border border-rule flex items-center justify-center flex-shrink-0 text-graphite/70">
                            <Users className="w-6 h-6" aria-hidden="true" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <h4 className="text-ink font-bold text-base break-words">
                            {app.organizations?.name ?? "（団体名なし）"}
                          </h4>
                          {(app.organizations?.university ?? app.organizations?.category) && (
                            <p className="text-graphite/70 text-sm mt-1">
                              {[app.organizations?.university, app.organizations?.category].filter(Boolean).join(" · ")}
                            </p>
                          )}
                          <div className="mt-2 flex flex-wrap gap-x-2 gap-y-1 items-center break-all">
                            <span className="text-xs font-medium text-ink">選考状況</span>
                            <span className="text-sm font-bold text-ink">{app.current_step || "—"}</span>
                          </div>
                        </div>
                        <ChevronRight className="self-center w-5 h-5 text-graphite/70 shrink-0" aria-hidden="true" />
                      </div>
                    </Link>
                    <div className="mt-3 pt-3 border-t border-rule flex flex-wrap gap-3 items-center justify-between">
                      <Link className="text-sm font-bold underline" href={`/mypage/selection/${app.id}`}>面接予定・選考状況</Link>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => openMessageModal(app)}
                        className="inline-flex items-center gap-1.5"
                      >
                        <MessageCircle className="w-[18px] h-[18px]" aria-hidden="true" />
                        メッセージを確認する
                      </Button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {messageModalApp && (
        <>
          <div
            role="presentation"
            aria-hidden
            className="fixed inset-0 z-[200] bg-black/50"
            onClick={closeMessageModal}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="message-modal-title"
            className="fixed left-1/2 top-1/2 z-[210] w-[min(480px,92vw)] max-h-[85vh] -translate-x-1/2 -translate-y-1/2 bg-paper border border-rule rounded-xl shadow-xl overflow-hidden flex flex-col"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-rule">
              <h3 id="message-modal-title" className="text-lg font-bold text-graphite">
                {messageModalApp.organizations?.name ?? "団体"} とのメッセージ
              </h3>
              <button
                type="button"
                aria-label="閉じる"
                onClick={closeMessageModal}
                className="p-2 rounded-lg text-graphite/70 hover:bg-mist transition-colors"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <div className="px-4 sm:px-6 py-4 flex-1 min-h-0 flex flex-col overflow-auto">
              {messageModalApp?.id && userId ? (
                <ChatRoom
                  applicationId={messageModalApp.id}
                  userId={userId}
                  viewerIsClub={false}
                  onMarkedAsRead={handleMarkedAsRead}
                  placeholder="メッセージを入力..."
                  fillHeight={false}
                />
              ) : null}
            </div>
          </div>
        </>
      )}

      {adminRequestModalOpen && (
        <>
          <div
            role="presentation"
            aria-hidden
            className="fixed inset-0 z-[200] bg-black/50"
            onClick={closeAdminRequestModal}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-request-title"
            className="fixed left-1/2 top-1/2 z-[210] w-[min(520px,92vw)] max-h-[85vh] -translate-x-1/2 -translate-y-1/2 bg-paper border border-rule rounded-xl shadow-xl overflow-hidden flex flex-col"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-rule">
              <h3 id="admin-request-title" className="text-lg font-bold text-graphite">
                {adminRequestMode === "new" ? "新規団体の登録申請" : "団体管理者の申請"}
              </h3>
              <button
                type="button"
                aria-label="閉じる"
                onClick={closeAdminRequestModal}
                disabled={adminSubmitting}
                className="p-2 rounded-lg text-graphite/70 hover:bg-mist transition-colors disabled:opacity-50"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleAdminRequestSubmit} className="px-6 py-4 flex-1 min-h-0 overflow-y-auto">
              <div className="space-y-4">
                {adminRequestMode === "existing" ? (
                  <div>
                    <label className="block text-graphite font-bold text-sm mb-2">対象団体名</label>
                    <Input
                      value={adminTargetOrg?.name ?? ""}
                      readOnly
                      disabled
                      className="w-full bg-mist cursor-not-allowed"
                    />
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="block text-graphite font-bold text-sm mb-2">
                        団体名 <span className="text-ink">*</span>
                      </label>
                      <Input
                        aria-label="団体名" value={newOrgName}
                        onChange={(e) => setNewOrgName(e.target.value)}
                        placeholder="団体名"
                        disabled={adminSubmitting}
                        className="w-full"
                      />
                    </div>
                    <div>
                      <label className="block text-graphite font-bold text-sm mb-2">
                        主な活動大学 <span className="text-ink">*</span>
                      </label>
                      <Input
                        aria-label="主な活動大学" value={newOrgUniversity}
                        onChange={(e) => setNewOrgUniversity(e.target.value)}
                        placeholder="例: 東京大学"
                        disabled={adminSubmitting}
                        className="w-full"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-graphite font-bold text-sm mb-2">
                    SNS・リンクの種類
                    <span className="text-ink"> *</span>
                  </label>
                  <select
                    aria-label="SNS・リンクの種類" value={adminSnsType}
                    onChange={(e) => setAdminSnsType(e.target.value)}
                    disabled={adminSubmitting}
                    className="w-full bg-paper border border-rule rounded px-3 py-2 text-graphite focus:ring-1 focus:ring-ink focus:border-ink"
                  >
                    <option value="X (旧Twitter)">X (旧Twitter)</option>
                    <option value="Instagram">Instagram</option>
                    <option value="団体公式Webサイト">団体公式Webサイト</option>
                    <option value="その他">その他</option>
                  </select>
                </div>

                <div>
                  {adminRequestMode==="existing" ? <fieldset className="mb-5 space-y-2">
                    <legend className="text-sm font-bold mb-1">希望する役割</legend>
                    <label className="flex gap-2 items-start text-sm"><input className="mt-1" name="requestedRole" type="radio" disabled={adminSubmitting}
                      checked={requestedRole==="owner"} onChange={()=>setRequestedRole("owner")}/><span>代表者として申請<br/><span className="text-xs">団体の初代代表として審査を受けます。承認後は会計の管理や部員への権限付与ができます。</span></span></label>
                    <label className="flex gap-2 items-start text-sm"><input className="mt-1" name="requestedRole" type="radio" disabled={adminSubmitting}
                      checked={requestedRole==="admin"} onChange={()=>setRequestedRole("admin")}/><span>管理者として申請<br/><span className="text-xs">新歓や部員管理を担当します。会計の利用には代表の許可が必要です。</span></span></label>
                  </fieldset>:<p className="text-sm mb-3">運営の承認後、申請者が新しい団体の代表者になります。</p>}
                  <label className="block text-graphite font-bold text-sm mb-2">
                    本人確認リンク <span className="text-ink">*</span>
                  </label>
                  <Input
                    aria-label="本人確認リンク" value={adminProofLink}
                    onChange={(e) => setAdminProofLink(e.target.value)}
                    placeholder="https:// から始まる公式SNSなどのURL"
                    disabled={adminSubmitting}
                    className="w-full"
                  />
                  <p className="text-graphite/70 text-xs mt-2">
                    ※審査のため、ご入力いただいたSNSアカウントのDMやメールアドレス宛に、運営から本人確認のご連絡を差し上げる場合がございます。必ず団体公式、もしくは代表者様のアカウントURLをご指定ください。
                  </p>
                </div>

                <div>
                  <label className="block text-graphite font-bold text-sm mb-2">運営へのメッセージ</label>
                  <textarea
                    aria-label="運営へのメッセージ" value={adminMessage}
                    onChange={(e) => setAdminMessage(e.target.value)}
                    placeholder="団体での役職や担当を入力してください"
                    rows={4}
                    disabled={adminSubmitting}
                    className="w-full border border-rule rounded-lg px-3 py-2 text-sm bg-paper text-graphite focus:ring-1 focus:ring-ink resize-y"
                  />
                </div>
              </div>

              {formError && <p role="alert" className="text-sm text-seal mt-3">{formError}</p>}
              {adminRequestMode === "new" && duplicateNew && <p role="status" className="text-sm text-seal mt-3">この団体の登録申請は審査中です。</p>}
              <div className="mt-6 flex flex-col-reverse sm:flex-row gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1"
                  onClick={closeAdminRequestModal}
                  disabled={adminSubmitting}
                >
                  キャンセル
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  className="flex-1"
                  disabled={
                    adminSubmitting || requestsState !== "ready" || (adminRequestMode === "new" && duplicateNew) ||
                    (adminRequestMode === "existing"
                      ? !adminTargetOrg?.id || !adminProofLink.trim()
                      : !newOrgName.trim() || !newOrgUniversity.trim() || !adminProofLink.trim())
                  }
                >
                  {adminSubmitting ? "送信中..." : "送信する"}
                </Button>
              </div>
            </form>
          </div>
        </>
      )}
    </main>
  );
}
