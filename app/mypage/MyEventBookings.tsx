"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {CalendarCheck,ChevronRight} from "lucide-react";
import {supabase} from "@/lib/supabase";
import {normalizeJoinedRow} from "@/lib/organizationMembers";

type EventInfo={title:string|null;event_date:string};
type Booking={event_id:string;organization_id:string;attended:boolean;events:EventInfo|EventInfo[]|null};
type Item={id:string;title:string;starts:string;status:string;href:string};

export default function MyEventBookings({uid}:{uid:string}){
  const [rows,setRows]=useState<Item[]>([]);
  const [failed,fail]=useState(false);
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    let current=true,seq=0;
    async function load(){
      if(document.hidden)return;
      const request=++seq;
      try{
        const lists=await Promise.all(["club_event_rsvps","club_guest_rsvps"].map(table=>supabase.from(table)
          .select("event_id,organization_id,attended,events(title,event_date)").eq("user_id",uid)));
        if(lists.some(result=>result.error))throw new Error("bookings");
        const next:Item[]=[];
        lists.forEach(({data},index)=>{
          for(const b of (data??[]) as Booking[]){
            const ev=normalizeJoinedRow(b.events);
            if(!ev)continue;
            next.push({id:b.event_id,title:ev.title || "イベント",starts:ev.event_date,
              status:b.attended?"出席済み":Date.parse(ev.event_date)<=Date.now()?"受付終了":"予約済み",
              href:index===1?`/events/${b.event_id}/reserve`:`/club/events?orgId=${b.organization_id}&event=${b.event_id}`});
          }
        });
        const order=(v:Item)=>Date.parse(v.starts)<=Date.now()?1:0;
        next.sort((a,b)=>order(a)-order(b)||(order(a)?-1:1)*(Date.parse(a.starts)-Date.parse(b.starts)));
        if(current && request===seq){setRows(next);fail(false);}
      }catch{if(current && request===seq)fail(true);}
    }
    void load();
    window.addEventListener("focus",load);
    window.addEventListener("pageshow",load);
    return ()=>{current=false;window.removeEventListener("focus",load);window.removeEventListener("pageshow",load);};
  },[uid,attempt]);
  if(failed)return <p role="alert" className="p-4 text-sm">予約を確認できませんでした。<button className="underline" onClick={()=>retry(x=>x+1)}>再読み込み</button></p>;
  if(!rows.length)return null;
  return <section className="bg-paper border border-rule/70 rounded-xl overflow-hidden">
    <h2 className="px-4 py-4 font-bold text-ink">参加予約したイベント</h2>
    <ul className="max-h-80 overflow-y-auto">{rows.map(r=><li key={r.id} className="border-t border-rule/60">
      <Link className="flex items-center gap-3 px-4 py-3 hover:bg-mist" href={r.href}>
        <CalendarCheck size={18} aria-hidden/><span className="min-w-0 flex-1 text-sm"><strong className="block break-words">{r.title}</strong>
          <span className="mt-1 block text-xs">{new Date(r.starts).toLocaleString("ja-JP",{timeZone:"Asia/Tokyo",dateStyle:"medium",timeStyle:"short"})} · {r.status}</span></span>
        <ChevronRight size={16} aria-hidden/>
      </Link>
    </li>)}</ul>
  </section>;
}
