"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MYPAGE_NAV_LINKS } from "./MypageSidebar";

function tabClassFor(pathname: string | null, path: string, exact?: boolean): string {
  const active = exact ? pathname === path : pathname === path || (pathname?.startsWith(path + "/") ?? false);
  return active
    ? "shrink-0 flex items-center gap-1.5 px-4 py-2.5 text-sm font-bold text-ink border-b-2 border-ink"
    : "shrink-0 flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-graphite border-b-2 border-transparent";
}

export default function MypageMobileTabs() {
  const pathname = usePathname();
  return (
    <div className="lg:hidden shrink-0 bg-paper border-b border-rule overflow-x-auto">
      <nav className="flex w-max min-w-full px-2">
        {MYPAGE_NAV_LINKS.map(({ href, label, Icon, exact }) => (
          <Link key={href} href={href} className={tabClassFor(pathname, href, exact)}>
            <Icon className="w-4 h-4" aria-hidden="true" />
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
