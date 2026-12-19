"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Repeat } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { supabase } from "@/lib/supabase";
import { createStudentProfile } from "@/lib/auth/studentProfile";
import { PASSWORD_PLACEHOLDER } from "@/lib/auth/password";
import {
  isAllowedUniversityDomainFromEmail, organizationFromSearch, studentDestination, studentPath,
} from "@/lib/auth/student";
import {
  changeStudentPassword, type MailKind, openRecovery, requestStudentMail, RESET_EXPIRED, resetAuth,
} from "@/lib/auth/studentMail";

type State =
  | { step: "checking" | "send" | "done" }
  | { step: "change"; userId: string }
  | { step: "confirmed"; email: string; profileSaved: boolean };

async function checkLink(kind: MailKind, url: URL): Promise<State> {
  const query = url.searchParams;
  const fragment = new URLSearchParams(url.hash.slice(1));
  const hasError = [query, fragment].some(params => params.has("error") || params.has("error_code") || params.has("error_description"));
  if (kind === "reset") {
    const codes = query.getAll("code");
    if (!hasError && codes.length === 0 && !url.hash) return { step: "send" };
    if (!hasError && codes.length === 1 && !url.hash) {
      const userId = await openRecovery(codes[0], resetAuth());
      if (userId) return { step: "change", userId };
    }
    throw new Error(RESET_EXPIRED);
  }

  // 通常の登録メールは既存の Supabase クライアントがリンクを処理する。
  // 期限切れリンクで以前のログイン状態を認証成功と誤認しない。
  const { data: { session } } = await supabase.auth.getSession();
  const token = fragment.get("access_token");
  if (hasError || query.has("code") || (token && token !== session?.access_token)) {
    throw new Error("invalid");
  }
  if (session) {
    const { data: { user } } = await supabase.auth.getUser();
    if (user?.email_confirmed_at && user.email && isAllowedUniversityDomainFromEmail(user.email)) {
      const profileSaved = await createStudentProfile(supabase, user);
      return { step: "confirmed", email: user.email, profileSaved };
    }
  }
  if (token) throw new Error("invalid");
  return { step: "send" };
}

export default function StudentMail({ kind }: { kind: MailKind }) {
  const reset = kind === "reset";
  const [state, setState] = useState<State>({ step: "checking" });
  const [org, setOrg] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const checking = useRef<Promise<State> | null>(null);

  useEffect(() => {
    let active = true;
    if (!checking.current) {
      const url = new URL(window.location.href);
      const organization = organizationFromSearch(url.search);
      setOrg(organization);
      // ワンタイムコードは Strict Mode の再実行時にも一度しか交換しない。
      checking.current = checkLink(kind, url);
      window.history.replaceState(window.history.state, "", studentPath(reset ? "/login/reset" : "/login/confirm", organization));
    }
    checking.current.then(
      next => { if (active) setState(next); },
      () => {
        if (!active) return;
        setState({ step: "send" });
        setError(reset ? RESET_EXPIRED : "認証リンクが無効か期限切れです。もう一度、認証メールを送信してください。");
      },
    );
    return () => { active = false; };
  }, [kind, reset]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown(cooldown - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || cooldown > 0) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    setSent(false);
    try {
      if (state.step === "change") {
        const message = await changeStudentPassword(
          state.userId, String(form.get("password") ?? ""), String(form.get("confirmation") ?? ""), resetAuth(),
        );
        if (message === RESET_EXPIRED) setState({ step: "send" });
        if (message) setError(message);
        else setState({ step: "done" });
      } else if (state.step === "send") {
        const message = await requestStudentMail(
          kind, String(form.get("email") ?? ""), org, reset ? resetAuth() : supabase.auth,
        );
        if (message) setError(message);
        else {
          setSent(true);
          setCooldown(60);
        }
      }
    } catch {
      setError("処理できませんでした。ブラウザの保存設定と通信環境を確認し、再度お試しください。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-mist flex items-center justify-center p-4">
      <main className="w-full max-w-[440px] bg-paper border border-rule shadow-sm p-8 space-y-6 text-sm text-graphite leading-relaxed">
        <header className="text-center">
          <Link href="/" className="inline-flex items-center gap-2 text-ink font-numeric font-bold text-xl">
            <Repeat className="w-6 h-6" aria-hidden="true" /> ProofLoop
          </Link>
          <h1 className="mt-4 font-bold text-ink text-xl">
            {reset ? "パスワードの再設定" : "大学メールの認証"}
          </h1>
        </header>
        {state.step === "checking" && <p role="status">確認中…</p>}
        {state.step === "confirmed" && (
          <div className="space-y-4 text-center">
            <p role="status" className="break-all">{state.email} は認証済みです。</p>
            {!state.profileSaved && (
              <Link href="/mypage/profile" className="block text-ink underline">
                プロフィールを保存できませんでした。こちらから再入力してください。
              </Link>
            )}
            <Link className="block bg-ink text-paper p-3 font-bold" href={studentDestination(org)}>
              {studentDestination(org) === "/mypage" ? "マイページへ" : "団体ページに戻る"}
            </Link>
            <p>申請リンクから登録した場合は、元のタブに戻って申請を続けられます。</p>
            <button type="button" className="underline" onClick={() => setState({ step: "send" })}>
              別の大学メールに認証メールを再送する
            </button>
          </div>
        )}
        {state.step === "done" && <p role="status">パスワードを変更しました。新しいパスワードでログインしてください。</p>}
        {(state.step === "send" || state.step === "change") && (
          <form className="space-y-5" onSubmit={submit}>
            {state.step === "change" ? (
              <>
                <label className="block font-bold text-ink">
                  新しいパスワード
                  <Input name="password" className="mt-2" type="password" autoComplete="new-password" required disabled={busy} placeholder={PASSWORD_PLACEHOLDER} />
                </label>
                <label className="block font-bold text-ink">
                  新しいパスワード（確認）
                  <Input name="confirmation" className="mt-2" type="password" autoComplete="new-password" required disabled={busy} />
                </label>
              </>
            ) : (
              <>
                <p>{reset
                  ? "再設定のリンクは、この端末の同じブラウザで開いてください。複数届いた場合は最新のメールをお使いください。"
                  : "登録時に入力した大学のメールアドレスに認証リンクを再送します。"}</p>
                <label className="block font-bold text-ink">
                  大学のメールアドレス
                  <Input name="email" className="mt-2" type="email" autoComplete="email" required disabled={busy} onChange={() => setSent(false)} placeholder="xxx@xxx.ac.jp" />
                </label>
              </>
            )}
            {error && <p role="alert" className="text-seal">{error}</p>}
            {sent && <p role="status">
              {reset ? "登録済みのアドレスに再設定のリンクを送信します。" : "未認証のアドレスに認証リンクを送信します。"}
              届かない場合は迷惑メールフォルダもご確認ください。
            </p>}
            <Button type="submit" variant="primary" disabled={busy || cooldown > 0} className="w-full">
              {busy ? "処理中…" : cooldown > 0 ? `再送まであと${cooldown}秒`
                : state.step === "change" ? "パスワードを変更する"
                : reset ? "再設定メールを送信する" : "認証メールを再送する"}
            </Button>
          </form>
        )}
        <Link href={studentPath("/login", org)} className="block text-center text-ink underline">ログインへ</Link>
      </main>
    </div>
  );
}
