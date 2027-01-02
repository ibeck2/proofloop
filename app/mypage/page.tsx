"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Bell, Bookmark, CalendarDays, ChevronRight, ClipboardList, FileCheck2, FileText, Flag, KeyRound, LayoutDashboard, LogOut, Mail, Pencil, RefreshCw, Search, ShieldCheck, Star, Users, Briefcase, type LucideIcon } from "lucide-react";
import { supabase } from "@/lib/supabase";
import ImportantNotices from "./ImportantNotices";
import MyEventBookings from "./MyEventBookings";
import { getHome, type Home } from "@/lib/mypage/home";

const menu: [string,string,LucideIcon][] = [
  ["requests","団体管理者の申請",FileCheck2],["claims","団体ページの引き取り",ShieldCheck],
  ["disputes","異議申立て",Flag],["reviews","レビュー管理",Star],
  ["articles","記事管理",FileText],["jobs","求人管理",Briefcase],
];
type Screen = { kind:"loading"|"out"|"error" } | { kind:"active"; id:string; email:string; fallback:string; home:Home };
const panel="bg-paper border border-rule/70 rounded-xl overflow-hidden";
const action="inline-flex items-center justify-center gap-2 text-sm font-bold text-ink border border-rule bg-paper hover:bg-mist px-3 py-2.5 rounded-lg";
const hint="text-sm text-graphite/75 leading-relaxed";
const nameOf=(x:unknown)=>typeof x==="string"?x.trim():"";

function MenuRow({href,icon:Icon,label,detail,count}:{href:string;icon:LucideIcon;label:string;detail?:string;count?:number|null}){
  return <Link href={href} className="flex items-center px-4 py-3.5 gap-3 hover:bg-mist/80 group">
    <Icon size={18} className="shrink-0 text-ink" aria-hidden/>
    <span className="flex-1 min-w-0"><span className="block font-bold text-sm text-ink break-words">{label}</span>
      {detail&&<span className="mt-1 block text-xs text-graphite/70 break-words">{detail}</span>}</span>
    {count!==undefined&&<span className="text-sm font-numeric tabular-nums font-bold text-ink">{count===null?"—":count+"件"}</span>}
    <ChevronRight size={15} aria-hidden className="text-graphite/60 shrink-0"/>
  </Link>;
}

function Management() {
  return <section className={panel} aria-labelledby="admin-home">
    <div className="flex flex-wrap gap-3 items-center justify-between px-5 py-4 bg-ink text-paper">
      <h2 className="flex items-center gap-2 text-base font-bold" id="admin-home"><ShieldCheck size={20} aria-hidden/>ProofLoop 運営</h2>
      <a href="/admin" className="rounded-md bg-paper text-ink font-bold text-sm px-3 py-2.5 flex gap-2 items-center hover:opacity-90">管理画面を開く <ArrowRight size={17} aria-hidden/></a>
    </div>
    <a href="/admin/club-lab" className="flex items-center px-5 py-4 gap-3 bg-mist hover:underline border-b border-rule/60 text-ink">
      <LayoutDashboard aria-hidden size={20}/><span className="flex-1"><strong className="block text-sm">ProofLoop運営で団体機能を試す</strong>
      <span className="block mt-1 text-xs">非公開テスト · 代表、新歓、会計、一般部員を切り替えられます</span></span><ChevronRight aria-hidden size={16}/>
    </a>
    <div className="grid sm:grid-cols-2 xl:grid-cols-3 divide-y divide-rule/60">
      {menu.map(([path,title,Icon])=><a key={path} href={"/admin/"+path} className="flex items-center gap-3 text-sm font-medium text-ink hover:bg-mist py-3.5 px-5">
        <Icon size={17} aria-hidden/><span className="flex-1">{title}</span><ChevronRight size={14} aria-hidden className="opacity-60"/>
      </a>)}
    </div>
  </section>;
}

