# `/mypage`再構成 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 現行の`app/mypage/page.tsx`（1399行の単一コンポーネント）を、サイドバー（デスクトップ）／水平タブ（モバイル）でナビゲーションできる6ルート（ダッシュボード・プロフィール・応募/所属団体・保存した情報・メッセージ・通知設定）に分割する。

**Architecture:** `app/mypage/layout.tsx`が共通シェル（`MypageSidebar`＋`MypageMobileTabs`＋`{children}`）を提供し、`app/(club)/layout.tsx`＋`components/ClubSidebar.tsx`と同じ設計パターン（`hidden lg:flex`の固定幅`<aside>`、ナビ項目配列のエクスポート、現在パスによるアクティブ判定）を流用する。既存の`app/mypage/page.tsx`が持つ状態・データフェッチ・ハンドラは、対応する新ページへ**そのまま移設**する（ロジックの書き換えは行わない）。既存の`/mypage/messages`・`/mypage/notifications`はロジック無変更のまま、新レイアウトに合わせて外枠マークアップだけ調整する。

**Tech Stack:** Next.js 15 App Router / TypeScript / Tailwind CSS / Supabase

## Global Constraints

- デザイントークン・6色ルールに影響する変更ではない。新しい色は追加しない。
- 新設4ページ（ダッシュボード・プロフィール・応募/所属団体・保存した情報）の状態・データフェッチ・ハンドラのロジックは、既存の`app/mypage/page.tsx`から**そのまま移設**する。クエリの条件・カラム・エラー処理を変更しない（各タスクの指示に明記された箇所を除く）。
- 型（`ProfileRow`・`OrgRow`・`SavedOrgRow`・`SavedEventWithDetails`・`UserRow`等）は、共有モジュールを新設せず、各ページファイル内にその ページが必要とする型だけをそれぞれ宣言する（重複は許容する。YAGNI）。
- `min-h-screen`と背景色（`bg-mist`）は`app/mypage/layout.tsx`が一括して持つ。新設4ページ・既存2ページ（messages/notifications）は、自分自身で`min-h-screen`を再宣言しない。
- ナビ項目は`components/MypageSidebar.tsx`が`MYPAGE_NAV_LINKS`としてexportする1箇所のみに定義し、`MypageMobileTabs.tsx`はそれをimportして使う（`ClubSidebar.tsx`の`CLUB_NAV_LINKS`と同じパターン）。
- 幅：ダッシュボード・応募/所属団体・保存した情報は`max-w-7xl`。プロフィール編集は`max-w-3xl`。メッセージ・通知設定は既存の幅を変更しない。
- 参照spec: `docs/superpowers/specs/2026-08-24-mypage-restructure-design.md`
- 参照実装パターン: `app/(club)/layout.tsx`・`components/ClubSidebar.tsx`・`app/(club)/clubprofile/page.tsx`

---

### Task 1: `MypageSidebar`・`MypageMobileTabs`コンポーネントを追加する

**Files:**
- Create: `components/MypageSidebar.tsx`
- Create: `components/MypageMobileTabs.tsx`

**Interfaces:**
- Produces:
  - `export const MYPAGE_NAV_LINKS: Array<{ href: string; label: string; Icon: LucideIcon; exact?: boolean }>`（`components/MypageSidebar.tsx`からexport）
  - `export default function MypageSidebar(): JSX.Element`
  - `export default function MypageMobileTabs(): JSX.Element`
- Consumes: なし（Task 2以降がこの2つのデフォルトexportをimportして使う）

- [ ] **Step 1: `components/MypageSidebar.tsx`を作成する**

`components/ClubSidebar.tsx`と同じ構造で作成する（`withOrgQuery`のようなクエリパラメータ付与は不要なので、`Link`の`href`はそのまま使う）：

```tsx
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Pencil,
  ClipboardList,
  Bookmark,
  Mail,
  Bell,
  Home,
  type LucideIcon,
} from "lucide-react";

export const MYPAGE_NAV_LINKS: Array<{ href: string; label: string; Icon: LucideIcon; exact?: boolean }> = [
  { href: "/mypage", label: "ホーム", Icon: LayoutDashboard, exact: true },
  { href: "/mypage/profile", label: "プロフィール編集", Icon: Pencil, exact: true },
  { href: "/mypage/applications", label: "応募・所属団体", Icon: ClipboardList, exact: true },
  { href: "/mypage/saved", label: "保存した情報", Icon: Bookmark, exact: true },
  { href: "/mypage/messages", label: "メッセージ", Icon: Mail, exact: true },
  { href: "/mypage/notifications", label: "通知設定", Icon: Bell, exact: true },
];

function linkClassFor(pathname: string | null, path: string, exact?: boolean): string {
  const active = exact ? pathname === path : pathname === path || (pathname?.startsWith(path + "/") ?? false);
  return active
    ? "flex items-center gap-3 px-4 py-3 rounded bg-mist text-ink"
    : "flex items-center gap-3 px-4 py-3 rounded text-graphite hover:text-ink hover:bg-mist transition-colors";
}

function MypageNavLinks() {
  const pathname = usePathname();
  return (
    <nav className="flex flex-col gap-2">
      {MYPAGE_NAV_LINKS.map(({ href, label, Icon, exact }) => (
        <Link key={href} className={linkClassFor(pathname, href, exact)} href={href}>
          <Icon className="w-6 h-6" aria-hidden="true" />
          <span className="text-sm font-medium">{label}</span>
        </Link>
      ))}
    </nav>
  );
}

export default function MypageSidebar() {
  return (
    <aside className="hidden w-64 flex-col bg-paper border-r border-rule lg:flex shrink-0">
      <div className="flex h-full flex-col justify-between p-6">
        <div className="flex flex-col gap-8">
          <p className="text-graphite text-xs">マイページ</p>
          <MypageNavLinks />
        </div>
        <div className="pt-6 border-t border-rule">
          <Link
            className="flex items-center gap-3 px-4 py-2 text-graphite hover:text-ink transition-colors"
            href="/"
          >
            <Home className="w-5 h-5" aria-hidden="true" />
            <span className="text-sm font-medium">サイトトップへ</span>
          </Link>
        </div>
      </div>
    </aside>
  );
}
```

- [ ] **Step 2: `components/MypageMobileTabs.tsx`を作成する**

デスクトップの`MypageSidebar`とは別に、`lg:hidden`の水平スクロールタブバーを作る。`MYPAGE_NAV_LINKS`をimportして再利用する：

```tsx
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MYPAGE_NAV_LINKS } from "./MypageSidebar";

function tabClassFor(pathname: string | null, path: string, exact?: boolean): string {
  const active = exact ? pathname === path : pathname === path || (pathname?.startsWith(path + "/") ?? false);
  return active
    ? "shrink-0 flex items-center gap-1.5 px-4 py-2.5 text-sm font-bold text-ink border-b-2 border-ink"
    : "shrink-0 flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-graphite border-b-2 border-transparent";
}

export default function MypageMobileTabs() {
  const pathname = usePathname();
  return (
    <div className="lg:hidden shrink-0 bg-paper border-b border-rule overflow-x-auto">
      <nav className="flex w-max min-w-full px-2">
        {MYPAGE_NAV_LINKS.map(({ href, label, Icon, exact }) => (
          <Link key={href} href={href} className={tabClassFor(pathname, href, exact)}>
            <Icon className="w-4 h-4" aria-hidden="true" />
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
```

- [ ] **Step 3: 型チェックを実行する**

Run: `npx tsc --noEmit`
Expected: エラーなし（この時点ではまだどこからもimportされていないが、コンポーネント単体として型エラーが無いことを確認する）

- [ ] **Step 4: コミット**

```bash
git add components/MypageSidebar.tsx components/MypageMobileTabs.tsx
git commit -m "feat(mypage): MypageSidebar・MypageMobileTabsコンポーネントを追加"
```

---

### Task 2: `app/mypage/layout.tsx`を追加する

**Files:**
- Create: `app/mypage/layout.tsx`

**Interfaces:**
- Consumes: `components/MypageSidebar.tsx`のデフォルトexport、`components/MypageMobileTabs.tsx`のデフォルトexport（Task 1で作成済み）
- Produces: この配下の全ページ（`/mypage`・`/mypage/profile`・`/mypage/applications`・`/mypage/saved`・`/mypage/messages`・`/mypage/notifications`）に適用される共通レイアウト。`min-h-screen`と`bg-mist`背景はこのレイアウトが持つため、配下の各ページは自分で`min-h-screen`を宣言してはならない。

- [ ] **Step 1: `app/mypage/layout.tsx`を作成する**

```tsx
import MypageSidebar from "@/components/MypageSidebar";
import MypageMobileTabs from "@/components/MypageMobileTabs";

export default function MypageLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-mist text-graphite font-body min-h-screen">
      <div className="flex min-h-screen">
        <MypageSidebar />
        <div className="flex-1 flex flex-col min-w-0 min-h-screen">
          <MypageMobileTabs />
          <div className="flex-1 min-h-0">{children}</div>
        </div>
      </div>
    </div>
  );
}
```

`flex-1 min-h-0`の内側divは、通常のページ（ダッシュボード・プロフィール等、ページ全体がスクロールする作り）ではただの高さの決まったコンテナとして働き、メッセージページ（`h-full`＋内部スクロールを持つチャットUI）ではその高さいっぱいに広がる土台として働く。どちらの場合も個別ページ側の実装を変えるだけで対応でき、レイアウト側の分岐は不要。

