import { describe, expect, it } from "vitest";
import { isPathActive } from "./activeLink";

describe("isPathActive", () => {
  it("完全一致するパスにマッチする", () => {
    expect(isPathActive("/search", ["/search"])).toBe(true);
  });

  it("サブパスにマッチする", () => {
    expect(isPathActive("/mypage/notifications", ["/mypage"])).toBe(true);
  });

  it("無関係なパスにはマッチしない", () => {
    expect(isPathActive("/schedule", ["/search"])).toBe(false);
  });

  it("区切り無しで前方一致するだけの別ページにはマッチしない", () => {
    expect(isPathActive("/searchresults", ["/search"])).toBe(false);
  });

  it("'/' は完全一致のときだけマッチする", () => {
    expect(isPathActive("/", ["/"])).toBe(true);
    expect(isPathActive("/search", ["/"])).toBe(false);
  });

  it("複数のprefixのうちどれか1つがマッチすればtrue", () => {
    expect(isPathActive("/baito/simulator", ["/guide", "/baito", "/gpa"])).toBe(true);
    expect(isPathActive("/guide/credits", ["/guide", "/baito", "/gpa"])).toBe(true);
    expect(isPathActive("/search", ["/guide", "/baito", "/gpa"])).toBe(false);
  });
});