type ClubInvite={token:string;club_name:string;club_role:string};
function IncomingInvitations(){
  const [inbox,setInbox]=useState<ClubInvite[]>([]);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    let active=true, seq=0;
    const refresh=async()=>{
      if(document.hidden)return;
      const n=++seq;
      try{
        const {data,error}=await supabase.rpc("my_club_invites_v86");
        if(error)throw error;
        if(active && n===seq){setInbox(data??[]);setFailed(false);}
      }catch{if(active && n===seq)setFailed(true);}
    };
    void refresh();
    const timer=setInterval(refresh,30000);
    window.addEventListener("focus",refresh);
    return ()=>{active=false;clearInterval(timer);window.removeEventListener("focus",refresh);};
  },[]);
  if(failed)return <p className="p-3 text-sm text-seal">届いた招待を確認できません。自動で再試行します。</p>;
  return <>{inbox.map(i=><MenuRow key={i.token} label={(i.club_name||"団体")+"からの招待"} icon={Mail}
    href={"/invite/"+encodeURIComponent(i.token)}
    detail={(i.club_role==="owner"?"代表":i.club_role==="admin"?"管理者":"部員")+"としての参加を確認する"}/>)}</>;
}

export default function HomePage(){
  const [screen,setScreen]=useState<Screen>({kind:"loading"});
  const [reload,refresh]=useState(0);
  const [busy,setBusy]=useState(false);
  const [logoutError,setLogoutError]=useState(false);
  useEffect(()=>{
    let closed=false, revision=0;
    let timer:ReturnType<typeof setTimeout>;
    let current="";
    async function load(){
      const ticket=++revision;
      setBusy(true);
      try {
        const {data:{user},error}=await supabase.auth.getUser();
        if(closed||ticket!==revision)return;
        if(!user||error){
          current="";
          setScreen({kind:error&&error.name!=="AuthSessionMissingError"?"error":"out"});
          return;
        }
        current=user.id;
        setScreen(prev=>prev.kind==="active"&&prev.id===user.id?prev:{kind:"loading"});
        const home=await getHome(supabase,user.id);
        if(closed||ticket!==revision)return;
        setScreen({kind:"active",home,id:user.id,email:user.email??"",fallback:nameOf(user.user_metadata?.full_name)||nameOf(user.user_metadata?.name)||user.email?.split("@")[0]||"会員"});
      }catch{if(!closed&&ticket===revision)setScreen({kind:"error"});}
      finally{if(!closed&&ticket===revision)setBusy(false);}
    }
    const schedule=()=>{
      if(document.visibilityState==="hidden")return;
      clearTimeout(timer);timer=setTimeout(()=>{if(!closed)void load();},120);
    };
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
      if(event==="SIGNED_OUT"){
        revision++;current="";clearTimeout(timer);setScreen({kind:"out"});setBusy(false);
      }else if(event==="SIGNED_IN"&&session?.user.id!==current){
        revision++;setScreen({kind:"loading"});schedule();
      }
    });
    void load();
    window.addEventListener("focus",schedule);
    window.addEventListener("proofloop:profile-saved",schedule);
    document.addEventListener("visibilitychange",schedule);
    return ()=>{closed=true;clearTimeout(timer);subscription.unsubscribe();window.removeEventListener("focus",schedule);window.removeEventListener("proofloop:profile-saved",schedule);document.removeEventListener("visibilitychange",schedule);};
  },[reload]);
  const retry=()=>refresh(n=>n+1);
  if(screen.kind!=="active")return <main className="max-w-lg mx-auto px-5 py-12"><div className={panel+" p-6 space-y-4"}>
    <h1 className="text-xl font-bold text-ink">マイページ</h1>
    {screen.kind==="loading"?<p role="status">読み込み中…</p>:screen.kind==="error"?<><p role="alert">ログイン状態を確認できませんでした。</p><button onClick={retry} className={action}>再読み込み</button></>:<>
    <p className={hint}>ログインすると、応募状況や所属団体、保存した情報を確認できます。</p>
    <div className="flex gap-2 flex-wrap"><Link href="/login" className={action}>ログイン</Link><Link href="/signup" className={action}>新規登録</Link></div>
    <Link href="/account/password" className="block font-bold text-sm text-ink underline">パスワードを設定・再設定する</Link></>}
  </div></main>;
  const {profile,account,clubs,activity,saved,events,pending,incomplete}=screen.home;
  const display=profile?.name||nameOf(account)||screen.fallback;
  const hasClubs=!!clubs?.length;
  const savedCount=saved!==null&&events?saved+events.count:null;
  async function logout(){
    setLogoutError(false);
    try{const result=await supabase.auth.signOut({scope:"local"});if(result.error)throw result.error;setScreen({kind:"out"});}
    catch{setLogoutError(true);}
  }
  return <main className="max-w-[1160px] mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-5 pb-5">
    <div className="flex justify-between items-center gap-2"><h1 className="text-ink text-2xl font-bold">マイページ</h1>
      <button className="text-graphite/80 font-medium text-xs flex items-center gap-2 px-2 py-2 hover:text-ink" onClick={()=>window.location.reload()} disabled={busy}><RefreshCw aria-hidden size={15} className={busy?"animate-spin":""}/>{busy?"更新中":"更新"}</button>
    </div>
    {clubs?.length ? <ImportantNotices key={screen.id} clubs={clubs}/> : null}
    <section aria-label="アカウント" className={panel+" flex items-center justify-between gap-4 flex-wrap px-4 sm:px-5 py-4"}>
      <div className="flex items-center gap-3 min-w-0">
        <span className="grid place-items-center bg-mist rounded-full text-ink font-bold w-11 h-11 text-lg shrink-0" aria-hidden>{Array.from(String(display))[0]}</span>
        <div className="min-w-0">
          <div className="flex gap-x-2 gap-y-1 items-center flex-wrap"><h2 className="text-ink font-bold text-lg break-all">{display}</h2>{profile?.admin&&<span className="bg-ink/10 text-ink rounded px-2 py-1 text-xs font-bold">運営管理者</span>}</div>
          <p className="text-graphite/75 break-all text-xs mt-1">{[profile?.university,screen.email].filter(Boolean).join("　")}</p>
        </div>
      </div>
      <div className="flex gap-2 flex-wrap"><Link className={action} href="/mypage/profile"><Pencil size={15} aria-hidden/>プロフィール編集</Link>
        <Link className={action} href="/account/password"><KeyRound size={16} aria-hidden/>パスワード設定</Link></div>
    </section>
    {incomplete&&<p role="alert" className="bg-paper border-l-4 border-seal py-3 px-4 text-sm">一部の情報を取得できませんでした。<button className="font-bold underline ml-2" onClick={retry}>再読み込み</button></p>}
    {profile?.admin&&<Management/>}
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] items-start">
      <div className="min-w-0 space-y-5">
        <section className={panel}>
          <div className="flex justify-between items-center gap-3 px-4 py-4 border-b border-rule/60">
            <h2 className="font-bold text-ink">所属団体</h2>
            <Link href="/mypage/applications#members" className="text-ink text-xs font-bold hover:underline">所属一覧を見る</Link>
          </div>
          <IncomingInvitations key={screen.id}/>
          {clubs===null?<p className={hint+" p-4"}>所属情報を確認できません。</p>:hasClubs?
            <div className="divide-y divide-rule/60">{clubs.map(m=><MenuRow key={m.membershipId} icon={LayoutDashboard} label={m.organization?.name?.trim()||"所属団体"} href={"/club/dashboard?orgId="+encodeURIComponent(m.organizationId)} detail={(m.role==="owner"?"代表":m.role==="admin"?"管理担当":"メンバー")+"　団体の共同管理を開く"}/>)}</div>
            :<div className="p-4"><p className={hint}>{profile?.admin ? "所属団体はありません。実際の団体で共同作業するには、代表からの招待を承諾してください。運営の検証画面は別データです。" : "所属団体はまだありません。興味のある団体やイベントを探してみましょう。"}</p><div className="flex gap-2 mt-3 flex-wrap"><Link className={action} href="/search"><Search size={15} aria-hidden/>団体を探す</Link><Link className={action} href="/schedule"><CalendarDays size={15} aria-hidden/>イベントを探す</Link></div></div>}
          <div className="border-t border-rule/60"><MenuRow href="/mypage/applications#manage" icon={FileCheck2} label="団体の登録・管理者申請" detail={pending?("審査中の申請が"+pending+"件あります"):"団体を運営する方はこちら"}/></div>
        </section>
        <MyEventBookings key={"bookings-"+screen.id} uid={screen.id}/>
        <section className={panel}>
          <div className="flex justify-between items-center px-4 py-4 border-b border-rule/60"><h2 className="font-bold text-ink">保存したイベント</h2><Link className="text-ink text-xs font-bold hover:underline" href="/mypage/saved#events">すべて見る</Link></div>
          {events?.upcoming.length?<div className="divide-y divide-rule/60">{events.upcoming.map(ev=><MenuRow key={ev.id} icon={CalendarDays} label={ev.title||"イベント"} href={"/events/"+encodeURIComponent(ev.id)} detail={new Date(ev.event_date).toLocaleString("ja-JP",{timeZone:"Asia/Tokyo",month:"long",day:"numeric",weekday:"short",hour:"2-digit",minute:"2-digit"})+(ev.location&&!ev.location.startsWith("http")?"　"+ev.location:"")}/>)}</div>:
            <div className="p-4 text-sm"><p className={hint}>{events?"これから開催される保存済みのイベントはありません。":"イベントを取得できません。"}</p><Link className="font-bold text-ink mt-2 inline-block hover:underline" href="/schedule">カレンダーを開く →</Link></div>}
        </section>
      </div>
      <div className="min-w-0 space-y-5">
        <section className={panel}>
          <h2 className="font-bold text-ink px-4 pt-4 pb-3">応募と連絡</h2>
          <div className="divide-y border-t border-rule/60 divide-rule/60">
            <MenuRow href="/mypage/messages" icon={Mail} label="未読メッセージ" count={activity?.unreadCount??null}/>
            {activity?.inbox.slice(0,3).map(t=><Link className="flex justify-between px-5 py-3 bg-ink/5 hover:bg-ink/10 text-sm text-ink gap-2" key={t.id} href={"/mypage/messages?app="+encodeURIComponent(t.id)}><span className="truncate">{t.organizations?.name||"団体からの連絡"}</span><b className="shrink-0">未読 {t.unread}</b></Link>)}
            <MenuRow href="/mypage/applications#entries" icon={ClipboardList} label="応募履歴" count={activity?.entries.length??null} detail={activity?.entries[0]?.current_step?[activity.entries[0].organizations?.name,activity.entries[0].current_step].filter(Boolean).join("　"):undefined}/>
            <MenuRow href="/mypage/saved" icon={Bookmark} label="保存した情報" count={savedCount} detail={savedCount!==null?"団体 "+saved+"件 ・ イベント "+events?.count+"件":undefined}/>
            <MenuRow href="/mypage/notifications" icon={Bell} label="通知設定"/>
          </div>
        </section>
        {hasClubs&&<section className={panel+" divide-y divide-rule/60"}><MenuRow href="/search" icon={Search} label="団体を探す"/><MenuRow href="/schedule" icon={CalendarDays} label="イベントを探す"/></section>}
        <button type="button" onClick={logout} className="text-sm text-graphite/80 hover:text-ink inline-flex gap-2 items-center p-2"><LogOut size={16} aria-hidden/>この端末でログアウト</button>
        {logoutError&&<p role="alert">ログアウトできませんでした。再度お試しください。</p>}
      </div>
    </div>
  </main>;
}
