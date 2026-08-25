"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import {
  LayoutDashboard,
  Pencil,
  ClipboardList,
  Bookmark,
  Mail,
  ChevronRight,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import {
  fetchMyOrganizationMemberships,
  type OrganizationMembership,
} from "@/lib/organizationMembers";

type UserRow = {
  id: string;
  name: string | null;
  email: string | null;
  role: string | null;
};

type SummaryCounts = {
  applications: number;
  saved: number;
  unreadMessages: number;
};

export default function MypageDashboardPage() {
  const [userId, setUserId] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [userName, setUserName] = useState<string | null>(null);
  const [profileDisplayName, setProfileDisplayName] = useState("");
  const [userEmail, setUserEmail] = useState<string>("");
  const [managedMemberships, setManagedMemberships] = useState<OrganizationMembership[]>([]);
  const [summary, setSummary] = useState<SummaryCounts>({ applications: 0, saved: 0, unreadMessages: 0 });
  const [summaryLoading, setSummaryLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: { user: authUser }, error: authError } = await supabase.auth.getUser();
      if (cancelled) return;
      if (authError || !authUser) {
        setAuthChecked(true);
        setIsLoading(false);
        return;
      }
      setUserId(authUser.id);
      setAuthChecked(true);

      const authEmail =
        authUser.email?.trim() ||
        (typeof authUser.new_email === "string" ? authUser.new_email.trim() : "") ||
        "";
      setUserEmail(authEmail);

      const metaName =
        (authUser.user_metadata?.full_name as string | undefined)?.trim() ||
        (authUser.user_metadata?.name as string | undefined)?.trim() ||
        "";

      try {
        const { data: userRows, error: userError } = await supabase
          .from("users")
          .select("id, name, email, role")
          .eq("id", authUser.id)
          .limit(1);
        if (cancelled) return;
        if (!userError && userRows?.length) {
          const row = userRows[0] as UserRow;
          setUserName(row.name?.trim() || metaName || null);
        } else {
          setUserName(metaName || null);
        }
      } catch {
        if (!cancelled) setUserName(metaName || null);
      }

      const { data: profileRow } = await supabase
        .from("profiles")
        .select("display_name")
        .eq("id", authUser.id)
        .maybeSingle();
      if (cancelled) return;
      setProfileDisplayName((profileRow as { display_name?: string | null } | null)?.display_name ?? "");

      setIsLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const loadManagedMemberships = useCallback(async () => {
    if (!userId) {
      setManagedMemberships([]);
      return;
    }
    const { data, error } = await fetchMyOrganizationMemberships(supabase, userId);
    if (error) {
      console.warn("mypage: organization memberships:", error.message);
    }
    setManagedMemberships(data);
  }, [userId]);

  useEffect(() => {
    void loadManagedMemberships();
  }, [loadManagedMemberships]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible" && userId) {
        void loadManagedMemberships();
      }
    };
    const onFocus = () => {
      if (userId) void loadManagedMemberships();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onFocus);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onFocus);
    };
  }, [userId, loadManagedMemberships]);

  useEffect(() => {
    if (!userId) {
      setSummary({ applications: 0, saved: 0, unreadMessages: 0 });
      return;
    }
    let cancelled = false;
    setSummaryLoading(true);
    (async () => {
      const [
        { count: applicationsCount, error: applicationsError },
        { count: savedOrgsCount, error: savedOrgsError },
        { count: savedEventsCount, error: savedEventsError },
        { data: appIdRows, error: appIdsError },
      ] = await Promise.all([
        supabase
          .from("applications")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId)
          .neq("is_chat_only", true),
        supabase
          .from("saved_organizations")
          .select("organization_id", { count: "exact", head: true })
          .eq("user_id", userId),
        supabase
          .from("saved_events")
          .select("event_id", { count: "exact", head: true })
          .eq("user_id", userId),
        // 未読メッセージ数の対象IDは /mypage/messages が表示する対象と揃える必要があるため、
        // 「応募中の団体数」カードとは異なり is_chat_only を絞り込まない（messages/page.tsx は
        // is_chat_only の有無を問わず全application を対象に未読バッジを出しているため、ここで
        // 絞り込むとチャットのみのスレッドの未読がダッシュボードにだけ反映されなくなる）。
        supabase.from("applications").select("id").eq("user_id", userId),
      ]);
      if (cancelled) return;

      if (applicationsError) console.warn("mypage summary: applications count:", applicationsError.message);
      if (savedOrgsError) console.warn("mypage summary: saved_organizations count:", savedOrgsError.message);
      if (savedEventsError) console.warn("mypage summary: saved_events count:", savedEventsError.message);
      if (appIdsError) console.warn("mypage summary: applications id list:", appIdsError.message);

      const appIds = (appIdRows ?? []).map((r: { id: string }) => r.id);
      let unreadMessages = 0;
      if (appIds.length > 0) {
        const { count: unreadCount, error: unreadError } = await supabase
          .from("application_messages")
          .select("id", { count: "exact", head: true })
          .in("application_id", appIds)
          .eq("is_from_club", true)
          .is("read_at", null);
        if (unreadError) console.warn("mypage summary: unread messages count:", unreadError.message);
        unreadMessages = unreadCount ?? 0;
      }
      if (cancelled) return;

      setSummary({
        applications: applicationsCount ?? 0,
        saved: (savedOrgsCount ?? 0) + (savedEventsCount ?? 0),
        unreadMessages,
      });
      setSummaryLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const displayNameLabel = useMemo(() => {
    const fromUsers = userName?.trim() ?? "";
    const fromProfile = profileDisplayName.trim();
    const fromEmail = userEmail.includes("@") ? userEmail.split("@")[0].trim() : userEmail.trim();
    return fromUsers || fromProfile || fromEmail || "ゲスト";
  }, [userName, profileDisplayName, userEmail]);

  if (isLoading) {
    return (
      <main className="max-w-7xl mx-auto px-4 py-8 md:py-12">
        <p className="text-graphite/70 text-sm">読み込み中...</p>
      </main>
    );
  }

  if (authChecked && !userId) {
    return (
      <main className="max-w-7xl mx-auto px-4 py-8 md:py-12">
        <div className="min-h-[60vh] flex items-center justify-center">
          <div className="w-full max-w-md bg-paper border border-rule rounded-xl shadow-sm p-8 text-center">
            <h2 className="text-ink text-lg font-bold font-mincho mb-3">ログインが必要です</h2>
            <p className="text-graphite text-sm leading-relaxed">
              あなたはまだログインしていません。マイページを利用するにはログインまたは新規登録を行ってください。
            </p>
            <div className="mt-6 flex flex-col gap-3">
              <Link href="/signup" className="inline-flex items-center justify-center w-full bg-ink text-paper px-5 py-2.5 font-bold text-sm hover:bg-ink/90 transition-colors">
                新規登録はこちら
              </Link>
              <Link href="/login" className="inline-flex items-center justify-center w-full border border-rule px-5 py-2.5 font-bold text-sm hover:bg-mist transition-colors">
                ログイン
              </Link>
            </div>
          </div>
        </div>
      </main>
    );
  }

  const summaryCards: Array<{ href: string; label: string; count: number; Icon: typeof ClipboardList }> = [
    { href: "/mypage/applications", label: "応募中の団体", count: summary.applications, Icon: ClipboardList },
    { href: "/mypage/saved", label: "保存した情報", count: summary.saved, Icon: Bookmark },
    { href: "/mypage/messages", label: "未読メッセージ", count: summary.unreadMessages, Icon: Mail },
  ];

  return (
    <main className="max-w-7xl mx-auto px-4 py-8 md:py-12">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
        <h1 className="text-ink text-2xl font-bold font-mincho">マイページ</h1>
        {managedMemberships.length > 0 ? (
          <div className="flex flex-col gap-2 items-stretch sm:items-end shrink-0">
            {managedMemberships.map((m) => (
              <Link
                key={m.membershipId}
                href={`/club/dashboard?orgId=${encodeURIComponent(m.organizationId)}`}
                className="inline-flex items-center justify-center gap-2 bg-ink text-paper px-5 py-2.5 font-bold text-sm hover:bg-ink/90 transition-colors rounded-none border-0"
              >
                <LayoutDashboard className="w-[18px] h-[18px]" aria-hidden="true" />
                {m.organization?.name?.trim() || "団体"}の管理ダッシュボードへ
              </Link>
            ))}
          </div>
        ) : null}
      </div>

      <p className="text-graphite text-base mb-8">
        <span className="font-bold text-ink">{displayNameLabel}</span>
        <span className="text-graphite"> さん、こんにちは</span>
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
        {summaryCards.map(({ href, label, count, Icon }) => (
          <Link
            key={href}
            href={href}
            className="bg-paper border border-rule rounded-lg p-5 shadow-sm hover:border-ink/30 transition-colors flex items-center justify-between"
          >
            <div className="flex items-center gap-3">
              <Icon className="w-6 h-6 text-ink" aria-hidden="true" />
              <div>
                <p className="text-graphite text-xs">{label}</p>
                <p className="text-ink text-2xl font-bold font-numeric tabular-nums">
                  {summaryLoading ? "—" : count}
                </p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-graphite/70 shrink-0" aria-hidden="true" />
          </Link>
        ))}
      </div>

      <Link
        href="/mypage/profile"
        className="inline-flex items-center gap-2 text-sm font-bold text-ink hover:underline"
      >
        <Pencil className="w-4 h-4" aria-hidden="true" />
        プロフィールを編集する
      </Link>
    </main>
  );
}
