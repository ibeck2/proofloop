"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Briefcase, ClipboardCheck, FileText, Flag, MessageSquare, ShieldCheck, Star, Users } from "lucide-react";
import { supabase } from "@/lib/supabase";

type AdminMenuItem = {
  href: string;
  title: string;
  description: string;
  Icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
};

export default function AdminDashboardPage() {
  const router = useRouter();
  const [sessionChecked, setSessionChecked] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  const menuItems: AdminMenuItem[] = useMemo(
    () => [
      {
        href: "/admin/club-lab",
        title: "ProofLoop運営",
        description: "非公開で団体運営を試せます。代表・新歓・会計・一般の4役を切り替えられます。",
        Icon: Users,
      },
      {
        href: "/admin/requests",
        title: "団体管理者リクエスト",
        description: "団体管理者申請の確認・承認・却下を行います。",
        Icon: ClipboardCheck,
      },
      {
        href: "/admin/reviews",
        title: "レビュー管理",
        description: "承認待ちの口コミを確認し、公開可否を判断します。",
        Icon: Star,
      },
      {
        href: "/admin/jobs",
        title: "求人管理",
        description: "バイト・インターン案件の追加・編集・削除・公開管理を行います。",
        Icon: Briefcase,
      },
      {
        href: "/admin/articles",
        title: "記事管理",
        description: "/guide/[slug]で配信する記事の作成・編集・公開管理を行います。",
        Icon: FileText,
      },
      {
        href: "/admin/claims",
        title: "団体ページの引き取り申請",
        description: "危険信号（共有ハンドル・大学ドメイン不整合等）を確認し、承認・却下を行います。",
        Icon: ShieldCheck,
      },
      {
        href: "/admin/disputes",
        title: "異議申立て対応",
        description: "掲載団体の乗っ取り申立てを確認し、認容（剥奪）・却下を判断します。",
        Icon: Flag,
      },
    ],
    []
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: sessionData } = await supabase.auth.getUser();
      const user = sessionData.user;

      if (!user) {
        if (!cancelled) {
          setSessionChecked(true);
          router.replace("/login?tab=operator");
        }
        return;
      }

      const { data: profileRows, error: profileError } = await supabase
        .from("profiles")
        .select("id, role")
        .eq("id", user.id)
        .limit(1);

      if (cancelled) return;
      if (profileError || !profileRows || profileRows.length === 0) {
        setIsAdmin(false);
        setSessionChecked(true);
        router.replace("/mypage");
        return;
      }

      const role = (profileRows[0] as { role?: string }).role;
      setIsAdmin(role === "admin");
      setSessionChecked(true);
      if (role !== "admin") router.replace("/mypage");
    })();

    return () => {
      cancelled = true;
    };
  }, [router]);

  if (!sessionChecked) {
    return (
      <div className="min-h-screen bg-mist flex items-center justify-center">
        <p className="text-graphite/70">確認中...</p>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-mist flex items-center justify-center">
        <p className="text-graphite/70">アクセスできません</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-mist text-graphite font-body">
      <main className="max-w-4xl mx-auto p-6">
        <div className="flex items-start justify-between gap-4 mb-8">
          <div className="min-w-0">
            <h1 className="text-2xl md:text-3xl font-bold text-ink font-mincho">
              管理者ダッシュボード
            </h1>
            <p className="text-graphite/70 text-sm mt-2">
              運営・管理機能の入口です。必要なメニューを選択してください。
            </p>
            <p className="mt-4 flex flex-wrap gap-4 text-ink text-sm font-bold">
              <Link href="/mypage" className="underline underline-offset-4">マイページ</Link>
              <Link href="/account/password" className="underline underline-offset-4">パスワード設定</Link>
            </p>
          </div>

          <Link
            href="/"
            className="shrink-0 text-ink text-sm font-bold hover:underline inline-flex items-center gap-1 mt-1"
          >
            ← トップに戻る
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {menuItems.map(({ href, title, description, Icon }) => (
            <Link
              key={href}
              href={href}
              className="group rounded-xl border border-rule bg-paper shadow-sm hover:shadow-md transition-all duration-200 hover:-translate-y-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2"
            >
              <div className="p-5">
                <div className="flex items-start gap-3">
                  <span className="inline-flex items-center justify-center w-11 h-11 rounded-lg bg-mist text-graphite group-hover:bg-ink/10 group-hover:text-ink transition-colors">
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="text-base font-bold text-ink">
                        {title}
                      </h2>
                      <MessageSquare
                        className="w-4 h-4 text-graphite/40 group-hover:text-graphite/70 transition-colors"
                        aria-hidden="true"
                      />
                    </div>
                    <p className="text-sm text-graphite/70 mt-1 line-clamp-2">
                      {description}
                    </p>
                    <div className="mt-4 text-ink text-sm font-bold inline-flex items-center gap-1 group-hover:underline decoration-2 underline-offset-4">
                      開く
                      <Users className="w-4 h-4" aria-hidden="true" />
                    </div>
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </main>
    </div>
  );
}
