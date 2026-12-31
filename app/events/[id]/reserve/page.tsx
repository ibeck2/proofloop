"use client";

import {useCallback, useEffect, useRef, useState} from "react";
import {EventTicket} from "@/components/EventQr";
import {guestCalendar} from "@/lib/guestCalendar";
import Link from "next/link";
import {useParams} from "next/navigation";
import {ArrowLeft, CalendarDays, MapPin} from "lucide-react";
import {supabase} from "@/lib/supabase";

type EventInfo = {
  id: string; organization_id: string; organization: string; title: string;
  event_date: string; location: string | null; description: string | null;
  pl_revision: number; open: boolean; started: boolean;
  signed_in: boolean; member: boolean; eligible: boolean;
  booking: {id: string; attended: boolean; pl_revision: number} | null;
};
const primary = "inline-flex justify-center items-center px-5 py-3 font-bold rounded-lg bg-ink text-paper hover:opacity-90 disabled:opacity-60";
const outline = "inline-flex justify-center items-center px-5 py-3 font-bold rounded-lg text-ink bg-paper border border-rule hover:bg-mist disabled:opacity-60";

export default function ReserveEvent() {
  const {id} = useParams<{id:string}>();
  return <Reservation key={id} id={id}/>;
}

function Reservation({id}:{id:string}) {
  const [info, setInfo] = useState<EventInfo | null>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const version = useRef(0);
  const saving = useRef(false);
  const valid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id);
  const load = useCallback(async () => {
    const current = ++version.current;
    if (!valid) { setInfo(null); return; }
    try {
      const {data,error} = await supabase.rpc("pl_guest_event_v87",{p_event:id});
      if (error) throw error;
      if (current === version.current) {
        setInfo(data ?? null);
        setFailed(false);
      }
    } catch {
      if (current === version.current) setFailed(true);
    }
  },[id,valid]);
  useEffect(()=>{
    void load();
    const refresh=()=>{if (!document.hidden && !saving.current) void load();};
    const timer=setInterval(refresh,15000);
    window.addEventListener("focus",refresh);
    window.addEventListener("online",refresh);
    document.addEventListener("visibilitychange",refresh);
    let pending:ReturnType<typeof setTimeout> | undefined;
    const {data:{subscription}}=supabase.auth.onAuthStateChange(event=>{
      if(event==="SIGNED_IN" || event==="SIGNED_OUT"){
        clearTimeout(pending);
        version.current++;
        setInfo(undefined);
        setMessage("");
        pending=setTimeout(()=>void load(),0);
      }
    });
    return ()=>{
      version.current++;
      clearInterval(timer);
      clearTimeout(pending);
      subscription.unsubscribe();
      window.removeEventListener("focus",refresh);
      window.removeEventListener("online",refresh);
      document.removeEventListener("visibilitychange",refresh);
    };
  },[load]);

  function downloadCalendar(){
    if(!info || !info.open || info.booking || info.member || failed) return;
    const file=guestCalendar(info,window.location.origin);
    if(!file){void load();return;}
    const href=URL.createObjectURL(new Blob([file],{type:"text/calendar;charset=utf-8"}));
    const a=document.createElement("a");
    a.href=href;
    a.download="ProofLoop-event.ics";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(href),30000);
    setMessage("カレンダーアプリでファイルを開いて追加してください。参加予約はまだ完了していません。");
  }

  async function save() {
    if (!info || failed || saving.current) return;
    const booking = info.booking;
    if (booking && !window.confirm("このイベントの参加予約を取り消しますか？")) return;
    saving.current = true;
    setBusy(true);
    setMessage("");
    try {
      const {data,error} = await supabase.rpc("pl_guest_change_v87",{
        p_event:id,p_action:booking?"cancel":"reserve",
        p_revision:booking?.pl_revision ?? info.pl_revision,p_booking:booking?.id ?? null,
      });
      if(error || !data) throw new Error("changed");
      setMessage(booking?"予約を取り消しました。":"参加を予約しました。");
    } catch {
      setMessage("操作結果を確認できませんでした。現在の予約状況と開催情報をご確認ください。");
    } finally {
      await load();
      saving.current=false;
      setBusy(false);
    }
  }

  const next = encodeURIComponent("/events/"+id+"/reserve");
  const date = info ? new Date(info.event_date).toLocaleString("ja-JP",{
    timeZone:"Asia/Tokyo",month:"long",day:"numeric",year:"numeric",weekday:"short",
    hour:"2-digit",minute:"2-digit",
  }) : "";
  const closed = info && (info.started || Date.parse(info.event_date)<=Date.now());

  return <div className="mx-auto max-w-2xl px-4 py-8 text-graphite">
    {valid && <Link href={"/events/"+id} className="inline-flex items-center gap-2 text-sm hover:underline text-ink">
      <ArrowLeft size={16} aria-hidden/>イベント詳細
    </Link>}
    <section className="mt-4 bg-paper rounded-xl border border-rule overflow-hidden">
      <div className="px-5 py-6 sm:px-8 space-y-4 break-words">
        <p className="text-sm font-bold text-ink">イベント参加予約</p>
        {message && <div className="bg-mist rounded-md p-3 font-medium" role="status">{message}</div>}
        {failed ? <p role="alert">予約状況を読み込めませんでした。<button type="button" className="underline" onClick={()=>void load()}>再読み込み</button></p> :
          info===undefined ? <p role="status">予約状況を確認しています…</p> :
          !info ? <>
            <h1 className="text-xl font-bold text-ink">現在、団体外からの予約は受け付けていません</h1>
            <p>予約済みの方は、予約したアカウントでログインすると状況を確認できます。</p>
            {valid && <Link className={outline} href={"/login?next="+next}>ログインして確認</Link>}
          </> :
          <>
            <div className="space-y-2">
              <h1 className="font-bold text-2xl text-ink">{info.title}</h1>
              <Link href={"/organizations/"+info.organization_id} className="block text-sm underline">{info.organization}</Link>
            </div>
            <p className="flex items-center gap-2 text-ink"><CalendarDays size={18} className="shrink-0" aria-hidden/>{date}（日本時間）</p>
            {info.location && <p className="flex items-start gap-2"><MapPin size={18} className="shrink-0 mt-1" aria-hidden/>{info.location}</p>}
            {info.description && <p className="whitespace-pre-wrap leading-relaxed text-sm">{info.description}</p>}
            <div className="pt-5 border-t border-rule space-y-4">
              {info.booking ? <>
                <h2 className="font-bold text-lg text-ink">{info.booking.attended?"出席済み":"予約済み"}</h2>
                {!info.booking.attended && <EventTicket org={info.organization_id} event={info.id} booking={info.booking.id}/>}
                {!closed && !info.booking.attended &&
                  <button type="button" disabled={busy} className={outline} onClick={()=>void save()}>予約を取り消す</button>}
              </> : info.member ? <>
                <p>所属メンバーの予約状況は団体内のページから確認できます。</p>
                <Link className={primary} href={"/club/events?orgId="+info.organization_id+"&event="+info.id}>部員用の予約ページへ</Link>
              </> : !info.open || closed ? <p className="font-bold">予約受付は終了しました</p> :
              !info.signed_in ? <>
                <p>団体に入っていない学生も予約できます。大学メールを確認した学生アカウントでログインしてください。</p>
                <div className="flex flex-wrap gap-3">
                  <Link className={primary} href={"/login?next="+next}>ログインして予約へ</Link>
                  <Link className={outline} href={"/signup?next="+next}>新規登録</Link>
                </div>
              </> : !info.eligible ? <>
                <p>大学メールの本人確認と氏名の登録が必要です。学生アカウントをご確認ください。</p>
                <Link className={outline} href="/mypage/profile">プロフィールを確認</Link>
              </> : <>
                <p className="text-sm leading-relaxed">予約すると主催団体のイベント担当者に氏名と出席状況が表示されます。自動で入会することはありません。</p>
                <button type="button" className={primary} disabled={busy} onClick={()=>void save()}>参加を予約する</button>
              </>}
              {!info.booking && !info.member && info.open && !closed && !info.eligible &&
                <aside className="border-t border-rule pt-4 space-y-2">
                  <h2 className="font-bold text-ink">大学メールがまだ届いていない方へ</h2>
                  <p className="text-sm leading-relaxed">開催日時と予約ページを保存できます。席は確保されません。大学メールの発行後、このページから予約してください。</p>
                  <button type="button" className={outline+" w-full text-sm"} onClick={downloadCalendar}>予約ページをカレンダーに保存</button>
                </aside>}
            </div>
          </>}
      </div>
    </section>
    <Link href="/mypage" className="block mt-6 text-sm font-bold text-ink underline">マイページへ</Link>
  </div>;
}
