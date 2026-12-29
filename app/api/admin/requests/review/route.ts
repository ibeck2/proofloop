import { NextResponse } from "next/server";
import { createSupabaseWithBearer, getBearerToken } from "@/lib/supabaseRoute";
import { revalidateOrganizationPage } from "@/lib/organizations/revalidatePage";

const reasons: Record<string,string> = {
  forbidden: "運営の審査権限を確認してください。",
  not_pending: "すでに処理されています。一覧を更新してください。",
  invalid_action: "申請の種類を確認してください。",
  self_review: "ご自身の申請は別の運営担当者に確認を依頼してください。",
  proof_required: "本人確認リンクと担当範囲を確認してください。",
  applicant_not_ready: "申請者のメール認証とプロフィール登録をお待ちください。",
  duplicate_club: "同じ大学と団体名で登録済みです。既存団体の申請をご案内ください。",
  club_unavailable: "対象の団体は承認前または凍結中です。",
  staff_only: "管理者希望の申請を代表者として承認することはできません。",
  claim_conflict: "既存の代表者または引き取り申請があります。最新の状態を確認してください。",
  already_manager: "すでにこの団体の管理者または代表者です。",
};

const fail = (error:string, status:number)=>NextResponse.json({ok:false,error},{status});

export async function POST(request:Request) {
  const token = getBearerToken(request);
  if (!token) return fail("ログインしてください。",401);
  const body = await request.json().catch(()=>null);
  if (!body || typeof body.id !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(body.id) ||
      !["create","owner","admin","reject"].includes(body.action)) return fail(reasons.invalid_action,400);
  if (body.action!=="reject" && body.proofChecked!==true) return fail(reasons.proof_required,400);
  const {data,error}=await createSupabaseWithBearer(token).rpc("review_club_request_v87",{
    p_request_id:body.id,p_action:body.action,p_proof_checked:body.proofChecked===true,
  });
  if (error || data?.ok!==true) {
    const key=error?.message ?? "";
    const message=Object.prototype.hasOwnProperty.call(reasons,key)?reasons[key]:"審査結果を確認できません。最新の状態を確認してください。";
    return fail(message,key==="forbidden" ? 403 : 409);
  }
  let cachePending=false;
  if (data.decision==="approved" && data.role==="owner") {
    // Only use the ID returned by the successful review transaction.
    try { cachePending=!revalidateOrganizationPage(data.organization_id); }
    catch { cachePending=true; }
  }
  return NextResponse.json({ok:true,decision:data.decision,role:data.role,cachePending});
}
