"use client";
import Interviews from "./Interviews";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { DragDropContext, Droppable, Draggable, DropResult } from "@hello-pangea/dnd";
import {
  Mail,
  UserPlus,
  BarChart3,
  ChevronDown,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  GripVertical,
  X,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useClubSync } from "@/lib/clubSync";
import { toast } from "sonner";
import type { ApplicationWithProfile as Applicant } from "@/lib/types/application";
import { buildDragCardStyle } from "@/lib/tasks/dragCardStyle";
import ChatRoom from "@/components/ChatRoom";
import { Input, Button } from "@/components/ui";
import { useClubOrganization } from "@/contexts/ClubOrganizationContext";

const SOURCE_OPTIONS = [
  { value: "LINE", label: "LINE" },
  { value: "Google Form", label: "Google Form" },
  { value: "その他", label: "その他" },
] as const;

const PRIORITY_OPTIONS = [
  { value: "高", label: "高" },
  { value: "中", label: "中" },
  { value: "低", label: "低" },
  { value: "未設定", label: "未設定" },
] as const;

/**
 * 優先度バッジは元々は項目ごとに色相を変えていた（装飾の色）。
 * 優先度は装飾ではなく意味なので、色相ではなく紺の濃淡で表す。
 */
const PRIORITY_BADGE_CLASS: Record<string, string> = {
  高: "border border-ink bg-ink text-paper",
  中: "border border-rule bg-mist text-ink",
  低: "border border-rule bg-paper text-graphite",
};
const DEFAULT_PRIORITY_BADGE_CLASS = "border border-rule bg-paper text-graphite";

function priorityBadgeClass(priority: string | null | undefined): string {
  return PRIORITY_BADGE_CLASS[priority ?? ""] ?? DEFAULT_PRIORITY_BADGE_CLASS;
}

/**
 * 選考ステージの配色（新規応募 → 各選考ステップ）を表す紺の4階調。
 * components/home/OrganizationField.tsx で使っているものと同じ4色。
 * 段階が進むほど濃くなる（＝ゴールに近づく）ことを示す。
 * 「内定・完了」はこのグラデーションの最終形として ink 固定。
 * 「お見送り」「返信なし」はファネルの外に出た状態として rule（中立色）で統一する。
 */
const FUNNEL_TINTS = ["#AEBFD0", "#7391AF", "#33587F", "#002B5C"];

function funnelTint(index: number): string {
  return FUNNEL_TINTS[index % FUNNEL_TINTS.length];
}

function funnelTintIsLight(index: number): boolean {
  return index % FUNNEL_TINTS.length < 2;
}

type SelectionFlowStep = {
  name: string;
  date_type: string;
  date_value: string;
  description: string;
  url: string;
};

type OrgRow = {
  id: string;
  name: string | null;
  selection_flow: SelectionFlowStep[] | null;
  planned_hire_count: number | null;
  step_target_rates: Record<string, number> | null;
};

type Review = { memo:string; lane:string|null; revision:number };
type ApplicationWithProfile = Applicant & { pl_revision: number; review?:Review|null };
type ApplicationChange = { priority: string };

type LaneDef = { id: string; title: string };

/** 「内定」「完了」「内定・完了」に完全一致または部分一致するステップ名か（システムデフォルト「内定・完了」レーンに統合するため） */
function isAcceptedLikeStep(stepName: string): boolean {
  const n = (stepName || "").trim();
  if (n === "内定" || n === "完了" || n === "内定・完了") return true;
  if (n.includes("内定") || n.includes("完了")) return true;
  return false;
}

function getLaneId(app: ApplicationWithProfile, _steps: SelectionFlowStep[]): string {
  const lane=app.review?.lane;
  if (lane) return ["new","hold","accepted","rejected","no_reply"].includes(lane) || _steps.some(s=>s.name===lane) ? lane : "new";
  if (app.status === "no_reply") return "no_reply";
  if (app.status === "accepted") return "accepted";
  if (app.status === "rejected") return "rejected";
  if (app.current_step === "新規応募") return "new";
  if (isAcceptedLikeStep(app.current_step)) return "accepted";
  if (_steps.some((s) => s.name === app.current_step)) return app.current_step;
  return "new";
}

