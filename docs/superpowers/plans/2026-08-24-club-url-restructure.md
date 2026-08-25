# `/club*` → `/club/xxx` URL統一 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/clubdashboard`・`/clubfinance`等13区分・16ページを`/club/dashboard`・`/club/finance`のように共通の`/club/`名前空間の下へ移動し、旧URLには恒久リダイレクト(308)を設定する。

**Architecture:** `app/(club)/`ルートグループ内のディレクトリを`git mv`で`app/(club)/club/<segment>/`へ物理的に移動する（ロジック・JSXは無変更）。`next.config.ts`の`redirects()`に旧→新のマッピングを追加する。移動によってパスが変わる参照箇所（サイドバーナビ・クラブ内相互リンク・外部からの導線・メール本文内リンク・robots.ts）をパス文字列のみ更新する。

**Tech Stack:** Next.js 15 App Router / TypeScript / Tailwind CSS

## Global Constraints

- ページ・コンポーネントのロジック・JSXの中身は一切変更しない。`git mv`によるファイル移動と、パス文字列の置き換えのみ。
- 新しいデザイントークン・色は追加しない（このプロジェクトはURLのみの変更）。
- 全16ルートに対応する308リダイレクトを`next.config.ts`に追加する（既存の`/gpa`→`/guide/gpa`と同じ`permanent: true`パターン）。
- `app/(club)/layout.tsx`・`components/ClubSidebar.tsx`のコンポーネント構造自体は変更しない（`CLUB_NAV_LINKS`の`href`値のみ更新）。
- `middleware.ts`は変更しない（`/club*`に固有の処理を持たないため対象外）。
- 参照spec: `docs/superpowers/specs/2026-08-24-club-url-restructure-design.md`

---

### Task 1: 全13区分のルートディレクトリを`/club/`配下へ移動する

**Files:**
- Move (via `git mv`): `app/(club)/clubdashboard/` → `app/(club)/club/dashboard/`（`reviews/`サブディレクトリごと）
- Move: `app/(club)/clubats/` → `app/(club)/club/ats/`
- Move: `app/(club)/clubevents/` → `app/(club)/club/events/`
- Move: `app/(club)/clubfinance/` → `app/(club)/club/finance/`（`budget/`・`report/`・`settings/`サブディレクトリごと）
- Move: `app/(club)/clubmessages/` → `app/(club)/club/messages/`
- Move: `app/(club)/clubphotos/` → `app/(club)/club/photos/`
- Move: `app/(club)/clubposts/` → `app/(club)/club/posts/`
- Move: `app/(club)/clubprofile/` → `app/(club)/club/profile/`
- Move: `app/(club)/clubschedule/` → `app/(club)/club/schedule/`（`[id]/`サブディレクトリごと）
- Move: `app/(club)/clubsettings/` → `app/(club)/club/settings/`（`members/`サブディレクトリごと）
- Move: `app/(club)/clubtasks/` → `app/(club)/club/tasks/`
- Modify: `app/(club)/club/profile/page.tsx`（移動後、ディレクトリを跨いだ相対importを1箇所修正する）

**Interfaces:**
- Produces: 新しいルート構造（`/club/dashboard`・`/club/ats`・`/club/events`・`/club/finance`（+`budget`/`report`/`settings`）・`/club/messages`・`/club/photos`・`/club/posts`・`/club/profile`・`/club/schedule`（+`[id]`）・`/club/settings/members`・`/club/tasks`）。後続タスクはこれらの新パスを前提にファイルを編集する。
- Consumes: なし

- [ ] **Step 1: 各ディレクトリを`git mv`で移動する**

リポジトリルートで実行する（`app/(club)/`はディレクトリ名に括弧を含むため、シェルでクォートすること）：

```bash
mkdir -p "app/(club)/club"
git mv "app/(club)/clubdashboard" "app/(club)/club/dashboard"
git mv "app/(club)/clubats" "app/(club)/club/ats"
git mv "app/(club)/clubevents" "app/(club)/club/events"
git mv "app/(club)/clubfinance" "app/(club)/club/finance"
git mv "app/(club)/clubmessages" "app/(club)/club/messages"
git mv "app/(club)/clubphotos" "app/(club)/club/photos"
git mv "app/(club)/clubposts" "app/(club)/club/posts"
git mv "app/(club)/clubprofile" "app/(club)/club/profile"
git mv "app/(club)/clubschedule" "app/(club)/club/schedule"
git mv "app/(club)/clubsettings" "app/(club)/club/settings"
git mv "app/(club)/clubtasks" "app/(club)/club/tasks"
```

