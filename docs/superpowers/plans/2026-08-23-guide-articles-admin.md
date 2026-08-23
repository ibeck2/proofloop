# /admin 記事アップロード機能 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/admin/articles`から記事（タイトル・スラッグ・カテゴリ・meta description・アイキャッチ画像・Markdown本文）を作成・編集・公開でき、公開記事が`/guide/[slug]`で配信される機能を作る。`/guide/articles`に一覧ページを設け、sitemapにも反映する。

**Architecture:** 新設する`guide_articles`テーブル（RLSで`status='published'`は公開読み取り・書き込みは管理者のみ）を中心に、既存の`/admin/jobs`と同じ「一覧＋インラインフォーム」パターンの管理画面、Server Componentの`/guide/[slug]`動的ルート（ISR）、`react-markdown`によるMarkdownレンダリングを組み合わせる。既存の`components/guide/Breadcrumb.tsx`（サブプロジェクト2で作成済み）を再利用する。

**Tech Stack:** Next.js 15 App Router / TypeScript / Tailwind CSS / Supabase（Postgres RLS・Storage）/ react-markdown・remark-gfm

## Global Constraints

- デザイントークンは既存6色のみ使用し、新しい色は追加しない。
- 記事URLは`/guide/[slug]`。既存7ページ（credits/money/living-alone/study-abroad/circle/baito/gpa）および記事一覧ページ自身（`articles`）とスラッグが衝突してはならない。
- 公開判定は管理画面で行う（`status`列：`draft`→`published`の2段階）。**GitHub PR方式は使わない**（`docs/superpowers/specs/2026-07-24-content-pipeline-design.md`からの方針転換）。
- ナビゲーションには追加しない（`/guide/articles`はURLとして存在するのみ）。
- RLS・Storageポリシーの管理者判定は、既存の`public.is_system_admin()`（`029_org_claim_rpc.sql`で作成済み、`profiles.role = 'admin'`をチェックする`SECURITY DEFINER STABLE`関数）を再利用する。新しい判定関数は作らない。
- マイグレーションは`.claude/skills/migration-safety/SKILL.md`のチェックリストに従う。本番適用は必ずユーザーの明示的な承認を得てから行う（CLAUDE.md §0）。
- Markdownの生HTML注入は許可しない（`rehype-raw`を使わない）。XSSを構造的に防ぐ。
- 参照spec: `docs/superpowers/specs/2026-08-23-guide-articles-admin-design.md`

---

### Task 1: `lib/guide/`にスラッグ・カテゴリの純粋関数を追加する

**Files:**
- Create: `lib/guide/articleSlug.ts`
- Create: `lib/guide/articleSlug.test.ts`
- Create: `lib/guide/articleCategories.ts`

**Interfaces:**
- Produces:
  - `export const RESERVED_ARTICLE_SLUGS: readonly string[]`
  - `export function slugify(input: string): string`
  - `export function isValidSlug(slug: string): boolean`
  - `export function isReservedSlug(slug: string): boolean`
  - `export type ArticleCategory = "baito" | "career" | "study-abroad" | "credits" | "circle" | "money" | "living-alone" | "gpa" | "other"`
  - `export const ARTICLE_CATEGORIES: readonly { value: ArticleCategory; label: string }[]`
  - `export function articleCategoryLabel(value: string): string`
  - Task 2（DBのCHECK制約）・Task 4（管理画面フォーム）・Task 5/6（公開ページ）がすべてこれらをimportして使う。

- [ ] **Step 1: 失敗するテストを書く**

`lib/guide/articleSlug.test.ts`を作成:

```ts
import { describe, expect, it } from "vitest";
import { slugify, isValidSlug, isReservedSlug, RESERVED_ARTICLE_SLUGS } from "./articleSlug";

describe("slugify", () => {
  it("英語タイトルを小文字ハイフン区切りにする", () => {
    expect(slugify("How To Find A Part-Time Job")).toBe("how-to-find-a-part-time-job");
  });

  it("連続する区切り文字を1つのハイフンにまとめる", () => {
    expect(slugify("foo   bar---baz")).toBe("foo-bar-baz");
  });

  it("先頭・末尾のハイフンを取り除く", () => {
    expect(slugify("  -hello world-  ")).toBe("hello-world");
  });

  it("[a-z0-9]以外の文字は落とす（日本語タイトルは空文字になる＝手動入力が必要）", () => {
    expect(slugify("奨学金の種類")).toBe("");
  });
});

describe("isValidSlug", () => {
  it("半角小文字英数字とハイフン区切りを許可する", () => {
    expect(isValidSlug("scholarship-types-2026")).toBe(true);
  });

  it("大文字・空白・先頭末尾ハイフン・空文字を拒否する", () => {
    expect(isValidSlug("Scholarship Types")).toBe(false);
    expect(isValidSlug("-scholarship")).toBe(false);
    expect(isValidSlug("scholarship-")).toBe(false);
    expect(isValidSlug("")).toBe(false);
  });
});

describe("isReservedSlug", () => {
  it("既存の/guide/*ページと記事一覧ページのスラッグをすべて予約済みとして扱う", () => {
    for (const slug of RESERVED_ARTICLE_SLUGS) {
      expect(isReservedSlug(slug)).toBe(true);
    }
  });

  it("無関係なスラッグは予約済みとして扱わない", () => {
    expect(isReservedSlug("scholarship-types-2026")).toBe(false);
  });
});
```

