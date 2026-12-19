import type { SupabaseClient, User } from "@supabase/supabase-js";
import { isAllowedUniversityDomainFromEmail } from "./student";

type ProfileUser = Pick<User, "id" | "email" | "email_confirmed_at" | "user_metadata">;

// 登録メタデータは本人が編集できる。ID・大学メールは認証済みの値を使い、
// 表示用の項目だけを個別に取り出す。権限やロールをコピーしない。
export function initialStudentProfile(user: ProfileUser) {
  if (!user.id || !user.email_confirmed_at || !user.email || !isAllowedUniversityDomainFromEmail(user.email)) return null;
  const fields = user.user_metadata ?? {};
  const value = (key: string) => typeof fields[key] === "string" ? fields[key].trim() : "";
  const name = value("full_name");
  const university = value("university");
  const faculty = value("faculty");
  const admission = value("admission_year");
  const graduation = value("graduation_year");
  if (!name || !university || !faculty || !/^\d{4}$/.test(admission) || !/^\d{4}$/.test(graduation) || admission > graduation) return null;
  const basic = {
    id: user.id, email: user.email, display_name: name, university, faculty, enrollment_year: admission,
  };
  return {
    basic,
    full: {
      ...basic, full_name: name, contact_email: value("contact_email") || null,
      admission_year: admission, graduation_year: graduation,
    },
  };
}

// メール確認が必須の環境では signUp 直後は未ログインのため、認証後に初めて作成する。
// 同じ確認画面を再訪しても、本人が編集済みのプロフィールは上書きしない。
export async function createStudentProfile(client: Pick<SupabaseClient, "from">, user: ProfileUser) {
  const profile = initialStudentProfile(user);
  if (!profile) return true;
  const options = { onConflict: "id", ignoreDuplicates: true };
  try {
    const { error } = await client.from("profiles").upsert(profile.full, options);
    if (!error) return true;
    if (error.code !== "PGRST204" && error.code !== "42703") return false;
    // 019 の拡張列が未適用であれば 006 の基本列だけを保存する。
    const fallback = await client.from("profiles").upsert(profile.basic, options);
    return !fallback.error;
  } catch {
    return false;
  }
}
