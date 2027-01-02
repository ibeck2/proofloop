"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Plus, Paperclip } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { toast } from "sonner";
import { Button } from "@/components/ui";
import { useClubOrganization } from "@/contexts/ClubOrganizationContext";
import { useFinanceData, reportWriteError, type Entry } from "./useFinanceData";
import { nextReceiptNo } from "@/lib/finance/defaults";
import { currentBalance, sumByKind, sortForLedger } from "@/lib/finance/balance";
import TransactionModal, { type TxnSubmit } from "./TransactionModal";

function yen(n: number): string {
  return `¥${n.toLocaleString("ja-JP")}`;
}

export default function FinanceOverviewContent() {
  const { loading: ctxLoading, activeOrgId: orgId, activeOrgName: orgName, hasNoMemberships, isReady } = useClubOrganization();

  const { canManage, period, categories, projects, txns, load, loading, failed, warning } = useFinanceData(orgId, "ledger");
  // Freeze all defaults and revisions when opening. A sync event must never
  // overwrite the form or silently rebase the draft onto a newer transaction.
  const [draft, setDraft] = useState<{
    id: string; periodId: string; editing: Entry | null; fee: Entry | null; receiptNo: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const ledger = useMemo(() => sortForLedger(txns) as Entry[], [txns]);
  const balance = period ? currentBalance(period.opening_balance, txns) : 0;
  const feeFor = (id: string) => txns.find((row) => row.parent_transaction_id === id) ?? null;
  const openForm = (editing: Entry | null) => {
    if (!period || busy.current || !canManage || period.is_closed || failed) return;
    setDraft({
      id: editing?.id ?? crypto.randomUUID(),
      periodId: period.id, editing, fee: editing && feeFor(editing.id), receiptNo: nextReceiptNo(txns),
    });
  };
  const current = draft?.editing && txns.find((row) => row.id === draft.id);
  const currentFee = draft?.editing && feeFor(draft.id);
  const stale = !!draft && (draft.periodId !== period?.id || period.is_closed
    || draft.editing?.pl_revision !== current?.pl_revision
    || draft.fee?.id !== currentFee?.id || draft.fee?.pl_revision !== currentFee?.pl_revision);

  const openReceipt = async (path: string) => {
    if (!orgId || !canManage || failed || !path.startsWith(`${orgId}/`)) return;
    const { data, error } = await supabase.storage.from("finance-receipts").createSignedUrl(path, 60);
    if (error || !data) { toast.error("領収書を開けませんでした"); return; }
    window.open(data.signedUrl, "_blank", "noopener");
  };

  const removeFiles = async (paths: (string | undefined | null)[]) => {
    const safe = paths.filter((p): p is string => !!p && p.startsWith(`${orgId}/`));
    if (!safe.length) return;
    try {
      const { error } = await supabase.storage.from("finance-receipts").remove(safe);
      if (error) throw error;
    } catch {
      toast.error("不要になった領収書ファイルを削除できませんでした。");
    }
  };

  const handleSubmit = async ({ values, file }: TxnSubmit) => {
    if (!orgId || !draft || !canManage || stale || failed || busy.current) return;
    if (!period || values.occurred_on < period.starts_on || values.occurred_on > period.ends_on) {
      toast.error("会計期間内の日付を入力してください。");
      return;
    }
    const amount = Number(values.amount);
    const fee = values.kind === "expense" ? Number(values.fee) : 0;
    if (!values.category_id || [amount, fee].some(n => !Number.isInteger(n) || n < 0 || n > 2147483647)) {
      toast.error("費目と金額を正しく入力してください");
      return;
    }
    const { editing } = draft;
    busy.current = true;
    setSaving(true);
    let path: string | null = null;
    try {
      if (file) {
        const ext = file.name.match(/\.[a-z0-9]{1,10}$/i)?.[0] ?? "";
        path = `${orgId}/${draft.id}/${crypto.randomUUID()}${ext}`;
        const { error } = await supabase.storage.from("finance-receipts").upload(path, file);
        if (error) {
          toast.error("領収書を保存できなかったため、取引は保存していません。");
          return;
        }
      }
      const { error } = await supabase.rpc("pl_finance_write_transaction", {
        p_org: orgId, p_period: draft.periodId, p_id: draft.id,
        p_action: editing ? "update" : "insert", p_revision: editing?.pl_revision ?? null,
        p_fee_id: draft.fee?.id ?? null, p_fee_revision: draft.fee?.pl_revision ?? null,
        p_values: {
          occurred_on: values.occurred_on, kind: values.kind, category_id: values.category_id,
          project_id: values.project_id || null, amount, fee, memo: values.memo.trim() || null,
          receipt_no: values.receipt_no.trim() || null, receipt_path: path,
          auto_receipt: !editing && values.receipt_no === draft.receiptNo,
        },
      });
      if (error) {
        // A lost response may still mean COMMIT. Remove the staged upload
        // only on a confirmed database rollback.
        if (path && /^[A-Z0-9]{5}$/.test(error.code)) await removeFiles([path]);
        throw error;
      }
      setDraft(null);
      toast.success(editing ? "取引を更新しました" : "取引を追加しました");
      await removeFiles([path ? editing?.receipt_path : null, !fee ? draft.fee?.receipt_path : null]);
      await load();
    } catch (error) {
      reportWriteError(error);
      await load();
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  const handleDelete = async (t: Entry) => {
    if (!orgId || !canManage || !period || period.is_closed || busy.current || failed) return;
    const child = feeFor(t.id);
    if (!window.confirm(`${t.occurred_on} の取引 ${yen(t.amount)}${child ? " と付随する手数料" : ""}を削除しますか？`)) return;
    busy.current = true;
    setSaving(true);
    try {
      const { error } = await supabase.rpc("pl_finance_write_transaction", {
        p_org: orgId, p_period: t.period_id, p_id: t.id, p_action: "delete",
        p_revision: t.pl_revision, p_fee_id: child?.id ?? null, p_fee_revision: child?.pl_revision ?? null,
        p_values: {},
      });
      if (error) throw error;
      await removeFiles([t.receipt_path, child?.receipt_path]);
      toast.success("削除しました");
    } catch (error) {
      reportWriteError(error);
    } finally {
      await load();
      busy.current = false;
      setSaving(false);
    }
  };

  if (ctxLoading) {
    return <div className="p-6 md:p-10"><p className="text-graphite/70 py-20 text-center">読み込み中...</p></div>;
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
    return <div className="p-6 md:p-10"><p className="text-graphite/70 py-20 text-center">読み込み中...</p></div>;
  }
  if (failed && !period) return warning;
  if (!period) {
    return (
      <div className="p-6 md:p-10">
        <div className="rounded-lg border border-rule bg-mist p-6 text-center">
          <p className="text-ink font-medium">会計はまだ初期設定されていません</p>
          <p className="text-graphite text-sm mt-1">会計担当が最初にアクセスすると自動で初期設定されます。</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 md:p-10">
      {warning}
      {period.is_closed && <p className="text-sm mb-4">締め済みのため閲覧のみです。</p>}
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-ink font-mincho">会計・財務</h1>
          <p className="text-graphite text-sm mt-1">{orgName}・{period.name}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/club/finance/report?orgId=${orgId}`}><Button variant="outlineMuted" className="whitespace-nowrap">集計・Excel出力</Button></Link>
          <Link href={`/club/finance/budget?orgId=${orgId}`}><Button variant="outlineMuted" className="whitespace-nowrap">予算</Button></Link>
          <Link href={`/club/finance/settings?orgId=${orgId}`}><Button variant="outlineMuted" className="whitespace-nowrap">設定</Button></Link>
          {canManage && (
            <Button variant="primary" disabled={failed || saving || period.is_closed} onClick={() => openForm(null)} className="inline-flex items-center gap-2 whitespace-nowrap">
              <Plus className="w-5 h-5" aria-hidden="true" />取引を追加
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="rounded-xl border border-rule bg-paper p-4">
          <p className="text-xs text-graphite">現在残高</p>
          <p className="text-2xl font-bold text-ink font-numeric tabular-nums">{yen(balance)}</p>
        </div>
        <div className="rounded-xl border border-rule bg-paper p-4">
          <p className="text-xs text-graphite">当期収入計</p>
          <p className="text-2xl font-bold text-ink font-numeric tabular-nums">{yen(sumByKind(txns, "income"))}</p>
        </div>
        <div className="rounded-xl border border-rule bg-paper p-4">
          <p className="text-xs text-graphite">当期支出計</p>
          <p className="text-2xl font-bold text-ink font-numeric tabular-nums">{yen(sumByKind(txns, "expense"))}</p>
        </div>
      </div>

      {ledger.length === 0 ? (
        <div className="rounded-lg border border-rule bg-mist p-6 text-center text-graphite">まだ取引がありません。</div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-rule bg-paper">
          <table className="w-full text-sm min-w-[720px]">
            <thead className="bg-mist text-graphite">
              <tr>
                <th className="text-left px-3 py-2">日付</th>
                <th className="text-left px-3 py-2">費目</th>
                <th className="text-left px-3 py-2">事業</th>
                <th className="text-left px-3 py-2">摘要</th>
                <th className="text-right px-3 py-2">収入</th>
                <th className="text-right px-3 py-2">支出</th>
                <th className="px-3 py-2"></th>
                {canManage && <th className="px-3 py-2"></th>}
              </tr>
            </thead>
            <tbody>
              {ledger.map((t) => {
                const cat = categories.find((c) => c.id === t.category_id);
                const proj = projects.find((p) => p.id === t.project_id);
                return (
                  <tr key={t.id} className="border-t border-rule">
                    <td className="px-3 py-2 font-numeric tabular-nums">{t.occurred_on}</td>
                    <td className="px-3 py-2">{cat?.name ?? ""}{t.parent_transaction_id && <span className="text-xs text-graphite/60">（手数料）</span>}</td>
                    <td className="px-3 py-2">{proj?.name ?? ""}</td>
                    <td className="px-3 py-2">{t.memo ?? ""}</td>
                    <td className="px-3 py-2 text-right font-numeric tabular-nums">{t.kind === "income" ? yen(t.amount) : ""}</td>
                    <td className="px-3 py-2 text-right font-numeric tabular-nums">{t.kind === "expense" ? yen(t.amount) : ""}</td>
                    <td className="px-3 py-2 text-center">
                      {t.receipt_path && (
                        <button
                          type="button"
                          onClick={() => openReceipt(t.receipt_path!)}
                          aria-label="領収書を開く"
                          className="inline-flex items-center justify-center text-graphite/70 hover:text-ink"
                        >
                          <Paperclip className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                    </td>
                    {canManage && (
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        {!t.parent_transaction_id && <button className="text-xs text-ink underline mr-2" disabled={failed || saving || period.is_closed} onClick={() => openForm(t)}>編集</button>}
                        <button className="text-xs text-seal underline" disabled={failed || saving || period.is_closed} onClick={() => handleDelete(t)}>削除</button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {canManage && draft && (
        <TransactionModal
          open
          editing={draft.editing}
          stale={stale}
          syncFailed={failed}
          categories={categories}
          projects={projects}
          defaultReceiptNo={draft.receiptNo}
          defaultFee={draft.fee?.amount ?? 0}
          saving={saving}
          onClose={() => { if (!busy.current) setDraft(null); }}
          onRetry={load}
          onSubmit={handleSubmit}
        />
      )}
    </div>
  );
}
