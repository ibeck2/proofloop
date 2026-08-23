# /guide 構造統一 設計（2026-08-23）

> UI全面改善プロジェクトの第2弾（Navbar刷新 → **/guide構造統一** → /admin記事CMS）。
> 第1弾（`docs/superpowers/specs/2026-08-23-navbar-renewal-design.md`）で`components/AppShell.tsx`の`STUDENT_PATHS`に`/guide`・`/gpa`を追加済み。本specはその続きとして、`/baito`・`/gpa`のURL自体を`/guide`配下へ移動し、`/guide`配下ページの作り（パンくず）を統一する。

## 背景・課題

- `/guide`ハブ（`app/guide/page.tsx`）は「新入生ガイド」として8項目（バイト・就活・留学・単位・サークル・お金・一人暮らし・GPA）を並べているが、実際のURLは`/guide/credits`・`/guide/money`のように`/guide`配下にあるものと、`/baito`・`/gpa`のように独立した最上位ルートにあるものが混在している。
- `/guide`配下の既存5ページ（circle・credits・living-alone・study-abroad・money）は「ホーム→新入生ガイド→ページ名」のパンくずをそれぞれインラインJSXでコピペ実装しており、`/baito`・`/gpa`にはこのパンくず自体が無い。
- `/gpa`はCLAUDE.mdで「主要SEO施策」と明記されている集客ページであり、URL変更はSEO上のリスクを伴う。移動する場合は308（permanent）リダイレクトと、canonical/OGP/sitemap/内部リンクの一式更新が必須。

## 方針

**URLを実際に`/guide/baito`・`/guide/gpa`へ移動する。** 旧URLからは`next.config.ts`の`redirects()`で308リダイレクトする（既存の`/companydashborad`→`/companydashboard`と同じパターン）。合わせて、`/guide`配下7ページ（既存5＋今回追加2）でパンくずを共通コンポーネント化する。

## 1. 共通パンくずコンポーネント

`components/guide/Breadcrumb.tsx`を新設する。

```tsx
type BreadcrumbItem = { label: string; href?: string };
// items: 表示順の配列。href省略時はリンクなし（=現在地）として太字表示。
```

- 既存の5ページの見た目（`text-xs text-graphite -mb-10`、区切りは`ChevronRight`、現在地は`text-ink font-bold`）をそのまま踏襲し、ピクセル差分が出ない実装にする（`Fragment`で各要素をフラットに並べ、親の`gap-2`がそのまま効くようにする）。
- 対象は`/guide`直下7ページ（circle・credits・living-alone・study-abroad・money・baito・gpa）。`study-abroad/recommend`の3階層パンくず（スタイルも異なる）は対象外・変更しない。
- 既存5ページのインラインパンくずをこのコンポーネント呼び出しに置き換える。

## 2. `/gpa` → `/guide/gpa`

- `app/gpa/`配下（`page.tsx`・`GpaCalculatorClient.tsx`・`GradeTotalsInput.tsx`・`MetricResultPanel.tsx`・`ScaleInfoPanel.tsx`）をディレクトリごと`app/guide/gpa/`へ移動する。相対import・`lib/gpa/`への参照はパスを跨がないため変更不要。
- `page.tsx`のmetadata内`SITE_URL}/gpa`を`SITE_URL}/guide/gpa`に更新（canonical・OGP）。
- パンくず（ホーム→新入生ガイド→GPA計算機）を追加。
- `next.config.ts`に恒久リダイレクトを追加：
  ```ts
  { source: "/gpa", destination: "/guide/gpa", permanent: true }
  ```
- 参照更新：
  - `app/sitemap.ts`（`/gpa`→`/guide/gpa`）
  - `components/Footer.tsx`（`href: "/gpa"`）
  - `components/home/CampusLifeEntries.tsx`（`href: "/gpa"`）
  - `app/guide/page.tsx`のGUIDE_PAGES配列（GPA項目の`href`）
  - `app/guide/credits/page.tsx`内の`/gpa`リンク3箇所（L519, 579, 624）
  - `app/guide/credits/page.tsx`のコメント（L196、`/gpa`という表記のみの言及）

## 3. `/baito`（+`/baito/simulator`）→ `/guide/baito`（+`/guide/baito/simulator`）

