import { validateNewPassword } from "../auth/password";

export type LoginTab = "student" | "company" | "operator";

export function loginTab(search: string): LoginTab {
  const tab = new URLSearchParams(search).get("tab");
  return tab === "company" || tab === "operator" ? tab : "student";
}

export function claimReturnPath(value: string | null) {
  // Only the local, single-token page sets this key. Never use an arbitrary
  // persisted string as the destination of router.replace.
  if (!value || !/^\/claim\/[A-Za-z0-9_-]+\/?$/.test(value)) return null;
  return value;
}

export function passwordProblem(password: string, repeat: string) {
  const validation = validateNewPassword(password);
  if (!validation.ok) return validation.message;
  if (password !== password.trim()) return "パスワードの前後の空白を削除してください。";
  if (password !== repeat) return "確認用のパスワードが一致しません。";
  return null;
}

export function passwordActionError(code?: string) {
  switch (code) {
    case "weak_password":
      return "このパスワードは使用できません。長さや文字の組み合わせを変えてください。";
    case "same_password":
      return "現在と異なるパスワードを入力してください。";
    case "reauthentication_needed":
    case "session_not_found":
    case "session_expired":
      return "再度の本人確認が必要です。設定メールを受け取り、リンクを開いてください。";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "しばらく待ってから、もう一度お試しください。";
    default:
      return "処理を完了できませんでした。通信状態を確認して、もう一度お試しください。";
  }
}

// Only support an explicit in-app destination. Do not redirect to the query value.
export function isClubRegistration(search: string) {
  return new URLSearchParams(search).get("next") === "manage";
}
export const CLUB_REGISTRATION = "/mypage/applications#manage";
