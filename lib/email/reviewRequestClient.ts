import { supabase } from "@/lib/supabase";

export async function rejectPendingRequest(requestId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("organization_admin_requests")
    .update({ status: "rejected" })
    .eq("id", requestId)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();
  if (error) throw error;
  return data?.id === requestId;
}

export async function approvePendingRequest(
  requestId: string,
): Promise<"notified" | "approved" | "unknown"> {
  try {
    const { data, error } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (error || !token) return "unknown";
    const res = await fetch("/api/emails/approve", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ requestId }),
      redirect: "error",
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return "unknown";
    const result = await res.json();
    if (result?.ok !== true) return "unknown";
    return result.emailSent === true ? "notified" : "approved";
  } catch {
    return "unknown";
  }
}
