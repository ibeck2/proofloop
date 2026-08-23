import { cache } from "react";
import { unstable_cache } from "next/cache";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { SITE_URL } from "@/lib/site-url";
import { Breadcrumb } from "@/components/guide/Breadcrumb";
import { ArticleMarkdown } from "@/components/guide/ArticleMarkdown";
import { articleCategoryLabel } from "@/lib/guide/articleCategories";

// ⚠️ 下の revalidate と必ず同じ値にする（`export const revalidate` はリテラルしか
// 書けず定数を参照できないため二重管理）。ISR を成立させるには「generateStaticParams」
// と「unstable_cache」の両方が要る（supabase-js は fetch に AbortSignal を渡すため
// Next の fetch キャッシュに乗らない）。実測経過は app/organizations/[id]/page.tsx 参照。
const PAGE_REVALIDATE_SECONDS = 3600;
export const revalidate = 3600;

// 空配列を返すのは意図的：ビルド時には1件も事前生成せず、dynamicParams の既定（true）
// により初回アクセスで生成する。
export async function generateStaticParams(): Promise<{ slug: string }[]> {
  return [];
}

type GuideArticleRow = {
  slug: string;
  title: string;
  meta_description: string;
  category: string;
  body_markdown: string;
  hero_image_url: string | null;
  keywords: string[] | null;
};

/**
 * 🚨 取得に失敗したときは必ず投げる。maybeSingle() は「0件」を
 * data:null, error:null に畳んでくれるので、ここに来る error は本物の取得失敗のみ。
 * null に畳むと一過性の障害（接続断・タイムアウト等）が3600秒キャッシュに固定され、
 * 実在する記事が最大1時間404を返し続ける。
 */
const loadArticleFromDatabase = async (slug: string): Promise<GuideArticleRow | null> => {
  const { data, error } = await supabase
    .from("guide_articles")
    .select("slug, title, meta_description, category, body_markdown, hero_image_url, keywords")
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();
  if (error) throw new Error(`guide_articles fetch failed: ${error.code}`);
  return (data as GuideArticleRow | null) ?? null;
};

// generateMetadata と本体レンダリングの両方から使うためリクエスト単位でもメモ化する。
const getPublishedArticle = cache((slug: string) =>
  unstable_cache(() => loadArticleFromDatabase(slug), ["guide-article", slug], {
    revalidate: PAGE_REVALIDATE_SECONDS,
    tags: [`guide-article:${slug}`],
  })()
);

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
    keywords: article.keywords && article.keywords.length > 0 ? article.keywords : undefined,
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
