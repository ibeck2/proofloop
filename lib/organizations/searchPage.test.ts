import { describe, expect, it } from "vitest";
import { appendSearchPage, searchRange, type SearchPageResult } from "./searchPage";

const all = Array.from({ length: 2421 }, (_, id) => ({ id: String(id) }));

describe("団体検索の追加読み込み", () => {
  it("PostgRESTの両端を含む範囲指定で先読みし、1000件を超えた先の最終団体まで表示する", () => {
    let result: SearchPageResult<(typeof all)[number]> | null = null;
    for (let page = 0; page < 41; page++) {
      const offset: number = result?.nextOffset ?? 0;
      const [start, end] = searchRange(offset);
      expect([start, end]).toEqual([page * 60, page * 60 + 60]);
      result = appendSearchPage(result, all.slice(start, end + 1), all.length);
      expect(result.rows.length).toBe(Math.min((page + 1) * 60, all.length));
    }
    expect(result).toEqual({ rows: all, total: 2421, nextOffset: null });
  });

  it("総数を取得できなくても続きの有無を判定し、末尾が60件ちょうどでも終了する", () => {
    const first = appendSearchPage(null, all.slice(0, 61), null);
    expect(first.nextOffset).toBe(60);
    const second = appendSearchPage(first, all.slice(60, 120), null);
    expect(second.nextOffset).toBeNull();
    expect(second.rows).toEqual(all.slice(0, 120));
  });

  it("条件を変えた検索には以前の結果を引き継がない。該当なしのときは続きもない", () => {
    const first = appendSearchPage(null, all.slice(0, 61), 2421);
    const next = appendSearchPage(null, [], 0);
    expect(next).toEqual({ rows: [], total: 0, nextOffset: null });
    expect(first.rows).toHaveLength(60);
  });

  it("境界に同じ団体が再登場しても重複を除き、取得位置は維持する", () => {
    const first = appendSearchPage(null, all.slice(0, 61), 2421);
    const second = appendSearchPage(first, all.slice(59, 120), 2422);
    expect(second.rows).toEqual(all.slice(0, 119));
    expect(second.nextOffset).toBe(120);
    expect(first.rows).toHaveLength(60);
  });
});
