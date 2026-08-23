# /guide 構造統一 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/baito`（+`/baito/simulator`）・`/gpa`を`/guide/baito`・`/guide/gpa`へURL移動し（旧URLは308リダイレクト）、`/guide`配下7ページのパンくずを共通コンポーネント化する。

**Architecture:** 新設する`components/guide/Breadcrumb.tsx`（純粋な表示コンポーネント）を軸に、既存5ページのインラインパンくずを置き換えつつ、`git mv`でディレクトリごと`/gpa`・`/baito`を`/guide`配下へ移動する。移動に伴うURL文字列の更新（metadata・sitemap・内部リンク・ハードコードされたシェアURL）を機械的に行い、`next.config.ts`に恒久リダイレクトを追加する。

**Tech Stack:** Next.js 15 App Router / TypeScript / Tailwind CSS / lucide-react

## Global Constraints

- デザイントークンは既存6色のみ使用し、新しい色は追加しない（`Breadcrumb`は`graphite`/`ink`のみ使用）。
- URLはハードコードせず、可能な限り`SITE_URL`定数を参照する（既存コードの違反箇所を直す場合を除き、新規のハードコードは追加しない）。
- 旧URL（`/baito`・`/baito/simulator`・`/gpa`）は`next.config.ts`の`redirects()`で`permanent: true`（308）を使う。既存の`/companydashborad`エントリと同じパターンに合わせる。
- コンテンツ・コピー・`/guide`ハブのカード一覧デザイン・`study-abroad/recommend`のパンくずは変更しない（URL・パンくずの構造統一のみ）。
- 参照spec: `docs/superpowers/specs/2026-08-23-guide-structure-unification-design.md`

---

### Task 1: 共通パンくずコンポーネントを新設し、既存5ページを置き換える

**Files:**
- Create: `components/guide/Breadcrumb.tsx`
- Modify: `app/guide/circle/page.tsx`
- Modify: `app/guide/credits/page.tsx`
- Modify: `app/guide/living-alone/page.tsx`
- Modify: `app/guide/study-abroad/page.tsx`
- Modify: `app/guide/money/page.tsx`

**Interfaces:**
- Produces: `export function Breadcrumb(props: { items: { label: string; href?: string }[]; className?: string }): JSX.Element`（`className`省略時は`"-mb-10"`）。Task 2・Task 3が`/guide/gpa`・`/guide/baito`で同じコンポーネントをimportして使う。

- [ ] **Step 1: `Breadcrumb`コンポーネントを実装する**

`components/guide/Breadcrumb.tsx`を作成:

```tsx
import { Fragment } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

export type BreadcrumbItem = {
  label: string;
  /** 省略時はリンクなし（現在地）として太字表示する */
  href?: string;
};

export function Breadcrumb({
  items,
  className = "-mb-10",
}: {
  items: BreadcrumbItem[];
  className?: string;
}) {
  return (
    <nav className={`flex items-center gap-2 text-xs text-graphite ${className}`}>
      {items.map((item, i) => (
        <Fragment key={item.label}>
          {i > 0 && <ChevronRight className="w-4 h-4" aria-hidden="true" />}
          {item.href ? (
            <Link href={item.href} className="hover:text-ink transition-colors">
              {item.label}
            </Link>
          ) : (
            <span className="text-ink font-bold">{item.label}</span>
          )}
        </Fragment>
      ))}
    </nav>
  );
}
```

- [ ] **Step 2: `app/guide/circle/page.tsx`を置き換える**

import文の置き換え（L1-25相当）:

置き換え前:
```tsx
import type { Metadata } from "next";
import Link from "next/link";
import {
  Dumbbell,
  Palette,
  FlaskConical,
  Briefcase,
  Globe,
  HeartHandshake,
  Search,
  PartyPopper,
  Compass,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Users,
  PiggyBank,
  Scale,
  ArrowRight,
  HelpCircle,
  ChevronDown,
  ChevronRight,
  BookOpen,
} from "lucide-react";
import { SITE_URL } from "@/lib/site-url";
```

置き換え後:
```tsx
import type { Metadata } from "next";
import Link from "next/link";
import {
  Dumbbell,
  Palette,
  FlaskConical,
  Briefcase,
  Globe,
  HeartHandshake,
  Search,
  PartyPopper,
  Compass,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Users,
  PiggyBank,
  Scale,
  ArrowRight,
  HelpCircle,
  ChevronDown,
  BookOpen,
} from "lucide-react";
import { SITE_URL } from "@/lib/site-url";
import { Breadcrumb } from "@/components/guide/Breadcrumb";
```

パンくずJSXの置き換え（L153-163相当）:

置き換え前:
```tsx
        {/* パンくず */}
        <nav className="flex items-center gap-2 text-xs text-graphite -mb-10">
          <Link href="/" className="hover:text-ink transition-colors">
            ホーム
          </Link>
          <ChevronRight className="w-4 h-4" aria-hidden="true" />
          <Link href="/guide" className="hover:text-ink transition-colors">
            新入生ガイド
          </Link>
          <ChevronRight className="w-4 h-4" aria-hidden="true" />
          <span className="text-ink font-bold">サークルどうする？</span>
        </nav>
```

置き換え後:
```tsx
        {/* パンくず */}
        <Breadcrumb
          items={[
            { label: "ホーム", href: "/" },
            { label: "新入生ガイド", href: "/guide" },
            { label: "サークルどうする？" },
          ]}
        />
```

- [ ] **Step 3: `app/guide/credits/page.tsx`を置き換える**

import文の置き換え（L1-25相当）:

置き換え前:
```tsx
import type { Metadata } from "next";
import Link from "next/link";
import { SITE_URL } from "@/lib/site-url";
import {
  BookOpen,
  SquarePen,
  Pencil,
  RefreshCw,
  ChevronRight,
  GraduationCap,
  AlertCircle,
  AlertTriangle,
  Lightbulb,
  HelpCircle,
  ChevronDown,
  ArrowRight,
  Briefcase,
  Users,
  Plane,
  Home,
  Asterisk,
  ListChecks,
  SlidersHorizontal,
  PiggyBank,
  PlaneTakeoff,
  RotateCcw,
  ClipboardCheck,
  ArrowLeftRight,
  TrendingDown,
  Clock,
  LayoutGrid,
  FileCheck2,
  MessageCircle,
} from "lucide-react";
import { creditsToRecover, gpaAfterFail } from "@/lib/gpa/dropImpact";
```

置き換え後:
```tsx
import type { Metadata } from "next";
import Link from "next/link";
import { SITE_URL } from "@/lib/site-url";
import {
  BookOpen,
  SquarePen,
  Pencil,
  RefreshCw,
  GraduationCap,
  AlertCircle,
  AlertTriangle,
  Lightbulb,
  HelpCircle,
  ChevronDown,
  ArrowRight,
  Briefcase,
  Users,
  Plane,
  Home,
  Asterisk,
  ListChecks,
  SlidersHorizontal,
  PiggyBank,
  PlaneTakeoff,
  RotateCcw,
  ClipboardCheck,
  ArrowLeftRight,
  TrendingDown,
  Clock,
  LayoutGrid,
  FileCheck2,
  MessageCircle,
} from "lucide-react";
import { creditsToRecover, gpaAfterFail } from "@/lib/gpa/dropImpact";
import { Breadcrumb } from "@/components/guide/Breadcrumb";
```