function formatAppDate(iso: string | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("ja-JP", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default function ClubAtsPage() {
  const {activeOrgId,actorId,access}=useClubOrganization();
  if (!access?.recruit) return <p className="p-6">選考の閲覧権限を確認しています。</p>;
  return <HiringBoard key={actorId+":"+activeOrgId}/>;
}

function HiringBoard() {
  const [list,setList]=useState(false);
  const [filter,setFilter]=useState("");
  const [draft,setDraft]=useState("");
  const [original,setOriginal]=useState<Review|null>(null);
  function openDetails(a:ApplicationWithProfile){
    setOriginal(a.review??null);
    setDraft(a.review?.memo??"");
    setDetailId(a.id);
  }
  function closeDetails(){
    if(draft===(original?.memo??"") || window.confirm("未保存の個人メモを破棄しますか？")) setDetailId(null);
  }
  const {
    loading: ctxLoading,
    activeOrgId: orgId,
    activeOrgName: orgName,
    hasNoMemberships,
    isReady,
    withOrgQuery,
    access,
  } = useClubOrganization();
  const canEditPlan = !!access?.profile;

  const [userId, setUserId] = useState<string | null>(null);
  const [selectionFlow, setSelectionFlow] = useState<SelectionFlowStep[]>([]);
  const [applications, setApplications] = useState<ApplicationWithProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingIds, setUpdatingIds] = useState<Set<string>>(new Set());
  const [detailId, setDetailId] = useState<string | null>(null);
  const detailApp = applications.find(a => a.id === detailId);
  const pending = useRef({ dragging: false, deferred: false, writes: new Set<string>() });
  const readVersion = useRef(0);
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualName, setManualName] = useState("");
  const [manualUniversity, setManualUniversity] = useState("");
  const [manualSource, setManualSource] = useState<string>("その他");
  const [manualStep, setManualStep] = useState("新規応募");
  const [manualPriority, setManualPriority] = useState<string>("未設定");
  const [manualSubmitting, setManualSubmitting] = useState(false);
  const [plannedHireCount, setPlannedHireCount] = useState<number | "">("");
  const [stepTargetRates, setStepTargetRates] = useState<Record<string, number>>({});
  const [simulatorOpen, setSimulatorOpen] = useState(false);
  const [savingPlan, setSavingPlan] = useState(false);
  const [unreadApplicationIds, setUnreadApplicationIds] = useState<Set<string>>(new Set());
  const stepTargetRatesRef = useRef<Record<string, number>>({});
  stepTargetRatesRef.current = stepTargetRates;

  const loadOrgSettings = useCallback(async () => {
    if (!orgId) {
      setSelectionFlow([]);
      setPlannedHireCount("");
      setStepTargetRates({});
      return;
    }
    const { data: rows } = await supabase
      .from("organizations")
      .select("id, name, selection_flow, planned_hire_count, step_target_rates")
      .eq("id", orgId)
      .limit(1);
    const org = (rows as OrgRow[] | null)?.[0];
    if (org) {
      const flow = org.selection_flow && Array.isArray(org.selection_flow) ? org.selection_flow : [];
      setSelectionFlow(flow.filter(s=>!["保留","合格","不合格","お見送り","返信なし","新規応募","new","hold","accepted","rejected","no_reply"].includes(s.name)));
      setPlannedHireCount(org.planned_hire_count ?? "");
      setStepTargetRates(typeof org.step_target_rates === "object" && org.step_target_rates ? org.step_target_rates : {});
    }
  }, [orgId]);

  // 選考の変更通知では応募データだけを反映し、入力中の目標数や手動追加フォームは維持する。
  const deferLoad = useCallback(() => {
    const p = pending.current;
    if (!p.dragging && !p.writes.size) return false;
    p.deferred = true;
    return true;
  }, []);
  const loadApplications = useCallback(async () => {
    if (!orgId || deferLoad()) return;
    pending.current.deferred = false;
    const request = ++readVersion.current;
    const outdated = () => request !== readVersion.current || deferLoad();
    const { data: appRows, error: appError } = await supabase
      .from("applications")
      .select("id, user_id, organization_id, status, current_step, applicant_message, created_at, priority, manual_name, manual_university, source, is_chat_only, pl_revision, review:club_application_reviews(lane,memo,revision)")
      .eq("organization_id", orgId)
      .neq("is_chat_only", true)
      .order("created_at", { ascending: false });

    if (outdated()) return;
    if (appError) {
      console.error("applications fetch error:", appError);
      toast.error("応募者の読み込みに失敗しました。");
      return;
    }

    const appList = (appRows ?? []).map(row=>({...row, review:Array.isArray(row.review)?row.review[0]:row.review})) as Omit<ApplicationWithProfile, "profiles">[];
    const userIds = [...new Set(appList.map((a) => a.user_id).filter(Boolean))] as string[];

    if (userIds.length === 0) {
      setApplications(appList.map((a) => ({ ...a, profiles: null })));
      setUnreadApplicationIds(new Set());
      return;
    }

    const { data: profileRows } = await supabase
      .from("profiles")
      .select("id, display_name, full_name, university, faculty, enrollment_year, admission_year, email")
      .in("id", userIds);
    if (outdated()) return;

    const profileMap = new Map<string, NonNullable<ApplicationWithProfile["profiles"]>>();
    for (const p of profileRows ?? []) {
      profileMap.set(p.id, {
          ...p,
          display_name: p.display_name?.trim() || p.full_name || null,
          enrollment_year: p.enrollment_year || p.admission_year || null,
        } as NonNullable<ApplicationWithProfile["profiles"]>);
    }

    setApplications(
      appList.map((a) => ({
        ...a,
        profiles: a.user_id ? profileMap.get(a.user_id) ?? null : null,
      }))
    );

    const appIds = appList.map((a) => a.id);
    if (appIds.length > 0) {
      const { data: unreadRows } = await supabase
        .from("application_messages")
        .select("application_id")
        .in("application_id", appIds)
        .eq("is_from_club", false)
        .is("read_at", null);
      if (outdated()) return;
      const ids = [...new Set((unreadRows ?? []).map((r: { application_id: string }) => r.application_id))];
      setUnreadApplicationIds(new Set(ids));
    } else {
      setUnreadApplicationIds(new Set());
    }
  }, [orgId, deferLoad]);

  useClubSync(orgId, "applications", loadApplications);
  // ChatRoomの既読更新・購読が親の再描画ごとに繰り返されないよう参照を固定する。
  const onMarkedAsRead = useCallback((id: string) => {
    setUnreadApplicationIds(prev => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUserId(session?.user?.id ?? null);
    });
  }, []);

  useEffect(() => {
    if (ctxLoading) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      await loadOrgSettings();
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [ctxLoading, orgId, loadOrgSettings]);

  useEffect(() => {
    if (orgId) loadApplications();
  }, [orgId, loadApplications]);

  const lanes: LaneDef[] = [
    { id: "new", title: "新規応募" },
    ...selectionFlow.filter((s) => !isAcceptedLikeStep(s.name)).map((s) => ({ id: s.name, title: s.name })),
    { id: "hold", title: "保留" },
    { id: "accepted", title: "合格" },
    { id: "rejected", title: "不合格" },
    { id: "no_reply", title: "返信なし" },
  ];

  const totalValidApplicants = applications.filter((a) => getLaneId(a,selectionFlow) !== "rejected").length;
  const plannedNum = typeof plannedHireCount === "number" ? plannedHireCount : null;
  const overallTargetRatePct =
    totalValidApplicants > 0 && plannedNum !== null
      ? (plannedNum / totalValidApplicants) * 100
      : null;
  const overallTargetMultiple =
    overallTargetRatePct != null && overallTargetRatePct > 0 ? 100 / overallTargetRatePct : null;

  const combinedSimulatedRate =
    selectionFlow.length === 0
      ? 1
      : selectionFlow.reduce((acc, s) => {
          const pct = stepTargetRates[s.name] ?? 100;
          return acc * (Math.min(100, Math.max(0, pct)) / 100);
        }, 1);
  const predictedPassCount = totalValidApplicants * combinedSimulatedRate;
  const simulatorTooStrict =
    plannedNum != null &&
    plannedNum > 0 &&
    totalValidApplicants > 0 &&
    predictedPassCount < plannedNum;

  const savePlannedHireCount = useCallback(
    async (value: number | "") => {
      if (!orgId || !canEditPlan) return;
      const num = value === "" ? null : value;
      setSavingPlan(true);
      try {
        const { data, error } = await supabase.from("organizations").update({ planned_hire_count: num }).eq("id", orgId).select("id").maybeSingle();
        if (error || !data) throw new Error("保存できませんでした。プロフィール編集権限をご確認ください。");
        setPlannedHireCount(value);
        toast.success("計画入会人数を保存しました");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "保存に失敗しました");
      } finally {
        setSavingPlan(false);
      }
    },
    [orgId, canEditPlan]
  );

  const saveStepTargetRates = useCallback(
    async (rates: Record<string, number>) => {
      if (!orgId || !canEditPlan) return;
      setSavingPlan(true);
      try {
        const { data, error } = await supabase.from("organizations").update({ step_target_rates: rates }).eq("id", orgId).select("id").maybeSingle();
        if (error || !data) throw new Error("保存できませんでした。プロフィール編集権限をご確認ください。");
        setStepTargetRates(rates);
        toast.success("目標通過率を保存しました");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "保存に失敗しました");
      } finally {
        setSavingPlan(false);
      }
    },
    [orgId, canEditPlan]
  );

  const appsByLane = lanes.map((lane) => ({
    lane,
    apps: applications.filter((a) => getLaneId(a, selectionFlow) === lane.id),
  }));

  const handleManualAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (manualSubmitting) return;
    if (!orgId || !manualName.trim()) {
      toast.error("氏名は必須です");
      return;
    }
    setManualSubmitting(true);
    try {
      const { data, error } = await supabase
        .from("applications")
        .insert({
          user_id: null,
          organization_id: orgId,
          status: "active",
          current_step: manualStep,
          priority: manualPriority || null,
          manual_name: manualName.trim(),
          manual_university: manualUniversity.trim() || null,
          source: manualSource,
          applicant_message: null,
        })
        .select("id, user_id, organization_id, status, current_step, applicant_message, created_at, priority, manual_name, manual_university, source, pl_revision")
        .single();
      if (error) throw error;
      setApplications(prev => [
        { ...(data as ApplicationWithProfile), profiles: null },
        ...prev.filter(row => row.id !== data.id),
      ]);
      void loadApplications();
      setManualModalOpen(false);
      setManualName("");
      setManualUniversity("");
      setManualSource("その他");
      setManualStep("新規応募");
      setManualPriority("未設定");
      toast.success("候補者を追加しました");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "追加に失敗しました");
    } finally {
      setManualSubmitting(false);
    }
  };

  // 内部判定、ドラッグ、優先度変更の全経路で、表示していた版だけを更新する。
  const updateApplication = useCallback(async (
    app: ApplicationWithProfile,
    change: ApplicationChange,
  ) => {
    if (!orgId || app.organization_id !== orgId || !app.pl_revision) {
      toast.error("応募者情報を再読み込みしてください。");
      void loadApplications();
      return;
    }
    const { writes } = pending.current;
    if (writes.has(app.id)) return;
    writes.add(app.id);
    setUpdatingIds(new Set(writes));
    const replace = (row: ApplicationWithProfile) => setApplications(prev =>
      prev.map(a => a.id === app.id && a.pl_revision === app.pl_revision ? row : a)
    );
    replace({ ...app, ...change });
    try {
      const { data, error } = await supabase
        .from("applications")
        .update(change)
        .eq("organization_id", orgId)
        .eq("id", app.id)
        .eq("pl_revision", app.pl_revision)
        .neq("is_chat_only", true)
        .select("id, pl_revision")
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        replace(app);
        toast.error("他の人の更新または権限変更により保存できませんでした。最新の状態をご確認ください。");
        return;
      }
      replace({ ...app, ...change, pl_revision: data.pl_revision });
      toast.success("priority" in change ? "優先度を更新しました" : "ステータスを更新しました");
    } catch (error) {
      replace(app);
      console.error("application update failed", error);
      toast.error("選考情報を更新できませんでした。最新の状態をご確認ください。");
    } finally {
      writes.delete(app.id);
      setUpdatingIds(new Set(writes));
      ++readVersion.current;
      void loadApplications();
    }
  }, [orgId, loadApplications]);

  const saveReview=useCallback(async (app:ApplicationWithProfile,patch:{lane:string}|{memo:string})=>{
    const {writes}=pending.current;
    if (!orgId || app.organization_id!==orgId || writes.has(app.id)) return;
    writes.add(app.id);
    setUpdatingIds(new Set(writes));
    const old=app.review;
    try {
      const table=supabase.from("club_application_reviews");
      const query=old
        ? table.update({...patch,revision:old.revision+1}).eq("application_id",app.id).eq("revision",old.revision)
        : table.insert({...patch,application_id:app.id});
      const {data,error}=await query.select("lane,memo,revision").single();
      if(error||!data) throw new Error();
      setApplications(rows=>rows.map(a=>a.id===app.id?{...a,review:data as Review}:a));
      if("memo" in patch) setDetailId(null);
      toast.success("memo" in patch?"個人メモを保存しました":"内部判定を保存しました");
    } catch {
      toast.error("保存できませんでした。権限や他の担当者による更新を確認し、詳細を開き直してください。");
    } finally {
      writes.delete(app.id);
      setUpdatingIds(new Set(writes));
      ++readVersion.current;
      void loadApplications();
    }
  },[orgId,loadApplications]);

  const handleDragEnd = useCallback(
    ({ source, destination, draggableId }: DropResult) => {
      pending.current.dragging = false;
      if (destination && destination.droppableId !== source.droppableId) {
        const app = applications.find(a => a.id === draggableId);
        if (app) void saveReview(app,{lane:destination.droppableId});
      }
      if (pending.current.deferred) void loadApplications();
    },
    [applications, loadApplications, saveReview]
  );

  if (loading) {
    return (
      <div className="p-6 md:p-10">
        <div className="flex items-center justify-center py-20">
          <p className="text-graphite/70">読み込み中...</p>
        </div>
      </div>
    );
  }

  if (!ctxLoading && (hasNoMemberships || !isReady || !orgId)) {
    return (
      <div className="p-6 md:p-10">
        <div className="rounded-lg border border-rule border-l-4 border-l-seal bg-mist p-6 text-center">
          <p className="text-ink font-medium">管理できる団体がありません</p>
          <p className="text-graphite text-sm mt-1">
            プロフィール編集で団体を登録するか、既存団体への参加申請を行ってください。
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 md:p-10">
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-ink font-mincho">新歓・入会選考</h1>
          {orgName && (
            <p className="text-graphite text-sm mt-1">{orgName} の応募者を管理します</p>
          )}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Link
            href={withOrgQuery("/club/messages")}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-rule text-graphite hover:bg-mist font-medium text-sm transition-colors"
          >
            <Mail className="w-5 h-5" aria-hidden="true" />
            メッセージ一覧を開く
          </Link>
          <button
            type="button"
            onClick={() => setManualModalOpen(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border-2 border-dashed border-ink text-ink hover:bg-mist font-medium text-sm transition-colors"
          >
            <UserPlus className="w-5 h-5" aria-hidden="true" />
            ＋ 候補者を手動追加
          </button>
        </div>
      </div>

      {orgId && <Interviews key={orgId} org={orgId} apps={applications.map(a=>{
        const value=getLaneId(a,selectionFlow);
        return {...a,status:["accepted","rejected"].includes(value)?value:"active",current_step:lanes.find(l=>l.id===value)?.title??a.current_step};
      })} />}
      {/* ファネル分析ダッシュボード */}
      <div className="mb-6 rounded-xl border border-rule bg-paper p-5 shadow-sm">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 mb-4">
          <div>
            <p className="text-xs font-medium text-graphite/70 uppercase tracking-wider">応募者総数（有効）</p>
            <p className="text-2xl font-bold text-ink mt-1 font-numeric tabular-nums">{totalValidApplicants} 名</p>
            <p className="text-xs text-graphite/70 mt-0.5">不合格を除く選考中・保留・合格</p>
          </div>
          <div>
            <p className="text-xs font-medium text-graphite/70 uppercase tracking-wider">計画入会人数</p>
            <div className="flex items-center gap-2 mt-1">
              <input
                type="number"
                aria-label="計画入会人数"
                disabled={!canEditPlan || savingPlan}
                min={0}
                value={plannedHireCount === "" ? "" : plannedHireCount}
                onChange={(e) => {
                  const v = e.target.value;
                  setPlannedHireCount(v === "" ? "" : Math.max(0, parseInt(v, 10) || 0));
                }}
                onBlur={(e) => {
                  const v = e.target.value;
                  const num = v === "" ? "" : Math.max(0, parseInt(v, 10) || 0);
                  savePlannedHireCount(num);
                }}
                className="w-24 border border-rule rounded-lg px-3 py-2 text-lg font-bold bg-paper text-ink font-numeric focus:ring-1 focus:ring-ink"
              />
              <span className="text-graphite">名</span>
              {savingPlan && <span className="text-xs text-graphite/70">保存中...</span>}
            </div>
          </div>
          <div>
            <p className="text-xs font-medium text-graphite/70 uppercase tracking-wider">全体目標通過率</p>
            <p className="text-2xl font-bold text-ink mt-1 font-numeric tabular-nums">
              {overallTargetRatePct != null
                ? `${overallTargetRatePct.toFixed(1)}%${overallTargetMultiple != null ? `（${overallTargetMultiple.toFixed(1)}倍）` : ""}`
                : "—"}
            </p>
            {totalValidApplicants === 0 && (
              <p className="text-xs text-graphite/70 mt-0.5">応募者がいると計算されます</p>
            )}
          </div>
        </div>

        {/* 選考シミュレーター（アコーディオン） */}
        <div className="border-t border-rule pt-4">
          <button
            type="button"
            onClick={() => setSimulatorOpen((o) => !o)}
            className="flex items-center justify-between w-full text-left font-bold text-ink hover:bg-mist rounded-lg px-3 py-2 -mx-3 transition-colors"
          >
            <span className="flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-ink" aria-hidden="true" />
              選考シミュレーター
            </span>
            <ChevronDown
              className="w-5 h-5 text-graphite/70 transition-transform"
              style={{ transform: simulatorOpen ? "rotate(180deg)" : undefined }}
              aria-hidden="true"
            />
          </button>
          {simulatorOpen && (
            <div className="mt-4 space-y-4">
              <p className="text-sm text-graphite">
                {canEditPlan
                  ? "各ステップの目標通過率（%）を入力すると、総合予測通過率が計算されます。未入力は100%として計算します。"
                  : "計画入会人数と目標通過率の変更には、団体プロフィールの編集権限が必要です。"}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {selectionFlow.length === 0 ? (
                  <p className="text-graphite/70 text-sm">プロフィールで選考フローを設定すると、ここで目標通過率を入力できます。</p>
                ) : (
                  selectionFlow.map((step) => (
                    <div key={step.name}>
                      <label className="block text-xs font-medium text-graphite/70 mb-1">{step.name}（%）</label>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          aria-label={step.name + " 目標通過率"}
                          disabled={!canEditPlan || savingPlan}
                          min={0}
                          max={100}
                          value={stepTargetRates[step.name] ?? ""}
                          onChange={(e) => {
                            const v = e.target.value === "" ? "" : Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0));
                            setStepTargetRates(
                              v === "" ? (() => { const { [step.name]: _, ...r } = stepTargetRates; return r; })() : { ...stepTargetRates, [step.name]: v }
                            );
                          }}
                          onBlur={() => saveStepTargetRates(stepTargetRatesRef.current)}
                          placeholder="100"
                          className="w-20 border border-rule rounded-lg px-2 py-1.5 text-sm bg-paper text-ink font-numeric"
                        />
                        <span className="text-graphite/70">%</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
              <div className="flex flex-wrap items-center gap-4 pt-2">
                <p className="text-sm font-medium text-graphite">
                  総合予測通過率: <span className="font-bold text-ink font-numeric tabular-nums">{(combinedSimulatedRate * 100).toFixed(1)}%</span>
                  {totalValidApplicants > 0 && (
                    <span className="text-graphite/70 font-normal ml-1">
                      （予測通過人数: 約{Math.round(predictedPassCount)}名）
                    </span>
                  )}
                </p>
              </div>
              {simulatorTooStrict && (
                <div className="rounded-lg border border-rule border-l-4 border-l-seal bg-mist px-4 py-3">
                  <p className="text-sm font-medium text-ink">
                    ※各ステップの通過率が低すぎます。このままでは計画入会人数を下回る可能性があります。
                  </p>
                  <p className="text-xs text-graphite mt-1">
                    予測通過: 約{Math.round(predictedPassCount)}名 / 計画: {plannedNum}名
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <section className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex rounded-lg border border-rule overflow-hidden">
          {["カンバン","リスト"].map((label,i)=><button key={label} type="button" aria-pressed={list===!!i}
            onClick={()=>setList(!!i)} className={"px-4 py-2 font-bold text-sm "+(list===!!i?"bg-ink text-paper":"bg-paper text-ink")}>{label}</button>)}
        </div>
        {list && <select className="border border-rule rounded-lg px-3 py-2 text-sm" aria-label="判定で絞り込む" value={filter} onChange={e=>setFilter(e.target.value)}>
          <option value="">すべて（{applications.length}）</option>
          {appsByLane.map(({lane,apps})=><option key={lane.id} value={lane.id}>{lane.title}（{apps.length}）</option>)}
        </select>}
        <p className="text-sm text-graphite">判定と個人メモは団体内で共有され、応募者には表示・通知されません。</p>
      </section>
      {list ? <div className="rounded-lg border border-rule overflow-hidden text-sm">
        <div className="hidden md:grid grid-cols-[2fr_1fr_2fr] bg-mist p-3 gap-4 font-bold"><span>応募者・大学</span><span>内部判定</span><span>個人メモ</span></div>
        {applications.filter(a=>!filter||getLaneId(a,selectionFlow)===filter).map(a=>{
          const name=a.profiles?.display_name||a.manual_name||"名前未設定";
          const value=getLaneId(a,selectionFlow);
          return <div key={a.id} data-testid={"review-"+a.id} className="grid grid-cols-[1fr_auto] md:grid-cols-[2fr_1fr_2fr] gap-3 md:gap-4 items-center border-t border-rule p-3 bg-paper">
            <button className="text-left min-w-0 break-all" onClick={()=>openDetails(a)}>
              <strong>{name}</strong>{unreadApplicationIds.has(a.id)&&<span className="ml-2 text-xs text-seal">未読</span>}
              <span className="block text-xs text-graphite">{a.profiles?.university||a.manual_university} · {formatAppDate(a.created_at)}</span>
            </button>
            <div className="min-w-0">
              <div data-testid="verdict" aria-live="polite" className="sr-only"><span>{lanes.find(l=>l.id===value)?.title}</span></div>
              <select aria-label={name+" の内部判定"} disabled={updatingIds.has(a.id)} value={value} onChange={e=>void saveReview(a,{lane:e.target.value})}
                className={"border rounded-md text-sm font-bold p-2 w-full max-w-[10rem] "+(value==="hold"?"bg-amber-50 text-amber-900":value==="rejected"?"bg-red-50 text-red-900":value==="accepted"?"bg-emerald-50 text-emerald-900":"bg-paper")}>
                {lanes.map(l=><option key={l.id} value={l.id}>{l.title}</option>)}
              </select>
            </div>
            <button aria-label="個人メモ" className="col-span-2 md:col-span-1 text-left min-w-0 break-all" onClick={()=>openDetails(a)}>
              <span className="line-clamp-2">{a.review?.memo||"＋ 個人メモ"}</span>
            </button>
          </div>;
        })}
        {!(filter?appsByLane.find(x=>x.lane.id===filter)?.apps.length:applications.length)&&<p className="p-6 text-center">該当する応募者はいません。</p>}
      </div> :
      <div className="overflow-x-auto pb-4 -mx-2">
        <DragDropContext
          onBeforeCapture={() => { pending.current.dragging = true; }}
          onDragEnd={handleDragEnd}
        >
          <div className="flex gap-4 min-w-max px-2">
            {appsByLane.map(({ lane, apps }, laneIdx) => {
              const isAccepted = lane.id === "accepted";
              const isClosed = lane.id === "rejected" || lane.id === "no_reply";
              const tint = !isAccepted && !isClosed ? funnelTint(laneIdx) : null;
              const tintIsLight = tint != null && funnelTintIsLight(laneIdx);

              const underperforming = (() => {
                if (isAccepted || isClosed || lane.id === "new") return false;
                const rate = stepTargetRates[lane.id];
                if (rate == null || totalValidApplicants === 0) return false;
                const prevLaneIdx = laneIdx - 1;
                if (prevLaneIdx < 0) return false;
                const prevApps = appsByLane[prevLaneIdx]?.apps.length ?? 0;
                const expected = Math.floor(prevApps * (rate / 100));
                return apps.length < expected * 0.9;
              })();

              return (
                <div
                  key={lane.id} data-testid={"lane-"+lane.id}
                  className="w-[300px] flex-shrink-0 rounded-xl border border-rule bg-mist overflow-hidden flex flex-col"
                >
                  <div
                    className={`px-4 py-3 border-b border-rule bg-paper shrink-0 border-l-4 ${
                      isAccepted ? "border-l-ink" : isClosed ? "border-l-rule" : ""
                    }`}
                    style={tint ? { borderLeftColor: tint } : undefined}
                  >
                    <h2 className="font-bold text-sm flex items-center gap-2 flex-wrap">
                      {isAccepted && <CheckCircle2 className="w-[18px] h-[18px] text-ink shrink-0" aria-hidden="true" />}
                      {lane.id === "rejected" && <XCircle className="w-[18px] h-[18px] text-graphite/70 shrink-0" aria-hidden="true" />}
                      {lane.id === "no_reply" && <Clock className="w-[18px] h-[18px] text-graphite/70 shrink-0" aria-hidden="true" />}
                      <span className={isClosed ? "text-graphite" : "text-ink"}>{lane.title}</span>
                      {underperforming && (
                        <AlertTriangle
                          className="w-[14px] h-[14px] text-graphite shrink-0"
                          aria-label="想定より通過人数が少ない状態です"
                        />
                      )}
                      <span
                        className={`inline-flex items-center justify-center min-w-[1.75rem] px-1.5 py-0.5 rounded-full text-xs font-bold font-numeric tabular-nums ${
                          isClosed ? "bg-mist text-graphite border border-rule" : ""
                        }`}
                        style={
                          !isClosed
                            ? {
                                backgroundColor: isAccepted ? "#002B5C" : tint ?? undefined,
                                color: isAccepted ? "#FFFFFF" : tintIsLight ? "#002B5C" : "#FFFFFF",
                              }
                            : undefined
                        }
                      >
                        （{apps.length}）
                      </span>
                    </h2>
                  </div>
                  <Droppable droppableId={lane.id}>
                    {(droppableProvided) => (
                      <div
                        ref={droppableProvided.innerRef}
                        {...droppableProvided.droppableProps}
                        className="p-3 space-y-3 max-h-[calc(100vh-280px)] overflow-y-auto flex-1 min-h-[80px]"
                      >
                        {apps.map((app, index) => {
                          const isProofLoop = !!app.user_id;
                          const displayName = isProofLoop && app.profiles
                            ? app.profiles.display_name || "（名前未設定）"
                            : (app.manual_name || "（名前未設定）");
                          const displaySub = isProofLoop && app.profiles
                            ? [app.profiles.university, app.profiles.faculty].filter(Boolean).join(" · ") || "—"
                            : (app.manual_university || "—");
                          const displayMeta = isProofLoop && app.profiles
                            ? `入学年度: ${app.profiles.enrollment_year || "—"} · 応募日: ${formatAppDate(app.created_at)}`
                            : `応募日: ${formatAppDate(app.created_at)}`;
                          return (
                            <Draggable key={app.id} draggableId={app.id} index={index} isDragDisabled={updatingIds.has(app.id)}>
                              {(draggableProvided, snapshot) => (
                                <div
                                  ref={draggableProvided.innerRef} data-testid={"card-"+app.id}
                                  {...draggableProvided.draggableProps}
                                  className={`rounded-lg border border-rule border-l-4 bg-paper transition-shadow flex ${
                                    isAccepted ? "border-l-ink" : ""
                                  } ${
                                    snapshot.isDragging
                                      ? "shadow-xl opacity-95 scale-[1.02] ring-2 ring-ink/30 z-50"
                                      : "shadow-sm hover:shadow-md"
                                  }`}
                                  style={buildDragCardStyle(
                                    draggableProvided.draggableProps.style,
                                    snapshot,
                                    !isAccepted && !isClosed && tint ? { borderLeftColor: tint } : undefined
                                  )}
                                >
                                  <div
                                    {...draggableProvided.dragHandleProps}
                                    className="flex-shrink-0 p-2 self-start cursor-grab active:cursor-grabbing text-graphite/70 hover:text-graphite touch-none"
                                    onClick={(e) => e.stopPropagation()}
                                    aria-label="ドラッグして移動"
                                  >
                                    <GripVertical className="w-5 h-5" aria-hidden="true" />
                                  </div>
                                  <div
                                    className="flex-1 min-w-0 p-3 pr-4 pt-3 cursor-pointer relative"
                                    onClick={() => openDetails(app)}
                                  >
                                    <div className="absolute top-2 right-2 flex items-center gap-1.5">
                                      {unreadApplicationIds.has(app.id) && (
                                        <span className="relative flex h-2.5 w-2.5 shrink-0" title="未読メッセージあり">
                                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ink opacity-75" />
                                          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-ink" />
                                        </span>
                                      )}
                                      <span className={`text-xs font-medium px-2 py-0.5 rounded ${priorityBadgeClass(app.priority)}`}>
                                        {app.priority || "未設定"}
                                      </span>
                                    </div>
                                    {!isProofLoop && app.source && (
                                      <span className="inline-block text-xs font-medium px-2 py-0.5 rounded bg-mist text-graphite border border-rule mt-1">
                                        {app.source}
                                      </span>
                                    )}
                                    <p className="font-medium text-ink truncate pr-16">
                                      {displayName}
                                    </p>
                                    <p className="text-xs text-graphite/70 mt-1 line-clamp-2">
                                      {displaySub}
                                    </p>
                                    <p className="text-xs text-graphite/70 mt-0.5">
                                      {displayMeta}
                                    </p>
                                    <button className="text-xs text-left mt-2 text-ink line-clamp-2 break-all" type="button">{app.review?.memo||"＋ 個人メモ"}</button>
                                    <div className="mt-3 pt-3 border-t border-rule" onClick={(e) => e.stopPropagation()}>
                                      <label className="block text-xs font-medium text-graphite/70 mb-1">ステータス変更</label>
                                      <select
                                        value={getLaneId(app, selectionFlow)}
                                        onChange={(e) => void saveReview(app,{lane:e.target.value})}
                                        disabled={updatingIds.has(app.id)}
                                        className="w-full text-sm border border-rule rounded-md px-2 py-1.5 bg-paper text-ink focus:ring-1 focus:ring-ink"
                                      >
                                        {lanes.map((l) => (
                                          <option key={l.id} value={l.id}>
                                            {l.title}
                                          </option>
                                        ))}
                                      </select>
                                      {updatingIds.has(app.id) && (
                                        <p className="text-xs text-ink mt-1">更新中...</p>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              )}
                            </Draggable>
                          );
                        })}
                        {droppableProvided.placeholder}
                      </div>
                    )}
                  </Droppable>
                </div>
              );
            })}
          </div>
        </DragDropContext>
      </div>}

      {/* 応募者詳細モーダル */}
      {detailApp && (
        <>
          <div
            role="presentation"
            aria-hidden
            className="fixed inset-0 z-[200] bg-black/50"
            onClick={closeDetails}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="applicant-detail-title"
            className="fixed left-1/2 top-1/2 z-[210] w-[min(520px,92vw)] max-h-[90vh] -translate-x-1/2 -translate-y-1/2 bg-paper border border-rule rounded-xl shadow-xl overflow-hidden flex flex-col"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-rule">
              <h3 id="applicant-detail-title" className="text-lg font-bold text-ink">
                応募者詳細
              </h3>
              <button
                type="button"
                aria-label="閉じる"
                onClick={closeDetails}
                className="p-2 rounded-lg text-graphite hover:bg-mist transition-colors"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <div className="px-6 py-4 overflow-y-auto flex-1 space-y-6">
              <div className="p-3 rounded-lg bg-mist">
                <label className="text-sm font-bold" htmlFor="private-note">個人メモ（採用担当者のみ）</label>
                <p className="text-xs my-1">{detailApp.profiles?.display_name || detailApp.manual_name} さんのメモは応募者に送信されません。</p>
                <textarea id="private-note" className="w-full border border-rule p-2 rounded bg-paper" rows={4} value={draft} maxLength={4000} onChange={e=>setDraft(e.target.value)}/>
                <button type="button" disabled={updatingIds.has(detailApp.id)||draft===(original?.memo??"")} onClick={()=>void saveReview({...detailApp,review:original},{memo:draft})}
                  className="bg-ink text-paper text-sm rounded px-4 py-2 disabled:opacity-50">メモを保存</button>
              </div>
              {/* 優先度変更 */}
              <div>
                <h4 className="text-sm font-bold text-ink mb-2">優先度</h4>
                <select
                  value={detailApp.priority ?? "未設定"}
                  disabled={updatingIds.has(detailApp.id)}
                  onChange={(e) => void updateApplication(detailApp, { priority: e.target.value })}
                  className="w-full text-sm border border-rule rounded-lg px-3 py-2 bg-paper text-ink focus:ring-1 focus:ring-ink"
                >
                  {PRIORITY_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <h4 className="text-sm font-bold text-ink mb-2">プロフィール</h4>
                {detailApp.user_id && detailApp.profiles ? (
                  <dl className="rounded-lg border border-rule bg-mist divide-y divide-rule">
                    <div className="px-4 py-2 flex justify-between gap-4">
                      <dt className="text-graphite/70 text-sm">氏名</dt>
                      <dd className="text-ink text-sm font-medium">{detailApp.profiles.display_name ?? "—"}</dd>
                    </div>
                    <div className="px-4 py-2 flex justify-between gap-4">
                      <dt className="text-graphite/70 text-sm">メール</dt>
                      <dd className="text-graphite text-sm">{detailApp.profiles.email ?? "—"}</dd>
                    </div>
                    <div className="px-4 py-2 flex justify-between gap-4">
                      <dt className="text-graphite/70 text-sm">大学名</dt>
                      <dd className="text-graphite text-sm">{detailApp.profiles.university ?? "—"}</dd>
                    </div>
                    <div className="px-4 py-2 flex justify-between gap-4">
                      <dt className="text-graphite/70 text-sm">学部・学科</dt>
                      <dd className="text-graphite text-sm">{detailApp.profiles.faculty ?? "—"}</dd>
                    </div>
                    <div className="px-4 py-2 flex justify-between gap-4">
                      <dt className="text-graphite/70 text-sm">入学年度</dt>
                      <dd className="text-graphite text-sm">{detailApp.profiles.enrollment_year ?? "—"}</dd>
                    </div>
                    <div className="px-4 py-2 flex justify-between gap-4">
                      <dt className="text-graphite/70 text-sm">応募日</dt>
                      <dd className="text-graphite text-sm">{formatAppDate(detailApp.created_at)}</dd>
                    </div>
                  </dl>
                ) : (
                  <dl className="rounded-lg border border-rule bg-mist divide-y divide-rule">
                    <div className="px-4 py-2 flex justify-between gap-4">
                      <dt className="text-graphite/70 text-sm">氏名</dt>
                      <dd className="text-ink text-sm font-medium">{detailApp.manual_name ?? "—"}</dd>
                    </div>
                    <div className="px-4 py-2 flex justify-between gap-4">
                      <dt className="text-graphite/70 text-sm">大学・学年など</dt>
                      <dd className="text-graphite text-sm">{detailApp.manual_university ?? "—"}</dd>
                    </div>
                    <div className="px-4 py-2 flex justify-between gap-4">
                      <dt className="text-graphite/70 text-sm">流入経路</dt>
                      <dd className="text-graphite text-sm">{detailApp.source ?? "—"}</dd>
                    </div>
                    <div className="px-4 py-2 flex justify-between gap-4">
                      <dt className="text-graphite/70 text-sm">追加日</dt>
                      <dd className="text-graphite text-sm">{formatAppDate(detailApp.created_at)}</dd>
                    </div>
                  </dl>
                )}
              </div>
              <div>
                <h4 className="text-sm font-bold text-ink mb-2">志望動機・自己PR</h4>
                <div className="rounded-lg border border-rule bg-mist p-4">
                  <p className="text-graphite text-sm whitespace-pre-wrap">
                    {detailApp.applicant_message?.trim() || "（未入力）"}
                  </p>
                </div>
              </div>

              {/* メッセージ履歴・連絡（ProofLoop応募者のみ） */}
              <div>
                <h4 className="text-sm font-bold text-ink mb-2">メッセージ履歴・連絡</h4>
                {!detailApp.user_id ? (
                  <div className="rounded-lg border border-rule border-l-4 border-l-ink bg-mist p-4">
                    <p className="text-ink text-sm">
                      ※外部からの応募者のため、システム内メッセージは利用できません。LINE等で直接ご連絡ください。
                    </p>
                  </div>
                ) : userId ? (
                  <ChatRoom
                    applicationId={detailApp.id}
                    userId={userId}
                    viewerIsClub
                    onMarkedAsRead={onMarkedAsRead}
                    placeholder="面接日程・Zoomリンク・合否連絡などを入力..."
                    fillHeight={false}
                  />
                ) : null}
              </div>
            </div>
          </div>
        </>
      )}

      {/* 候補者手動追加モーダル */}
      {manualModalOpen && (
        <>
          <div
            role="presentation"
            aria-hidden
            className="fixed inset-0 z-[200] bg-black/50"
            onClick={() => !manualSubmitting && setManualModalOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="manual-add-title"
            className="fixed left-1/2 top-1/2 z-[210] w-[min(440px,92vw)] max-h-[90vh] -translate-x-1/2 -translate-y-1/2 bg-paper border border-rule rounded-xl shadow-xl overflow-hidden flex flex-col"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-rule">
              <h3 id="manual-add-title" className="text-lg font-bold text-ink">
                候補者を手動追加
              </h3>
              <button
                type="button"
                aria-label="閉じる"
                onClick={() => !manualSubmitting && setManualModalOpen(false)}
                disabled={manualSubmitting}
                className="p-2 rounded-lg text-graphite hover:bg-mist transition-colors disabled:opacity-50"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleManualAddSubmit} className="px-6 py-4 overflow-y-auto space-y-4">
              <div>
                <label htmlFor="manual-name" className="block text-sm font-bold text-ink mb-1">
                  氏名 <span className="text-ink font-normal">（必須）</span>
                </label>
                <Input
                  id="manual-name"
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  placeholder="例: 山田 太郎"
                  required
                  className="w-full"
                />
              </div>
              <div>
                <label htmlFor="manual-university" className="block text-sm font-bold text-ink mb-1">
                  大学・学年など <span className="text-graphite/70 font-normal">任意</span>
                </label>
                <Input
                  id="manual-university"
                  value={manualUniversity}
                  onChange={(e) => setManualUniversity(e.target.value)}
                  placeholder="例: 〇〇大学 2年"
                  className="w-full"
                />
              </div>
              <div>
                <label htmlFor="manual-source" className="block text-sm font-bold text-ink mb-1">
                  流入経路
                </label>
                <select
                  id="manual-source"
                  value={manualSource}
                  onChange={(e) => setManualSource(e.target.value)}
                  className="w-full border border-rule rounded-lg px-3 py-2 bg-paper text-ink focus:ring-1 focus:ring-ink"
                >
                  {SOURCE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="manual-step" className="block text-sm font-bold text-ink mb-1">
                  初期ステップ
                </label>
                <select
                  id="manual-step"
                  value={manualStep}
                  onChange={(e) => setManualStep(e.target.value)}
                  className="w-full border border-rule rounded-lg px-3 py-2 bg-paper text-ink focus:ring-1 focus:ring-ink"
                >
                  <option value="新規応募">新規応募</option>
                  {selectionFlow.map((s) => (
                    <option key={s.name} value={s.name}>{s.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="manual-priority" className="block text-sm font-bold text-ink mb-1">
                  優先度
                </label>
                <select
                  id="manual-priority"
                  value={manualPriority}
                  onChange={(e) => setManualPriority(e.target.value)}
                  className="w-full border border-rule rounded-lg px-3 py-2 bg-paper text-ink focus:ring-1 focus:ring-ink"
                >
                  {PRIORITY_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
              <div className="flex gap-3 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setManualModalOpen(false)}
                  disabled={manualSubmitting}
                  className="flex-1"
                >
                  キャンセル
                </Button>
                <Button type="submit" variant="primary" disabled={manualSubmitting} className="flex-1">
                  {manualSubmitting ? "追加中..." : "追加する"}
                </Button>
              </div>
            </form>
          </div>
        </>
      )}
    </div>
  );
}