- [ ] **Step 2: テストが失敗することを確認する**

Run: `npx vitest run lib/guide/articleSlug.test.ts`
Expected: FAIL（`lib/guide/articleSlug`モジュールが存在しない）

- [ ] **Step 3: 最小実装を書く**

`lib/guide/articleSlug.ts`を作成:

```ts
export const RESERVED_ARTICLE_SLUGS = [
  "credits",
  "money",
  "living-alone",
  "study-abroad",
  "circle",
  "baito",
  "gpa",
  "articles",
] as const;

export function slugify(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function isValidSlug(slug: string): boolean {
  return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug);
}

export function isReservedSlug(slug: string): boolean {
  return (RESERVED_ARTICLE_SLUGS as readonly string[]).includes(slug);
}
```

`lib/guide/articleCategories.ts`を作成（テスト無し。既存`/guide`ハブのトピックに対応する静的データ）:

```ts
export type ArticleCategory =
  | "baito"
  | "career"
  | "study-abroad"
  | "credits"
  | "circle"
  | "money"
  | "living-alone"
  | "gpa"
  | "other";

export const ARTICLE_CATEGORIES: readonly { value: ArticleCategory; label: string }[] = [
  { value: "baito", label: "バイト・インターン" },
  { value: "career", label: "就活" },
  { value: "study-abroad", label: "留学" },
  { value: "credits", label: "単位・授業" },
  { value: "circle", label: "サークル" },
  { value: "money", label: "お金・奨学金" },
  { value: "living-alone", label: "一人暮らし" },
  { value: "gpa", label: "GPA" },
  { value: "other", label: "その他" },
];

export function articleCategoryLabel(value: string): string {
  return ARTICLE_CATEGORIES.find((c) => c.value === value)?.label ?? value;
}
```

- [ ] **Step 4: テストが通ることを確認する**

Run: `npx vitest run lib/guide/articleSlug.test.ts`
Expected: PASS（8件すべて成功）

- [ ] **Step 5: 全体のテストスイートを実行する**

Run: `npm test`
Expected: 既存の全テスト＋今回追加した8件がPASS

- [ ] **Step 6: コミット**

```bash
git add lib/guide/articleSlug.ts lib/guide/articleSlug.test.ts lib/guide/articleCategories.ts
git commit -m "$(cat <<'EOF'
feat(guide): 記事のスラッグ・カテゴリの純粋関数を追加

/admin記事アップロード機能の一部として、スラッグの自動生成・妥当性検証・
既存/guide/*ページとの衝突チェック、カテゴリの固定リストをlib/guide/に
切り出しテストを書いた。DBスキーマ・管理画面UI・公開ページはこの後の
タスクで実装する。
EOF
)"
```

---

### Task 2: `guide_articles`テーブルとStorageバケットのマイグレーションを書く（本番適用はしない）

**Files:**
- Create: `supabase/migrations/074_guide_articles.sql`

**Interfaces:**
- Consumes: 既存の`public.is_system_admin()`（`029_org_claim_rpc.sql`）
- Produces: テーブル`public.guide_articles`（列は下記）、Storageバケット`guide-article-images`。Task 4（管理画面）・Task 5/6（公開ページ）・Task 7（本番適用）が対象にする。

このタスクは**マイグレーションファイルを書いて自己レビューするだけ**。本番のSupabaseには適用しない（Task 7で、ユーザーの明示的な承認を得てから別途行う）。

- [ ] **Step 1: マイグレーションファイルを書く**

`supabase/migrations/074_guide_articles.sql`を作成:

