"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { proofLink } from "@/lib/organizations/proofLink";
import { supabase } from "@/lib/supabase";
import { formatSupabaseError } from "@/lib/supabaseErrorMessage";
import { Button } from "@/components/ui";
import { approvePendingRequest, rejectPendingRequest } from "@/lib/email/reviewRequestClient";

type AdminRequestRow = {
  id: string;
  organization_id: string | null;
  user_id: string;
  sns_type: string | null;
  proof_link: string;
  message: string | null;
  status: string;
  created_at: string;
  new_org_name: string | null;
  new_org_university: string | null;
  profiles?: { full_name: string | null; university: string | null } | null;
  // Joinで取得する対象団体情報（organizations）
  organizations?:
    | {
        name: string | null;
      }
    | Array<{
        name: string | null;
      }>
    | null;
};

function normalizeFirst<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  if (Array.isArray(value)) return (value[0] ?? null) as T | null;
  return value as T;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("ja-JP", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function extractHandleFromProofLink(link: string, snsType: string): string | null {
  try {
    const url = new URL(link);
    const pathParts = url.pathname.split("/").filter(Boolean);
    const last = pathParts[pathParts.length - 1] ?? "";
    if (!last) return null;
    const handle = last.startsWith("@") ? last : `@${last}`;
    // SNS以外（Web/その他）は handle 表示を短くするため fallback
    if (snsType === "団体公式Webサイト") return link;
    return handle;
  } catch {
    return link || null;
  }
}

export default function AdminRequestsPage() {
  const router = useRouter();
  const [sessionChecked, setSessionChecked] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [requests, setRequests] = useState<AdminRequestRow[]>([]);
  const [actionId, setActionId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: sessionData } = await supabase.auth.getSession();
      const user = sessionData.session?.user;
      if (!user) {
        if (!cancelled) {
          setSessionChecked(true);
          router.replace("/");
        }
        return;
      }

      const { data: admin, error } = await supabase.rpc("is_system_admin");
      if (cancelled) return;
      setIsAdmin(!error && admin === true);
      setSessionChecked(true);
      if (error || admin !== true) router.replace("/");
    })();

    return () => {
      cancelled = true;
    };
  }, [router]);

  const loadPending = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const { data, error } = await supabase
        .from("organization_admin_requests")
        .select(
          "id,organization_id,user_id,sns_type,proof_link,message,status,created_at,new_org_name,new_org_university,organizations(name)"
        )
        .eq("status", "pending")
        .order("created_at", { ascending: false });

      if (error) throw error;
      // 023 の user_id は auth.users 参照のため、profiles と直接結合しない。
      const pending = (data as AdminRequestRow[]) ?? [];
      const { data: rows, error: profileError } = await supabase.rpc("pending_club_request_profiles");
      if (profileError) throw profileError;
      type Applicant = { id: string; full_name: string | null; university: string | null };
      const byId = new Map(((rows ?? []) as Applicant[]).map((profile) => [profile.id, profile]));
      setRequests(pending.map((row) => ({ ...row, profiles: byId.get(row.user_id) ?? null })));
    } catch {
      setLoadFailed(true);
      setRequests([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (sessionChecked && isAdmin) loadPending();
  }, [sessionChecked, isAdmin, loadPending]);

  const handleReject = useCallback(
    async (requestId: string) => {
      if (!isAdmin) return;
      setActionId(requestId);
      try {
        if (!(await rejectPendingRequest(requestId))) {
          toast.warning("却下できませんでした。申請の状態を再確認してください。");
          await loadPending();
          return;
        }
        setRequests((prev) => prev.filter((r) => r.id !== requestId));
        toast.success("申請を却下しました");
      } catch (err) {
        toast.error(`却下に失敗しました: ${formatSupabaseError(err)}`);
      } finally {
        setActionId(null);
      }
    },
    [isAdmin, loadPending]
  );

  const handleApprove = useCallback(
    async (request: AdminRequestRow) => {
      if (!isAdmin) return;
      setActionId(request.id);
      try {
        const result = await approvePendingRequest(request.id);
        if (result === "unknown") {
          toast.warning("承認結果を確認できませんでした。最新の申請一覧をご確認ください。");
          await loadPending();
          return;
        }
        setRequests((prev) => prev.filter((r) => r.id !== request.id));
        if (result === "notified") {
          toast.success("申請を承認し、通知メールの送信を受け付けました。");
        } else {
          toast.warning("申請は承認済みです。通知メールの送信は確認できませんでした。");
        }
      } finally {
        setActionId(null);
      }
    },
    [isAdmin, loadPending]
  );

  if (!sessionChecked) {
    return (
      <div className="min-h-screen bg-mist flex items-center justify-center">
        <p className="text-graphite/70">確認中...</p>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-mist flex items-center justify-center">
        <p className="text-graphite/70">アクセスできません</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-mist text-graphite font-body">
      <main className="max-w-5xl mx-auto px-4 py-8">
        <div className="flex items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-ink font-mincho">運営・団体管理者申請（審査）</h1>
            <p className="text-graphite/70 text-sm mt-1">pending 状態の申請を承認または却下できます。</p>
          </div>
          <Link href="/" className="text-ink text-sm font-bold hover:underline inline-flex items-center gap-1">
            ← トップに戻る
          </Link>
        </div>

        {loading ? (
          <p className="text-graphite/70">読み込み中...</p>
        ) : loadFailed ? (
          <div role="alert">
            <p>申請一覧を読み込めませんでした。</p>
            <Button type="button" variant="outlineMuted" onClick={loadPending}>再読み込み</Button>
          </div>
        ) : requests.length === 0 ? (
          <div className="py-12 text-center border border-dashed border-rule rounded-lg bg-paper">
            <p className="text-graphite/70 font-medium">審査中の申請はありません</p>
          </div>
        ) : (
          <div className="space-y-4">
            {requests.map((r) => {
              const profiles = normalizeFirst(r.profiles);
              const organizations = normalizeFirst(r.organizations);

              const applicantName = profiles?.full_name?.trim() || "名前未設定";
              const applicantUniversity = profiles?.university?.trim() || null;

              const targetName =
                r.organization_id && organizations?.name
                  ? organizations.name
                  : r.new_org_name ?? "（団体名なし）";

              const link = proofLink(r.proof_link);
              const snsType = r.sns_type ?? "";
              const snsHandle = r.proof_link ? extractHandleFromProofLink(r.proof_link, snsType) : null;

              return (
                <div key={r.id} className="p-5 rounded-lg border border-rule bg-paper shadow-sm">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-graphite/70">
                        {formatDate(r.created_at)}
                      </p>
                      <div className="mt-1">
                        <p className="text-sm font-bold text-ink truncate">
                          申請者　{profiles ? applicantName : "プロフィールを確認できません。再読み込みしてください。"}
                        </p>
                        {applicantUniversity && (
                          <p className="text-xs text-graphite/70">大学: {applicantUniversity}</p>
                        )}
                        <p className="text-sm font-bold text-ink mt-2">
                          対象団体: {targetName}
                        </p>
                      </div>

                      <div className="mt-3">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <p className="text-xs font-bold text-graphite/70">本人確認リンク</p>
                          {snsType ? (
                            <span className="inline-flex items-center rounded-full bg-mist text-graphite text-xs font-bold px-2 py-0.5">
                              {snsType}:{snsHandle ? ` ${snsHandle}` : ""}
                            </span>
                          ) : null}
                        </div>
                        {link ? <a
                          href={link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-ink text-sm font-medium hover:underline break-all"
                        >
                          {r.proof_link}
                        </a> : <p role="alert" className="text-sm">本人確認リンクを確認できません。再申請を依頼してください。</p>}
                      </div>

                      {r.message && r.message.trim() && (
                        <div className="mt-3">
                          <p className="text-xs font-bold text-graphite/70 mb-1">運営へのメッセージ</p>
                          <p className="text-sm text-graphite whitespace-pre-wrap">{r.message}</p>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col gap-2 shrink-0">
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={actionId !== null || !link || !profiles}
                        onClick={() => handleApprove(r)}
                      >
                        {actionId === r.id ? "処理中..." : "承認"}
                      </Button>
                      <Button
                        type="button"
                        variant="outlineMuted"
                        size="sm"
                        disabled={actionId !== null}
                        onClick={() => handleReject(r.id)}
                      >
                        {actionId === r.id ? "処理中..." : "却下"}
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}

