"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Loader2, FileText, ImagePlus } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { slugify, isValidSlug, isReservedSlug } from "@/lib/guide/articleSlug";
import { ARTICLE_CATEGORIES, articleCategoryLabel, type ArticleCategory } from "@/lib/guide/articleCategories";
import { ArticleMarkdown } from "@/components/guide/ArticleMarkdown";

// ─────────────────────────────────────────────
// 型定義
// ─────────────────────────────────────────────
type GuideArticle = {
  id: string;
  slug: string;
  title: string;
  meta_description: string;
  category: ArticleCategory;
  body_markdown: string;
  hero_image_url: string | null;
  keywords: string[] | null;
  status: "draft" | "published";
  created_at: string;
  updated_at: string;
  published_at: string | null;
};

type ArticleFormData = Omit<GuideArticle, "id" | "created_at" | "updated_at" | "published_at" | "status">;

const EMPTY_FORM: ArticleFormData = {
  slug: "",
  title: "",
  meta_description: "",
  category: "other",
  body_markdown: "",
  hero_image_url: null,
  keywords: [],
};

// ─────────────────────────────────────────────
// 管理者認証チェック Hook（app/admin/jobs/page.tsxと同じパターン）
// ─────────────────────────────────────────────
function useAdminGuard() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) { router.replace("/"); return; }

      const { data } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", session.user.id)
        .limit(1);

      if (cancelled) return;
      const role = (data?.[0] as { role?: string } | undefined)?.role;
      if (role !== "admin") { router.replace("/"); return; }
      setIsAdmin(true);
      setReady(true);
    })();
    return () => { cancelled = true; };
  }, [router]);

  return { ready, isAdmin };
}

