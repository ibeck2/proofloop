"use client";

import Link from "next/link";
import { useState,useCallback,useEffect,useRef } from "react";
import { useClubOrganization } from "@/contexts/ClubOrganizationContext";
import { supabase } from "@/lib/supabase";
import { useClubSync } from "@/lib/clubSync";
import { useSearchParams } from "next/navigation";
import { Qr,EventTicket } from "@/components/EventQr";
import { ticketKey } from "@/lib/eventTicket";

type Booking={id:string; mine:boolean; attended:boolean; pl_revision:number; name:string; guest:boolean};
type Props={event:{id:string;organization_id:string;event_date:string;guest_booking_open:boolean};focused:boolean};
const action="rounded border border-rule bg-paper text-ink font-medium text-sm px-3 py-2 hover:bg-mist disabled:opacity-50";
export default function Reservations({event,focused}:Props){
  const {actorId,access}=useClubOrganization();
  const org=event.organization_id, manager=!!access?.posts;
  const memberPath="/club/events?orgId="+org+"&event="+event.id;
  const guest=event.guest_booking_open;
  const path=guest?"/events/"+event.id+"/reserve":memberPath;
  const [panel,show]=useState<"qr"|"list"|null>(null);
  const [bookings,setBookings]=useState<Booking[]|null>(null);
  const [message,say]=useState("");
  const [failed,fail]=useState(false);
  const [busy,setBusy]=useState(false);
  const version=useRef(0);
  const [origin,setOrigin]=useState("");
  const url=origin+path;
  useEffect(()=>setOrigin(location.origin),[]);
  useEffect(()=>{say("");},[path]);
  const scan=useSearchParams().get("b");
  const reception=manager && focused && !!scan;
  const read=focused || panel==="list";
  const load=useCallback(async()=>{
    if(!read) return;
    const rev=++version.current;
    try{
      const {data,error}=await supabase.rpc("pl_event_roster_v87",{
        p_event:event.id,p_all:reception || (manager && panel==="list")
      });
      if(error) throw error;
      const rows:Booking[]=data??[];
      if(version.current===rev){setBookings(rows);fail(false);}
    } catch { if(version.current===rev)fail(true); }
  },[org,event.id,read,panel,manager,actorId,reception,scan]);
  useEffect(()=>{setBookings(null);void load();return ()=>{version.current++;};},[load]);
  useClubSync(org,"events",load);
  const mine=bookings?.find(b=>b.mine);
  const target=reception ? bookings?.find(b=>ticketKey(b.id)===scan) : undefined;
  const closed=Date.parse(event.event_date)<=Date.now();
  async function change(kind:"reserve"|"cancel"|"check",row?:Booking){
    if(busy || !actorId || failed) return;
    setBusy(true);say("");
    try{
      if(row?.guest){
        const {data,error}=await supabase.rpc("pl_guest_change_v87",{
          p_event:event.id,p_action:kind==="cancel"?"cancel":row.attended?"uncheck":"check",
          p_revision:row.pl_revision,p_booking:row.id
        });
        if(error || !data) throw new Error("変更できませんでした");
      }else{
        const table=supabase.from("club_event_rsvps");
        const query=kind==="reserve"?table.insert({organization_id:org,event_id:event.id,user_id:actorId})
          :(kind==="cancel"?table.delete():table.update({attended:!row!.attended})).eq("organization_id",org)
            .eq("event_id",event.id).eq("id",row!.id).eq("pl_revision",row!.pl_revision);
        const {data,error}=await query.select("id").maybeSingle();
        if(error || !data) throw error;
      }
      say(kind==="reserve"?"予約しました。":kind==="cancel"?"予約を取り消しました。":"出欠を更新しました。");
    }catch{say("保存できませんでした。最新の予約状況と権限をご確認ください。");}
    finally{await load();setBusy(false);}
  }
  return <div className="mt-4 space-y-3">
    <p className="text-xs font-bold text-graphite/80">{guest?"団体外の学生も予約可":"団体メンバー限定"}{manager && (guest?" ・ 共有リンクは学生向けです":"")}</p>
    {reception && !failed && <section className="rounded border border-rule p-3 space-y-2">
      <h5 className="font-bold">当日受付</h5>
      {!bookings ? <p>予約を確認しています…</p> : !target ? <p>該当する予約がありません。最新のQRをご確認ください。</p> :
        <><p className="font-bold text-lg">{target.name}（{target.guest?"学生枠":"部員枠"}）</p>
          {target.attended ? <p role="status">受付済み</p> :
            <button type="button" className={action} disabled={busy} onClick={()=>void change("check",target)}>出席にする</button>}</>}
    </section>}
    {!manager && focused && scan && <p>受付はイベント管理者の端末で行ってください。</p>}
    {focused && !scan && mine && !mine.attended && !failed &&
      <EventTicket org={org} event={event.id} booking={mine.id}/>}
    <div className="flex flex-wrap gap-2">
      {!focused && <Link className={action} href={memberPath}>{guest?"自分の参加予約":"予約ページ"}</Link>}
      {guest && <Link className={action} href={path}>学生向け予約ページ</Link>}
      {focused && !scan && bookings && !failed && (closed || mine?.attended ?
        <span>{mine?.attended?"出席済み":mine?"予約済み・受付終了":"受付終了"}</span> :
        <button type="button" className={action} disabled={busy} onClick={()=>void change(mine?"cancel":"reserve",mine)}>{mine?"予約を取り消す":"参加を予約する"}</button>)}
      {manager && <>
        <button type="button" className={action} onClick={async()=>{
          try{await navigator.clipboard.writeText(url);say("予約URLをコピーしました。");}
          catch{show("qr");say("下の予約URLを選択してコピーしてください。");}
        }}>URLコピー</button>
        <button type="button" className={action} aria-expanded={panel==="qr"} onClick={()=>show(panel==="qr"?null:"qr")}>予約用QRコード</button>
        <button type="button" className={action} aria-expanded={panel==="list"} onClick={()=>show(panel==="list"?null:"list")}>参加者リスト</button>
      </>}
    </div>
    {message && <p className="text-sm" role="status">{message}</p>}
    {read && failed && <p role="alert">予約を読み込めませんでした。<button className="underline" onClick={()=>void load()}>再読み込み</button></p>}
    {manager && panel==="qr" && url && <div><Qr url={url} guest={guest}/><p className="text-sm">{guest?"大学メールを確認した学生が予約できます。":"この団体に所属するメンバー専用です。"}</p>
      <input className="bg-mist p-2 text-sm w-full" aria-label="予約URL" readOnly value={url} onFocus={e=>e.currentTarget.select()}/></div>}
    {manager && panel==="list" && bookings && !failed && <section className="rounded border border-rule p-3 text-sm">
      <h5 className="font-bold mb-2">予約 {bookings.length}人 ・ 出席 {bookings.filter(r=>r.attended).length}人</h5>
      {bookings.map(b=><label key={b.id} className="py-2 border-t border-rule flex items-center gap-2">
        <span className="mr-auto break-words">{b.name}</span>
        <span className="text-xs text-graphite/70">{b.guest?"学生枠":"部員枠"}</span>
        <input type="checkbox" disabled={busy} checked={b.attended} onChange={()=>void change("check",b)}/>出席
      </label>)}
    </section>}
  </div>;
}
