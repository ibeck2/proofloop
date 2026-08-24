"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { Bookmark, CalendarDays, CalendarCheck, Clock, MapPin, Video, ChevronRight } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { asRow } from "@/lib/supabase-rows";
import SearchOrgCard from "@/components/SearchOrgCard";
import { useSavedOrganizations } from "@/hooks/useSavedOrganizations";

type SavedOrgRow = {
  id: string;
  name: string | null;
  university: string | null;
  category: string | null;
  description: string | null;
  logo_url: string | null;
  member_count: string | null;
  activity_frequency: string | null;
  is_intercollege: boolean | null;
  target_grades: string | null;
  selection_process: string | null;
};

type SavedEventWithDetails = {
  id: string;
  title: string | null;
  event_date: string;
  location: string | null;
  description: string | null;
  organization_id: string;
  organizations: { name: string | null } | null;
};

export default function MypageSavedPage() {
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [savedEvents, setSavedEvents] = useState<SavedEventWithDetails[]>([]);
  const [savedEventsLoading, setSavedEventsLoading] = useState(false);
  const [savedOrgs, setSavedOrgs] = useState<SavedOrgRow[]>([]);
  const [savedOrgsLoading, setSavedOrgsLoading] = useState(false);
  const { toggle: toggleSavedOrg } = useSavedOrganizations();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (cancelled) return;
      setUserId(user?.id ?? null);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!userId) {
      setSavedEvents([]);
      return;
    }
    let cancelled = false;
    setSavedEventsLoading(true);
    (async () => {
      const { data, error } = await supabase
        .from("saved_events")
        .select(
          `
          event_id,
          events (
            id,
            title,
            event_date,
            location,
            description,
            organization_id,
            organizations ( name )
          )
        `
        )
        .eq("user_id", userId);
      if (cancelled) return;
      if (error) {
        console.error("saved_events fetch error:", error);
        setSavedEvents([]);
        setSavedEventsLoading(false);
        return;
      }
      const list: SavedEventWithDetails[] = [];
      for (const row of data ?? []) {
        const ev = asRow<{ events: SavedEventWithDetails | null }>(row).events;
        if (ev && typeof ev === "object" && ev.id) list.push(ev);
      }
      setSavedEvents(list);
      setSavedEventsLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => {
    if (!userId) {
      setSavedOrgs([]);
      return;
    }
    let cancelled = false;
    setSavedOrgsLoading(true);
    (async () => {
      const { data, error } = await supabase
        .from("saved_organizations")
        .select(
          `
          organization_id,
          organizations (
            id,
            name,
            university,
            category,
            description,
            logo_url,
            member_count,
            activity_frequency,
            is_intercollege,
            target_grades,
            selection_process
          )
        `
        )
        .eq("user_id", userId);
      if (cancelled) return;
      if (error) {
        console.error("saved_organizations fetch error:", error);
        setSavedOrgs([]);
        setSavedOrgsLoading(false);
        return;
      }
      const list: SavedOrgRow[] = [];
      for (const row of data ?? []) {
        const o = asRow<{ organizations: SavedOrgRow | null }>(row).organizations;
        if (o && typeof o === "object" && o.id) list.push(o);
      }
      setSavedOrgs(list);
      setSavedOrgsLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const formatEventDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleDateString("ja-JP", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  if (loading) {
    return (
      <main className="max-w-7xl mx-auto px-4 py-8 md:py-12">
        <p className="text-graphite/70 text-sm">読み込み中...</p>
      </main>
    );
  }

  if (!userId) {
    return (
      <main className="max-w-7xl mx-auto px-4 py-8 md:py-12">
        <p className="text-graphite text-sm">ログインが必要です。</p>
      </main>
    );
  }

  return (
    <main className="max-w-7xl mx-auto px-4 py-8 md:py-12">
      <h1 className="text-ink text-2xl font-bold font-mincho mb-8">保存した情報</h1>
      <div className="grid gap-6 sm:grid-cols-1">
        <div className="bg-paper border border-rule rounded-lg p-6 shadow-sm">
          <h3 className="text-graphite font-bold text-base mb-3 flex items-center gap-2">
            <Bookmark className="w-[22px] h-[22px] text-ink" aria-hidden="true" />
            お気に入り団体
          </h3>
          {savedOrgsLoading ? (
            <div className="flex flex-col items-center justify-center py-10 px-4 rounded-lg bg-mist/80 border border-dashed border-rule">
              <p className="text-graphite/70 text-sm">読み込み中...</p>
            </div>
          ) : savedOrgs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 px-4 rounded-lg bg-mist/80 border border-dashed border-rule">
              <Bookmark className="w-9 h-9 text-graphite/40 mb-2" aria-hidden="true" />
              <p className="text-graphite/70 text-sm text-center">※お気に入り登録した団体はまだありません</p>
              <p className="text-graphite/70 text-xs mt-1">団体詳細ページからお気に入り登録できます</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {savedOrgs.map((org) => (
                <SearchOrgCard
                  key={org.id}
                  id={org.id}
                  name={org.name ?? "（団体名なし）"}
                  university={org.university}
                  category={org.category}
                  description={org.description}
                  logoUrl={org.logo_url}
                  memberCount={org.member_count}
                  activityFrequency={org.activity_frequency}
                  isIntercollege={org.is_intercollege}
                  targetGrades={org.target_grades}
                  selectionProcess={org.selection_process}
                  isFavorite={true}
                  onFavoriteClick={() => {
                    toggleSavedOrg(org.id);
                    setSavedOrgs((prev) => prev.filter((o) => o.id !== org.id));
                  }}
                />
              ))}
            </div>
          )}
        </div>
        <div className="bg-paper border border-rule rounded-lg p-6 shadow-sm">
          <h3 className="text-graphite font-bold text-base mb-3 flex items-center gap-2">
            <CalendarDays className="w-[22px] h-[22px] text-ink" aria-hidden="true" />
            保存したイベント
          </h3>
          {savedEventsLoading ? (
            <div className="flex flex-col items-center justify-center py-10 px-4 rounded-lg bg-mist/80 border border-dashed border-rule">
              <p className="text-graphite/70 text-sm">読み込み中...</p>
            </div>
          ) : savedEvents.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 px-4 rounded-lg bg-mist/80 border border-dashed border-rule">
              <CalendarCheck className="w-9 h-9 text-graphite/40 mb-2" aria-hidden="true" />
              <p className="text-graphite/70 text-sm text-center">※保存したイベントはまだありません</p>
              <p className="text-graphite/70 text-xs mt-1">イベント一覧から保存できます</p>
            </div>
          ) : (
            <ul className="space-y-4">
              {savedEvents.map((ev) => (
                <li key={ev.id}>
                  <Link
                    href={`/events/${ev.id}`}
                    className="block bg-mist/50 border border-rule rounded-lg p-5 hover:border-ink/30 hover:bg-mist transition-colors"
                  >
                    <span className="text-xs font-bold text-graphite/70 uppercase tracking-wider">
                      {ev.organizations?.name ?? "団体"}
                    </span>
                    <h4 className="text-ink font-bold text-base mt-1">{ev.title ?? "（タイトルなし）"}</h4>
                    <div className="flex flex-wrap items-center gap-3 text-sm text-graphite mt-2">
                      <span className="flex items-center gap-1">
                        <Clock className="w-[18px] h-[18px]" aria-hidden="true" />
                        {formatEventDate(ev.event_date)}
                      </span>
                      {ev.location && (
                        <span className="flex items-center gap-1">
                          {ev.location.startsWith("http") ? (
                            <Video className="w-[18px] h-[18px]" aria-hidden="true" />
                          ) : (
                            <MapPin className="w-[18px] h-[18px]" aria-hidden="true" />
                          )}
                          {ev.location.length > 50 ? ev.location.slice(0, 50) + "…" : ev.location}
                        </span>
                      )}
                    </div>
                    {ev.description && (
                      <p className="text-graphite text-sm line-clamp-2 mt-2">{ev.description}</p>
                    )}
                    <span className="mt-2 inline-flex items-center gap-1 text-ink text-sm font-bold">
                      団体詳細を見る
                      <ChevronRight className="w-4 h-4" aria-hidden="true" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </main>
  );
}
