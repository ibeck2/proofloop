"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import { AccountPanel, AdminEntry, labelStyle, linkStyle } from "@/components/auth81/AccountPanel";
import { supabase } from "@/lib/supabase";
import { clubEventReturnPath, inviteFromHash } from "@/lib/clubInvitations";
import { CLAIM_RETURN_KEY } from "@/lib/claims/returnUrl";
import { CLUB_REGISTRATION, isClubRegistration, claimReturnPath, loginTab, type LoginTab } from "@/lib/auth81/account";

const tabs = { student: "学生・団体", company: "企業", operator: "運営" };
const labels = { student: "大学のメールアドレス", company: "法人メールアドレス", operator: "運営用メールアドレス" };

function isUniversityEmail(email: string) {
  // Preserve the original login exception. Admin access always uses the database role.
  if (email === "ibeckzoom@gmail.com") return true;
  const domain = email.split("@")[1];
  return !!domain && (domain.endsWith(".ac.jp") || domain==="waseda.jp" || domain.endsWith(".waseda.jp") ||
    domain === "keio.jp" || domain.endsWith(".keio.jp"));
}

function consumeClaim() {
  try {
    const value = sessionStorage.getItem(CLAIM_RETURN_KEY);
    sessionStorage.removeItem(CLAIM_RETURN_KEY);
    return claimReturnPath(value);
  } catch {
    return null;
  }
}

export default function LoginPage() {
  const router = useRouter();
  const [eventPath, setEventPath] = useState<string | null>(null);
  const [invite, setInvite] = useState<string | null>(null);
  const [manage, setManage] = useState(false);
  const signupHref = invite ? `/signup#invite=${invite}`
    : eventPath ? `/signup?next=${encodeURIComponent(eventPath)}`
    : manage ? "/signup?next=manage" : "/signup";
  const [tab, setTab] = useState<LoginTab>("student");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const [signedIn, setSignedIn] = useState<"admin" | "member" | "retry" | null>(null);

  useEffect(() => {
    setTab(loginTab(window.location.search));
    setManage(isClubRegistration(window.location.search));
    setInvite(inviteFromHash(window.location.hash));
    setEventPath(clubEventReturnPath(window.location.search));
  }, []);

  function changeTab(next: LoginTab) {
    if (locked.current || next === tab) return;
    setTab(next);
    setError("");
    setSignedIn(null);
  }

  function fail(message: string) {
    setError(message);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim().toLowerCase();
    const password = String(form.get("password") ?? "");
    setError("");
    if (!email || !password.trim()) return fail("メールアドレスとパスワードを入力してください。");
    if (tab === "student" && !isUniversityEmail(email)) {
      return fail("大学発行のメールアドレスを入力してください。社内の方は「運営」を選べます。");
    }
    locked.current = true;
    setBusy(true);
    try {
      // Legacy accounts can have shorter passwords. Do not impose registration rules here.
      const result = await supabase.auth.signInWithPassword({ email, password });
      const user = result.data?.user;
      if (result.error || !user) {
        if (result.error?.code === "email_not_confirmed") return fail("確認メールのリンクを開いてからログインしてください。");
        if (result.error?.code === "over_request_rate_limit") return fail("しばらく待ってから、もう一度お試しください。");
        return fail("ログインできません。入力内容を確認するか、下のリンクからパスワードを設定してください。");
      }

      if (tab === "student") {
        const back = invite ? `/invite/${invite}` : eventPath ?? (manage ? CLUB_REGISTRATION : consumeClaim());
        if (back) router.replace(back);
        else router.push("/mypage");
        return;
      }

      // Staff may previously have used the company form. Do not send them to the corporate dashboard.
      const role = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
      if (role.error) setSignedIn("retry");
      else if (role.data?.role === "admin") setSignedIn("admin");
      else if (tab === "operator") setSignedIn("member");
      else router.push("/companydashboard");
    } catch {
      fail("接続できませんでした。通信状態を確認して、もう一度お試しください。");
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  if (signedIn) {
    return (
      <AccountPanel heading="ログインしました">
        <div className="space-y-5">
          {signedIn === "admin" ? <AdminEntry /> : (
            <p role="status" className="leading-6">
              {signedIn === "member" ? "このアカウントには運営管理者の権限がありません。" : "権限を確認できませんでした。マイページで再度ご確認ください。"}
            </p>
          )}
          {manage && <Link href={CLUB_REGISTRATION} className={"block " + linkStyle}>団体の登録・管理者申請に戻る</Link>}
          <Link href="/mypage" className={linkStyle}>マイページへ</Link>
          {tab === "company" && <Link href="/companydashboard" className={"block " + linkStyle}>企業ページへ</Link>}
          <button type="button" className="block hover:underline" onClick={() => setSignedIn(null)}>別のアカウントでログイン</button>
        </div>
      </AccountPanel>
    );
  }

  return (
    <AccountPanel heading="ログイン">
      <div className="flex border-b border-rule mb-5" role="group" aria-label="ログイン区分">
        {(Object.keys(tabs) as LoginTab[]).map((key) => (
          <button key={key} type="button" aria-pressed={tab === key}
            onClick={() => changeTab(key)} disabled={busy}
            className={"flex-1 py-3 text-center font-bold " + (tab === key ? "text-ink border-b-2 border-ink" : "hover:text-ink")}>
            {tabs[key]}
          </button>
        ))}
      </div>
      {tab === "operator" && (
        <div className="mb-6 p-4 bg-mist leading-6">
          <p className="font-bold text-ink">招待メールを開いた方へ</p>
          <p className="mb-2">初回は招待されたメールアドレスでパスワードを設定してください。</p>
          <Link className={linkStyle} href="/account/password">初回パスワードを設定する</Link>
        </div>
      )}
      {eventPath && tab==="student" && <p className="mb-4 text-sm">{eventPath.startsWith("/organizations/")?"ログイン後、団体ページに戻って応募や問い合わせができます。":"ログイン後、選択したイベントの予約画面に戻ります。"}</p>}
      {manage && tab === "student" && <p className="mb-4 text-sm">ログイン後、団体の登録・管理者申請に戻ります。</p>}
      <form key={tab} onSubmit={submit} className="space-y-5">
        <div>
          <label htmlFor={tab + "-email"} className={labelStyle}>{labels[tab]}</label>
          <Input id={tab + "-email"} name="email" type="email" required autoComplete="username" autoCapitalize="none"
            disabled={busy} placeholder={tab === "student" ? "xxx@xxx.ac.jp" : "メールアドレスを入力"} />
        </div>
        <div>
          <label htmlFor={tab + "-password"} className={labelStyle}>パスワード</label>
          <Input id={tab + "-password"} name="password" type="password" required autoComplete="current-password"
            disabled={busy} placeholder="パスワードを入力" />
        </div>
        {error && <p className="text-seal" role="alert">{error}</p>}
        <Button type="submit" variant="primary" className="w-full" disabled={busy}>
          {busy ? "確認しています…" : "ログイン"}
        </Button>
      </form>
      <div className="text-center space-y-4 mt-5">
        <Link className={linkStyle} href="/account/password?reset=1">パスワードを忘れた方・未設定の方</Link>
        {tab === "student" && <p>アカウントをお持ちでない方は <Link href={signupHref} className={linkStyle}>新規登録</Link></p>}
      </div>
    </AccountPanel>
  );
}
