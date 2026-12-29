"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Download } from "lucide-react";
import { readFinance, useFinanceData } from "./useFinanceData";
import { supabase } from "@/lib/supabase";
import { toast } from "sonner";
import { Button } from "@/components/ui";
import { useClubOrganization } from "@/contexts/ClubOrganizationContext";
import { aggregateByCategory, summarize, buildLedgerRows, type CategoryAggregate } from "@/lib/finance/aggregate";
import { buildFinanceWorkbookBlob, reportFileName, type FinanceReportData } from "@/lib/finance/xlsx";

function yen(n: number): string { return `¥${n.toLocaleString("ja-JP")}`; }

export default function FinanceReportContent() {
  const { loading: ctxLoading, activeOrgId: orgId, activeOrgName: orgName, isReady, hasNoMemberships } = useClubOrganization();
  const { period, categories, txns, budgets, loading, failed, warning, canManage, load } = useFinanceData(orgId, "report");
  const [exporting, setExporting] = useState(false);

  const attempt = useRef(0);
  useEffect(() => () => { attempt.current++; }, [orgId, canManage]);

  const agg = useMemo(() => aggregateByCategory(categories, txns, budgets), [categories, txns, budgets]);
  const income = agg.filter((a) => a.kind === "income");
  const expense = agg.filter((a) => a.kind === "expense");
  const summary = period ? summarize(period.opening_balance, txns) : null;

  const handleExport = async () => {
    if (!period || !summary || !orgId || failed || exporting || !canManage) return;
    const ticket = ++attempt.current;
    setExporting(true);
    try {
      // Use a fresh, authorized snapshot even during the gap between two sync checks.
      const latest = await readFinance(orgId, "report");
      if (attempt.current !== ticket) return;
      const current = latest.periods[0];
      if (!current || current.id !== period.id) {
        toast.error("会計期間が変わりました。内容を確認し、もう一度出力してください。");
        await load();
        return;
      }
      const totals = aggregateByCategory(latest.categories, latest.txns, latest.budgets);
      const data: FinanceReportData = {
        orgName: orgName ?? "団体",
        period: current,
        summary: summarize(current.opening_balance, latest.txns),
        incomeRows: totals.filter((row) => row.kind === "income"),
        expenseRows: totals.filter((row) => row.kind === "expense"),
        ledgerRows: buildLedgerRows(current.opening_balance, latest.txns, latest.categories, latest.projects),
      };
      const blob = await buildFinanceWorkbookBlob(data);
      if (attempt.current !== ticket) return;
      const { data: access, error } = await supabase.rpc("club_sync_v86", { p_org: orgId });
      if (attempt.current !== ticket) return;
      if (error || !access?.access?.finance) {
        toast.error("会計の出力権限を確認できませんでした。");
        await load();
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = reportFileName(data.orgName, current.name);
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      if (attempt.current !== ticket) return;
      toast.error("Excelを出力できませんでした。会計権限と接続を確認してください。");
      await load();
    } finally {
      setExporting(false);
    }
  };

  if (ctxLoading) return <div className="p-6 md:p-10"><p className="text-graphite/70 py-20 text-center">読み込み中...</p></div>;
  if (hasNoMemberships || !isReady || !orgId) {
    return <div className="p-6 md:p-10"><div className="rounded-lg border border-rule bg-mist p-6 text-center text-graphite">会計データがありません。</div></div>;
  }
  if (loading) return <div className="p-6 md:p-10"><p className="text-graphite/70 py-20 text-center">読み込み中...</p></div>;
  if (failed && !period) return warning;
  if (!period || !summary) {
    return <div className="p-6 md:p-10"><div className="rounded-lg border border-rule bg-mist p-6 text-center text-graphite">会計データがありません。</div></div>;
  }

  const Table = ({ title, rows, totalLabel, total }: { title: string; rows: CategoryAggregate[]; totalLabel: string; total: number }) => (
    <div className="rounded-xl border border-rule bg-paper overflow-x-auto mb-6">
      <div className="px-4 py-2 bg-mist font-bold text-ink">{title}</div>
      <table className="w-full text-sm min-w-[520px]">
        <thead className="text-graphite">
          <tr>
            <th className="text-left px-3 py-2">費目</th>
            <th className="text-right px-3 py-2">予算</th>
            <th className="text-right px-3 py-2">実績</th>
            <th className="text-right px-3 py-2">差額</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.category_id} className="border-t border-rule">
              <td className="px-3 py-2">{r.category_name}</td>
              <td className="px-3 py-2 text-right font-numeric tabular-nums">{yen(r.planned)}</td>
              <td className="px-3 py-2 text-right font-numeric tabular-nums">{yen(r.actual)}</td>
              <td className="px-3 py-2 text-right font-numeric tabular-nums">{yen(r.diff)}</td>
            </tr>
          ))}
          <tr className="border-t border-rule bg-mist font-bold">
            <td className="px-3 py-2">{totalLabel}</td>
            <td></td>
            <td className="px-3 py-2 text-right font-numeric tabular-nums">{yen(total)}</td>
            <td></td>
          </tr>
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="p-6 md:p-10">
      {warning}
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-ink font-mincho">集計・レポート</h1>
          <p className="text-graphite text-sm mt-1">{orgName}・{period.name}</p>
          <Link href={`/club/finance?orgId=${orgId}`} className="text-sm text-ink underline">← 出納帳に戻る</Link>
        </div>
        <Button variant="primary" onClick={handleExport} disabled={exporting || failed} className="inline-flex items-center gap-2">
          <Download className="w-5 h-5" aria-hidden="true" />{exporting ? "生成中..." : "Excelで出力"}
        </Button>
      </div>

      <Table title="収入の部" rows={income} totalLabel="収入合計" total={summary.incomeTotal} />
      <Table title="支出の部" rows={expense} totalLabel="支出合計" total={summary.expenseTotal} />

      <div className="rounded-xl border border-rule bg-paper p-4 grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div><p className="text-xs text-graphite">前期繰越金</p><p className="text-lg font-bold text-ink font-numeric tabular-nums">{yen(summary.openingBalance)}</p></div>
        <div><p className="text-xs text-graphite">当期収入</p><p className="text-lg font-bold text-ink font-numeric tabular-nums">{yen(summary.incomeTotal)}</p></div>
        <div><p className="text-xs text-graphite">当期支出</p><p className="text-lg font-bold text-ink font-numeric tabular-nums">{yen(summary.expenseTotal)}</p></div>
        <div><p className="text-xs text-graphite">期末残高</p><p className="text-lg font-bold text-ink font-numeric tabular-nums">{yen(summary.closingBalance)}</p></div>
      </div>
    </div>
  );
}
