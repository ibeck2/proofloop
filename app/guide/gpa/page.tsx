import type { Metadata } from "next";
import Link from "next/link";
import { SITE_URL } from "@/lib/site-url";
import { UNIVERSITIES } from "@/lib/gpa/universities";
import GpaCalculatorClient from "./GpaCalculatorClient";
import { Breadcrumb } from "@/components/guide/Breadcrumb";

export const metadata: Metadata = {
  // /guide 配下は app/guide/layout.tsx が title を文字列で上書きしており、
  // その時点で app/layout.tsx の title.template = "%s | ProofLoop" が
  // 打ち消される（子孫には自動付与されない）。そのため他の /guide/* ページ
  // と同様、ここで「| ProofLoop」を明示する。
  title: "GPA計算機｜大学別の換算方式に対応（京大・阪大・早慶ほか） | ProofLoop",
  description:
    "大学ごとに異なるGPAの換算方式に対応したGPA計算機。評語とGPの対応は各大学の公式資料を出典として明示しています。単位数で加重した正確なGPAを、その場で計算できます。",
  keywords: [
    "GPA 計算",
    "GPA 計算機",
    "大学 GPA",
    "GPA 平均",
    "GPA 出し方",
    "交換留学 GPA",
    "基本平均点",
    "成績評価係数",
  ],
  openGraph: {
    title: "GPA計算機｜大学別の換算方式に対応 | ProofLoop",
    description:
      "大学ごとに違うGPAの換算方式に対応。出典つきで正確に計算できるGPA計算機です。",
    url: `${SITE_URL}/guide/gpa`,
  },
  alternates: { canonical: `${SITE_URL}/guide/gpa` },
};

// ─────────────────────────────────────────────
// データ定数
// ─────────────────────────────────────────────
const FAQ_ITEMS = [
  {
    question: "GPAはどうやって計算しますか？",
    answer:
      "科目ごとの成績をグレードポイント（GP）に換算し、単位数で加重した平均を取ります。式は「Σ（GP×単位数）÷ Σ単位数」です。単位数の大きい科目ほど、GPAへの影響が大きくなります。",
  },
  {
    question: "大学によってGPAの計算方法は違いますか？",
    answer:
      "違います。日本の大学では、評語（秀・優・良・可／S・A・B・C など）とグレードポイントの対応が大学ごとに定められており、素点からGPを算出する方式を採る大学もあります。満点も4.0とは限りません。そのためGPAの数値は、大学をまたいで単純に比較できません。",
  },
  {
    question: "不可（F）の科目もGPAに含まれますか？",
    answer:
      "多くの大学では、不可の科目もグレードポイント0として分母の単位数に算入されます。そのため単位を落とすとGPAは下がります。ただし扱いは大学によって異なるため、履修要項での確認をおすすめします。",
  },
  {
    question: "交換留学の出願にはどのくらいのGPAが必要ですか？",
    answer:
      "多くの大学の交換留学プログラムがGPAを出願要件に置いています。必要な水準は大学・派遣先によって異なるため、所属大学の国際交流課の募集要項を確認してください。GPAが要件に届いているかどうかは、留学先選びの出発点になります。",
  },
  {
    question: "東京大学のGPAはどう計算しますか？",
    answer:
      "東京大学は全学としてGPAを算出していないと公式に明示しています。代わりに、進学選択で用いる「基本平均点」と、奨学金・交換留学の選抜で用いる「成績評価係数」という2つの指標があります。基本平均点は評点（0〜100点）を単位数と重率で加重平均した0〜100点の値で、前期課程までの科目が対象です。成績評価係数は評語を0〜3の評価ポイントに換算して単位数で加重平均した値で、入学後の全学期が対象です。この計算機は両方に対応しています。",
  },
  {
    question: "この計算機の換算方式はどこから取っていますか？",
    answer:
      "各大学の公式サイトに掲載されている履修要項・成績評価に関する規程を出典としています。大学を選ぶと、参照した出典URLと確認日が画面に表示されます。出典が確認できなかった大学は一覧に含めず、一般的な方式で計算する扱いにしています。",
  },
];