- [ ] **Step 2: 型チェックを実行する**

Run: `npx tsc --noEmit`
Expected: エラーなし

- [ ] **Step 3: コミット**

```bash
git add app/mypage/layout.tsx
git commit -m "feat(mypage): 共通レイアウト（サイドバー・モバイルタブ）を追加"
```

---

### Task 3: `/mypage/profile`（プロフィール編集ページ）を新設する

**Files:**
- Create: `app/mypage/profile/page.tsx`

**Interfaces:**
- Consumes: `@/lib/supabase`の`supabase`、`@/components/ui`の`Input`・`Button`、`@/constants/universities`の`UNIVERSITY_OPTIONS`・`UNIVERSITY_OTHER`・`resolveUniversityValue`・`toUniversityFormState`、`sonner`の`toast`
- Produces: なし（他タスクはこのページに依存しない）

このタスクは、現行`app/mypage/page.tsx`の以下の部分を**そのまま移設**する（ロジック変更なし）：
- Import: `useState`・`useEffect`（`useMemo`・`useCallback`は不要）、`toast`、`Input`・`Button`、`UNIVERSITY_OPTIONS`等、`supabase`
- 型: `ProfileRow`（41〜52行目）
- 状態: `userId`・`authChecked`・`userEmail`・`fullName`・`contactEmail`・`university`・`universityOther`・`faculty`・`admissionYear`・`graduationYear`・`isProfileSaving`・`isLoading`（プロフィール保存の成功時に`setUserId`を呼ぶために`userId`も必要）
- 定数: `ADMISSION_YEAR_OPTIONS`（54〜61行目）、`GRADUATION_YEAR_OPTIONS`（63〜70行目）
- 認証＋プロフィール取得の`useEffect`（166〜286行目）：`users`テーブルへの問い合わせ（190〜205行目、`userName`の取得）は**含めない**。このページは挨拶文（`displayNameLabel`）を表示せず`userName`を使わないため、`metaName`の算出（185〜188行目）とプロフィール本体の取得（207行目以降）だけを残す。それ以外（`authUser`取得・`profiles`テーブルからのプロフィール取得とフォールバック処理）はそのまま移設する。
- `displayNameLabel`の`useMemo`（486〜492行目）・`UserRow`型（72〜77行目）は、このページでは**不要**（プロフィールフォーム自体は挨拶文を表示しないため）。移設しない。
- `handleProfileSave`ハンドラ（494〜591行目）：そのまま移設する。
- JSX：799〜933行目の「プロフィール情報」`<section>`の中身（`<form>`全体）を、このページのトップレベルコンテンツとして使う（`<section className="mb-10">`の外枠・見出し`<h2>プロフィール情報</h2>`は不要 — ページ自体が「プロフィール編集」ページなので、ページ見出しとして`<h1>`に差し替える）。

- [ ] **Step 1: `app/mypage/profile/page.tsx`を作成する**

```tsx
"use client";

import { useState, useEffect } from "react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { Input, Button } from "@/components/ui";
import {
  UNIVERSITY_OPTIONS,
  UNIVERSITY_OTHER,
  resolveUniversityValue,
  toUniversityFormState,
} from "@/constants/universities";

type ProfileRow = {
  id: string;
  email: string | null;
  display_name?: string | null;
  full_name?: string | null;
  university: string | null;
  faculty: string | null;
  enrollment_year?: string | null;
  admission_year?: string | null;
  graduation_year?: string | null;
  contact_email?: string | null;
};

const ADMISSION_YEAR_OPTIONS = [
  { value: "", label: "選択してください" },
  { value: "2026", label: "2026年度" },
  { value: "2025", label: "2025年度" },
  { value: "2024", label: "2024年度" },
  { value: "2023", label: "2023年度" },
  { value: "2022", label: "2022年度" },
];

const GRADUATION_YEAR_OPTIONS = [
  { value: "", label: "選択してください" },
  { value: "2030", label: "2030年度" },
  { value: "2029", label: "2029年度" },
  { value: "2028", label: "2028年度" },
  { value: "2027", label: "2027年度" },
  { value: "2026", label: "2026年度" },
];

export default function MypageProfilePage() {
  const [userId, setUserId] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [userEmail, setUserEmail] = useState<string>("");
  const [fullName, setFullName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [university, setUniversity] = useState("");
  const [universityOther, setUniversityOther] = useState("");
  const [faculty, setFaculty] = useState("");
  const [admissionYear, setAdmissionYear] = useState("");
  const [graduationYear, setGraduationYear] = useState("");
  const [isProfileSaving, setIsProfileSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: { user: authUser }, error: authError } = await supabase.auth.getUser();
      if (cancelled) return;
      if (authError || !authUser) {
        setAuthChecked(true);
        setIsLoading(false);
        return;
      }
      setUserId(authUser.id);
      setAuthChecked(true);

      const authEmail =
        authUser.email?.trim() ||
        (typeof authUser.new_email === "string" ? authUser.new_email.trim() : "") ||
        "";
      setUserEmail(authEmail);

      const metaName =
        (authUser.user_metadata?.full_name as string | undefined)?.trim() ||
        (authUser.user_metadata?.name as string | undefined)?.trim() ||
        "";

      // 019 追加列を優先取得し、未適用環境では 006 基本列へフォールバック
      let profileRow: unknown = null;
      let profileError: { message?: string; code?: string } | null = null;
      {
        const fullSelect = await supabase
          .from("profiles")
          .select(
            "id, email, display_name, full_name, university, faculty, enrollment_year, admission_year, graduation_year, contact_email"
          )
          .eq("id", authUser.id)
          .maybeSingle();
        profileRow = fullSelect.data;
        profileError = fullSelect.error;

        if (fullSelect.error) {
          const msg = (fullSelect.error.message || "").toLowerCase();
          const likelyMissingColumn =
            msg.includes("column") ||
            msg.includes("does not exist") ||
            msg.includes("schema cache") ||
            fullSelect.error.code === "PGRST204";
          if (likelyMissingColumn) {
            const baseSelect = await supabase
              .from("profiles")
              .select("id, email, display_name, university, faculty, enrollment_year")
              .eq("id", authUser.id)
              .maybeSingle();
            profileRow = baseSelect.data;
            profileError = baseSelect.error;
          }
        }
      }

      if (cancelled) return;

      if (profileRow) {
        const p = profileRow as ProfileRow;
        setFullName(
          String(p.display_name ?? metaName ?? "").trim() || metaName
        );
        const uniState = toUniversityFormState(p.university);
        setUniversity(uniState.selected);
        setUniversityOther(uniState.other);
        setFaculty(p.faculty ?? "");
        setAdmissionYear(p.enrollment_year ?? p.admission_year ?? "");
        setGraduationYear(p.graduation_year ?? "");
        setContactEmail((p.contact_email ?? "").trim() || authEmail);
        if (authEmail && !(p.email ?? "").trim()) {
          setUserEmail(authEmail);
        }
      } else {
        setFullName(metaName);
        setUniversity("");
        setUniversityOther("");
        setFaculty("");
        setAdmissionYear("");
        setGraduationYear("");
        setContactEmail(authEmail);
        const msg =
          profileError &&
          typeof profileError === "object" &&
          ("message" in profileError || "code" in profileError)
            ? String(
                (profileError as { message?: string; code?: string }).message ||
                  (profileError as { code?: string }).code ||
                  ""
              ).trim()
            : "";
        if (msg) {
          console.warn("mypage/profile profiles fetch:", msg);
        }
      }

      setIsLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsProfileSaving(true);
    try {
      const { data: authData, error: authErr } = await supabase.auth.getUser();
      if (authErr) {
        console.error("Profile save error (auth):", authErr);
        toast.error(authErr.message || "ログイン情報を取得できませんでした");
        return;
      }
      const authUser = authData.user;
      if (!authUser?.id) {
        console.error("Profile save error: no user id on session");
        toast.error("ログイン情報を取得できませんでした");
        return;
      }

      const profileId = authUser.id;
      const sessionEmail = authUser.email?.trim() || "";
      const emailForProfile = sessionEmail || userEmail.trim() || null;
      const contact = contactEmail.trim() || emailForProfile || null;
      const nameTrim = fullName.trim() || null;

      const resolvedUniversity = resolveUniversityValue(university, universityOther);
      const basePayload: Record<string, unknown> = {
        id: profileId,
        email: emailForProfile,
        display_name: nameTrim,
        university: resolvedUniversity || null,
        faculty: faculty.trim() || null,
        enrollment_year: admissionYear.trim() || null,
      };

      const fullPayload: Record<string, unknown> = {
        ...basePayload,
        full_name: nameTrim,
        contact_email: contact,
        admission_year: admissionYear.trim() || null,
        graduation_year: graduationYear.trim() || null,
        updated_at: new Date().toISOString(),
      };

      let upsertError = (await supabase.from("profiles").upsert(fullPayload, { onConflict: "id" }))
        .error;

      if (upsertError) {
        const msg = (upsertError.message || "").toLowerCase();
        const likelyMissingColumn =
          msg.includes("column") ||
          msg.includes("does not exist") ||
          msg.includes("schema cache") ||
          upsertError.code === "PGRST204";

        if (likelyMissingColumn) {
          upsertError = (await supabase.from("profiles").upsert(basePayload, { onConflict: "id" }))
            .error;
        }
      }

      if (upsertError) {
        console.error("Profile save error:", JSON.stringify(upsertError), upsertError);
        toast.error(
          typeof upsertError.message === "string" && upsertError.message
            ? upsertError.message
            : "保存に失敗しました"
        );
        return;
      }

      if (profileId !== userId) {
        setUserId(profileId);
      }
      if (emailForProfile && userEmail !== emailForProfile) {
        setUserEmail(emailForProfile);
      }
      toast.success("プロフィールを保存しました");
    } catch (err) {
      console.error("Profile save error:", err);
      toast.error(err instanceof Error ? err.message : "保存に失敗しました");
    } finally {
      setIsProfileSaving(false);
    }
  };

  if (isLoading) {
    return (
      <main className="max-w-3xl mx-auto px-4 py-8 md:py-12">
        <p className="text-graphite/70 text-sm">読み込み中...</p>
      </main>
    );
  }

  if (authChecked && !userId) {
    return (
      <main className="max-w-3xl mx-auto px-4 py-8 md:py-12">
        <p className="text-graphite text-sm">ログインが必要です。</p>
      </main>
    );
  }

  return (
    <main className="max-w-3xl mx-auto px-4 py-8 md:py-12">
      <h1 className="text-ink text-2xl font-bold font-mincho mb-8">プロフィール編集</h1>
      <form onSubmit={handleProfileSave} className="bg-paper border border-rule rounded-lg p-6 shadow-sm">
        <div className="space-y-5">
          <div>
            <label htmlFor="profile-email" className="block text-graphite font-bold text-sm mb-2">
              メールアドレス
            </label>
            <Input
              id="profile-email"
              type="email"
              value={userEmail}
              readOnly
              disabled
              className="w-full bg-mist text-graphite cursor-not-allowed"
            />
            <p className="text-graphite/70 text-xs mt-1">Supabase Authで登録したメールアドレスです</p>
          </div>
          <div>
            <label htmlFor="profile-full-name" className="block text-graphite font-bold text-sm mb-2">
              氏名
            </label>
            <Input
              id="profile-full-name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="例: 山田 太郎"
              className="w-full"
            />
          </div>
          <div>
            <label htmlFor="profile-contact-email" className="block text-graphite font-bold text-sm mb-2">
              連絡用メールアドレス
            </label>
            <Input
              id="profile-contact-email"
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              placeholder="Gmail等"
              className="w-full"
            />
          </div>
          <div>
            <label htmlFor="profile-university" className="block text-graphite font-bold text-sm mb-2">
              大学名
            </label>
            <select
              id="profile-university"
              value={university}
              onChange={(e) => {
                const v = e.target.value;
                setUniversity(v);
                if (v !== UNIVERSITY_OTHER) setUniversityOther("");
              }}
              className="w-full border border-rule rounded px-3 py-2 text-graphite focus:ring-1 focus:ring-ink focus:border-ink"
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
                id="profile-university-other"
                type="text"
                value={universityOther}
                onChange={(e) => setUniversityOther(e.target.value)}
                placeholder="大学名を入力"
                className="w-full mt-2"
              />
            )}
          </div>
          <div>
            <label htmlFor="profile-faculty" className="block text-graphite font-bold text-sm mb-2">
              学部・学科
            </label>
            <Input
              id="profile-faculty"
              type="text"
              value={faculty}
              onChange={(e) => setFaculty(e.target.value)}
              placeholder="例: 文学部 心理学科"
              className="w-full"
            />
          </div>
          <div>
            <label htmlFor="profile-enrollment-year" className="block text-graphite font-bold text-sm mb-2">
              入学年度
            </label>
            <select
              id="profile-enrollment-year"
              value={admissionYear}
              onChange={(e) => setAdmissionYear(e.target.value)}
              className="w-full border border-rule rounded px-3 py-2 text-graphite focus:ring-1 focus:ring-ink focus:border-ink"
            >
              {ADMISSION_YEAR_OPTIONS.map((opt) => (
                <option key={opt.value || "blank"} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="profile-graduation-year" className="block text-graphite font-bold text-sm mb-2">
              卒業予定年度
            </label>
            <select
              id="profile-graduation-year"
              value={graduationYear}
              onChange={(e) => setGraduationYear(e.target.value)}
              className="w-full border border-rule rounded px-3 py-2 text-graphite focus:ring-1 focus:ring-ink focus:border-ink"
            >
              {GRADUATION_YEAR_OPTIONS.map((opt) => (
                <option key={opt.value || "blank"} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <Button type="submit" variant="primary" className="mt-6 w-full" disabled={isProfileSaving}>
          {isProfileSaving ? "保存中..." : "保存する"}
        </Button>
      </form>
    </main>
  );
}
```

