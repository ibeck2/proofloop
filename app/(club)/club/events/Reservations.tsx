"use client";

import Link from "next/link";
import { useState,useMemo,useCallback,useEffect,useRef } from "react";
import { useClubOrganization } from "@/contexts/ClubOrganizationContext";
import { supabase } from "@/lib/supabase";
import { useClubSync } from "@/lib/clubSync";
import { reachMatrix } from "@/lib/reachQr";

type Booking={id:string; user_id:string; attended:boolean; pl_revision:number; name?:string};
type Props={event:{id:string;organization_id:string;event_date:string};focused:boolean};
const action="rounded border border-rule bg-paper text-ink font-medium text-sm px-3 py-2 hover:bg-mist disabled:opacity-50";
function Qr({url}:{url:string}){
  const grid=useMemo(()=>reachMatrix(url),[url]);
  if(!grid) return <p>このURLは下の欄からコピーしてください。</p>;
  return <svg aria-label="団体メンバー用の参加予約QRコード" role="img" width="202" height="202" viewBox={[-4,-4,grid.length+8,grid.length+8].join(" ")} shapeRendering="crispEdges">
    <rect x="-4" y="-4" width="100%" height="100%" fill="#fff"/>
    <path fill="#000" d={grid.map((row,y)=>row.map((v,x)=>v?"M"+x+" "+y+"h1v1h-1z":"").join("")).join("")}/>
  </svg>;
}
export default function Reservations({event,focused}:Props){
  const {actorId,access}=useClubOrganization();
  const org=event.organization_id, manager=!!access?.posts;
  const path="/club/events?orgId="+org+"&event="+event.id;
  const [panel,show]=useState<"qr"|"list"|null>(null);
  const [bookings,setBookings]=useState<Booking[]|null>(null);
  const [message,say]=useState("");
  const [failed,fail]=useState(false);
  const [busy,setBusy]=useState(false);
  const version=useRef(0);
  const [url,setUrl]=useState("");
  useEffect(()=>setUrl(new URL(path,location.origin).href),[path]);
  const read=focused || panel==="list";
  const load=useCallback(async()=>{
    if(!read) return;
    const rev=++version.current;
    try{
      let query=supabase.from("club_event_rsvps").select("id,user_id,attended,pl_revision")
        .eq("organization_id",org).eq("event_id",event.id).order("created_at");
      if(!manager || panel!=="list") query=query.eq("user_id",actorId!);
      const {data,error}=await query;
      if(error) throw error;
      const rows:Booking[]=data??[];
      if(manager && panel==="list" && rows.length){
        const {data:names,error:e}=await supabase.from("profiles").select("id,display_name,full_name").in("id",rows.map(x=>x.user_id));
        if(e) throw e;
        rows.forEach(r=>{const p=names?.find(n=>n.id===r.user_id);r.name=p?.full_name || p?.display_name || "氏名未登録";});
      }
      if(version.current===rev){setBookings(rows);fail(false);}
    } catch { if(version.current===rev)fail(true); }
  },[org,event.id,read,panel,manager,actorId]);
  useEffect(()=>{setBookings(null);void load();return ()=>{version.current++;};},[load]);
  useClubSync(org,"events",load);
  const mine=bookings?.find(b=>b.user_id===actorId);
  const closed=Date.parse(event.event_date)<=Date.now();
  async function change(kind:"reserve"|"cancel"|"check",row?:Booking){
    if(busy || !actorId || failed) return;
    setBusy(true);say("");
    try{
      const table=supabase.from("club_event_rsvps");
      const query=kind==="reserve"?table.insert({organization_id:org,event_id:event.id,user_id:actorId})
        :(kind==="cancel"?table.delete():table.update({attended:!row!.attended})).eq("organization_id",org)
          .eq("event_id",event.id).eq("id",row!.id).eq("pl_revision",row!.pl_revision);
      const {data,error}=await query.select("id").maybeSingle();
      if(error || !data) throw error;
      say(kind==="reserve"?"予約しました。":kind==="cancel"?"予約を取り消しました。":"出欠を更新しました。");
    }catch{say("保存できませんでした。最新の予約状況と権限をご確認ください。");}
    finally{await load();setBusy(false);}
  }
  return <div className="mt-4 space-y-3">
    <div className="flex flex-wrap gap-2">
      {!focused && <Link className={action} href={path}>予約ページ</Link>}
      {focused && bookings && !failed && (closed || mine?.attended ?
        <span>{mine?.attended?"出席済み":mine?"予約済み・受付終了":"受付終了"}</span> :
        <button type="button" className={action} disabled={busy} onClick={()=>void change(mine?"cancel":"reserve",mine)}>{mine?"予約を取り消す":"参加を予約する"}</button>)}
      {manager && <>
        <button type="button" className={action} onClick={async()=>{
          try{await navigator.clipboard.writeText(url);say("予約URLをコピーしました。");}
          catch{show("qr");say("下の予約URLを選択してコピーしてください。");}
        }}>URLコピー</button>
        <button type="button" className={action} aria-expanded={panel==="qr"} onClick={()=>show(panel==="qr"?null:"qr")}>QRコード</button>
        <button type="button" className={action} aria-expanded={panel==="list"} onClick={()=>show(panel==="list"?null:"list")}>参加者リスト</button>
      </>}
    </div>
    {message && <p className="text-sm" role="status">{message}</p>}
    {read && failed && <p role="alert">予約を読み込めませんでした。<button className="underline" onClick={()=>void load()}>再読み込み</button></p>}
    {manager && panel==="qr" && url && <div><Qr url={url}/><p className="text-sm">この団体に所属するメンバー専用です。</p>
      <input className="bg-mist p-2 text-sm w-full" aria-label="予約URL" readOnly value={url} onFocus={e=>e.currentTarget.select()}/></div>}
    {manager && panel==="list" && bookings && !failed && <section className="rounded border border-rule p-3 text-sm">
      <h5 className="font-bold mb-2">予約 {bookings.length}人 ・ 出席 {bookings.filter(r=>r.attended).length}人</h5>
      {bookings.map(b=><label key={b.id} className="py-2 border-t border-rule flex items-center gap-2">
        <span className="mr-auto">{b.name}</span>
        <input type="checkbox" disabled={busy} checked={b.attended} onChange={()=>void change("check",b)}/>出席
      </label>)}
    </section>}
  </div>;
}
