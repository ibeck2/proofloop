"use client";
import {useEffect,useRef,useState} from "react";
import {supabase} from "@/lib/supabase";
import {connect,engine,readRelease,type Engine,type Seat} from "./engine";

const seats={leader:"代表",staff:"新歓担当",finance:"会計担当",member:"一般部員"};
export default function ClubLab(){
  const [seat,setSeat]=useState<Seat>('leader');
  const [pending,setPending]=useState<Seat|null>(null);
  const chooser=useRef<HTMLDialogElement>(null);
  const [entry,setEntry]=useState('');
  const [html,setHtml]=useState('');
  const [progress,setProgress]=useState("運営アカウントを確認しています");
  const [message,setMessage]=useState("");
  const db=useRef<Engine|null>(null);
  const detach=useRef<()=>void>(()=>{});
  useEffect(()=>{
    let active=true,owner='',release=()=>{},timer=0;
    const shutdown=()=>{
      active=false;detach.current();db.current?.close();db.current=null;
      release();window.clearInterval(timer);
    };
    function fail(msg:string){if(active){shutdown();setPending(null);setHtml('');setMessage(msg)}}
    const check=async()=>{
      const {data,error}=await supabase.auth.getUser();
      if(error||!data.user||(owner&&owner!==data.user.id))throw Error("運営アカウントでログインしてください。");
      const {data:allowed,error:failed}=await supabase.rpc('is_system_admin');
      if(failed||allowed!==true)throw Error("このページはProofLoopの運営担当者専用です。");
      return data.user.id;
    };
    const verify=()=>{if(active&&owner&&!document.hidden)void check().catch(()=>fail("運営アカウントを再確認してください。"))};
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
      if(event==='SIGNED_OUT'||(owner&&session?.user.id!==owner))fail("運営アカウントでログインし直してください。");
    });
    const restored=(event:PageTransitionEvent)=>{if(event.persisted)window.location.reload()};
    const start=async()=>{
      owner=await check();
      if(!active)return;
      if(!navigator.locks || !window.indexedDB || !window.DecompressionStream)
        throw Error("最新版のChromeで開いてください。");
      const key="pl-club-lab-v1-"+owner;
      await navigator.locks.request(key,{ifAvailable:true},async lock=>{
        if(!lock)throw Error("同じブラウザの別タブで検証中です。先に開いた検証画面を閉じ、ここで再読み込みしてください。");
        if(!active)return;
        const hold=new Promise<void>(ok=>{release=ok});
        setProgress("団体運営の画面を読み込んでいます");
        const bundle=await readRelease();
        if(!active)return;
        const current=engine(bundle.worker,()=>fail("検証環境が停止しました。再読み込みしてください。"));
        db.current=current;
        setProgress("このブラウザで検証用の団体を準備しています。初回は少し時間がかかります");
        const timeout=window.setTimeout(()=>fail("開始に時間がかかっています。通信と空き容量を確認し、再読み込みしてください。"),90000);
        try{await current.call('leader','start',{key,seed:bundle.seed})}
        finally{window.clearTimeout(timeout)}
        if(!active)return;
        setEntry(window.location.search);
        setHtml(bundle.html);
        timer=window.setInterval(verify,90000);
        await hold;
      });
    };
    void start().catch(e=>fail(e instanceof Error&&/[ぁ-んァ-ヶ一-龠]/.test(e.message)?e.message:"検証環境を開始できませんでした。通信と空き容量をご確認ください。"));
    window.addEventListener('pagehide',shutdown);
    window.addEventListener('pageshow',restored);
    document.addEventListener('visibilitychange',verify);
    return ()=>{shutdown();subscription.unsubscribe();window.removeEventListener('pagehide',shutdown);window.removeEventListener('pageshow',restored);document.removeEventListener('visibilitychange',verify)};
  },[]);
  function requestChange(to:Seat){
    if(to===seat || !chooser.current || chooser.current.open)return;
    setPending(to);
    chooser.current.showModal();
  }
  function finishChange(apply:boolean){
    chooser.current?.close();
    if(apply && pending && pending!==seat && db.current){
      detach.current();
      setSeat(pending);
    }
    setPending(null);
  }
  return <div className="fixed inset-0 z-[1000] bg-paper flex flex-col text-graphite" style={{height:"100dvh"}}>
    <div className="bg-ink text-white flex items-center flex-wrap gap-x-4 gap-y-1 px-3 sm:px-5 py-2 text-xs">
      <a className="hover:underline" href="/admin">← 運営管理</a>
      <a href="/mypage/applications#members" className="underline">実際の所属団体を開く</a>
      <b className="text-sm">ProofLoop運営</b>
      <span className="rounded bg-white/15 px-2 py-1 font-bold">非公開テスト</span>
      <span className="order-last sm:order-none text-white/90">このブラウザにのみ保存 · 外部送信なし · 架空の情報を入力してください</span>
      {html&&<div className="ml-auto inline-flex items-center gap-1 flex-wrap" role="group" aria-label="検証する担当">
        <span className="hidden lg:inline mr-2">担当を切り替え</span>
        {(Object.keys(seats) as Seat[]).map(key=>
          <button type="button" key={key} aria-pressed={key===seat} onClick={()=>requestChange(key)}
            className={"rounded px-2 py-2 font-bold "+(key===seat?"bg-white text-gray-900":"text-white bg-white/10 hover:bg-white/20")}>
            {seats[key]}
          </button>)}
      </div>}
    </div>
    {html&&<dialog ref={chooser} aria-labelledby="seat-title" aria-describedby="seat-note"
      onCancel={()=>setPending(null)} className="m-auto rounded-xl w-[92%] max-w-sm p-5 bg-white text-gray-900 shadow-xl backdrop:bg-black/40">
      <h2 id="seat-title" className="text-base font-bold">{pending?seats[pending]:""}に切り替えますか？</h2>
      <p id="seat-note" className="text-sm mt-3 mb-5 leading-relaxed">保存済みの内容は残ります。入力途中の内容は破棄されます。</p>
      <div className="flex gap-2 justify-end text-sm">
        <button type="button" onClick={()=>finishChange(false)} className="py-2.5 px-4 border rounded-lg">キャンセル</button>
        <button type="button" onClick={()=>finishChange(true)} className="py-2.5 px-4 rounded-lg text-white bg-ink font-bold">切り替える</button>
      </div>
    </dialog>}
    {html?<iframe title="団体運営" key={seat} sandbox="allow-scripts allow-modals allow-downloads allow-forms" referrerPolicy="no-referrer" className="border-0 flex-1 w-full min-h-0"
      srcDoc={html} onLoad={e=>{if(db.current){detach.current();detach.current=connect(e.currentTarget,db.current,seat,entry)}}}/>:
    <main className="m-auto text-center max-w-md p-6">
      <h1 className="text-xl font-bold text-ink">団体運営の検証</h1>
      <p className="my-4 text-sm leading-relaxed" role={message?"alert":"status"}>{message||progress}</p>
      {message&&<div className="flex gap-4 items-center justify-center text-sm">
        <a href="/login?tab=operator" className="underline">運営ログイン</a>
        <button type="button" className="bg-ink text-white rounded px-4 py-2" onClick={()=>window.location.reload()}>再読み込み</button></div>}
    </main>}
  </div>
}
