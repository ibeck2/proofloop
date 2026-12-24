import { describe, expect, test } from "vitest";
import { isClubRegistration, claimReturnPath, loginTab, passwordActionError, passwordProblem } from "./account";

describe("ProofLoop のアカウント", () => {
  test("運営・企業タブを明示して開ける", () => {
    expect(loginTab("?tab=operator")).toBe("operator");
    expect(loginTab("?tab=company")).toBe("company");
    expect(loginTab("")).toBe("student");
    expect(loginTab("?tab=other")).toBe("student");
  });
  test("団体申請は元のページに戻す", () => {
    const path = "/claim/0b5f6d3f-10df-4e2e-bee9-1d115fc325b5";
    expect(claimReturnPath(path)).toBe(path);
    expect(claimReturnPath(null)).toBeNull();
    expect(claimReturnPath("https://example.org")).toBeNull();
    expect(claimReturnPath("/mypage")).toBeNull();
  });
  test("初回と再設定は新規登録と同じ規則を使う", () => {
    expect(passwordProblem("", "")).toContain("入力");
    expect(passwordProblem("短い", "短い")).toContain("文字");
    expect(passwordProblem("test-example", "test-example")).toBeNull();
    expect(passwordProblem(" test-example", " test-example")).toContain("空白");
    expect(passwordProblem("test-example", "different")).toContain("一致");
  });
  test("ログイン期限切れと送信間隔の案内を分ける", () => {
    expect(passwordActionError("reauthentication_needed")).toContain("本人確認");
    expect(passwordActionError("session_expired")).toContain("設定メール");
    expect(passwordActionError("over_email_send_rate_limit")).toContain("待って");
    expect(passwordActionError("same_password")).toContain("異なる");
    expect(passwordActionError("weak_password")).toContain("組み合わせ");
  });
});

test("団体登録の継続は専用の指定だけで有効になる", () => {
  expect(isClubRegistration("?tab=student&next=manage")).toBe(true);
  expect(isClubRegistration("?next=https://example.invalid")).toBe(false);
  expect(isClubRegistration("?next=members")).toBe(false);
  expect(isClubRegistration("")).toBe(false);
});