パンくずJSXの置き換え:

置き換え前:
```tsx
        {/* パンくず */}
        <nav className="flex items-center gap-2 text-xs text-graphite -mb-10">
          <Link href="/" className="hover:text-ink transition-colors">
            ホーム
          </Link>
          <ChevronRight className="w-4 h-4" aria-hidden="true" />
          <Link href="/guide" className="hover:text-ink transition-colors">
            新入生ガイド
          </Link>
          <ChevronRight className="w-4 h-4" aria-hidden="true" />
          <span className="text-ink font-bold">単位・授業どうする？</span>
        </nav>
```

置き換え後:
```tsx
        {/* パンくず */}
        <Breadcrumb
          items={[
            { label: "ホーム", href: "/" },
            { label: "新入生ガイド", href: "/guide" },
            { label: "単位・授業どうする？" },
          ]}
        />
```

- [ ] **Step 4: `app/guide/living-alone/page.tsx`を置き換える**

import文の置き換え（L1-40相当、`ChevronRight,`の行のみ削除し`Breadcrumb`のimportを追加）:

置き換え前:
```tsx
import type { Metadata } from "next";
import Link from "next/link";
import { SITE_URL } from "@/lib/site-url";
import { ResourceGroupList } from "@/components/guide/ResourceGroupList";
import { LIVING_ALONE_RESOURCES } from "@/lib/guide/resources";
import {
  ChevronRight,
  ChevronDown,
  House,
```

置き換え後:
```tsx
import type { Metadata } from "next";
import Link from "next/link";
import { SITE_URL } from "@/lib/site-url";
import { ResourceGroupList } from "@/components/guide/ResourceGroupList";
import { LIVING_ALONE_RESOURCES } from "@/lib/guide/resources";
import { Breadcrumb } from "@/components/guide/Breadcrumb";
import {
  ChevronDown,
  House,
```

パンくずJSXの置き換え:

置き換え前:
```tsx
        {/* パンくず */}
        <nav className="flex items-center gap-2 text-xs text-graphite -mb-10">
          <Link href="/" className="hover:text-ink transition-colors">
            ホーム
          </Link>
          <ChevronRight className="w-4 h-4" aria-hidden="true" />
          <Link href="/guide" className="hover:text-ink transition-colors">
            新入生ガイド
          </Link>
          <ChevronRight className="w-4 h-4" aria-hidden="true" />
          <span className="text-ink font-bold">一人暮らしどうする？</span>
        </nav>
```

置き換え後:
```tsx
        {/* パンくず */}
        <Breadcrumb
          items={[
            { label: "ホーム", href: "/" },
            { label: "新入生ガイド", href: "/guide" },
            { label: "一人暮らしどうする？" },
          ]}
        />
```

- [ ] **Step 5: `app/guide/study-abroad/page.tsx`を置き換える**

import文の置き換え（L1-23相当）:

置き換え前:
```tsx
import type { Metadata } from "next";
import Link from "next/link";
import FaqAccordion from "./FaqAccordion";
import { SITE_URL } from "@/lib/site-url";
import {
  ChevronRight,
  Plane,
  PlaneTakeoff,
  ArrowLeftRight,
  BadgeCheck,
  CalendarDays,
  AlertTriangle,
  Search,
  ClipboardEdit,
  ExternalLink,
  Info,
  Brain,
  HelpCircle,
  Briefcase,
  Users,
  BookOpen,
  ArrowRight,
} from "lucide-react";
```

置き換え後:
```tsx
import type { Metadata } from "next";
import Link from "next/link";
import FaqAccordion from "./FaqAccordion";
import { SITE_URL } from "@/lib/site-url";
import { Breadcrumb } from "@/components/guide/Breadcrumb";
import {
  Plane,
  PlaneTakeoff,
  ArrowLeftRight,
  BadgeCheck,
  CalendarDays,
  AlertTriangle,
  Search,
  ClipboardEdit,
  ExternalLink,
  Info,
  Brain,
  HelpCircle,
  Briefcase,
  Users,
  BookOpen,
  ArrowRight,
} from "lucide-react";
```

パンくずJSXの置き換え:

置き換え前:
```tsx
        {/* パンくず */}
        <nav className="flex items-center gap-2 text-xs text-graphite -mb-10">
          <Link href="/" className="hover:text-ink transition-colors">ホーム</Link>
          <ChevronRight className="w-4 h-4" aria-hidden="true" />
          <Link href="/guide" className="hover:text-ink transition-colors">新入生ガイド</Link>
          <ChevronRight className="w-4 h-4" aria-hidden="true" />
          <span className="text-ink font-bold">留学どうする？</span>
        </nav>
```

置き換え後:
```tsx
        {/* パンくず */}
        <Breadcrumb
          items={[
            { label: "ホーム", href: "/" },
            { label: "新入生ガイド", href: "/guide" },
            { label: "留学どうする？" },
          ]}
        />
```

- [ ] **Step 6: `app/guide/money/page.tsx`を置き換える**

import文の置き換え（L1-36相当）:

置き換え前:
```tsx
import type { Metadata } from "next";
import Link from "next/link";
import {
  PiggyBank,
  House,
  UtensilsCrossed,
  Zap,
  BookOpen,
  TrainFront,
  PartyPopper,
  Landmark,
  Users,
  GraduationCap,
  Globe,
  Gift,
  TrendingUp,
  Tag,
  ChevronDown,
  ChevronRight,
  Lightbulb,
  AlertTriangle,
  CalendarCheck,
  CalendarDays,
  Search,
  Building2,
  BadgeCheck,
  LifeBuoy,
  HelpCircle,
  ArrowRight,
  Briefcase,
  Plane,
} from "lucide-react";
import { SITE_URL } from "@/lib/site-url";
import { ResourceGroupList } from "@/components/guide/ResourceGroupList";
import { MONEY_RESOURCES } from "@/lib/guide/resources";
```

置き換え後:
```tsx
import type { Metadata } from "next";
import Link from "next/link";
import {
  PiggyBank,
  House,
  UtensilsCrossed,
  Zap,
  BookOpen,
  TrainFront,
  PartyPopper,
  Landmark,
  Users,
  GraduationCap,
  Globe,
  Gift,
  TrendingUp,
  Tag,
  ChevronDown,
  Lightbulb,
  AlertTriangle,
  CalendarCheck,
  CalendarDays,
  Search,
  Building2,
  BadgeCheck,
  LifeBuoy,
  HelpCircle,
  ArrowRight,
  Briefcase,
  Plane,
} from "lucide-react";
import { SITE_URL } from "@/lib/site-url";
import { ResourceGroupList } from "@/components/guide/ResourceGroupList";
import { MONEY_RESOURCES } from "@/lib/guide/resources";
import { Breadcrumb } from "@/components/guide/Breadcrumb";
```

パンくずJSXの置き換え:

