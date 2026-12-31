import Link from "next/link";
import { COMPANY } from "@/lib/legal/company";

const GUIDE_LINKS = [
  { href: "/guide/gpa", label: "GPA計算機" },
  { href: "/guide/credits", label: "単位・授業" },
  { href: "/guide/money", label: "お金・奨学金" },
  { href: "/guide/living-alone", label: "一人暮らし" },
  { href: "/guide/baito", label: "バイト・インターン" },
  { href: "/guide/study-abroad", label: "留学" },
  { href: "/guide/circle", label: "サークル" },
];

// /for-students は作らない方針（2026-08-06 決定）。学生向けの入口は /guide ハブ・
// /guide/gpa・/guide/baito が担っており、専用ページを作ると内容が重複するため。
const ABOUT_LINKS = [
  { href: "/about", label: "運営者情報" },
  { href: "/for-clubs", label: "サークル・学生団体の方へ" },
  { href: "/terms", label: "利用規約" },
  { href: "/privacy", label: "プライバシーポリシー" },
  { href: "/listing-policy", label: "掲載ポリシー" },
];

export default function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="bg-ink text-paper mt-20">
      <div className="max-w-[1100px] mx-auto px-6 py-14">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-10">
          <div className="col-span-2 md:col-span-1">
            <Link href="/" className="inline-flex items-center">
              <span className="font-numeric font-black tracking-[-0.03em] text-xl">
                ProofLoop
              </span>
            </Link>
            <p className="text-paper/70 text-sm mt-4 leading-relaxed font-body">
              見えていなかった学生の力を、記録して、可視にする。
            </p>
          </div>

          <div>
            <h2 className="font-body font-bold text-sm mb-4 text-paper">大学生活ガイド</h2>
            <ul className="space-y-2.5 text-sm font-body">
              <li>
                <a href="/tokyo-venues.html" className="text-paper/70 hover:text-paper transition-colors">
                  首都圏の会場検索
                </a>
              </li>
              {GUIDE_LINKS.map(({ href, label }) => (
                <li key={href}>
                  <Link
                    href={href}
                    className="text-paper/70 hover:text-paper transition-colors"
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="font-body font-bold text-sm mb-4 text-paper">ProofLoopについて</h2>
            <ul className="space-y-2.5 text-sm font-body">
              {ABOUT_LINKS.map(({ href, label }) => (
                <li key={href}>
                  <Link
                    href={href}
                    className="text-paper/70 hover:text-paper transition-colors"
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="font-body font-bold text-sm mb-4 text-paper">お問い合わせ</h2>
            <a
              href={`mailto:${COMPANY.contactEmail}`}
              className="text-paper/70 hover:text-paper transition-colors text-sm font-body break-all"
            >
              {COMPANY.contactEmail}
            </a>
            <p className="text-paper/50 text-xs mt-3 leading-relaxed font-body">
              掲載の停止・訂正のご依頼も、こちらで承ります。
            </p>
          </div>
        </div>

        <div className="mt-12 pt-6 border-t border-paper/15">
          <p className="text-xs text-paper/50 font-body">
            © {year} ProofLoop
          </p>
        </div>
      </div>
    </footer>
  );
}