- [ ] **Step 2: 移動結果を確認する**

Run: `find "app/(club)/club" -name "page.tsx" | sort`
Expected: 以下の16ファイルが出力される（順不同）:
```
app/(club)/club/ats/page.tsx
app/(club)/club/dashboard/page.tsx
app/(club)/club/dashboard/reviews/page.tsx
app/(club)/club/events/page.tsx
app/(club)/club/finance/budget/page.tsx
app/(club)/club/finance/page.tsx
app/(club)/club/finance/report/page.tsx
app/(club)/club/finance/settings/page.tsx
app/(club)/club/messages/page.tsx
app/(club)/club/photos/page.tsx
app/(club)/club/posts/page.tsx
app/(club)/club/profile/page.tsx
app/(club)/club/schedule/[id]/page.tsx
app/(club)/club/schedule/page.tsx
app/(club)/club/settings/members/page.tsx
app/(club)/club/tasks/page.tsx
```

Run: `find "app/(club)" -maxdepth 1 -type d`
Expected: `app/(club)`と`app/(club)/club`の2つのみ（`clubdashboard`等の旧ディレクトリが残っていないこと）

- [ ] **Step 3: ディレクトリを跨いだ相対importを修正する**

`app/(club)/clubprofile/page.tsx`（移動前）は、当時兄弟ディレクトリだった`clubdashboard/`配下のコンポーネントを相対パスでimportしていた。両方とも`app/(club)/club/`配下へ移動して兄弟関係自体は保たれているが、ディレクトリ名が`clubdashboard`から`dashboard`に変わったため、このimportパスだけは手動で追従させる必要がある（`git mv`では自動的に書き換わらない）。

現状（`app/(club)/club/profile/page.tsx`の1行目、移動直後はまだ旧パスのまま）:

```tsx
import OrganizationProfileForm from "../clubdashboard/OrganizationProfileForm";
```

変更後:

```tsx
import OrganizationProfileForm from "../dashboard/OrganizationProfileForm";
```

他のディレクトリを跨いだ相対importはこのファイルの1箇所のみ（`grep -rn 'from "\.\./club' "app/(club)"`で確認済み）。`clubfinance/budget/page.tsx`等が持つ`"../FinanceBudgetContent"`のような同一ツリー内の相対importは、ディレクトリツリーごと移動されるため相対関係が保たれ、修正不要。

- [ ] **Step 4: 型チェックを実行する**

Run: `npx tsc --noEmit`
Expected: エラーなし（Step 3の修正が無いと、ここで`app/(club)/club/profile/page.tsx`の`OrganizationProfileForm` importがモジュール解決エラーになる）

- [ ] **Step 5: コミット**

```bash
git add -A
git commit -m "refactor(club): /clubXXXルートを/club/xxx配下へ移動"
```

`git add -A`を使う理由：`git mv`によるリネームをGitに正しくリネームとして認識させるため（個別`git add`だと削除＋新規追加として記録され、履歴の追跡が弱くなる場合がある）。この時点で他に意図しない変更が無いことは、コミット前に`git status`で確認すること。

---

### Task 2: `next.config.ts`に全16ルート分の恒久リダイレクトを追加する

**Files:**
- Modify: `next.config.ts`

**Interfaces:** なし（単独タスク）

既存の`redirects()`配列の末尾（`/baito/simulator`のエントリの後）に、以下を追加する。既存のコメントスタイル（変更理由＋日付）に合わせる。

- [ ] **Step 1: リダイレクトエントリを追加する**

現状（`next.config.ts`の`redirects()`内、末尾付近）:

```tsx
      {
        source: "/baito/simulator",
        destination: "/guide/baito/simulator",
        permanent: true,
      },
    ];
  },
};
```

変更後:

