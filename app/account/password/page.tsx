"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { CheckCircle2, Mail } from "lucide-react";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import { AccountPanel, AdminEntry, labelStyle, linkStyle } from "@/components/auth81/AccountPanel";
import { supabase } from "@/lib/supabase";
import { PASSWORD_PLACEHOLDER } from "@/lib/auth/password";
import { passwordActionError, passwordProblem } from "@/lib/auth81/account";

type Account = { id: string; email: string };
type Page =
  | { kind: "loading" }
  | { kind: "request" }
  | { kind: "sent"; email: string }
  | { kind: "edit"; account: Account }
  | { kind: "done"; admin: boolean };

const headings = {
  loading: "ログイン状態を確認中…",
  request: "パスワードの設定・再設定",
  sent: "メールをご確認ください",
  edit: "パスワードを設定",
  done: "パスワードを設定しました",
};
const expired = "リンクが無効か、期限が切れています。新しい設定メールを受け取ってください。";
const changed = "ログイン中のアカウントが変わりました。設定するアカウントをもう一度確認してください。";

export default function PasswordPage() {
  const [page, setPage] = useState<Page>({ kind: "loading" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const revision = useRef(0);
  const current = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const failed = [params, hash].some((q) => q.has("error") || q.has("error_code"));
    let explicitRequest = params.get("reset") === "1" || failed;
    function clear(message = "") {
      revision.current++;
      current.current = null;
      lock.current = false;
      setBusy(false);
      setError(message);
      setPage({ kind: "request" });
    }
    async function load() {
      const attempt = ++revision.current;
      try {
        // Let supabase-js finish handling the callback. A URL alone never
        // supplies the identity of the account whose password is being set.
        const { data, error: authError } = await supabase.auth.getUser();
        if (!active || attempt !== revision.current) return;
        const user = data.user;
        if (authError || !user?.email) {
          clear(authError && authError.name !== "AuthSessionMissingError" ? "ログイン状態を確認できません。再読み込みするか、設定メールを受け取ってください。" : "");
          return;
        }
        current.current = user.id;
        setError("");
        setPage({ kind: "edit", account: { id: user.id, email: user.email } });
      } catch {
        if (active && attempt === revision.current) clear("ログイン状態を確認できませんでした。再読み込みをお試しください。");
      }
    }
    if (explicitRequest) clear(failed ? expired : "");
    else void load();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "PASSWORD_RECOVERY") {
        explicitRequest = false;
        // Do not call other auth methods inside the SDK's callback.
        setTimeout(() => { if (active) void load(); }, 0);
      } else if (event === "SIGNED_OUT" || (event === "SIGNED_IN" && current.current && current.current !== session?.user.id)) {
        if (current.current && !explicitRequest) clear(changed);
      }
    });
    return () => {
      active = false;
      revision.current++;
      subscription.unsubscribe();
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || (page.kind !== "edit" && page.kind !== "request")) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const attempt = revision.current;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      if (page.kind === "request") {
        const email = String(fields.get("email") ?? "").trim().toLowerCase();
        if (!email) return setError("メールアドレスを入力してください。");
        const { error: mailError } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin + "/account/password",
        });
        if (attempt !== revision.current) return;
        if (mailError) return setError(passwordActionError(mailError.code));
        setPage({ kind: "sent", email });
        return;
      }

      const password = String(fields.get("password") ?? "");
      const problem = passwordProblem(password, String(fields.get("repeat") ?? ""));
      if (problem) return setError(problem);
      const { data, error: authError } = await supabase.auth.getUser();
      if (attempt !== revision.current) return;
      if (authError || !data.user || data.user.id !== page.account.id || data.user.email !== page.account.email) {
        current.current = null;
        setPage({ kind: "request" });
        setError(authError ? "再度の本人確認が必要です。設定メールを受け取ってください。" : changed);
        return;
      }
      const result = await supabase.auth.updateUser({ password });
      if (attempt !== revision.current) return;
      if (result.error) return setError(passwordActionError(result.error.code));
      form.reset();
      // If the role lookup fails, the password was still saved.
      let admin = false;
      try {
        const role = await supabase.from("profiles").select("role").eq("id", page.account.id).maybeSingle();
        admin = !role.error && role.data?.role === "admin";
      } catch { /* Keep the mypage route available. */ }
      if (attempt === revision.current) setPage({ kind: "done", admin });
    } catch {
      if (attempt === revision.current) setError(passwordActionError());
    } finally {
      if (attempt === revision.current) {
        lock.current = false;
        setBusy(false);
      }
    }
  }

  return (
    <AccountPanel heading={headings[page.kind]}>
      {page.kind === "request" && (
        <form onSubmit={submit} className="space-y-5">
          <p className="leading-6">招待を受けた方は招待先のアドレスを入力してください。すでに登録済みの方も同じ手順で再設定できます。</p>
          <div>
            <label htmlFor="recovery-email" className={labelStyle}>登録メールアドレス</label>
            <Input id="recovery-email" type="email" name="email" autoComplete="email" autoCapitalize="none" disabled={busy} required />
          </div>
          {error && <p className="text-seal" role="alert">{error}</p>}
          <Button type="submit" disabled={busy} className="w-full">{busy ? "送信しています…" : "設定メールを送る"}</Button>
        </form>
      )}

      {page.kind === "sent" && (
        <div className="space-y-4 leading-6">
          <div role="status" className="bg-mist p-4">
            <Mail className="mb-2 h-5 w-5" aria-hidden="true" />
            <strong className="block text-ink break-all">{page.email}</strong>
            登録済みの場合、このアドレスに設定メールが届きます。
          </div>
          <p>メール内のリンクから新しいパスワードを設定してください。届かない場合は迷惑メールフォルダもご確認ください。</p>
          <button type="button" className={linkStyle} onClick={() => setPage({ kind: "request" })}>メールアドレスを入力し直す</button>
        </div>
      )}

      {page.kind === "edit" && (
        <form key={page.account.id} onSubmit={submit} className="space-y-5">
          <div className="p-4 bg-mist">
            <span className="text-xs">設定するアカウント</span>
            <strong className="block break-all text-ink mt-1">{page.account.email}</strong>
          </div>
          <div>
            <label htmlFor="new-password" className={labelStyle}>新しいパスワード</label>
            <Input type="password" id="new-password" name="password" autoComplete="new-password" disabled={busy} required aria-describedby="minimum" />
            <p id="minimum" className="text-xs mt-2">{PASSWORD_PLACEHOLDER}で入力してください。</p>
          </div>
          <div>
            <label htmlFor="confirm-password" className={labelStyle}>もう一度入力</label>
            <Input type="password" id="confirm-password" name="repeat" autoComplete="new-password" disabled={busy} required />
          </div>
          {error && <p className="text-seal" role="alert">{error}</p>}
          <Button type="submit" className="w-full" disabled={busy}>{busy ? "保存しています…" : "パスワードを設定する"}</Button>
          <button type="button" disabled={busy} className={linkStyle} onClick={() => {
            current.current = null;
            setError("");
            setPage({ kind: "request" });
          }}>別のアドレスに設定メールを送る</button>
        </form>
      )}

      {page.kind === "done" && (
        <div className="space-y-5">
          <p role="status" className="flex gap-2 items-start leading-6">
            <CheckCircle2 aria-hidden="true" className="shrink-0 w-5 h-5 mt-0.5 text-ink" />
            {page.admin ? "次回はログイン画面の「運営」から、メールアドレスと設定したパスワードで入れます。" : "次回から新しいパスワードでログインできます。"}
          </p>
          {page.admin && <AdminEntry />}
        </div>
      )}
      {page.kind !== "loading" && (
        <div className="flex flex-wrap gap-x-5 gap-y-3 justify-center mt-6 border-t border-rule pt-5">
          {(page.kind === "edit" || page.kind === "done") && <Link className={linkStyle} href="/mypage">マイページへ</Link>}
          <Link className={linkStyle} href={page.kind === "done" && page.admin ? "/login?tab=operator" : "/login"}>ログイン画面へ</Link>
        </div>
      )}
    </AccountPanel>
  );
}
