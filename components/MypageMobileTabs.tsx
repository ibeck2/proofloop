"use client";

import { useEffect, useRef } from "react";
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
  const nav = useRef<HTMLElement>(null);
  useEffect(()=>{
    const current = nav.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if(current && nav.current?.parentElement)nav.current.parentElement.scrollLeft=Math.max(0,current.offsetLeft-16);
  },[pathname]);
  return (
    <div className="lg:hidden shrink-0 bg-paper border-b border-rule overflow-x-auto">
      <nav ref={nav} aria-label="マイページ" className="relative flex w-max min-w-full px-2">
        {MYPAGE_NAV_LINKS.map(({ href, label, Icon, exact }) => (
          <Link key={href} href={href} aria-current={pathname===href?"page":undefined} className={tabClassFor(pathname, href, exact)}>
            <Icon className="w-4 h-4" aria-hidden="true" />
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