```tsx
      {
        source: "/baito/simulator",
        destination: "/guide/baito/simulator",
        permanent: true,
      },
      {
        // /club構造統一（2026-08-24）：clubXXXの13区分・16ページを/club/xxx配下へ移動。
        // 恒久リダイレクト(308)で旧URL（ブックマーク・メール内リンク等）を新URLへ引き継ぐ。
        source: "/clubdashboard",
        destination: "/club/dashboard",
        permanent: true,
      },
      {
        source: "/clubdashboard/reviews",
        destination: "/club/dashboard/reviews",
        permanent: true,
      },
      {
        source: "/clubats",
        destination: "/club/ats",
        permanent: true,
      },
      {
        source: "/clubevents",
        destination: "/club/events",
        permanent: true,
      },
      {
        source: "/clubfinance",
        destination: "/club/finance",
        permanent: true,
      },
      {
        source: "/clubfinance/budget",
        destination: "/club/finance/budget",
        permanent: true,
      },
      {
        source: "/clubfinance/report",
        destination: "/club/finance/report",
        permanent: true,
      },
      {
        source: "/clubfinance/settings",
        destination: "/club/finance/settings",
        permanent: true,
      },
      {
        source: "/clubmessages",
        destination: "/club/messages",
        permanent: true,
      },
      {
        source: "/clubphotos",
        destination: "/club/photos",
        permanent: true,
      },
      {
        source: "/clubposts",
        destination: "/club/posts",
        permanent: true,
      },
      {
        source: "/clubprofile",
        destination: "/club/profile",
        permanent: true,
      },
      {
        source: "/clubschedule",
        destination: "/club/schedule",
        permanent: true,
      },
      {
        source: "/clubschedule/:id",
        destination: "/club/schedule/:id",
        permanent: true,
      },
      {
        source: "/clubsettings/members",
        destination: "/club/settings/members",
        permanent: true,
      },
      {
        source: "/clubtasks",
        destination: "/club/tasks",
        permanent: true,
      },
    ];
  },
};
```

`/clubschedule/:id`のように`:id`を使うとNext.jsのredirectsが動的セグメントとしてマッチし、実際のURL（例：`/clubschedule/abc123`）を`destination`側の同名プレースホルダ（`/club/schedule/abc123`）へ展開する。

- [ ] **Step 2: 型チェックを実行する**

Run: `npx tsc --noEmit`
Expected: エラーなし

- [ ] **Step 3: コミット**

```bash
git add next.config.ts
git commit -m "feat(club): 旧clubXXX URLから新/club/xxxへの恒久リダイレクトを追加"
```

---

### Task 3: `components/ClubSidebar.tsx`の`CLUB_NAV_LINKS`を更新する

**Files:**
- Modify: `components/ClubSidebar.tsx`

**Interfaces:**
- Consumes: なし
- Produces: `CLUB_NAV_LINKS`は`components/MypageMobileTabs.tsx`と同様のパターンで`components/AppShell.tsx`からimportされて使われている（既存の依存関係。この配列の`href`値を更新するだけで、サイドバー・モバイルドロワー両方に反映される）。

- [ ] **Step 1: `CLUB_NAV_LINKS`の`href`値を更新する**

現状（`components/ClubSidebar.tsx:23-36`）:

```tsx
export const CLUB_NAV_LINKS: Array<{ href: string; label: string; Icon: LucideIcon; exact?: boolean }> = [
  { href: "/clubdashboard", label: "ダッシュボードホーム", Icon: LayoutDashboard, exact: true },
  { href: "/clubprofile", label: "プロフィール編集", Icon: Pencil, exact: true },
  { href: "/clubsettings/members", label: "メンバー管理", Icon: Users, exact: true },
  { href: "/clubats", label: "入会応募者管理", Icon: ClipboardList, exact: true },
  { href: "/clubmessages", label: "メッセージ", Icon: Mail, exact: true },
  { href: "/clubtasks", label: "タスク管理", Icon: Kanban, exact: true },
  { href: "/clubschedule", label: "日程調整", Icon: CalendarClock, exact: false },
  { href: "/clubfinance", label: "会計・財務", Icon: Wallet, exact: true },
  { href: "/clubposts", label: "タイムライン投稿", Icon: Megaphone, exact: true },
  { href: "/clubevents", label: "イベント管理", Icon: CalendarDays, exact: true },
  { href: "/clubphotos", label: "フォトギャラリー管理", Icon: Images, exact: true },
  { href: "/clubdashboard/reviews", label: "口コミ・レビュー管理", Icon: Star, exact: true },
];
```

