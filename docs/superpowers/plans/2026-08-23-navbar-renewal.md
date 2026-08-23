# Navbar全面刷新 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `components/AppShell.tsx`（全ページ共通ヘッダー／モバイルドロワー／モバイル下部フッターnav）を刷新し、アクティブページの可視化・ダークモードトグルの右寄せ・不要項目（ホーム／バイト・インターン／メッセージ）の削除・ユーザーメニューのドロップダウン化を行う。

**Architecture:** 変更は主に単一ファイル `components/AppShell.tsx` に閉じる。パス一致判定ロジックだけを純粋関数として `lib/nav/activeLink.ts` に切り出しvitestでテストする（CLAUDE.mdの「ロジックは純粋関数に切り出し、テストを書く」方針に合わせる）。ユーザードロップダウンは状態を持つ独立コンポーネント `components/nav/UserMenu.tsx` として新設する。プロジェクトに既存のコンポーネント自動テスト基盤（React Testing Library等）は無い（`vitest.config.ts`は`lib/**/*.test.ts`のみをnode環境で実行）ため、UI部分の検証は型チェック・lint・ブラウザでの目視確認で行う。

**Tech Stack:** Next.js 15 App Router / TypeScript / Tailwind CSS / lucide-react / vitest（`lib/`の純粋関数のみ）

## Global Constraints

- デザイントークンは既存6色（ink/seal/paper/mist/rule/graphite）のみ使用し、新しい色は追加しない（CLAUDE.md §3）。
- 深紅（seal）は今回のnavbar要素には使わない（「新入生へ」は他項目と同じテキストリンクスタイルに、と設計で確定済み）。
- 外部UIライブラリ（Radix・Headless UI等）は追加しない。ドロップダウンは自作する（設計spec §ユーザードロップダウン）。
- 本プランのスコープは `components/AppShell.tsx` と、そこから切り出す `lib/nav/activeLink.ts` / `components/nav/UserMenu.tsx` のみ。`/guide`・`/gpa`を`STUDENT_PATHS`に追加する対応、`/baito`・`/gpa`の`/guide`配下への構造統一は次のサブプロジェクトで行うため、本プランでは着手しない。
- 参照spec: `docs/superpowers/specs/2026-08-23-navbar-renewal-design.md`

---

## 現状把握（実装者向け補足）

`components/AppShell.tsx`（439行）の構造:
- L24-37: `STUDENT_PATHS` / `isStudentPath` — 変更しない
- L43-51: 旧`MOBILE_NAV_LINKS`（`loginOnly`フィールド付き） — 本プランで作り直す
- L120: `loginLabel` — ドロワー下部でのみ引き続き使用（デスクトップは今回ドロップダウン化するため不要になる）
- L135-250: `<header>`（ロゴ＋常時表示グループ）— 本プランの主な変更対象
- L252-390: モバイルドロワー — リンク一覧描画部分（L306-345）とログイン中表示（L346-386、変更なし）
- L392-435: モバイル下部フッターnav — 本プランで作り直す

---

### Task 1: パス一致判定の純粋関数を切り出す

**Files:**
- Create: `lib/nav/activeLink.ts`
- Test: `lib/nav/activeLink.test.ts`

**Interfaces:**
- Produces: `isPathActive(pathname: string, matchPrefixes: readonly string[]): boolean` — 後続タスク（Task 3）が`components/AppShell.tsx`からインポートして使う。

- [ ] **Step 1: 失敗するテストを書く**

`lib/nav/activeLink.test.ts` を作成:

```ts
import { describe, expect, it } from "vitest";
import { isPathActive } from "./activeLink";

describe("isPathActive", () => {
  it("完全一致するパスにマッチする", () => {
    expect(isPathActive("/search", ["/search"])).toBe(true);
  });

  it("サブパスにマッチする", () => {
    expect(isPathActive("/mypage/notifications", ["/mypage"])).toBe(true);
  });

  it("無関係なパスにはマッチしない", () => {
    expect(isPathActive("/schedule", ["/search"])).toBe(false);
  });

  it("区切り無しで前方一致するだけの別ページにはマッチしない", () => {
    expect(isPathActive("/searchresults", ["/search"])).toBe(false);
  });

  it("'/' は完全一致のときだけマッチする", () => {
    expect(isPathActive("/", ["/"])).toBe(true);
    expect(isPathActive("/search", ["/"])).toBe(false);
  });

  it("複数のprefixのうちどれか1つがマッチすればtrue", () => {
    expect(isPathActive("/baito/simulator", ["/guide", "/baito", "/gpa"])).toBe(true);
    expect(isPathActive("/guide/credits", ["/guide", "/baito", "/gpa"])).toBe(true);
    expect(isPathActive("/search", ["/guide", "/baito", "/gpa"])).toBe(false);
  });
});
```

- [ ] **Step 2: テストが失敗することを確認する**

Run: `npx vitest run lib/nav/activeLink.test.ts`
Expected: FAIL（`lib/nav/activeLink` が存在しない、または `isPathActive` が未定義というエラー）

- [ ] **Step 3: 最小実装を書く**

`lib/nav/activeLink.ts` を作成:

```ts
export function isPathActive(pathname: string, matchPrefixes: readonly string[]): boolean {
  return matchPrefixes.some((prefix) => {
    if (prefix === "/") return pathname === "/";
    return pathname === prefix || pathname.startsWith(`${prefix}/`);
  });
}
```

- [ ] **Step 4: テストが通ることを確認する**

Run: `npx vitest run lib/nav/activeLink.test.ts`
Expected: PASS（6件すべて成功）

- [ ] **Step 5: 全体のテストスイートも壊していないことを確認する**

Run: `npm test`
Expected: 既存の全テスト（変更前の実行結果件数＋今回追加した6件）がPASS

- [ ] **Step 6: コミット**

```bash
git add lib/nav/activeLink.ts lib/nav/activeLink.test.ts
git commit -m "$(cat <<'EOF'
feat(nav): navbarのアクティブパス判定を純粋関数として追加

navbar刷新の一部として、パスがnav項目にマッチするかどうかの判定を
lib/nav/activeLink.tsに切り出しテストを書いた。components/AppShell.tsx側の
実装はTask 3で行う。
EOF
)"
```

---

### Task 2: ユーザードロップダウンメニューコンポーネントを新設する

**Files:**
- Create: `components/nav/UserMenu.tsx`

**Interfaces:**
- Consumes: なし（`displayName: string`, `onLogout: () => void` をpropsとして受け取るだけの独立コンポーネント）
- Produces: `export default function UserMenu(props: { displayName: string; onLogout: () => void }): JSX.Element` — Task 3で`components/AppShell.tsx`からインポートして使う。

- [ ] **Step 1: コンポーネントを実装する**

`components/nav/UserMenu.tsx` を作成:

```tsx
"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, ChevronDown, LogOut, User } from "lucide-react";

type UserMenuProps = {
  displayName: string;
  onLogout: () => void;
};

export default function UserMenu({ displayName, onLogout }: UserMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => setIsOpen(false), []);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        close();
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen, close]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
        className="inline-flex items-center gap-2 text-graphite hover:text-ink transition-colors text-sm font-bold whitespace-nowrap"
      >
        <User className="w-5 h-5" aria-hidden="true" />
        {displayName}さん
        <ChevronDown className="w-4 h-4" aria-hidden="true" />
      </button>
      {isOpen && (
        <div
          role="menu"
          className="absolute right-0 top-full mt-2 w-48 bg-paper border border-rule shadow-lg z-[105] py-1"
        >
          <Link
            href="/mypage"
            role="menuitem"
            onClick={close}
            className="flex items-center gap-2 px-4 py-2.5 text-sm text-graphite hover:bg-mist hover:text-ink transition-colors"
          >
            <User className="w-4 h-4" aria-hidden="true" />
            マイページ
          </Link>
          <Link
            href="/mypage/notifications"
            role="menuitem"
            onClick={close}
            className="flex items-center gap-2 px-4 py-2.5 text-sm text-graphite hover:bg-mist hover:text-ink transition-colors"
          >
            <Bell className="w-4 h-4" aria-hidden="true" />
            通知設定
          </Link>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              close();
              onLogout();
            }}
            className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-graphite hover:bg-mist hover:text-ink transition-colors text-left"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            ログアウト
          </button>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: 型チェックを通す**

Run: `npx tsc --noEmit`
Expected: `components/nav/UserMenu.tsx` に起因するエラーが無いこと（この時点ではまだどこからもimportされていないため「未使用」エラーは出ない）

- [ ] **Step 3: コミット**

```bash
git add components/nav/UserMenu.tsx
git commit -m "$(cat <<'EOF'
feat(nav): ユーザードロップダウンメニューコンポーネントを追加

