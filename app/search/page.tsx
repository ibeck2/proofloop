"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { Filter } from "lucide-react";
import SearchOrgCard from "@/components/SearchOrgCard";
import { Button, Input } from "@/components/ui";
import { useSavedOrganizations } from "@/hooks/useSavedOrganizations";
import { supabase } from "@/lib/supabase";
import { UNIVERSITY_OPTIONS } from "@/constants/universities";
import { summarizeSearchResults } from "@/lib/organizations/searchResultSummary";
import { appendSearchPage, searchRange, type SearchPageResult } from "@/lib/organizations/searchPage";
import { DIRECTORY_CATEGORIES, OPERATIONS_ORGANIZATION_ID } from "@/lib/organizations/directory";

const CATEGORIES = DIRECTORY_CATEGORIES.map(({ category }) => category);

/** キーワード入力が止まってから問い合わせるまでの待ち時間 */
const KEYWORD_DEBOUNCE_MS = 400;

export type OrgSearchRow = {
  id: string;
  name: string | null;
  university: string | null;
  category: string | null;
  description: string | null;
  logo_url: string | null;
  member_count: string | null;
  activity_frequency: string | null;
  is_intercollege: boolean | null;
  target_grades: string | null;
  selection_process: string | null;
};

export default function SearchPage() {
  const searchParams = useSearchParams();
  // 同じ検索ページへ別の条件で遷移したときにも、表示と取得位置を初期化する。
  return <SearchView key={searchParams.toString()} />;
}

