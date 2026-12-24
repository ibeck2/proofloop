"use client";
import { useEffect, useRef, useSyncExternalStore } from "react";

export type ClubAccess = { profile: boolean; posts: boolean; recruit: boolean; finance: boolean; people: boolean };
export type ClubSnapshot = {
  memberId: string; actorId: string; role: string; name: string;
  access: ClubAccess; versions: Record<string,string>;
};

export function canOpenClub(path: string, access?: ClubAccess | null) {
  const route = path.split("/")[2];
  if (route === "profile") return !!access?.profile;
  if (route === "posts" || route === "photos") return !!access?.posts;
  if (route === "ats" || route === "messages") return !!access?.recruit;
  // Finance and roster retain read-only views. Event participants can reserve.
  return true;
}

const listeners = new Set<() => void>();
let mobile: { org: string; access: ClubAccess } | null = null;
function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}
export function publishClubAccess(org:string, access:ClubAccess) {
  const value = {org,access};
  mobile=value;
  listeners.forEach(cb=>cb());
  return () => {
    if (mobile===value) { mobile=null; listeners.forEach(cb=>cb()); }
  };
}
export function useMobileAccess(org:string|null) {
  return useSyncExternalStore(subscribe,()=>mobile?.org===org?mobile?.access:null,()=>null);
}

export function useClubSync(org:string|null|undefined, module:string, refresh:()=>unknown) {
  const cb=useRef(refresh);
  cb.current=refresh;
  useEffect(()=>{
    if(!org) return;
    let alive=true, busy=false, pending=false;
    const onChange=async (e:Event)=>{
      const {id,areas}=(e as CustomEvent<{id:string;areas:string[]}>).detail;
      if(id!==org || !areas.includes(module)) return;
      if(busy){pending=true; return;}
      busy=true;
      try {
        do { pending=false; await cb.current(); } while(pending && alive);
      } catch { if(alive) window.dispatchEvent(new Event("club-refresh-failed")); }
      finally {busy=false;}
    };
    window.addEventListener("club-sync",onChange);
    return ()=>{alive=false;window.removeEventListener("club-sync",onChange);};
  },[org,module]);
}
