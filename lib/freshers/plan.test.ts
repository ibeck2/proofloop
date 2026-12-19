import { describe, expect, it } from "vitest";
import { listFor, kPauseEnd, verifyKey, isSchool, isHousing, total } from "./plan";
describe("入学準備リスト", () => {
  it("学校別の案内を混ぜない", () => {
    const w = listFor("waseda", "solo", 0);
    expect(w.some((i) => i.id === "measure")).toBe(true);
    expect(w.map((i) => i.note).join("")).not.toMatch(/慶應/);
    const o = listFor("other", "home", 0);
    expect(o.map((i) => i.note).join("")).not.toMatch(/早稲田|慶應/);
    expect(o.map((i) => i.id)).not.toContain("measure");
  });
  it("寮の案内は通学者に出さず、到来した申請期限を切り替える", () => {
    const at = (s: "waseda" | "keio", h: "home" | "solo" | "undecided", date: string) =>
      listFor(s, h, Date.parse(date + "+09:00")).map((i) => i.id);
    expect(at("waseda", "solo", "2027-01-29T15:59")).toContain("wDorm2");
    expect(at("waseda", "undecided", "2027-01-29T16:00")).toContain("wDorm3");
    expect(at("waseda", "home", "2027-01-29T16:00")).not.toContain("wDorm3");
    expect(at("waseda", "solo", "2027-03-05T10:00")).not.toContain("wDorm3");
    expect(at("keio", "undecided", "2026-12-19T16:00")).toContain("kDorm");
    expect(at("keio", "solo", "2027-03-09T00:00")).not.toContain("kDorm");
  });
  it("加入受付の休止は再開時刻で消える", () => {
    expect(listFor("keio", "undecided", kPauseEnd - 1).map((i) => i.id)).toContain("keioPause");
    expect(listFor("keio", "undecided", kPauseEnd).map((i) => i.id)).not.toContain("keioPause");
  });
  it("任意のクエリや複合トークンは採用しない", () => {
    expect(isSchool("__proto__")).toBe(false);
    expect(isHousing("toString")).toBe(false);
    const t = "a".repeat(64);
    expect(verifyKey("#confirm=" + t)?.token).toBe(t);
    expect(verifyKey("#remove=" + t)?.action).toBe("remove");
    expect(verifyKey("#confirm=" + t + "&remove=" + t)).toBeNull();
  });
  it("空欄を0円扱いせず、明示的な0円は受け付ける", () => {
    expect(total("105000", "0")).toBe(105000);
    expect(total("100000", "5000")).toBe(105000);
    expect(total("105000", "")).toBeNull();
    expect(total("-1", "0")).toBeNull();
  });
});

import { calendarText } from "./calendar";
describe("本人のカレンダー", () => {
  it("存在しない日付や時刻は無効", () => {
    expect(calendarText("2027-02-29", "pc", new Date())).toBeNull();
    expect(calendarText("2027-02-21T04:00", "pc", new Date())).toBeNull();
  });
  it("3月末の確認日は終日で翌日を終了日とする", () => {
    const text = calendarText("2027-03-31", "student", new Date("2026-12-20T10:00Z"));
    expect(text).toContain(
      "DTSTAMP:20261220T100000Z\r\nDTSTART;VALUE=DATE:20270331\r\nDTEND;VALUE=DATE:20270401",
    );
    expect(text).toContain("https://proofloop.jp/signup");
  });
});