置き換え前:
```tsx
        {/* パンくず */}
        <nav className="flex items-center gap-2 text-xs text-graphite -mb-10">
          <Link href="/" className="hover:text-ink transition-colors">
            ホーム
          </Link>
          <ChevronRight className="w-4 h-4" aria-hidden="true" />
          <Link href="/guide" className="hover:text-ink transition-colors">
            新入生ガイド
          </Link>
          <ChevronRight className="w-4 h-4" aria-hidden="true" />
          <span className="text-ink font-bold">お金・奨学金どうする？</span>
        </nav>
```

置き換え後:
```tsx
        {/* パンくず */}
        <Breadcrumb
          items={[
            { label: "ホーム", href: "/" },
            { label: "新入生ガイド", href: "/guide" },
            { label: "お金・奨学金どうする？" },
          ]}
        />
```

- [ ] **Step 7: 型チェック・lintを通す**

Run: `npx tsc --noEmit`
Expected: エラー無し（`ChevronRight`を削除した5ファイルで未使用importエラーが出ないこと、`Breadcrumb`の型が合っていること）

Run: `npx eslint components/guide/Breadcrumb.tsx app/guide/circle/page.tsx app/guide/credits/page.tsx app/guide/living-alone/page.tsx app/guide/study-abroad/page.tsx app/guide/money/page.tsx`
Expected: エラー無し（worktree特有の`@next/next`プラグイン競合が出た場合は既知の環境要因なので無視してよい。詳細は後述の「環境上の既知の問題」参照）

- [ ] **Step 8: 既存テストスイートを実行する**

Run: `npm test`
Expected: 全件PASS（この変更はUIのみで`lib/`配下のロジックに影響しない）

- [ ] **Step 9: コミット**

```bash
git add components/guide/Breadcrumb.tsx app/guide/circle/page.tsx app/guide/credits/page.tsx app/guide/living-alone/page.tsx app/guide/study-abroad/page.tsx app/guide/money/page.tsx
git commit -m "$(cat <<'EOF'
feat(guide): パンくずを共通コンポーネント化し既存5ページに適用

/guide構造統一の一環として、circle/credits/living-alone/study-abroad/money
の5ページで個別にコピペされていたパンくずJSXをcomponents/guide/Breadcrumb.tsx
に切り出し、置き換えた。表示は既存と同一（-mb-10のデフォルトを維持）。
/guide/baito・/guide/gpaでもTask 2・3でこのコンポーネントを使う。
EOF
)"
```

---

### Task 2: `/gpa` を `/guide/gpa` へ移動する

**Files:**
- Move: `app/gpa/` → `app/guide/gpa/`（`page.tsx`・`GpaCalculatorClient.tsx`・`GradeTotalsInput.tsx`・`MetricResultPanel.tsx`・`ScaleInfoPanel.tsx`を含む）
- Modify: `app/guide/gpa/page.tsx`
- Modify: `next.config.ts`
- Modify: `app/sitemap.ts`
- Modify: `components/Footer.tsx`
- Modify: `components/home/CampusLifeEntries.tsx`
- Modify: `app/guide/page.tsx`
- Modify: `app/guide/credits/page.tsx`

**Interfaces:**
- Consumes: `Breadcrumb` from `@/components/guide/Breadcrumb`（Task 1で作成済み）
- Produces: なし（末端のページ・設定ファイル）

- [ ] **Step 1: ディレクトリを移動する**

```bash
git mv app/gpa app/guide/gpa
```

`GpaCalculatorClient.tsx`等の相対import（`./GpaCalculatorClient`等）と`lib/gpa/`への参照はパスを跨がないため、この移動だけで壊れない。

- [ ] **Step 2: `app/guide/gpa/page.tsx`のmetadata・パンくずを更新する**

import文の置き換え（L1-5相当）:

置き換え前:
```tsx
import type { Metadata } from "next";
import Link from "next/link";
import { SITE_URL } from "@/lib/site-url";
import { UNIVERSITIES } from "@/lib/gpa/universities";
import GpaCalculatorClient from "./GpaCalculatorClient";
```

置き換え後:
```tsx
import type { Metadata } from "next";
import Link from "next/link";
import { SITE_URL } from "@/lib/site-url";
import { UNIVERSITIES } from "@/lib/gpa/universities";
import GpaCalculatorClient from "./GpaCalculatorClient";
import { Breadcrumb } from "@/components/guide/Breadcrumb";
```

metadataのURL更新（L26-32相当）:

置き換え前:
```tsx
  openGraph: {
    title: "GPA計算機｜大学別の換算方式に対応 | ProofLoop",
    description:
      "大学ごとに違うGPAの換算方式に対応。出典つきで正確に計算できるGPA計算機です。",
    url: `${SITE_URL}/gpa`,
  },
  alternates: { canonical: `${SITE_URL}/gpa` },
```

置き換え後:
```tsx
  openGraph: {
    title: "GPA計算機｜大学別の換算方式に対応 | ProofLoop",
    description:
      "大学ごとに違うGPAの換算方式に対応。出典つきで正確に計算できるGPA計算機です。",
    url: `${SITE_URL}/guide/gpa`,
  },
  alternates: { canonical: `${SITE_URL}/guide/gpa` },
```

パンくずの追加（`return`直後、`<main>`の中身の先頭）:

置き換え前:
```tsx
  return (
    <div className="bg-paper text-ink min-h-screen font-body">
      <main className="mx-auto w-full max-w-3xl px-6 py-12 md:py-20">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
        />
```

置き換え後:
```tsx
  return (
    <div className="bg-paper text-ink min-h-screen font-body">
      <main className="mx-auto w-full max-w-3xl px-6 py-12 md:py-20">
        <Breadcrumb
          className="mb-6"
          items={[
            { label: "ホーム", href: "/" },
            { label: "新入生ガイド", href: "/guide" },
            { label: "GPA計算機" },
          ]}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
        />
```

（`app/guide/gpa/page.tsx`の`<main>`はflexレイアウトではない通常のブロックフローのため、他5ページのデフォルト`-mb-10`ではなく`className="mb-6"`を明示で渡す）

- [ ] **Step 3: `next.config.ts`にリダイレクトを追加する**

置き換え前:
```ts
  async redirects() {
    return [
      {
        // 旧ルートのスペルミス（dashborad → dashboard）を修正した際の後方互換。
        // 企業側のログイン後ページなのでブックマークされている可能性があり、
        // 恒久リダイレクト(308)で新URLへ寄せる。
        source: "/companydashborad",
        destination: "/companydashboard",
        permanent: true,
      },
    ];
  },
```

置き換え後:
```ts
  async redirects() {
    return [
      {
        // 旧ルートのスペルミス（dashborad → dashboard）を修正した際の後方互換。
        // 企業側のログイン後ページなのでブックマークされている可能性があり、
        // 恒久リダイレクト(308)で新URLへ寄せる。
        source: "/companydashborad",
        destination: "/companydashboard",
        permanent: true,
      },
      {
        // /guide構造統一（2026-08-23）：/gpaを/guide/gpa配下へ移動。
        // 「主要SEO施策」ページのため、旧URLへのインデックス・被リンクを
        // 恒久リダイレクト(308)で新URLへ引き継ぐ。
        source: "/gpa",
        destination: "/guide/gpa",
        permanent: true,
      },
    ];
  },
```

- [ ] **Step 4: `app/sitemap.ts`のURLを更新する**

