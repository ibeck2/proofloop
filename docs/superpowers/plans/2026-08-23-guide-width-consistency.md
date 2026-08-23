# `/guide`系ページ幅の統一 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/guide/gpa`と`/guide/baito`の幅を、他の`/guide/*`コンテンツページ（credits/money/living-alone/circle/study-abroad）と揃える。

**Architecture:** CSSクラス（Tailwindの`max-w-*`）のみの変更。ロジック・データフェッチ・型の変更は一切ない。

**Tech Stack:** Next.js 15 App Router / TypeScript / Tailwind CSS

## Global Constraints

- デザイントークン・6色ルールに影響する変更ではない（幅のみ）。新しいクラス体系は導入しない。
- `app/guide/gpa/page.tsx`・`app/guide/baito/page.tsx`以外のファイルは変更しない。
- ロジック・JSX構造・テキスト内容は変更しない。`className`の変更、および`app/guide/gpa/page.tsx`ではラップ用の`<div>`追加のみ。
- 参照spec: `docs/superpowers/specs/2026-08-23-guide-width-consistency-design.md`

---

### Task 1: `/guide/gpa`と`/guide/baito`の幅をコンテンツ系ページと揃える

**Files:**
- Modify: `app/guide/gpa/page.tsx`
- Modify: `app/guide/baito/page.tsx`

**Interfaces:** なし（他タスクからの依存/被依存は無い。単独タスクとして完結する）。

- [ ] **Step 1: `app/guide/gpa/page.tsx`の外枠を`max-w-[1200px]`に変更し、本文を内側`max-w-3xl`でラップする**

現状（92〜247行目）:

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
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(appJsonLd) }}
        />

        <h1 className="font-mincho text-3xl font-bold text-ink sm:text-4xl">
          GPA計算機｜大学別の換算方式に対応
        </h1>
        <p className="mt-4 text-base leading-relaxed text-graphite">
          ...
        </p>

        <div className="mt-10">
          <GpaCalculatorClient />
        </div>

        {/* ── 解説：換算方式が大学ごとに違う理由 ───────── */}
        <section className="mt-16">
          ...
        </section>

        {/* ── 対応大学と出典 ───────────────────── */}
        <section className="mt-12">
          ...
        </section>

        {/* ── FAQ ───────────────────────────── */}
        <section className="mt-12">
          ...
        </section>

        {/* ── 関連ページ ───────────────────────── */}
        <section className="mt-12 border-t border-rule pt-8">
          ...
        </section>
      </main>
    </div>
  );
```

変更後（構造のみを示す。`...`の中身は一切変更しない — 既存のJSXをそのまま`<div className="mx-auto max-w-3xl">`の内側に移動するだけ）:

```tsx
  return (
    <div className="bg-paper text-ink min-h-screen font-body">
      <main className="mx-auto w-full max-w-[1200px] px-6 py-12 md:py-20">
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
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(appJsonLd) }}
        />

        <div className="mx-auto max-w-3xl">
          <h1 className="font-mincho text-3xl font-bold text-ink sm:text-4xl">
            GPA計算機｜大学別の換算方式に対応
          </h1>
          <p className="mt-4 text-base leading-relaxed text-graphite">
            ...
          </p>

          <div className="mt-10">
            <GpaCalculatorClient />
          </div>

          {/* ── 解説：換算方式が大学ごとに違う理由 ───────── */}
          <section className="mt-16">
            ...
          </section>

          {/* ── 対応大学と出典 ───────────────────── */}
          <section className="mt-12">
            ...
          </section>

          {/* ── FAQ ───────────────────────────── */}
          <section className="mt-12">
            ...
          </section>

          {/* ── 関連ページ ───────────────────────── */}
          <section className="mt-12 border-t border-rule pt-8">
            ...
          </section>
        </div>
      </main>
    </div>
  );
