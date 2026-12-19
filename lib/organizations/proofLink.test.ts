import { describe, expect, it } from "vitest";
import { proofLink } from "./proofLink";

describe("代表者の本人確認先", () => {
  it("外側の空白を除きWebアドレスを検証する", () => {
    expect(proofLink(" https://example.org/club ")).toBe("https://example.org/club");
    expect(proofLink("http://example.org")).toBe("http://example.org/");
  });
  it.each(["", "invalid", "//example.org", "https://u:p@example.org", "mailto:a@example.org", "https://ex ample.org"])("リンクにしない値 %s", input => {
    expect(proofLink(input)).toBeNull();
  });
});
