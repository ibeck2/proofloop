"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { toast } from "sonner";
import { Button, Input } from "@/components/ui";
import { useClubOrganization } from "@/contexts/ClubOrganizationContext";
import type { FinanceCategory, FinanceKind } from "@/lib/finance/types";
import { useFinanceData, reportWriteError } from "./useFinanceData";

const CATEGORY_KINDS: FinanceKind[] = ["income", "expense"];
const CATEGORY_KIND_LABEL: Record<FinanceKind, string> = {
  income: "収入",
  expense: "支出",
};

type Draft = {
  category: FinanceCategory;
  periodId: string;
  id: string | null;
  revision: number | null;
  amount: string;
};

export default function FinanceBudgetContent() {
  const {
    loading: ctxLoading,
    activeOrgId: orgId,
    activeOrgName: orgName,
    hasNoMemberships,
    isReady,
  } = useClubOrganization();

  const { period, categories: allCategories, budgets, canManage, loading, failed, warning, load } = useFinanceData(orgId, "budget");
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const changes = Object.values(drafts);
  const byCategory = new Map(budgets.map(b => [b.category_id, b]));
  const active = allCategories.filter(c => !c.is_archived);
  // Keep a draft visible even when someone archives its category.
  const categories = [...active, ...changes.filter(d => !active.some(c => c.id === d.category.id)).map(d => d.category)];
  const stale = (draft: Draft) => {
    const current = byCategory.get(draft.category.id);
    return period?.id !== draft.periodId || !active.some(c => c.id === draft.category.id)
      || (current?.id ?? null) !== draft.id || (current?.pl_revision ?? null) !== draft.revision;
  };
  const discard = (id: string) => setDrafts(prev => {
    const next = { ...prev };
    delete next[id];
    return next;
  });
  const change = (category: FinanceCategory, amount: string) => {
    if (!period || busy.current) return;
    const row = byCategory.get(category.id);
    if (amount === String(row?.planned_amount ?? "")) {
      discard(category.id);
      return;
    }
    setDrafts(prev => ({
      ...prev,
      [category.id]: {
        ...(prev[category.id] ?? {
          category, periodId: period.id, id: row?.id ?? null, revision: row?.pl_revision ?? null,
        }),
        amount,
      },
    }));
  };

  const handleSave = async () => {
    if (!orgId || !period || period.is_closed || !canManage || busy.current || failed || !changes.length || changes.some(stale)) return;
    const rows = changes.map(d => ({
      category_id: d.category.id, id: d.id, revision: d.revision, amount: Number(d.amount),
    }));
    if (rows.some(r => !Number.isInteger(r.amount) || r.amount < 0 || r.amount > 2147483647)) {
      toast.error("予算は0以上の整数で入力してください。");
      return;
    }
    busy.current = true;
    setSaving(true);
    try {
      const { error } = await supabase.rpc("pl_finance_save_budgets", {
        p_org: orgId, p_period: period.id, p_rows: rows,
      });
      if (error) throw error;
      toast.success("予算を保存しました");
      setDrafts({});
    } catch (error) {
      reportWriteError(error);
    } finally {
      await load();
      busy.current = false;
      setSaving(false);
    }
  };

  if (ctxLoading) {
    return (
      <div className="p-6 md:p-10">
        <p className="text-graphite/70 py-20 text-center">読み込み中...</p>
      </div>
    );
  }
  if (hasNoMemberships || !isReady || !orgId) {
    return (
      <div className="p-6 md:p-10">
        <div className="rounded-lg border border-rule border-l-4 border-l-seal bg-mist p-6 text-center">
          <p className="text-ink font-medium">管理できる団体がありません</p>
        </div>
      </div>
    );
  }
  if (loading) {
    return (
      <div className="p-6 md:p-10">
        <p className="text-graphite/70 py-20 text-center">読み込み中...</p>
      </div>
    );
  }

  return (
    <div className="p-6 md:p-10">
      {warning}
      {period?.is_closed && <p className="text-sm mb-4">締め済みのため閲覧のみです。</p>}
      <div className="mb-6">
        <Link
          href={`/club/finance?orgId=${orgId}`}
          className="inline-flex items-center gap-1 text-sm text-graphite hover:text-ink"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          会計・財務に戻る
        </Link>
        <h1 className="text-2xl font-bold text-ink font-mincho mt-2">予算</h1>
        <p className="text-graphite text-sm mt-1">
          {orgName}
          {period && `・${period.name}`}
        </p>
        {!canManage && (
          <p className="text-graphite text-xs mt-2">閲覧のみ可能です（編集には会計担当の権限が必要です）。</p>
        )}
      </div>

      {!period && failed ? null : !period ? (
        <div className="rounded-lg border border-rule bg-mist p-6 text-center">
          <p className="text-ink font-medium">会計はまだ初期設定されていません</p>
          <p className="text-graphite text-sm mt-1">会計担当が「会計・財務」ページに最初にアクセスすると自動で初期設定されます。</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
            {CATEGORY_KINDS.map((kind) => (
              <div key={kind} className="rounded-xl border border-rule bg-paper p-4">
                <h2 className="text-sm font-bold text-ink mb-3">{CATEGORY_KIND_LABEL[kind]}費目の予算</h2>
                <div className="space-y-2">
                  {categories
                    .filter((c) => c.kind === kind)
                    .map((cat) => (
                      <div key={cat.id} className="flex flex-wrap items-center justify-between gap-3">
                        <span className="text-sm text-ink">{cat.name}</span>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="text-xs text-graphite">¥</span>
                          <Input
                            type="number"
                            aria-label={cat.name}
                            min={0}
                            value={drafts[cat.id]?.amount ?? String(byCategory.get(cat.id)?.planned_amount ?? "")}
                            onChange={(e) => change(cat, e.target.value)}
                            disabled={!canManage || saving || period.is_closed}
                            className="text-sm text-right font-numeric tabular-nums w-32"
                          />
                        </div>
                        {drafts[cat.id] && stale(drafts[cat.id]) && (
                          <div role="alert" className="basis-full text-sm text-seal">
                            他の担当者による変更があります。
                            最新の金額 {byCategory.get(cat.id)?.planned_amount?.toLocaleString("ja-JP") ?? "未登録"}
                            <button className="ml-2 underline" onClick={() => discard(cat.id)} disabled={saving}>入力を取り消して最新に戻す</button>
                          </div>
                        )}
                      </div>
                    ))}
                  {categories.filter((c) => c.kind === kind).length === 0 && (
                    <p className="text-graphite/70 text-sm">費目がまだありません。</p>
                  )}
                </div>
              </div>
            ))}
          </div>

          {canManage && (
            <Button variant="primary" onClick={handleSave} disabled={saving || failed || period.is_closed || !changes.length || changes.some(stale)}>
              {saving ? "保存中..." : "保存"}
            </Button>
          )}
        </>
      )}
    </div>
  );
}
