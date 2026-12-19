import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { validateNewPassword } from "./password";
import {
  isAllowedUniversityDomainFromEmail,
  normalizeEmail,
  studentCallbackUrl,
  UNIVERSITY_DOMAIN_ERROR,
} from "./student";

type Auth = SupabaseClient["auth"];
export type MailKind = "reset" | "confirm";

const RESET_KEY = "proofloop.password-reset";
let isolatedAuth: Auth | undefined;

// 同じブラウザでメールを開くための PKCE 検証値だけをタブ間で共有する。
// 再設定セッションはこのページのメモリに限定し、通常ログイン中の利用者には触れない。
export function resetAuth(): Auth {
  if (!isolatedAuth) {
    const memory = new Map<string, string>();
    const verifierKey = RESET_KEY + "-code-verifier";
    isolatedAuth = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        auth: {
          flowType: "pkce",
          detectSessionInUrl: false,
          autoRefreshToken: false,
          storageKey: RESET_KEY,
          storage: {
            getItem: (key) => key === verifierKey ? localStorage.getItem(key) : memory.get(key) ?? null,
            setItem(key, value) {
              if (key === verifierKey) localStorage.setItem(key, value);
              else memory.set(key, value);
            },
            removeItem(key) {
              if (key === verifierKey) localStorage.removeItem(key);
              else memory.delete(key);
            },
          },
        },
      },
    ).auth;
  }
  return isolatedAuth;
}

export async function requestStudentMail(
  kind: MailKind, rawEmail: string, org: string | null, auth: Pick<Auth, "resend" | "resetPasswordForEmail">,
): Promise<string | null> {
  const email = normalizeEmail(rawEmail);
  if (!isAllowedUniversityDomainFromEmail(email)) return UNIVERSITY_DOMAIN_ERROR;
  const { error } = kind === "confirm"
    ? await auth.resend({
        type: "signup",
        email,
        options: { emailRedirectTo: studentCallbackUrl("/login/confirm", org) },
      })
    : await auth.resetPasswordForEmail(email, {
        redirectTo: studentCallbackUrl("/login/reset", org),
      });
  if (error?.status === 429) return "送信回数の上限に達しました。時間をおいて再度お試しください。";
  // 登録の有無や確認済みかどうかを送信結果から推測できないようにする。
  if (error && error.code !== "user_not_found" && error.code !== "email_exists") {
    return "メールを送信できませんでした。時間をおいてもう一度お試しください。";
  }
  return null;
}

export const RESET_EXPIRED = "リンクを確認できません。再設定を依頼したブラウザで最新のメールを開くか、もう一度送信してください。";

export async function openRecovery(
  code: string, auth: Pick<Auth, "exchangeCodeForSession">,
): Promise<string | null> {
  if (!code.trim()) return null;
  const { data: { session }, error } = await auth.exchangeCodeForSession(code);
  const user = session?.user;
  if (error || !user?.email_confirmed_at || !isAllowedUniversityDomainFromEmail(user.email ?? "")) return null;
  return user.id;
}

export async function changeStudentPassword(
  userId: string, password: string, confirmation: string, auth: Pick<Auth, "getSession" | "updateUser" | "signOut">,
): Promise<string | null> {
  const validation = validateNewPassword(password);
  if (!validation.ok) return validation.message;
  if (password !== confirmation) return "確認用のパスワードが一致しません。";
  const { data: { session }, error } = await auth.getSession();
  if (error || !userId || session?.user.id !== userId) return RESET_EXPIRED;
  const result = await auth.updateUser({ password: password.trim() });
  if (result.error) {
    if (result.error.code === "same_password") return "以前とは異なるパスワードを入力してください。";
    if (result.error.status === 401 || result.error.status === 403) return RESET_EXPIRED;
    return "パスワードを変更できませんでした。新しいパスワードで再度お試しください。";
  }
  await auth.signOut({ scope: "local" }).catch(() => {});
  return null;
}
