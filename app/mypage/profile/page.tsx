"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, KeyRound, Check } from "lucide-react";
import { Input, Button } from "@/components/ui";
import { UNIVERSITY_OPTIONS, UNIVERSITY_OTHER } from "@/constants/universities";
import { supabase } from "@/lib/supabase";
import { initialFields, profileChanges, yearOptions, type Fields, type Profile } from "./profileFields";

type Account = {
  id: string;
  email: string;
  extended: boolean;
  exists: boolean;
  initial: Fields;
};

type Screen =
  | { state: "loading" | "failed" | "signedOut" }
  | { state: "ready"; account: Account };

const baseColumns = "id, display_name, university, faculty, enrollment_year";
const columns = baseColumns + ", full_name, contact_email, admission_year, graduation_year";
const mainClass = "mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-9 text-graphite";
const labelClass = "mb-1.5 block text-sm font-bold text-ink";
const selectClass = "block min-h-11 w-full border border-rule bg-paper px-3 py-2 text-base text-graphite focus:outline-2 focus:outline-ink";
const linkClass = "inline-flex items-center gap-1.5 text-sm font-bold text-ink hover:underline";

async function loadProfile(): Promise<Screen> {
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error && error.name !== "AuthSessionMissingError") return { state: "failed" };
  if (error || !user) return { state: "signedOut" };

  // Older databases have only the original set of profile fields.
  const read = (keys: string) =>
    supabase.from("profiles").select(keys).eq("id", user.id).maybeSingle();
  let result = await read(columns);
  const extended = !(result.error && ["42703", "PGRST204"].includes(result.error.code));
  if (!extended) result = await read(baseColumns);
  if (result.error) return { state: "failed" };

  const row = result.data as Profile | null;
  if (row && row.id !== user.id) return { state: "failed" };
  return {
    state: "ready",
    account: {
      id: user.id,
      email: user.email?.trim() || "",
      extended,
      exists: !!row,
      initial: initialFields(row, user.user_metadata ?? {}),
    },
  };
}

export default function MypageProfilePage() {
  const [screen, setScreen] = useState<Screen>({ state: "loading" });
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let current = true;
    setScreen({ state: "loading" });
    loadProfile()
      .then((result) => { if (current) setScreen(result); })
      .catch(() => { if (current) setScreen({ state: "failed" }); });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!current) return;
      if (event === "SIGNED_OUT") {
        current = false;
        setScreen({ state: "signedOut" });
      } else if (event === "SIGNED_IN" && session?.user) {
        setScreen((old) => old.state === "ready" && old.account.id !== session.user.id
          ? { state: "signedOut" }
          : old);
      }
    });
    return () => {
      current = false;
      subscription.unsubscribe();
    };
  }, [reload]);

  return (
    <main className={mainClass}>
      <Link href="/mypage" className={linkClass}>
        <ArrowLeft size={16} aria-hidden="true" /> マイページに戻る
      </Link>
      <div className="my-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-mincho text-2xl font-bold text-ink">プロフィール編集</h1>
        <Link href="/account/password" className={linkClass}>
          <KeyRound size={16} aria-hidden="true" /> パスワードの設定・変更
        </Link>
      </div>
      {screen.state === "loading" && <p role="status">プロフィールを読み込んでいます…</p>}
      {screen.state === "signedOut" && (
        <p role="status">
          ログイン情報をご確認ください。{" "}
          <Link href="/login" className={linkClass}>ログインする</Link>
        </p>
      )}
      {screen.state === "failed" && (
        <div className="space-y-3 rounded-xl border border-rule bg-paper p-5">
          <p role="alert">プロフィールを読み込めませんでした。</p>
          <Button variant="outlineMuted" onClick={() => setReload((n) => n + 1)}>再読み込み</Button>
        </div>
      )}
      {screen.state === "ready" && <ProfileForm key={screen.account.id} account={screen.account} />}
    </main>
  );
}

