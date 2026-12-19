import type { SupabaseClient } from "@supabase/supabase-js";
import { DIRECTORY_CATEGORIES, OPERATIONS_ORGANIZATION_ID } from "./directory";

/** URL は表示順や大学名の変更で変わらないように明示しておく。 */
export const UNIVERSITY_DIRECTORY = [
  { slug: "hokkaido", name: "北海道大学" },
  { slug: "tohoku", name: "東北大学" },
  { slug: "utokyo", name: "東京大学" },
  { slug: "nagoya", name: "名古屋大学" },
  { slug: "kyoto", name: "京都大学" },
  { slug: "osaka", name: "大阪大学" },
  { slug: "kyushu", name: "九州大学" },
  { slug: "hitotsubashi", name: "一橋大学" },
  { slug: "science-tokyo", name: "東京科学大学" },
  { slug: "keio", name: "慶應義塾大学" },
  { slug: "waseda", name: "早稲田大学" },
  { slug: "sophia", name: "上智大学" },
  { slug: "icu", name: "国際基督教大学" },
] as const;

export function universityDirectoryPath(name: string): string | null {
  const university = UNIVERSITY_DIRECTORY.find((entry) => entry.name === name);
  return university ? `/universities/${university.slug}` : null;
}

export function universityNameFromSlug(slug: string): string | null {
  return UNIVERSITY_DIRECTORY.find((entry) => entry.slug === slug)?.name ?? null;
}

type DirectoryRow = { id: string; name: string | null; category: string | null };

/**
 * サーバー側の返却上限が変わっても途中で止まらないよう、実際の行数だけ進む。
 * 部分的な一覧が成功としてキャッシュされないよう、欠落・重複時は失敗にする。
 */
export async function loadUniversityOrganizations(
  client: SupabaseClient,
  university: string
): Promise<DirectoryRow[]> {
  const rows: DirectoryRow[] = [];
  const pageSize = 1000;
  let expected: number | null = null;
  do {
    const { data, error, count } = await client
      .from("organizations")
      .select("id, name, category", { count: "exact" })
      .eq("is_approved", true)
      .eq("university", university)
      .neq("id", OPERATIONS_ORGANIZATION_ID)
      .order("id", { ascending: true })
      .range(rows.length, rows.length + pageSize - 1);
    if (error || !data || count === null) {
      throw new Error(`university directory query failed: ${error?.code ?? "missing data or count"}`);
    }
    expected ??= count;
    if (count !== expected || (data.length === 0 && rows.length < expected)) {
      throw new Error("university directory changed during pagination");
    }
    rows.push(...data);
  } while (rows.length < expected);

  if (rows.length !== expected || new Set(rows.map((row) => row.id)).size !== expected) {
    throw new Error("incomplete university directory");
  }
  return rows;
}

export function groupUniversityOrganizations(rows: readonly DirectoryRow[]) {
  const categories = DIRECTORY_CATEGORIES.map(({ label, category }, index) => ({
    id: `field-${index + 1}`,
    label,
    category,
    organizations: [] as DirectoryRow[],
  }));
  const byCategory = new Map<string, DirectoryRow[]>(
    categories.map(({ category, organizations }) => [category, organizations])
  );
  const unclassified: DirectoryRow[] = [];
  for (const row of rows) {
    const group = byCategory.get(row.category ?? "") ?? unclassified;
    group.push(row);
  }
  // 旧データの未設定・想定外の分野も件数とリンクの両方に含める。
  const groups = [
    ...categories,
    { id: "uncategorized", label: "分野未分類", organizations: unclassified },
  ].filter((group) => group.organizations.length > 0);
  const collator = new Intl.Collator("ja", { numeric: true });
  for (const group of groups) {
    group.organizations.sort((a, b) => collator.compare(a.name ?? "", b.name ?? ""));
  }
  return groups.sort((a, b) => b.organizations.length - a.organizations.length);
}
