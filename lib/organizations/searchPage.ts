/** 一度に描画するカード数。3列・2列のどちらでも最後の行まで揃える。 */
export const SEARCH_PAGE_SIZE = 60;

export type SearchPageResult<T> = {
  rows: T[];
  total: number | null;
  nextOffset: number | null;
};

/**
 * PostgREST の range は両端を含む。総数が返らない場合にも続きの有無を
 * 判定できるよう、次のページの先頭1件まで取得する。表示は60件まで。
 */
export function searchRange(offset: number): [number, number] {
  return [offset, offset + SEARCH_PAGE_SIZE];
}

export function appendSearchPage<T extends { id: string }>(
  previous: SearchPageResult<T> | null,
  fetched: readonly T[],
  total: number | null
): SearchPageResult<T> {
  const offset = previous?.nextOffset ?? 0;
  const current = fetched.slice(0, SEARCH_PAGE_SIZE);
  // 掲載開始などでページの境目が動いても、同じ団体を重ねて描画しない。
  // 次の取得位置には、重複を除く前の行数を使う。
  const rows = new Map(previous?.rows.map((row) => [row.id, row]));
  for (const row of current) rows.set(row.id, row);

  return {
    rows: Array.from(rows.values()),
    total,
    nextOffset: fetched.length > SEARCH_PAGE_SIZE ? offset + SEARCH_PAGE_SIZE : null,
  };
}
