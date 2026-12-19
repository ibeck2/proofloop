import { expect, it } from "vitest";
import { studyYears } from "./studyYears";

it("新入生と6年制の学生が入学・卒業予定年度を選べる", () => {
  const result = studyYears(new Date("2026-12-19T00:00:00Z"));
  expect(result.admission).toContain("2027");
  expect(result.graduation).toContain("2032");
});
it("日本時間の4月1日に更新し、過去の登録値を残す", () => {
  expect(studyYears(new Date("2027-03-31T14:59:59Z")).graduation).toContain("2026");
  const now = new Date("2027-03-31T15:00:00Z");
  expect(studyYears(now).graduation).not.toContain("2026");
  expect(studyYears(now, "2018", "2026").graduation).toContain("2026");
  expect(studyYears(now, "2018", "2026").admission).toContain("2018");
});
