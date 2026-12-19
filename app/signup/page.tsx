"use client";

import { createStudentProfile } from "@/lib/auth/studentProfile";
import { studyYears } from "@/lib/auth/studyYears";
import { useEffect, useState } from "react";
import Link from "next/link";
import { z } from "zod";
import { Mail, Repeat } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { supabase } from "@/lib/supabase";
import {
  claimReturnPath as readClaimReturnPath,
  isAllowedUniversityDomainFromEmail,
  normalizeEmail,
  organizationFromSearch,
  studentCallbackUrl,
  studentDestination,
  studentPath,
  UNIVERSITY_DOMAIN_ERROR,
} from "@/lib/auth/student";
import {
  PASSWORD_PLACEHOLDER,
  validateNewPassword,
} from "@/lib/auth/password";
import {
  UNIVERSITY_OPTIONS,
  UNIVERSITY_OTHER,
  resolveUniversityValue,
} from "@/constants/universities";

type TabType = "student" | "company";

export default function SignupPage() {
  const [tab, setTab] = useState<TabType>("student");

  const [org, setOrg] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [profileSaved, setProfileSaved] = useState(true);
  useEffect(() => { setOrg(organizationFromSearch(window.location.search)); }, []);

  // Student state
  const [universityEmail, setUniversityEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [university, setUniversity] = useState("");
  const [universityOther, setUniversityOther] = useState("");
  const [faculty, setFaculty] = useState("");
  const [admissionYear, setAdmissionYear] = useState("");
  const [graduationYear, setGraduationYear] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [signupSuccess, setSignupSuccess] = useState(false);
  const [sentEmail, setSentEmail] = useState<string | null>(null);
  // claim ページから登録に来た場合、確認メール送信画面で戻り先を案内する。
  // signup は本人確認メールを挟む非同期フローなので、/login のようにその場で
  // 消費して router.replace できない（メールのリンクは別タブで開き、
  // sessionStorage を共有しない）。読むだけで消費しない。
  const [claimReturnPath, setClaimReturnPath] = useState<string | null>(null);

  // 静的生成時の年度を固定せず、表示時点で計算する。
  const [years, setYears] = useState<ReturnType<typeof studyYears>>({ admission: [], graduation: [] });
  useEffect(() => { setYears(studyYears(new Date())); }, []);

  const handleStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    setSubmitError(null);

    const uEmail = normalizeEmail(universityEmail);
    const cEmail = normalizeEmail(contactEmail);
    const p = password.trim();

    const [universityLocal, universityDomain] = uEmail.split("@");
    if (!uEmail || !universityLocal || !universityDomain) {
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

    if (Number(graduationYear) < Number(admissionYear)) {
      setSubmitError("卒業予定年度が入学年度より前になっています。");
      return;
    }

    setIsLoading(true);
    try {
      const { data: signupData, error } = await supabase.auth.signUp({
        email: uEmail,
        password: p,
        options: {
          emailRedirectTo: studentCallbackUrl("/login/confirm", org),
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

      const user = signupData.session?.user;
      if (user) setProfileSaved(await createStudentProfile(supabase, user));
      setSignedIn(Boolean(user?.email_confirmed_at));
      setClaimReturnPath(readClaimReturnPath());
      setSignupSuccess(true);
      setSentEmail(uEmail);
    } catch (err) {
      setSubmitError(err && typeof err === "object" && "status" in err && err.status === 429
        ? "送信回数の上限に達しました。時間をおいてもう一度お試しください。"
        : "登録を完了できませんでした。入力内容と通信環境をご確認ください。登録済みの方はログインしてください。");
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
              <h2 className="mt-4 text-ink text-xl font-bold">
                {signedIn ? "登録が完了しました" : "大学メールをご確認ください"}
              </h2>
              {!signedIn && (
                <>
                  <p className="text-graphite text-sm mt-3">
                    {sentEmail} に届く認証リンクを開いて本登録を完了してください。届かない場合は迷惑メールフォルダもご確認ください。登録済みの方はログインできます。
                  </p>
                  <Link href={studentPath("/login/confirm", org)} className="block mt-4 text-sm text-ink underline">
                    認証メールを再送する
                  </Link>
                </>
              )}
              {!profileSaved && (
                <Link href="/mypage/profile" className="block mt-4 text-sm text-ink underline">
                  プロフィールを保存できませんでした。こちらから再入力してください。
                </Link>
              )}
              {claimReturnPath && (
                <p className="text-graphite text-sm mt-4 leading-relaxed">
                  団体ページの引き取り申請から来られた方は、登録完了後に{" "}
                  <Link href={claimReturnPath} className="text-ink font-bold hover:underline">
                    こちらのリンク
                  </Link>
                  {" "}を開いて申請を続けてください。
                </p>
              )}
              <div className="mt-8">
                <Link href={signedIn ? studentDestination(org) : studentPath("/login", org)} className="text-ink font-bold hover:underline">
                  {signedIn ? "ProofLoopを開く" : "ログインへ"}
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
              <Link href="/freshers" className="block rounded-xl bg-emerald-50 px-4 py-3 text-sm leading-relaxed text-emerald-900 hover:bg-emerald-100">
                <strong className="block">まだ大学メールがない方へ</strong>
                普段のメールで入学準備リストを受け取る →
              </Link>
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
                  連絡先メールアドレス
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
                  応募に関する通知は、認証済みの大学メールアドレスに届きます。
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
                    <option value="">選択してください</option>
                    {years.admission.map((y) => (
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
                    <option value="">選択してください</option>
                    {years.graduation.map((y) => (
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
            <section className="space-y-4">
              <h2 className="font-bold text-ink">学生団体への協賛・学生向けサービスの掲載</h2>
              <p className="text-sm leading-7 text-graphite">
                現在、企業アカウントの新規登録は受け付けていません。ご相談は登録なしで承ります。
              </p>
              <Link href="/for-companies" className="block text-center bg-ink text-paper px-4 py-3 text-sm font-bold">
                企業向けの相談窓口へ
              </Link>
            </section>
          )}

          <p className="text-center text-graphite text-sm mt-8">
            すでにアカウントをお持ちの方は
            <Link href={studentPath("/login", org)} className="text-ink font-bold hover:underline ml-1">
              ログイン
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
