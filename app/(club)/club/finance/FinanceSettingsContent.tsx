"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Plus } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { toast } from "sonner";
import { Button, Input } from "@/components/ui";
import { useClubOrganization } from "@/contexts/ClubOrganizationContext";
import { useFinanceData, reportWriteError, type Versioned } from "./useFinanceData";
import type {
  FinanceCategory,
  FinanceKind,
  FinancePeriod,
  FinanceProject,
  ProjectKind,
} from "@/lib/finance/types";

const CATEGORY_KINDS: FinanceKind[] = ["income", "expense"];
const CATEGORY_KIND_LABEL: Record<FinanceKind, string> = {
  income: "収入",
  expense: "支出",
};

const PROJECT_KIND_LABEL: Record<ProjectKind, string> = {
  event: "イベント",
  grant: "助成金",
  sponsor: "協賛",
  general: "一般",
};
const PROJECT_KIND_OPTIONS: ProjectKind[] = ["event", "grant", "sponsor", "general"];

export default function FinanceSettingsContent() {
  const {
    loading: ctxLoading,
    activeOrgId: orgId,
    activeOrgName: orgName,
    hasNoMemberships,
    isReady,
  } = useClubOrganization();

  const { categories, projects, periods, canManage, load, loading, failed, warning } = useFinanceData(orgId, "settings");
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);

  const [newCategoryName, setNewCategoryName] = useState<Record<FinanceKind, string>>({
    income: "",
    expense: "",
  });
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectKind, setNewProjectKind] = useState<ProjectKind>("general");

  async function persist(operation: () => Promise<{ error: unknown }>, message: string) {
    if (!canManage || busy.current || failed) return false;
    busy.current = true;
    setSaving(true);
    try {
      const { error } = await operation();
      if (error) throw error;
      toast.success(message);
      return true;
    } catch (error) {
      reportWriteError(error);
      return false;
    } finally {
      await load();
      busy.current = false;
      setSaving(false);
    }
  }

  const update = (
    table: "finance_categories" | "finance_projects" | "finance_periods",
    row: Versioned<{ id: string }>,
    patch: Record<string, string | number | boolean>,
    message: string,
  ) => persist(async () => supabase.from(table).update(patch)
    .eq("organization_id", orgId).eq("id", row.id).eq("pl_revision", row.pl_revision)
    .select("id").single(), message);

  const handleAddCategory = async (kind: FinanceKind) => {
    const name = newCategoryName[kind].trim();
    if (!name) {
      toast.error("費目名を入力してください");
      return;
    }
    const maxSort = categories.reduce((m, c) => Math.max(m, c.sort_order), -1);
    if (await persist(async () => supabase.from("finance_categories")
        .insert({ organization_id: orgId, name, kind, sort_order: maxSort + 1 }), "費目を追加しました")) {
      setNewCategoryName((prev) => ({ ...prev, [kind]: "" }));
    }
  };

  const handleAddProject = async () => {
    const name = newProjectName.trim();
    if (!name) {
      toast.error("事業タグ名を入力してください");
      return;
    }
    if (await persist(async () => supabase.from("finance_projects")
        .insert({ organization_id: orgId, name, kind: newProjectKind }), "事業タグを追加しました")) {
      setNewProjectName("");
      setNewProjectKind("general");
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
      <div className="mb-6">
        <Link
          href={`/club/finance?orgId=${orgId}`}
          className="inline-flex items-center gap-1 text-sm text-graphite hover:text-ink"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          会計・財務に戻る
        </Link>
        <h1 className="text-2xl font-bold text-ink font-mincho mt-2">会計・財務の設定</h1>
        <p className="text-graphite text-sm mt-1">{orgName}</p>
        {!canManage && (
          <p className="text-graphite text-xs mt-2">閲覧のみ可能です（編集には会計担当の権限が必要です）。</p>
        )}
      </div>

      <fieldset disabled={saving || failed} className="min-w-0">
      {/* 費目 */}
      <section className="mb-8">
        <h2 className="text-lg font-bold text-ink font-mincho mb-3">費目</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {CATEGORY_KINDS.map((kind) => (
            <div key={kind} className="rounded-xl border border-rule bg-paper p-4">
              <h3 className="text-sm font-bold text-ink mb-3">{CATEGORY_KIND_LABEL[kind]}の費目</h3>
              <div className="space-y-2">
                {categories
                  .filter((c) => c.kind === kind)
                  .map((cat) => (
                    <CategoryRow
                      key={cat.id}
                      category={cat}
                      canManage={canManage}
                      onRename={(name) => update("finance_categories", cat, { name }, "費目を更新しました")}
                      onToggleArchive={() => update("finance_categories", cat, { is_archived: !cat.is_archived },
                        cat.is_archived ? "費目を復元しました" : "費目をアーカイブしました")}
                    />
                  ))}
                {categories.filter((c) => c.kind === kind).length === 0 && (
                  <p className="text-graphite/70 text-sm">費目がまだありません。</p>
                )}
              </div>
              {canManage && (
                <div className="flex gap-2 mt-3 pt-3 border-t border-rule">
                  <Input
                    value={newCategoryName[kind]}
                    onChange={(e) =>
                      setNewCategoryName((prev) => ({ ...prev, [kind]: e.target.value }))
                    }
                    placeholder="新しい費目名"
                    className="text-sm"
                  />
                  <Button
                    variant="outlineMuted"
                    size="sm"
                    onClick={() => handleAddCategory(kind)}
                    className="inline-flex items-center gap-1 shrink-0"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    追加
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* 事業タグ */}
      <section className="mb-8">
        <h2 className="text-lg font-bold text-ink font-mincho mb-3">事業タグ</h2>
        <div className="rounded-xl border border-rule bg-paper p-4">
          <div className="space-y-2">
            {projects.map((project) => (
              <ProjectRow
                key={project.id}
                project={project}
                canManage={canManage}
                onToggleArchive={() => update("finance_projects", project, { is_archived: !project.is_archived },
                  project.is_archived ? "事業タグを復元しました" : "事業タグをアーカイブしました")}
              />
            ))}
            {projects.length === 0 && <p className="text-graphite/70 text-sm">事業タグがまだありません。</p>}
          </div>
          {canManage && (
            <div className="flex flex-col sm:flex-row gap-2 mt-3 pt-3 border-t border-rule">
              <Input
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                placeholder="新しい事業タグ名"
                className="text-sm"
              />
              <select
                value={newProjectKind}
                onChange={(e) => setNewProjectKind(e.target.value as ProjectKind)}
                className="border border-rule bg-paper text-graphite text-sm px-3 py-2 shrink-0"
              >
                {PROJECT_KIND_OPTIONS.map((k) => (
                  <option key={k} value={k}>
                    {PROJECT_KIND_LABEL[k]}
                  </option>
                ))}
              </select>
              <Button
                variant="outlineMuted"
                size="sm"
                onClick={handleAddProject}
                className="inline-flex items-center gap-1 shrink-0"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                追加
              </Button>
            </div>
          )}
        </div>
      </section>

      {/* 会計期間 */}
      <section>
        <h2 className="text-lg font-bold text-ink font-mincho mb-3">会計期間</h2>
        <div className="space-y-3">
          {periods.map((period) => (
            <PeriodRow
              key={period.id}
              period={period}
              canManage={canManage}
              onSave={(name, opening) => update("finance_periods", period,
                { name, opening_balance: opening }, "会計期間を更新しました")}
            />
          ))}
          {periods.length === 0 && (
            <div className="rounded-lg border border-rule bg-mist p-4 text-center text-graphite text-sm">
              会計期間がまだありません。「会計・財務」ページに会計担当がアクセスすると自動で作成されます。
            </div>
          )}
        </div>
      </section>
      </fieldset>
    </div>
  );
}

function CategoryRow({
  category,
  canManage,
  onRename,
  onToggleArchive,
}: {
  category: Versioned<FinanceCategory>;
  canManage: boolean;
  onRename: (name: string) => Promise<boolean>;
  onToggleArchive: () => void;
}) {
  const [draft, setDraft] = useState<{ value: string; revision: number } | null>(null);
  const value = draft?.value ?? category.name;
  const stale = draft && draft.revision !== category.pl_revision;
  const changed = value.trim() !== category.name && value.trim().length > 0;

  if (!canManage) {
    return (
      <div className={`flex items-center justify-between gap-2 text-sm ${category.is_archived ? "opacity-50" : ""}`}>
        <span className="text-ink">{category.name}</span>
        {category.is_archived && <span className="text-xs text-graphite">アーカイブ済み</span>}
      </div>
    );
  }

  return (
    <div className={`flex flex-wrap items-center gap-2 ${category.is_archived ? "opacity-50" : ""}`}>
      <Input
        value={value}
        onChange={(e) => setDraft(e.target.value === category.name ? null :
          { value: e.target.value, revision: draft?.revision ?? category.pl_revision })}
        className="text-sm flex-1 min-w-24"
      />
      {changed && (
        <Button variant="outlineMuted" size="sm" disabled={!!stale} onClick={async () => { if (await onRename(value.trim())) setDraft(null); }} className="shrink-0">
          保存
        </Button>
      )}
      <Button variant="ghost" size="sm" disabled={!!draft} onClick={onToggleArchive} className="shrink-0 whitespace-nowrap">
        {category.is_archived ? "復元" : "アーカイブ"}
      </Button>
      {draft && (
        <div className="basis-full text-sm">
          {stale && <span role="alert" className="text-seal">別の担当者が変更しました。最新の費目名は「{category.name}」です。</span>}
          <button type="button" className="underline" onClick={() => setDraft(null)}>入力を取り消す</button>
        </div>
      )}
    </div>
  );
}

function ProjectRow({
  project,
  canManage,
  onToggleArchive,
}: {
  project: FinanceProject;
  canManage: boolean;
  onToggleArchive: () => void;
}) {
  return (
    <div className={`flex items-center justify-between gap-2 text-sm ${project.is_archived ? "opacity-50" : ""}`}>
      <span className="text-ink">
        {project.name}
        <span className="text-xs text-graphite ml-2">{PROJECT_KIND_LABEL[project.kind]}</span>
        {project.is_archived && <span className="text-xs text-graphite ml-2">アーカイブ済み</span>}
      </span>
      {canManage && (
        <Button variant="ghost" size="sm" onClick={onToggleArchive} className="shrink-0 whitespace-nowrap">
          {project.is_archived ? "復元" : "アーカイブ"}
        </Button>
      )}
    </div>
  );
}

function PeriodRow({
  period,
  canManage,
  onSave,
}: {
  period: Versioned<FinancePeriod>;
  canManage: boolean;
  onSave: (name: string, opening: number) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<{ name: string; opening: string; revision: number } | null>(null);
  const { name, opening, revision } = draft ?? {
    name: period.name, opening: String(period.opening_balance), revision: period.pl_revision,
  };
  const stale = revision !== period.pl_revision;
  const changed = name.trim() !== period.name || Number(opening) !== period.opening_balance;
  const save = async () => {
    if (stale) return;
    if (!name.trim() || !opening.trim() || !Number.isInteger(Number(opening))) {
      toast.error("会計期間名と繰越金（整数）を入力してください");
      return;
    }
    if (await onSave(name.trim(), Number(opening))) setDraft(null);
  };

  return (
    <div className="rounded-xl border border-rule bg-paper p-4">
      <p className="text-xs text-graphite mb-2">
        {period.starts_on} 〜 {period.ends_on}
        {period.is_closed && <span className="ml-2 text-seal">締め済み</span>}
      </p>
      {canManage ? (
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 items-end">
          <div>
            <label className="block text-xs text-graphite mb-1">期間名</label>
            <Input value={name} onChange={(e) => setDraft({ name: e.target.value, opening, revision })} className="text-sm" />
          </div>
          <div>
            <label className="block text-xs text-graphite mb-1">繰越金（期首残高・円）</label>
            <Input
              type="number"
              value={opening}
              onChange={(e) => setDraft({ name, opening: e.target.value, revision })}
              className="text-sm font-numeric tabular-nums"
            />
          </div>
          {changed && (
            <Button variant="outlineMuted" size="sm" disabled={stale} onClick={save} className="shrink-0">
              保存
            </Button>
          )}
          {draft && (
            <div className="col-span-full text-sm">
              {stale && <span role="alert" className="text-seal">別の担当者が変更しました。最新の内容は {period.name}・繰越金 ¥{period.opening_balance.toLocaleString("ja-JP")} です。</span>}
              <button type="button" className="underline" onClick={() => setDraft(null)}>入力を取り消す</button>
            </div>
          )}
        </div>
      ) : (
        <div className="text-sm text-ink">
          {period.name}・繰越金 ¥{period.opening_balance.toLocaleString("ja-JP")}
        </div>
      )}
    </div>
  );
}