// ─────────────────────────────────────────────
// 記事フォーム（新規・編集共用）
// ─────────────────────────────────────────────
function ArticleForm({
  initial,
  onSave,
  onCancel,
  saving,
}: {
  initial: ArticleFormData;
  onSave: (data: ArticleFormData, publish: boolean) => void;
  onCancel: () => void;
  saving: boolean;
}) {
  const [form, setForm] = useState(initial);
  const [slugTouched, setSlugTouched] = useState(Boolean(initial.slug));
  const [keywordsInput, setKeywordsInput] = useState((initial.keywords ?? []).join(", "));
  const [heroFile, setHeroFile] = useState<File | null>(null);
  const [heroPreview, setHeroPreview] = useState<string | null>(null);

  const set = <K extends keyof ArticleFormData>(k: K, v: ArticleFormData[K]) =>
    setForm((prev) => ({ ...prev, [k]: v }));

  const handleTitleChange = (title: string) => {
    set("title", title);
    if (!slugTouched) set("slug", slugify(title));
  };

  const handleSlugChange = (slug: string) => {
    setSlugTouched(true);
    set("slug", slug);
  };

  const handleHeroChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith("image/")) return;
    if (heroPreview) URL.revokeObjectURL(heroPreview);
    setHeroFile(file);
    setHeroPreview(URL.createObjectURL(file));
  };

  const slugError = form.slug && !isValidSlug(form.slug)
    ? "スラッグは半角小文字英数字とハイフンのみ使えます（例: scholarship-types-2026）"
    : isReservedSlug(form.slug)
      ? "このスラッグは既存ページと衝突するため使えません"
      : null;

  const uploadHeroIfNeeded = async (): Promise<string | null> => {
    if (!heroFile) return form.hero_image_url;
    const ext = heroFile.name.split(".").pop() || "jpg";
    const safeExt = /^[a-z0-9]+$/i.test(ext) ? ext : "jpg";
    const path = `${form.slug || "untitled"}/${Date.now()}-${
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID().slice(0, 8)
        : Math.random().toString(36).slice(2, 10)
    }.${safeExt}`;
    const { error: uploadError } = await supabase.storage
      .from("guide-article-images")
      .upload(path, heroFile, { cacheControl: "3600", upsert: false });
    if (uploadError) throw uploadError;
    const { data: urlData } = supabase.storage.from("guide-article-images").getPublicUrl(path);
    return urlData.publicUrl;
  };

  const handleSubmit = async (publish: boolean) => {
    if (!form.title.trim()) { toast.error("タイトルは必須です"); return; }
    if (!form.slug.trim()) { toast.error("スラッグは必須です"); return; }
    if (!isValidSlug(form.slug)) { toast.error("スラッグの形式が正しくありません"); return; }
    if (isReservedSlug(form.slug)) { toast.error("このスラッグは既存ページと衝突します"); return; }
    if (!form.meta_description.trim()) { toast.error("meta descriptionは必須です"); return; }
    if (!form.body_markdown.trim()) { toast.error("本文は必須です"); return; }

    try {
      const heroImageUrl = await uploadHeroIfNeeded();
      const keywords = keywordsInput.split(",").map((k) => k.trim()).filter(Boolean);
      onSave({ ...form, hero_image_url: heroImageUrl, keywords }, publish);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? `画像のアップロードに失敗しました: ${err.message}`
          : "画像のアップロードに失敗しました"
      );
    }
  };

  const inputCls = "w-full border border-rule px-3 py-2 text-sm focus:outline-none focus:border-ink";
  const labelCls = "block text-sm font-bold text-graphite mb-1";
  const displayHeroUrl = heroPreview || form.hero_image_url;
  const slugChangedFromOriginal = Boolean(initial.slug) && form.slug !== initial.slug;

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className={labelCls}>タイトル <span className="text-seal">*</span></label>
          <input className={inputCls} value={form.title}
            onChange={(e) => handleTitleChange(e.target.value)} placeholder="例: 奨学金の種類、結局どれが得？" />
        </div>
        <div>
          <label className={labelCls}>スラッグ（URL） <span className="text-seal">*</span></label>
          <input className={inputCls} value={form.slug}
            onChange={(e) => handleSlugChange(e.target.value)} placeholder="例: scholarship-types-2026" />
          <p className="text-xs text-graphite/70 mt-1">
            公開URL: /guide/{form.slug || "（未入力）"}
          </p>
          {slugError && <p className="text-xs text-seal mt-1">{slugError}</p>}
          {!slugError && slugChangedFromOriginal && (
            <p className="text-xs text-seal mt-1">
              ⚠️ 既存のスラッグから変更すると、元のURLは404になります（自動リダイレクトはありません）
            </p>
          )}
        </div>
        <div>
          <label className={labelCls}>カテゴリ</label>
          <select className={inputCls} value={form.category}
            onChange={(e) => set("category", e.target.value as ArticleCategory)}>
            {ARTICLE_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelCls}>キーワード（カンマ区切り、任意）</label>
          <input className={inputCls} value={keywordsInput}
            onChange={(e) => setKeywordsInput(e.target.value)} placeholder="例: 奨学金, JASSO, 大学生" />
        </div>
      </div>

      <div>
        <label className={labelCls}>meta description <span className="text-seal">*</span></label>
        <textarea className={`${inputCls} resize-none`} rows={2}
          value={form.meta_description}
          onChange={(e) => set("meta_description", e.target.value)}
          placeholder="検索結果に表示される説明文（120字程度）" />
      </div>

      <div>
        <label className={labelCls}>アイキャッチ画像</label>
        <div className="flex items-center gap-4">
          <label
            htmlFor="hero-image"
            className="block w-32 h-20 overflow-hidden border-2 border-dashed border-rule bg-mist hover:border-ink hover:bg-rule/40 transition-colors cursor-pointer shrink-0"
          >
            {displayHeroUrl ? (
              <img src={displayHeroUrl} alt="アイキャッチ画像プレビュー" className="w-full h-full object-cover" />
            ) : (
              <span className="w-full h-full flex items-center justify-center text-graphite/70">
                <ImagePlus className="w-6 h-6" aria-hidden="true" />
              </span>
            )}
            <input id="hero-image" type="file" accept="image/*" onChange={handleHeroChange} className="sr-only" />
          </label>
          <p className="text-xs text-graphite/70">クリックして画像を選択（保存時にアップロードされます）</p>
        </div>
      </div>

      <div>
        <label className={labelCls}>本文（Markdown） <span className="text-seal">*</span></label>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <textarea className={`${inputCls} resize-none font-mono`} rows={20}
            value={form.body_markdown}
            onChange={(e) => set("body_markdown", e.target.value)}
            placeholder={"## 見出し\n\n本文をMarkdownで書きます。"} />
          <div className="border border-rule px-4 py-3 overflow-y-auto max-h-[520px] bg-paper">
            <ArticleMarkdown source={form.body_markdown} />
          </div>
        </div>
      </div>

      <div className="flex gap-3 pt-2">
        <button type="button" disabled={saving} onClick={() => handleSubmit(false)}
          className="px-6 py-2.5 border border-ink text-ink font-bold text-sm hover:bg-mist transition-colors disabled:opacity-50">
          {saving ? "保存中..." : "下書き保存"}
        </button>
        <button type="button" disabled={saving} onClick={() => handleSubmit(true)}
          className="px-6 py-2.5 bg-ink text-paper font-bold text-sm hover:bg-ink/90 transition-colors disabled:opacity-50">
          {saving ? "保存中..." : "公開する"}
        </button>
        <button type="button" onClick={onCancel}
          className="px-6 py-2.5 border border-rule text-graphite font-bold text-sm hover:bg-mist transition-colors">
          キャンセル
        </button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────
