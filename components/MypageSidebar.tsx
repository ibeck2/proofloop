"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Pencil,
  ClipboardList,
  Bookmark,
  Mail,
  Bell, KeyRound,
  Home,
  type LucideIcon,
} from "lucide-react";

export const MYPAGE_NAV_LINKS: Array<{ href: string; label: string; Icon: LucideIcon; exact?: boolean }> = [
  { href: "/mypage", label: "ホーム", Icon: LayoutDashboard, exact: true },
  { href: "/mypage/profile", label: "プロフィール編集", Icon: Pencil, exact: true },
  { href: "/mypage/applications", label: "応募・所属団体", Icon: ClipboardList, exact: true },
  { href: "/mypage/saved", label: "保存した情報", Icon: Bookmark, exact: true },
  { href: "/mypage/messages", label: "メッセージ", Icon: Mail, exact: true },
  { href: "/mypage/notifications", label: "通知設定", Icon: Bell, exact: true },
  { href: "/account/password", label: "パスワード設定", Icon: KeyRound, exact: true },
];

function linkClassFor(pathname: string | null, path: string, exact?: boolean): string {
  const active = exact ? pathname === path : pathname === path || (pathname?.startsWith(path + "/") ?? false);
  return active
    ? "flex items-center gap-3 px-4 py-3 rounded bg-mist text-ink"
    : "flex items-center gap-3 px-4 py-3 rounded text-graphite hover:text-ink hover:bg-mist transition-colors";
}

function MypageNavLinks() {
  const pathname = usePathname();
  return (
    <nav className="flex flex-col gap-2">
      {MYPAGE_NAV_LINKS.map(({ href, label, Icon, exact }) => (
        <Link key={href} aria-current={pathname===href?"page":undefined} className={linkClassFor(pathname, href, exact)} href={href}>
          <Icon className="w-6 h-6" aria-hidden="true" />
          <span className="text-sm font-medium">{label}</span>
        </Link>
      ))}
    </nav>
  );
}

export default function MypageSidebar() {
  return (
    <aside className="hidden w-60 flex-col bg-paper border-r border-rule lg:flex shrink-0">
      <div className="flex h-full flex-col justify-between px-4 py-6">
        <div className="flex flex-col gap-8">
          <p className="text-graphite text-xs">マイページ</p>
          <MypageNavLinks />
        </div>
        <div className="pt-6 border-t border-rule">
          <Link
            className="flex items-center gap-3 px-4 py-2 text-graphite hover:text-ink transition-colors"
            href="/"
          >
            <Home className="w-5 h-5" aria-hidden="true" />
            <span className="text-sm font-medium">サイトトップへ</span>
          </Link>
        </div>
      </div>
    </aside>
  );
}
