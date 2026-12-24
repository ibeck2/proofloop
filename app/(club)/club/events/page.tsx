"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useClubSync } from "@/lib/clubSync";
import Reservations from "./Reservations";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { CalendarDays, MapPin, Pencil, Trash2 } from "lucide-react";
import { Input, Textarea, Button } from "@/components/ui";
import { useClubOrganization } from "@/contexts/ClubOrganizationContext";

type EventRow = {
  id: string;
  organization_id: string;
  title: string | null;
  event_date: string;
  location: string | null;
  description: string | null;
  created_at: string;
  pl_revision: number;
};

export default function ClubEventsPage() {
  const { loading, activeOrgId, membershipStatus, refreshMemberships, isReady } = useClubOrganization();
  const query = useSearchParams();
  if (loading) return <p role="status" className="p-6">読み込み中...</p>;
  if (!isReady || !activeOrgId) {
    return <section className="p-6 space-y-4">
      <h2 className="font-bold text-xl">イベント管理</h2>
      {membershipStatus === "signedOut" ? <Link href="/login" className="underline">ログインして所属団体を確認</Link> :
        membershipStatus === "error" ? <p role="alert">所属情報を取得できませんでした。<button className="underline" onClick={()=>void refreshMemberships()}>再読み込み</button></p> :
        <p>管理できる団体がありません。<Link href="/mypage/applications#manage" className="font-bold underline">団体の登録・管理者申請へ</Link></p>}
      <Link href="/mypage" className="block underline">マイページに戻る</Link>
    </section>;
  }
  return <EventManager key={activeOrgId} orgId={activeOrgId}
    create={query.get("new") === "1" && query.get("orgId") === activeOrgId} />;
}