変更後（`href`値のみ変更。`label`・`Icon`・`exact`は一切変更しない。`/clubschedule`は`exact: false`のまま維持する — `[id]`サブページを含むプレフィックスマッチが必要なため）:

```tsx
export const CLUB_NAV_LINKS: Array<{ href: string; label: string; Icon: LucideIcon; exact?: boolean }> = [
  { href: "/club/dashboard", label: "ダッシュボードホーム", Icon: LayoutDashboard, exact: true },
  { href: "/club/profile", label: "プロフィール編集", Icon: Pencil, exact: true },
  { href: "/club/settings/members", label: "メンバー管理", Icon: Users, exact: true },
  { href: "/club/ats", label: "入会応募者管理", Icon: ClipboardList, exact: true },
  { href: "/club/messages", label: "メッセージ", Icon: Mail, exact: true },
  { href: "/club/tasks", label: "タスク管理", Icon: Kanban, exact: true },
  { href: "/club/schedule", label: "日程調整", Icon: CalendarClock, exact: false },
  { href: "/club/finance", label: "会計・財務", Icon: Wallet, exact: true },
  { href: "/club/posts", label: "タイムライン投稿", Icon: Megaphone, exact: true },
  { href: "/club/events", label: "イベント管理", Icon: CalendarDays, exact: true },
  { href: "/club/photos", label: "フォトギャラリー管理", Icon: Images, exact: true },
  { href: "/club/dashboard/reviews", label: "口コミ・レビュー管理", Icon: Star, exact: true },
];
```

- [ ] **Step 2: 型チェックとテストを実行する**

Run: `npx tsc --noEmit`
Expected: エラーなし

Run: `npm test`
Expected: 既存の全テストが通過する

- [ ] **Step 3: コミット**

```bash
git add components/ClubSidebar.tsx
git commit -m "fix(club): CLUB_NAV_LINKSのhrefを新/club/xxxパスへ更新"
```

---

### Task 4: クラブ内の相互リンク（9ファイル＋コメント2箇所）を更新する

**Files:**
- Modify: `app/(club)/club/ats/page.tsx`（Task 1で`clubats/page.tsx`から移動済み）
- Modify: `app/(club)/club/dashboard/ClubDashboardContent.tsx`（Task 1で`clubdashboard/ClubDashboardContent.tsx`から移動済み）
- Modify: `app/(club)/club/messages/page.tsx`（Task 1で`clubmessages/page.tsx`から移動済み）
- Modify: `app/(club)/club/schedule/page.tsx`（Task 1で`clubschedule/page.tsx`から移動済み。一覧→個別ポーリングへの自己参照リンク）
- Modify: `app/(club)/club/schedule/[id]/page.tsx`（Task 1で`clubschedule/[id]/page.tsx`から移動済み）
- Modify: `app/(club)/club/finance/FinanceOverviewContent.tsx`（Task 1で`clubfinance/FinanceOverviewContent.tsx`から移動済み）
- Modify: `app/(club)/club/finance/FinanceReportContent.tsx`（Task 1で`clubfinance/FinanceReportContent.tsx`から移動済み）
- Modify: `app/(club)/club/finance/FinanceSettingsContent.tsx`（Task 1で`clubfinance/FinanceSettingsContent.tsx`から移動済み）
- Modify: `app/(club)/club/finance/FinanceBudgetContent.tsx`（Task 1で`clubfinance/FinanceBudgetContent.tsx`から移動済み）
- Modify: `lib/schedule/scheduleResponse.test.ts`（コメント内のファイルパス参照のみ）
- Modify: `lib/tasks/taskNotificationTriggers.ts`（コメント内のファイルパス参照のみ）

**Interfaces:** なし（パス文字列・コメント内の参照の置き換えのみ、ロジック変更なし）

- [ ] **Step 1: `app/(club)/club/ats/page.tsx`を更新する**

現状（467行目付近）:

```tsx
            href={withOrgQuery("/clubmessages")}
```

変更後:

```tsx
            href={withOrgQuery("/club/messages")}
```

- [ ] **Step 2: `app/(club)/club/dashboard/ClubDashboardContent.tsx`を更新する**

現状（322行目・328行目付近、2箇所）:

```tsx
            href={withOrgQuery("/clubdashboard/reviews")}
```

```tsx
            href={withOrgQuery("/clubmessages")}
```

変更後:

```tsx
            href={withOrgQuery("/club/dashboard/reviews")}
```

```tsx
            href={withOrgQuery("/club/messages")}
```

- [ ] **Step 3: `app/(club)/club/messages/page.tsx`を更新する**

現状（148行目付近）:

```tsx
          href={withOrgQuery("/clubats")}
```

変更後:

```tsx
          href={withOrgQuery("/club/ats")}
```

- [ ] **Step 4: `app/(club)/club/schedule/page.tsx`を更新する**

現状（369行目付近、日程調整一覧から個別ポーリング詳細への自己参照リンク）:

```tsx
                href={withOrgQuery(`/clubschedule/${poll.id}`)}
```

変更後:

```tsx
                href={withOrgQuery(`/club/schedule/${poll.id}`)}
```

- [ ] **Step 5: `app/(club)/club/schedule/[id]/page.tsx`を更新する**

現状（304行目付近）:

```tsx
        href={withOrgIdQuery("/clubschedule", poll.organization_id)}
```

変更後:

```tsx
        href={withOrgIdQuery("/club/schedule", poll.organization_id)}
```

- [ ] **Step 6: `app/(club)/club/finance/`配下の4ファイルを更新する**

これらは`clubfinance`の各サブページ間の相互リンクで、相対importではなく絶対パス文字列（`/clubfinance/...`）で書かれているため、`git mv`では追従しない。

`FinanceOverviewContent.tsx`（261〜263行目）:

現状:
```tsx
          <Link href={`/clubfinance/report?orgId=${orgId}`}><Button variant="outlineMuted" className="whitespace-nowrap">集計・Excel出力</Button></Link>
          <Link href={`/clubfinance/budget?orgId=${orgId}`}><Button variant="outlineMuted" className="whitespace-nowrap">予算</Button></Link>
          <Link href={`/clubfinance/settings?orgId=${orgId}`}><Button variant="outlineMuted" className="whitespace-nowrap">設定</Button></Link>
```

変更後:
```tsx
          <Link href={`/club/finance/report?orgId=${orgId}`}><Button variant="outlineMuted" className="whitespace-nowrap">集計・Excel出力</Button></Link>
          <Link href={`/club/finance/budget?orgId=${orgId}`}><Button variant="outlineMuted" className="whitespace-nowrap">予算</Button></Link>
          <Link href={`/club/finance/settings?orgId=${orgId}`}><Button variant="outlineMuted" className="whitespace-nowrap">設定</Button></Link>
```

`FinanceReportContent.tsx`（127行目）:

現状:
```tsx
          <Link href={`/clubfinance?orgId=${orgId}`} className="text-sm text-ink underline">← 出納帳に戻る</Link>
```

変更後:
```tsx
          <Link href={`/club/finance?orgId=${orgId}`} className="text-sm text-ink underline">← 出納帳に戻る</Link>
```

`FinanceSettingsContent.tsx`（232行目付近）:

現状:
```tsx
          href={`/clubfinance?orgId=${orgId}`}
```

変更後:
```tsx
          href={`/club/finance?orgId=${orgId}`}
```

`FinanceBudgetContent.tsx`（149行目付近）:

現状:
```tsx
          href={`/clubfinance?orgId=${orgId}`}
```

変更後:
```tsx
          href={`/club/finance?orgId=${orgId}`}
```

- [ ] **Step 7: コメント内のファイルパス参照を更新する（任意の精度向上、動作には影響しない）**

`lib/schedule/scheduleResponse.test.ts`（29行目付近のコメント）:

現状:
```ts
  // このクラス文字列は app/(club)/clubschedule/[id]/page.tsx の
```

変更後:
```ts
  // このクラス文字列は app/(club)/club/schedule/[id]/page.tsx の
```

