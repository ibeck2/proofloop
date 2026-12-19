import { it, expect, afterEach, vi } from "vitest";
import sitemap from "@/app/sitemap";
import { OPERATIONS_ORGANIZATION_ID } from "./directory";
import { UNIVERSITY_DIRECTORY } from "./universityDirectory";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function mockDirectory(failOnSecondPage = false, failArticles = false) {
  const rows = Array.from({ length: 2420 }, (_, i) => ({
    id: `00000000-0000-0000-0000-${String(i + 1).padStart(12, "0")}`,
    created_at: "2026-07-01T00:00:00Z",
    university: UNIVERSITY_DIRECTORY[i % UNIVERSITY_DIRECTORY.length].name,
  }));
  const queries: URLSearchParams[] = [];
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.invalid");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "unit-test");
  vi.stubGlobal("fetch", async (input: string) => {
    const { pathname, searchParams: q } = new URL(input);
    if (pathname.endsWith("/guide_articles")) {
      return failArticles ? Response.json({code: "TEST"}, {status: 400}) : Response.json([]);
    }
    queries.push(q);
    const cursor = q.getAll("id").find(value => value.startsWith("gt."))?.slice(3) ?? "";
    if (failOnSecondPage && cursor) return Response.json({code: "TEST"}, {status: 400});
    return Response.json(rows.filter(row => row.id > cursor).slice(0, Math.min(800, Number(q.get("limit")))));
  });
  return { rows, queries };
}

it("登録時刻が全件同じでも全団体と大学一覧が重複せずに載る", async () => {
  const { rows, queries } = mockDirectory();
  const paths = (await sitemap()).map(entry => new URL(entry.url).pathname);
  expect(paths.filter(p => p.startsWith("/organizations/"))).toEqual(rows.map(row => "/organizations/" + row.id));
  expect(paths.filter(p => p.startsWith("/universities/"))).toHaveLength(13);
  expect(new Set(paths).size).toBe(paths.length);
  expect(paths).toContain("/for-companies");
  expect(paths).not.toContain("/guide/articles");
  for (const query of queries) {
    expect(query.getAll("id")).toContain("neq." + OPERATIONS_ORGANIZATION_ID);
    expect(query.get("order")).toBe("id.asc");
    expect(query.get("is_approved")).toBe("eq.true");
  }
});

it("途中で取得に失敗したら欠落した一覧を成功として扱わない", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockDirectory(true);
  await expect(sitemap()).rejects.toThrow("organizations fetch failed");
});

it("記事の取得に失敗しても公開記事を0件としてキャッシュしない", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockDirectory(false, true);
  await expect(sitemap()).rejects.toThrow("guide_articles fetch failed");
});