function SearchView() {
  const searchParams = useSearchParams();
  const initialQ = searchParams.get("q") ?? "";
  const initialUniversity = searchParams.get("university");
  const initialCategory = searchParams.get("category");
  const [keyword, setKeyword] = useState(initialQ);
  // 実際に問い合わせに使うキーワード。入力から少し遅れて追従する（下の useEffect 参照）
  const [appliedKeyword, setAppliedKeyword] = useState(initialQ);
  const [selectedCategories, setSelectedCategories] = useState<string[]>(
    initialCategory ? [initialCategory] : []
  );
  const [selectedUniversities, setSelectedUniversities] = useState<string[]>(
    initialUniversity ? [initialUniversity] : []
  );
  const [results, setResults] = useState<SearchPageResult<OrgSearchRow> | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const request = useRef<AbortController | null>(null);
  const { savedOrgIds, toggle: toggleSavedOrg } = useSavedOrganizations();

  const fetchOrgs = useCallback(async (previous: SearchPageResult<OrgSearchRow> | null = null) => {
    // 絞り込み直前の応答が遅れて届いても、新しい条件の結果には混ぜない。
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    if (!previous) setResults(null);
    setStatus("loading");

    try {
      const trimmedKeyword = appliedKeyword.trim();

      let query = supabase
        .from("organizations")
        // count を取るのは、返却行数に上限があって総数が分からなくなるため。
        // PostgREST は打ち切っても Content-Range に総数を載せてくれる
        .select(
          "id, name, university, category, description, logo_url, member_count, activity_frequency, is_intercollege, target_grades, selection_process",
          { count: "exact" }
        )
        // トップページの件数は承認済みのみを数えている。ここで揃えないと、
        // 「440件」と書いたリンクの先で違う件数が出る。
        .eq("is_approved", true)
        .neq("id", OPERATIONS_ORGANIZATION_ID);

      if (trimmedKeyword) {
        const escaped = trimmedKeyword.replace(/'/g, "''");
        const pattern = `%${escaped}%`;
        // トップの検索ボックスは「大学名・団体名で探す」と書いてあるので、大学名も対象に含める。
        query = query.or(
          `name.ilike.${pattern},description.ilike.${pattern},university.ilike.${pattern}`
        );
      }
      if (selectedCategories.length > 0) {
        query = query.in("category", selectedCategories);
      }
      if (selectedUniversities.length > 0) {
        query = query.in("university", selectedUniversities);
      }

      const { data, error, count } = await query
        .order("name", { ascending: true })
        // 同じ名前の団体でもページ境界で順序が入れ替わらないようにする。
        .order("id", { ascending: true })
        .range(...searchRange(previous?.nextOffset ?? 0))
        .abortSignal(signal);

      if (signal.aborted) return;
      if (error) throw error;
      setResults(appendSearchPage(previous, (data as OrgSearchRow[]) ?? [], count));
      setStatus("ready");
    } catch (error) {
      if (signal.aborted) return;
      console.error("organizations fetch error:", error);
      // 追加読み込みに失敗した場合、既存カードと再試行する位置は残す。
      setStatus("error");
    }
  }, [appliedKeyword, selectedCategories, selectedUniversities]);

  // キーワードは入力が止まってから問い合わせる。
  useEffect(() => {
    if (keyword === appliedKeyword) return;
    const timer = setTimeout(() => setAppliedKeyword(keyword), KEYWORD_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [keyword, appliedKeyword]);

  useEffect(() => {
    void fetchOrgs();
    return () => request.current?.abort();
  }, [fetchOrgs]);

  // 「検索する」は待たせない。入力が反映済みなら同じ条件でも撃ち直す。
  const searchNow = () => {
    if (keyword === appliedKeyword) fetchOrgs();
    else setAppliedKeyword(keyword);
  };

  const orgs = results?.rows ?? [];
  const resultSummary = summarizeSearchResults({
    shown: orgs.length,
    total: results?.total ?? null,
  });

  const toggleCategory = (cat: string) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  return (
    <div className="bg-paper text-graphite font-body pb-20 md:pb-0">
      <main className="max-w-7xl mx-auto px-4 md:px-10 py-8 md:py-12">
        <div className="flex flex-col md:flex-row gap-12">
          {/* Sidebar: Filter Section */}
          <aside className="w-full md:w-64 flex-shrink-0">
            <div className="space-y-8">
              <div>
                <h2 className="text-ink text-lg font-bold mb-4 flex items-center gap-2">
                  <Filter className="w-4 h-4" aria-hidden="true" />
                  絞り込み検索
                </h2>
              </div>
              {/* Keyword search - reflected in state, fetchOrgs runs via useEffect */}
              <div className="border-b border-rule pb-6">
                <p className="text-ink font-bold mb-3">キーワード</p>
                <Input
                  type="text"
                  placeholder="大学名・団体名・説明で検索"
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  className="w-full"
                />
                <p className="text-graphite text-xs mt-2">
                  大学名・団体名・活動内容の一部で検索できます
                </p>
              </div>
              {/* University Filter */}
              <div className="border-b border-rule pb-6">
                <p className="text-ink font-bold mb-4">大学</p>
                <div className="space-y-3 max-h-48 overflow-y-auto">
                  {UNIVERSITY_OPTIONS.map((uni) => (
                    <label key={uni} className="flex items-center gap-3 cursor-pointer group">
                      <input
                        type="checkbox"
                        className="w-5 h-5 border-rule text-ink focus:ring-0 rounded"
                        checked={selectedUniversities.includes(uni)}
                        onChange={() =>
                          setSelectedUniversities((prev) =>
                            prev.includes(uni) ? prev.filter((u) => u !== uni) : [...prev, uni]
                          )
                        }
                      />
                      <span className="text-ink text-sm group-hover:underline underline-offset-4 line-clamp-1">
                        {uni}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
              {/* Category Filter */}
              <div className="pb-6">
                <p className="text-ink font-bold mb-4">カテゴリ</p>
                <div className="space-y-3">
                  {CATEGORIES.map((cat) => (
                    <label key={cat} className="flex items-center gap-3 cursor-pointer group">
                      <input
                        type="checkbox"
                        className="w-5 h-5 border-rule text-ink focus:ring-0 rounded"
                        checked={selectedCategories.includes(cat)}
                        onChange={() => toggleCategory(cat)}
                      />
                      <span className="text-ink text-sm group-hover:underline underline-offset-4 line-clamp-2">
                        {cat}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
              <Button
                variant="primary"
                size="sm"
                onClick={searchNow}
                className="w-full"
              >
                検索する
              </Button>
            </div>
          </aside>
          {/* Main Content Area */}
          <section className="flex-1 min-w-0">
            <div className="mb-6">
              <h2 className="text-ink font-mincho text-3xl font-bold mb-2">サークル検索</h2>
              <p className="text-graphite text-sm mb-4">大学生活を彩る団体を見つけよう</p>
            </div>
            <div className="mb-8 flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="text-graphite text-sm" role="status">
                {!results ? (
                  status === "loading" ? "検索中..." : null
                ) : results.total === null ? (
                  `${resultSummary.shown}件を表示`
                ) : (
                  <>
                    全 <span className="font-numeric tabular-nums">{resultSummary.total}</span> 件の団体
                    {resultSummary.truncated && (
                      <span className="text-graphite/70">
                        （うち
                        <span className="font-numeric tabular-nums">{resultSummary.shown}</span>
                        件を表示）
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>

            {!results && status === "loading" ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
                {[1, 2, 3, 4, 5, 6].map((i) => (
                  <article key={i} className="bg-paper border border-rule rounded-lg overflow-hidden animate-pulse">
                    <div className="aspect-[2/1] bg-mist" />
                    <div className="p-5 space-y-3">
                      <div className="flex gap-2">
                        <span className="h-5 w-20 bg-mist rounded" />
                        <span className="h-5 w-24 bg-mist rounded" />
                      </div>
                      <div className="h-5 bg-mist w-3/4 rounded" />
                      <div className="h-4 bg-mist w-full rounded" />
                      <div className="h-4 bg-mist w-1/2 rounded" />
                      <div className="h-4 bg-mist w-20 mt-4 rounded" />
                    </div>
                  </article>
                ))}
              </div>
            ) : !results ? null : orgs.length === 0 ? (
              <p className="text-graphite text-center py-12 border border-rule rounded-lg bg-mist">
                条件に一致する団体が見つかりませんでした。キーワード、大学、カテゴリを変えて検索してみてください。
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
                {orgs.map((org) => (
                  <SearchOrgCard
                    key={org.id}
                    id={org.id}
                    name={org.name ?? "（団体名なし）"}
                    university={org.university}
                    category={org.category}
                    description={org.description}
                    logoUrl={org.logo_url}
                    memberCount={org.member_count}
                    activityFrequency={org.activity_frequency}
                    isIntercollege={org.is_intercollege}
                    targetGrades={org.target_grades}
                    selectionProcess={org.selection_process}
                    isFavorite={savedOrgIds.includes(org.id)}
                    onFavoriteClick={() => toggleSavedOrg(org.id)}
                  />
                ))}
              </div>
            )}
            {status === "error" ? (
              <div className="mt-8 text-center space-y-4">
                <p role="alert" className="text-graphite text-sm">
                  {results ? "続きの団体を読み込めませんでした。" : "団体を検索できませんでした。"}
                </p>
                <Button variant="outlineMuted" onClick={() => fetchOrgs(results)}>
                  再試行する
                </Button>
              </div>
            ) : results && results.nextOffset !== null ? (
              <div className="mt-8 text-center">
                <Button
                  variant="outlineMuted"
                  disabled={status === "loading" || keyword !== appliedKeyword}
                  onClick={() => fetchOrgs(results)}
                >
                  {status === "loading" ? "読み込み中..." : "さらに表示"}
                </Button>
              </div>
            ) : null}
          </section>
        </div>
      </main>
    </div>
  );
}
