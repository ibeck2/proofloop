"use client";

import { Fragment, useState, useEffect } from "react";
import MypageSidebar from "@/components/MypageSidebar";
import MypageMobileTabs from "@/components/MypageMobileTabs";
import { supabase } from "@/lib/supabase";

export default function MypageLayout({ children }: { children: React.ReactNode }) {
  const [account,setAccount] = useState<string|null>(null);
  useEffect(()=>{
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_,session)=>{
      setAccount(session?.user.id ?? "logged-out");
    });
    return ()=>subscription.unsubscribe();
  },[]);
  return (
    <div className="bg-mist text-graphite font-body min-h-screen">
      <div className="flex min-h-screen">
        <MypageSidebar />
        <div className="flex-1 flex flex-col min-w-0 min-h-screen pb-20 lg:pb-0">
          <MypageMobileTabs />
          <div className="flex-1 min-h-0">
            {account===null ? <p role="status" className="p-5">ログイン状態を確認中…</p> : <Fragment key={account}>{children}</Fragment>}
          </div>
        </div>
      </div>
    </div>
  );
}
