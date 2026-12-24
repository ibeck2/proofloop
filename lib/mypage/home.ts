import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchMyOrganizationMemberships, normalizeJoinedRow } from "@/lib/organizationMembers";

export type Thread = {
  id: string; organization_id: string; is_chat_only: boolean | null; current_step: string | null;
  organizations: { name: string } | null;
};
export type Activity = { id: string; title: string; event_date: string; location?: string };
type RecordWithEvent = { events: Activity | Activity[] | null };

export function upcoming(rows: RecordWithEvent[], now: number) {
  return rows.map(r => normalizeJoinedRow(r.events))
    .filter((item): item is Activity => !!item && Date.parse(item.event_date) >= now)
    .sort((a,b) => Date.parse(a.event_date) - Date.parse(b.event_date)).slice(0,3);
}

export function summarize(threads: Thread[], messages: { application_id: string }[]) {
  const unread = new Map<string, number>();
  for (const m of messages) unread.set(m.application_id, (unread.get(m.application_id) ?? 0) + 1);
  const inbox = threads.filter(t => unread.has(t.id)).map(t => ({ ...t, unread: unread.get(t.id)! }));
  return {
    inbox, unreadCount: inbox.reduce((total,t) => total + t.unread,0),
    entries: threads.filter(t => t.is_chat_only !== true),
  };
}

async function conversations(db: SupabaseClient, id: string) {
  const list = await db.from("applications").select("id,organization_id,is_chat_only,current_step,organizations(name)")
    .eq("user_id",id).order("last_message_at",{ ascending:false, nullsFirst:false });
  if (list.error) throw list.error;
  const threads = (list.data ?? []).map(row => ({ ...row, organizations:normalizeJoinedRow(row.organizations) })) as Thread[];
  const messages: {application_id:string}[] = [];
  for (let start=0;start<threads.length;start+=60) {
    const keys = threads.slice(start,start+60).map(t=>t.id);
    const result = await db.from("application_messages").select("application_id").in("application_id",keys)
      .eq("is_from_club",true).is("read_at",null);
    if (result.error) return { ...summarize(threads,[]), unreadCount:null };
    messages.push(...(result.data ?? []));
  }
  return summarize(threads,messages);
}

// A failed section is unavailable, never represented as a count of zero.
async function part<T>(read:()=>Promise<T>) {
  try { return await read(); } catch { return null; }
}
export async function getHome(db: SupabaseClient, id:string) {
  const [profile, account, clubs, activity, saved, events, pending] = await Promise.all([
    part(async()=> {
      const q = await db.from("profiles").select("display_name,full_name,role,university").eq("id",id).maybeSingle();
      if (q.error) throw q.error;
      return { name:q.data?.display_name?.trim() || q.data?.full_name?.trim(), admin:q.data?.role==="admin", university:q.data?.university };
    }),
    part(async()=> {
      const q = await db.from("users").select("name").eq("id",id).maybeSingle();
      return q.data?.name as string | undefined;
    }),
    part(async()=> {
      const q=await fetchMyOrganizationMemberships(db,id);
      if (q.error) throw q.error;
      return q.data;
    }),
    part(()=>conversations(db,id)),
    part(async()=> {
      const q=await db.from("saved_organizations").select("organization_id",{count:"exact",head:true}).eq("user_id",id);
      if(q.error) throw q.error;
      return q.count;
    }),
    part(async()=> {
      const q=await db.from("saved_events").select("event_id,events(id,title,event_date,location)",{count:"exact"}).eq("user_id",id);
      if(q.error) throw q.error;
      return { count:q.count ?? q.data?.length ?? 0, upcoming:upcoming(q.data??[],Date.now()) };
    }),
    part(async()=> {
      const q=await db.from("organization_admin_requests").select("id",{count:"exact",head:true}).eq("user_id",id).eq("status","pending");
      if (q.error) throw q.error;
      return q.count;
    })
  ]);
  return { profile, account, clubs, activity, saved, events, pending,
    incomplete: !profile || !clubs || !activity || activity.unreadCount===null || saved===null || !events || pending===null };
}
export type Home = Awaited<ReturnType<typeof getHome>>;
