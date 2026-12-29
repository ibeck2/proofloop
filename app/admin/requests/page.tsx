"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";

import { Button } from "@/components/ui";

type Action="create"|"owner"|"admin"|"reject";
const actionLabels={
  create:"団体設立と代表を承認",
  owner:"初代代表として承認",
  admin:"管理者として承認",
  reject:"申請を却下",
};
function verificationUrl(link:string|null){
  try{
    const url=new URL(link||"");
    return ["http:", "https:"].includes(url.protocol)?url.href:null;
  }catch{return null;}
}
type AdminRequestRow = {
  self:boolean;
  profile_exists:boolean;
  confirmed:boolean;
  approved:boolean|null;
  university:string|null;
  claim_status:string|null;
  current_role:string|null;
  has_owner:boolean;
  pending_claim:boolean;
  id: string;
  organization_id: string | null;
  user_id: string;
  sns_type: string | null;
  proof_link: string | null;
  message: string | null;
  status: string;
  created_at: string;
  new_org_name: string | null;
  new_org_university: string | null;
  // Joinで取得する申請者情報（profiles）
  profiles?:
    | {
        full_name: string | null;
        university: string | null;
        contact_email: string | null;
      }
    | Array<{
        full_name: string | null;
        university: string | null;
        contact_email: string | null;
      }>
    | null;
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
  const [requests, setRequests] = useState<AdminRequestRow[]>([]);
  const [actionId, setActionId] = useState<string | null>(null);
  const [failed,setFailed]=useState(false);
  const [notice,setNotice]=useState("");
  const [choice,setChoice]=useState<{id:string;action:Action}|null>(null);
  const [verified,setVerified]=useState(false);
  const posting=useRef(false);
  const loadSerial=useRef(0);
  const choose=(id:string,action:Action)=>{
    setChoice({id,action}); setVerified(false); setNotice("");
  };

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

      const { data: profileRows, error: profileError } = await supabase
        .from("profiles")
        .select("id, role, full_name, display_name, university")
        .eq("id", user.id)
        .limit(1);

      if (cancelled) return;
      if (profileError || !profileRows || profileRows.length === 0) {
        setIsAdmin(false);
        setSessionChecked(true);
        router.replace("/");
        return;
      }

      const role = (profileRows[0] as { role?: string }).role;
      setIsAdmin(role === "admin");
      setSessionChecked(true);
      if (role !== "admin") router.replace("/");
    })();

    return () => {
      cancelled = true;
    };
  }, [router]);

  const loadPending = useCallback(async () => {
    const serial=++loadSerial.current;
    setLoading(true);
    setFailed(false);
    setChoice(null);
    setVerified(false);
    try {
      const { data, error } = await supabase.rpc("list_club_requests_v87");
      if (error || !Array.isArray(data)) throw error;
      if (serial===loadSerial.current) setRequests(data as AdminRequestRow[]);
    } catch {
      if (serial===loadSerial.current) { setRequests([]); setFailed(true); }
    } finally {
      if (serial===loadSerial.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (sessionChecked && isAdmin) void loadPending();
  }, [sessionChecked, isAdmin, loadPending]);

  const decide = async (request:AdminRequestRow) => {
    if (posting.current || !isAdmin || !choice || choice.id!==request.id ||
        (choice.action!=="reject" && !verified)) return;
    posting.current=true;
    setActionId(request.id);
    setNotice("");
    try {
      const {data:{session}}=await supabase.auth.getSession();
      if (!session) throw new Error("ログインしてください。");
      const response=await fetch("/api/admin/requests/review",{
        method:"POST",
        headers:{"Content-Type":"application/json", Authorization:`Bearer ${session.access_token}`},
        body:JSON.stringify({id:request.id,action:choice.action,proofChecked:verified}),
      });
      const result=await response.json().catch(()=>null);
      if (!response.ok || result?.ok!==true) {
        setNotice(result?.error||"審査結果を確認できませんでした。再読み込みしてください。");
        await loadPending();
        return;
      }
      setRequests(prev=>prev.filter(r=>r.id!==request.id));
      setChoice(null);
      setVerified(false);
      if (result.decision==="rejected") {
        toast.success("申請を却下しました");
        return;
      }
      if (result.cachePending) setNotice("承認が完了しました。団体ページは数分以内に更新されます。");
      void loadPending();
        // 承認通知メール（ベストエフォート：失敗しても DB はロールバックしない）
        const profilesRow = normalizeFirst(request.profiles);
        const organizationsRow = normalizeFirst(request.organizations);
        const organizationNameForMail =
          request.organization_id && organizationsRow?.name?.trim()
            ? organizationsRow.name.trim()
            : (request.new_org_name?.trim() ?? "団体");
        const notifyEmail = profilesRow?.contact_email?.trim();

        const toastAfterApproval = (
          emailSent: boolean,
          skipped: boolean,
          emailNote?: string
        ) => {
          if (emailSent) {
            toast.success("申請を承認し、通知メールを送信しました。");
            return;
          }
          if (!notifyEmail) {
            toast.success(
              "申請を承認しました（申請者の連絡用メールが未登録のため通知メールは送っていません）。"
            );
            return;
          }
          if (skipped) {
            toast.success(
              "申請を承認しました。通知メールは送信されていません。"
            );
            return;
          }
          toast.success(
            `申請を承認しました（通知メールの送信に失敗しました。承認処理は完了しています。${emailNote ? ` ${emailNote}` : ""}）`
          );
        };

        if (notifyEmail) {
          try {
            const res = await fetch("/api/emails/approve", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                email: notifyEmail,
                applicantName: profilesRow?.full_name?.trim() || "名前未設定",
                organizationName: organizationNameForMail,
              }),
            });
            let payload: Record<string, unknown> = {};
            try {
              payload = (await res.json()) as Record<string, unknown>;
            } catch {
              /* ignore */
            }
            if (!res.ok) {
              console.error("Approve notification email HTTP error:", res.status, payload);
              toastAfterApproval(false, false, `HTTP ${res.status}`);
              return;
            }
            const emailSent = payload.emailSent === true;
            const skipped = payload.skipped === true;
            const msg =
              typeof payload.message === "string" ? payload.message : undefined;
            toastAfterApproval(emailSent, skipped, msg);
          } catch (err) {
            console.error("Approve notification email fetch error:", err);
            toastAfterApproval(false, false);
          }
        } else {
          toastAfterApproval(false, false);
        }
    } catch {
      setNotice("審査結果を確認できませんでした。最新の状態を確認してください。");
      await loadPending();
    } finally {
      setActionId(null);
      posting.current=false;
    }
  };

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
            <p className="text-graphite/70 text-sm mt-1">初代代表の承認で、団体の運営機能と学生からの応募受付が有効になります。</p>
          </div>
          <Link href="/" className="text-ink text-sm font-bold hover:underline inline-flex items-center gap-1">
            ← トップに戻る
          </Link>
        </div>

        <div className="flex items-center gap-4 mb-4 text-sm">
          <button className="underline" type="button" disabled={loading || !!actionId} onClick={()=>{setNotice("");void loadPending();}}>一覧を更新</button>
          <Link className="underline" href="/admin/claims">団体ページの引き取りを確認</Link>
        </div>
        {notice && <p role="alert" className="mb-4 border-l-4 border-seal p-3 bg-paper">{notice}</p>}
        {loading ? (
          <p className="text-graphite/70">読み込み中...</p>
        ) : failed ? (
          <p role="alert">申請を取得できませんでした。「一覧を更新」から再試行してください。</p>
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

              const university=r.organization_id?r.university:r.new_org_university;
              const isNew=!r.organization_id;
              const link=verificationUrl(r.proof_link);
              const staffOnly=r.message?.startsWith("【希望権限：管理者】");
              const first=!isNew && !r.has_owner && r.claim_status==="unclaimed" && !r.pending_claim;
              const disabledReason=r.self?"ご自身の申請は別の運営担当者が承認します。":
                !r.profile_exists || !r.confirmed?"申請者のメール認証・プロフィール登録が必要です。":
                !link?"本人確認リンクの再提出が必要です。":
                !isNew && (r.claim_status==="frozen" || !r.approved)?"団体は凍結中または承認前です。":"";
              const approveFirst=first && !staffOnly;
              const addManager=!isNew && !["admin","owner"].includes(r.current_role || "");
              const selected=choice?.id===r.id?choice.action:null;
              const snsType = r.sns_type ?? "";
              const snsHandle = r.proof_link ? extractHandleFromProofLink(r.proof_link, snsType) : null;

              return (
                <div key={r.id} className="p-5 rounded-lg border border-rule bg-paper shadow-sm">
                  <div className="flex flex-col sm:flex-row items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-graphite/70">
                        {formatDate(r.created_at)}
                      </p>
                      <div className="mt-1">
                        <p className="text-sm font-bold text-ink truncate">
                          申請者　{applicantName}
                        </p>
                        {applicantUniversity && (
                          <p className="text-xs text-graphite/70">大学　{applicantUniversity}</p>
                        )}
                        <p className="text-sm font-bold text-ink mt-2">
                          対象団体　{targetName} {university&&"（"+university+"）"}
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
                        {link?<a
                          href={link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-ink text-sm font-medium hover:underline break-all"
                        >
                          {r.proof_link}
                        </a>:<span className="text-sm break-all">{r.proof_link || "未記入"}</span>}
                      </div>

                      {r.message && r.message.trim() && (
                        <div className="mt-3">
                          <p className="text-xs font-bold text-graphite/70 mb-1">運営へのメッセージ</p>
                          <p className="text-sm text-graphite whitespace-pre-wrap">{r.message}</p>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col gap-2 shrink-0 w-full sm:w-64">
                      <p className="text-sm font-bold">{isNew?"新規団体の設立":r.has_owner?"代表者が所属済み":r.pending_claim?"引き取り申請を審査中":
                        r.claim_status==="claimed"?"引き取り承認済み":"掲載済み団体"}</p>
                      {disabledReason ? <p className="text-sm text-seal">{disabledReason}</p> : <>
                        {isNew && <Button variant="primary" size="sm" disabled={!!actionId} onClick={()=>choose(r.id,"create")}>{actionLabels.create}</Button>}
                        {approveFirst && <Button variant="primary" size="sm" disabled={!!actionId} onClick={()=>choose(r.id,"owner")}>{actionLabels.owner}</Button>}
                        {addManager && <Button variant="outlineMuted" size="sm" disabled={!!actionId} onClick={()=>choose(r.id,"admin")}>{actionLabels.admin}</Button>}
                        {!isNew && !approveFirst && !addManager && <p className="text-sm">すでに管理権限があります。</p>}
                        {staffOnly && first && <p className="text-xs">管理者希望です。応募受付の開始には別途、代表者の承認が必要です。</p>}
                      </>}
                      <Button variant="outlineMuted" size="sm" disabled={!!actionId} onClick={()=>choose(r.id,"reject")}>却下</Button>
                    </div>
                  </div>
                  {selected && <section className="mt-4 p-4 bg-mist rounded text-sm space-y-3" aria-label="審査内容の確認">
                    <h2 className="font-bold">{targetName}　{applicantName}さん</h2>
                    <p>{selected==="reject"?"申請を却下します。団体の権限は変更されません。":
                      selected==="admin"?"メンバー管理と選考を担当できる管理者にします。会計権限と応募の受付状態は変わりません。":
                      "会計を含む団体の全権限を持つ代表者として登録し、団体ページの応募受付を開始します。"}</p>
                    {selected!=="reject" && <label className="flex gap-2 items-start">
                      <input className="mt-1" type="checkbox" disabled={!!actionId} checked={verified} onChange={e=>setVerified(e.target.checked)}/>
                      {selected==="admin"?"本人と管理担当であることを確認しました":"本人と団体の代表者であることを確認しました"}
                    </label>}
                    <div className="flex flex-wrap gap-3">
                      <Button type="button" variant="primary" disabled={!!actionId || (selected!=="reject"&&!verified)} onClick={()=>void decide(r)}>
                        {actionId===r.id?"処理中…":selected==="reject"?"却下を確定":"承認を確定"}
                      </Button>
                      <Button type="button" variant="outlineMuted" disabled={!!actionId} onClick={()=>setChoice(null)}>キャンセル</Button>
                    </div>
                  </section>}
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}