- [ ] **Step 2: 型チェックとテストを実行する**

Run: `npx tsc --noEmit`
Expected: エラーなし

Run: `npm test`
Expected: 既存の全テストが通過する

- [ ] **Step 3: コミット**

```bash
git add app/mypage/profile/page.tsx
git commit -m "feat(mypage): /mypage/profile（プロフィール編集）ページを新設"
```

---

### Task 4: `/mypage/saved`（保存した情報ページ）を新設する

**Files:**
- Create: `app/mypage/saved/page.tsx`

**Interfaces:**
- Consumes: `@/lib/supabase`の`supabase`、`@/lib/supabase-rows`の`asRow`、`@/components/SearchOrgCard`のデフォルトexport、`@/hooks/useSavedOrganizations`の`useSavedOrganizations`
- Produces: なし

現行`app/mypage/page.tsx`の以下を**そのまま移設**する：
- 型: `SavedOrgRow`（86〜98行目）、`SavedEventWithDetails`（100〜108行目）
- 状態: `userId`（軽量な認証チェックのみ、Task 3と同じ`useEffect`は使わず下記の簡易版を使う）、`savedEvents`・`savedEventsLoading`・`savedOrgs`・`savedOrgsLoading`
- `useSavedOrganizations`フックの`toggle`（`toggleSavedOrg`という別名で使用）
- 保存イベント取得の`useEffect`（322〜365行目）：そのまま移設
- 保存団体取得の`useEffect`（367〜414行目）：そのまま移設
- `formatEventDate`ヘルパー（735〜744行目）：そのまま移設
- JSX：946〜1048行目の「保存した情報」`<section>`の中身

このページの認証チェックは、Task 3のような完全なプロフィール取得は不要なため、`/mypage/messages`（`app/mypage/messages/page.tsx`の18〜24行目）と同じ軽量パターン（`supabase.auth.getUser()`で`userId`だけ取る）を使う。

- [ ] **Step 1: `app/mypage/saved/page.tsx`を作成する**

