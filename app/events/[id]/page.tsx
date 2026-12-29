import { notFound } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { asRow } from "@/lib/supabase-rows";
import EventDetailClient from "./EventDetailClient";

export type EventDetailRow = {
  id: string;
  title: string | null;
  event_date: string;
  guest_booking_open: boolean;
  location: string | null;
  description: string | null;
  organization_id: string;
  organizations: { id: string; name: string | null; logo_url: string | null } | null;
};

export default async function EventPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { data: event, error } = await supabase
    .from("events")
    .select(
      `
      id,
      title,
      event_date,
      guest_booking_open,
      location,
      description,
      organization_id,
      organizations ( id, name, logo_url )
    `
    )
    .eq("id", id)
    .single();

  if (error && error.code!=="PGRST116" && error.code!=="22P02") throw new Error("イベント情報を取得できませんでした");
  if (error || !event) notFound();

  return <EventDetailClient event={asRow<EventDetailRow>(event)} />;
}
