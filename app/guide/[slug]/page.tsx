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