navbar刷新の一部として、デスクトップヘッダーの「ログイン中: ◯◯さん」
テキスト+独立ログアウトボタンを置き換えるドロップダウンを新設。
components/AppShell.tsxへの組み込みはTask 3で行う。
EOF
)"
```

---

### Task 3: `components/AppShell.tsx` を刷新する

**Files:**
- Modify: `components/AppShell.tsx`

**Interfaces:**
- Consumes: `isPathActive` from `lib/nav/activeLink.ts`（Task 1）、`UserMenu` default export from `components/nav/UserMenu.tsx`（Task 2）
- Produces: なし（このファイルはページから直接importされるレイアウトコンポーネント。呼び出し側のprops/使い方は変更しない）

このタスクは1ファイルへの複数箇所の編集で構成される。すべてのStepを順番に適用してから最後にビルド確認する。

- [ ] **Step 1: import文を更新する**

`components/AppShell.tsx` の以下の箇所を置き換える（L1-22相当）:

置き換え前:
```tsx
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useCallback, useEffect } from "react";
import {
  CalendarDays,
  Home,
  Mail,
  Menu,
  Moon,
  Newspaper,
  Search,
  Sun,
  User,
  Briefcase,
  X,
  type LucideIcon,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { CLUB_NAV_LINKS } from "@/components/ClubSidebar";
import { useTheme } from "@/contexts/ThemeContext";
```

置き換え後:
```tsx
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useCallback, useEffect } from "react";
import {
  BookOpen,
  CalendarDays,
  Home,
  Menu,
  Moon,
  Newspaper,
  Search,
  Sun,
  User,
  X,
  type LucideIcon,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { CLUB_NAV_LINKS } from "@/components/ClubSidebar";
import { useTheme } from "@/contexts/ThemeContext";
import { isPathActive } from "@/lib/nav/activeLink";
import UserMenu from "@/components/nav/UserMenu";
```

（`Mail`・`Briefcase`は以降のStepで参照箇所を削除するため未使用エラーを避けられる）

- [ ] **Step 2: nav項目のデータ定義を置き換える**

以下の既存ブロック（L43-51相当）を置き換える:

置き換え前:
```tsx
const MOBILE_NAV_LINKS: Array<{ href: string; label: string; Icon: LucideIcon; loginOnly?: boolean }> = [
  { href: "/", label: "ホーム", Icon: Home },
  { href: "/search", label: "検索", Icon: Search },
  { href: "/timeline", label: "新着", Icon: Newspaper },
  { href: "/schedule", label: "カレンダー", Icon: CalendarDays },
  { href: "/baito", label: "バイト", Icon: Briefcase },
  { href: "/mypage/messages", label: "メッセージ", Icon: Mail, loginOnly: true },
  { href: "/mypage", label: "マイページ", Icon: User },
];
```

置き換え後:
```tsx
type NavItem = { href: string; label: string; Icon: LucideIcon; matchPrefixes: readonly string[] };

const PRIMARY_NAV_LINKS: NavItem[] = [
  { href: "/search", label: "検索", Icon: Search, matchPrefixes: ["/search"] },
  { href: "/timeline", label: "新着情報", Icon: Newspaper, matchPrefixes: ["/timeline"] },
  { href: "/schedule", label: "カレンダー", Icon: CalendarDays, matchPrefixes: ["/schedule"] },
  { href: "/guide", label: "新入生へ", Icon: BookOpen, matchPrefixes: ["/guide", "/baito", "/gpa"] },
];

const MOBILE_NAV_LINKS: NavItem[] = [
  { href: "/", label: "ホーム", Icon: Home, matchPrefixes: ["/"] },
  { href: "/search", label: "検索", Icon: Search, matchPrefixes: ["/search"] },
  { href: "/timeline", label: "新着", Icon: Newspaper, matchPrefixes: ["/timeline"] },
  { href: "/schedule", label: "カレンダー", Icon: CalendarDays, matchPrefixes: ["/schedule"] },
  { href: "/guide", label: "新入生へ", Icon: BookOpen, matchPrefixes: ["/guide", "/baito", "/gpa"] },
  { href: "/mypage", label: "マイページ", Icon: User, matchPrefixes: ["/mypage"] },
];
```

- [ ] **Step 3: デスクトップヘッダーの中身を書き換える**

以下の既存ブロック（L150-248相当、`<div className="flex items-center gap-6 md:gap-8">`の中身全体）を置き換える。

置き換え前:
```tsx
          <div className="flex items-center gap-6 md:gap-8">
            <button
              type="button"
              aria-label={theme === "dark" ? "ライトモードに切り替え" : "ダークモードに切り替え"}
              onClick={toggleTheme}
              className="inline-flex p-2 text-graphite hover:text-ink transition-colors"
            >
              {theme === "dark" ? (
                <Sun className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Moon className="w-5 h-5" aria-hidden="true" />
              )}
            </button>
            {showStudentNav && (
              <nav className="hidden md:flex items-center gap-6 md:gap-8 text-graphite font-bold text-sm shrink-0">
                <Link className="flex items-center gap-2 hover:text-ink transition-colors" href="/">
                  <Home className="w-5 h-5" aria-hidden="true" />
                  ホーム
                </Link>
                <Link className="flex items-center gap-2 hover:text-ink transition-colors" href="/search">
                  <Search className="w-5 h-5" aria-hidden="true" />
                  検索
                </Link>
                <Link className="flex items-center gap-2 hover:text-ink transition-colors" href="/timeline">
                  <Newspaper className="w-5 h-5" aria-hidden="true" />
                  新着情報
                </Link>
                <Link className="flex items-center gap-2 hover:text-ink transition-colors" href="/schedule">
                  <CalendarDays className="w-5 h-5" aria-hidden="true" />
                  カレンダー
                </Link>
                <Link className="flex items-center gap-2 hover:text-ink transition-colors" href="/baito">
                  <Briefcase className="w-5 h-5" aria-hidden="true" />
                  バイト・インターン
                </Link>
                {session && (
                  <Link className="flex items-center gap-2 hover:text-ink transition-colors" href="/mypage/messages">
                    <Mail className="w-5 h-5" aria-hidden="true" />
                    メッセージ
                  </Link>
                )}
                <Link className="flex items-center gap-2 hover:text-ink transition-colors" href="/mypage">
                  <User className="w-5 h-5" aria-hidden="true" />
                  マイページ
                </Link>
              </nav>
            )}
            {showMobileMenuButton && (
              <div className="flex items-center gap-3">
                {showStudentNav && (
                  <div className="hidden md:flex items-center gap-3">
                    {session ? (
                      <>
                        <span className="text-graphite text-sm font-medium flex items-center gap-2 whitespace-nowrap">
                          {profileLoaded ? loginLabel : "ログイン中: ゲストさん"}
                        </span>
                        <button
                          type="button"
                          onClick={handleLogout}
                          className="inline-flex items-center justify-center bg-paper border border-ink text-ink hover:bg-ink hover:text-paper transition-colors px-6 h-10 font-bold text-sm rounded-none"
                        >
                          ログアウト
                        </button>
                      </>
                    ) : (
                      <>
                        <Link
                          href="/login"
                          className="inline-flex items-center justify-center bg-paper border border-ink text-ink hover:bg-ink hover:text-paper transition-colors px-6 h-10 font-bold text-sm rounded-none"
                        >
                          ログイン
                        </Link>
                        <Link
                          href="/signup"
                          className="inline-flex items-center justify-center bg-seal text-paper hover:opacity-90 transition px-6 h-10 font-bold text-sm rounded-none"
                        >
                          新規登録
                        </Link>
                      </>
                    )}
                  </div>
                )}
                {/* モバイル: ハンバーガーボタン */}
                <button
                  type="button"
                  aria-label="メニューを開く"
                  aria-expanded={isMenuOpen}
                  className="md:hidden p-2 -mr-2 text-graphite hover:text-ink transition-colors"
                  onClick={() => setIsMenuOpen((prev) => !prev)}
                >
                  {isMenuOpen ? (
                    <X className="w-7 h-7" aria-hidden="true" />
                  ) : (
                    <Menu className="w-7 h-7" aria-hidden="true" />
                  )}
                </button>
              </div>
            )}
          </div>
```

置き換え後:
```tsx
          <div className="flex items-center gap-6 md:gap-8">
            {showStudentNav && (
              <nav className="hidden md:flex items-center gap-6 md:gap-8 text-graphite font-bold text-sm shrink-0">
                {PRIMARY_NAV_LINKS.map(({ href, label, Icon, matchPrefixes }) => {
                  const active = isPathActive(pathname ?? "", matchPrefixes);
                  return (
                    <Link
                      key={href}
                      href={href}
                      className={`flex items-center gap-2 pb-1 border-b-2 transition-colors ${
                        active
                          ? "text-ink border-ink"
                          : "text-graphite border-transparent hover:text-ink"
                      }`}
                    >
                      <Icon className="w-5 h-5" aria-hidden="true" />
                      {label}
                    </Link>
                  );
                })}
              </nav>
            )}
            {/* アクションボタン群（ユーザーメニュー/ログイン・ダークモードトグル・ハンバーガー）。
                トグルは常時表示、ハンバーガーはshowMobileMenuButtonの時だけ表示するため、
                このdiv自体は条件分岐せず常にレンダリングしてgap-3を維持する。 */}
            <div className="flex items-center gap-3">
              {showStudentNav && (
                <div className="hidden md:flex items-center gap-3">
                  {session ? (
                    <UserMenu
                      displayName={profileLoaded ? displayName : "ゲスト"}
                      onLogout={handleLogout}
                    />
                  ) : (
                    <>
                      <Link
                        href="/login"
                        className="inline-flex items-center justify-center bg-paper border border-ink text-ink hover:bg-ink hover:text-paper transition-colors px-6 h-10 font-bold text-sm rounded-none"
                      >
                        ログイン
                      </Link>
                      <Link
                        href="/signup"
                        className="inline-flex items-center justify-center bg-seal text-paper hover:opacity-90 transition px-6 h-10 font-bold text-sm rounded-none"
                      >
                        新規登録
                      </Link>
                    </>
                  )}
                </div>
              )}
              <button
                type="button"
                aria-label={theme === "dark" ? "ライトモードに切り替え" : "ダークモードに切り替え"}
                onClick={toggleTheme}
                className="inline-flex p-2 text-graphite hover:text-ink transition-colors"
              >
                {theme === "dark" ? (
                  <Sun className="w-5 h-5" aria-hidden="true" />
                ) : (
                  <Moon className="w-5 h-5" aria-hidden="true" />
                )}
              </button>
              {showMobileMenuButton && (
                <button
                  type="button"
                  aria-label="メニューを開く"
                  aria-expanded={isMenuOpen}
                  className="md:hidden p-2 -mr-2 text-graphite hover:text-ink transition-colors"
                  onClick={() => setIsMenuOpen((prev) => !prev)}
                >
                  {isMenuOpen ? (
                    <X className="w-7 h-7" aria-hidden="true" />
                  ) : (
                    <Menu className="w-7 h-7" aria-hidden="true" />
                  )}
                </button>
              )}
            </div>
          </div>
```

（この結果、デスクトップ幅では nav → ユーザーメニュー/ログインボタン → トグル の順に並び、モバイル幅では nav・ユーザーメニュー領域が`hidden md:flex`で消えるためトグル → ハンバーガーの順になる。トグル・ハンバーガーを含む内側の`<div className="flex items-center gap-3">`は元のコードにあった`showMobileMenuButton`条件付きラップと同じ`gap-3`の間隔を維持するため、常時レンダリングする形に据え置いている）

- [ ] **Step 4: モバイルドロワーのリンク一覧を書き換える**

以下の既存ブロック（L328-344相当）を置き換える:

置き換え前:
```tsx
                <nav className="flex-1 px-2 py-4 flex flex-col gap-1 overflow-y-auto">
                  {MOBILE_NAV_LINKS.filter((link) => !link.loginOnly || session).map(({ href, label, Icon }) => (
                    <Link
                      key={href}
                      href={href}
                      onClick={closeMenu}
                      className={`flex items-center gap-3 px-4 py-3 font-bold text-sm transition-colors ${
                        pathname === href || (href !== "/" && pathname?.startsWith(href))
                          ? "bg-mist text-ink"
                          : "text-graphite hover:bg-mist hover:text-ink"
                      }`}
                    >
                      <Icon className="w-5 h-5" aria-hidden="true" />
                      {label}
                    </Link>
                  ))}
                </nav>
```

置き換え後:
```tsx
                <nav className="flex-1 px-2 py-4 flex flex-col gap-1 overflow-y-auto">
                  {MOBILE_NAV_LINKS.map(({ href, label, Icon, matchPrefixes }) => {
                    const active = isPathActive(pathname ?? "", matchPrefixes);
                    return (
                      <Link
                        key={href}
                        href={href}
                        onClick={closeMenu}
                        className={`flex items-center gap-3 px-4 py-3 font-bold text-sm transition-colors ${
                          active ? "bg-mist text-ink" : "text-graphite hover:bg-mist hover:text-ink"
                        }`}
                      >
                        <Icon className="w-5 h-5" aria-hidden="true" />
                        {label}
                      </Link>
                    );
                  })}
                </nav>
```

- [ ] **Step 5: モバイル下部フッターnavを書き換える**

以下の既存ブロック（L393-434相当、`{showStudentNav && (...)}`の中身全体）を置き換える。

置き換え前:
```tsx
      {showStudentNav && (
        <nav className="md:hidden fixed bottom-0 left-0 w-full bg-paper border-t border-rule flex justify-around py-3 z-50 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]">
          <Link className="flex flex-col items-center gap-1 text-ink" href="/">
            <Home className="w-6 h-6" aria-hidden="true" />
            <span className="text-[10px] font-bold">ホーム</span>
          </Link>
          <Link className="flex flex-col items-center gap-1 text-graphite hover:text-ink" href="/search">
            <Search className="w-6 h-6" aria-hidden="true" />
            <span className="text-[10px] font-bold">検索</span>
          </Link>
          <Link
            className={`flex flex-col items-center gap-1 ${pathname?.startsWith("/timeline") ? "text-ink" : "text-graphite hover:text-ink"}`}
            href="/timeline"
          >
            <Newspaper className="w-6 h-6" aria-hidden="true" />
            <span className="text-[10px] font-bold">新着</span>
          </Link>
          <Link className="flex flex-col items-center gap-1 text-graphite hover:text-ink" href="/schedule">
            <CalendarDays className="w-6 h-6" aria-hidden="true" />
            <span className="text-[10px] font-bold">カレンダー</span>
          </Link>
          <Link
            className={`flex flex-col items-center gap-1 ${pathname?.startsWith("/baito") ? "text-ink" : "text-graphite hover:text-ink"}`}
            href="/baito"
          >
            <Briefcase className="w-6 h-6" aria-hidden="true" />
            <span className="text-[10px] font-bold">バイト</span>
          </Link>
          {session && (
            <Link
              className={`flex flex-col items-center gap-1 ${pathname?.startsWith("/mypage/messages") ? "text-ink" : "text-graphite hover:text-ink"}`}
              href="/mypage/messages"
            >
              <Mail className="w-6 h-6" aria-hidden="true" />
              <span className="text-[10px] font-bold">メッセージ</span>
            </Link>
          )}
          <Link className="flex flex-col items-center gap-1 text-graphite hover:text-ink" href="/mypage">
            <User className="w-6 h-6" aria-hidden="true" />
            <span className="text-[10px] font-bold">マイページ</span>
          </Link>
        </nav>
      )}
```

置き換え後:
```tsx
      {showStudentNav && (
        <nav className="md:hidden fixed bottom-0 left-0 w-full bg-paper border-t border-rule flex justify-around py-3 z-50 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]">
          {MOBILE_NAV_LINKS.map(({ href, label, Icon, matchPrefixes }) => {
            const active = isPathActive(pathname ?? "", matchPrefixes);
            return (
              <Link
                key={href}
                className={`flex flex-col items-center gap-1 ${active ? "text-ink" : "text-graphite hover:text-ink"}`}
                href={href}
              >
                <Icon className="w-6 h-6" aria-hidden="true" />
                <span className="text-[10px] font-bold">{label}</span>
              </Link>
            );
          })}
        </nav>
      )}
```

- [ ] **Step 6: 型チェックとlintを通す**

Run: `npx tsc --noEmit`
Expected: エラー無し（未使用importの`Mail`/`Briefcase`はStep 1で既に削除済みのため出ない。もし他の変数の未使用エラーが出た場合はその変数の使用箇所を確認する）

Run: `npm run lint`
Expected: `components/AppShell.tsx`・`components/nav/UserMenu.tsx`に起因するエラー無し

- [ ] **Step 7: 既存テストスイートを実行する**

Run: `npm test`
Expected: 全件PASS（`components/`はvitestの対象外だが、他ファイルに影響していないことの確認として実行する）

- [ ] **Step 8: コミット**

```bash
git add components/AppShell.tsx
git commit -m "$(cat <<'EOF'
feat(nav): navbarを刷新（アクティブ表示・トグル右寄せ・項目整理・ユーザーメニュー化）

- デスクトップnavを ホーム/バイト/メッセージ を外した4項目+「新入生へ」に整理し、
  現在地をtext-ink+下線で可視化
- 「ログイン中: ◯◯さん」テキスト+独立ログアウトボタンをUserMenuドロップダウンに統合
- ダークモードトグルをヘッダー最右端（ログイン/ユーザーメニューの右）に移動
- モバイル下部フッターnav・ドロワーのリンク一覧をMOBILE_NAV_LINKS配列駆動に統一し
  ホーム/検索/新着/カレンダー/新入生へ/マイページの6項目に整理

/guide・/gpaのnavbar縮退問題と/baito・/gpaの/guide配下統一は別タスクで対応する
（docs/superpowers/specs/2026-08-23-navbar-renewal-design.md 参照）。
EOF
)"
```

---

### Task 4: ブラウザでの目視確認

**Files:** なし（コード変更を伴わない検証タスク）

自動テストの無いUI変更のため、実際に起動して主要な組み合わせを確認する。

- [ ] **Step 1: 開発サーバーを起動する**

Run: `netstat -ano | findstr :3000`（先客プロセスが無いことを確認。もし残っていればそのPIDを`Stop-Process`で終了してから次へ）
Run: `npm run dev`（バックグラウンドで起動。**このタスク中は`npm run build`を実行しない**——CLAUDE.mdの既知の落とし穴どおり、dev server稼働中のbuildは`.next`を壊す）

- [ ] **Step 2: claude-in-chromeでログイン状態のデスクトップ幅を確認する**

- `http://localhost:3000/`を開き、ウィンドウ幅を1280px程度にする
- ログイン済みアカウントで確認できる場合：ヘッダーが `[Logo] ... 検索 新着情報 カレンダー 新入生へ ... [◯◯さん▼] [☀/🌙]` の順で並んでいること
- `/search`・`/timeline`・`/schedule`に遷移し、それぞれ対応するnav項目が`text-ink`+下線で強調されること
- `/guide`・`/baito`・`/gpa`に遷移し、いずれも「新入生へ」がアクティブ表示になること（**ただしこの時点では`/guide`・`/gpa`は`STUDENT_PATHS`に含まれていないためnavbar自体がロゴ+トグルのみに縮退し、アクティブ表示を確認できるのは`/baito`のみである見込み。これは既知でありサブプロジェクト2で解消する**。`/baito`で確認できれば十分）
- `[◯◯さん▼]`をクリックしてドロップダウンが開き、「マイページ」「通知設定」「ログアウト」が表示されること。メニュー外をクリックして閉じることを確認する