export default function GpaPage() {
  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ_ITEMS.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };

  const appJsonLd = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: "GPA計算機（大学別換算方式対応）",
    url: `${SITE_URL}/guide/gpa`,
    applicationCategory: "EducationalApplication",
    operatingSystem: "All",
    offers: { "@type": "Offer", price: "0", priceCurrency: "JPY" },
  };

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
            日本の大学は、成績評語とグレードポイントの対応が大学ごとに定められています。
            このGPA計算機は、各大学の公式資料を出典として換算方式を登録しており、
            単位数で加重した正確なGPAを計算できます。
            入力した成績はサーバーに保存されません。
            東京大学については、GPAに代わる基本平均点と成績評価係数に対応しています。
          </p>

          <div className="mt-10">
            <GpaCalculatorClient />
          </div>

          {/* ── 解説：換算方式が大学ごとに違う理由 ───────── */}
          <section className="mt-16">
            <h2 className="font-mincho text-2xl font-bold text-ink">
              なぜ大学ごとにGPAの計算方法が違うのか
            </h2>
            <p className="mt-4 leading-relaxed text-graphite">
              GPA（Grade Point Average）は、履修した科目の成績をグレードポイントに換算し、
              単位数で加重平均した指標です。ただし日本の大学では、この「換算」の基準が
              全国で統一されていません。各大学が学則や成績評価に関する規程で独自に定めています。
            </p>
            <p className="mt-4 leading-relaxed text-graphite">
              違いは主に3点に表れます。第一に、評語の表記（秀・優・良・可／S・A・B・C など）。
              第二に、評語に対応するグレードポイントの値。第三に、素点から直接グレードポイントを
              算出する方式を採る大学が存在すること。さらに、満点が4.0の大学もあれば、それ以外の大学もあります。
            </p>
            <p className="mt-4 leading-relaxed text-graphite">
              このため、一般的なGPA計算ツールが用いる固定の換算表では、自分の大学の正確なGPAは求められません。
              この計算機が大学の選択を求めているのは、この差を吸収するためです。
            </p>
          </section>

          {/* ── 対応大学と出典 ───────────────────── */}
          <section className="mt-12">
            <h2 className="font-mincho text-2xl font-bold text-ink">
              対応している大学と出典
            </h2>
            <p className="mt-4 leading-relaxed text-graphite">
              以下の大学については、公式サイトに掲載された履修要項・成績評価に関する規程を確認し、
              その内容にもとづいて換算方式を登録しています。出典が確認できなかった大学は
              一覧に含めず、一般的な方式で計算する扱いにしています。
            </p>

            {UNIVERSITIES.length > 0 ? (
              <div className="mt-6 overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-rule text-left">
                      <th className="py-3 pr-4 font-body font-bold text-ink">大学</th>
                      <th className="py-3 pr-4 font-body font-bold text-ink">出典</th>
                      <th className="py-3 font-body font-bold text-ink">確認日</th>
                    </tr>
                  </thead>
                  <tbody>
                    {UNIVERSITIES.map((university) => (
                      <tr key={university.id} className="border-b border-rule">
                        <td className="py-3 pr-4 text-ink">{university.name}</td>
                        <td className="py-3 pr-4">
                          <a
                            href={university.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-ink underline"
                          >
                            公式資料
                          </a>
                        </td>
                        <td className="py-3 text-graphite font-numeric tabular-nums">{university.verifiedAt}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="mt-6 border border-rule border-l-4 border-l-ink bg-mist p-4 text-sm text-graphite">
                現在、出典を確認済みの大学はありません。一般的な換算方式で計算しています。
              </p>
            )}

            <p className="mt-4 text-sm leading-relaxed text-graphite">
              <strong className="text-ink">東京大学</strong>は、全学の公式な案内で
              「東京大学ではGPAを算出していません」と明示しており、全学共通のGP換算表は存在しません。
              ただし実際には、進学選択で用いる<strong className="text-ink">基本平均点</strong>と、
              奨学金・交換留学の選抜で用いる<strong className="text-ink">成績評価係数</strong>という
              2つの指標があり、この計算機は両方に対応しています。
              2つは対象範囲も算出方法も異なるため、用途に応じて選んでください。
              いずれもGPAそのものではないため、GPAの提出を求められている場合は提出先にご確認ください。
            </p>

            <p className="mt-4 text-xs text-graphite">
              各大学の制度は改定されることがあります。正確な取り扱いは、必ず所属大学の最新の履修要項をご確認ください。
              学部により方式が異なる大学、および公式資料に記載のない点がある大学については、大学を選択した際に注意書きを表示しています。
            </p>
          </section>

          {/* ── FAQ ───────────────────────────── */}
          <section className="mt-12">
            <h2 className="font-mincho text-2xl font-bold text-ink">よくある質問</h2>
            <dl className="mt-6 space-y-6">
              {FAQ_ITEMS.map((item) => (
                <div key={item.question} className="border-l-4 border-ink pl-4">
                  <dt className="font-body text-base font-bold text-ink">
                    {item.question}
                  </dt>
                  <dd className="mt-2 leading-relaxed text-graphite">{item.answer}</dd>
                </div>
              ))}
            </dl>
          </section>

          {/* ── 関連ページ ───────────────────────── */}
          <section className="mt-12 border-t border-rule pt-8">
            <h2 className="font-mincho text-xl font-bold text-ink">関連ページ</h2>
            <ul className="mt-4 space-y-3">
              <li>
                <Link href="/guide/credits" className="text-ink underline">
                  単位どうする？履修・GPA・卒業要件で失敗しないための完全ガイド
                </Link>
              </li>
              <li>
                <Link href="/guide/study-abroad" className="text-ink underline">
                  留学どうする？交換留学の選び方と出願の進め方
                </Link>
              </li>
              <li>
                <Link href="/guide" className="text-ink underline">
                  大学生活ガイド（トップ）
                </Link>
              </li>
            </ul>
          </section>
        </div>
      </main>
    </div>
  );
}
