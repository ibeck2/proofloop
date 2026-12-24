"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, ChevronDown, LogOut, User, KeyRound, ShieldCheck } from "lucide-react";

type UserMenuProps = {
  displayName: string;
  isAdmin?: boolean;
  onLogout: () => void;
};

export default function UserMenu({ displayName, onLogout, isAdmin }: UserMenuProps) {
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
        <span className="truncate max-w-[10rem]">{displayName}さん</span>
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
          {isAdmin && <a href="/admin" role="menuitem" onClick={close} className="flex items-center gap-2 px-4 py-2.5 text-sm text-ink font-bold hover:bg-mist"><ShieldCheck size={16} aria-hidden/>運営管理画面</a>}
          <Link href="/account/password" role="menuitem" onClick={close} className="flex items-center gap-2 px-4 py-2.5 text-sm text-graphite hover:bg-mist"><KeyRound size={16} aria-hidden/>パスワード設定</Link>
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