```tsx
"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { Bookmark, CalendarDays, CalendarCheck, Clock, MapPin, Video, ChevronRight } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { asRow } from "@/lib/supabase-rows";
import SearchOrgCard from "@/components/SearchOrgCard";
import { useSavedOrganizations } from "@/hooks/useSavedOrganizations";

type SavedOrgRow = {
  id: string;
  name: string | null;
  university: string | null;
  category: string | null;
  description: string | null;
  logo_url: string | null;
  member_count: string | null;
  activity_frequency: string | null;
  is_intercollege: boolean | null;
  target_grades: string | null;
  selection_process: string | null;
};

type SavedEventWithDetails = {
  id: string;
  title: string | null;
  event_date: string;
  location: string | null;
  description: string | null;
  organization_id: string;
  organizations: { name: string | null } | null;
};

export default function MypageSavedPage() {
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [savedEvents, setSavedEvents] = useState<SavedEventWithDetails[]>([]);
  const [savedEventsLoading, setSavedEventsLoading] = useState(false);
  const [savedOrgs, setSavedOrgs] = useState<SavedOrgRow[]>([]);
  const [savedOrgsLoading, setSavedOrgsLoading] = useState(false);
  const { toggle: toggleSavedOrg } = useSavedOrganizations();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (cancelled) return;
      setUserId(user?.id ?? null);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!userId) {
      setSavedEvents([]);
      return;
    }
    let cancelled = false;
    setSavedEventsLoading(true);
    (async () => {
      const { data, error } = await supabase
        .from("saved_events")
        .select(
          `
          event_id,
          events (
            id,
            title,
            event_date,
            location,
            description,
            organization_id,
            organizations ( name )
          )
        `
        )
        .eq("user_id", userId);
      if (cancelled) return;
      if (error) {
        console.error("saved_events fetch error:", error);
        setSavedEvents([]);
        setSavedEventsLoading(false);
        return;
      }
      const list: SavedEventWithDetails[] = [];
      for (const row of data ?? []) {
        const ev = asRow<{ events: SavedEventWithDetails | null }>(row).events;
        if (ev && typeof ev === "object" && ev.id) list.push(ev);
      }
      setSavedEvents(list);
      setSavedEventsLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => {
    if (!userId) {
      setSavedOrgs([]);
      return;
    }
    let cancelled = false;
    setSavedOrgsLoading(true);
    (async () => {
      const { data, error } = await supabase
        .from("saved_organizations")
        .select(
          `
          organization_id,
          organizations (
            id,
            name,
            university,
            category,
            description,
            logo_url,
            member_count,
            activity_frequency,
            is_intercollege,
            target_grades,
            selection_process
          )
        `
        )
        .eq("user_id", userId);
      if (cancelled) return;
      if (error) {
        console.error("saved_organizations fetch error:", error);
        setSavedOrgs([]);
        setSavedOrgsLoading(false);
        return;
      }
      const list: SavedOrgRow[] = [];
      for (const row of data ?? []) {
        const o = asRow<{ organizations: SavedOrgRow | null }>(row).organizations;
        if (o && typeof o === "object" && o.id) list.push(o);
      }
      setSavedOrgs(list);
      setSavedOrgsLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const formatEventDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleDateString("ja-JP", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  if (loading) {
    return (
      <main className="max-w-7xl mx-auto px-4 py-8 md:py-12">
        <p className="text-graphite/70 text-sm">読み込み中...</p>
      </main>
    );
  }

  if (!userId) {
    return (
      <main className="max-w-7xl mx-auto px-4 py-8 md:py-12">
        <p className="text-graphite text-sm">ログインが必要です。</p>
      </main>
    );
  }

  return (
    <main className="max-w-7xl mx-auto px-4 py-8 md:py-12">
      <h1 className="text-ink text-2xl font-bold font-mincho mb-8">保存した情報</h1>
      <div className="grid gap-6 sm:grid-cols-1">
        <div className="bg-paper border border-rule rounded-lg p-6 shadow-sm">
          <h3 className="text-graphite font-bold text-base mb-3 flex items-center gap-2">
            <Bookmark className="w-[22px] h-[22px] text-ink" aria-hidden="true" />
            お気に入り団体
          </h3>
          {savedOrgsLoading ? (
            <div className="flex flex-col items-center justify-center py-10 px-4 rounded-lg bg-mist/80 border border-dashed border-rule">
              <p className="text-graphite/70 text-sm">読み込み中...</p>
            </div>
          ) : savedOrgs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 px-4 rounded-lg bg-mist/80 border border-dashed border-rule">
              <Bookmark className="w-9 h-9 text-graphite/40 mb-2" aria-hidden="true" />
              <p className="text-graphite/70 text-sm text-center">※お気に入り登録した団体はまだありません</p>
              <p className="text-graphite/70 text-xs mt-1">団体詳細ページからお気に入り登録できます</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {savedOrgs.map((org) => (
                <SearchOrgCard
                  key={org.id}
                  id={org.id}
                  name={org.name ?? "（団体名なし）"}
                  university={org.university}
                  category={org.category}
                  description={org.description}
                  logoUrl={org.logo_url}
                  memberCount={org.member_count}
                  activityFrequency={org.activity_frequency}
                  isIntercollege={org.is_intercollege}
                  targetGrades={org.target_grades}
                  selectionProcess={org.selection_process}
                  isFavorite={true}
                  onFavoriteClick={() => {
                    toggleSavedOrg(org.id);
                    setSavedOrgs((prev) => prev.filter((o) => o.id !== org.id));
                  }}
                />
              ))}
            </div>
          )}
        </div>
        <div className="bg-paper border border-rule rounded-lg p-6 shadow-sm">
          <h3 className="text-graphite font-bold text-base mb-3 flex items-center gap-2">
            <CalendarDays className="w-[22px] h-[22px] text-ink" aria-hidden="true" />
            保存したイベント
          </h3>
          {savedEventsLoading ? (
            <div className="flex flex-col items-center justify-center py-10 px-4 rounded-lg bg-mist/80 border border-dashed border-rule">
              <p className="text-graphite/70 text-sm">読み込み中...</p>
            </div>
          ) : savedEvents.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 px-4 rounded-lg bg-mist/80 border border-dashed border-rule">
              <CalendarCheck className="w-9 h-9 text-graphite/40 mb-2" aria-hidden="true" />
              <p className="text-graphite/70 text-sm text-center">※保存したイベントはまだありません</p>
              <p className="text-graphite/70 text-xs mt-1">イベント一覧から保存できます</p>
            </div>
          ) : (
            <ul className="space-y-4">
              {savedEvents.map((ev) => (
                <li key={ev.id}>
                  <Link
                    href={`/events/${ev.id}`}
                    className="block bg-mist/50 border border-rule rounded-lg p-5 hover:border-ink/30 hover:bg-mist transition-colors"
                  >
                    <span className="text-xs font-bold text-graphite/70 uppercase tracking-wider">
                      {ev.organizations?.name ?? "団体"}
                    </span>
                    <h4 className="text-ink font-bold text-base mt-1">{ev.title ?? "（タイトルなし）"}</h4>
                    <div className="flex flex-wrap items-center gap-3 text-sm text-graphite mt-2">
                      <span className="flex items-center gap-1">
                        <Clock className="w-[18px] h-[18px]" aria-hidden="true" />
                        {formatEventDate(ev.event_date)}
                      </span>
                      {ev.location && (
                        <span className="flex items-center gap-1">
                          {ev.location.startsWith("http") ? (
                            <Video className="w-[18px] h-[18px]" aria-hidden="true" />
                          ) : (
                            <MapPin className="w-[18px] h-[18px]" aria-hidden="true" />
                          )}
                          {ev.location.length > 50 ? ev.location.slice(0, 50) + "…" : ev.location}
                        </span>
                      )}
                    </div>
                    {ev.description && (
                      <p className="text-graphite text-sm line-clamp-2 mt-2">{ev.description}</p>
                    )}
                    <span className="mt-2 inline-flex items-center gap-1 text-ink text-sm font-bold">
                      団体詳細を見る
                      <ChevronRight className="w-4 h-4" aria-hidden="true" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </main>
  );
}
```

- [ ] **Step 2: 型チェックとテストを実行する**

Run: `npx tsc --noEmit`
Expected: エラーなし

Run: `npm test`
Expected: 既存の全テストが通過する

- [ ] **Step 3: コミット**

```bash
git add app/mypage/saved/page.tsx
git commit -m "feat(mypage): /mypage/saved（保存した情報）ページを新設"
```

---

### Task 5: `/mypage/applications`（応募・所属団体ページ）を新設する

**Files:**
- Create: `app/mypage/applications/page.tsx`

**Interfaces:**
- Consumes: `@/lib/supabase`の`supabase`、`@/lib/supabase-rows`の`asRows`、`@/components/ui`の`Input`・`Button`、`@/lib/types/application`の`ApplicationWithOrg`、`@/components/ChatRoom`のデフォルトexport、`sonner`の`toast`
- Produces: なし

現行`app/mypage/page.tsx`の以下を**そのまま移設**する：
- 型: `OrgRow`（79〜84行目）
- 状態: `userId`（軽量チェック）、`searchKeyword`・`searchResults`・`isSearching`・`hasSearched`、`entryApplications`・`entryApplicationsLoading`、`messageModalApp`、`unreadApplicationIds`、`adminRequestModalOpen`・`adminRequestMode`・`adminTargetOrg`・`adminSnsType`・`adminProofLink`・`adminMessage`・`newOrgName`・`newOrgUniversity`・`adminSubmitting`・`pendingAdminOrgIds`
- ハンドラ: `handleMarkedAsRead`（150〜156行目）、`closeMessageModal`（158〜160行目）、`openMessageModal`（162〜164行目）、`runSearch`（593〜641行目）、`openAdminRequestExisting`（643〜652行目）、`openAdminRequestNew`（654〜663行目）、`closeAdminRequestModal`（665〜668行目）、`handleAdminRequestSubmit`（670〜733行目）：すべてそのまま移設
- 応募一覧取得の`useEffect`（416〜484行目）：そのまま移設
- JSX：1050〜1113行目（「自分の所属団体を探す」）、1115〜1202行目（「現在エントリー中の団体」）、1204〜1246行目（メッセージモーダル）、1248〜1393行目（管理者権限申請モーダル）

**注記（実装者向け）**: 元のコードは、管理者申請の成功後に`loadManagedMemberships()`を呼んでダッシュボード側の表示を更新していた（727行目）。ダッシュボードは別ルート（`/mypage`）に分離されたため、この呼び出しはこのページ内では何も表示に反映されない死んだ呼び出しになる。**このページには`loadManagedMemberships`・`managedMemberships`を持ち込まず、`handleAdminRequestSubmit`内の`void loadManagedMemberships();`の行は削除する。**

- [ ] **Step 1: `app/mypage/applications/page.tsx`を作成する**