`lib/tasks/taskNotificationTriggers.ts`（2行目付近のコメント）:

現状:
```ts
 * タスク通知の発火判定。UIコンポーネント（app/(club)/clubtasks/page.tsx）から
```

変更後:
```ts
 * タスク通知の発火判定。UIコンポーネント（app/(club)/club/tasks/page.tsx）から
```

- [ ] **Step 8: 型チェックとテストを実行する**

Run: `npx tsc --noEmit`
Expected: エラーなし

Run: `npm test`
Expected: 既存の全テストが通過する

- [ ] **Step 9: コミット**

```bash
git add "app/(club)/club/ats/page.tsx" "app/(club)/club/dashboard/ClubDashboardContent.tsx" "app/(club)/club/messages/page.tsx" "app/(club)/club/schedule/page.tsx" "app/(club)/club/schedule/[id]/page.tsx" "app/(club)/club/finance/FinanceOverviewContent.tsx" "app/(club)/club/finance/FinanceReportContent.tsx" "app/(club)/club/finance/FinanceSettingsContent.tsx" "app/(club)/club/finance/FinanceBudgetContent.tsx" lib/schedule/scheduleResponse.test.ts lib/tasks/taskNotificationTriggers.ts
git commit -m "fix(club): クラブ内相互リンク・コメント内パス参照を新/club/xxxへ更新"
```

---

### Task 5: 外部からの導線（4ファイル）を更新する

**Files:**
- Modify: `app/claim/[token]/page.tsx`
- Modify: `app/mypage/selection/[id]/page.tsx`
- Modify: `components/ClubCard.tsx`
- Modify: `app/mypage/page.tsx`（サブプロジェクトAで新設したダッシュボードの「管理団体ダッシュボードへ」ショートカット）

**Interfaces:** なし（パス文字列の置き換えのみ、ロジック変更なし）

- [ ] **Step 1: `app/claim/[token]/page.tsx`を更新する**

現状（205行目付近）:

```tsx
              <Link
                href="/clubdashboard"
```

変更後:

```tsx
              <Link
                href="/club/dashboard"
```

- [ ] **Step 2: `app/mypage/selection/[id]/page.tsx`を更新する**

現状（29行目付近）:

```tsx
          <Link href="/clubprofile" className="text-ink text-sm font-bold hover:underline flex items-center gap-1">
```

変更後:

```tsx
          <Link href="/club/profile" className="text-ink text-sm font-bold hover:underline flex items-center gap-1">
```

- [ ] **Step 3: `components/ClubCard.tsx`を更新する**

現状（25行目付近）:

```tsx
  detailHref = "/clubprofile",
```

変更後:

```tsx
  detailHref = "/club/profile",
```

- [ ] **Step 4: `app/mypage/page.tsx`を更新する**

現状（251行目付近、`managedMemberships`のショートカットリンク）:

```tsx
                href={`/clubdashboard?orgId=${encodeURIComponent(m.organizationId)}`}
```

変更後:

```tsx
                href={`/club/dashboard?orgId=${encodeURIComponent(m.organizationId)}`}
```

- [ ] **Step 5: 型チェックとテストを実行する**

Run: `npx tsc --noEmit`
Expected: エラーなし

Run: `npm test`
Expected: 既存の全テストが通過する

- [ ] **Step 6: コミット**

```bash
git add "app/claim/[token]/page.tsx" "app/mypage/selection/[id]/page.tsx" components/ClubCard.tsx app/mypage/page.tsx
git commit -m "fix(club): 外部からの導線のパスを新/club/xxxへ更新"
```

---

### Task 6: マニュアルページ・LPモックアップ・robots.tsを更新する

**Files:**
- Modify: `app/manual/page.tsx`
- Modify: `app/for-clubs/page.tsx`
- Modify: `app/robots.ts`

**Interfaces:** なし（パス文字列の置き換えのみ、ロジック変更なし）

- [ ] **Step 1: `app/manual/page.tsx`を更新する**

以下の`href`値をすべて新パスへ置き換える（`linkLabel`・`body`等のテキストは変更しない）。ファイル内に同じ値の`href`が複数回出現する箇所があるため、該当行をすべて置き換えること：