`/gpa`エントリを元の位置から削除する:

置き換え前:
```ts
    {
      url: `${SITE_URL}/baito/simulator`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/gpa`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.9,
    },
    // /timeline と /schedule はログインが前提のページなので sitemap に載せない。
```

置き換え後:
```ts
    {
      url: `${SITE_URL}/baito/simulator`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    // /timeline と /schedule はログインが前提のページなので sitemap に載せない。
```

（`/baito`・`/baito/simulator`はTask 3で移動するため、ここでは`/gpa`だけを外す。この2エントリは一旦このまま残る）

ガイド系ページのセクション末尾（`/guide/living-alone`の直後）に新URLで追加する:

置き換え前:
```ts
    {
      url: `${SITE_URL}/guide/living-alone`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/login`,
```

置き換え後:
```ts
    {
      url: `${SITE_URL}/guide/living-alone`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/guide/gpa`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.9,
    },
    {
      url: `${SITE_URL}/login`,
```

- [ ] **Step 5: `components/Footer.tsx`を更新する**

置き換え前:
```tsx
const GUIDE_LINKS = [
  { href: "/gpa", label: "GPA計算機" },
  { href: "/guide/credits", label: "単位・授業" },
  { href: "/guide/money", label: "お金・奨学金" },
  { href: "/guide/living-alone", label: "一人暮らし" },
  { href: "/baito", label: "バイト・インターン" },
  { href: "/guide/study-abroad", label: "留学" },
  { href: "/guide/circle", label: "サークル" },
];

// /for-students は作らない方針（2026-08-06 決定）。学生向けの入口は /guide ハブ・
// /gpa・/baito が担っており、専用ページを作ると内容が重複するため。
```

置き換え後:
```tsx
const GUIDE_LINKS = [
  { href: "/guide/gpa", label: "GPA計算機" },
  { href: "/guide/credits", label: "単位・授業" },
  { href: "/guide/money", label: "お金・奨学金" },
  { href: "/guide/living-alone", label: "一人暮らし" },
  { href: "/baito", label: "バイト・インターン" },
  { href: "/guide/study-abroad", label: "留学" },
  { href: "/guide/circle", label: "サークル" },
];

// /for-students は作らない方針（2026-08-06 決定）。学生向けの入口は /guide ハブ・
// /guide/gpa・/baito が担っており、専用ページを作ると内容が重複するため。
```

（`/baito`関連はTask 3で更新する）

- [ ] **Step 6: `components/home/CampusLifeEntries.tsx`を更新する**

置き換え前:
```tsx
const ENTRIES = [
  { href: "/gpa", label: "GPA計算機", note: "大学別の基準で計算する" },
  { href: "/guide/credits", label: "単位・授業", note: "履修とGPAの基本" },
```

置き換え後:
```tsx
const ENTRIES = [
  { href: "/guide/gpa", label: "GPA計算機", note: "大学別の基準で計算する" },
  { href: "/guide/credits", label: "単位・授業", note: "履修とGPAの基本" },
```

- [ ] **Step 7: `app/guide/page.tsx`のGUIDE_PAGESを更新する**

置き換え前:
```tsx
  {
    href: "/gpa",
    Icon: Calculator,
    label: "GPA",
```

置き換え後:
```tsx
  {
    href: "/guide/gpa",
    Icon: Calculator,
    label: "GPA",
```

- [ ] **Step 8: `app/guide/credits/page.tsx`内の`/gpa`リンク・コメントを更新する**

コメントの置き換え:

置き換え前:
```tsx
// ── 落単がGPAに与える影響（数字は /gpa と同じ計算ロジックで算出する） ──
```

置き換え後:
```tsx
// ── 落単がGPAに与える影響（数字は /guide/gpa と同じ計算ロジックで算出する） ──
```

1箇所目のリンク置き換え:

置き換え前:
```tsx
            <Link href="/gpa" className="mt-3 inline-block text-sm font-bold text-ink underline">
              GPA計算機を使う
            </Link>
```

置き換え後:
```tsx
            <Link href="/guide/gpa" className="mt-3 inline-block text-sm font-bold text-ink underline">
              GPA計算機を使う
            </Link>
```

2箇所目のリンク置き換え:

置き換え前:
```tsx
              <Link href="/gpa" className="text-ink underline">GPA計算機</Link>
```

置き換え後:
```tsx
              <Link href="/guide/gpa" className="text-ink underline">GPA計算機</Link>
```

3箇所目のリンク置き換え:

置き換え前:
```tsx
              <Link href="/gpa" className="mt-3 inline-block text-sm font-bold text-ink underline">
                自分の数字で試す（GPA計算機）
              </Link>
```

置き換え後:
```tsx
              <Link href="/guide/gpa" className="mt-3 inline-block text-sm font-bold text-ink underline">
                自分の数字で試す（GPA計算機）
              </Link>
```

- [ ] **Step 9: 型チェック・lint・テストを実行する**

Run: `npx tsc --noEmit`
Expected: エラー無し

Run: `npx eslint app/guide/gpa/page.tsx app/guide/credits/page.tsx components/Footer.tsx components/home/CampusLifeEntries.tsx app/guide/page.tsx`
Expected: エラー無し（`next lint`のworktree特有のプラグイン競合は無視してよい）

Run: `npm test`
Expected: 全件PASS

- [ ] **Step 10: コミット**

```bash
git add -A app/gpa app/guide/gpa next.config.ts app/sitemap.ts components/Footer.tsx components/home/CampusLifeEntries.tsx app/guide/page.tsx app/guide/credits/page.tsx
git commit -m "$(cat <<'EOF'
feat(guide): /gpa を /guide/gpa へ移動（308リダイレクト付き）

/guide構造統一の一環として、独立ルートだった/gpaをapp/guide/gpaへ移動し、
パンくずを追加。旧URLはnext.config.tsのredirects()で恒久リダイレクト(308)
する。canonical/OGP/sitemap/Footer/CampusLifeEntries/GUIDE_PAGES/
credits内の相互リンクをすべて新URLに更新した。
EOF
)"
```

---

### Task 3: `/baito`（+`/baito/simulator`）を `/guide/baito`（+`/guide/baito/simulator`）へ移動する

**Files:**
- Move: `app/baito/` → `app/guide/baito/`（`page.tsx`・`layout.tsx`・`simulator/page.tsx`・`simulator/layout.tsx`を含む）
- Modify: `app/guide/baito/layout.tsx`
- Modify: `app/guide/baito/page.tsx`
- Modify: `app/guide/baito/simulator/layout.tsx`
- Modify: `app/guide/baito/simulator/page.tsx`
- Modify: `next.config.ts`
- Modify: `app/sitemap.ts`
- Modify: `components/Footer.tsx`
- Modify: `components/home/CampusLifeEntries.tsx`
- Modify: `app/guide/page.tsx`
- Modify: `app/guide/credits/page.tsx`
- Modify: `app/guide/study-abroad/page.tsx`
- Modify: `app/guide/living-alone/page.tsx`
- Modify: `app/guide/circle/page.tsx`
- Modify: `app/guide/money/page.tsx`

**Interfaces:**
- Consumes: `Breadcrumb` from `@/components/guide/Breadcrumb`（Task 1）、`SITE_URL` from `@/lib/site-url`
- Produces: なし

- [ ] **Step 1: ディレクトリを移動する**

```bash
git mv app/baito app/guide/baito
```

- [ ] **Step 2: `app/guide/baito/layout.tsx`のmetadataを更新する**

**注意（Task 2のレビューで見つかった見落としと同種）**：このファイルの`title`（移動前は`app/baito/layout.tsx`）は現在「| ProofLoop」を末尾に**付けていない**。これはルート`app/layout.tsx`の`title.template = "%s | ProofLoop"`が自動付与される前提のコメント付きの意図的な省略だったが、`/guide`配下に移動すると`app/guide/layout.tsx`がtitleを文字列で上書きしてテンプレートを打ち消すため、他の`/guide/*`ページと同じ理由で自動付与されなくなる（Task 2で`app/guide/gpa/page.tsx`にも全く同じ問題があり、レビューで検出・修正済み）。よってtitle文字列とその上のコメントも合わせて修正する。

置き換え前:
```tsx
export const metadata: Metadata = {
  // ── タイトル ──────────────────────────────────────
  // 末尾に「| ProofLoop」を付けない。app/layout.tsx が
  // title.template = "%s | ProofLoop" を持っており自動で付与されるため、
  // ここに書くと「… | ProofLoop | ProofLoop」と二重になる。
  // （openGraph.title / twitter.title にはテンプレートが効かないので、
  //   そちらは「| ProofLoop」を明示したままで正しい）
  title: "大学生におすすめのバイトは？タイプ別の選び方・平均月収・年収の壁まで",
```

置き換え後:
```tsx
export const metadata: Metadata = {
  // ── タイトル ──────────────────────────────────────
  // /guide 配下は app/guide/layout.tsx が title を文字列で上書きしており、
  // その時点で app/layout.tsx の title.template = "%s | ProofLoop" が
  // 打ち消される（子孫には自動付与されない）。そのため他の /guide/* ページ
  // と同様、ここで「| ProofLoop」を明示する。
  title: "大学生におすすめのバイトは？タイプ別の選び方・平均月収・年収の壁まで | ProofLoop",
```

置き換え前:
```tsx
  openGraph: {
    type: "website",
    url: `${SITE_URL}/baito`,
```

置き換え後:
```tsx
  openGraph: {
    type: "website",
    url: `${SITE_URL}/guide/baito`,
```

置き換え前:
```tsx
  alternates: {
    canonical: `${SITE_URL}/baito`,
  },
```

置き換え後:
```tsx
  alternates: {
    canonical: `${SITE_URL}/guide/baito`,
  },
```

- [ ] **Step 3: `app/guide/baito/simulator/layout.tsx`のmetadataを更新する**

（このファイルの`title`は元々`app/baito/layout.tsx`の上書きにより「| ProofLoop」を既に明示済みなので、Step 2と同種の修正は不要。URLのみ更新する）

置き換え前:
```tsx
  openGraph: {
    type: "website",
    url: `${SITE_URL}/baito/simulator`,
```

置き換え後:
```tsx
  openGraph: {
    type: "website",
    url: `${SITE_URL}/guide/baito/simulator`,
```

置き換え前:
```tsx
  alternates: { canonical: `${SITE_URL}/baito/simulator` },
```

置き換え後:
```tsx
  alternates: { canonical: `${SITE_URL}/guide/baito/simulator` },
```

- [ ] **Step 4: `app/guide/baito/page.tsx`にパンくずを追加する**

import文の追加（先頭のimport群の末尾に1行追加。既存のlucide-reactの大きなimportブロックはそのまま変更しない）:

置き換え前:
```tsx
"use client";

import Link from "next/link";
import {
  Briefcase,
  Clock,
  MapPin,
  JapaneseYen,
  TrendingUp,
  LineChart,
  ArrowRight,
  Scale,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  ChevronDown,
  ExternalLink,
  Loader2,
  SearchX,
  PiggyBank,
  Home,
  BookOpen,
} from "lucide-react";

import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";
```

置き換え後:
```tsx
"use client";

import Link from "next/link";
import {
  Briefcase,
  Clock,
  MapPin,
  JapaneseYen,
  TrendingUp,
  LineChart,
  ArrowRight,
  Scale,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  ChevronDown,
  ExternalLink,
  Loader2,
  SearchX,
  PiggyBank,
  Home,
  BookOpen,
} from "lucide-react";

import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { Breadcrumb } from "@/components/guide/Breadcrumb";
```

パンくずJSXの追加（`<main>`直後、Hero直前）:

置き換え前:
```tsx
  return (
    <div className="bg-paper text-ink min-h-screen flex flex-col font-body pb-20 md:pb-0">
      <main className="flex-grow w-full max-w-[1200px] mx-auto px-6 py-12 md:py-20 flex flex-col gap-16">

        {/* ── Hero ── */}
```

置き換え後:
```tsx
  return (
    <div className="bg-paper text-ink min-h-screen flex flex-col font-body pb-20 md:pb-0">
      <main className="flex-grow w-full max-w-[1200px] mx-auto px-6 py-12 md:py-20 flex flex-col gap-16">
        <Breadcrumb
          items={[
            { label: "ホーム", href: "/" },
            { label: "新入生ガイド", href: "/guide" },
            { label: "バイト・インターンどうする？" },
          ]}
        />

        {/* ── Hero ── */}
```

- [ ] **Step 5: `app/guide/baito/page.tsx`内の`/baito/simulator`リンクを更新する**

置き換え前:
```tsx
          <Link
            href="/baito/simulator"
            className="shrink-0 inline-flex items-center gap-2 bg-seal text-paper hover:bg-seal/90 transition-colors px-8 py-4 font-black text-base whitespace-nowrap"
          >
            シミュレートしてみる
            <ArrowRight className="w-5 h-5" aria-hidden="true" />
          </Link>
        </section>

        {/* ── 選び方ガイド ── */}
```

置き換え後:
```tsx
          <Link
            href="/guide/baito/simulator"
            className="shrink-0 inline-flex items-center gap-2 bg-seal text-paper hover:bg-seal/90 transition-colors px-8 py-4 font-black text-base whitespace-nowrap"
          >
            シミュレートしてみる
            <ArrowRight className="w-5 h-5" aria-hidden="true" />
          </Link>
        </section>

        {/* ── 選び方ガイド ── */}
```

- [ ] **Step 6: `app/guide/baito/simulator/page.tsx`のハードコードされたURLを更新する**

シェア画像のcanvasに焼き込む透かし文字列:

置き換え前:
```tsx
  ctx.fillText("proofloop.jp/baito/simulator", 60, 600);
```

置き換え後:
```tsx
  ctx.fillText("proofloop.jp/guide/baito/simulator", 60, 600);
```

X（Twitter）・LINE共有用URL——ここは既存コードがハードコードしていた箇所なので、`SITE_URL`定数を使うよう合わせて直す:

`import`の追加:

置き換え前:
```tsx
import { trackSimulatorComplete, trackSimulatorShare } from "@/lib/analytics/simulatorEvents";
import { groupWallMarkerLabels } from "@/lib/baito/wallMarkerLabels";
```

置き換え後:
```tsx
import { trackSimulatorComplete, trackSimulatorShare } from "@/lib/analytics/simulatorEvents";
import { groupWallMarkerLabels } from "@/lib/baito/wallMarkerLabels";
import { SITE_URL } from "@/lib/site-url";
```

URL構築箇所:

置き換え前:
```tsx
    const url = encodeURIComponent("https://proofloop.jp/baito/simulator");
```

置き換え後:
```tsx
    const url = encodeURIComponent(`${SITE_URL}/guide/baito/simulator`);
```

- [ ] **Step 7: `app/guide/baito/simulator/page.tsx`内の`/baito`リンクを更新する**

「戻る」リンク:

置き換え前:
```tsx
          <Link href="/baito" className="text-graphite hover:text-ink transition-colors text-sm flex items-center gap-1">
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            バイト・インターン
          </Link>
```

置き換え後:
```tsx
          <Link href="/guide/baito" className="text-graphite hover:text-ink transition-colors text-sm flex items-center gap-1">
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            バイト・インターン
          </Link>
```

結果ページの「バイトを探す」リンク（クエリパラメータ付き）:

置き換え前:
```tsx
              <Link href={`/baito?${baitoSearchParams.toString()}`}
                className="shrink-0 bg-ink text-paper font-bold px-8 py-3 hover:bg-ink/90 transition-colors flex items-center gap-2">
```

置き換え後:
```tsx
              <Link href={`/guide/baito?${baitoSearchParams.toString()}`}
                className="shrink-0 bg-ink text-paper font-bold px-8 py-3 hover:bg-ink/90 transition-colors flex items-center gap-2">
```

- [ ] **Step 8: `next.config.ts`に残り2本のリダイレクトを追加する**

置き換え前:
```ts
      {
        // /guide構造統一（2026-08-23）：/gpaを/guide/gpa配下へ移動。
        // 「主要SEO施策」ページのため、旧URLへのインデックス・被リンクを
        // 恒久リダイレクト(308)で新URLへ引き継ぐ。
        source: "/gpa",
        destination: "/guide/gpa",
        permanent: true,
      },
    ];
  },
```

置き換え後:
```ts
      {
        // /guide構造統一（2026-08-23）：/gpaを/guide/gpa配下へ移動。
        // 「主要SEO施策」ページのため、旧URLへのインデックス・被リンクを
        // 恒久リダイレクト(308)で新URLへ引き継ぐ。
        source: "/gpa",
        destination: "/guide/gpa",
        permanent: true,
      },
      {
        // /guide構造統一（2026-08-23）：/baito・/baito/simulatorを
        // /guide/baito配下へ移動。恒久リダイレクト(308)で新URLへ引き継ぐ。
        source: "/baito",
        destination: "/guide/baito",
        permanent: true,
      },
      {
        source: "/baito/simulator",
        destination: "/guide/baito/simulator",
        permanent: true,
      },
    ];
  },
```

- [ ] **Step 9: `app/sitemap.ts`のURLを更新する**

`/baito`・`/baito/simulator`エントリを元の位置から削除する:

置き換え前:
```ts
    {
      url: `${SITE_URL}/search`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${SITE_URL}/baito`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${SITE_URL}/baito/simulator`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    // /timeline と /schedule はログインが前提のページなので sitemap に載せない。
```

置き換え後:
```ts
    {
      url: `${SITE_URL}/search`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 0.9,
    },
    // /timeline と /schedule はログインが前提のページなので sitemap に載せない。
```

ガイド系ページのセクション、`/guide/living-alone`の直後・`/guide/gpa`の直前に新URLで追加する（Task 2で`/guide/gpa`が既にこの位置に入っている前提）:

置き換え前:
```ts
    {
      url: `${SITE_URL}/guide/living-alone`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/guide/gpa`,
```

置き換え後:
```ts
    {
      url: `${SITE_URL}/guide/living-alone`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/guide/baito`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${SITE_URL}/guide/baito/simulator`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/guide/gpa`,
```

- [ ] **Step 10: `components/Footer.tsx`を更新する**

置き換え前:
```tsx
  { href: "/baito", label: "バイト・インターン" },
```

置き換え後:
```tsx
  { href: "/guide/baito", label: "バイト・インターン" },
```

コメントの置き換え:

置き換え前:
```tsx
// /for-students は作らない方針（2026-08-06 決定）。学生向けの入口は /guide ハブ・
// /guide/gpa・/baito が担っており、専用ページを作ると内容が重複するため。
```

置き換え後:
```tsx
// /for-students は作らない方針（2026-08-06 決定）。学生向けの入口は /guide ハブ・
// /guide/gpa・/guide/baito が担っており、専用ページを作ると内容が重複するため。
```

- [ ] **Step 11: `components/home/CampusLifeEntries.tsx`を更新する**

置き換え前:
```tsx
  { href: "/baito", label: "バイト・インターン", note: "授業と両立できる働き方" },
```

置き換え後:
```tsx
  { href: "/guide/baito", label: "バイト・インターン", note: "授業と両立できる働き方" },
```

- [ ] **Step 12: `app/guide/page.tsx`のGUIDE_PAGESを更新する**

置き換え前:
```tsx
  {
    href: "/baito",
    Icon: Briefcase,
    label: "バイト・インターン",
```

置き換え後:
```tsx
  {
    href: "/guide/baito",
    Icon: Briefcase,
    label: "バイト・インターン",
```

- [ ] **Step 13: `app/guide/credits/page.tsx`内の`/baito`リンクを更新する**

置き換え前:
```tsx
            <Link
              href="/baito"
              className="flex items-center gap-2 px-4 py-2 border border-rule hover:border-ink/40 text-sm font-bold text-ink hover:text-ink/70 transition-colors"
            >
              <Briefcase className="w-4 h-4" aria-hidden="true" />
              バイト・インターンどうする？
            </Link>
```

置き換え後:
```tsx
            <Link
              href="/guide/baito"
              className="flex items-center gap-2 px-4 py-2 border border-rule hover:border-ink/40 text-sm font-bold text-ink hover:text-ink/70 transition-colors"
            >
              <Briefcase className="w-4 h-4" aria-hidden="true" />
              バイト・インターンどうする？
            </Link>
```

- [ ] **Step 14: `app/guide/study-abroad/page.tsx`内の`/baito`リンクを更新する**

置き換え前:
```tsx
            <Link href="/baito" className="flex items-center gap-2 px-4 py-2 border border-rule hover:border-ink/40 text-sm font-bold text-ink hover:text-ink transition-colors">
              <Briefcase className="w-4 h-4" aria-hidden="true" />バイト・インターンどうする？
            </Link>
```

置き換え後:
```tsx
            <Link href="/guide/baito" className="flex items-center gap-2 px-4 py-2 border border-rule hover:border-ink/40 text-sm font-bold text-ink hover:text-ink transition-colors">
              <Briefcase className="w-4 h-4" aria-hidden="true" />バイト・インターンどうする？
            </Link>
```

- [ ] **Step 15: `app/guide/living-alone/page.tsx`内の`/baito`系リンク3箇所を更新する**

1箇所目（シミュレーター送客）:

置き換え前:
```tsx
                <Link href="/baito/simulator" className="text-ink font-bold underline ml-1">
                  シミュレーターで試算してみる →
                </Link>
```

置き換え後:
```tsx
                <Link href="/guide/baito/simulator" className="text-ink font-bold underline ml-1">
                  シミュレーターで試算してみる →
                </Link>
```

2箇所目（バナーCTA）:

置き換え前:
```tsx
          <Link
            href="/baito/simulator"
            className="shrink-0 inline-flex items-center gap-2 bg-seal text-paper hover:opacity-90 transition px-8 py-4 font-black text-base whitespace-nowrap"
          >
            シミュレートしてみる
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
```

置き換え後:
```tsx
          <Link
            href="/guide/baito/simulator"
            className="shrink-0 inline-flex items-center gap-2 bg-seal text-paper hover:opacity-90 transition px-8 py-4 font-black text-base whitespace-nowrap"
          >
            シミュレートしてみる
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
```

3箇所目（他のガイドへ）:

置き換え前:
```tsx
            <Link
              href="/baito"
              className="flex items-center gap-2 px-4 py-2 border border-rule hover:border-ink/40 text-sm font-bold text-ink hover:text-ink transition-colors"
            >
              <Briefcase className="w-4 h-4" aria-hidden="true" />
              バイト・インターンどうする？
            </Link>
```

置き換え後:
```tsx
            <Link
              href="/guide/baito"
              className="flex items-center gap-2 px-4 py-2 border border-rule hover:border-ink/40 text-sm font-bold text-ink hover:text-ink transition-colors"
            >
              <Briefcase className="w-4 h-4" aria-hidden="true" />
              バイト・インターンどうする？
            </Link>
```

- [ ] **Step 16: `app/guide/circle/page.tsx`内の`/baito`系リンク2箇所を更新する**

1箇所目（バナーCTA）:

置き換え前:
```tsx
            <Link
              href="/baito/simulator"
              className="shrink-0 inline-flex items-center gap-2 bg-seal text-paper hover:bg-seal/90 transition-colors px-6 py-3 font-bold text-sm whitespace-nowrap"
            >
              シミュレートしてみる
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
```

置き換え後:
```tsx
            <Link
              href="/guide/baito/simulator"
              className="shrink-0 inline-flex items-center gap-2 bg-seal text-paper hover:bg-seal/90 transition-colors px-6 py-3 font-bold text-sm whitespace-nowrap"
            >
              シミュレートしてみる
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
```

2箇所目（他のガイドへ）:

置き換え前:
```tsx
            <Link
              href="/baito"
              className="flex items-center gap-2 px-4 py-2 border border-rule hover:border-ink/40 text-sm font-bold text-ink transition-colors"
            >
              <Briefcase className="w-4 h-4" aria-hidden="true" />
              バイト・インターンどうする？
            </Link>
```

置き換え後:
```tsx
            <Link
              href="/guide/baito"
              className="flex items-center gap-2 px-4 py-2 border border-rule hover:border-ink/40 text-sm font-bold text-ink transition-colors"
            >
              <Briefcase className="w-4 h-4" aria-hidden="true" />
              バイト・インターンどうする？
            </Link>
```

- [ ] **Step 17: `app/guide/money/page.tsx`内の`/baito`系リンク3箇所を更新する**

1箇所目（シミュレーター送客）:

置き換え前:
```tsx
                <Link href="/baito/simulator" className="text-ink font-bold underline ml-1">
                  シミュレーターで試算してみる →
                </Link>
```

置き換え後:
```tsx
                <Link href="/guide/baito/simulator" className="text-ink font-bold underline ml-1">
                  シミュレーターで試算してみる →
                </Link>
```

2箇所目（バナーCTA）:

置き換え前:
```tsx
          <Link
            href="/baito/simulator"
            className="shrink-0 inline-flex items-center gap-2 bg-seal text-paper hover:bg-seal/90 transition-colors px-8 py-4 font-black text-base whitespace-nowrap"
          >
            シミュレートしてみる
            <ArrowRight className="w-5 h-5" aria-hidden="true" />
```

置き換え後:
```tsx
          <Link
            href="/guide/baito/simulator"
            className="shrink-0 inline-flex items-center gap-2 bg-seal text-paper hover:bg-seal/90 transition-colors px-8 py-4 font-black text-base whitespace-nowrap"
          >
            シミュレートしてみる
            <ArrowRight className="w-5 h-5" aria-hidden="true" />
```

3箇所目（他のガイドへ）:

置き換え前:
```tsx
            <Link
              href="/baito"
              className="flex items-center gap-2 px-4 py-2 border border-rule hover:border-ink/40 text-sm font-bold text-ink transition-colors"
            >
              <Briefcase className="w-4 h-4" aria-hidden="true" />
              バイト・インターンどうする？
            </Link>
```

置き換え後:
```tsx
            <Link
              href="/guide/baito"
              className="flex items-center gap-2 px-4 py-2 border border-rule hover:border-ink/40 text-sm font-bold text-ink transition-colors"
            >
              <Briefcase className="w-4 h-4" aria-hidden="true" />
              バイト・インターンどうする？
            </Link>
```

- [ ] **Step 18: 型チェック・lint・テストを実行する**

Run: `npx tsc --noEmit`
Expected: エラー無し

Run: `npx eslint app/guide/baito/page.tsx app/guide/baito/layout.tsx app/guide/baito/simulator/page.tsx app/guide/baito/simulator/layout.tsx app/guide/credits/page.tsx app/guide/study-abroad/page.tsx app/guide/living-alone/page.tsx app/guide/circle/page.tsx app/guide/money/page.tsx components/Footer.tsx components/home/CampusLifeEntries.tsx app/guide/page.tsx`
Expected: エラー無し（`next lint`のworktree特有のプラグイン競合は無視してよい）

Run: `npm test`
Expected: 全件PASS

- [ ] **Step 19: コミット**

```bash
git add -A app/baito app/guide/baito next.config.ts app/sitemap.ts components/Footer.tsx components/home/CampusLifeEntries.tsx app/guide/page.tsx app/guide/credits/page.tsx app/guide/study-abroad/page.tsx app/guide/living-alone/page.tsx app/guide/circle/page.tsx app/guide/money/page.tsx
git commit -m "$(cat <<'EOF'
feat(guide): /baito・/baito/simulator を /guide/baito 配下へ移動（308リダイレクト付き）

/guide構造統一の一環として、独立ルートだった/baito・/baito/simulatorを
app/guide/baito配下へ移動し、パンくずを追加。旧URLはnext.config.tsの
redirects()で恒久リダイレクト(308)する。シミュレーターのシェア画像・
共有URLにハードコードされていた旧URLも更新し、共有URLはSITE_URL定数
参照に直した。canonical/OGP/sitemap/Footer/CampusLifeEntries/GUIDE_PAGES/
credits・study-abroad・living-alone・circle・money内の相互リンクをすべて
新URLに更新した。
EOF
)"
```

---

### Task 4: `components/AppShell.tsx` の後始末

**Files:**
- Modify: `components/AppShell.tsx`

**Interfaces:**
- Consumes: なし
- Produces: なし

Task 2・3で`/gpa`・`/baito`が`/guide`配下に統合されたため、`STUDENT_PATHS`内の個別の`"/baito"`エントリと、nav項目の`matchPrefixes`内の`"/baito"`・`"/gpa"`は冗長になる（`"/guide"`一本でカバーされる）。

- [ ] **Step 1: `STUDENT_PATHS`から`"/baito"`を削除する**

置き換え前:
```tsx
const STUDENT_PATHS = [
  "/",
  "/search",
  "/classinfo",
  "/schedule",
  "/mypage",
  "/timeline",
  "/baito",
  "/guide",
  "/gpa",
];
```

置き換え後:
```tsx
const STUDENT_PATHS = [
  "/",
  "/search",
  "/classinfo",
  "/schedule",
  "/mypage",
  "/timeline",
  "/guide",
];
```

- [ ] **Step 2: nav項目の`matchPrefixes`を簡略化する**

`PRIMARY_NAV_LINKS`側:

置き換え前:
```tsx
  { href: "/guide", label: "新入生へ", Icon: BookOpen, matchPrefixes: ["/guide", "/baito", "/gpa"] },
];

const MOBILE_NAV_LINKS: NavItem[] = [
```

置き換え後:
```tsx
  { href: "/guide", label: "新入生へ", Icon: BookOpen, matchPrefixes: ["/guide"] },
];

const MOBILE_NAV_LINKS: NavItem[] = [
```

`MOBILE_NAV_LINKS`側:

置き換え前:
```tsx
  { href: "/guide", label: "新入生へ", Icon: BookOpen, matchPrefixes: ["/guide", "/baito", "/gpa"] },
  { href: "/mypage", label: "マイページ", Icon: User, matchPrefixes: ["/mypage"] },
];
```

置き換え後:
```tsx
  { href: "/guide", label: "新入生へ", Icon: BookOpen, matchPrefixes: ["/guide"] },
  { href: "/mypage", label: "マイページ", Icon: User, matchPrefixes: ["/mypage"] },
];
```

- [ ] **Step 3: 型チェック・lint・テストを実行する**

Run: `npx tsc --noEmit`
Expected: エラー無し

Run: `npx eslint components/AppShell.tsx`
Expected: エラー無し

Run: `npm test`
Expected: 全件PASS

- [ ] **Step 4: コミット**

```bash
git add components/AppShell.tsx
git commit -m "$(cat <<'EOF'
chore(nav): /baito・/gpa移動に伴いAppShell.tsxの冗長な参照を整理

/guide構造統一で/baito・/gpaが/guide配下に統合されたため、
STUDENT_PATHSの個別"/baito"エントリと、nav項目のmatchPrefixes内の
"/baito"・"/gpa"を削除し"/guide"一本に統一した。動作は変わらない
（isPathActive・isStudentPathともにprefix一致のため/guide配下の
サブパスは既に"/guide"だけでカバーされている）。
EOF
)"
```

---

### Task 5: ブラウザでの目視確認

**Files:** なし（コード変更を伴わない検証タスク）

- [ ] **Step 1: 開発サーバーを起動する**

Run: `netstat -ano | findstr :3000`（先客プロセスが無いことを確認）
worktree直下に`.env.local`が無い場合はメインチェックアウトからコピーする（gitignore対象、コミットしない）:
```bash
cp <メインリポジトリのパス>/.env.local ./.env.local
```
Run: `npm run dev`（バックグラウンドで起動。**このタスク中は`npm run build`を実行しない**）

- [ ] **Step 2: 旧URLのリダイレクトを確認する**

claude-in-chromeで以下に順にアクセスし、それぞれ308（Next.jsの開発サーバーでは実質的にリダイレクト後のURLへ遷移することで確認できる）で新URLへ遷移することを確認する：
- `http://localhost:3000/gpa` → `http://localhost:3000/guide/gpa`
- `http://localhost:3000/baito` → `http://localhost:3000/guide/baito`
- `http://localhost:3000/baito/simulator` → `http://localhost:3000/guide/baito/simulator`
- クエリ文字列付き：`http://localhost:3000/baito?tag=%E6%9C%AA%E7%B5%8C%E9%A8%93OK` のようなクエリ付きURLでアクセスし、リダイレクト後も`?tag=...`が新URL側に保持されていること（保持されない場合は既知のリスクとして報告し、次のステップには進まず一旦立ち止まって報告する）

- [ ] **Step 3: 新URLの表示を確認する**

- `/guide/gpa`：パンくず（ホーム→新入生ガイド→GPA計算機）が表示され、計算機が動作すること
- `/guide/baito`：パンくず（ホーム→新入生ガイド→バイト・インターンどうする？）が表示され、求人一覧が表示されること
- `/guide/baito/simulator`：「バイト・インターン」への戻りリンクが`/guide/baito`を指していること。シミュレーターを最後まで実行し、シェア画像・シェアボタンのURLが新URLになっていること（`javascript_tool`でcanvasの内容や共有ボタンのリンク先を確認するか、シェアボタン押下前のURLをネットワークタブ等で確認する）

- [ ] **Step 4: 既存5ページのパンくずが変わっていないことを確認する**

`/guide/circle`・`/guide/credits`・`/guide/living-alone`・`/guide/study-abroad`・`/guide/money`を開き、パンくずの見た目（文言・下線・矢印間隔）がTask 1実施前とピクセル差分が無いことを確認する。

- [ ] **Step 5: `/guide`ハブとクロスリンクを確認する**

- `/guide`ハブのカード一覧から「バイト・インターンどうする？」「GPA」をクリックし、それぞれ`/guide/baito`・`/guide/gpa`に遷移すること
- `/guide/credits`・`/guide/study-abroad`・`/guide/living-alone`・`/guide/circle`内の「他のガイドも読む」等のリンクが新URLを指していること
- フッター・トップページの「大学生活の疑問もここで解消」セクションのリンクが新URLを指していること

- [ ] **Step 6: サイトマップを確認する**

`http://localhost:3000/sitemap.xml`を開き、`/guide/gpa`・`/guide/baito`・`/guide/baito/simulator`が含まれ、`/gpa`・`/baito`・`/baito/simulator`（旧URL）が含まれていないことを確認する。

- [ ] **Step 7: 開発サーバーを停止する**

Run: `netstat -ano | findstr ":3000"`でPIDを確認し、`Stop-Process -Id <PID> -Force`で実プロセスを終了する。

問題が見つかった場合はここで修正し、直前のタスクのコミットに追加コミットを積む（`--amend`はしない）。問題が無ければこのタスクはコミット不要（コード変更が無いため）。

---

## 環境上の既知の問題

このplanをsuperpowers:subagent-driven-developmentで実行する場合、`.claude/worktrees/`配下のworktreeでは`next lint`（および`npx eslint`をworktree内で実行した場合）が`ESLint couldn't determine the plugin "@next/next" uniquely`で失敗することがある。worktreeが親リポジトリの内側にネストしているため、worktree自身の`node_modules`と親リポジトリの`node_modules`の両方から`@next/eslint-plugin-next`が読み込まれてしまうのが原因で、変更内容とは無関係な環境要因（Navbar刷新のTask 3・最終レビュー時に確認済み）。型チェック（`tsc --noEmit`）とテスト（`npm test`）が通っていれば、lintのこのエラーはブロッカーとして扱わなくてよい。