```sql
-- 074 guide_articles: /admin記事アップロード機能の受け皿テーブル
--
-- 量産記事を /guide/[slug] の動的ルートで配信するためのテーブル。
-- 公開判定は管理画面（/admin/articles）で行い、GitHub PR方式は使わない
-- （docs/superpowers/specs/2026-07-24-content-pipeline-design.md からの方針転換。
--  詳細は docs/superpowers/specs/2026-08-23-guide-articles-admin-design.md）。
--
-- admin判定は 029_org_claim_rpc.sql で作成済みの public.is_system_admin() を再利用する。

CREATE TABLE public.guide_articles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  meta_description text NOT NULL,
  category text NOT NULL CHECK (category IN (
    'baito', 'career', 'study-abroad', 'credits', 'circle', 'money', 'living-alone', 'gpa', 'other'
  )),
  body_markdown text NOT NULL,
  hero_image_url text,
  keywords text[],
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  author_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz
);

CREATE INDEX idx_guide_articles_status_published_at
  ON public.guide_articles (status, published_at DESC);

ALTER TABLE public.guide_articles ENABLE ROW LEVEL SECURITY;

-- 公開記事は誰でも読める（anon含む）。下書きは管理者のみ。
CREATE POLICY "guide_articles_select_published_or_admin"
  ON public.guide_articles
  FOR SELECT
  USING (status = 'published' OR public.is_system_admin());

CREATE POLICY "guide_articles_admin_insert"
  ON public.guide_articles
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_system_admin());

CREATE POLICY "guide_articles_admin_update"
  ON public.guide_articles
  FOR UPDATE
  TO authenticated
  USING (public.is_system_admin())
  WITH CHECK (public.is_system_admin());

CREATE POLICY "guide_articles_admin_delete"
  ON public.guide_articles
  FOR DELETE
  TO authenticated
  USING (public.is_system_admin());

-- updated_at 自動更新（クロステーブル参照が無いのでSECURITY DEFINERは不要）
CREATE OR REPLACE FUNCTION public.set_guide_articles_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER guide_articles_set_updated_at
  BEFORE UPDATE ON public.guide_articles
  FOR EACH ROW EXECUTE FUNCTION public.set_guide_articles_updated_at();

-- --------------------------------------------
-- Storage: アイキャッチ画像バケット（公開読み取り・書き込みは管理者のみ）
-- --------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES ('guide-article-images', 'guide-article-images', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "guide_article_images_admin_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'guide-article-images' AND public.is_system_admin());

CREATE POLICY "guide_article_images_admin_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'guide-article-images' AND public.is_system_admin())
  WITH CHECK (bucket_id = 'guide-article-images' AND public.is_system_admin());

CREATE POLICY "guide_article_images_admin_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'guide-article-images' AND public.is_system_admin());
```

（`public: true`のバケットはSupabaseの仕様で公開URL経由の読み取りがRLSをバイパスするため、SELECTポリシーは不要。書き込み系のみ管理者に絞る。テーブル側は`051_task_attachments.sql`と同じく、Supabaseのデフォルト権限＋RLSポリシーのみに依存し、独自のGRANT/REVOKEは追加しない）

- [ ] **Step 2: `migration-safety`のチェックリストで自己レビューする**

`.claude/skills/migration-safety/SKILL.md`の「本番適用前の最終チェックリスト」を、このファイルに対して確認する：
- `REVOKE`単体ではなく列を絞る箇所は無いか（無い＝該当なし）
- upsertを使う設計か（使わない設計＝該当なし。Task 4の管理画面フォームは`insert`/`update().eq()`を使う）
- `SECURITY DEFINER`関数を新設していないか（していない。`is_system_admin()`は既存を再利用するのみ）
- 型チェックのため`npx tsc --noEmit`を実行し、他ファイルへの影響が無いことを確認する（このタスクはSQLのみ追加のため影響は無い見込み）

- [ ] **Step 3: `rls-migration-reviewer`サブエージェントでレビューする**

`rls-migration-reviewer`エージェントにこのファイル（`supabase/migrations/074_guide_articles.sql`）のレビューを依頼する。指摘があれば修正し、再レビューする。

- [ ] **Step 4: コミット**

```bash
git add supabase/migrations/074_guide_articles.sql
git commit -m "$(cat <<'EOF'
feat(guide): guide_articlesテーブルのマイグレーションを追加（未適用）

/admin記事アップロード機能のデータモデル。テーブル・RLS（公開記事は
誰でも読める、書き込みは管理者のみ）・アイキャッチ画像用Storageバケット
guide-article-imagesを定義。admin判定は029で作成済みのis_system_admin()
を再利用。rls-migration-reviewerでレビュー済み。

本番へはまだ適用していない。適用はTask 7でユーザーの明示的な承認を
得てから行う。
EOF
)"
```

---

### Task 3: Markdownレンダリングコンポーネントを追加する

**Files:**
- Modify: `package.json`（依存追加）
- Create: `components/guide/ArticleMarkdown.tsx`

