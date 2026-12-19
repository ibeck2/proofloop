import { describe, expect, it } from "vitest";
import { buildAffiliateClickParams } from "@/lib/analytics/affiliateClick";
import {
  jobLinkSettings, jobAffiliateClick, jobSearchHref, readJobFilters, simulatorJobFilters,
} from "./jobListings";

describe("診断結果から求人サービスへの移動", () => {
  it.each([
    [0, 0, []],
    [10, 45_000, ["週1〜OK", "シフト自由"]],
    [10.1, 50_000, ["シフト自由"]],
    [20, 75_000, ["シフト自由"]],
    [20.1, 75_000, []],
    [10, 80_000, ["週1〜OK", "シフト自由", "高時給"]],
    [15, 80_000, ["シフト自由", "高時給"]],
    [25, 100_000, ["高時給"]],
  ] as const)("週%s時間・月%s円からタグを引き継ぐ", (hours, income, expected) => {
    const href = jobSearchHref(simulatorJobFilters(hours, income));
    const url = new URL(href, "https://example.com");
    expect(url.pathname).toBe("/guide/baito");
    expect(url.hash).toBe("#jobs");
    expect([...url.searchParams.keys()]).toEqual(expected.length ? ["type", "tags"] : ["type"]);
    const filters = readJobFilters(url.searchParams);
    expect(filters.type).toBe("baito");
    expect(filters.tags.sort()).toEqual([...expected].sort());
  });

  it("旧URLのカンマ区切りにも対応し、重複と未知の条件は除外する", () => {
    const params = new URLSearchParams("tags=週1〜OK,シフト自由,その他&tags=シフト自由&type=invalid");
    expect(readJobFilters(params)).toEqual({ type: "all", tags: ["シフト自由", "週1〜OK"] });
  });

  it("解除すると type と tags だけ消え、再読み込みしても全件を表示する", () => {
    const reset = { type: "all", tags: [] } as const;
    const href = jobSearchHref({ type: "all", tags: [] }, "type=intern&tags=高時給&utm_source=guide");
    expect(href).toBe("/guide/baito?utm_source=guide#jobs");
    expect(readJobFilters(new URL(href, "https://example.com").searchParams)).toEqual(reset);
    expect(jobSearchHref({ type: "all", tags: [] })).toBe("/guide/baito#jobs");
  });
});

describe("求人サービスの広告クリック", () => {
  const ad = {
    title: "アルバイトEX", type: "baito", is_affiliate: true, affiliate_url: "https://example.com/?ref=secret",
  } as const;
  it.each([
    ["アルバイトEX", "baito", "arubaito-ex"],
    ["シゴトin", "baito", "shigoto-in"],
    ["クラウドワークス", "intern", "crowdworks"],
    ["未登録のタイトル", "baito", "other-job-service"],
  ] as const)("広告「%s」は固定識別子だけを送る", (title, type, advertiser) => {
    const event = jobAffiliateClick({ ...ad, title, type });
    expect(event && buildAffiliateClickParams(event)).toEqual({
      link_page: "/guide/baito", advertiser, position: `jobs-${type}`,
    });
  });
  it("広告以外と準備中のサービスは送らない", () => {
    expect(jobAffiliateClick({ ...ad, is_affiliate: false })).toBeNull();
    expect(jobAffiliateClick({ ...ad, affiliate_url: null })).toBeNull();
    expect(jobAffiliateClick({ ...ad, affiliate_url: " " })).toBeNull();
  });
});

describe("広告リンクの表示・保存", () => {
  it("提携先のURLは広告選択がなくても公式リンクとして表示しない", () => {
    for (const host of ["ck.jp.ap.valuecommerce.com", "px.a8.net"]) {
      const href = "https://" + host + "/example";
      expect(jobLinkSettings(href, false)).toMatchObject({ href, sponsored: true, error: expect.any(String) });
      expect(jobLinkSettings(href, true)).toEqual({ href, sponsored: true, error: null });
    }
  });
  it("通常のURLは管理者が指定した区分を保つ", () => {
    const href = "https://example.org/valuecommerce.com";
    expect(jobLinkSettings(href, false)).toEqual({ href, sponsored: false, error: null });
    expect(jobLinkSettings(href, true)).toEqual({ href, sponsored: true, error: null });
  });
  it("準備中の空欄と無効な入力を区別する", () => {
    expect(jobLinkSettings("", false)).toEqual({ href: null, sponsored: false, error: null });
    expect(jobLinkSettings("example", false)).toMatchObject({ href: null, error: expect.any(String) });
    expect(jobLinkSettings("mailto:test@example.org", false).href).toBeNull();
  });
});
