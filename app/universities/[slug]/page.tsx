import type { Metadata } from "next";
import { unstable_cache } from "next/cache";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { ArrowUp, Search } from "lucide-react";
import { Breadcrumb } from "@/components/guide/Breadcrumb";
import ListingNotice from "@/components/legal/ListingNotice";
import {
  groupUniversityOrganizations,
  loadUniversityOrganizations,
  universityDirectoryPath,
  universityNameFromSlug,
} from "@/lib/organizations/universityDirectory";
import { SITE_URL } from "@/lib/site-url";

type Props = { params: Promise<{ slug: string }> };

// 初回アクセス時に生成する。Supabase 側の fetch がキャッシュされない場合にも備える。
export const revalidate = 300;

export async function generateStaticParams(): Promise<{ slug: string }[]> {
  return [];
}

const getDirectory = unstable_cache(
  async (university: string) => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) throw new Error("university directory: Supabase env not set");
    return loadUniversityOrganizations(createClient(url, key), university);
  },
  ["university-directory"],
  { revalidate: 300 }
);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const university = universityNameFromSlug((await params).slug);
  if (!university) notFound();

  const title = `${university}のサークル・学生団体一覧`;
  const description = `${university}のサークルや部活、学生団体を分野別に紹介します。団体名や活動内容で検索して、気になる団体の紹介ページを確認できます。`;
  const url = `${SITE_URL}${universityDirectoryPath(university)}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      siteName: "ProofLoop",
      locale: "ja_JP",
      url,
      title: `${title} | ProofLoop`,
      description,
    },
    twitter: { card: "summary", title, description },
  };
}

export default async function UniversityDirectoryPage({ params }: Props) {
  const university = universityNameFromSlug((await params).slug);
  if (!university) notFound();
  const rows = await getDirectory(university);
  if (!rows.length) notFound();
  const groups = groupUniversityOrganizations(rows);
  const school = university === "早稲田大学" ? "waseda" : university === "慶應義塾大学" ? "keio" : "other";

  return (
    <>
      <main className="mx-auto max-w-[1100px] bg-paper px-5 py-8 font-body text-graphite md:px-8 md:py-12">
        <Breadcrumb
          className="mb-6"
          items={[
            { label: "大学から探す", href: "/#directory-heading" },
            { label: university },
          ]}
        />
        <h1 className="font-mincho text-2xl font-bold leading-relaxed text-ink md:text-4xl md:leading-relaxed">
          {university}のサークル・学生団体一覧
        </h1>
        <p className="mt-3 text-sm leading-relaxed md:text-base">
          <strong className="font-numeric text-ink">{rows.length.toLocaleString("ja-JP")}</strong>
          団体を掲載しています。気になる分野を選ぶと、その一覧に移動できます。
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-4 text-sm">
          <Link
            href={`/search?university=${encodeURIComponent(university)}`}
            className="inline-flex items-center gap-2 bg-ink px-4 py-3 font-bold text-paper hover:bg-ink/90"
          >
            <Search size={16} aria-hidden="true" />
            この大学内で絞り込む
          </Link>
          <Link href={`/freshers?school=${school}`} className="text-ink font-bold underline underline-offset-4">
            {school === "other" ? "新入生向けの入学準備リスト" : `${university}の入学準備リスト`}
          </Link>
          <Link href="/guide/circle" className="text-ink underline underline-offset-4">
            サークルの選び方
          </Link>
        </div>
        <nav id="fields" aria-label="分野別の目次" className="mt-10 scroll-mt-20">
          <ul className="grid grid-cols-2 gap-px border border-rule bg-rule sm:grid-cols-3 lg:grid-cols-4">
            {groups.map(({ id, label, organizations }) => (
              <li key={id} className="bg-paper">
                <a
                  href={`#${id}`}
                  className="flex h-full items-center justify-between gap-2 p-3 text-sm text-ink hover:bg-mist md:p-4"
                >
                  <span className="font-bold">{label}</span>
                  <span className="shrink-0 font-numeric tabular-nums">{organizations.length}件</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
        {groups.map(({ id, label, organizations }) => (
          <section key={id} aria-labelledby={id} className="mt-12">
            <h2
              id={id}
              className="scroll-mt-20 border-b border-ink pb-3 font-mincho text-xl font-bold text-ink md:text-2xl"
            >
              {label}
              <span className="ml-3 font-numeric text-sm font-normal tabular-nums">
                {organizations.length}件
              </span>
            </h2>
            <ul className="grid grid-cols-1 gap-x-8 md:grid-cols-2">
              {organizations.map((org) => (
                <li key={org.id} className="border-b border-rule">
                  <a
                    href={`/organizations/${encodeURIComponent(org.id)}`}
                    className="block h-full break-words py-3.5 text-sm leading-relaxed text-ink underline-offset-4 hover:underline md:text-base"
                  >
                    {org.name?.trim() || "団体名未登録"}
                  </a>
                </li>
              ))}
            </ul>
            <a href="#fields" className="mt-3 inline-flex items-center gap-1 py-2 text-sm text-ink hover:underline">
              <ArrowUp size={14} aria-hidden="true" />
              分野の目次に戻る
            </a>
          </section>
        ))}
      </main>
      <ListingNotice />
    </>
  );
}