function EventManager({ orgId, create }: { orgId: string; create: boolean }) {
  const { activeOrgName, withOrgQuery, access } = useClubOrganization();
  const router = useRouter();
  const version = useRef(0);
  const editingVersion=useRef(0);
  const focus=useSearchParams().get("event");
  const manage=!!access?.posts;
  const [listState,setListState] = useState<"loading" | "error" | "ready">("loading");
  const [deleteError,setDeleteError] = useState(false);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(create);
  useEffect(() => {
    if (create) {
      setShowForm(true);
      router.replace(withOrgQuery("/club/events"), { scroll: false });
    }
  }, [create, router, withOrgQuery]);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  /** ISO → "YYYY-MM-DDTHH:mm" for datetime-local (local timezone) */
  const isoToLocalDatetime = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    const h = String(d.getHours()).padStart(2, "0");
    const min = String(d.getMinutes()).padStart(2, "0");
    return `${y}-${m}-${day}T${h}:${min}`;
  };

  const loadEvents = useCallback(async () => {
    const request = ++version.current;
    setListState(prev=>prev==="ready"?prev:"loading");
    try {
      const { data, error } = await supabase
        .from("events")
        .select("id, organization_id, title, event_date, location, description, created_at, pl_revision")
        .eq("organization_id", orgId)
        .order("event_date", { ascending: true });
      if (request !== version.current) return;
      if (error) throw error;
      setEvents((data as EventRow[]) ?? []);
      setListState("ready");
    } catch {
      if (request === version.current) setListState("error");
    }
  }, [orgId]);

  useEffect(() => {
    void loadEvents();
    return () => { version.current++; };
  }, [loadEvents]);

  useClubSync(orgId,"events",loadEvents);
  const resetForm = () => {
    setTitle("");
    setEventDate("");
    setLocation("");
    setDescription("");
    setEditingEventId(null);
    setShowForm(false);
    setErrorMessage(null);
  };

  const startEdit = (ev: EventRow) => {
    editingVersion.current=ev.pl_revision;
    setEditingEventId(ev.id);
    setTitle(ev.title ?? "");
    setEventDate(isoToLocalDatetime(ev.event_date));
    setLocation(ev.location ?? "");
    setDescription(ev.description ?? "");
    setShowForm(true);
    setErrorMessage(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || deletingId) return;
    if (!title.trim() || !eventDate.trim() || Number.isNaN(Date.parse(eventDate))) {
      setErrorMessage("タイトルと開催日時は必須です。");
      return;
    }
    setSubmitting(true);
    setErrorMessage(null);
    const payload = {
      title: title.trim(),
      event_date: new Date(eventDate).toISOString(),
      location: location.trim() || null,
      description: description.trim() || null,
    };
    try {
      if (editingEventId) {
        const { data, error } = await supabase
          .from("events")
          .update(payload)
          .eq("pl_revision",editingVersion.current).eq("id", editingEventId).eq("organization_id", orgId)
          .select("id").maybeSingle();
        if (error || !data) throw new Error("他の担当者による変更・削除、または権限変更のため保存できません。入力内容は保持しています。一覧から最新の内容をご確認ください。");
        resetForm();
        loadEvents();
      } else {
        const { error } = await supabase.from("events").insert({
          organization_id: orgId,
          ...payload,
        });
        if (error) throw error;
        resetForm();
        loadEvents();
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : editingEventId ? "更新に失敗しました。" : "登録に失敗しました。"
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (submitting || deletingId) return;
    const rev=events.find(row=>row.id===id)?.pl_revision;
    if(!rev || !confirm("このイベントと参加予約を削除してもよろしいですか？")) return;
    setDeleteError(false);
    setDeletingId(id);
    try {
      const { data, error } = await supabase.from("events").delete()
        .eq("pl_revision",rev).eq("id", id).eq("organization_id", orgId).select("id").maybeSingle();
      if (error || !data) throw new Error("削除を確認できませんでした");
      if (editingEventId === id) resetForm();
      loadEvents();
    } catch {
      setDeleteError(true);
    } finally {
      setDeletingId(null);
    }
  };

  const formatEventDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleString("ja-JP", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  return (
    <div className="p-6 lg:p-10 max-w-4xl">
      <h2 className="text-2xl font-bold text-ink font-mincho mb-2">イベント管理</h2>
      <p className="text-graphite/70 text-sm mb-6">{activeOrgName || "団体"}{manage?"のイベントと参加者を管理します。作成したイベントはサイトにも掲載されます。":"のイベントに参加できます。"}</p>

      {manage && !focus && (!showForm ? (
        <Button
          variant="primary"
          size="sm"
          onClick={() => {
            setEditingEventId(null);
            setTitle("");
            setEventDate("");
            setLocation("");
            setDescription("");
            setErrorMessage(null);
            setShowForm(true);
          }}
          className="mb-8"
        >
          新規イベントを作成
        </Button>
      ) : (
        <div className="mb-8 p-6 rounded-lg border border-rule bg-paper">
          <h3 className="text-lg font-bold text-ink mb-4">
            {editingEventId ? "イベントを編集" : "イベントを作成"}
          </h3>
          {editingEventId && (
            <p className="text-sm text-graphite/70 mb-4">登録済みイベントの内容を変更しています。</p>
          )}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="event-title" className="block text-sm font-bold text-ink mb-2">
                タイトル <span className="text-ink">*</span>
              </label>
              <Input
                id="event-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="例: 春の新入生歓迎会"
                required
                className="w-full"
              />
            </div>
            <div>
              <label htmlFor="event-date" className="block text-sm font-bold text-ink mb-2">
                開催日時 <span className="text-ink">*</span>
              </label>
              <input
                id="event-date"
                type="datetime-local"
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                required
                className="w-full border border-rule rounded px-3 py-2 text-ink bg-paper focus:ring-1 focus:ring-ink focus:border-ink"
              />
            </div>
            <div>
              <label htmlFor="event-location" className="block text-sm font-bold text-ink mb-2">
                開催場所 / Zoomリンク
              </label>
              <Input
                id="event-location"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="例: 駒場キャンパス 1号館 または Zoom URL"
                className="w-full"
              />
            </div>
            <div>
              <label htmlFor="event-description" className="block text-sm font-bold text-ink mb-2">
                イベント詳細
              </label>
              <Textarea
                id="event-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="イベントの詳細を入力してください"
                rows={4}
                className="w-full"
              />
            </div>
            {errorMessage && (
              <div className="border border-rule border-l-4 border-l-seal bg-mist px-3 py-2" role="alert">
                <p className="text-sm text-graphite">{errorMessage}</p>
              </div>
            )}
            <div className="flex gap-3">
              <Button type="submit" variant="primary" disabled={submitting}>
                {submitting
                  ? editingEventId
                    ? "更新中..."
                    : "登録中..."
                  : editingEventId
                    ? "更新する"
                    : "登録する"}
              </Button>
              <Button type="button" variant="outlineMuted" disabled={submitting} onClick={resetForm}>
                キャンセル
              </Button>
            </div>
          </form>
        </div>
      ))}
      {focus && <Link className="underline text-sm block mb-4" href={withOrgQuery("/club/events")}>すべてのイベントを表示</Link>}
      <div>
        <h3 className="text-lg font-bold text-ink mb-4">{focus?"団体メンバー用の参加予約":"登録済みイベント"}</h3>
        {deleteError && <p role="alert" className="text-seal mb-3">削除を確認できませんでした。<button type="button" className="underline" onClick={()=>{setDeleteError(false);void loadEvents();}}>一覧を再読み込み</button></p>}
        {listState === "loading" ? <p role="status">読み込み中...</p> : listState === "error"
          ? <p role="alert">イベントを取得できませんでした。<button className="underline" type="button" onClick={()=>void loadEvents()}>再読み込み</button></p>
          : !events.some(e=>!focus || e.id===focus) ? (
          <p className="text-graphite/70 py-8 text-center border border-dashed border-rule rounded-lg">
            {focus?"対象のイベントが見つかりません。":"イベントはまだ登録されていません。"}
          </p>
        ) : (
          <div className="space-y-4">
            {events.filter(e=>!focus || e.id===focus).map((ev) => (
              <article
                key={ev.id}
                className="flex flex-col sm:flex-row sm:items-center gap-4 p-5 rounded-lg border border-rule bg-paper hover:border-ink/30 transition-colors"
              >
                <div className="flex-1 min-w-0">
                  <h4 className="text-ink font-bold text-lg mb-2">{ev.title ?? "（タイトルなし）"}</h4>
                  <div className="flex flex-wrap gap-3 text-sm text-graphite/70">
                    <span className="flex items-center gap-1">
                      <CalendarDays className="w-[18px] h-[18px]" aria-hidden="true" />
                      {formatEventDate(ev.event_date)}
                    </span>
                    {ev.location && (
                      <span className="flex items-center gap-1">
                        <MapPin className="w-[18px] h-[18px]" aria-hidden="true" />
                        {ev.location}
                      </span>
                    )}
                  </div>
                  {ev.description && (
                    <p className="text-graphite/70 text-sm mt-2 line-clamp-2">{ev.description}</p>
                  )}
                  <Reservations event={ev} focused={!!focus} />
                </div>
                {manage && !focus && <div className="flex flex-shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={submitting || !!deletingId} onClick={() => startEdit(ev)}
                    aria-label="このイベントを編集"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-ink hover:bg-mist rounded transition-colors"
                  >
                    <Pencil className="w-4 h-4" aria-hidden="true" />
                    編集
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(ev.id)}
                    disabled={submitting || !!deletingId}
                    aria-label="このイベントを削除"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-graphite border border-rule hover:bg-mist rounded transition-colors disabled:opacity-50"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                    {deletingId === ev.id ? "削除中..." : "削除"}
                  </button>
                </div>}
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
