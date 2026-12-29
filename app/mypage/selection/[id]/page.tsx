"use client";
import {clubOp} from "@/lib/clubOps";
import Link from "next/link";
import {useParams} from "next/navigation";
import {useEffect,useState} from "react";
import {supabase} from "@/lib/supabase";
import {interviewTime} from "@/lib/interviewTime";

type Step={name:string;description?:string;url?:string};
type Entry={current_step:string;status:string;organizations:{name:string;selection_flow:Step[]}|null};
type Option={id:string;starts_at:string;ends_at:string;mine:boolean};
type Slot={starts_at:string;ends_at:string;venue:string};
function destination(value:string){
  return /^https:\/\/[^\s]+$/i.test(value)
    ? <a href={value} className="underline break-all" target="_blank" rel="noopener noreferrer">{value}</a>
    : <span className="break-all">{value}</span>;
}
export default function Selection(){
  const {id}=useParams<{id:string}>();
  return <Detail key={id} id={id}/>;
}
function Detail({id}:{id:string}){
  const [entry,setEntry]=useState<Entry|null>(null);
  const [slots,setSlots]=useState<Slot[]>([]);
  const [notice,setNotice]=useState("読み込み中…");
  const [retry,update]=useState(0);
  const [offers,show]=useState<Option[]>([]);
  const [busy,lock]=useState(false);
  const [message,tell]=useState("");
  async function reserve(o:Option){
    if(busy||(o.mine&&!confirm("予約を取り消しますか？")))return;
    lock(true);
    try{await clubOp(null,o.mine?"cancel":"book",{app:id,id:o.id});tell(o.mine?"予約を取り消しました。":"予約しました。")}
    catch{tell("予約状況が変わりました。最新の予定を確認してください。")}
    finally{show([]);update(x=>x+1);lock(false)}
  }
  useEffect(()=>{
    let seq=0;
    async function load(){
      const ticket=++seq;
      try{
        const {data:{user}}=await supabase.auth.getUser();
        const result=user && /^[a-f\d-]{36}$/i.test(id) ? await supabase.from("applications")
          .select("current_step,status,organizations(name,selection_flow)")
          .eq("user_id",user.id).eq("id",id).or("is_chat_only.is.null,is_chat_only.eq.false").maybeSingle():null;
        if(ticket!==seq)return;
        if(result?.error)throw result.error;
        if(!result?.data){setEntry(null);setNotice("この応募は表示できません。");return}
        const res=await supabase.rpc("my_interviews_v89",{p_application:id});
        if(ticket!==seq)return;
        if(res.error)throw res.error;
        const options=await clubOp<Option[]>(null,"slots",{app:id});
        if(ticket!==seq)return;
        show(options);
        setEntry(result.data as unknown as Entry);
        setSlots(res.data||[]);
        setNotice("");
      }catch{if(ticket===seq){setEntry(null);setNotice("情報を取得できませんでした。")}}
    }
    const {data}=supabase.auth.onAuthStateChange((event)=>{
      if(event==="SIGNED_OUT"||event==="SIGNED_IN"){
        ++seq;setEntry(null);setNotice("読み込み中…");update(n=>n+1);
      }
    });
    void load();
    window.addEventListener("focus",load);
    const timer=setInterval(load,60000);
    return ()=>{++seq;clearInterval(timer);window.removeEventListener("focus",load);data.subscription.unsubscribe()};
  },[id,retry]);
  const org=entry?.organizations;
  const steps=Array.isArray(org?.selection_flow)?org.selection_flow.filter(s=>typeof s?.name==="string"):[];
  const current=steps.findIndex(s=>s.name===entry?.current_step);
  return <main className="max-w-2xl mx-auto px-5 py-8 space-y-6">
    <Link href="/mypage/applications#entries" className="underline">応募一覧に戻る</Link>
    <h1 className="font-bold text-2xl">{org?.name} 面接予定・選考状況</h1>
    {notice && <p role="status">{notice}</p>}
    {entry && <>
      <section className="space-y-3">
        <h2 className="text-lg font-bold">面接予定（日本時間）</h2>
        {!slots.length && <p>面接予定はありません。</p>}
        {slots.map(s=><article key={s.starts_at} className="border border-rule rounded-xl p-4">
          <p className="font-bold">{interviewTime(s.starts_at,s.ends_at)}</p>
          {destination(s.venue)}
        </article>)}
        {message&&<p role="status">{message}</p>}
        {offers.map(o=><div key={o.id} className="flex flex-wrap justify-between gap-2 border-t py-3">
          {interviewTime(o.starts_at,o.ends_at)}
          <button className="underline font-bold" disabled={busy} onClick={()=>reserve(o)}>{o.mine?"予約を取り消す":"この枠を予約"}</button>
        </div>)}
      </section>
      <Link className="block underline" href={`/mypage/messages?app=${id}`}>団体にメッセージを送る</Link>
      <h2 className="font-bold">選考状況　{entry.current_step||"未設定"}</h2>
      <ol className="space-y-3">{steps.map((s,i)=><li key={i} className="border-l-2 pl-4" aria-current={i===current?"step":undefined}>
        <strong>{i+1}. {s.name}{i===current?"（現在）":i<current?"（通過）":""}</strong>
        {i===current && <><p>{s.description}</p>{s.url && destination(s.url)}</>}
      </li>)}</ol>
    </>}
    <button className="border px-4 py-2 rounded-md" onClick={()=>update(n=>n+1)}>再読み込み</button>
  </main>;
}
