"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, useCallback, useEffect } from "react";
import {
  BookOpen,
  CalendarDays,
  Home,
  Menu,
  Moon,
  Newspaper,
  Search,
  Sun,
  User,
  X,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { withOrgIdQuery } from "@/lib/organizationMembers";
import { supabase } from "@/lib/supabase";
import { canOpenClub, useMobileAccess } from "@/lib/clubSync";
import { CLUB_NAV_LINKS } from "@/components/ClubSidebar";
import { useTheme } from "@/contexts/ThemeContext";
import { isPathActive } from "@/lib/nav/activeLink";
import UserMenu from "@/components/nav/UserMenu";

const STUDENT_PATHS = [
  "/",
  "/search",
  "/classinfo",
  "/schedule",
  "/mypage",
  "/timeline",
  "/guide",
];

function isStudentPath(pathname: string): boolean {
  if (pathname === "/") return true;
  return STUDENT_PATHS.some((p) => p !== "/" && pathname.startsWith(p));
}

function isClubPath(pathname: string): boolean {
  return pathname.startsWith("/club");
}

type NavItem = { href: string; label: string; Icon: LucideIcon; matchPrefixes: readonly string[] };

const PRIMARY_NAV_LINKS: NavItem[] = [
  { href: "/search", label: "検索", Icon: Search, matchPrefixes: ["/search"] },
  { href: "/timeline", label: "新着情報", Icon: Newspaper, matchPrefixes: ["/timeline"] },
  { href: "/schedule", label: "カレンダー", Icon: CalendarDays, matchPrefixes: ["/schedule"] },
  { href: "/guide", label: "新入生へ", Icon: BookOpen, matchPrefixes: ["/guide"] },
];

const MOBILE_NAV_LINKS: NavItem[] = [
  { href: "/", label: "ホーム", Icon: Home, matchPrefixes: ["/"] },
  { href: "/search", label: "検索", Icon: Search, matchPrefixes: ["/search"] },
  { href: "/timeline", label: "新着", Icon: Newspaper, matchPrefixes: ["/timeline"] },
  { href: "/schedule", label: "カレンダー", Icon: CalendarDays, matchPrefixes: ["/schedule"] },
  { href: "/guide", label: "新入生へ", Icon: BookOpen, matchPrefixes: ["/guide"] },
  { href: "/mypage", label: "マイページ", Icon: User, matchPrefixes: ["/mypage"] },
];

// The drawer is mounted above ClubOrganizationProvider, so read its resolved URL.
function MobileClubNav({ onNavigate }: { onNavigate: () => void }) {
  const pathname = usePathname();
  const orgId = useSearchParams().get("orgId");
  const access=useMobileAccess(orgId);
  return (
    <nav className="flex-1 px-2 py-4 flex flex-col gap-1 overflow-y-auto">
      {CLUB_NAV_LINKS.filter(x=>canOpenClub(x.href,access)).map(({ href, label, Icon, exact }) => {
        const pathOnly = href.split("?")[0];
        const active = exact ? pathname === pathOnly : isPathActive(pathname ?? "", [pathOnly]);
        return (
          <Link
            key={href}
            aria-current={active ? "page" : undefined}
            href={withOrgIdQuery(href, orgId)}
            onClick={onNavigate}
            className={`flex items-center gap-3 px-4 py-3 font-bold text-sm transition-colors ${
              active ? "bg-mist text-ink" : "text-graphite hover:bg-mist hover:text-ink"
            }`}
          >
            <Icon className="w-5 h-5" aria-hidden="true" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const showStudentNav = isStudentPath(pathname ?? "");
  const showClubNav = isClubPath(pathname ?? "");
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [activeMenuTab, setActiveMenuTab] = useState<"general" | "admin">("general");
  const [session, setSession] = useState<{
    user: { id: string; email?: string; user_metadata?: { full_name?: string; name?: string } };
  } | null>(null);
  const [profileDisplayName, setProfileDisplayName] = useState<string | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);

  const [adminId,setAdminId]=useState<string|null>(null);
  const isAdmin=!!adminId && adminId===session?.user.id;
  const [accountRevision,refreshAccount]=useState(0);

  useEffect(() => {
    let active = true;
    let known: string | null = null;
    const refresh=()=>{if(active && document.visibilityState!=="hidden")refreshAccount(x=>x+1);};
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, next) => {
      if(!active) return;
      const id = next?.user.id ?? null;
      if(id!==known || !id) {
        setAdminId(null);
        setProfileDisplayName(null);
        setProfileLoaded(!id);
      }
      known=id;
      setSession(next ?? null);
      if(event==="PASSWORD_RECOVERY" && window.location.pathname!=="/account/password") {
        // A site-root recovery redirect still goes through the signed-in account screen.
        setTimeout(()=>{if(active)router.replace("/account/password")},0);
      }
      if(event==="USER_UPDATED" || event==="SIGNED_IN")refresh();
    });
    window.addEventListener("proofloop:profile-saved",refresh);
    window.addEventListener("focus",refresh);
    return () => {
      active=false;
      window.removeEventListener("proofloop:profile-saved",refresh);
      window.removeEventListener("focus",refresh);
      subscription.unsubscribe();
    };
  }, [router]);

  useEffect(() => {
    const id=session?.user.id;
    if(!id)return;
    let cancelled=false;
    (async()=>{
      try {
        const {data,error}=await supabase.from("profiles").select("display_name,full_name,role").eq("id",id).maybeSingle();
        if(cancelled)return;
        setAdminId(!error && data?.role==="admin" ? id : null);
        setProfileDisplayName(data?.display_name?.trim()||data?.full_name?.trim()||null);
      } catch {
        if(!cancelled)setAdminId(null);
      } finally { if(!cancelled)setProfileLoaded(true); }
    })();
    return ()=>{cancelled=true};
  },[session?.user.id,accountRevision]);

  // 団体管理ページに入ったら管理者用タブをデフォルトにする（一般ページから遷移してきた場合も追従させる）
  useEffect(() => {
    if (showClubNav) setActiveMenuTab("admin");
  }, [showClubNav]);

  // ドロワーが開いている間は背後の本体をスクロールさせない（スワイプが後ろに抜けるのを防ぐ）
  useEffect(() => {
    if (!isMenuOpen) return;
    const original = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = original;
    };
  }, [isMenuOpen]);

  const displayName =
    profileDisplayName ??
    session?.user?.user_metadata?.full_name ??
    session?.user?.user_metadata?.name ??
    (session?.user?.email ? `(${session.user.email})` : null) ??
    "ゲスト";
  const loginLabel = `ログイン中: ${displayName}さん`;

  const closeMenu = useCallback(() => setIsMenuOpen(false), []);

  const handleLogout = useCallback(async () => {
    try {
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) throw error;
      closeMenu();
      router.replace("/");
    } catch {
      toast.error("ログアウトできませんでした。もう一度お試しください。");
    }
  }, [router, closeMenu]);

  const showMobileMenuButton = showStudentNav || showClubNav;

  return (
    <>
      {/* 共通ヘッダー: ロゴ + 学生向けナビ（学生パスのみ） + モバイル用ハンバーガー（学生パス・団体管理パス） */}
      <header className="sticky top-0 z-[100] w-full bg-paper border-b border-rule shrink-0">
        <div className="px-4 md:px-6 h-14 flex items-center justify-between gap-4">
          <Link
            href="/"
            className="flex items-center text-ink hover:opacity-90 transition-opacity"
            aria-label="ProofLoop ホーム"
          >
            <span className="font-numeric font-black text-xl md:text-2xl tracking-[-0.03em]">
              ProofLoop
            </span>
          </Link>
          {/* ロゴ以外は常時レンダリングされるこの1つのグループにまとめる。
              justify-betweenの直接の子をLogoとこのグループの2つだけに保つことで、
              showStudentNav/showMobileMenuButtonの有無でトップレベルの子要素数が
              変わりレイアウトが崩れるのを防ぐ（ダークモードトグル追加時に実際に発生した）。 */}
          <div className="flex items-center gap-6 md:gap-8">
            {showStudentNav && (
              <nav className="hidden lg:flex items-center gap-6 lg:gap-8 text-graphite font-bold text-sm shrink-0">
                {PRIMARY_NAV_LINKS.map(({ href, label, Icon, matchPrefixes }) => {
                  const active = isPathActive(pathname ?? "", matchPrefixes);
                  return (
                    <Link
                      key={href}
                      href={href}
                      aria-current={active ? "page" : undefined}
                      className={`flex items-center gap-2 pb-1 border-b-2 transition-colors ${
                        active
                          ? "text-ink border-ink"
                          : "text-graphite border-transparent hover:text-ink"
                      }`}
                    >
                      <Icon className="w-5 h-5" aria-hidden="true" />
                      {label}
                    </Link>
                  );
                })}
              </nav>
            )}
            {/* アクションボタン群（ユーザーメニュー/ログイン・ダークモードトグル・ハンバーガー）。
                トグルは常時表示、ハンバーガーはshowMobileMenuButtonの時だけ表示するため、
                このdiv自体は条件分岐せず常にレンダリングしてgap-3を維持する。 */}
            <div className="flex items-center gap-3">
              {showStudentNav && (
                <div className="hidden lg:flex items-center gap-3">
                  {session ? (
                    <UserMenu
                      displayName={profileLoaded ? displayName : "ゲスト"}
                      onLogout={handleLogout} isAdmin={isAdmin}
                    />
                  ) : (
                    <>
                      <Link
                        href="/login"
                        className="inline-flex items-center justify-center bg-paper border border-ink text-ink hover:bg-ink hover:text-paper transition-colors px-6 h-10 font-bold text-sm rounded-none"
                      >
                        ログイン
                      </Link>
                      <Link
                        href="/signup"
                        className="inline-flex items-center justify-center bg-seal text-paper hover:opacity-90 transition px-6 h-10 font-bold text-sm rounded-none"
                      >
                        新規登録
                      </Link>
                    </>
                  )}
                </div>
              )}
              <button
                type="button"
                aria-label={theme === "dark" ? "ライトモードに切り替え" : "ダークモードに切り替え"}
                onClick={toggleTheme}
                className="inline-flex p-2 text-graphite hover:text-ink transition-colors"
              >
                {theme === "dark" ? (
                  <Sun className="w-5 h-5" aria-hidden="true" />
                ) : (
                  <Moon className="w-5 h-5" aria-hidden="true" />
                )}
              </button>
              {showMobileMenuButton && (
                <button
                  type="button"
                  aria-label="メニューを開く"
                  aria-expanded={isMenuOpen}
                  className="lg:hidden p-2 -mr-2 text-graphite hover:text-ink transition-colors"
                  onClick={() => setIsMenuOpen((prev) => !prev)}
                >
                  {isMenuOpen ? (
                    <X className="w-7 h-7" aria-hidden="true" />
                  ) : (
                    <Menu className="w-7 h-7" aria-hidden="true" />
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* モバイル用ドロワー（横からスライド） */}
      {showMobileMenuButton && (
        <>
          <div
            role="presentation"
            aria-hidden={!isMenuOpen}
            className={`lg:hidden fixed inset-0 z-[110] overscroll-contain touch-none bg-black/40 transition-opacity duration-200 ${
              isMenuOpen ? "opacity-100" : "opacity-0 pointer-events-none"
            }`}
            onClick={closeMenu}
          />
          <aside
            aria-label="メニュー"
            aria-hidden={!isMenuOpen}
            className={`lg:hidden fixed top-0 right-0 z-[120] h-full w-[min(280px,85vw)] max-w-[280px] bg-paper shadow-xl overscroll-contain transition-transform duration-200 ease-out ${
              isMenuOpen ? "translate-x-0" : "translate-x-full"
            }`}
          >
            <div className="flex flex-col h-full pt-14 pb-6">
              <div className="px-4 pb-4 border-b border-rule">
                {showClubNav ? (
                  <div className="flex gap-2" role="tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeMenuTab === "admin"}
                      onClick={() => setActiveMenuTab("admin")}
                      className={`flex-1 py-2 text-sm font-bold transition-colors ${
                        activeMenuTab === "admin"
                          ? "bg-ink text-paper"
                          : "bg-mist text-graphite hover:text-ink"
                      }`}
                    >
                      管理者用
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeMenuTab === "general"}
                      onClick={() => setActiveMenuTab("general")}
                      className={`flex-1 py-2 text-sm font-bold transition-colors ${
                        activeMenuTab === "general"
                          ? "bg-ink text-paper"
                          : "bg-mist text-graphite hover:text-ink"
                      }`}
                    >
                      一般
                    </button>
                  </div>
                ) : (
                  <span className="font-body font-bold text-ink text-lg">メニュー</span>
                )}
              </div>
              {showClubNav && activeMenuTab === "admin" ? (
                <Suspense fallback={<p className="flex-1 p-4" role="status">メニューを読み込み中…</p>}>
                  <MobileClubNav onNavigate={closeMenu} />
                </Suspense>
              ) : (
                <nav className="flex-1 px-2 py-4 flex flex-col gap-1 overflow-y-auto">
                  {MOBILE_NAV_LINKS.map(({ href, label, Icon, matchPrefixes }) => {
                    const active = isPathActive(pathname ?? "", matchPrefixes);
                    return (
                      <Link
                        key={href}
                        href={href}
                        onClick={closeMenu}
                        aria-current={active ? "page" : undefined}
                        className={`flex items-center gap-3 px-4 py-3 font-bold text-sm transition-colors ${
                          active ? "bg-mist text-ink" : "text-graphite hover:bg-mist hover:text-ink"
                        }`}
                      >
                        <Icon className="w-5 h-5" aria-hidden="true" />
                        {label}
                      </Link>
                    );
                  })}
                </nav>
              )}
              <div className="px-4 pt-4 border-t border-rule flex flex-col gap-2">
                {session ? (
                  <>
                    <Link
                      href="/mypage"
                      onClick={closeMenu}
                      className="flex items-center gap-2 px-4 py-3 rounded-lg font-bold text-sm text-ink bg-mist"
                    >
                      <User className="w-5 h-5" aria-hidden="true" />
                      マイページ
                    </Link>
                    {isAdmin && <a className="px-4 py-3 font-bold text-sm text-ink" href="/admin" onClick={closeMenu}>運営管理画面</a>}
                    <Link className="px-4 py-3 font-bold text-sm text-ink" href="/account/password" onClick={closeMenu}>パスワード設定</Link>
                    <div className="flex items-center gap-2 text-graphite text-sm font-medium px-2 py-2 break-all">
                      {profileLoaded ? loginLabel : "ログイン中: ゲストさん"}
                    </div>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full inline-flex items-center justify-center bg-paper border border-ink text-ink hover:bg-ink hover:text-paper transition-colors py-3 font-bold text-sm rounded-none"
                    >
                      ログアウト
                    </button>
                  </>
                ) : (
                  <>
                    <Link
                      href="/login"
                      onClick={closeMenu}
                      className="w-full inline-flex items-center justify-center bg-paper border border-ink text-ink hover:bg-ink hover:text-paper transition-colors py-3 font-bold text-sm rounded-none"
                    >
                      ログイン
                    </Link>
                    <Link
                      href="/signup"
                      onClick={closeMenu}
                      className="w-full inline-flex items-center justify-center bg-seal text-paper hover:opacity-90 transition py-3 font-bold text-sm rounded-none"
                    >
                      新規登録
                    </Link>
                  </>
                )}
              </div>
            </div>
          </aside>
        </>
      )}
      {children}
      {/* 学生向けモバイルフッター */}
      {showStudentNav && (
        <nav className="lg:hidden fixed bottom-0 left-0 w-full bg-paper border-t border-rule flex justify-around py-3 z-50 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]">
          {MOBILE_NAV_LINKS.map(({ href, label, Icon, matchPrefixes }) => {
            const active = isPathActive(pathname ?? "", matchPrefixes);
            return (
              <Link
                key={href}
                className={`flex flex-col items-center gap-1 ${active ? "text-ink" : "text-graphite hover:text-ink"}`}
                href={href}
                aria-current={active ? "page" : undefined}
              >
                <Icon className="w-6 h-6" aria-hidden="true" />
                <span className="text-[10px] font-bold">{label}</span>
              </Link>
            );
          })}
        </nav>
      )}
    </>
  );
}
