"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { publishClubAccess, canOpenClub, type ClubSnapshot, type ClubAccess } from "@/lib/clubSync";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import {
  fetchMyOrganizationMemberships,
  withOrgIdQuery,
  type OrganizationMembership,
} from "@/lib/organizationMembers";

type ClubOrganizationContextValue = {
  /** 読み込み中（メンバーシップ取得） */
  loading: boolean;
  actorId: string | null;
  access: ClubAccess | null;
  membershipStatus: "ready" | "signedOut" | "error";
  /** メンバーシップ一覧 */
  memberships: OrganizationMembership[];
  /** URL または先頭所属から解決した現在の団体 ID */
  activeOrgId: string | null;
  /** 現在の団体の表示名 */
  activeOrgName: string | null;
  /** 現在の団体でのロール */
  activeRole: string | null;
  /** メンバーシップが0件で確定した */
  hasNoMemberships: boolean;
  /** activeOrgId が利用可能（所属ありかつ解決済み） */
  isReady: boolean;
  withOrgQuery: (path: string) => string;
  refreshMemberships: () => Promise<void>;
};

const ClubOrganizationContext = createContext<ClubOrganizationContextValue | null>(
  null
);

export function ClubOrganizationProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [uid,setUid] = useState<string|null>(null);
  const [memberships, setMemberships] = useState<OrganizationMembership[]>([]);

  const [membershipStatus, setMembershipStatus] = useState<"ready" | "signedOut" | "error">("ready");
  const requestVersion = useRef(0);

  const refreshMemberships = useCallback(async () => {
    const version = ++requestVersion.current;
    try {
      const { data: { session }, error: authError } = await supabase.auth.getSession();
      if (version !== requestVersion.current) return;
      if (authError) throw authError;
      const uid = session?.user?.id;
      setUid(uid ?? null);
      if (!uid) {
        setMemberships([]);
        setMembershipStatus("signedOut");
        return;
      }
      const { data, error } = await fetchMyOrganizationMemberships(supabase, uid);
      if (version !== requestVersion.current) return;
      if (error) throw error;
      setMemberships(data);
      setMembershipStatus("ready");
    } catch {
      if (version !== requestVersion.current) return;
      setMemberships([]);
      setMembershipStatus("error");
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshMemberships();
    return () => { requestVersion.current++; };
  }, [refreshMemberships]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void refreshMemberships();
      }
    };
    const onFocus = () => {
      void refreshMemberships();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onFocus);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onFocus);
    };
  }, [refreshMemberships]);

  const orgIdParam = searchParams.get("orgId");

  const activeOrgId = useMemo(() => {
    if (memberships.length === 0) return null;
    if (orgIdParam && memberships.some((m) => m.organizationId === orgIdParam)) {
      return orgIdParam;
    }
    return orgIdParam ? null : memberships[0].organizationId;
  }, [memberships, orgIdParam]);

  const activeMembership = useMemo(
    () => memberships.find((m) => m.organizationId === activeOrgId) ?? null,
    [memberships, activeOrgId]
  );

  const scope = activeOrgId && uid && activeMembership ? uid+"/"+activeOrgId+"/"+activeMembership.membershipId : "";
  const [live,setLive]=useState<{scope:string;data:ClubSnapshot|null;error:boolean}|null>(null);
  const snapshot=scope && live?.scope===scope ? live.data : null;
  const access=snapshot?.access ?? null;
  const activeOrgName=snapshot?.name || activeMembership?.organization?.name?.trim() || null;
  const activeRole=snapshot?.role ?? activeMembership?.role ?? null;
  const actorId=snapshot?.actorId ?? null;
  useEffect(()=>{
    if (!activeOrgId || !access) return;
    return publishClubAccess(activeOrgId,access);
  },[activeOrgId,access]);
  useEffect(()=>{
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
      if (event==="SIGNED_OUT" || (event==="SIGNED_IN" && session?.user.id!==uid)) {
        setLive(null);
        setLoading(true);
        setTimeout(()=>{void refreshMemberships();},0);
      }
    });
    return ()=>subscription.unsubscribe();
  },[uid,refreshMemberships]);
  useEffect(()=>{
    if (!scope || !activeOrgId) {setLive(null);return;}
    let dead=false, running=false, previous:ClubSnapshot|null=null, retry=false;
    const failed=()=>{ retry=true; setLive(x=>x?.scope===scope?{...x,error:true}:x); };
    const poll=async()=>{
      if(dead || running || document.visibilityState==="hidden") return;
      running=true;
      try {
        const {data,error}=await supabase.rpc("club_sync_v86",{p_org:activeOrgId}).abortSignal(AbortSignal.timeout(12000));
        if(dead) return;
        if(error) throw error;
        const next=data as ClubSnapshot|null;
        if(!next || next.actorId!==uid || next.memberId!==activeMembership?.membershipId){
          previous=null;
          setLive({scope,data:null,error:false});
          await refreshMemberships();
          return;
        }
        const before=previous;
        const areas=before ? ["members","finance","applications","events","tasks","schedule"].filter(k=>retry || before.versions[k]!==next.versions[k]):[];
        previous=next;
        retry=false;
        setLive(x=>x?.scope===scope && !x.error && JSON.stringify(x.data)===JSON.stringify(next)?x:{scope,data:next,error:false});
        if(areas.length) window.dispatchEvent(new CustomEvent("club-sync",{detail:{id:activeOrgId,areas}}));
      } catch {
        if(!dead){
          retry=true;
          setLive(x=>({scope,data:x?.scope===scope?x.data:null,error:true}));
        }
      } finally {running=false;}
    };
    void poll();
    const timer=setInterval(poll,5000);
    window.addEventListener("online",poll);
    window.addEventListener("focus",poll);
    document.addEventListener("visibilitychange",poll);
    window.addEventListener("club-refresh-failed",failed);
    return ()=>{
      dead=true;
      clearInterval(timer);
      window.removeEventListener("online",poll);
      window.removeEventListener("focus",poll);
      document.removeEventListener("visibilitychange",poll);
      window.removeEventListener("club-refresh-failed",failed);
    };
  },[scope,activeOrgId,uid,activeMembership?.membershipId,refreshMemberships]);

  const hasNoMemberships = !loading && memberships.length === 0;

  const isReady = !loading && memberships.length > 0 && !!activeOrgId;

  /** URL の orgId が無効または欠落しているとき、正しい orgId で置き換え */
  useEffect(() => {
    if (loading || memberships.length === 0) return;
    const first = memberships[0].organizationId;
    const param = searchParams.get("orgId");
    const valid = param && memberships.some((m) => m.organizationId === param);
    if (!valid && !param) {
      const next = withOrgIdQuery(`${pathname}?${searchParams.toString()}${window.location.hash}`, first);
      router.replace(next, { scroll: false });
    }
  }, [loading, memberships, pathname, router, searchParams]);

  const withOrgQuery = useCallback(
    (path: string) => withOrgIdQuery(path, activeOrgId),
    [activeOrgId]
  );

  const value = useMemo<ClubOrganizationContextValue>(
    () => ({
      loading, actorId, access,
      membershipStatus,
      memberships,
      activeOrgId,
      activeOrgName,
      activeRole,
      hasNoMemberships,
      isReady,
      withOrgQuery,
      refreshMemberships,
    }),
    [
      loading, actorId, access,
      membershipStatus,
      memberships,
      activeOrgId,
      activeOrgName,
      activeRole,
      hasNoMemberships,
      isReady,
      withOrgQuery,
      refreshMemberships,
    ]
  );

  return (
    <ClubOrganizationContext.Provider value={value}>
      {loading ? <p className="p-6" role="status">所属団体を確認しています…</p> :
        !activeOrgId ? <section className="p-6 space-y-4 max-w-xl mx-auto">
          <h1 className="font-bold text-xl">団体の共同管理</h1>
          {membershipStatus==="signedOut" ? <Link className="underline" href={"/login?next="+encodeURIComponent(pathname+"?"+searchParams.toString())}>ログインして所属団体を確認</Link> :
           membershipStatus==="error" ? <p role="alert">所属を確認できませんでした。</p> :
           <p>{orgIdParam?"指定された団体を開けません。":"利用できる所属団体はありません。"} 招待された方は、招待先のアカウントでリンクを開いて参加してください。</p>}
          {memberships.map(m=><Link key={m.membershipId} className="block font-bold underline" href={withOrgIdQuery("/club/dashboard",m.organizationId)}>{m.organization?.name} を開く</Link>)}
          <button className="underline" onClick={()=>void refreshMemberships()}>再読み込み</button>
          <Link className="block underline" href="/mypage/applications#manage">団体の登録・管理者申請と審査状況</Link>
          <Link className="block underline" href="/mypage">マイページへ戻る</Link>
        </section> :
        !snapshot ? <div className="p-6" role="status">{live?.scope===scope && live.error?"共有状況を確認できません。自動で再試行します。":"団体の権限を確認しています…"} <Link className="underline" href="/mypage">マイページ</Link></div> :
        <div key={scope+JSON.stringify(access)+activeRole}>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-rule bg-paper px-5 py-3 text-sm">
            {memberships.length>1 ? <select aria-label="所属団体を切り替え" className="max-w-full font-bold bg-paper" value={activeOrgId} onChange={e=>router.push(withOrgIdQuery("/club/dashboard",e.target.value))}>
              {memberships.map(m=><option key={m.membershipId} value={m.organizationId}>{m.organization?.name}</option>)}
            </select> : <Link className="font-bold" href={withOrgQuery("/club/dashboard")}>{activeOrgName}</Link>}
            <span>{activeRole==="owner"?"代表":activeRole==="admin"?"管理者":"部員"}</span>
            <span role="status" className={live?.error?"text-seal":"text-emerald-700"}>{live?.error?"更新を再確認中":"● 団体で共有中"}</span>
            <Link href={withOrgQuery("/club/settings/members")} className="ml-auto underline">{access?.people?"メンバーを招待":"部員名簿"}</Link>
          </div>
          {canOpenClub(pathname,access)?children:<section className="p-8"><h1 className="mb-3 font-bold">この操作には担当権限が必要です</h1><Link href={withOrgQuery("/club/dashboard")} className="underline">団体ホームへ</Link></section>}
        </div>}
    </ClubOrganizationContext.Provider>
  );
}

export function useClubOrganization(): ClubOrganizationContextValue {
  const ctx = useContext(ClubOrganizationContext);
  if (!ctx) {
    throw new Error("useClubOrganization must be used within ClubOrganizationProvider");
  }
  return ctx;
}