**Interfaces:**
- Produces: `export function ArticleMarkdown(props: { source: string }): JSX.Element`。Task 4（管理画面のプレビュー）・Task 5（公開記事ページ）がimportして使う。

- [ ] **Step 1: 依存を追加する**

Run: `npm install react-markdown remark-gfm`
Expected: `package.json`の`dependencies`に`react-markdown`・`remark-gfm`が追加される

- [ ] **Step 2: コンポーネントを実装する**

`components/guide/ArticleMarkdown.tsx`を作成:

```tsx
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

const components: Components = {
  h1: ({ children }) => (
    <h1 className="font-mincho text-2xl md:text-3xl font-bold text-ink mt-8 mb-4">{children}</h1>
  ),
  h2: ({ children }) => (
    <h2 className="font-mincho text-xl md:text-2xl font-bold text-ink mt-8 mb-3">{children}</h2>
  ),
  h3: ({ children }) => (
    <h3 className="text-lg font-bold text-ink mt-6 mb-2">{children}</h3>
  ),
  p: ({ children }) => <p className="text-graphite leading-relaxed mb-4">{children}</p>,
  a: ({ href, children }) => (
    <a
      href={href}
      className="text-ink underline hover:opacity-80"
      target={href?.startsWith("http") ? "_blank" : undefined}
      rel={href?.startsWith("http") ? "noopener noreferrer" : undefined}
    >
      {children}
    </a>
  ),
  ul: ({ children }) => (
    <ul className="list-disc pl-6 text-graphite leading-relaxed mb-4 flex flex-col gap-1">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="list-decimal pl-6 text-graphite leading-relaxed mb-4 flex flex-col gap-1">{children}</ol>
  ),
  li: ({ children }) => <li>{children}</li>,
  strong: ({ children }) => <strong className="text-ink font-bold">{children}</strong>,
  blockquote: ({ children }) => (
    <blockquote className="border-l-4 border-ink bg-mist pl-4 py-2 my-4 text-graphite">{children}</blockquote>
  ),
  table: ({ children }) => (
    <div className="overflow-x-auto mb-4">
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="py-2 px-3 border-b border-rule text-left font-bold text-ink">{children}</th>
  ),
  td: ({ children }) => <td className="py-2 px-3 border-b border-rule text-graphite">{children}</td>,
};

export function ArticleMarkdown({ source }: { source: string }) {
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
      {source}
    </ReactMarkdown>
  );
}
```

（`rehype-raw`は使わない＝Markdown内の生HTMLはエスケープされ実行されない。XSSを構造的に防ぐ）

- [ ] **Step 3: 型チェックを通す**

Run: `npx tsc --noEmit`
Expected: エラー無し

- [ ] **Step 4: コミット**

```bash
git add package.json package-lock.json components/guide/ArticleMarkdown.tsx
git commit -m "$(cat <<'EOF'
feat(guide): Markdownレンダリングコンポーネントを追加

react-markdown・remark-gfmを追加し、記事本文（Markdown）を既存の6色
デザイントークンに沿ってレンダリングするcomponents/guide/ArticleMarkdown.tsx
を作成。生HTML注入は許可しない設定（rehype-raw不使用）。管理画面の
プレビューと公開記事ページの両方から使う。
EOF
)"
```

---

### Task 4: `/admin/articles`管理画面を作る

**Files:**
- Create: `app/admin/articles/page.tsx`
- Modify: `app/admin/page.tsx`

**Interfaces:**
- Consumes: `slugify`/`isValidSlug`/`isReservedSlug` from `@/lib/guide/articleSlug`（Task 1）、`ARTICLE_CATEGORIES`/`articleCategoryLabel`/`ArticleCategory` from `@/lib/guide/articleCategories`（Task 1）、`ArticleMarkdown` from `@/components/guide/ArticleMarkdown`（Task 3）、Storageバケット`guide-article-images`・テーブル`guide_articles`（Task 2、未適用でもこのタスクの型チェックには影響しない）
- Produces: なし（末端の管理画面ページ）

`/admin/jobs`（`app/admin/jobs/page.tsx`）と同じ「一覧＋インラインフォーム（`mode: "list" | "new" | "edit"`）」パターンに合わせる。`/admin`配下は既存の`middleware.ts`（Basic認証、`/admin/:path*`にマッチ）で二重にゲートされているため、このページ自体は`/admin/jobs`と同じ`profiles.role === 'admin'`チェックのみを実装する。

- [ ] **Step 1: `app/admin/articles/page.tsx`を実装する**

```tsx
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
```

- [ ] **Step 2: `app/admin/page.tsx`のメニューに「記事管理」を追加する**

import文の置き換え:

