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
