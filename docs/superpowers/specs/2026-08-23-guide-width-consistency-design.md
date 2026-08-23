# `/guide`系ページ幅の統一 設計

## 背景

`/guide/gpa`と`/guide/baito`が、他の`/guide/*`コンテンツページ（`/guide/credits`・`/guide/money`・`/guide/living-alone`・`/guide/circle`・`/guide/study-abroad`）と比べて幅が微妙に異なり、体感として違和感があるという指摘があった。

コードとブラウザでの実機確認により、原因は以下と特定した：

- `/guide/gpa`：外枠`<main>`が`max-w-3xl`（768px）。他の兄弟ページは`max-w-[1200px]`。実機で見ると全体が窮屈に見える。
- `/guide/baito`：外枠自体は他ページと同じ`max-w-[1200px]`だが、内側の見出し（h1・リード文）を包む`<section>`だけ`max-w-2xl`（672px）になっている。credits/money/living-alone/circle/study-abroadの5ページはこの内側セクションが`max-w-3xl`（768px）で統一されている。baitoだけが唯一の例外。

## 対象範囲

- `app/guide/gpa/page.tsx`
- `app/guide/baito/page.tsx`

対象外（コード変更なし・目視確認のみ）：
- `/guide`ハブ・`/guide/articles`（一覧ページで、内側セクションが`max-w-2xl`なのはトピックページとは構造が異なるため意図的な差である可能性が高い）
- `/mypage`・`/admin`・`(club)`配下：別サブプロジェクトまたはスコープ外

## 変更内容

### 1. `app/guide/gpa/page.tsx`

現状は`<main className="mx-auto w-full max-w-3xl px-6 py-12 md:py-20">`の中にBreadcrumb・JSON-LD・h1・リード文・`<GpaCalculatorClient />`・解説セクション群が直接並んでいる。

他の`/guide/*`コンテンツページの共通パターン（外枠`max-w-[1200px]`＋本文だけ内側で`max-w-3xl`に絞る2段構え）に合わせる：

- `<main>`のクラスを`max-w-3xl` → `max-w-[1200px]`に変更する。
- Breadcrumbは外枠（1200px）のまま据え置く（credits等の兄弟ページも、Breadcrumbは1200px幅の外枠直下に置かれている）。
- h1・リード文・`<GpaCalculatorClient />`・解説セクション群（`なぜ大学ごとに...`以下）は、新しく追加する`<div className="max-w-3xl">`（または`<section>`）で1つに包み、本文の可読性（1行の長さ）を現状のまま維持する。

### 2. `app/guide/baito/page.tsx`

内側の見出しセクション：

```tsx
<section className="flex flex-col gap-6 max-w-2xl">
```

を

```tsx
<section className="flex flex-col gap-6 max-w-3xl">
```

に変更する。他の変更は不要（外枠は既に`max-w-[1200px]`で兄弟ページと一致している）。

## 確認方法

- デスクトップ幅（既存の実機確認で使った1510px相当）とモバイル幅（375px）の両方で、ブラウザで目視確認する。
- レイアウト崩れ（テキストの意図しない折り返し・要素のはみ出し）が無いことを確認する。
- `npm test`・`npx tsc --noEmit`が通ることを確認する（ロジック変更は無いため影響は無い見込みだが、念のため実行する）。