- `app/baito/`配下（`page.tsx`・`layout.tsx`・`simulator/page.tsx`・`simulator/layout.tsx`）をディレクトリごと`app/guide/baito/`へ移動する。
- 両`layout.tsx`のmetadata内`SITE_URL}/baito`・`SITE_URL}/baito/simulator`を`/guide/baito`・`/guide/baito/simulator`に更新。
- `page.tsx`にパンくず（ホーム→新入生ガイド→バイト・インターンどうする？）を追加。`simulator/page.tsx`にはパンくずを追加しない——既存で`/baito`への「戻る」リンク（L516）を独自に持っており、診断系サブページの導線として十分に機能している。`study-abroad/recommend`は3階層パンくずを持つ別パターン（スコープ外、上述）であり、`baito/simulator`をそれに合わせて新規にパンくず化することもしない。
- **見つかった追加対応箇所**：`app/baito/simulator/page.tsx`内、シミュレーター結果のシェア画像を生成する処理で
  - Canvasに描画している透かし文字列 `"proofloop.jp/baito/simulator"`（L315）
  - X（Twitter）共有用にエンコードしている `"https://proofloop.jp/baito/simulator"`（L464）

  の2箇所を`"proofloop.jp/guide/baito/simulator"`・`"https://proofloop.jp/guide/baito/simulator"`に更新する。ここはSITE_URL定数を使わずハードコードされた文字列のため、単純なリンクのgrepでは見つからない。見落とすと生成されたシェア画像・シェア投稿が旧URL（リダイレクトは効くので致命的ではないが古いURLのまま）になる。
- `page.tsx`内の自己参照リンク（`/baito?${searchParams}`等）・`simulator/page.tsx`内の`/baito`への戻りリンクも`/guide/baito`に更新。
- `next.config.ts`に恒久リダイレクトを2本追加：
  ```ts
  { source: "/baito", destination: "/guide/baito", permanent: true },
  { source: "/baito/simulator", destination: "/guide/baito/simulator", permanent: true },
  ```
- 参照更新：
  - `app/sitemap.ts`（`/baito`・`/baito/simulator`）
  - `components/Footer.tsx`（`href: "/baito"`）
  - `components/home/CampusLifeEntries.tsx`（`href: "/baito"`）
  - `app/guide/page.tsx`のGUIDE_PAGES配列（バイト・インターン項目の`href`）
  - `app/guide/credits/page.tsx`（L726、`/baito`リンク1箇所）
  - `app/guide/study-abroad/page.tsx`（L399、`/baito`リンク1箇所）
  - `app/guide/living-alone/page.tsx`（L497, 597, 628、`/baito`系リンク3箇所）
  - `app/guide/circle/page.tsx`（L327, 388、`/baito`系リンク2箇所）

## 4. `components/AppShell.tsx`の後始末

サブプロジェクト1で`STUDENT_PATHS`に`/guide`を追加済み。`/baito`・`/gpa`が`/guide`配下に統合された後は、`STUDENT_PATHS`内の個別の`"/baito"`エントリと、nav項目（`PRIMARY_NAV_LINKS`・`MOBILE_NAV_LINKS`の「新入生へ」）の`matchPrefixes: ["/guide", "/baito", "/gpa"]`はどちらも冗長になる（`/guide`一本でカバーされる）。

- `STUDENT_PATHS`から`"/baito"`を削除（`"/gpa"`は元々サブプロジェクト1で追加していないため、`"/guide"`だけが残る形になる）
- `matchPrefixes`を`["/guide"]`のみに簡略化

これは動作を変えない整理であり、リダイレクト後は`/baito`・`/gpa`にアクセスが来ること自体が無くなるため安全に削除できる。

## スコープ外

- `/guide`ハブページ（`app/guide/page.tsx`）自体のカード一覧デザイン・並び順の変更は行わない（`href`のみ変更）。
- `study-abroad/recommend`のパンくずは共通コンポーネント化しない（3階層・スタイルが異なり、今回のスコープ外）。
- コンテンツ・コピーの変更は行わない（構造・URLの統一のみ）。
- `/admin`記事CMS（サブプロジェクト3）は別spec。

## 影響範囲・テスト方針

- 変更ファイル数は多いが、大半は「文字列としてのURL置換」（href・canonical・OGP・sitemap）であり、ロジック変更を伴うのは新設`Breadcrumb`コンポーネントのみ。
- `npm test`はこの変更で影響を受けるロジックを含まない見込み（`lib/`配下は無変更）が、念のため実行して既存テストを壊していないか確認する。
- 実装後、ブラウザ（claude-in-chrome）で以下を目視確認する：
  - 旧URL（`/baito`・`/baito/simulator`・`/gpa`、クエリ文字列付きの場合も含む）が新URLへ308リダイレクトされること
  - 新URL（`/guide/baito`・`/guide/baito/simulator`・`/guide/gpa`）が正しく表示され、パンくずが正しいこと
  - `/guide`ハブ・各既存ガイドページからのリンクがすべて新URLを指していること
  - シミュレーターのシェア画像・共有ボタンのURLが新URLになっていること
  - `app/sitemap.ts`が生成するURL一覧に新URLが含まれ旧URLが含まれないこと
