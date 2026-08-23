import { describe, expect, it } from "vitest";
import { slugify, isValidSlug, isReservedSlug, RESERVED_ARTICLE_SLUGS } from "./articleSlug";

describe("slugify", () => {
  it("英語タイトルを小文字ハイフン区切りにする", () => {
    expect(slugify("How To Find A Part-Time Job")).toBe("how-to-find-a-part-time-job");
  });

  it("連続する区切り文字を1つのハイフンにまとめる", () => {
    expect(slugify("foo   bar---baz")).toBe("foo-bar-baz");
  });

  it("先頭・末尾のハイフンを取り除く", () => {
    expect(slugify("  -hello world-  ")).toBe("hello-world");
  });

  it("[a-z0-9]以外の文字は落とす（日本語タイトルは空文字になる＝手動入力が必要）", () => {
    expect(slugify("奨学金の種類")).toBe("");
  });
});

describe("isValidSlug", () => {
  it("半角小文字英数字とハイフン区切りを許可する", () => {
    expect(isValidSlug("scholarship-types-2026")).toBe(true);
  });

  it("大文字・空白・先頭末尾ハイフン・空文字を拒否する", () => {
    expect(isValidSlug("Scholarship Types")).toBe(false);
    expect(isValidSlug("-scholarship")).toBe(false);
    expect(isValidSlug("scholarship-")).toBe(false);
    expect(isValidSlug("")).toBe(false);
  });
});

describe("isReservedSlug", () => {
  it("既存の/guide/*ページと記事一覧ページのスラッグをすべて予約済みとして扱う", () => {
    for (const slug of RESERVED_ARTICLE_SLUGS) {
      expect(isReservedSlug(slug)).toBe(true);
    }
  });

  it("無関係なスラッグは予約済みとして扱わない", () => {
    expect(isReservedSlug("scholarship-types-2026")).toBe(false);
  });
});
