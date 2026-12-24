import Link from "next/link";
import { Repeat } from "lucide-react";
import type { ReactNode } from "react";

export function AccountPanel({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <main className="min-h-[80vh] flex items-center justify-center bg-mist px-3 py-8">
      <section className="w-full max-w-[460px] bg-paper border border-rule shadow-sm p-5 sm:p-8 text-sm text-graphite">
        <Link href="/" className="inline-flex items-center gap-2 text-ink font-numeric font-bold text-lg tracking-tight">
          <Repeat className="w-5 h-5" aria-hidden="true" />
          ProofLoop
        </Link>
        <h1 className="text-ink font-bold text-2xl mt-5 mb-5">{heading}</h1>
        {children}
      </section>
    </main>
  );
}

export const linkStyle = "text-ink font-bold underline underline-offset-4 hover:opacity-75";
export const labelStyle = "block text-ink font-bold text-sm mb-2";
export const actionStyle = "flex items-center justify-center text-center gap-2 w-full bg-ink text-paper font-bold px-3 py-3 hover:opacity-90";

export function AdminEntry() {
  return (
    <div className="space-y-3">
      {/* Full-page navigation lets the existing admin middleware challenge the browser. */}
      <a className={actionStyle} href="/admin">運営管理画面を開く</a>
      <p className="text-xs leading-5">ブラウザが追加の認証を求めたら、社内の管理画面専用IDとパスワードを入力してください。</p>
    </div>
  );
}