```tsx
"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ChevronRight, Plus, Mail, Users, ClipboardList, MessageCircle, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { asRows } from "@/lib/supabase-rows";
import { Input, Button } from "@/components/ui";
import type { ApplicationWithOrg } from "@/lib/types/application";
import ChatRoom from "@/components/ChatRoom";

type OrgRow = {
  id: string;
  name: string | null;
  university: string | null;
  category: string | null;
};

export default function MypageApplicationsPage() {
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchKeyword, setSearchKeyword] = useState("");
  const [searchResults, setSearchResults] = useState<OrgRow[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [entryApplications, setEntryApplications] = useState<ApplicationWithOrg[]>([]);
  const [entryApplicationsLoading, setEntryApplicationsLoading] = useState(false);
  const [messageModalApp, setMessageModalApp] = useState<ApplicationWithOrg | null>(null);
  const [unreadApplicationIds, setUnreadApplicationIds] = useState<Set<string>>(new Set());
  const [adminRequestModalOpen, setAdminRequestModalOpen] = useState(false);
  const [adminRequestMode, setAdminRequestMode] = useState<"existing" | "new">("existing");
  const [adminTargetOrg, setAdminTargetOrg] = useState<OrgRow | null>(null);
  const [adminSnsType, setAdminSnsType] = useState<string>("X (旧Twitter)");
  const [adminProofLink, setAdminProofLink] = useState("");
  const [adminMessage, setAdminMessage] = useState("");
  const [newOrgName, setNewOrgName] = useState("");
  const [newOrgUniversity, setNewOrgUniversity] = useState("");
  const [adminSubmitting, setAdminSubmitting] = useState(false);
  const [pendingAdminOrgIds, setPendingAdminOrgIds] = useState<Set<string>>(new Set());

  const handleMarkedAsRead = useCallback((applicationId: string) => {
    setUnreadApplicationIds((prev) => {
      const n = new Set(prev);
      n.delete(applicationId);
      return n;
    });
  }, []);

  const closeMessageModal = useCallback(() => {
    setMessageModalApp(null);
  }, []);

  const openMessageModal = useCallback((app: ApplicationWithOrg) => {
    setMessageModalApp(app);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (cancelled) return;
      setUserId(user?.id ?? null);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!userId) {
      setEntryApplications([]);
      return;
    }
    let cancelled = false;
    setEntryApplicationsLoading(true);
    (async () => {
      const { data, error } = await supabase
        .from("applications")
        .select(
          `
          id,
          user_id,
          organization_id,
          status,
          current_step,
          applicant_message,
          created_at,
          organizations (
            id,
            name,
            university,
            category,
            logo_url
          )
        `
        )
        .eq("user_id", userId)
        .neq("is_chat_only", true)
        .order("created_at", { ascending: false });
      if (cancelled) return;
      if (error) {
        console.error("applications fetch error:", error);
        setEntryApplications([]);
        setEntryApplicationsLoading(false);
        return;
      }
      const list: ApplicationWithOrg[] = asRows<ApplicationWithOrg>(data).map((row) => ({
        id: row.id,
        user_id: row.user_id,
        organization_id: row.organization_id,
        status: row.status,
        current_step: row.current_step ?? "",
        applicant_message: row.applicant_message,
        created_at: row.created_at,
        organizations: row.organizations ?? null,
      }));
      setEntryApplications(list);
      setEntryApplicationsLoading(false);

      const appIds = list.map((a) => a.id);
      if (appIds.length > 0) {
        const { data: unreadRows } = await supabase
          .from("application_messages")
          .select("application_id")
          .in("application_id", appIds)
          .eq("is_from_club", true)
          .is("read_at", null);
        const ids = [...new Set((unreadRows ?? []).map((r: { application_id: string }) => r.application_id))];
        setUnreadApplicationIds(new Set(ids));
      } else {
        setUnreadApplicationIds(new Set());
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const runSearch = useCallback(async () => {
    const keyword = searchKeyword.trim();
    if (!keyword) {
      setSearchResults([]);
      setPendingAdminOrgIds(new Set());
      setHasSearched(true);
      return;
    }
    setIsSearching(true);
    setHasSearched(true);
    try {
      const { data: rows, error } = await supabase
        .from("organizations")
        .select("id, name, university, category")
        .ilike("name", `%${keyword}%`)
        .limit(20);
      if (error) throw error;
      const list = (rows as OrgRow[]) ?? [];
      setSearchResults(list);

      if (userId) {
        const orgIds = list.map((o) => o.id);
        if (orgIds.length === 0) {
          setPendingAdminOrgIds(new Set());
        } else {
          try {
            const { data: pendingRows } = await supabase
              .from("organization_admin_requests")
              .select("organization_id,status")
              .eq("user_id", userId)
              .eq("status", "pending")
              .in("organization_id", orgIds);
            const ids = [...new Set((pendingRows ?? []).map((r: { organization_id: string | null }) => r.organization_id).filter(Boolean))] as string[];
            setPendingAdminOrgIds(new Set(ids));
          } catch {
            setPendingAdminOrgIds(new Set());
          }
        }
      } else {
        setPendingAdminOrgIds(new Set());
      }
    } catch {
      setSearchResults([]);
      setPendingAdminOrgIds(new Set());
    } finally {
      setIsSearching(false);
    }
  }, [searchKeyword, userId]);

  const openAdminRequestExisting = (org: OrgRow) => {
    setAdminRequestMode("existing");
    setAdminTargetOrg(org);
    setAdminSnsType("X (旧Twitter)");
    setAdminProofLink("");
    setAdminMessage("");
    setNewOrgName("");
    setNewOrgUniversity("");
    setAdminRequestModalOpen(true);
  };

  const openAdminRequestNew = () => {
    setAdminRequestMode("new");
    setAdminTargetOrg(null);
    setAdminSnsType("X (旧Twitter)");
    setAdminProofLink("");
    setAdminMessage("");
    setNewOrgName(searchKeyword.trim());
    setNewOrgUniversity("");
    setAdminRequestModalOpen(true);
  };

  const closeAdminRequestModal = () => {
    if (adminSubmitting) return;
    setAdminRequestModalOpen(false);
  };

  const handleAdminRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId) {
      toast.error("ログインしてください");
      return;
    }
    if (adminSubmitting) return;

    setAdminSubmitting(true);
    try {
      if (adminRequestMode === "existing") {
        if (!adminTargetOrg) return;
        if (!adminProofLink.trim()) {
          toast.error("本人確認リンクを入力してください");
          return;
        }
        const { error } = await supabase.from("organization_admin_requests").insert({
          organization_id: adminTargetOrg.id,
          sns_type: adminSnsType,
          proof_link: adminProofLink.trim(),
          message: adminMessage.trim() || null,
          user_id: userId,
        });
        if (error) throw error;
      } else {
        if (!newOrgName.trim()) {
          toast.error("団体名を入力してください");
          return;
        }
        if (!newOrgUniversity.trim()) {
          toast.error("主な活動大学を入力してください");
          return;
        }
        if (!adminProofLink.trim()) {
          toast.error("本人確認リンクを入力してください");
          return;
        }
        const { error } = await supabase.from("organization_admin_requests").insert({
          organization_id: null,
          new_org_name: newOrgName.trim(),
          new_org_university: newOrgUniversity.trim(),
          sns_type: adminSnsType,
          proof_link: adminProofLink.trim(),
          message: adminMessage.trim() || null,
          user_id: userId,
        });
        if (error) throw error;
      }

      setAdminRequestModalOpen(false);
      setAdminTargetOrg(null);
      setAdminProofLink("");
      setAdminMessage("");
      setAdminSnsType("X (旧Twitter)");
      setNewOrgName("");
      setNewOrgUniversity("");
      toast.success("運営に申請を送信しました。審査完了までお待ちください。");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "申請に失敗しました");
    } finally {
      setAdminSubmitting(false);
    }
  };

  if (loading) {
    return (
      <main className="max-w-7xl mx-auto px-4 py-8 md:py-12">
        <p className="text-graphite/70 text-sm">読み込み中...</p>
      </main>
    );
  }

  if (!userId) {
    return (
      <main className="max-w-7xl mx-auto px-4 py-8 md:py-12">
        <p className="text-graphite text-sm">ログインが必要です。</p>
      </main>
    );
  }

  return (
    <main className="max-w-7xl mx-auto px-4 py-8 md:py-12">
      <h1 className="text-ink text-2xl font-bold font-mincho mb-8">応募・所属団体</h1>

      <section className="mb-10">
        <h2 className="text-ink text-lg font-bold font-mincho mb-4">自分の所属団体を探す（団体名で検索）</h2>
        <div className="flex gap-2 mb-4">
          <Input
            type="text"
            value={searchKeyword}
            onChange={(e) => setSearchKeyword(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), runSearch())}
            placeholder="団体名で検索"
            className="flex-1"
          />
          <Button type="button" variant="primary" onClick={runSearch} className="shrink-0">
            検索
          </Button>
        </div>
        {isSearching ? (
          <p className="text-graphite/70 text-sm py-6 text-center">検索中...</p>
        ) : hasSearched ? (
          searchResults.length === 0 ? (
            <div className="text-graphite/70 text-sm py-6 text-center bg-paper border border-rule rounded p-6">
              <p>該当する団体が見つかりませんでした</p>
              <button
                type="button"
                onClick={openAdminRequestNew}
                className="mt-4 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-ink text-paper hover:bg-ink/90 transition-colors font-medium text-sm"
              >
                <Plus className="w-[18px] h-[18px]" aria-hidden="true" />
                新規団体として登録申請する
              </button>
            </div>
          ) : (
            <ul className="space-y-4">
              {searchResults.map((org) => (
                <li
                  key={org.id}
                  className="bg-paper border border-rule rounded p-5 shadow-sm hover:border-ink/30 transition-colors"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-ink font-bold text-base truncate">{org.name || "（団体名なし）"}</p>
                      <p className="text-graphite/70 text-sm mt-1">{org.university || "—"}</p>
                      {org.category && (
                        <span className="inline-block mt-2 text-xs font-medium text-graphite bg-mist px-2 py-0.5 rounded">
                          {org.category}
                        </span>
                      )}
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => openAdminRequestExisting(org)}
                      disabled={pendingAdminOrgIds.has(org.id)}
                      className="shrink-0 w-full sm:w-auto"
                    >
                      {pendingAdminOrgIds.has(org.id) ? "申請審査中" : "この団体の管理者になる（申請）"}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )
        ) : null}
      </section>

      <section className="mb-10">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="text-ink text-lg font-bold font-mincho">現在エントリー中の団体</h2>
          {entryApplications.length > 0 && (
            <Link
              href="/mypage/messages"
              className="inline-flex items-center gap-1.5 text-ink hover:underline font-medium text-sm"
            >
              <Mail className="w-5 h-5" aria-hidden="true" />
              すべてのメッセージを見る
            </Link>
          )}
        </div>
        <div className="bg-paper border border-rule rounded-lg p-6 shadow-sm">
          {entryApplicationsLoading ? (
            <div className="flex flex-col items-center justify-center py-10 px-4 rounded-lg bg-mist/80 border border-dashed border-rule">
              <p className="text-graphite/70 text-sm">読み込み中...</p>
            </div>
          ) : entryApplications.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 px-4 rounded-lg bg-mist/80 border border-dashed border-rule">
              <ClipboardList className="w-9 h-9 text-graphite/40 mb-2" aria-hidden="true" />
              <p className="text-graphite/70 text-sm text-center">エントリー中の団体はまだありません</p>
              <p className="text-graphite/70 text-xs mt-1">団体詳細ページからエントリーできます</p>
            </div>
          ) : (
            <ul className="space-y-4">
              {entryApplications.map((app) => (
                <li key={app.id}>
                  <div className="bg-mist/50 border border-rule rounded-lg p-5 hover:border-ink/30 transition-colors">
                    <Link
                      href={`/organizations/${app.organization_id}`}
                      className="block hover:bg-mist -m-5 p-5 rounded-lg transition-colors relative"
                    >
                      {unreadApplicationIds.has(app.id) && (
                        <span className="absolute top-4 right-4 flex h-2.5 w-2.5 shrink-0" title="未読メッセージあり">
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ink opacity-75" />
                          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-ink" />
                        </span>
                      )}
                      <div className="flex gap-4">
                        {app.organizations?.logo_url ? (
                          <img
                            src={app.organizations.logo_url}
                            alt=""
                            className="w-14 h-14 rounded-full object-cover border border-rule flex-shrink-0"
                          />
                        ) : (
                          <div className="w-14 h-14 rounded-full bg-rule border border-rule flex items-center justify-center flex-shrink-0 text-graphite/70">
                            <Users className="w-6 h-6" aria-hidden="true" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <h4 className="text-ink font-bold text-base">
                            {app.organizations?.name ?? "（団体名なし）"}
                          </h4>
                          {(app.organizations?.university ?? app.organizations?.category) && (
                            <p className="text-graphite/70 text-sm mt-1">
                              {[app.organizations?.university, app.organizations?.category].filter(Boolean).join(" · ")}
                            </p>
                          )}
                          <div className="mt-3 inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-mist border border-rule">
                            <span className="text-xs font-medium text-ink">現在の選考ステータス：</span>
                            <span className="text-sm font-bold text-ink">{app.current_step || "—"}</span>
                          </div>
                        </div>
                        <ChevronRight className="self-center w-5 h-5 text-graphite/70 shrink-0" aria-hidden="true" />
                      </div>
                    </Link>
                    <div className="mt-3 pt-3 border-t border-rule flex justify-end">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => openMessageModal(app)}
                        className="inline-flex items-center gap-1.5"
                      >
                        <MessageCircle className="w-[18px] h-[18px]" aria-hidden="true" />
                        メッセージを確認する
                      </Button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {messageModalApp && (
        <>
          <div
            role="presentation"
            aria-hidden
            className="fixed inset-0 z-[200] bg-black/50"
            onClick={closeMessageModal}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="message-modal-title"
            className="fixed left-1/2 top-1/2 z-[210] w-[min(480px,92vw)] max-h-[85vh] -translate-x-1/2 -translate-y-1/2 bg-paper border border-rule rounded-xl shadow-xl overflow-hidden flex flex-col"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-rule">
              <h3 id="message-modal-title" className="text-lg font-bold text-graphite">
                {messageModalApp.organizations?.name ?? "団体"} とのメッセージ
              </h3>
              <button
                type="button"
                aria-label="閉じる"
                onClick={closeMessageModal}
                className="p-2 rounded-lg text-graphite/70 hover:bg-mist transition-colors"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <div className="px-6 py-4 flex-1 min-h-0 flex flex-col min-h-[320px]">
              {messageModalApp?.id && userId ? (
                <ChatRoom
                  applicationId={messageModalApp.id}
                  userId={userId}
                  viewerIsClub={false}
                  onMarkedAsRead={handleMarkedAsRead}
                  placeholder="メッセージを入力..."
                  fillHeight={false}
                />
              ) : null}
            </div>
          </div>
        </>
      )}

      {adminRequestModalOpen && (
        <>
          <div
            role="presentation"
            aria-hidden
            className="fixed inset-0 z-[200] bg-black/50"
            onClick={closeAdminRequestModal}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-request-title"
            className="fixed left-1/2 top-1/2 z-[210] w-[min(520px,92vw)] max-h-[85vh] -translate-x-1/2 -translate-y-1/2 bg-paper border border-rule rounded-xl shadow-xl overflow-hidden flex flex-col"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-rule">
              <h3 id="admin-request-title" className="text-lg font-bold text-graphite">
                管理者権限の申請
              </h3>
              <button
                type="button"
                aria-label="閉じる"
                onClick={closeAdminRequestModal}
                disabled={adminSubmitting}
                className="p-2 rounded-lg text-graphite/70 hover:bg-mist transition-colors disabled:opacity-50"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleAdminRequestSubmit} className="px-6 py-4 flex-1 min-h-0 overflow-y-auto">
              <div className="space-y-4">
                {adminRequestMode === "existing" ? (
                  <div>
                    <label className="block text-graphite font-bold text-sm mb-2">対象団体名</label>
                    <Input
                      value={adminTargetOrg?.name ?? ""}
                      readOnly
                      disabled
                      className="w-full bg-mist cursor-not-allowed"
                    />
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="block text-graphite font-bold text-sm mb-2">
                        団体名 <span className="text-ink">*</span>
                      </label>
                      <Input
                        value={newOrgName}
                        onChange={(e) => setNewOrgName(e.target.value)}
                        placeholder="団体名"
                        disabled={adminSubmitting}
                        className="w-full"
                      />
                    </div>
                    <div>
                      <label className="block text-graphite font-bold text-sm mb-2">
                        主な活動大学 <span className="text-ink">*</span>
                      </label>
                      <Input
                        value={newOrgUniversity}
                        onChange={(e) => setNewOrgUniversity(e.target.value)}
                        placeholder="例: 東京大学"
                        disabled={adminSubmitting}
                        className="w-full"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-graphite font-bold text-sm mb-2">
                    SNS・リンクの種類
                    <span className="text-ink"> *</span>
                  </label>
                  <select
                    value={adminSnsType}
                    onChange={(e) => setAdminSnsType(e.target.value)}
                    disabled={adminSubmitting}
                    className="w-full border border-rule rounded px-3 py-2 text-graphite focus:ring-1 focus:ring-ink focus:border-ink"
                  >
                    <option value="X (旧Twitter)">X (旧Twitter)</option>
                    <option value="Instagram">Instagram</option>
                    <option value="団体公式Webサイト">団体公式Webサイト</option>
                    <option value="その他">その他</option>
                  </select>
                </div>

                <div>
                  <label className="block text-graphite font-bold text-sm mb-2">
                    本人確認リンク <span className="text-ink">*</span>
                  </label>
                  <Input
                    value={adminProofLink}
                    onChange={(e) => setAdminProofLink(e.target.value)}
                    placeholder="公式SNSのURL等を入力してください"
                    disabled={adminSubmitting}
                    className="w-full"
                  />
                  <p className="text-graphite/70 text-xs mt-2">
                    ※審査のため、ご入力いただいたSNSアカウントのDMやメールアドレス宛に、運営から本人確認のご連絡を差し上げる場合がございます。必ず団体公式、もしくは代表者様のアカウントURLをご指定ください。
                  </p>
                </div>

                <div>
                  <label className="block text-graphite font-bold text-sm mb-2">運営へのメッセージ</label>
                  <textarea
                    value={adminMessage}
                    onChange={(e) => setAdminMessage(e.target.value)}
                    placeholder="私が代表の〇〇です"
                    rows={4}
                    disabled={adminSubmitting}
                    className="w-full border border-rule rounded-lg px-3 py-2 text-sm bg-paper text-graphite focus:ring-1 focus:ring-ink resize-y"
                  />
                </div>
              </div>

              <div className="mt-6 flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1"
                  onClick={closeAdminRequestModal}
                  disabled={adminSubmitting}
                >
                  キャンセル
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  className="flex-1"
                  disabled={
                    adminSubmitting ||
                    (adminRequestMode === "existing"
                      ? !adminTargetOrg?.id || !adminProofLink.trim()
                      : !newOrgName.trim() || !newOrgUniversity.trim() || !adminProofLink.trim())
                  }
                >
                  {adminSubmitting ? "送信中..." : "送信する"}
                </Button>
              </div>
            </form>
          </div>
        </>
      )}
    </main>
  );
}
```