置き換え前:
```tsx
import { Briefcase, ClipboardCheck, Flag, MessageSquare, ShieldCheck, Star, Users } from "lucide-react";
```

置き換え後:
```tsx
import { Briefcase, ClipboardCheck, FileText, Flag, MessageSquare, ShieldCheck, Star, Users } from "lucide-react";
```

menuItems配列の置き換え:

置き換え前:
```tsx
      {
        href: "/admin/jobs",
        title: "求人管理",
        description: "バイト・インターン案件の追加・編集・削除・公開管理を行います。",
        Icon: Briefcase,
      },
      {
        href: "/admin/claims",
```

置き換え後:
```tsx
      {
        href: "/admin/jobs",
        title: "求人管理",
        description: "バイト・インターン案件の追加・編集・削除・公開管理を行います。",
        Icon: Briefcase,
      },
      {
        href: "/admin/articles",
        title: "記事管理",
        description: "/guide/[slug]で配信する記事の作成・編集・公開管理を行います。",
        Icon: FileText,
      },
      {
        href: "/admin/claims",
```

- [ ] **Step 3: 型チェック・lintを通す**

Run: `npx tsc --noEmit`
Expected: エラー無し

Run: `npx eslint app/admin/articles/page.tsx app/admin/page.tsx`
Expected: エラー無し（worktree特有の`@next/next`プラグイン競合が出た場合は既知の環境要因なので無視してよい）

- [ ] **Step 4: 既存テストスイートを実行する**

Run: `npm test`
Expected: 全件PASS

- [ ] **Step 5: コミット**

```bash
git add app/admin/articles/page.tsx app/admin/page.tsx
git commit -m "$(cat <<'EOF'
feat(guide): /admin/articles 管理画面を追加

/admin/jobsと同じ「一覧＋インラインフォーム」パターンで記事の作成・編集・
削除・公開/非公開切り替えを行う管理画面を実装。タイトルからのスラッグ
自動生成（手動編集可）・カテゴリ選択・アイキャッチ画像アップロード
（Storageバケットguide-article-images）・Markdown本文のテキストエリア+
プレビューを含む。/adminダッシュボードのメニューにも追加した。

guide_articlesテーブルは未適用（Task 2で作成、Task 7で本番適用）のため、
この時点ではDB接続時にエラーになる。型チェックとlintのみ通す。
EOF
)"
```

---

### Task 5: 公開記事ページ `/guide/[slug]` を作る

**Files:**
- Create: `app/guide/[slug]/page.tsx`

**Interfaces:**
- Consumes: `Breadcrumb` from `@/components/guide/Breadcrumb`、`ArticleMarkdown` from `@/components/guide/ArticleMarkdown`、`articleCategoryLabel` from `@/lib/guide/articleCategories`、`SITE_URL` from `@/lib/site-url`
- Produces: なし

- [ ] **Step 1: `app/guide/[slug]/page.tsx`を実装する**

```tsx
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { SITE_URL } from "@/lib/site-url";
import { Breadcrumb } from "@/components/guide/Breadcrumb";
import { ArticleMarkdown } from "@/components/guide/ArticleMarkdown";
import { articleCategoryLabel } from "@/lib/guide/articleCategories";

export const revalidate = 3600;

type GuideArticleRow = {
  slug: string;
  title: string;
  meta_description: string;
  category: string;
  body_markdown: string;
  hero_image_url: string | null;
};

async function getPublishedArticle(slug: string): Promise<GuideArticleRow | null> {
  const { data } = await supabase
    .from("guide_articles")
    .select("slug, title, meta_description, category, body_markdown, hero_image_url")
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();
  return (data as GuideArticleRow | null) ?? null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const article = await getPublishedArticle(slug);
  if (!article) return {};

  const url = `${SITE_URL}/guide/${slug}`;
  const title = `${article.title} | ProofLoop`;

  return {
    title,
    description: article.meta_description,
    openGraph: {
      type: "article",
      url,
      siteName: "ProofLoop",
      title,
      description: article.meta_description,
      locale: "ja_JP",
      images: article.hero_image_url ? [{ url: article.hero_image_url }] : undefined,
    },
    alternates: { canonical: url },
  };
}

export default async function GuideArticlePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const article = await getPublishedArticle(slug);
  if (!article) notFound();

  return (
    <div className="bg-paper text-ink min-h-screen font-body pb-20 md:pb-0">
      <main className="w-full max-w-3xl mx-auto px-6 py-12 md:py-20 flex flex-col gap-16">
        <Breadcrumb
          items={[
            { label: "ホーム", href: "/" },
            { label: "新入生ガイド", href: "/guide" },
            { label: article.title },
          ]}
        />
        <section className="flex flex-col gap-4">
          <span className="text-ink text-sm font-bold tracking-widest uppercase">
            {articleCategoryLabel(article.category)}
          </span>
          <h1 className="text-ink text-3xl md:text-4xl font-black leading-tight tracking-tight font-mincho">
            {article.title}
          </h1>
          {article.hero_image_url && (
            <img
              src={article.hero_image_url}
              alt=""
              className="w-full aspect-video object-cover border border-rule"
            />
          )}
        </section>

        <ArticleMarkdown source={article.body_markdown} />
      </main>
    </div>
  );
}
```

