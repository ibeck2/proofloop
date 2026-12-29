"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Mail, Repeat } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { supabase } from "@/lib/supabase";
import { CLUB_REGISTRATION, isClubRegistration } from "@/lib/auth81/account";
import { clubEventReturnPath, inviteFromHash } from "@/lib/clubInvitations";
import { CLAIM_RETURN_KEY } from "@/lib/claims/returnUrl";
import { SITE_URL } from "@/lib/site-url";
import {
  PASSWORD_MIN_LENGTH,
  PASSWORD_PLACEHOLDER,
  PASSWORD_REQUIRED_MESSAGE,
  PASSWORD_TOO_SHORT_MESSAGE,
  validateNewPassword,
} from "@/lib/auth/password";
import {
  UNIVERSITY_OPTIONS,
  UNIVERSITY_OTHER,
  resolveUniversityValue,
} from "@/constants/universities";

type TabType = "student" | "company";

/** 運営アカウント特例：大学メール欄・企業タブでこのアドレスと完全一致のときの扱いに使用 */
const OPERATIONS_EMAIL_WHITELIST = "ibeckzoom@gmail.com";
const UNIVERSITY_DOMAIN_ERROR = "大学発行のメールアドレス（.ac.jpなど）を入力してください";

const companySignupSchema = z.object({
  companyEmail: z.string().min(1, "法人メールアドレスを入力してください").email("正しいメールアドレスを入力してください"),
  password: z
    .string()
    .min(1, PASSWORD_REQUIRED_MESSAGE)
    .min(PASSWORD_MIN_LENGTH, PASSWORD_TOO_SHORT_MESSAGE),
});

type CompanySignupForm = z.infer<typeof companySignupSchema>;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function isAllowedUniversityDomainFromEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  if (normalized === OPERATIONS_EMAIL_WHITELIST) {
    return true;
  }
  const domain = normalized.split("@")[1];
  return (
    !!domain &&
    (domain.endsWith(".ac.jp") ||
      domain==="waseda.jp" || domain.endsWith(".waseda.jp") ||
      domain === "keio.jp" ||
      domain.endsWith(".keio.jp"))
  );
}