```

具体的な変更点は2つだけ:
1. `<main>`の`className`を`"mx-auto w-full max-w-3xl px-6 py-12 md:py-20"`から`"mx-auto w-full max-w-[1200px] px-6 py-12 md:py-20"`に変更する（`max-w-3xl` → `max-w-[1200px]`のみの差分、他のクラスは変えない）。
2. `<h1>`から4つ目の`<section>`（関連ページ）の閉じタグまで（現ファイルの112〜246行目に相当する範囲全体）を、新しく追加する`<div className="mx-auto max-w-3xl">`で1つに包む。この`<div>`は`<Breadcrumb>`・2つの`<script>`タグより後、`</main>`より前に置く。中身のJSX・テキスト・propsは一切変更しない。

**この変更をする理由（Whyコメントは書かない。実装者向けの背景情報のみ）:** `GpaCalculatorClient`の内部フォーム（`大学を選ぶ`のセレクトボックス等）は`w-full`で幅いっぱいに伸びる作りのため、外枠だけ広げてこの`<div>`を追加しないと、セレクトボックスが不自然に横長になる。

- [ ] **Step 2: `app/guide/baito/page.tsx`の内側見出しセクションを`max-w-3xl`に変更する**

現状（371行目付近）:

```tsx
        {/* ── Hero ── */}
        <section className="flex flex-col gap-6 max-w-2xl">
```

変更後:

```tsx
        {/* ── Hero ── */}
        <section className="flex flex-col gap-6 max-w-3xl">
```

`max-w-2xl`を`max-w-3xl`に変更するのみ。他のクラス・中身は変更しない。

- [ ] **Step 3: 型チェックとテストを実行する**

Run: `npx tsc --noEmit`
Expected: エラーなし（クラス名変更とラップ用divの追加のみのため、型エラーは発生しない見込み）

Run: `npm test`
Expected: 既存の全テストが通過する（このタスクはロジックを変更しないため、既存テストへの影響は無い見込み）

- [ ] **Step 4: ブラウザで目視確認する**

開発サーバーが起動していなければ起動する:

Run: `netstat -ano | findstr :3000` でPIDが無いことを確認してから `npm run dev`

以下をブラウザで確認する:

1. **`/guide/gpa`をデスクトップ幅（1400px程度）で開く**
   - Breadcrumb・h1の開始位置が`/guide/money`や`/guide/credits`と揃っていること（左端の余白が同じであること）
   - GPA計算機のセレクトボックス・入力欄が不自然に横長になっていないこと（本文が`max-w-3xl`に収まっていること）
   - 「対応している大学と出典」の表がはみ出さず、レイアウトが崩れていないこと

2. **`/guide/baito`をデスクトップ幅で開く**
   - Hero見出し文（h1・リード文）の右端が、`/guide/money`のHero文の右端とほぼ同じ位置になっていること（`max-w-2xl`→`max-w-3xl`の差が見た目に反映されていること）
   - 下の「シミュレーター導線」バナー等、他のセクションの幅に変化が無いこと（Hero以外は今回変更していないため）

3. **`/guide/gpa`と`/guide/baito`をモバイル幅（375px）で開く**
   - 横スクロールが発生しないこと
   - テキスト・入力欄・ボタンがはみ出さず、折り返しが不自然でないこと
   - `/guide/gpa`のFAQ・表セクションがモバイルでも問題なく表示されること（表は既存の`overflow-x-auto`によりモバイルでも横スクロール吸収されるはずだが、実際に確認する）

問題が見つかった場合はここで修正する。問題が無ければ、確認後に開発サーバーを停止する:

Run: `netstat -ano | findstr :3000` でPIDを確認し、`Stop-Process -Id <PID> -Force`で終了する。

- [ ] **Step 5: コミット**

```bash
git add app/guide/gpa/page.tsx app/guide/baito/page.tsx
git commit -m "fix(guide): /guide/gpa・/guide/baitoの幅を他のguide系ページと統一"
```
