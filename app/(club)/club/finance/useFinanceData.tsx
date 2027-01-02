"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { useClubSync } from "@/lib/clubSync";
import { DEFAULT_CATEGORIES, defaultPeriodForDate } from "@/lib/finance/defaults";
import type {
  FinanceBudget, FinanceCategory, FinancePeriod, FinanceProject, FinanceTransaction,
} from "@/lib/finance/types";

type Page = "ledger" | "budget" | "settings" | "report";
export type Versioned<T> = T & { pl_revision: number };
export type Entry = Versioned<FinanceTransaction>;
type Snapshot = {
  periods: Versioned<FinancePeriod>[];
  categories: Versioned<FinanceCategory>[];
  projects: Versioned<FinanceProject>[];
  budgets: Versioned<FinanceBudget>[];
  txns: Entry[];
  canManage: boolean;
};

class FinanceUnavailable extends Error {}

export async function readFinance(orgId: string, page: Page): Promise<Snapshot> {
  const { data, error } = await supabase.rpc("pl_finance_snapshot", { p_org: orgId, p_page: page });
  if (error && error.code !== "42501") throw error;
  if (error || data?.canManage !== true) throw new FinanceUnavailable();
  return data;
}

// Migration 027 enforces a unique active name for each organization. If two
// managers race, keep the winner's rows and reload instead of overwriting them.
async function initialize(orgId: string, snapshot: Snapshot) {
  if (!snapshot.periods.length) {
    const { error } = await supabase.from("finance_periods").insert({
      organization_id: orgId, ...defaultPeriodForDate(new Date()), opening_balance: 0,
    });
    if (error && error.code !== "23505") throw error;
  }
  if (!snapshot.categories.length) {
    const rows = DEFAULT_CATEGORIES.map((c, i) => ({ organization_id: orgId, ...c, sort_order: i }));
    const { error } = await supabase.from("finance_categories").insert(rows);
    if (error && error.code !== "23505") throw error;
  }
}

export function useFinanceData(orgId: string | null, page: Page) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [failed, setFailed] = useState(false);
  const [denied, setDenied] = useState(false);
  const serial = useRef(0);
  const load = useCallback(async () => {
    if (!orgId) return;
    const request = ++serial.current;
    try {
      let next = await readFinance(orgId, page);
      if (request !== serial.current) return;
      if (page === "ledger" && next.canManage && (!next.periods.length || !next.categories.length)) {
        await initialize(orgId, next);
        next = await readFinance(orgId, page);
        if (!next.periods.length || !next.categories.length) throw new Error("初期設定に失敗しました");
      }
      if (request !== serial.current) return;
      setDenied(false);
      setSnapshot(next);
      setFailed(false);
    } catch (error) {
      if (request !== serial.current) return;
      if (error instanceof FinanceUnavailable) {
        setSnapshot(null);
        setDenied(true);
      }
      setFailed(true);
    }
  }, [orgId, page]);
  useEffect(() => {
    void load();
    return () => { serial.current++; };
  }, [load]);
  useClubSync(orgId, "finance", load);
  const warning = denied ? (
    <p role="alert" className="p-6 text-graphite">会計は代表と会計担当者のみ利用できます。</p>
  ) : failed ? (
    <div role="alert" className="p-4 border border-seal rounded-lg text-sm my-3">
      最新の会計データを取得できませんでした。
      <button type="button" className="underline" onClick={load}>再読込</button>
    </div>
  ) : null;
  return {
    loading: !snapshot && !failed, failed, warning, load,
    canManage: snapshot?.canManage ?? false, periods: snapshot?.periods ?? [],
    period: snapshot?.periods[0] ?? null, categories: snapshot?.categories ?? [],
    projects: snapshot?.projects ?? [], budgets: snapshot?.budgets ?? [], txns: snapshot?.txns ?? [],
  };
}

export function reportWriteError(error: unknown) {
  const e = error as { code?: string; message?: string } | null;
  if (e?.message === "finance_paid_locked") {
    toast.error("精算済みの立替の金額・収支区分・所属団体・会計期間は変更できません。");
  } else if (e?.message === "finance_outside_period") {
    toast.error("会計期間内の日付を入力してください。");
  } else if (e?.message === "finance_conflict" || e?.code === "23505" || e?.code === "PGRST116") {
    toast.error("他の担当者による変更や重複があります。最新の内容を確認してください。");
  } else if (e?.message === "fee_category_missing") {
    toast.error("「支払手数料」の費目がないため、取引は保存していません。会計設定を確認してください。");
  } else if (e?.code === "42501") {
    toast.error("会計の編集権限を確認してください。");
  } else {
    toast.error("変更を確認できませんでした。再読込して保存状況を確認してください。");
  }
}
