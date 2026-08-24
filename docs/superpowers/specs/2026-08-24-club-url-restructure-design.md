# `/club*` → `/club/xxx` URL統一 設計

## 背景

学生団体管理画面（`/clubdashboard`・`/clubfinance`・`/clubtasks`等）は、`app/(club)/layout.tsx`＋`components/ClubSidebar.tsx`によって既に視覚的な共通シェル（サイドバー・タイトル帯・背景）を持っているが、URL構造上は各ページが`/clubXXX`という独立した接頭辞付きの単語として並んでおり、サイト構造としては「団体管理機能ひとまとまり」に見えない。

`/guide/baito`・`/guide/gpa`のURL移行（2026-08-23実施済み）と同じ考え方で、既存セグメント名をそのまま`/club/`という共通の名前空間の下へ移動する。

## 対象ルート（13区分・計16ページ）

| 旧URL | 新URL |
|---|---|
| `/clubdashboard` | `/club/dashboard` |
| `/clubdashboard/reviews` | `/club/dashboard/reviews` |
| `/clubats` | `/club/ats` |
| `/clubevents` | `/club/events` |
| `/clubfinance` | `/club/finance` |
| `/clubfinance/budget` | `/club/finance/budget` |
| `/clubfinance/report` | `/club/finance/report` |
| `/clubfinance/settings` | `/club/finance/settings` |
| `/clubmessages` | `/club/messages` |
| `/clubphotos` | `/club/photos` |
| `/clubposts` | `/club/posts` |
| `/clubprofile` | `/club/profile` |
| `/clubschedule` | `/club/schedule` |
| `/clubschedule/[id]` | `/club/schedule/[id]` |
| `/clubsettings/members` | `/club/settings/members` |
| `/clubtasks` | `/club/tasks` |

対象外：`app/(club)/layout.tsx`・`components/ClubSidebar.tsx`（route group自体・共通シェル。移動先の親になるだけで場所は変わらない）。`middleware.ts`（`/club*`に固有の処理を持たないため変更不要）。トップレベルに存在する未追跡の空ディレクトリ（`app/clubdashboard`等、別件のローカル残骸）。

## 実装方針

### 1. ディレクトリ移動

各ルートディレクトリを`git mv`で`app/(club)/club/<新セグメント>/`へ移動する。ページと同居しているコンポーネントファイル（例：`clubdashboard/ClubDashboardContent.tsx`・`clubdashboard/OrganizationProfileForm.tsx`）もディレクトリごと一緒に移動する。ロジック・JSXの中身は変更しない。

### 2. 恒久リダイレクト

`next.config.ts`の`redirects()`に、既存の`/gpa`→`/guide/gpa`と同じパターン（`permanent: true`の308）で全16エントリを追加する。動的セグメントを持つ`/clubschedule/[id]`は`source: "/clubschedule/:id"`の形でマッチさせる。

### 3. 参照箇所の更新

洗い出し済みの参照元（コード内の文字列としてのパス）を新URLに置き換える。ロジック変更は行わない、パス文字列の置き換えのみ。

- `components/ClubSidebar.tsx`：`CLUB_NAV_LINKS`配列の`href`値（10箇所）
- クラブ内の相互リンク：`app/(club)/clubats/page.tsx`・`app/(club)/clubdashboard/ClubDashboardContent.tsx`・`app/(club)/clubmessages/page.tsx`・`app/(club)/clubschedule/[id]/page.tsx`（いずれも移動後のファイルパスで更新する）
- 外部からの導線：`app/claim/[token]/page.tsx`・`app/mypage/selection/[id]/page.tsx`・`components/ClubCard.tsx`
- `app/manual/page.tsx`：運営マニュアルのリンク集（10箇所）
- `app/for-clubs/page.tsx`：学生団体向けLPのモックアップ表示パス文字列（4箇所、実際のリンクではなく表示用テキスト）
- `app/robots.ts`：クロール禁止リストのパス（8エントリ）
- メール本文内リンク：`app/api/emails/claim/route.ts`・`app/api/emails/schedule-notification/route.ts`・`app/api/emails/task-notification/route.ts`・`components/ChatRoom.tsx`（チャット通知の深リンクURL生成）

`components/AppShell.tsx`は`ClubSidebar.tsx`から`CLUB_NAV_LINKS`をimportして再利用しているだけで、パスを自前でハードコードしていないため、`ClubSidebar.tsx`側の更新だけで両方（デスクトップサイドバー・モバイルドロワー）に反映される。

`lib/organizationMembers.ts`の`withOrgIdQuery`・`contexts/ClubOrganizationContext.tsx`の`withOrgQuery`はパス文字列を受け取って`?orgId=`を付与するだけの純粋なヘルパーで、パスの中身に依存しない。呼び出し側の引数（パス文字列）を新URLに置き換えれば、ヘルパー自体の変更は不要。

## 確認方法

- デスクトップ・モバイル双方でサイドバー／ドロワーの全項目をクリックし、新URLへ正しく遷移することを確認する。
- 旧URL（例：`/clubdashboard`）に直接アクセスし、308リダイレクトで新URL（`/club/dashboard`）へ転送されることを確認する。
- `npm test`・`npx tsc --noEmit`が通ることを確認する。
