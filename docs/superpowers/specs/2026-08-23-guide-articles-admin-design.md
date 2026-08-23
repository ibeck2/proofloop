# /admin 記事アップロード機能 設計（2026-08-23）

> UI全面改善プロジェクトの第3弾（Navbar刷新 → /guide構造統一 → **/admin記事アップロード機能**）。
> 今後のSEO・AIO対策された量産記事を、コードのベタ打ちではなく管理画面から`/guide/xxx`配下の動的ページとして投入できるようにする。

## 背景・方針転換

`docs/superpowers/specs/2026-07-24-content-pipeline-design.md`（AI記事＋SNS生成ループの設計）は、記事公開の運用として**GitHub Pull Request方式**を採用し、「管理画面を作らない（作る手間に見合わない）」と明記していた。

今回、この方針を**管理画面方式に更新する**。理由：量産記事はコードにベタ打ちすると引き継ぎができなくなる（GitHubに触れない人が記事を入れられない）という、AI生成パイプラインの有無とは独立した問題があるため。AI生成パイプライン（キーワード選定→構成→本文→事実チェック→SNS派生、CLAUDE.md §6・§7）自体は引き続き未実装・別途着手だが、実装された際の記事の**受け皿・公開先**は今回作る管理画面になる（人が生成物をレビューし、この管理画面から入力・公開する）。

`docs/task-board.md`のタスクB「未決事項」に書かれていた「記事の受け皿ページ構造」「公開判断を誰がどこで行うか」は、本specで両方確定する。

## 1. データモデル

### `guide_articles`テーブル（新規マイグレーション）

| 列 | 型 | 備考 |
| --- | --- | --- |
| `id` | uuid PK | `gen_random_uuid()` |
| `slug` | text UNIQUE NOT NULL | URLの`/guide/[slug]`に使う。既存7ページ（credits/money/living-alone/study-abroad/circle/baito/gpa）と重複不可 |
| `title` | text NOT NULL | |
| `meta_description` | text NOT NULL | OGP/meta description用 |
| `category` | text NOT NULL CHECK | `baito` / `career` / `study-abroad` / `credits` / `circle` / `money` / `living-alone` / `gpa` / `other` の固定値（既存`/guide`ハブのトピックに対応） |
| `body_markdown` | text NOT NULL | 本文（Markdown） |
| `hero_image_url` | text NULL | アイキャッチ画像（Storage URL） |
| `keywords` | text[] NULL | 任意のSEOキーワード |
| `status` | text NOT NULL DEFAULT 'draft' CHECK | `draft` / `published` |
| `author_id` | uuid NULL REFERENCES auth.users(id) | |
| `created_at` / `updated_at` | timestamptz NOT NULL DEFAULT now() | |
| `published_at` | timestamptz NULL | `status`が`published`になった時刻 |

**RLS方針**：
- 公開読み取り（anon・authenticated）：`status = 'published'`の行のみSELECT可
- 管理者（`profiles.role = 'admin'`）：全件のSELECT/INSERT/UPDATE/DELETE可
- CLAUDE.mdに記録済みの過去のRLS事故パターン（`REVOKE ALL FROM PUBLIC`のno-op、列ACL vs テーブルACL、`can_manage_*`フラグを実は誰も参照していない等）を踏まえ、実装時は`migration-safety`スキルに従い、マイグレーション本体を`rls-migration-reviewer`サブエージェントでレビューしてから本番適用する。

### Storageバケット：`guide-article-images`

アイキャッチ画像専用。公開読み取り可、書き込み（INSERT/UPDATE/DELETE）は管理者のみのStorageポリシーを設定する。

## 2. `/admin`側のUI

既存の`/admin`ページ群（`app/admin/jobs/page.tsx`等）と同じパターン（`profiles.role === 'admin'`チェック、一覧→新規/編集のページ構成）に合わせる。

