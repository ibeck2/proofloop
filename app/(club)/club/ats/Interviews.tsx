"use client";
import {clubOp} from "@/lib/clubOps";
import {useState,useEffect,useCallback,useRef,FormEvent} from "react";
import {CalendarDays,ChevronDown} from "lucide-react";
import {supabase} from "@/lib/supabase";
import {useClubSync} from "@/lib/clubSync";
import {interviewTime} from "@/lib/interviewTime";
import type {ApplicationWithProfile as Applicant} from "@/lib/types/application";

type Row={id:string;application_id:string|null;interviewer_id:string|null;venue:string;starts_at:string;ends_at:string};
const field="block w-full min-w-0 border border-rule rounded-md px-3 py-2.5 bg-paper mt-1 font-normal";
const label=(a:Applicant)=>a.manual_name||a.profiles?.display_name||"氏名未登録";
export default function Interviews({org,apps}:{org:string;apps:Applicant[]}){
 const [open,toggle]=useState(false);
 const [rows,setRows]=useState<Row[]|null>(null);
 const [staff,setStaff]=useState<{id:string;name:string}[]>([]);
 const [busy,lock]=useState(false);
 const [notice,say]=useState("");
 const [failed,fail]=useState(false);
 const sequence=useRef(0);
 const load=useCallback(async()=>{
   if(!open)return;
   const ticket=++sequence.current;
   try{
     const [list,members]=await Promise.all([
       supabase.from("club_interviews").select("*").eq("organization_id",org)
        .gt("ends_at",new Date().toISOString()).order("starts_at"),
       supabase.from("organization_members").select("user_id,role,can_manage_applications").eq("organization_id",org)
     ]);
     if(list.error||members.error)throw Error();
     const ids=members.data.filter(m=>m.can_manage_applications||["owner","admin"].includes(m.role)).map(m=>m.user_id);
     const people=await supabase.from("profiles").select("id,full_name,display_name").in("id",ids);
     if(people.error)throw Error();
     if(ticket!==sequence.current)return;
     setStaff(ids.map(id=>{
       const p=people.data.find(x=>x.id===id);
       return {id,name:p?.full_name||p?.display_name||"担当者 "+id.slice(0,6)};
     }));
     setRows(list.data);
     fail(false);
   }catch{if(ticket===sequence.current){fail(true);setRows(null);setStaff([])}}
 },[org,open]);
 useEffect(()=>{void load();return()=>{sequence.current++}},[load]);
 useClubSync(org,"applications",load);
 useClubSync(org,"members",load);
 async function change(op:string,x:Record<string,unknown>,done:string){
   if(busy)return;
   lock(true);
   try{await clubOp(org,op,x);say(done)}
   catch(err){say(err instanceof Error?err.message:"更新に失敗しました。")}
   finally{await load();lock(false)}
 }
 async function save(e:FormEvent<HTMLFormElement>){
   e.preventDefault();
   if(busy)return;
   const form=e.currentTarget,d=new FormData(form);
   const start=Date.parse(d.get("start")+"+09:00");
   const venue=String(d.get("venue")).trim();
   if(!venue||!Number.isFinite(start)||start<=Date.now()){say("会場と、現在より後の開始日時を指定してください。");return}
   if((e.nativeEvent as SubmitEvent).submitter?.getAttribute("value")==="offer"){
     if(d.get("app")||d.get("staff")){say("予約枠を追加する場合は、応募者・担当者の選択を解除してください。");return}
     if(!d.get("duration"))return;
     await change("offer",{start:new Date(start).toISOString(),end:new Date(start+Number(d.get("duration"))*60000).toISOString(),venue},"予約枠を追加し、面接担当者を割り当てました。");
     return;
   }
   lock(true);say("");
   try{
     const {error}=await supabase.from("club_interviews").insert({
       organization_id:org,application_id:d.get("app"),interviewer_id:d.get("staff"),venue,
       starts_at:new Date(start).toISOString(),ends_at:new Date(start+Number(d.get("duration"))*60000).toISOString()
     }).select("id").single();
     if(error?.code==="23P01")say("応募者・担当者・会場のいずれかが同じ時間帯に使用中です。予定を確認してください。");
     else if(error)throw error;
     else{form.reset();say("面接を登録しました。登録済みの応募者にはサイト内で通知しました。")}
   }catch{say("登録を確認できませんでした。最新の予定と担当権限をご確認ください。")}
   finally{await load();lock(false)}
 }
 async function cancel(row:Row){
   if(busy||!confirm(interviewTime(row.starts_at,row.ends_at)+"の面接を取り消しますか？"))return;
   lock(true);
   try{
     const {error}=await supabase.from("club_interviews").delete().eq("organization_id",org).eq("id",row.id).select("id").single();
     if(error)throw error;
     say("取り消しました。手動追加の応募者には別途ご連絡ください。");
   }catch{say("取消結果を確認できませんでした。予定を再確認してください。")}
   finally{await load();lock(false)}
 }
 return <section className="rounded-xl border border-rule bg-paper mb-5">
  <button className="w-full flex items-center gap-3 p-4 font-bold text-ink" type="button" aria-expanded={open} disabled={busy} onClick={()=>{toggle(!open);setRows(null);say("")}}>
   <CalendarDays size={19} aria-hidden/>面接予定<ChevronDown className={"ml-auto "+(open?"rotate-180":"")} aria-hidden size={18}/>
  </button>
  {open&&<div className="px-4 pb-5 text-sm">
   {failed?<p role="alert">予定を取得できません。<button onClick={load} className="underline">再読み込み</button></p>:!rows?<p>確認中…</p>:<>
    <p className="text-graphite/80">登録すると応募者の「応募履歴」に表示されます。手動追加した方には別途連絡してください。</p>
    <form onSubmit={save} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 mt-4 items-end font-medium">
     <label>面接する応募者<select name="app" required className={field} defaultValue=""><option value="">応募者を選択</option>
      {apps.filter(a=>!["accepted","rejected"].includes(a.status)).map(a=><option key={a.id} value={a.id}>{label(a)} ／ {a.current_step} ・ {a.id.slice(0,6)}</option>)}</select></label>
     <label>面接担当者<select name="staff" required className={field} defaultValue=""><option value="">担当者を選択</option>
      {staff.map(p=><option key={p.id} value={p.id}>{p.name} ・ {p.id.slice(0,6)}</option>)}</select></label>
     <label>開始日時（日本時間）<input className={field} type="datetime-local" name="start" required/></label>
     <label>所要時間<select className={field} name="duration" defaultValue="30">{[15,20,30,45,60,90,120].map(m=><option value={m} key={m}>{m}分</option>)}</select></label>
     <label>会場・オンラインURL<input className={field} name="venue" maxLength={500} placeholder="例　駒場 101号室" required/></label>
     <button disabled={busy} className="bg-ink text-paper font-bold py-3 rounded-md disabled:opacity-50">面接を登録</button>
     <button disabled={busy} formNoValidate type="submit" value="offer" className="border border-ink rounded-md py-3">予約枠を追加</button>
     <p className="sm:col-span-2 text-xs">応募者・担当者を空欄にすると、選考中の応募者が予約できる枠を作成できます。面接が重ならない代表・管理者・選考担当のうち、予定の少ない人を割り当てます。外部カレンダーは参照しません。</p>
    </form>
    {notice&&<p className="mt-3 p-3 bg-mist" role="status">{notice}</p>}
    <h3 className="font-bold mt-6 pb-2">これからの面接　{rows.length}件</h3>
    {!rows.length&&<p>面接予定はありません。</p>}
    {rows.map(row=>{
      const a=apps.find(x=>x.id===row.application_id);
      return <div key={row.id} className="border-t border-rule py-4 grid gap-2 md:grid-cols-[2fr_2fr_2fr_auto] items-center">
       <strong>{interviewTime(row.starts_at,row.ends_at)}</strong>
       <div>{a?label(a):row.application_id?"応募者情報を確認":"予約枠（空き）"}<div className="text-xs"><label>担当
         <select className={field} value={row.interviewer_id||""} disabled={busy} onChange={e=>void change("assign",{id:row.id,staff:e.target.value},"担当者を変更しました。")}>
           <option value="" disabled>担当未定</option>
           {staff.map(p=><option key={p.id} value={p.id}>{p.name} ・ {p.id.slice(0,6)}</option>)}
         </select></label></div></div>
       <span className="break-all">{row.venue}</span>
       <button type="button" className="underline font-medium" disabled={busy} onClick={()=>cancel(row)}>予定を取り消す</button>
      </div>
    })}
    <h3 className="font-bold mt-5">合否通知（サイト内）</h3>
    <p>選考を「内定・完了」または「お見送り」にした登録済みの応募者を表示します。</p>
    {apps.filter(a=>a.user_id&&["accepted","rejected"].includes(a.status)).map(a=>{
      const result=a.status==="accepted"?"合格":"お見送り";
      return <div className="flex justify-between py-3" key={a.id}>
       <span>{label(a)} ・ {a.id.slice(0,6)}</span>
       <button disabled={busy} className="underline" onClick={()=>{if(confirm(label(a)+" さんへ「"+result+"」を通知しますか？"))void change("result",{app:a.id,result:a.status},"選考結果をサイト内で通知しました。")}}>{result}を通知</button>
      </div>;
    })}
   </>}
  </div>}
 </section>;
}
