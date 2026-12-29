"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { Bookmark, CalendarDays, CalendarCheck, Clock, MapPin, Video, ChevronRight } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { asRow } from "@/lib/supabase-rows";
import { normalizeJoinedRow } from "@/lib/organizationMembers";
import SearchOrgCard from "@/components/SearchOrgCard";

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
  guest_booking_open: boolean;
  location: string | null;
  description: string | null;
  organization_id: string;
  organizations: { name: string | null } | null;
};

export default function MypageSavedPage() {
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [savedEvents, setSavedEvents] = useState<SavedEventWithDetails[]>([]);
  const [savedEventsLoading, setSavedEventsLoading] = useState(true);
  const [savedOrgs, setSavedOrgs] = useState<SavedOrgRow[]>([]);
  const [savedOrgsLoading, setSavedOrgsLoading] = useState(true);
  const [authFailed, setAuthFailed] = useState(false);
  const [orgsFailed, setOrgsFailed] = useState(false);
  const [eventsFailed, setEventsFailed] = useState(false);
  const [orgAttempt, setOrgAttempt] = useState(0);
  const [eventAttempt, setEventAttempt] = useState(0);
  const pending = useRef(new Set<string>());
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [notice,setNotice] = useState("");
  const [removeError, setRemoveError] = useState("");
  const [requested, setRequested] = useState<"organizations" | "events" | null>(null);
  const section = requested ?? (!savedOrgsLoading && !orgsFailed && !savedOrgs.length && savedEvents.length > 0 ? "events" : "organizations");

  useEffect(() => {
    const sync = () => {
      const hash = window.location.hash;
      setRequested(hash === "#events" ? "events" : hash === "#organizations" ? "organizations" : null);
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data: { user }, error } = await supabase.auth.getUser();
        if (!cancelled) {
          if (error && error.name !== "AuthSessionMissingError") setAuthFailed(true);
          setUserId(user?.id ?? null);
        }
      } catch {
        if (!cancelled) setAuthFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setSavedEventsLoading(true);
    setEventsFailed(false);
    (async () => {
      try {
        const { data, error } = await supabase.from("saved_events")
          .select("event_id, events ( id, title, event_date, guest_booking_open, location, description, organization_id, organizations ( name ) )")
          .eq("user_id", userId);
        if (error) throw error;
        const list = (data ?? []).map((r) => normalizeJoinedRow(asRow<{ events: SavedEventWithDetails | SavedEventWithDetails[] | null }>(r).events))
          .filter((ev): ev is SavedEventWithDetails => !!ev?.id);
        if (!cancelled) setSavedEvents(list);
      } catch {
        if (!cancelled) setEventsFailed(true);
      } finally {
        if (!cancelled) setSavedEventsLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [userId, eventAttempt]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setSavedOrgsLoading(true);
    setOrgsFailed(false);
    (async () => {
      try {
        const { data, error } = await supabase.from("saved_organizations")
          .select("organization_id, organizations ( id, name, university, category, description, logo_url, member_count, activity_frequency, is_intercollege, target_grades, selection_process )")
          .eq("user_id", userId);
        if (error) throw error;
        const list = (data ?? []).map((r) => normalizeJoinedRow(asRow<{ organizations: SavedOrgRow | SavedOrgRow[] | null }>(r).organizations))
          .filter((org): org is SavedOrgRow => !!org?.id);
        if (!cancelled) setSavedOrgs(list);
      } catch {
        if (!cancelled) setOrgsFailed(true);
      } finally {
        if (!cancelled) setSavedOrgsLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [userId, orgAttempt]);

  // A saved item only supports removal here. A failed or repeated click must never add it back.
  const remove = async (kind: "org" | "event", id: string) => {
    const key = kind + id;
    if (!userId || pending.current.has(key)) return;
    pending.current.add(key);
    setBusy(new Set(pending.current));
    setNotice("");
    setRemoveError("");
    try {
      const field = kind === "org" ? "organization_id" : "event_id";
      const { data, error } = await supabase
        .from(kind === "org" ? "saved_organizations" : "saved_events")
        .delete().eq("user_id", userId).eq(field, id).select(field);
      if (error || !data?.some((r) => asRow<Record<string, string>>(r)[field] === id)) {
        throw new Error("Removal not confirmed");
      }
      setRequested(current => current ?? (kind === "org" ? "organizations" : "events"));
      if (kind === "org") setSavedOrgs((prev) => prev.filter(o => o.id !== id));
      else setSavedEvents((prev) => prev.filter(e => e.id !== id));
      setNotice(kind === "org" ? "お気に入りから削除しました" : "イベントの保存を解除しました");
    } catch {
      setRemoveError("保存の解除を確認できませんでした。最新の一覧を読み込んでから、もう一度お試しください。");
    } finally {
      pending.current.delete(key);
      setBusy(new Set(pending.current));
    }
  };

  const formatEventDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleDateString("ja-JP", {
      timeZone: "Asia/Tokyo",
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  if (loading) {
    return (
      <main className="max-w-[1160px] mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-7 pb-28">
        <p className="text-graphite/70 text-sm">読み込み中...</p>
      </main>
    );
  }

  if (!userId) {
    return (
      <main className="max-w-[1160px] mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-7 pb-28">
        <p className="text-graphite text-sm mb-4">{authFailed ? "ログイン状態を確認できませんでした。" : "保存した情報を見るにはログインしてください。"}</p>
        <Link href="/login" className="font-bold underline text-ink">ログイン</Link>
      </main>
    );
  }

  return (
    <main className="max-w-[1160px] mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-7 pb-28">
      <Link href="/mypage" className="text-sm font-bold text-ink hover:underline">← マイページ</Link>
      <h1 className="text-ink text-2xl font-bold my-5">保存した情報</h1>
      <nav aria-label="保存の種類" className="flex gap-4 text-sm font-bold mb-5 border-b border-rule">
        <a href="#organizations" aria-current={section === "organizations" ? "location" : undefined}
          className="py-3 text-graphite/70 aria-[current=location]:border-b-2 aria-[current=location]:border-ink aria-[current=location]:text-ink">
          団体 {!savedOrgsLoading && !orgsFailed ? savedOrgs.length : ""}
        </a>
        <a href="#events" aria-current={section === "events" ? "location" : undefined}
          className="py-3 text-graphite/70 aria-[current=location]:border-b-2 aria-[current=location]:border-ink aria-[current=location]:text-ink">
          イベント {!savedEventsLoading && !eventsFailed ? savedEvents.length : ""}
        </a>
      </nav>
      {notice && !removeError && <p role="status" className="mb-4 text-sm text-ink font-bold">{notice}</p>}
      {removeError && <div role="alert" className="mb-4 text-sm text-seal">
        {removeError} <button type="button" className="font-bold underline" disabled={busy.size > 0}
          onClick={() => { setRemoveError(""); setOrgAttempt(n => n + 1); setEventAttempt(n => n + 1); }}>一覧を再読み込み</button>
      </div>}
      <div className="grid grid-cols-1 gap-6">
        <section hidden={section !== "organizations"} id="organizations" className="scroll-mt-36 bg-paper border border-rule/70 rounded-xl p-4 md:p-6">
          <h2 className="text-graphite font-bold text-base mb-3 flex items-center gap-2">
            <Bookmark className="w-[22px] h-[22px] text-ink" aria-hidden="true" />
            お気に入り団体
          </h2>
          {savedOrgsLoading ? (
            <div className="flex flex-col items-center justify-center py-10 px-4 rounded-lg bg-mist/80 border border-dashed border-rule">
              <p className="text-graphite/70 text-sm">読み込み中...</p>
            </div>
          ) : orgsFailed ? (
            <p role="alert" className="text-sm text-seal">団体を読み込めませんでした。 <button type="button" className="font-bold underline" onClick={() => setOrgAttempt(n => n + 1)}>再読み込み</button></p>
          ) : savedOrgs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 px-4 rounded-lg bg-mist/80 border border-dashed border-rule">
              <Bookmark className="w-9 h-9 text-graphite/40 mb-2" aria-hidden="true" />
              <p className="text-graphite/70 text-sm text-center">お気に入りの団体はまだありません</p>
              <p className="text-graphite/70 text-xs mt-1">団体のページでハートを押すと、ここに保存されます。</p>
              <Link href="/search" className="mt-4 text-sm text-ink font-bold underline">団体を探す</Link>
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
                  onFavoriteClick={() => void remove("org", org.id)}
                />
              ))}
            </div>
          )}
        </section>
        <section hidden={section !== "events"} id="events" className="scroll-mt-36 bg-paper border border-rule/70 rounded-xl p-4 md:p-6">
          <h2 className="text-graphite font-bold text-base mb-3 flex items-center gap-2">
            <CalendarDays className="w-[22px] h-[22px] text-ink" aria-hidden="true" />
            保存したイベント
          </h2>
          {savedEventsLoading ? (
            <div className="flex flex-col items-center justify-center py-10 px-4 rounded-lg bg-mist/80 border border-dashed border-rule">
              <p className="text-graphite/70 text-sm">読み込み中...</p>
            </div>
          ) : eventsFailed ? (
            <p role="alert" className="text-sm text-seal">イベントを読み込めませんでした。 <button type="button" className="font-bold underline" onClick={() => setEventAttempt(n => n + 1)}>再読み込み</button></p>
          ) : savedEvents.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 px-4 rounded-lg bg-mist/80 border border-dashed border-rule">
              <CalendarCheck className="w-9 h-9 text-graphite/40 mb-2" aria-hidden="true" />
              <p className="text-graphite/70 text-sm text-center">保存したイベントはまだありません</p>
              <p className="text-graphite/70 text-xs mt-1">カレンダーで気になるイベントを保存できます。</p>
              <Link href="/schedule" className="mt-4 text-sm text-ink font-bold underline">イベントを探す</Link>
            </div>
          ) : (
            <ul className="space-y-4">
              {savedEvents.map((ev) => (
                <li key={ev.id}>
                  <Link
                    href={`/events/${ev.id}`}
                    className="block break-words bg-mist/50 border border-rule rounded-lg p-4 hover:border-ink/30 hover:bg-mist transition-colors"
                  >
                    <span className="text-xs font-bold text-graphite/70 uppercase tracking-wider">
                      {ev.organizations?.name ?? "団体"}
                    </span>
                    <h3 className="text-ink font-bold text-base mt-1">{ev.title ?? "（タイトルなし）"}</h3>
                    <div className="flex flex-wrap items-center gap-3 text-sm text-graphite mt-2">
                      <span className="flex items-center gap-1">
                        <Clock className="w-[18px] h-[18px]" aria-hidden="true" />
                        {formatEventDate(ev.event_date)}
                      </span>
                      {ev.location && (
                        <span className="flex items-center gap-1 break-all min-w-0">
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
                      イベント詳細を見る
                      <ChevronRight className="w-4 h-4" aria-hidden="true" />
                    </span>
                  </Link>
                  <div className="flex flex-wrap justify-between items-center gap-2 text-sm py-2">
                    {ev.guest_booking_open && <Link className="font-bold underline text-ink" href={`/events/${ev.id}/reserve`}>参加予約・予約の確認</Link>}
                    {ev.organization_id && <Link href={`/organizations/${ev.organization_id}`} className="font-bold text-ink hover:underline">主催団体を見る</Link>}
                    <button type="button" disabled={busy.has("event" + ev.id)}
                      onClick={() => void remove("event", ev.id)}
                      className="text-graphite hover:underline disabled:opacity-60 py-2">
                      {busy.has("event" + ev.id) ? "解除中…" : "保存を解除"}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
