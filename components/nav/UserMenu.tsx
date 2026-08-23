"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, ChevronDown, LogOut, User } from "lucide-react";

type UserMenuProps = {
  displayName: string;
  onLogout: () => void;
};

export default function UserMenu({ displayName, onLogout }: UserMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => setIsOpen(false), []);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        close();
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen, close]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
        className="inline-flex items-center gap-2 text-graphite hover:text-ink transition-colors text-sm font-bold whitespace-nowrap"
      >
        <User className="w-5 h-5" aria-hidden="true" />
        {displayName}さん
        <ChevronDown className="w-4 h-4" aria-hidden="true" />
      </button>
      {isOpen && (
        <div
          role="menu"
          className="absolute right-0 top-full mt-2 w-48 bg-paper border border-rule shadow-lg z-[105] py-1"
        >
          <Link
            href="/mypage"
            role="menuitem"
            onClick={close}
            className="flex items-center gap-2 px-4 py-2.5 text-sm text-graphite hover:bg-mist hover:text-ink transition-colors"
          >
            <User className="w-4 h-4" aria-hidden="true" />
            マイページ
          </Link>
          <Link
            href="/mypage/notifications"
            role="menuitem"
            onClick={close}
            className="flex items-center gap-2 px-4 py-2.5 text-sm text-graphite hover:bg-mist hover:text-ink transition-colors"
          >
            <Bell className="w-4 h-4" aria-hidden="true" />
            通知設定
          </Link>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              close();
              onLogout();
            }}
            className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-graphite hover:bg-mist hover:text-ink transition-colors text-left"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            ログアウト
          </button>
        </div>
      )}
    </div>
  );
}
