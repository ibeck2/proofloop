"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {clubOp} from "@/lib/clubOps";

type Note={id:string;body:string;name:string;seen:string|null;poll?:string};
type Claim={id:string;name:string;mine:boolean;state:keyof typeof labels;body:string;amount:number};
type Board={post:boolean;finance:boolean;inbox:Note[];sent:Note[];claims:Claim[];categories:{id:string;name:string}[]};
const labels={pending:"申請中",approved:"承認済",returned:"差戻し",paid:"精算済"};
const field="min-w-0 w-full p-2 rounded-md border border-rule bg-paper";
const button="rounded-md px-3 py-2 bg-ink text-paper disabled:opacity-50";
export default function Operations({org}:{org:string}){
 const [data,set]=useState<Board|null>(null);
 const [busy,lock]=useState(false);
 const [message,say]=useState("");
 const seq=useRef(0);
 const refresh=useCallback(async()=>{
   const ticket=++seq.current;
   try{
     const b=await clubOp<Board>(org,"board");
     if(seq.current===ticket)set(b);
   }catch{if(seq.current===ticket){set(null);say("取得できませんでした。再読み込みしてください。")}}
 },[org]);
 useEffect(()=>{
   void refresh();
   window.addEventListener("focus",refresh);
   const id=setInterval(refresh,60000);
   return ()=>{seq.current++;clearInterval(id);window.removeEventListener("focus",refresh)};
 },[refresh]);
 async function act(op:string,x:Record<string,unknown>,form?:HTMLFormElement){
   if(busy)return;
   lock(true);say("");
   try{await clubOp(org,op,x);form?.reset();say("記録しました。")}
   catch(err){say(err instanceof Error?err.message:"操作に失敗しました。")}
   finally{await refresh();lock(false)}
 }
 const pending=data?.inbox.filter(n=>!n.seen)||[];
 return <section className="mb-6 bg-paper border border-rule rounded-xl p-4 text-sm">
  <div className="flex flex-wrap gap-3 justify-between">
   <strong>重要連絡・立替精算</strong>
   <span role="status">{message}</span>
   <button className="underline" onClick={()=>void refresh()}>再読み込み</button>
  </div>
  {data&&<div className="grid lg:grid-cols-2 mt-3 gap-5">
   <div className="min-w-0">
    {!pending.length&&<p>未確認の連絡はありません。</p>}
    {pending.map(n=><article className="border-b py-2" key={n.id}>
     <p className="break-words whitespace-pre-wrap">{n.body}</p>
     {n.poll&&<Link className="underline mr-3" href={`/club/schedule/${n.poll}?orgId=${org}`}>回答する</Link>}
     <button disabled={busy} className="underline py-2" onClick={()=>act("ack",{id:n.id})}>確認しました</button>
    </article>)}
    <details className="py-2"><summary>確認済み・送信先の確認状況</summary>
     {data.inbox.filter(n=>n.seen).map(n=><p key={n.id} className="break-words py-1">{n.body}</p>)}
     {data.sent.map(n=><p key={n.id} className="break-words py-1">{n.name}　{n.seen?"確認済み":"未確認"}　{n.body}</p>)}
    </details>
    {data.post&&<form onSubmit={e=>{
      e.preventDefault();const f=e.currentTarget;
      if(confirm("自分以外の全団体メンバーに通知しますか？"))void act("post",{body:new FormData(f).get("body")},f)
    }}>
      <textarea required aria-label="重要連絡" name="body" maxLength={1000} className={field} placeholder="全員に確認してほしい内容"/>
      <button className={button} disabled={busy}>重要連絡を送る</button>
    </form>}
   </div>
   <div className="min-w-0">
    <form className="flex flex-wrap items-center gap-2" onSubmit={e=>{
      e.preventDefault();const f=e.currentTarget,d=new FormData(f);
      void act("claim",{body:d.get("body"),amount:Number(d.get("amount"))},f)
    }}>
      <label className="flex-1 min-w-28">立替内容<input name="body" className={field} required maxLength={300} placeholder="例　印刷代"/></label>
      <label className="w-28">立替金額<input className={field} name="amount" type="number" required min="1" max="2147483647" placeholder="円"/></label>
      <button disabled={busy} className={button+" mt-4"}>立替を申請</button>
    </form>
    {data.claims.map(c=><article key={c.id} className="py-3 border-b space-y-2">
      <div className="flex flex-wrap gap-2 justify-between"><strong className="break-all">{c.body}</strong><span>{c.name}　¥{c.amount.toLocaleString("ja-JP")}</span><span>{labels[c.state]}</span></div>
      {!c.mine&&data.finance&&c.state==="pending"&&<div className="flex gap-4">
       <button disabled={busy} className={button} onClick={()=>act("approve",{id:c.id})}>承認する</button>
       <button disabled={busy} onClick={()=>act("return",{id:c.id})}>差し戻す</button>
      </div>}
      {!c.mine&&data.finance&&c.state==="approved"&&<form onSubmit={e=>{
        e.preventDefault();const f=e.currentTarget;
        if(confirm("送金は行いません。支払いが完了した立替を本日の出納帳に記録しますか？"))void act("pay",{id:c.id,category:new FormData(f).get("category")})
      }}>
       <select aria-label="支出費目" name="category" className={field} required defaultValue="">
        <option value="">支出費目を選択</option>
        {data.categories.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}
       </select>
       <button className={button+" mt-2"} disabled={busy}>支払済みを記録</button>
      </form>}
    </article>)}
   </div>
  </div>}
 </section>;
}