- [ ] **Step 3: 未ログイン状態のデスクトップ幅を確認する**

- ログアウトした状態（またはシークレットウィンドウ）で`/`を開く
- ヘッダー右側が `[ログイン][新規登録] [☀/🌙]` の順で並ぶこと

- [ ] **Step 4: タブレット幅（`md`前後）を確認する**

- ウィンドウ幅を768px前後にリサイズし、navbarが見切れたり折り返して崩れたりしないこと

- [ ] **Step 5: モバイル幅を確認する**

- ウィンドウ幅を375px程度にリサイズする
- ヘッダーが `[Logo] ... [☀/🌙] [☰]` の順で並ぶこと（トグルがハンバーガーの左隣）
- ハンバーガーをタップしてドロワーを開き、リンク一覧が「検索・新着・カレンダー・新入生へ・マイページ」の並びで、ホームも含め6項目であること。現在地に対応する項目がハイライトされること
- ログイン中の場合、ドロワー下部に名前表示＋ログアウトボタンが残っていること（デスクトップと異なりドロップダウン化していないことを確認）
- ドロワーを閉じ、下部フッターnavが「ホーム・検索・新着・カレンダー・新入生へ・マイページ」の6アイコンであること。現在地に対応するアイコンが`text-ink`になっていること

- [ ] **Step 6: ダークモードでの表示崩れを確認する**

- ダークモードトグルをクリックし、上記Step 2〜5の要素（特にUserMenuドロップダウンの`bg-paper`/`border-rule`）がダークモードでも文字が読める状態であること

- [ ] **Step 7: 開発サーバーを停止する**

Run: `netstat -ano | findstr :3000` でPIDを確認し、`Stop-Process -Id <PID> -Force`で実プロセスを終了する（`TaskStop`だけでは実OSプロセスが残ることがある——CLAUDE.mdの既知の落とし穴）

問題が見つかった場合はここで修正し、Task 3のコミットに追加コミットを積む（`--amend`はしない）。問題が無ければこのタスクはコミット不要（コード変更が無いため）。