| 現状の`href` | 変更後 | 出現箇所（目安） |
|---|---|---|
| `"/clubprofile"` | `"/club/profile"` | 60行目・232行目 |
| `"/clubsettings/members"` | `"/club/settings/members"` | 67行目・225行目 |
| `"/clubats"` | `"/club/ats"` | 79行目 |
| `"/clubtasks"` | `"/club/tasks"` | 85行目 |
| `"/clubevents"` | `"/club/events"` | 91行目 |
| `"/clubposts"` | `"/club/posts"` | 97行目 |
| `"/clubmessages"` | `"/club/messages"` | 103行目 |
| `"/clubphotos"` | `"/club/photos"` | 109行目 |

- [ ] **Step 2: `app/for-clubs/page.tsx`を更新する**

以下の`MockChrome path=`をすべて新パスへ置き換える（`path="/timeline"`は`/club*`ではないため変更しない）：

現状:

```tsx
      <MockChrome path="/clubats" />
```
```tsx
      <MockChrome path="/clubevents" />
```
```tsx
      <MockChrome path="/clubtasks" />
```
```tsx
      <MockChrome path="/clubfinance" />
```

変更後:

```tsx
      <MockChrome path="/club/ats" />
```
```tsx
      <MockChrome path="/club/events" />
```
```tsx
      <MockChrome path="/club/tasks" />
```
```tsx
      <MockChrome path="/club/finance" />
```

- [ ] **Step 3: `app/robots.ts`を更新する**

現状（`app/robots.ts`のdisallowリスト内）:

```tsx
          "/(club)/",
          "/clubdashboard/",
          "/clubats/",
          "/clubmessages/",
          "/clubposts/",
          "/clubevents/",
          "/clubphotos/",
          "/clubtasks/",
          "/clubsettings/",
```

変更後（新URLが`/club/`という単一の接頭辞に統一されたため、個別の8エントリを1つにまとめる。これにより、旧リストに漏れていた`/clubfinance/`・`/clubprofile/`・`/clubschedule/`も正しくクロール禁止対象に含まれるようになる — 元々ログイン必須ページとして同じ理由でクロール禁止にすべきだった箇所の抜け漏れが、この統一によって併せて解消される）：

```tsx
          "/(club)/",
          "/club/",
```

`"/(club)/"`は元々Next.jsのルートグループ記法で実URLには現れないため実質無効なエントリだが、このタスクの変更範囲外として触れずに残す。

- [ ] **Step 4: 型チェックとテストを実行する**

Run: `npx tsc --noEmit`
Expected: エラーなし

Run: `npm test`
Expected: 既存の全テストが通過する

- [ ] **Step 5: コミット**

```bash
git add app/manual/page.tsx app/for-clubs/page.tsx app/robots.ts
git commit -m "fix(club): マニュアル・LP・robots.tsのパスを新/club/xxxへ更新"
```

---

### Task 7: メール本文内リンク（5ファイル）を更新する

**Files:**
- Modify: `app/api/emails/claim/route.ts`
- Modify: `app/api/emails/schedule-notification/route.ts`
- Modify: `app/api/emails/task-notification/route.ts`
- Modify: `components/ChatRoom.tsx`
- Modify: `app/organizations/[id]/OrganizationDetailClient.tsx`（エントリー通知メール内の応募者管理画面リンク）

**Interfaces:** なし（パス文字列の置き換えのみ、ロジック変更なし）

- [ ] **Step 1: `app/api/emails/claim/route.ts`を更新する**

現状（212行目付近）:

```ts
      const dashboardUrl = `${getAppOrigin()}/clubdashboard`;
```

変更後:

```ts
      const dashboardUrl = `${getAppOrigin()}/club/dashboard`;
```

- [ ] **Step 2: `app/api/emails/schedule-notification/route.ts`を更新する**

現状（216〜218行目付近）:

```ts
    const pollUrl = pollId
      ? `${getAppOrigin()}/clubschedule/${pollId}`
      : `${getAppOrigin()}/clubschedule`;
```

変更後:

```ts
    const pollUrl = pollId
      ? `${getAppOrigin()}/club/schedule/${pollId}`
      : `${getAppOrigin()}/club/schedule`;
```

