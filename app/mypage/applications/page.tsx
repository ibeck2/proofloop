"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ChevronRight, Plus, Mail, Users, ClipboardList, MessageCircle, X } from "lucide-react";
import { OPERATIONS_ORGANIZATION_ID } from "@/lib/organizations/directory";
import { proofLink } from "@/lib/organizations/proofLink";
import { consentVersion } from "@/lib/organizations/studentEntry";
import { supabase } from "@/lib/supabase";
import { asRows } from "@/lib/supabase-rows";
import { Input, Button } from "@/components/ui";
import type { ApplicationWithOrg } from "@/lib/types/application";
import ChatRoom from "@/components/ChatRoom";

type OrgRow = {
  id: string;
  name: string | null;
  university: string | null;
  category: string | null;
  claim_status: string | null;
};

export default function MypageApplicationsPage() {
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchKeyword, setSearchKeyword] = useState("");
  const [searchResults, setSearchResults] = useState<OrgRow[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [entryApplications, setEntryApplications] = useState<ApplicationWithOrg[]>([]);
  const [withdrawing, setWithdrawing] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState(false);
  const [entryApplicationsLoading, setEntryApplicationsLoading] = useState(false);
  const [messageModalApp, setMessageModalApp] = useState<ApplicationWithOrg | null>(null);
  const [unreadApplicationIds, setUnreadApplicationIds] = useState<Set<string>>(new Set());
  const [adminRequestModalOpen, setAdminRequestModalOpen] = useState(false);
  const [adminRequestMode, setAdminRequestMode] = useState<"existing" | "new">("existing");
  const [adminTargetOrg, setAdminTargetOrg] = useState<OrgRow | null>(null);
  const [adminSnsType, setAdminSnsType] = useState<string>("X (旧Twitter)");
  const [adminProofLink, setAdminProofLink] = useState("");
  const [adminMessage, setAdminMessage] = useState("");
  const [newOrgName, setNewOrgName] = useState("");
  const [newOrgUniversity, setNewOrgUniversity] = useState("");
  const [adminSubmitting, setAdminSubmitting] = useState(false);
  const [pendingAdminOrgIds, setPendingAdminOrgIds] = useState<Set<string>>(new Set());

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
      const { data: { user } } = await supabase.auth.getUser();
      if (cancelled) return;
      setUserId(user?.id ?? null);
      setLoading(false);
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
          sharing_consent_version,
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
        .neq("is_chat_only", true)
        .order("created_at", { ascending: false });
      if (cancelled) return;
      setHistoryError(Boolean(error));
      if (error) {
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
        sharing_consent_version: row.sharing_consent_version,
        created_at: row.created_at,
        organizations: row.organizations ?? null,
      }));
      setEntryApplications(list);
      setEntryApplicationsLoading(false);

      const appIds = list.map((a) => a.id);
      if (appIds.length > 0) {
        const { data: unreadRows } = await supabase
          .from("application_messages")
          .select("application_id")
          .in("application_id", appIds)
          .eq("is_from_club", true)
          .is("read_at", null);
        const ids = [...new Set((unreadRows ?? []).map((r: { application_id: string }) => r.application_id))];
        setUnreadApplicationIds(new Set(ids));
      } else {
        setUnreadApplicationIds(new Set());
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const withdraw = async (app: ApplicationWithOrg) => {
    if (withdrawing || !userId || app.user_id !== userId || app.sharing_consent_version !== consentVersion) return;
    if (!window.confirm(`${app.organizations?.name ?? "この団体"}への応募を取り消しますか？\n応募文・選考履歴と、この応募に紐づくメッセージが削除されます。元に戻すことはできません。別の質問や会員登録は残ります。`)) return;
    setWithdrawing(app.id);
    try {
      const { data, error } = await supabase.rpc("withdraw_club_application", { p_application: app.id });
      if (error || data !== true) throw new Error("unconfirmed");
      setEntryApplications((list) => list.filter((item) => item.id !== app.id));
      setMessageModalApp((current) => current?.id === app.id ? null : current);
      toast.success("応募を取り消し、応募情報を削除しました。");
    } catch {
      toast.error("取り消しを確認できませんでした。再読み込みして応募履歴を確認してください。");
    } finally {
      setWithdrawing(null);
    }
  };

  const runSearch = useCallback(async () => {
    const keyword = searchKeyword.trim();
    if (!keyword) {
      setSearchResults([]);
      setPendingAdminOrgIds(new Set());
      setHasSearched(false);
      toast.error("団体名を入力してください");
      return;
    }
    setIsSearching(true);
    setHasSearched(true);
    try {
      const { data: rows, error } = await supabase
        .from("organizations")
        .select("id, name, university, category, claim_status")
        .neq("id", OPERATIONS_ORGANIZATION_ID)
        .eq("is_approved", true)
        .ilike("name", `%${keyword}%`)
        .limit(20);
      if (error) throw error;
      const list = (rows as OrgRow[]) ?? [];
      setSearchResults(list);

      if (userId) {
        const orgIds = list.map((o) => o.id);
        if (orgIds.length === 0) {
          setPendingAdminOrgIds(new Set());
        } else {
          try {
            const { data: pendingRows } = await supabase
              .from("organization_admin_requests")
              .select("organization_id,status")
              .eq("user_id", userId)
              .eq("status", "pending")
              .in("organization_id", orgIds);
            const ids = [...new Set((pendingRows ?? []).map((r: { organization_id: string | null }) => r.organization_id).filter(Boolean))] as string[];
            setPendingAdminOrgIds(new Set(ids));
          } catch {
            setPendingAdminOrgIds(new Set());
          }
        }
      } else {
        setPendingAdminOrgIds(new Set());
      }
    } catch {
      setHasSearched(false);
      toast.error("検索できませんでした。時間をおいて再度お試しください。");
      setSearchResults([]);
      setPendingAdminOrgIds(new Set());
    } finally {
      setIsSearching(false);
    }
  }, [searchKeyword, userId]);

  const openAdminRequestExisting = (org: OrgRow) => {
    setAdminRequestMode("existing");
    setAdminTargetOrg(org);
    setAdminSnsType("X (旧Twitter)");
    setAdminProofLink("");
    setAdminMessage("");
    setNewOrgName("");
    setNewOrgUniversity("");
    setAdminRequestModalOpen(true);
  };

  const openAdminRequestNew = () => {
    setAdminRequestMode("new");
    setAdminTargetOrg(null);
    setAdminSnsType("X (旧Twitter)");
    setAdminProofLink("");
    setAdminMessage("");
    setNewOrgName(searchKeyword.trim());
    setNewOrgUniversity("");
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
    if (adminSubmitting) return;

    const link = proofLink(adminProofLink);
    if (!link) {
      toast.error("本人確認には http:// または https:// から始まる公式SNS等のURLを入力してください。");
      return;
    }
    setAdminSubmitting(true);
    try {
      if (adminRequestMode === "existing") {
        if (!adminTargetOrg) return;
        const { error } = await supabase.from("organization_admin_requests").insert({
          organization_id: adminTargetOrg.id,
          sns_type: adminSnsType,
          proof_link: link,
          message: adminMessage.trim() || null,
          user_id: userId,
        });
        if (error) throw error;
      } else {
        if (!newOrgName.trim()) {
          toast.error("団体名を入力してください");
          return;
        }
        if (!newOrgUniversity.trim()) {
          toast.error("主な活動大学を入力してください");
          return;
        }
        const { error } = await supabase.from("organization_admin_requests").insert({
          organization_id: null,
          new_org_name: newOrgName.trim(),
          new_org_university: newOrgUniversity.trim(),
          sns_type: adminSnsType,
          proof_link: link,
          message: adminMessage.trim() || null,
          user_id: userId,
        });
        if (error) throw error;
      }

      setAdminRequestModalOpen(false);
      setAdminTargetOrg(null);
      setAdminProofLink("");
      setAdminMessage("");
      setAdminSnsType("X (旧Twitter)");
      setNewOrgName("");
      setNewOrgUniversity("");
      toast.success("運営に申請を送信しました。審査完了までお待ちください。");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "申請に失敗しました");
    } finally {
      setAdminSubmitting(false);
    }
  };

  if (loading) {
    return (
      <main className="max-w-7xl mx-auto px-4 py-8 md:py-12">
        <p className="text-graphite/70 text-sm">読み込み中...</p>
      </main>
    );
  }

  if (!userId) {
    return (
      <main className="max-w-7xl mx-auto px-4 py-8 md:py-12">
        <p className="text-graphite text-sm">団体の管理者申請・応募状況の確認には<Link href="/login" className="text-ink underline">ログイン</Link>が必要です。初めての方は<Link href="/signup" className="text-ink underline">個人登録</Link>からお進みください。</p>
      </main>
    );
  }

  return (
    <main className="max-w-7xl mx-auto px-4 py-8 md:py-12">
      <h1 className="text-ink text-2xl font-bold font-mincho mb-8">応募・所属団体</h1>

      <section className="mb-10">
        <h2 className="text-ink text-lg font-bold font-mincho mb-4">自分の所属団体を探す（団体名で検索）</h2>
        <div className="flex gap-2 mb-4">
          <Input
            type="text"
            value={searchKeyword}
            onChange={(e) => setSearchKeyword(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), runSearch())}
            placeholder="団体名で検索"
            className="flex-1"
          />
          <Button type="button" variant="primary" onClick={runSearch} className="shrink-0">
            検索
          </Button>
        </div>
        {isSearching ? (
          <p className="text-graphite/70 text-sm py-6 text-center">検索中...</p>
        ) : hasSearched ? (
          searchResults.length === 0 ? (
            <div className="text-graphite/70 text-sm py-6 text-center bg-paper border border-rule rounded p-6">
              <p>該当する団体が見つかりませんでした。別の表記でも検索し、未掲載の場合のみ新規申請してください。</p>
              <button
                type="button"
                onClick={openAdminRequestNew}
                className="mt-4 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-ink text-paper hover:bg-ink/90 transition-colors font-medium text-sm"
              >
                <Plus className="w-[18px] h-[18px]" aria-hidden="true" />
                新規団体として登録申請する
              </button>
            </div>
          ) : (
            <ul className="space-y-4">
              {searchResults.map((org) => (
                <li
                  key={org.id}
                  className="bg-paper border border-rule rounded p-5 shadow-sm hover:border-ink/30 transition-colors"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-ink font-bold text-base truncate">{org.name || "（団体名なし）"}</p>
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
                      disabled={org.claim_status !== "unclaimed" || pendingAdminOrgIds.has(org.id)}
                      className="shrink-0 w-full sm:w-auto"
                    >
                      {org.claim_status === "claimed" ? "管理者登録済み" : org.claim_status !== "unclaimed" ? "管理者申請を停止中" :
                        pendingAdminOrgIds.has(org.id) ? "申請審査中" : "この団体の管理者になる（申請）"}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )
        ) : null}
      </section>

      <section className="mb-10">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="text-ink text-lg font-bold font-mincho">現在エントリー中の団体</h2>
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
        <div className="bg-paper border border-rule rounded-lg p-6 shadow-sm">
          {entryApplicationsLoading ? (
            <div className="flex flex-col items-center justify-center py-10 px-4 rounded-lg bg-mist/80 border border-dashed border-rule">
              <p className="text-graphite/70 text-sm">読み込み中...</p>
            </div>
          ) : historyError ? (
            <p role="alert">応募履歴を取得できませんでした。時間をおいて再読み込みしてください。</p>
          ) : entryApplications.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 px-4 rounded-lg bg-mist/80 border border-dashed border-rule">
              <ClipboardList className="w-9 h-9 text-graphite/40 mb-2" aria-hidden="true" />
              <p className="text-graphite/70 text-sm text-center">エントリー中の団体はまだありません</p>
              <p className="text-graphite/70 text-xs mt-1">団体詳細ページからエントリーできます</p>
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
                      <div className="flex gap-4">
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
                          <h4 className="text-ink font-bold text-base">
                            {app.organizations?.name ?? "（団体名なし）"}
                          </h4>
                          {(app.organizations?.university ?? app.organizations?.category) && (
                            <p className="text-graphite/70 text-sm mt-1">
                              {[app.organizations?.university, app.organizations?.category].filter(Boolean).join(" · ")}
                            </p>
                          )}
                          <div className="mt-3 inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-mist border border-rule">
                            <span className="text-xs font-medium text-ink">現在の選考ステータス：</span>
                            <span className="text-sm font-bold text-ink">{app.current_step || "—"}</span>
                          </div>
                        </div>
                        <ChevronRight className="self-center w-5 h-5 text-graphite/70 shrink-0" aria-hidden="true" />
                      </div>
                    </Link>
                    <div className="mt-3 pt-3 border-t border-rule flex flex-wrap items-center justify-end gap-3">
                      {app.sharing_consent_version === consentVersion && (
                        <button type="button" className="text-sm text-graphite underline underline-offset-4 disabled:opacity-50"
                          onClick={() => void withdraw(app)} disabled={Boolean(withdrawing)}>
                          {withdrawing === app.id ? "取り消し中…" : "応募を取り消す"}
                        </button>
                      )}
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
            <div className="px-6 py-4 flex-1 min-h-0 flex flex-col min-h-[320px]">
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
                管理者権限の申請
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
                        value={newOrgName}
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
                        value={newOrgUniversity}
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
                    value={adminSnsType}
                    onChange={(e) => setAdminSnsType(e.target.value)}
                    disabled={adminSubmitting}
                    className="w-full border border-rule rounded px-3 py-2 text-graphite focus:ring-1 focus:ring-ink focus:border-ink"
                  >
                    <option value="X (旧Twitter)">X (旧Twitter)</option>
                    <option value="Instagram">Instagram</option>
                    <option value="団体公式Webサイト">団体公式Webサイト</option>
                    <option value="その他">その他</option>
                  </select>
                </div>

                <div>
                  <label className="block text-graphite font-bold text-sm mb-2">
                    本人確認リンク <span className="text-ink">*</span>
                  </label>
                  <Input
                    value={adminProofLink}
                    onChange={(e) => setAdminProofLink(e.target.value)}
                    placeholder="公式SNSのURL等を入力してください"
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
                    value={adminMessage}
                    onChange={(e) => setAdminMessage(e.target.value)}
                    placeholder="私が代表の〇〇です"
                    rows={4}
                    disabled={adminSubmitting}
                    className="w-full border border-rule rounded-lg px-3 py-2 text-sm bg-paper text-graphite focus:ring-1 focus:ring-ink resize-y"
                  />
                </div>
              </div>

              <div className="mt-6 flex gap-2">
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
                    adminSubmitting ||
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