- [ ] **Step 2: 型チェックとテストを実行する**

Run: `npx tsc --noEmit`
Expected: エラーなし

Run: `npm test`
Expected: 既存の全テストが通過する

- [ ] **Step 3: コミット**

```bash
git add app/mypage/applications/page.tsx
git commit -m "feat(mypage): /mypage/applications（応募・所属団体）ページを新設"
```

---

### Task 6: `/mypage`（ダッシュボード）を書き換える

**Files:**
- Modify: `app/mypage/page.tsx`（1399行の既存ファイルを全面的に置き換える）

**Interfaces:**
- Consumes: `@/lib/supabase`の`supabase`、`@/lib/organizationMembers`の`fetchMyOrganizationMemberships`・`OrganizationMembership`
- Produces: なし

現行`app/mypage/page.tsx`から**そのまま移設**するもの：
- 型: `UserRow`（72〜77行目、`name`の取得に使う）
- 状態: `managedMemberships`
- `loadManagedMemberships`（288〜298行目）とそれを呼ぶ2つの`useEffect`（300〜320行目：初回＋フォーカス復帰時の再取得）：そのまま移設
- JSX：749〜765行目（h1＋管理団体ダッシュボードへのショートカット）

新規に実装するもの（このタスクの中心）：
- 認証チェック＋表示名取得は、Task 3の完全なプロフィール取得とは別に、**軽量版**を新規実装する（`users.name`の取得と`profiles.display_name`のみ。019拡張列は不要なため、Task 3にあったフォールバック分岐は無い）。
- サマリーカード用に、以下の3つの件数を取得する新規`useEffect`を実装する：応募中の団体数・保存した情報の件数（お気に入り団体＋保存イベントの合算）・未読メッセージ数。