- **`/admin/articles`**：記事一覧。タイトル・カテゴリ・ステータスバッジ（下書き/公開）・更新日時を一覧表示。編集・削除・新規作成への導線。
- **`/admin/articles/new`**・**`/admin/articles/[id]/edit`**：
  - タイトル（入力するとスラッグ候補を自動生成、手動編集可）
  - meta description
  - カテゴリ（セレクト）
  - アイキャッチ画像（アップロード。プレビュー表示、差し替え・削除可）
  - 本文：Markdownテキストエリア＋右側にレンダリング済みプレビュー
  - キーワード（任意、カンマ区切り入力）
  - 「下書き保存」「公開する」（公開時は`status`を`published`にし`published_at`を記録）／公開済み記事は「非公開に戻す」も可能

## 3. 公開側

### `/guide/[slug]`（動的ルート、Server Component）

- `status='published'`の記事のみ表示。下書き・存在しないslugは404（`notFound()`）
- `generateMetadata`で`title`（末尾に「| ProofLoop」を明示。`/guide`配下は`app/guide/layout.tsx`がテンプレートを打ち消すため、サブプロジェクト2で踏んだのと同じ注意点）・`description`（`meta_description`）・`alternates.canonical`（`${SITE_URL}/guide/${slug}`）・`openGraph.images`（`hero_image_url`があれば）を生成
- `export const revalidate = 3600;` によるISR。DBの追加・編集が最大1時間で反映されつつ、静的に近いパフォーマンスを確保する（記事ごとの再デプロイ不要という今回の目的そのもの）
- 本文は`react-markdown`＋`remark-gfm`でレンダリング（生HTML注入は許可しない設定＝`rehype-raw`を使わない。XSSを構造的に防ぐ）
- 見た目は既存`/guide/*`ページと同じ6色トークン・`font-mincho`見出し等のトーンに合わせる。パンくず（ホーム→新入生ガイド→記事タイトル）はサブプロジェクト2で作った`components/guide/Breadcrumb.tsx`を再利用する

### `/guide/articles`（一覧ページ）

- 公開済み記事を新しい順に一覧表示（タイトル・カテゴリ・meta descriptionの抜粋・アイキャッチ画像サムネイル）
- **ナビゲーションには追加しない**（CLAUDE.md §5方針）。URLとして存在し、内部リンク・sitemapの対象にする
- v1ではページネーション・カテゴリ絞り込みUIは実装しない（全件表示）

### `app/sitemap.ts`

`organizations`と同じ動的生成パターンで、公開済み`guide_articles`のURLを追加する。

## 依存追加

- `react-markdown`・`remark-gfm`（新規npm依存）。CLAUDE.mdの「重要な変更（依存追加）は事前承認」方針に基づき、本specでの記載をもって承認済みとする。

## スコープ外（今回やらない・将来の拡張候補）

- 既存7ページ（`/guide/credits`等）への「関連記事」セクション追加（`category`を使った内部リンク強化。将来のSEO施策として別枠）
- 本文中へのインライン画像挿入（v1はアイキャッチ画像1枚のみ。本文内は外部URLの直貼りに対応するのみ）
- `/guide/articles`のページネーション・カテゴリ絞り込みUI
- 管理画面からのプレビュー閲覧（下書きを管理者が本番URLで確認する機能）
- AI記事生成パイプライン本体（`docs/superpowers/specs/2026-07-24-content-pipeline-design.md`のキーワード選定〜本文生成〜事実チェック。今回作るのは生成物の受け皿と公開UIのみ）

## 影響範囲・テスト方針

- 新規マイグレーション（テーブル・RLS・Storageバケット・ポリシー）は`migration-safety`スキル＋`rls-migration-reviewer`サブエージェントでレビュー後、本番適用前にユーザーの明示的な承認を得る（CLAUDE.md「DB・認証・課金は慎重に」方針）
- スラッグ生成・カテゴリバリデーション等のロジックは`lib/`に純粋関数として切り出しvitestでテストする（CLAUDE.md方針）
- 実装後、ブラウザで以下を確認する：管理者としての記事作成〜下書き保存〜公開〜編集〜非公開化の一連の操作、非管理者ユーザーでの`/admin/articles`アクセス拒否、`/guide/[slug]`での公開記事の表示とmeta/OGP、下書きslugへの404、`/guide/articles`一覧、sitemap.xmlへの反映
