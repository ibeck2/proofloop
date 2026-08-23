import { unstable_cache } from "next/cache";
import type { Metadata } from "next";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { SITE_URL } from "@/lib/site-url";
import { Breadcrumb } from "@/components/guide/Breadcrumb";
import { articleCategoryLabel } from "@/lib/guide/articleCategories";

// generateStaticParams が無くとも、unstable_cache で結果そのものをキャッシュに
// 載せなければ supabase-js の fetch は Next のキャッシュに乗らず、このページも
// フルルートキャッシュに乗らない（app/organizations/[id]/page.tsx の実測経過を参照）。
const PAGE_REVALIDATE_SECONDS = 3600;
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

/**
 * 🚨 取得に失敗したときは必ず投げる。null/[]に畳むと、一過性の障害を
 * 「まだ公開されている記事はありません」という誤った表示として3600秒キャッシュしてしまう。
 */
const loadArticlesFromDatabase = async (): Promise<GuideArticleListRow[]> => {
  const { data, error } = await supabase
    .from("guide_articles")
    .select("slug, title, meta_description, category, hero_image_url")
    .eq("status", "published")
    .order("published_at", { ascending: false });
  if (error) throw new Error(`guide_articles fetch failed: ${error.code}`);
  return (data as GuideArticleListRow[] | null) ?? [];
};

const getPublishedArticles = unstable_cache(loadArticlesFromDatabase, ["guide-articles-index"], {
  revalidate: PAGE_REVALIDATE_SECONDS,
  tags: ["guide-articles-index"],
});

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