- [ ] **Step 1: `app/mypage/page.tsx`を全面的に書き換える**

既存の1399行を、以下の内容で完全に置き換える：

```tsx
"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import {
  LayoutDashboard,
  Pencil,
  ClipboardList,
  Bookmark,
  Mail,
  ChevronRight,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import {
  fetchMyOrganizationMemberships,
  type OrganizationMembership,
} from "@/lib/organizationMembers";

type UserRow = {
  id: string;
  name: string | null;
  email: string | null;
  role: string | null;
};

type SummaryCounts = {
  applications: number;
  saved: number;
  unreadMessages: number;
};

export default function MypageDashboardPage() {
  const [userId, setUserId] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [userName, setUserName] = useState<string | null>(null);
  const [profileDisplayName, setProfileDisplayName] = useState("");
  const [userEmail, setUserEmail] = useState<string>("");
  const [managedMemberships, setManagedMemberships] = useState<OrganizationMembership[]>([]);
  const [summary, setSummary] = useState<SummaryCounts>({ applications: 0, saved: 0, unreadMessages: 0 });
  const [summaryLoading, setSummaryLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: { user: authUser }, error: authError } = await supabase.auth.getUser();
      if (cancelled) return;
      if (authError || !authUser) {
        setAuthChecked(true);
        setIsLoading(false);
        return;
      }
      setUserId(authUser.id);
      setAuthChecked(true);

      const authEmail =
        authUser.email?.trim() ||
        (typeof authUser.new_email === "string" ? authUser.new_email.trim() : "") ||
        "";
      setUserEmail(authEmail);

      const metaName =
        (authUser.user_metadata?.full_name as string | undefined)?.trim() ||
        (authUser.user_metadata?.name as string | undefined)?.trim() ||
        "";

      try {
        const { data: userRows, error: userError } = await supabase
          .from("users")
          .select("id, name, email, role")
          .eq("id", authUser.id)
          .limit(1);
        if (cancelled) return;
        if (!userError && userRows?.length) {
          const row = userRows[0] as UserRow;
          setUserName(row.name?.trim() || metaName || null);
        } else {
          setUserName(metaName || null);
        }
      } catch {
        if (!cancelled) setUserName(metaName || null);
      }

      const { data: profileRow } = await supabase
        .from("profiles")
        .select("display_name")
        .eq("id", authUser.id)
        .maybeSingle();
      if (cancelled) return;
      setProfileDisplayName((profileRow as { display_name?: string | null } | null)?.display_name ?? "");

      setIsLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const loadManagedMemberships = useCallback(async () => {
    if (!userId) {
      setManagedMemberships([]);
      return;
    }
    const { data, error } = await fetchMyOrganizationMemberships(supabase, userId);
    if (error) {
      console.warn("mypage: organization memberships:", error.message);
    }
    setManagedMemberships(data);
  }, [userId]);

  useEffect(() => {
    void loadManagedMemberships();
  }, [loadManagedMemberships]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible" && userId) {
        void loadManagedMemberships();
      }
    };
    const onFocus = () => {
      if (userId) void loadManagedMemberships();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onFocus);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onFocus);
    };
  }, [userId, loadManagedMemberships]);

  useEffect(() => {
    if (!userId) {
      setSummary({ applications: 0, saved: 0, unreadMessages: 0 });
      return;
    }
    let cancelled = false;
    setSummaryLoading(true);
    (async () => {
      const [
        { count: applicationsCount, error: applicationsError },
        { count: savedOrgsCount, error: savedOrgsError },
        { count: savedEventsCount, error: savedEventsError },
        { data: appIdRows, error: appIdsError },
      ] = await Promise.all([
        supabase
          .from("applications")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId)
          .neq("is_chat_only", true),
        supabase
          .from("saved_organizations")
          .select("organization_id", { count: "exact", head: true })
          .eq("user_id", userId),
        supabase
          .from("saved_events")
          .select("event_id", { count: "exact", head: true })
          .eq("user_id", userId),
        // 未読メッセージ数の対象IDは /mypage/messages が表示する対象と揃える必要があるため、
        // 「応募中の団体数」カードとは異なり is_chat_only を絞り込まない（messages/page.tsx は
        // is_chat_only の有無を問わず全application を対象に未読バッジを出しているため、ここで
        // 絞り込むとチャットのみのスレッドの未読がダッシュボードにだけ反映されなくなる）。
        supabase.from("applications").select("id").eq("user_id", userId),
      ]);
      if (cancelled) return;

      if (applicationsError) console.warn("mypage summary: applications count:", applicationsError.message);
      if (savedOrgsError) console.warn("mypage summary: saved_organizations count:", savedOrgsError.message);
      if (savedEventsError) console.warn("mypage summary: saved_events count:", savedEventsError.message);
      if (appIdsError) console.warn("mypage summary: applications id list:", appIdsError.message);

      const appIds = (appIdRows ?? []).map((r: { id: string }) => r.id);
      let unreadMessages = 0;
      if (appIds.length > 0) {
        const { count: unreadCount, error: unreadError } = await supabase
          .from("application_messages")
          .select("id", { count: "exact", head: true })
          .in("application_id", appIds)
          .eq("is_from_club", true)
          .is("read_at", null);
        if (unreadError) console.warn("mypage summary: unread messages count:", unreadError.message);
        unreadMessages = unreadCount ?? 0;
      }
      if (cancelled) return;

      setSummary({
        applications: applicationsCount ?? 0,
        saved: (savedOrgsCount ?? 0) + (savedEventsCount ?? 0),
        unreadMessages,
      });
      setSummaryLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const displayNameLabel = useMemo(() => {
    const fromUsers = userName?.trim() ?? "";
    const fromProfile = profileDisplayName.trim();
    const fromEmail = userEmail.includes("@") ? userEmail.split("@")[0].trim() : userEmail.trim();
    return fromUsers || fromProfile || fromEmail || "ゲスト";
  }, [userName, profileDisplayName, userEmail]);

  if (isLoading) {
    return (
      <main className="max-w-7xl mx-auto px-4 py-8 md:py-12">
        <p className="text-graphite/70 text-sm">読み込み中...</p>
      </main>
    );
  }

  if (authChecked && !userId) {
    return (
      <main className="max-w-7xl mx-auto px-4 py-8 md:py-12">
        <div className="min-h-[60vh] flex items-center justify-center">
          <div className="w-full max-w-md bg-paper border border-rule rounded-xl shadow-sm p-8 text-center">
            <h2 className="text-ink text-lg font-bold font-mincho mb-3">ログインが必要です</h2>
            <p className="text-graphite text-sm leading-relaxed">
              あなたはまだログインしていません。マイページを利用するにはログインまたは新規登録を行ってください。
            </p>
            <div className="mt-6 flex flex-col gap-3">
              <Link href="/signup" className="inline-flex items-center justify-center w-full bg-ink text-paper px-5 py-2.5 font-bold text-sm hover:bg-ink/90 transition-colors">
                新規登録はこちら
              </Link>
              <Link href="/login" className="inline-flex items-center justify-center w-full border border-rule px-5 py-2.5 font-bold text-sm hover:bg-mist transition-colors">
                ログイン
              </Link>
            </div>
          </div>
        </div>
      </main>
    );
  }

  const summaryCards: Array<{ href: string; label: string; count: number; Icon: typeof ClipboardList }> = [
    { href: "/mypage/applications", label: "応募中の団体", count: summary.applications, Icon: ClipboardList },
    { href: "/mypage/saved", label: "保存した情報", count: summary.saved, Icon: Bookmark },
    { href: "/mypage/messages", label: "未読メッセージ", count: summary.unreadMessages, Icon: Mail },
  ];

  return (
    <main className="max-w-7xl mx-auto px-4 py-8 md:py-12">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
        <h1 className="text-ink text-2xl font-bold font-mincho">マイページ</h1>
        {managedMemberships.length > 0 ? (
          <div className="flex flex-col gap-2 items-stretch sm:items-end shrink-0">
            {managedMemberships.map((m) => (
              <Link
                key={m.membershipId}
                href={`/clubdashboard?orgId=${encodeURIComponent(m.organizationId)}`}
                className="inline-flex items-center justify-center gap-2 bg-ink text-paper px-5 py-2.5 font-bold text-sm hover:bg-ink/90 transition-colors rounded-none border-0"
              >
                <LayoutDashboard className="w-[18px] h-[18px]" aria-hidden="true" />
                {m.organization?.name?.trim() || "団体"}の管理ダッシュボードへ
              </Link>
            ))}
          </div>
        ) : null}
      </div>

      <p className="text-graphite text-base mb-8">
        <span className="font-bold text-ink">{displayNameLabel}</span>
        <span className="text-graphite"> さん、こんにちは</span>
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
        {summaryCards.map(({ href, label, count, Icon }) => (
          <Link
            key={href}
            href={href}
            className="bg-paper border border-rule rounded-lg p-5 shadow-sm hover:border-ink/30 transition-colors flex items-center justify-between"
          >
            <div className="flex items-center gap-3">
              <Icon className="w-6 h-6 text-ink" aria-hidden="true" />
              <div>
                <p className="text-graphite text-xs">{label}</p>
                <p className="text-ink text-2xl font-bold font-numeric tabular-nums">
                  {summaryLoading ? "—" : count}
                </p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-graphite/70 shrink-0" aria-hidden="true" />
          </Link>
        ))}
      </div>

      <Link
        href="/mypage/profile"
        className="inline-flex items-center gap-2 text-sm font-bold text-ink hover:underline"
      >
        <Pencil className="w-4 h-4" aria-hidden="true" />
        プロフィールを編集する
      </Link>
    </main>
  );
}
```