// 記事行
// ─────────────────────────────────────────────
function ArticleRow({
  article,
  onEdit,
  onDelete,
  onToggleStatus,
}: {
  article: GuideArticle;
  onEdit: () => void;
  onDelete: () => void;
  onToggleStatus: () => void;
}) {
  return (
    <tr className="border-b border-rule hover:bg-mist transition-colors">
      <td className="px-4 py-3">
        <div className="flex flex-col gap-0.5">
          <span className="font-bold text-sm text-ink">{article.title}</span>
          <span className="text-xs text-graphite/70">/guide/{article.slug}</span>
        </div>
      </td>
      <td className="px-4 py-3 text-sm text-graphite/70">{articleCategoryLabel(article.category)}</td>
      <td className="px-4 py-3 text-sm text-graphite/70 font-numeric tabular-nums">
        {new Date(article.updated_at).toLocaleDateString("ja-JP")}
      </td>
      <td className="px-4 py-3">
        <button onClick={onToggleStatus}
          className={`text-xs font-bold px-2 py-1 transition-colors ${
            article.status === "published"
              ? "bg-ink text-paper hover:bg-ink/90"
              : "bg-mist text-graphite/70 hover:bg-rule"
          }`}>
          {article.status === "published" ? "公開中" : "下書き"}
        </button>
      </td>
      <td className="px-4 py-3">
        <div className="flex gap-2">
          <button onClick={onEdit}
            className="text-xs px-3 py-1.5 border border-rule text-graphite font-bold hover:border-ink hover:text-ink transition-colors">
            編集
          </button>
          <button onClick={onDelete}
            className="text-xs px-3 py-1.5 border border-seal text-seal font-bold hover:bg-seal/10 transition-colors">
            削除
          </button>
        </div>
      </td>
    </tr>
  );
}

