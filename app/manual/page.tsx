import type { Metadata } from "next";
import Link from "next/link";
import { SITE_URL } from "@/lib/site-url";
import {
  BookOpen,
  ChevronRight,
  Inbox,
  ListTodo,
  CalendarDays,
  Rss,
  MessageSquare,
  Images,
  Users,
  IdCard,
  ArrowRight,
} from "lucide-react";

export const metadata: Metadata = {
  // 末尾に「| ProofLoop」を付けない。app/layout.tsx が
  // title.template = "%s | ProofLoop" を持っており自動で付与されるため、
  // ここに書くと「… | ProofLoop | ProofLoop」と二重になる。
  // （openGraph.title にはテンプレートが効かないので、そちらは明示する）
  title: "運営マニュアル｜サークル・学生団体向けの使い方ガイド",
  description:
    "ProofLoopをサークル・学生団体で使うための手順書。アカウント登録から団体プロフィールの公開、新歓の応募管理、タスク・イベント・メンバー権限の使い方までを、実際の画面の流れに沿ってまとめています。",
  keywords: [
    "学生団体 運営",
    "サークル 運営 ツール",
    "新歓 管理",
    "学生団体 タスク管理",
    "ProofLoop 使い方",
  ],
  openGraph: {
    type: "website",
    url: `${SITE_URL}/manual`,
    siteName: "ProofLoop",
    title: "運営マニュアル｜サークル・学生団体向けの使い方ガイド | ProofLoop",
    description:
      "アカウント登録から団体プロフィールの公開、新歓の応募管理、タスク・イベント・メンバー権限まで。ProofLoopをサークル・学生団体で使うための手順書です。",
    locale: "ja_JP",
  },
  alternates: { canonical: `${SITE_URL}/manual` },
};

// ─────────────────────────────────────────────
// セットアップ手順（登録直後にやること）
// ─────────────────────────────────────────────
const SETUP_STEPS = [
  {
    n: "1",
    title: "アカウントを登録する",
    body: "代表者が大学のメールアドレスで個人登録し、確認メール内のリンクを開いてログインします。",
    href: "/signup",
    linkLabel: "新規登録へ",
  },
  {
    n: "2",
    title: "掲載済みの団体を探して申請する",
    body: "専用の申請リンクが届いている方は、そのリンクから手続きしてください。リンクがない方は「応募・所属団体」で団体名を検索し、大学と団体名を確認して「この団体の管理者になる（申請）」を選びます。見つからない場合は略称や旧称も確認し、未掲載の場合だけ新規団体を申請してください。",
    href: "/mypage/applications",
    linkLabel: "応募・所属団体へ",
  },
  {
    n: "3",
    title: "承認後に団体プロフィールを埋める",
    body: "団体名・大学・分野に加えて、活動内容の説明や公式サイト・SNSを登録します。ここが検索結果と団体ページに出る情報なので、最初にきちんと埋めるほど後が楽です。",
    href: "/club/profile",
    linkLabel: "団体プロフィール",
  },
  {
    n: "4",
    title: "メンバーを招待する",
    body: "招待リンクを発行して幹部やメンバーを追加します。権限を分けられるので、会計や新歓担当だけに必要な画面を渡せます。",
    href: "/club/settings/members",
    linkLabel: "メンバー・権限設定",
  },
];

// ─────────────────────────────────────────────
// 機能別の使い方
// ─────────────────────────────────────────────
const FEATURES = [
  {
    Icon: Inbox,
    name: "入会応募者管理",
    href: "/club/ats",
    body: "説明会や体験入会の応募を一覧で管理します。応募者ごとに選考の進み具合を移動させられるので、「誰にまだ連絡していないか」が一目で分かります。LINEのDMを遡る作業がなくなります。",
  },
  {
    Icon: ListTodo,
    name: "タスク管理",
    href: "/club/tasks",
    body: "担当者と期限をつけてタスクを並べます。ドラッグで状態を動かせるので、定例の前に進捗を確認する用途に向いています。",
  },
  {
    Icon: CalendarDays,
    name: "イベント",
    href: "/club/events",
    body: "説明会・合宿・定例などの予定を登録します。公開したイベントは学生側のトップページにも出るため、新歓期の告知に使えます。",
  },
  {
    Icon: Rss,
    name: "投稿",
    href: "/club/posts",
    body: "活動報告やお知らせを投稿します。団体ページに時系列で並ぶので、「活動していることが外から見える」状態を保てます。",
  },
  {
    Icon: MessageSquare,
    name: "メッセージ",
    href: "/club/messages",
    body: "応募した学生とのやり取りをここで確認できます。現在、企業との連絡には対応していません。",
  },
  {
    Icon: Images,
    name: "写真",
    href: "/club/photos",
    body: "活動写真をまとめて団体ページに載せます。文章より雰囲気が伝わるので、新歓前に数枚でも入れておくと効果があります。",
  },
];