export default function SignupPage() {
  const router = useRouter();
  const [eventPath, setEventPath] = useState<string | null>(null);
  const [invite, setInvite] = useState<string | null>(null);
  const [manage, setManage] = useState(false);
  const loginHref = invite ? `/login#invite=${invite}`
    : eventPath ? `/login?next=${encodeURIComponent(eventPath)}`
    : manage ? "/login?next=manage" : "/login";
  useEffect(() => {
    setManage(isClubRegistration(window.location.search));
    setInvite(inviteFromHash(window.location.hash));
    setEventPath(clubEventReturnPath(window.location.search));
  }, []);
  const [tab, setTab] = useState<TabType>("student");

  // Student state
  const [universityEmail, setUniversityEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [university, setUniversity] = useState("");
  const [universityOther, setUniversityOther] = useState("");
  const [faculty, setFaculty] = useState("");
  const now = new Date();
  const schoolYear=Number(new Intl.DateTimeFormat("en",{timeZone:"Asia/Tokyo",year:"numeric"}).format(now)) -
    (Number(new Intl.DateTimeFormat("en",{timeZone:"Asia/Tokyo",month:"numeric"}).format(now))<4 ? 1 : 0);
  const [admissionYear, setAdmissionYear] = useState(String(schoolYear));
  const [graduationYear, setGraduationYear] = useState(String(schoolYear + 4));
  const [isLoading, setIsLoading] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [signupSuccess, setSignupSuccess] = useState(false);
  const [sentEmail, setSentEmail] = useState<string | null>(null);
  // claim ページから登録に来た場合、確認メール送信画面で戻り先を案内する。
  // signup は本人確認メールを挟む非同期フローなので、/login のようにその場で
  // 消費して router.replace できない（メールのリンクは別タブで開き、
  // sessionStorage を共有しない）。読むだけで消費しない。
  const [claimReturnPath, setClaimReturnPath] = useState<string | null>(null);

  // Company state (keep existing)
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<CompanySignupForm>({
    resolver: zodResolver(companySignupSchema),
    defaultValues: { companyEmail: "", password: "" },
  });

  const ADMISSION_YEARS = Array.from({length:12},(_,i)=>String(schoolYear+1-i));
  const GRADUATION_YEARS = Array.from({length:11},(_,i)=>String(schoolYear+i));

  const handleStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    setSubmitError(null);

    const uEmail = normalizeEmail(universityEmail);
    const cEmail = normalizeEmail(contactEmail);
    const p = password;

    const [universityLocal, universityDomain] = uEmail.split("@");
    if (!universityLocal || !universityDomain || !z.string().email().safeParse(uEmail).success) {
      setSubmitError("大学のメールアドレスを正しい形式で入力してください。");
      return;
    }
    if (!isAllowedUniversityDomainFromEmail(uEmail)) {
      setSubmitError(UNIVERSITY_DOMAIN_ERROR);
      return;
    }

    const passwordCheck = validateNewPassword(p);
    if (!passwordCheck.ok) {
      setSubmitError(passwordCheck.message);
      return;
    }
    if (!fullName.trim()) {
      setSubmitError("氏名を入力してください。");
      return;
    }
    const contactEmailValidation = z.string().email().safeParse(cEmail);
    if (!cEmail || !contactEmailValidation.success) {
      setSubmitError("連絡先メールアドレスを正しい形式で入力してください。");
      return;
    }
    const resolvedUniversity = resolveUniversityValue(university, universityOther);
    if (!resolvedUniversity) {
      setSubmitError("大学名を入力してください。");
      return;
    }
    if (!faculty.trim()) {
      setSubmitError("学部・学科を入力してください。");
      return;
    }
    if (!admissionYear) {
      setSubmitError("入学年度を選択してください。");
      return;
    }
    if (!graduationYear) {
      setSubmitError("卒業予定年度を選択してください。");
      return;
    }

    if (Number(graduationYear)<Number(admissionYear)) {
      setSubmitError("卒業予定年度は入学年度以降を選んでください。");
      return;
    }
    setIsLoading(true);
    try {
      const { data: signupData, error } = await supabase.auth.signUp({
        email: uEmail,
        password: p,
        options: {
          ...(eventPath || manage ? {emailRedirectTo:new URL(eventPath || CLUB_REGISTRATION, SITE_URL).toString()} : {}),
          data: {
            full_name: fullName.trim(),
            contact_email: cEmail,
            university: resolvedUniversity,
            faculty: faculty.trim(),
            admission_year: admissionYear,
            graduation_year: graduationYear,
          },
        },
      });
      if (error) throw error;

      // 可能な環境では profiles も初期作成して、マイページで年度が即表示されるようにする
      const newUserId = signupData.user?.id;
      if (newUserId && signupData.session?.user.id===newUserId) {
        const profilePayload = {
          id: newUserId,
          email: uEmail,
          display_name: fullName.trim() || null,
          full_name: fullName.trim() || null,
          contact_email: cEmail || null,
          university: resolvedUniversity || null,
          faculty: faculty.trim() || null,
          enrollment_year: admissionYear || null,
          admission_year: admissionYear || null,
          graduation_year: graduationYear || null,
          updated_at: new Date().toISOString(),
        };
        const { error: profileUpsertError } = await supabase
          .from("profiles")
          .upsert(profilePayload, { onConflict: "id" });
        if (profileUpsertError) {
          const msg = (profileUpsertError.message || "").toLowerCase();
          const likelyMissingColumn =
            msg.includes("column") ||
            msg.includes("does not exist") ||
            msg.includes("schema cache") ||
            profileUpsertError.code === "PGRST204";
          if (likelyMissingColumn) {
            await supabase.from("profiles").upsert(
              {
                id: newUserId,
                email: uEmail,
                display_name: fullName.trim() || null,
                university: resolvedUniversity || null,
                faculty: faculty.trim() || null,
                enrollment_year: admissionYear || null,
              },
              { onConflict: "id" }
            );
          }
        }
      }

      try {
        setClaimReturnPath(sessionStorage.getItem(CLAIM_RETURN_KEY));
      } catch {
        // 参照できなくても登録自体は成功しているため致命ではない
      }
      setSignupSuccess(true);
      setSentEmail(uEmail);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "登録に失敗しました。");
    } finally {
      setIsLoading(false);
    }
  };

  const handleCompanySubmit = async (data: CompanySignupForm) => {
    setSubmitError(null);
    const email = normalizeEmail(data.companyEmail);
    if (email === OPERATIONS_EMAIL_WHITELIST) {
      router.push("/companydashboard");
      return;
    }
    if (isLoading) return;
    setIsLoading(true);
    try {
      const { error } = await supabase.auth.signUp({
        email,
        password: data.password,
      });
      if (error) throw error;
      router.push("/companydashboard");
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "登録に失敗しました。");
    } finally {
      setIsLoading(false);
    }
  };

  if (tab === "student" && signupSuccess) {
    return (
      <div className="min-h-screen bg-mist flex items-center justify-center p-4">
        <div className="w-full max-w-[520px] bg-paper border border-rule shadow-sm">
          <div className="p-10">
            <div className="text-center">
              <Mail className="w-12 h-12 text-ink inline-block" aria-hidden="true" />
              <h2 className="mt-4 text-ink text-xl font-bold">確認リンクを送信しました</h2>
              <p className="text-graphite text-sm mt-3">
                本人確認のため、入力された大学のメールアドレス（{sentEmail}）に確認リンクを送信しました。リンクをクリックして本登録を完了してください。
              </p>
              {manage && (
                <p className="text-graphite text-sm mt-4">
                  本人確認が完了したら、<Link href={CLUB_REGISTRATION} className="text-ink font-bold underline">団体の登録・管理者申請</Link>から手続きを続けてください。
                </p>
              )}
              {invite && (
                <p className="text-graphite text-sm mt-4">
                  本人確認後に<Link href={`/invite/${invite}`} className="text-ink font-bold underline">招待ページ</Link>から参加を確定してください。
                </p>
              )}
              {eventPath && <p className="mt-4 text-sm">メールの確認後、<Link className="font-bold underline" href={eventPath}>{eventPath.startsWith("/organizations/")?"団体ページ":"参加予約ページ"}に戻る</Link></p>}
              {!invite && !eventPath && !manage && claimReturnPath && (
                <p className="text-graphite text-sm mt-4 leading-relaxed">
                  団体ページの引き取り申請から来られた方は、登録完了後に{" "}
                  <Link href={claimReturnPath} className="text-ink font-bold hover:underline">
                    こちらのリンク
                  </Link>
                  {" "}を開いて申請を続けてください（{SITE_URL}{claimReturnPath}）。
                </p>
              )}
              <div className="mt-8">
                <Link href={loginHref} className="text-ink font-bold hover:underline">
                  ログインへ
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-mist flex items-center justify-center p-4">
      <div className="w-full max-w-[520px] bg-paper border border-rule shadow-sm">
        <div className="p-8">
          <div className="text-center mb-8">
            <Link href="/" className="inline-flex items-center gap-2 text-ink font-numeric font-bold text-xl tracking-tight">
              <Repeat className="w-6 h-6" aria-hidden="true" />
              ProofLoop
            </Link>
            <p className="text-graphite text-sm mt-2">新規登録</p>
          </div>

          {/* タブ: 学生・団体 / 企業 */}
          <div className="flex border-b border-rule mb-8">
            <button
              type="button"
              onClick={() => setTab("student")}
              className={`flex-1 py-3 text-center text-sm font-bold transition-colors ${
                tab === "student" ? "text-ink border-b-2 border-ink" : "text-graphite hover:text-ink"
              }`}
            >
              学生・団体の方
            </button>
            <button
              type="button"
              onClick={() => setTab("company")}
              className={`flex-1 py-3 text-center text-sm font-bold transition-colors ${
                tab === "company" ? "text-ink border-b-2 border-ink" : "text-graphite hover:text-ink"
              }`}
            >
              企業の方
            </button>
          </div>

          {tab === "student" && (
            <form className="space-y-6" onSubmit={handleStudentSubmit}>
              <div>
                <label htmlFor="university-email" className="block text-ink font-bold text-sm mb-2">
                  大学のメールアドレス（認証用）
                </label>
                <Input
                  id="university-email"
                  type="email"
                  value={universityEmail}
                  onChange={(e) => setUniversityEmail(e.target.value)}
                  placeholder="xxx@xxx.ac.jp"
                  disabled={isLoading}
                  className="w-full"
                />
                <p className="text-graphite/70 text-xs mt-2">
                  ※本人確認のため、大学発行のメールアドレスのみ有効です
                </p>
              </div>

              <div>
                <label htmlFor="password" className="block text-ink font-bold text-sm mb-2">
                  パスワード
                </label>
                <input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={PASSWORD_PLACEHOLDER}
                  disabled={isLoading}
                  className="w-full border border-rule focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-ink text-graphite bg-paper placeholder-graphite/50 rounded-none px-3 py-2"
                />
              </div>

              <div>
                <label htmlFor="full-name" className="block text-ink font-bold text-sm mb-2">
                  氏名
                </label>
                <Input
                  id="full-name"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="例: 山田 太郎"
                  disabled={isLoading}
                />
              </div>

              <div>
                <label htmlFor="contact-email" className="block text-ink font-bold text-sm mb-2">
                  よく確認する連絡先メールアドレス（連絡用）
                </label>
                <Input
                  id="contact-email"
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="Gmail等"
                  disabled={isLoading}
                />
                <p className="text-graphite/70 text-xs mt-2">
                  ※選考の案内等はこちらに届きます
                </p>
              </div>

              <div>
                <label htmlFor="university" className="block text-ink font-bold text-sm mb-2">
                  大学名
                </label>
                <select
                  id="university"
                  value={university}
                  onChange={(e) => {
                    const v = e.target.value;
                    setUniversity(v);
                    if (v !== UNIVERSITY_OTHER) setUniversityOther("");
                  }}
                  disabled={isLoading}
                  className="w-full border border-rule focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-ink text-graphite bg-paper px-3 py-2"
                >
                  <option value="">選択してください</option>
                  {UNIVERSITY_OPTIONS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
                {university === UNIVERSITY_OTHER && (
                  <Input
                    id="university-other"
                    type="text"
                    value={universityOther}
                    onChange={(e) => setUniversityOther(e.target.value)}
                    placeholder="大学名を入力"
                    disabled={isLoading}
                    className="mt-2"
                  />
                )}
              </div>

              <div>
                <label htmlFor="faculty" className="block text-ink font-bold text-sm mb-2">
                  学部・学科
                </label>
                <Input
                  id="faculty"
                  type="text"
                  value={faculty}
                  onChange={(e) => setFaculty(e.target.value)}
                  placeholder="例: 法学部"
                  disabled={isLoading}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="admission-year" className="block text-ink font-bold text-sm mb-2">
                    入学年度
                  </label>
                  <select
                    id="admission-year"
                    value={admissionYear}
                    onChange={(e) => setAdmissionYear(e.target.value)}
                    disabled={isLoading}
                    className="w-full border border-rule focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-ink text-graphite bg-paper px-3 py-2"
                  >
                    {ADMISSION_YEARS.map((y) => (
                      <option key={y} value={y}>
                        {y}年度
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="graduation-year" className="block text-ink font-bold text-sm mb-2">
                    卒業予定年度
                  </label>
                  <select
                    id="graduation-year"
                    value={graduationYear}
                    onChange={(e) => setGraduationYear(e.target.value)}
                    disabled={isLoading}
                    className="w-full border border-rule focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-ink text-graphite bg-paper px-3 py-2"
                  >
                    {GRADUATION_YEARS.map((y) => (
                      <option key={y} value={y}>
                        {y}年度
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {submitError && (
                <p className="text-sm text-seal" role="alert">
                  {submitError}
                </p>
              )}

              <p className="text-xs text-graphite leading-relaxed">
                登録することで、
                <Link href="/terms" className="text-ink underline">
                  利用規約
                </Link>
                および
                <Link href="/privacy" className="text-ink underline">
                  プライバシーポリシー
                </Link>
                に同意したものとみなします。
              </p>

              <Button type="submit" variant="primary" className="w-full" disabled={isLoading}>
                {isLoading ? "処理中..." : "登録"}
              </Button>
            </form>
          )}

          {tab === "company" && (
            <form
              className="space-y-5"
              onSubmit={handleSubmit(handleCompanySubmit, () => {
                setSubmitError("入力内容を確認してください。");
              })}
            >
              <div>
                <label className="block text-ink font-bold text-sm mb-2">法人メールアドレス</label>
                <Input
                  type="email"
                  placeholder="メールアドレスを入力"
                  {...register("companyEmail")}
                  disabled={isLoading}
                  className={errors.companyEmail ? "border-seal" : ""}
                />
                {errors.companyEmail && <p className="mt-1 text-seal text-xs">{errors.companyEmail.message}</p>}
              </div>
              <div>
                <label className="block text-ink font-bold text-sm mb-2">パスワード</label>
                <Input
                  type="password"
                  placeholder={`パスワードを入力（${PASSWORD_PLACEHOLDER}）`}
                  {...register("password")}
                  disabled={isLoading}
                  className={errors.password ? "border-seal" : ""}
                />
                {errors.password && <p className="mt-1 text-seal text-xs">{errors.password.message}</p>}
              </div>
              <div className="text-right">
                <Link href="/account/password?reset=1" className="text-sm text-graphite hover:text-ink hover:underline">
                  パスワードを忘れた場合
                </Link>
              </div>
              {submitError && <p className="text-sm text-seal" role="alert">{submitError}</p>}
              <p className="text-xs text-graphite leading-relaxed">
                登録することで、
                <Link href="/terms" className="text-ink underline">
                  利用規約
                </Link>
                および
                <Link href="/privacy" className="text-ink underline">
                  プライバシーポリシー
                </Link>
                に同意したものとみなします。
              </p>
              <Button type="submit" variant="primary" className="w-full" disabled={isLoading}>
                {isLoading ? "処理中..." : "登録"}
              </Button>
            </form>
          )}

          <p className="text-center text-graphite text-sm mt-8">
            すでにアカウントをお持ちの方は
            <Link href={loginHref} className="text-ink font-bold hover:underline ml-1">
              ログイン
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