// ─────────────────────────────────────────────
// メインページ
// ─────────────────────────────────────────────
export default function AdminArticlesPage() {
  const { ready, isAdmin } = useAdminGuard();
  const [articles, setArticles] = useState<GuideArticle[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [mode, setMode] = useState<"list" | "new" | "edit">("list");
  const [editTarget, setEditTarget] = useState<GuideArticle | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<GuideArticle | null>(null);

  const fetchArticles = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("guide_articles")
      .select("*")
      .order("updated_at", { ascending: false });

    if (error) { toast.error("取得に失敗しました"); }
    else { setArticles((data as GuideArticle[]) ?? []); }
    setLoading(false);
  }, []);

  useEffect(() => { if (isAdmin) fetchArticles(); }, [isAdmin, fetchArticles]);

  const handleSave = async (data: ArticleFormData, publish: boolean) => {
    setSaving(true);
    const status = publish ? "published" : "draft";
    const payload: Record<string, unknown> = { ...data, status };
    if (publish && !(mode === "edit" && editTarget?.status === "published")) {
      payload.published_at = new Date().toISOString();
    }

    if (mode === "new") {
      const { error } = await supabase.from("guide_articles").insert([payload]);
      if (error) { toast.error("追加に失敗しました: " + error.message); }
      else { toast.success(publish ? "公開しました" : "下書き保存しました"); setMode("list"); fetchArticles(); }
    } else if (mode === "edit" && editTarget) {
      const { error } = await supabase.from("guide_articles").update(payload).eq("id", editTarget.id);
      if (error) { toast.error("更新に失敗しました: " + error.message); }
      else { toast.success(publish ? "公開しました" : "下書き保存しました"); setMode("list"); fetchArticles(); }
    }
    setSaving(false);
  };

  const handleDelete = async (article: GuideArticle) => {
    const { error } = await supabase.from("guide_articles").delete().eq("id", article.id);
    if (error) { toast.error("削除に失敗しました"); }
    else { toast.success(`「${article.title}」を削除しました`); setDeleteTarget(null); fetchArticles(); }
  };

  const handleToggleStatus = async (article: GuideArticle) => {
    const nextStatus = article.status === "published" ? "draft" : "published";
    const payload: Record<string, unknown> = { status: nextStatus };
    if (nextStatus === "published" && !article.published_at) {
      payload.published_at = new Date().toISOString();
    }
    const { error } = await supabase.from("guide_articles").update(payload).eq("id", article.id);
    if (error) { toast.error("更新に失敗しました"); }
    else {
      toast.success(nextStatus === "published" ? "公開しました" : "非公開にしました");
      fetchArticles();
    }
  };

  if (!ready) {
    return (
      <div className="min-h-screen bg-mist flex items-center justify-center">
        <p className="text-graphite/70">確認中...</p>
      </div>
    );
  }
  if (!isAdmin) return null;

  return (
    <div className="min-h-screen bg-mist font-body">
      <main className="max-w-6xl mx-auto p-6 flex flex-col gap-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <a href="/admin" className="text-graphite/70 text-sm hover:text-ink transition-colors">
                管理者ダッシュボード
              </a>
              <span className="text-graphite/40">/</span>
              <span className="text-sm text-ink font-bold">記事管理</span>
            </div>
            <h1 className="text-2xl font-black text-ink font-mincho">記事管理</h1>
            <p className="text-graphite/70 text-sm mt-0.5">
              /guide/[slug] で配信する記事の追加・編集・公開管理を行います
            </p>
          </div>
          {mode === "list" && (
            <button onClick={() => setMode("new")}
              className="flex items-center gap-2 bg-ink text-paper px-5 py-2.5 font-bold text-sm hover:bg-ink/90 transition-colors shrink-0">
              <Plus className="w-4 h-4" aria-hidden="true" />
              新規作成
            </button>
          )}
        </div>

        {(mode === "new" || mode === "edit") && (
          <div className="bg-paper border border-rule p-6">
            <h2 className="text-base font-black text-ink mb-5">
              {mode === "new" ? "新規記事を作成" : `「${editTarget?.title}」を編集`}
            </h2>
            <ArticleForm
              initial={mode === "edit" && editTarget
                ? {
                    slug: editTarget.slug,
                    title: editTarget.title,
                    meta_description: editTarget.meta_description,
                    category: editTarget.category,
                    body_markdown: editTarget.body_markdown,
                    hero_image_url: editTarget.hero_image_url,
                    keywords: editTarget.keywords,
                  }
                : { ...EMPTY_FORM }}
              onSave={handleSave}
              onCancel={() => { setMode("list"); setEditTarget(null); }}
              saving={saving}
            />
          </div>
        )}

        {mode === "list" && (
          <div className="bg-paper border border-rule">
            {loading ? (
              <div className="flex items-center justify-center py-16 gap-2 text-graphite/70">
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                読み込み中...
              </div>
            ) : articles.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 gap-3 text-graphite/70">
                <FileText className="w-9 h-9" aria-hidden="true" />
                <p className="text-sm">記事がまだ登録されていません</p>
                <button onClick={() => setMode("new")} className="text-ink text-sm font-bold underline">
                  最初の記事を作成する
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-mist border-b border-rule">
                    <tr>
                      {["タイトル", "カテゴリ", "更新日", "公開状態", "操作"].map((h) => (
                        <th key={h} className="px-4 py-3 text-xs font-bold text-graphite/70 whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {articles.map((article) => (
                      <ArticleRow key={article.id} article={article}
                        onEdit={() => { setEditTarget(article); setMode("edit"); }}
                        onDelete={() => setDeleteTarget(article)}
                        onToggleStatus={() => handleToggleStatus(article)}
                      />
                    ))}
                  </tbody>
                </table>
                <div className="px-4 py-3 border-t border-rule text-xs text-graphite/70">
                  全 <span className="font-numeric tabular-nums">{articles.length}</span> 件
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-paper w-full max-w-md p-6 flex flex-col gap-4">
            <h3 className="font-black text-ink text-lg">削除の確認</h3>
            <p className="text-graphite/70 text-sm">
              「<strong>{deleteTarget.title}</strong>」を削除します。この操作は取り消せません。
            </p>
            <div className="flex gap-3 pt-2">
              <button onClick={() => handleDelete(deleteTarget)}
                className="px-6 py-2.5 bg-seal text-paper font-bold text-sm hover:bg-seal/90 transition-colors">
                削除する
              </button>
              <button onClick={() => setDeleteTarget(null)}
                className="px-6 py-2.5 border border-rule text-graphite font-bold text-sm hover:bg-mist transition-colors">
                キャンセル
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
