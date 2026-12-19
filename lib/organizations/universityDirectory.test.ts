import { createClient } from "@supabase/supabase-js";
import { describe, it, expect } from "vitest";
import { UNIVERSITY_OPTIONS, UNIVERSITY_OTHER } from "@/constants/universities";
import { DIRECTORY_CATEGORIES, OPERATIONS_ORGANIZATION_ID } from "./directory";
import {
  groupUniversityOrganizations,
  loadUniversityOrganizations,
  UNIVERSITY_DIRECTORY,
  universityDirectoryPath,
  universityNameFromSlug,
} from "./universityDirectory";

describe("大学別の固定URL", () => {
  it("検索対象の13大学と1対1で対応し、大学名とslugを往復できる", () => {
    const names = UNIVERSITY_OPTIONS.filter((name) => name !== UNIVERSITY_OTHER);
    expect(UNIVERSITY_DIRECTORY.map(({ name }) => name).sort()).toEqual(names.sort());
    expect(new Set(UNIVERSITY_DIRECTORY.map(({ slug }) => slug)).size).toBe(13);
    for (const { slug, name } of UNIVERSITY_DIRECTORY) {
      expect(universityDirectoryPath(name)).toBe(`/universities/${slug}`);
      expect(universityNameFromSlug(slug)).toBe(name);
    }
    expect(universityDirectoryPath("早稲田大学")).toBe("/universities/waseda");
    expect(universityDirectoryPath("東京大学")).toBe("/universities/utokyo");
  });

  it("未対応の大学にリンクを作らず、未定義のslugを受け付けない", () => {
    expect(universityDirectoryPath(UNIVERSITY_OTHER)).toBeNull();
    expect(universityDirectoryPath("未指定大学")).toBeNull();
    expect(universityNameFromSlug("UTokyo")).toBeNull();
    expect(universityNameFromSlug("toString")).toBeNull();
    expect(universityNameFromSlug("")).toBeNull();
  });
});

describe("分野別の目次", () => {
  it("空の分野は出さず、未分類を含む全団体を1度だけ表示する。同名団体も残す", () => {
    const { category, label } = DIRECTORY_CATEGORIES[0];
    const groups = groupUniversityOrganizations([
      { id: "1", category, name: "Z" },
      { id: "2", category, name: "A" },
      { id: "3", category, name: "A" },
      { id: "4", category: null, name: null },
      { id: "5", category: "未登録の分野", name: "B" },
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0].label).toBe(label);
    expect(groups[0].organizations.map((row) => row.id)).toEqual(["2", "3", "1"]);
    expect(groups[1].organizations.map((row) => row.id)).toEqual(["4", "5"]);
    expect(groupUniversityOrganizations([])).toEqual([]);
  });
});

// Supabase の実際のクエリ生成を通し、通信部分だけをローカルの応答に置換する。
function fakeClient(rows: { id: string }[], cap: number, failSecond = false) {
  const queries: URLSearchParams[] = [];
  const client = createClient("https://example.invalid", "unit-test", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (input) => {
        const query = new URL(String(input)).searchParams;
        queries.push(query);
        const from = Number(query.get("offset"));
        const page = rows.slice(from, from + Math.min(Number(query.get("limit")), cap));
        if (failSecond && from > 0) {
          return Response.json({ code: "TEST_ERROR" }, { status: 400 });
        }
        const range = page.length ? `${from}-${from + page.length - 1}` : "*";
        return Response.json(page, { headers: { "Content-Range": `${range}/${rows.length}` } });
      },
    },
  });
  return { client, queries };
}

describe("大学別の全件取得", () => {
  it("承認・大学・運営除外の条件を各ページで維持し、実際の返却上限に従って全件を取得する", async () => {
    const rows = Array.from({ length: 2001 }, (_, index) => ({ id: String(index) }));
    const { client, queries } = fakeClient(rows, 800);
    expect(await loadUniversityOrganizations(client, "早稲田大学")).toEqual(rows);
    expect(queries.map((q) => q.get("offset"))).toEqual(["0", "800", "1600"]);
    for (const q of queries) {
      expect(q.get("university")).toBe("eq.早稲田大学");
      expect(q.get("is_approved")).toBe("eq.true");
      expect(q.get("id")).toBe(`neq.${OPERATIONS_ORGANIZATION_ID}`);
      expect(q.get("order")).toBe("id.asc");
    }
  });

  it("本当に0件の場合と通信エラー・途中欠落・重複を区別する", async () => {
    const rows = [{ id: "1" }, { id: "2" }];
    const run = (client: ReturnType<typeof fakeClient>["client"]) =>
      loadUniversityOrganizations(client, "東京大学");
    await expect(run(fakeClient([], 1000).client)).resolves.toEqual([]);
    await expect(run(fakeClient(rows, 1, true).client)).rejects.toThrow("TEST_ERROR");
    await expect(run(fakeClient(rows, 0).client)).rejects.toThrow();
    await expect(run(fakeClient([rows[0], rows[0]], 1).client)).rejects.toThrow();
  });
});