- [ ] **Step 2: 型チェック・lintを通す**

Run: `npx tsc --noEmit`
Expected: エラー無し

Run: `npx eslint "app/guide/[slug]/page.tsx"`
Expected: エラー無し（worktree特有のプラグイン競合は無視してよい）

- [ ] **Step 3: 既存テストスイートを実行する**

Run: `npm test`
Expected: 全件PASS

- [ ] **Step 4: コミット**

```bash
git add "app/guide/[slug]/page.tsx"
git commit -m "$(cat <<'EOF'
feat(guide): 公開記事ページ /guide/[slug] を追加

status='published'の記事をISR（1時間ごとの再検証）で配信するServer
Componentを実装。下書き・存在しないslugは404。canonical/OGP/titleは
既存/guide/*ページと同じ規約（「| ProofLoop」を明示）。パンくずと
Markdownレンダリングはサブプロジェクト2・Task 3で作った共通コンポーネント
を再利用する。

guide_articlesテーブルは未適用（Task 7で本番適用）のため、この時点では
実際にアクセスするとDBエラーになる。型チェックのみ通す。
EOF
)"
```

---

### Task 6: 記事一覧ページ `/guide/articles` と sitemap 連携を追加する

**Files:**
- Create: `app/guide/articles/page.tsx`
- Modify: `app/sitemap.ts`

**Interfaces:**
- Consumes: `Breadcrumb` from `@/components/guide/Breadcrumb`、`articleCategoryLabel` from `@/lib/guide/articleCategories`、`SITE_URL` from `@/lib/site-url`
- Produces: なし

- [ ] **Step 1: `app/guide/articles/page.tsx`を実装する**

```tsx
import type { Metadata } from "next";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { SITE_URL } from "@/lib/site-url";
import { Breadcrumb } from "@/components/guide/Breadcrumb";
import { articleCategoryLabel } from "@/lib/guide/articleCategories";

export const revalidate = 3600;

export const metadata: Metadata = {
  title: "記事一覧 | ProofLoop",
  description: "ProofLoopが公開している大学生活お役立ち記事の一覧です。",
  alternates: { canonical: `${SITE_URL}/guide/articles` },
};

type GuideArticleListRow = {
  slug: string;
  title: string;
  meta_description: string;
  category: string;
  hero_image_url: string | null;
};

async function getPublishedArticles(): Promise<GuideArticleListRow[]> {
  const { data } = await supabase
    .from("guide_articles")
    .select("slug, title, meta_description, category, hero_image_url")
    .eq("status", "published")
    .order("published_at", { ascending: false });
  return (data as GuideArticleListRow[] | null) ?? [];
}

export default async function GuideArticlesIndexPage() {
  const articles = await getPublishedArticles();

  return (
    <div className="bg-paper text-ink min-h-screen font-body pb-20 md:pb-0">
      <main className="w-full max-w-[1200px] mx-auto px-6 py-12 md:py-20 flex flex-col gap-16">
        <Breadcrumb
          items={[
            { label: "ホーム", href: "/" },
            { label: "新入生ガイド", href: "/guide" },
            { label: "記事一覧" },
          ]}
        />

        <section className="flex flex-col gap-6 max-w-2xl">
          <h1 className="text-ink text-3xl md:text-5xl font-black leading-tight tracking-tight font-mincho">
            記事一覧
          </h1>
        </section>

        <section className="flex flex-col gap-6">
          {articles.length === 0 ? (
            <p className="text-graphite">まだ公開されている記事はありません。</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {articles.map((article) => (
                <Link
                  key={article.slug}
                  href={`/guide/${article.slug}`}
                  className="group border border-rule hover:border-ink/40 hover:shadow-sm transition-all flex flex-col gap-3 h-full overflow-hidden"
                >
                  {article.hero_image_url ? (
                    <img src={article.hero_image_url} alt="" className="w-full aspect-video object-cover" />
                  ) : (
                    <div className="w-full aspect-video bg-mist" />
                  )}
                  <div className="p-5 flex flex-col gap-2 flex-1">
                    <span className="text-ink text-xs font-bold tracking-widest uppercase">
                      {articleCategoryLabel(article.category)}
                    </span>
                    <h2 className="text-ink font-black text-base">{article.title}</h2>
                    <p className="text-graphite text-sm leading-relaxed line-clamp-2">{article.meta_description}</p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
```

