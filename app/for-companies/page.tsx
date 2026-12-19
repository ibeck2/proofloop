import type { Metadata } from "next";
import Link from "next/link";
import { Mail } from "lucide-react";
import { COMPANY } from "@/lib/legal/company";
import { SITE_URL } from "@/lib/site-url";

const title = "学生団体への協賛・学生向けサービスの掲載相談";
const description = "サークルや学生団体の活動を支援したい企業、大学生活に役立つサービスを紹介したい企業のための相談窓口です。";
export const metadata: Metadata = {
  title, description,
  alternates: { canonical: SITE_URL + "/for-companies" },
  openGraph: { title, description, url: SITE_URL + "/for-companies", locale: "ja_JP" },
  twitter: { card: "summary", title, description },
};

const topics = [
  {
    label: "学生団体への協賛",
    text: "例として、学園祭や定期演奏会の開催費、合宿に必要な備品の提供など。対象の大学や活動分野、時期、支援内容、ご希望の協力内容をお知らせください。",
    href: "/#directory-heading", link: "掲載団体を大学から探す",
  },
  {
    label: "学生向けサービスの掲載",
    text: "住まい、引っ越し、通信、日用品など、学生の生活に関わるサービスが対象です。対象地域、料金、学生が利用できる特典や適用条件をお知らせください。",
    href: "/guide/living-alone", link: "一人暮らしガイドを見る",
  },
];

export default function ForCompanies() {
  return (
    <main className="mx-auto max-w-[960px] px-6 py-12 md:py-20 font-body text-graphite">
      <p className="mb-3 font-bold text-sm text-ink">企業の方へ</p>
      <h1 className="font-mincho font-bold text-ink text-2xl md:text-4xl leading-relaxed">学生団体への協賛・学生向けサービスの掲載相談</h1>
      <p className="mt-5 leading-7">ご相談は{COMPANY.legalName}が運営するProofLoopの窓口で受け付けています。企業アカウントの新規登録と、団体への直接のメッセージ送信は現在ご利用いただけません。</p>
      <div className="my-10 grid grid-cols-1 md:grid-cols-2 gap-6">
        {topics.map(({ label, text, href, link }) => (
          <section key={label} className="flex flex-col items-start gap-4 border-t-2 border-ink pt-5">
            <h2 className="text-xl font-bold text-ink">{label}</h2>
            <p className="text-sm leading-7">{text}</p>
            <Link className="mt-auto text-sm text-ink underline underline-offset-4" href={href}>{link}</Link>
          </section>
        ))}
      </div>
      <section className="bg-mist border border-rule p-6 md:p-8">
        <h2 className="font-bold text-lg text-ink">メールで相談する</h2>
        <p className="mt-3 mb-5 text-sm leading-7">貴社名とご相談内容をお書きください。学生の個人情報や名簿の添付はお控えください。ご相談後の掲載や協賛の成立はお約束できません。</p>
        <a href={`mailto:${COMPANY.contactEmail}?subject=${encodeURIComponent("ProofLoop 協賛・掲載のご相談")}`}
           className="inline-flex max-w-full items-center gap-2 bg-ink px-5 py-3 text-sm font-bold text-paper hover:underline">
          <Mail className="size-4 shrink-0" aria-hidden="true" />メール作成画面を開く
        </a>
        <p className="mt-4 text-sm break-all">宛先　{COMPANY.contactEmail}</p>
        <p className="mt-2 text-xs leading-6">メールアプリで内容をご確認のうえ、送信してください。</p>
      </section>
    </main>
  );
}