function ProfileForm({ account }: { account: Account }) {
  const [fields, setFields] = useState(account.initial);
  const [saved, setSaved] = useState(account.exists ? account.initial : null);
  const [message, setMessage] = useState<"saved" | "failed" | "changed" | "">("");
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const changes = profileChanges(fields, saved, account.extended);
  const dirty = saved ? Object.keys(changes).length > 0 : Object.values(changes).some(Boolean);

  function edit(patch: Partial<Fields>) {
    setFields((old) => ({ ...old, ...patch }));
    setMessage("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dirty || busy.current) return;
    busy.current = true;
    setSaving(true);
    setMessage("");
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || user?.id !== account.id || (user.email?.trim() || "") !== account.email) {
        setMessage("changed");
        return;
      }

      // Keep the existing approval-notice destination when a contact address is omitted.
      const contactEmail = fields.contactEmail.trim() || account.email;
      const values = account.extended ? {
        ...changes,
        ...(!fields.contactEmail.trim() && account.email ? { contact_email: contactEmail } : {}),
        updated_at: new Date().toISOString(),
      } : changes;
      const write = saved
        ? supabase.from("profiles").update(values).eq("id", account.id)
        : supabase.from("profiles").insert({ ...values, id: account.id, email: account.email || null });
      const { data, error } = await write.select("id").maybeSingle();
      if (error || data?.id !== account.id) {
        setMessage("failed");
        return;
      }
      const normalized = { ...fields, contactEmail: account.extended ? contactEmail : fields.contactEmail };
      for (const key of Object.keys(normalized) as (keyof Fields)[]) {
        normalized[key] = normalized[key].trim();
      }
      setFields(normalized);
      setSaved(normalized);
      setMessage("saved");
      window.dispatchEvent(new Event("proofloop:profile-saved"));
    } catch {
      setMessage("failed");
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="overflow-hidden rounded-xl border border-rule bg-paper">
      <fieldset disabled={saving} className="min-w-0">
        <div className="grid gap-5 p-4 sm:grid-cols-2 sm:p-6">
          <div className="sm:col-span-2">
            <label htmlFor="profile-email" className={labelClass}>登録メールアドレス</label>
            <Input id="profile-email" value={account.email || "未登録"} readOnly
              aria-describedby="profile-email-help" className="bg-mist text-base" />
            <p id="profile-email-help" className="mt-1.5 text-xs text-graphite/75">
              ログインに使います。連絡先を編集してもこのアドレスは変わりません。
            </p>
          </div>
          <div>
            <label htmlFor="profile-display-name" className={labelClass}>表示名</label>
            <Input id="profile-display-name" value={fields.displayName} autoComplete="nickname"
              onChange={(event) => edit({ displayName: event.target.value })} placeholder="ニックネームも使えます" />
          </div>
          {account.extended && (
            <>
              <div>
                <label htmlFor="profile-full-name" className={labelClass}>氏名</label>
                <Input id="profile-full-name" value={fields.fullName} autoComplete="name"
                  onChange={(event) => edit({ fullName: event.target.value })} placeholder="山田 太郎" />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="profile-contact-email" className={labelClass}>連絡用メールアドレス</label>
                <Input id="profile-contact-email" type="email" autoComplete="email" value={fields.contactEmail}
                  onChange={(event) => edit({ contactEmail: event.target.value })} placeholder={account.email || "任意"} aria-describedby="profile-contact-help" />
                <p id="profile-contact-help" className="mt-1.5 text-xs text-graphite/75">
                  団体の管理者申請の承認通知を受け取るアドレスです。空欄で保存すると登録メールアドレスを使用します。
                </p>
              </div>
            </>
          )}
        </div>
        <section className="border-t border-rule p-4 sm:p-6">
          <h2 className="mb-4 font-bold text-ink">大学情報 <span className="text-sm font-normal text-graphite/75">（任意）</span></h2>
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="profile-university" className={labelClass}>大学名</label>
              <select id="profile-university" value={fields.university} className={selectClass}
                onChange={(event) => edit({ university: event.target.value })}>
                <option value="">選択してください</option>
                {UNIVERSITY_OPTIONS.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
              {fields.university === UNIVERSITY_OTHER && (
                <Input id="profile-university-other" value={fields.universityOther}
                  aria-label="大学名を入力" placeholder="大学名を入力" className="mt-2"
                  onChange={(event) => edit({ universityOther: event.target.value })} />
              )}
            </div>
            <div>
              <label htmlFor="profile-faculty" className={labelClass}>学部・学科</label>
              <Input id="profile-faculty" value={fields.faculty} placeholder="文学部 心理学科"
                onChange={(event) => edit({ faculty: event.target.value })} />
            </div>
            <div>
              <label htmlFor="profile-enrollment-year" className={labelClass}>入学年度</label>
              <select id="profile-enrollment-year" className={selectClass} value={fields.admissionYear}
                onChange={(event) => edit({ admissionYear: event.target.value })}>
                <option value="">選択してください</option>
                {yearOptions(fields.admissionYear, false).map((year) => <option key={year} value={year}>{year}年度</option>)}
              </select>
            </div>
            {account.extended && (
              <div>
                <label htmlFor="profile-graduation-year" className={labelClass}>卒業予定年度</label>
                <select id="profile-graduation-year" className={selectClass} value={fields.graduationYear}
                  onChange={(event) => edit({ graduationYear: event.target.value })}>
                  <option value="">選択してください</option>
                  {yearOptions(fields.graduationYear, true).map((year) => <option key={year} value={year}>{year}年度</option>)}
                </select>
              </div>
            )}
          </div>
        </section>
      </fieldset>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule bg-mist/50 p-4 sm:px-6">
        <div className="text-sm">
          {message === "saved" && (
            <p role="status" className="flex flex-wrap items-center gap-2 text-ink">
              <Check size={16} aria-hidden="true" /> プロフィールを保存しました
              <Link href="/mypage" className="font-bold underline">マイページへ</Link>
            </p>
          )}
          {message === "failed" && <p role="alert">保存できませんでした。入力内容を確認して再度お試しください。</p>}
          {message === "changed" && <p role="alert">ログイン状態が変わりました。<Link href="/login" className="font-bold underline">再ログイン</Link></p>}
          {!message && dirty && <p role="status">未保存の変更があります</p>}
        </div>
        <Button type="submit" className="w-full disabled:opacity-50 sm:w-auto" disabled={saving || !dirty}>
          {saving ? "保存中…" : "保存する"}
        </Button>
      </div>
    </form>
  );
}