- [ ] **Step 2: `app/sitemap.ts`に記事一覧ページの静的エントリを追加する**

置き換え前:
```ts
    {
      url: `${SITE_URL}/guide/living-alone`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/guide/baito`,
```

置き換え後:
```ts
    {
      url: `${SITE_URL}/guide/living-alone`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/guide/articles`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.7,
    },
    {
      url: `${SITE_URL}/guide/baito`,
```

- [ ] **Step 3: `app/sitemap.ts`に公開記事の動的エントリを追加する**

置き換え前（`organizations`の動的取得ブロック。既存の`let orgPages`宣言部分から書き換える）:
```ts
  let orgPages: MetadataRoute.Sitemap = [];
  if (supabaseUrl && supabaseAnonKey) {
    try {
      const supabase = createClient(supabaseUrl, supabaseAnonKey);
```

置き換え後:
```ts
  let orgPages: MetadataRoute.Sitemap = [];
  let articlePages: MetadataRoute.Sitemap = [];
  if (supabaseUrl && supabaseAnonKey) {
    try {
      const supabase = createClient(supabaseUrl, supabaseAnonKey);
```

続けて、`orgPages = orgs.map(...)`の直後に記事取得を追加する。

置き換え前:
```ts
      orgPages = orgs.map((org) => ({
        url: `${SITE_URL}/organizations/${org.id}`,
        lastModified: new Date(org.created_at ?? new Date()),
        changeFrequency: "weekly" as const,
        priority: 0.7,
      }));
    } catch {
      // 取得失敗時は静的ページのみ返す
      console.error("sitemap: organizations fetch failed");
    }
  } else {
    console.warn("sitemap: Supabase env not set — 静的ページのみ生成します");
  }

  return [...staticPages, ...orgPages];
}
```

置き換え後:
```ts
      orgPages = orgs.map((org) => ({
        url: `${SITE_URL}/organizations/${org.id}`,
        lastModified: new Date(org.created_at ?? new Date()),
        changeFrequency: "weekly" as const,
        priority: 0.7,
      }));

      const { data: articles, error: articlesError } = await supabase
        .from("guide_articles")
        .select("slug, published_at")
        .eq("status", "published");

      if (articlesError) {
        console.error("sitemap: guide_articles fetch failed", articlesError);
      } else {
        articlePages = (articles ?? []).map((a: { slug: string; published_at: string | null }) => ({
          url: `${SITE_URL}/guide/${a.slug}`,
          lastModified: new Date(a.published_at ?? new Date()),
          changeFrequency: "monthly" as const,
          priority: 0.7,
        }));
      }
    } catch {
      // 取得失敗時は静的ページのみ返す
      console.error("sitemap: organizations fetch failed");
    }
  } else {
    console.warn("sitemap: Supabase env not set — 静的ページのみ生成します");
  }

  return [...staticPages, ...orgPages, ...articlePages];
}
```

- [ ] **Step 4: 型チェック・lintを通す**

Run: `npx tsc --noEmit`
Expected: エラー無し

Run: `npx eslint app/guide/articles/page.tsx app/sitemap.ts`
Expected: エラー無し（worktree特有のプラグイン競合は無視してよい）

- [ ] **Step 5: 既存テストスイートを実行する**

Run: `npm test`
Expected: 全件PASS

- [ ] **Step 6: コミット**

```bash
git add app/guide/articles/page.tsx app/sitemap.ts
git commit -m "$(cat <<'EOF'
feat(guide): 記事一覧ページ /guide/articles と sitemap 連携を追加

公開記事を新しい順に一覧表示するapp/guide/articles/page.tsxを追加
（ナビゲーションには追加しない）。app/sitemap.tsに/guide/articles自体の
静的エントリと、organizationsと同じパターンでの公開記事の動的エントリを
追加した。

guide_articlesテーブルは未適用（Task 7で本番適用）のため、この時点では
実際にアクセスするとDBエラーになる。型チェックのみ通す。
EOF
)"
```

---

### Task 7: マイグレーションを本番に適用する（コントローラーが直接実施・要ユーザー承認）

**Files:** なし（DB操作のみ）

**このタスクはsubagentに委譲せず、コントローラー（メインセッション）が直接、Supabase MCPツールで実施する。** DBスキーマ変更は「本番に適用する前にユーザーの明示的な承認を得る」というCLAUDE.md §0の方針に基づき、このタスクの開始時に必ずユーザーに確認する。

- [ ] **Step 1: ユーザーに本番適用の承認を得る**

`AskUserQuestion`等で、`supabase/migrations/074_guide_articles.sql`（Task 2でレビュー済み）を本番のSupabaseプロジェクトに適用してよいか確認する。

- [ ] **Step 2: 適用済みマイグレーション一覧を確認する**

Supabase MCPの`list_migrations`で、074が未適用であることを確認する。

- [ ] **Step 3: `BEGIN...ROLLBACK`でドライラン検証する**

`execute_sql`で、`074_guide_articles.sql`の内容を`BEGIN;`と`ROLLBACK;`で挟んで実行し、構文・論理エラーが無いことを本番に対して安全に確認する（`.claude/skills/migration-safety/SKILL.md`のチェックリスト5番目の手法）。

- [ ] **Step 4: 本番に適用する**

Supabase MCPの`apply_migration`で、`name: "074_guide_articles"`として実際に適用する。

- [ ] **Step 5: 適用結果を検証する**

- `execute_sql`で`select policyname, cmd from pg_policies where tablename = 'guide_articles';`を実行し、Step 1で定義した4つのポリシーが実在することを確認する（`migration-safety`チェックリスト1番目）
- `execute_sql`で`select id, public from storage.buckets where id = 'guide-article-images';`を実行し、バケットが`public = true`で存在することを確認する
- Supabase MCPの`get_advisors`（security）を実行し、この変更に起因する新しい警告が無いことを確認する

- [ ] **Step 6: `docs/task-board.md`に検証記録を残す**

`migration-safety`のチェックリスト6番目に従い、適用日時・検証内容（Step 5の結果）を`docs/task-board.md`に短く追記する。

---

### Task 8: ブラウザでの目視確認

**Files:** なし（コード変更を伴わない検証タスク）

**Task 7（本番マイグレーション適用）が完了してから着手する。** このタスクもコントローラーが直接実施する。

- [ ] **Step 1: 開発サーバーを起動する**

Run: `netstat -ano | findstr :3000`（先客プロセスが無いことを確認）
worktree直下に`.env.local`が無い場合はメインチェックアウトからコピーする（gitignore対象、コミットしない）。
Run: `npm run dev`（バックグラウンドで起動。**このタスク中は`npm run build`を実行しない**）

- [ ] **Step 2: 管理者としての記事作成〜公開フローを確認する**

- 管理者アカウントでログインし`/admin`から「記事管理」→`/admin/articles`に遷移できることを確認する
- 「新規作成」でタイトル・meta description・カテゴリ・アイキャッチ画像・Markdown本文を入力し、本文プレビューがリアルタイムで更新されることを確認する
- スラッグがタイトルから自動生成され、手動編集すると自動生成が止まることを確認する
- 既存の`/guide/*`スラッグ（例: `credits`）を入力するとエラーになることを確認する
- 「下書き保存」→一覧に「下書き」ステータスで表示されることを確認する
- 編集画面を開き「公開する」→一覧で「公開中」に変わることを確認する

- [ ] **Step 3: 非管理者でのアクセス拒否を確認する**

非管理者アカウント（またはログアウト状態）で`/admin/articles`に直接アクセスし、トップページにリダイレクトされることを確認する。

- [ ] **Step 4: 公開記事の表示を確認する**

- Step 2で公開した記事の`/guide/<slug>`にアクセスし、パンくず・タイトル・アイキャッチ画像・Markdown本文（見出し・リスト・リンク等）が正しくレンダリングされることを確認する
- ページソースまたは開発者ツールで`<title>`が「〇〇 | ProofLoop」になっていること、canonicalタグが`https://proofloop.jp/guide/<slug>`になっていることを確認する
- 下書きに戻した記事の`/guide/<slug>`にアクセスし、404になることを確認する
- 存在しないslug（例: `/guide/does-not-exist`）で404になることを確認する

- [ ] **Step 5: 記事一覧とsitemapを確認する**

- `/guide/articles`を開き、公開済みの記事がカードで一覧表示されることを確認する
- `/sitemap.xml`に公開記事のURLと`/guide/articles`が含まれることを確認する

- [ ] **Step 6: 開発サーバーを停止する**

Run: `netstat -ano | findstr ":3000"`でPIDを確認し、`Stop-Process -Id <PID> -Force`で実プロセスを終了する。

問題が見つかった場合はここで修正し、直前のタスクのコミットに追加コミットを積む（`--amend`はしない）。DBデータの後始末（テスト用に作成した記事の削除）が必要な場合は、`/admin/articles`から削除するか、Supabase MCPの`execute_sql`で削除する。
