"use client";

import { canOpenClub } from "@/lib/clubSync";
import Link from "next/link";
import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Pencil,
  Users,
  ClipboardList,
  Mail,
  Kanban,
  Megaphone,
  CalendarDays,
  CalendarClock,
  Images,
  Star,
  Wallet,
  LogOut,
  User,
  type LucideIcon,
} from "lucide-react";
import { useClubOrganization } from "@/contexts/ClubOrganizationContext";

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

function linkClassFor(pathname: string | null, path: string, exact?: boolean): string {
  const pathOnly = path.split("?")[0];
  const active = exact
    ? pathname === pathOnly
    : pathname === pathOnly || (pathname?.startsWith(pathOnly + "/") ?? false);
  return active
    ? "flex items-center gap-3 px-4 py-3 rounded bg-mist text-ink"
    : "flex items-center gap-3 px-4 py-3 rounded text-graphite hover:text-ink hover:bg-mist transition-colors";
}

function ClubNavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { withOrgQuery, access } = useClubOrganization();
  return (
    <nav className="flex flex-col gap-2">
      {CLUB_NAV_LINKS.filter(x=>canOpenClub(x.href,access)).map(({ href, label, Icon, exact }) => (
        <Link
          key={href}
          className={linkClassFor(pathname, href, exact)}
          href={withOrgQuery(href)}
          onClick={onNavigate}
        >
          <Icon className="w-6 h-6" aria-hidden="true" />
          <span className="text-sm font-medium">{label}</span>
        </Link>
      ))}
    </nav>
  );
}

export default function ClubSidebar() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function logout() {
    if (pending) return;
    setPending(true);
    setFailed(false);
    try {
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) throw error;
      router.replace("/");
    } catch {
      setFailed(true);
      setPending(false);
    }
  }

  return (
    <aside className="hidden w-64 flex-col bg-paper border-r border-rule lg:flex shrink-0">
      <div className="flex h-full flex-col justify-between p-6">
        <div className="flex flex-col gap-8">
          <p className="text-graphite text-xs">団体運営</p>
          <ClubNavLinks />
        </div>
        <div className="pt-6 border-t border-rule">
          <Link
            className="flex items-center gap-3 px-4 py-2 text-graphite hover:text-ink transition-colors"
            href="/mypage"
          >
            <User className="w-5 h-5" aria-hidden="true" />
            <span className="text-sm font-medium">マイページ</span>
          </Link>
          <button type="button" disabled={pending} onClick={logout}
            className="flex w-full items-center gap-3 px-4 py-2 text-graphite hover:text-ink disabled:opacity-60">
            <LogOut className="w-5 h-5" aria-hidden="true" />
            <span className="text-sm font-medium">{pending ? "ログアウト中…" : "ログアウト"}</span>
          </button>
          {failed && <p role="alert" className="mt-2 text-sm text-seal">ログアウトできませんでした。もう一度お試しください。</p>}
        </div>
      </div>
    </aside>
  );
}