- [ ] **Step 3: `app/api/emails/task-notification/route.ts`を更新する**

現状（245行目付近）:

```ts
    const tasksUrl = `${getAppOrigin()}/clubtasks`;
```

変更後:

```ts
    const tasksUrl = `${getAppOrigin()}/club/tasks`;
```

- [ ] **Step 4: `components/ChatRoom.tsx`を更新する**

現状（78行目付近）:

```tsx
        chatUrl = `${origin}/clubmessages?orgId=${encodeURIComponent(orgPk)}&app=${encodeURIComponent(applicationId)}`;
```

変更後:

```tsx
        chatUrl = `${origin}/club/messages?orgId=${encodeURIComponent(orgPk)}&app=${encodeURIComponent(applicationId)}`;
```

同じファイル内の`chatUrl = \`${origin}/mypage/messages?...\`;`（74行目付近、学生側の宛先）は`/club*`ではないため変更しない。

- [ ] **Step 5: `app/organizations/[id]/OrganizationDetailClient.tsx`を更新する**

現状（156行目付近、エントリー完了時に団体管理者へ送る通知メール内のリンク）:

```tsx
  const atsUrl = `${origin}/clubats?orgId=${encodeURIComponent(organizationId)}`;
```

変更後:

```tsx
  const atsUrl = `${origin}/club/ats?orgId=${encodeURIComponent(organizationId)}`;
```

- [ ] **Step 6: 型チェックとテストを実行する**

Run: `npx tsc --noEmit`
Expected: エラーなし

Run: `npm test`
Expected: 既存の全テストが通過する

- [ ] **Step 7: コミット**

```bash
git add app/api/emails/claim/route.ts app/api/emails/schedule-notification/route.ts app/api/emails/task-notification/route.ts components/ChatRoom.tsx "app/organizations/[id]/OrganizationDetailClient.tsx"
git commit -m "fix(club): メール本文内リンクのパスを新/club/xxxへ更新"
```

---

### Task 8: ブラウザで目視確認する

**Files:** なし（コード変更を伴わない検証タスク）

- [ ] **Step 1: 開発サーバーを起動する**

Run: `netstat -ano | findstr :3000` でPIDが無いことを確認してから `npm run dev`

- [ ] **Step 2: 新URLへの直接アクセスを確認する**

以下の代表的なルートに直接アクセスし、正しく表示される（クラッシュしない）ことを確認する：
`/club/dashboard`・`/club/profile`・`/club/finance`・`/club/schedule`・`/club/settings/members`

未ログイン状態であれば、各ページがエラーで落ちることなく既存の未ログイン時の挙動（リダイレクトまたは案内表示）を示すことを確認する。

- [ ] **Step 3: 旧URLからのリダイレクトを確認する**

以下の旧URLに直接アクセスし、308リダイレクトで対応する新URLへ転送されることを確認する：
`/clubdashboard` → `/club/dashboard`、`/clubfinance/budget` → `/club/finance/budget`、`/clubschedule/テスト用ダミーID`のような動的セグメント付きURL → `/club/schedule/テスト用ダミーID`（ページ自体は存在しないIDのため404等になってよいが、リダイレクト自体が発生し、URLバーが新URLに変わっていることを確認する）

- [ ] **Step 4: サイドバー・モバイルドロワーのナビゲーションを確認する**

ログイン済み（団体管理者権限を持つ）アカウントで`/club/dashboard`を開き：
- デスクトップ幅：`ClubSidebar`の全12項目をクリックし、すべて新しい`/club/xxx`パスへ正しく遷移すること、アクティブ表示が正しいページで点灯すること
- モバイル幅：`AppShell`のハンバーガードロワーで「管理者用」タブに切り替え、同じ12項目が新パスで機能すること

ログイン用のテスト認証情報が本セッションで利用できない場合は、この確認はスキップし、その旨を報告すること（未ログイン状態での直接URL疎通確認とリダイレクト確認で代替する）。

- [ ] **Step 5: 開発サーバーを停止する**

Run: `netstat -ano | findstr :3000` でPIDを確認し、`Stop-Process -Id <PID> -Force`で終了する。

問題が見つかった場合はここで修正する。問題が無ければこのタスクはコミット不要。