export default function ManualPage() {
  return (
    <div className="bg-paper text-ink min-h-screen font-body pb-20 md:pb-0">
      <main className="w-full max-w-[900px] mx-auto px-6 py-12 md:py-20 flex flex-col gap-14">
        {/* ── パンくず ── */}
        <nav aria-label="パンくず" className="flex items-center gap-1.5 text-xs text-graphite">
          <Link href="/" className="hover:underline">
            ホーム
          </Link>
          <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
          <Link href="/for-clubs" className="hover:underline">
            サークル・学生団体の方へ
          </Link>
          <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="text-ink font-bold">運営マニュアル</span>
        </nav>

        {/* ── ヒーロー ── */}
        <section className="flex flex-col gap-6 max-w-2xl">
          <div className="flex items-center gap-2">
            <BookOpen className="w-6 h-6 text-ink" aria-hidden="true" />
            <span className="text-ink text-sm font-bold tracking-widest uppercase">Manual</span>
          </div>
          <h1 className="text-ink text-3xl md:text-5xl font-black leading-tight tracking-tight font-mincho">
            運営マニュアル
          </h1>
          <p className="text-graphite leading-relaxed">
            ProofLoopをサークル・学生団体で使うための手順書です。登録から新歓の応募管理までを、実際に触る順番で並べています。
            上から順にやれば設定は終わります。分からないところだけ読む使い方でも構いません。
          </p>
          <p className="mt-3 text-sm text-graphite">
            何ができるのかを先に知りたい方は{" "}
            <Link href="/for-clubs" className="font-bold text-ink underline">
              サークル・学生団体の方へ
            </Link>{" "}
            をご覧ください。会計機能は登録なしでその場で試せます。
          </p>
        </section>

        {/* ── 最初にやること ── */}
        <section className="flex flex-col gap-6">
          <h2 className="text-ink text-xl md:text-2xl font-black font-mincho">
            団体の管理を始める4つの手順
          </h2>
          <p className="text-graphite text-sm leading-relaxed">
            すでに団体名が掲載されていても、代表者による管理には申請と運営の確認が必要です。
          </p>
          <ol className="flex flex-col gap-4">
            {SETUP_STEPS.map((s) => (
              <li key={s.n} className="border border-rule bg-paper p-5 flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex items-center justify-center w-7 h-7 bg-ink text-paper text-sm font-black shrink-0">
                    {s.n}
                  </span>
                  <h3 className="text-ink font-bold text-base">{s.title}</h3>
                </div>
                <p className="text-graphite text-sm leading-relaxed">{s.body}</p>
                <Link
                  href={s.href}
                  className="inline-flex items-center gap-1.5 text-sm font-bold text-ink hover:underline underline-offset-4 self-start"
                >
                  {s.linkLabel}
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ol>
          <div className="border border-rule bg-mist p-5">
            <p className="text-ink font-bold text-sm">新歓の告知前に応募の受付状況を確認してください</p>
            <p className="text-graphite text-sm leading-relaxed mt-2">
              管理者申請の承認だけでは応募受付が始まらない場合があります。団体の公開ページで応募ボタンが表示されない場合は、団体のページURLを添えて、ページ下部の窓口にご相談ください。
            </p>
          </div>
        </section>

        {/* ── 機能別 ── */}
        <section className="flex flex-col gap-6">
          <h2 className="text-ink text-xl md:text-2xl font-black font-mincho">機能ごとの使い方</h2>
          <p className="text-graphite text-sm leading-relaxed">
            全部を使う必要はありません。新歓期は入会応募者管理とイベント、通常期はタスクと投稿、というように必要なものだけ使ってください。
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            {FEATURES.map((f) => (
              <div key={f.name} className="border border-rule bg-paper p-5 flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <f.Icon className="w-5 h-5 text-ink shrink-0" aria-hidden="true" />
                  <h3 className="text-ink font-bold text-base">{f.name}</h3>
                </div>
                <p className="text-graphite text-sm leading-relaxed flex-1">{f.body}</p>
                <Link
                  href={f.href}
                  className="inline-flex items-center gap-1.5 text-sm font-bold text-ink hover:underline underline-offset-4 self-start"
                >
                  開く
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              </div>
            ))}
          </div>
        </section>

        {/* ── 権限 ── */}
        <section className="flex flex-col gap-4">
          <h2 className="text-ink text-xl md:text-2xl font-black font-mincho">メンバーと権限</h2>
          <p className="text-graphite text-sm leading-relaxed">
            代表が全機能を扱えます。メンバーには必要な画面だけを渡せるので、新歓担当には応募管理、会計にはタスクだけ、といった分け方ができます。
            代替わりのときは、新しい代表を追加してから前の代表を外してください。先に外すと団体を編集できる人がいなくなります。
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/club/settings/members"
              className="inline-flex items-center gap-2 border border-rule px-4 py-2 text-sm font-bold text-ink hover:bg-mist transition-colors"
            >
              <Users className="w-4 h-4" aria-hidden="true" />
              メンバー・権限設定
            </Link>
            <Link
              href="/club/profile"
              className="inline-flex items-center gap-2 border border-rule px-4 py-2 text-sm font-bold text-ink hover:bg-mist transition-colors"
            >
              <IdCard className="w-4 h-4" aria-hidden="true" />
              団体プロフィール
            </Link>
          </div>
        </section>

        {/* ── 導線 ── */}
        <section className="border border-rule p-6 flex flex-col gap-4">
          <h2 className="text-ink font-black text-base">まだ登録していない方へ</h2>
          <p className="text-graphite text-sm leading-relaxed">
            ProofLoopはサークル・学生団体なら無料で使えます。何ができるかを先に知りたい場合は、サークル・学生団体向けのご案内をご覧ください。
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/for-clubs"
              className="inline-flex items-center gap-2 border border-rule px-4 py-2 text-sm font-bold text-ink hover:bg-mist transition-colors"
            >
              サークル・学生団体の方へ
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <Link
              href="/signup"
              className="inline-flex items-center gap-2 bg-ink text-paper px-4 py-2 text-sm font-bold hover:bg-ink/90 transition-colors"
            >
              無料で登録する
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