- [ ] **Step 2: 型チェックとテストを実行する**

Run: `npx tsc --noEmit`
Expected: エラーなし

Run: `npm test`
Expected: 既存の全テストが通過する

- [ ] **Step 3: コミット**

```bash
git add app/mypage/page.tsx
git commit -m "feat(mypage): /mypage をダッシュボード（概要）に書き換え"
```

---

### Task 7: 既存の`/mypage/messages`・`/mypage/notifications`を新レイアウトに合わせて調整する

**Files:**
- Modify: `app/mypage/messages/page.tsx`
- Modify: `app/mypage/notifications/page.tsx`

**Interfaces:** なし（データフェッチ・ハンドラのロジックは一切変更しない。外枠マークアップの調整のみ）

`app/mypage/layout.tsx`（Task 2）が`min-h-screen`と`bg-mist`背景を持つようになったため、この2ページが自分自身で持っていた同じ役割の外枠を削除する。ロジック（`useState`・`useEffect`・ハンドラ・Supabaseクエリ）は一切変更しない。

- [ ] **Step 1: `app/mypage/messages/page.tsx`の外枠を調整する**

現状（130〜131行目、および読み込み中／未ログイン時の表示 114〜128行目）:

```tsx
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <p className="text-graphite/70">読み込み中...</p>
      </div>
    );
  }

  if (!userId) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <p className="text-graphite/70">ログインしてください。</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-screen bg-mist">
```

変更後（`min-h-screen`と`bg-mist`を削除し、レイアウトが提供する高さいっぱいに広がるよう`h-full`に置き換える）:

```tsx
  if (loading) {
    return (
      <div className="h-full flex items-center justify-center p-6">
        <p className="text-graphite/70">読み込み中...</p>
      </div>
    );
  }

  if (!userId) {
    return (
      <div className="h-full flex items-center justify-center p-6">
        <p className="text-graphite/70">ログインしてください。</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
```

このファイルの他の行（`<header>`以降、チャットUI本体）は一切変更しない。

- [ ] **Step 2: `app/mypage/notifications/page.tsx`の外枠を調整し、「マイページに戻る」リンクを削除する**

現状（123〜141行目）:

```tsx
  if (!userId) {
    return (
      <div className="p-6 md:p-10">
        <p className="text-graphite">ログインが必要です。</p>
      </div>
    );
  }

  return (
    <div className="bg-mist text-graphite font-body min-h-screen pb-20 md:pb-8">
      <main className="max-w-[640px] mx-auto px-4 py-8 md:py-12">
        <Link
          href="/mypage"
          className="inline-flex items-center gap-1.5 text-sm text-graphite/70 hover:text-ink mb-4"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          マイページに戻る
        </Link>
        <h1 className="text-ink text-2xl font-bold font-mincho mb-8">通知設定</h1>
```

変更後（外枠`<div className="bg-mist ... min-h-screen ...">`を削除して`<main>`をトップレベルにし、サイドバー／モバイルタブが既にナビゲーションを提供するため「マイページに戻る」リンクを削除する）:

```tsx
  if (!userId) {
    return (
      <main className="p-6 md:p-10">
        <p className="text-graphite">ログインが必要です。</p>
      </main>
    );
  }

  return (
    <main className="max-w-[640px] mx-auto px-4 py-8 md:py-12">
      <h1 className="text-ink text-2xl font-bold font-mincho mb-8">通知設定</h1>
```

ファイル末尾の対応する閉じタグ（195〜196行目、元の`</main>\n    </div>`）も、`<main>`1つ分の閉じタグ（`</main>`のみ）に合わせて修正する。

**`Link`・`ArrowLeft`のimportを削除する**：この2つは削除する「マイページに戻る」ブロック（134〜140行目）でのみ使われており（`grep -n "Link" app/mypage/notifications/page.tsx`で確認済み、他に用途は無い）、ブロックを削除すると両方とも未使用importになる。3〜5行目のimport文から`Link`・`ArrowLeft`を削除する。

この2箇所の外枠変更・import削除以外（読み込み中の表示・通知設定のロジック・フォーム本体、`fetchMyOrganizationMemberships`等）は一切変更しない。

- [ ] **Step 3: 型チェックとテストを実行する**

Run: `npx tsc --noEmit`
Expected: エラーなし

Run: `npm test`
Expected: 既存の全テストが通過する

- [ ] **Step 4: コミット**

```bash
git add app/mypage/messages/page.tsx app/mypage/notifications/page.tsx
git commit -m "fix(mypage): messages・notificationsを共通レイアウトに合わせて外枠を調整"
```

---

### Task 8: ブラウザで目視確認する

**Files:** なし（コード変更を伴わない検証タスク）

- [ ] **Step 1: 開発サーバーを起動する**

Run: `netstat -ano | findstr :3000` でPIDが無いことを確認してから `npm run dev`

- [ ] **Step 2: デスクトップ幅（1400px程度）で6ルートすべてを確認する**

`/mypage`・`/mypage/profile`・`/mypage/applications`・`/mypage/saved`・`/mypage/messages`・`/mypage/notifications`のそれぞれについて：
- 左側にサイドバー（`MypageSidebar`）が表示され、現在のページの項目がアクティブ表示（`bg-mist text-ink`）になっていること
- サイドバーの6項目をクリックして、正しいルートへ遷移すること
- ダッシュボード（`/mypage`）：挨拶文・管理団体ショートカット（該当ユーザーがいれば）・3枚のサマリーカードが表示され、件数が0以上の数値で表示されること（エラーで固まらないこと）。サマリーカードをクリックして対応するページに遷移すること
- プロフィール編集（`/mypage/profile`）：既存の値が読み込まれて表示され、保存ボタンで保存できること（実際に1項目変更して保存し、トースト「プロフィールを保存しました」が出ることを確認）
- 応募・所属団体（`/mypage/applications`）：団体名検索・「現在エントリー中の団体」一覧が表示されること（データが無い場合は空状態が正しく表示されること）
- 保存した情報（`/mypage/saved`）：お気に入り団体・保存イベントのセクションが表示されること
- メッセージ・通知設定：既存の見た目・動作が変わっていないこと（チャットUIがサイドバー分の幅を差し引いた領域に正しく収まり、崩れていないこと）

- [ ] **Step 3: モバイル幅（375px程度）で確認する**

- サイドバーが非表示になり、代わりにページ上部に水平スクロール可能なタブバー（`MypageMobileTabs`）が表示されること
- タブを左右にスクロールでき、タップで正しいルートへ遷移すること
- 横スクロール（ページ全体の意図しない横はみ出し）が発生しないこと
- `/mypage/messages`のチャットUIが、モバイル幅でも崩れずに表示されること

- [ ] **Step 4: 非ログイン状態を確認する**

ログアウトした状態（またはシークレットウィンドウ）で`/mypage`・`/mypage/profile`・`/mypage/applications`・`/mypage/saved`にアクセスし、各ページがエラーで落ちることなく「ログインが必要です」等のメッセージを表示すること。

問題が見つかった場合はここで修正する。問題が無ければ、確認後に開発サーバーを停止する：

Run: `netstat -ano | findstr :3000` でPIDを確認し、`Stop-Process -Id <PID> -Force`で終了する。

このタスクはコード変更を伴わないため、コミットは不要（Step 2・3・4で問題が見つかり修正した場合は、その修正のみコミットする）。
