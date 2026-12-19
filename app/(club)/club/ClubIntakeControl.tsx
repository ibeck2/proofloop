"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useClubOrganization } from "@/contexts/ClubOrganizationContext";
import { supabase } from "@/lib/supabase";
import {
  fetchIntakeView,
  intakeReadError,
  setIntakeOpen,
  type IntakeView,
} from "@/lib/organizations/intakeControl";

export default function ClubIntakeControl() {
  const { activeOrgId, activeRole, activeOrgName, isReady } =
    useClubOrganization();
  if (!activeOrgId || !isReady) return null;
  // 団体や権限が変わった場合、直前の団体の受付設定と処理結果を引き継がない。
  return (
    <IntakePanel
      key={`${activeOrgId}:${activeRole}`}
      orgId={activeOrgId}
      name={activeOrgName || "この団体"}
      owner={activeRole === "owner"}
    />
  );
}

function IntakePanel({
  orgId,
  name,
  owner,
}: {
  orgId: string;
  name: string;
  owner: boolean;
}) {
  const [view, setView] = useState<IntakeView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let current = true;
    fetchIntakeView(supabase, orgId, owner).then(
      (result) => {
        if (current) setView(result);
      },
      () => {
        if (current) setError(intakeReadError);
      },
    );
    return () => {
      current = false;
    };
  }, [orgId, owner, revision]);

  function reload() {
    setView(null);
    setError(null);
    setRevision((n) => n + 1);
  }

  async function change(open: boolean) {
    if (!owner || saving || view?.next !== open) return;
    if (
      !window.confirm(
        `「${name}」の入会応募の受付を${open ? "開始" : "停止"}しますか？`,
      )
    )
      return;
    setSaving(true);
    try {
      const failure = await setIntakeOpen(supabase, orgId, open);
      // 書き込みを再送せず、毎回最新の公開状態を取り直す。
      if (failure) setError(failure);
      else reload();
    } catch {
      setError(intakeReadError);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      className="mb-6 flex flex-col gap-4 rounded-lg border border-rule bg-paper p-5 sm:flex-row sm:items-center sm:justify-between"
      aria-label="入会応募の受付設定"
    >
      <div className="text-sm">
        <h3 className="font-bold text-ink" aria-live="polite">
          入会応募の受付　
          {error ? "要確認" : saving ? "更新中…" : (view?.status ?? "確認中…")}
        </h3>
        {error ? (
          <p role="alert" className="mt-1 text-seal">
            {error}
          </p>
        ) : (
          <p className="mt-1 text-graphite">{view?.detail}</p>
        )}
        <Link
          className="mt-2 inline-block text-ink underline underline-offset-2"
          href={`/organizations/${orgId}`}
        >
          学生向けの団体ページを見る
        </Link>
      </div>
      {error ? (
        <button
          type="button"
          className="shrink-0 rounded border border-rule px-4 py-3 text-sm font-bold hover:bg-mist"
          onClick={reload}
        >
          受付状況を再確認
        </button>
      ) : view && view.next !== null ? (
        <button
          type="button"
          disabled={saving}
          className="shrink-0 rounded bg-ink px-4 py-3 text-sm font-bold text-paper hover:bg-ink/90 disabled:opacity-50"
          onClick={() => void change(view.next === true)}
        >
          {view.next ? "受付を開始する" : "受付を停止する"}
        </button>
      ) : null}
    </section>
  );
}
