import type { SupabaseClient } from "@supabase/supabase-js";

export const consentVersion = "club-entry-v1";
export const maxEntryLength = 1000;
export type EntryRequest =
  | { kind: "application"; consent: boolean; message: string }
  | { kind: "inquiry"; chatEnabled: boolean };
export type Receipt = { id: string; current_step: string | null };

export function entryPayload(
  userId: string,
  orgId: string,
  request: EntryRequest,
) {
  if (request.kind === "inquiry" && !request.chatEnabled)
    throw new Error("chat-disabled");
  if (
    request.kind === "application" &&
    (!request.consent || request.message.length > maxEntryLength)
  ) {
    throw new Error("invalid-application");
  }
  return {
    user_id: userId,
    organization_id: orgId,
    status: "active",
    source: "ProofLoop",
    current_step: request.kind === "application" ? "新規応募" : "メッセージ",
    is_chat_only: request.kind === "inquiry",
    applicant_message:
      request.kind === "application" ? request.message.trim() || null : null,
    sharing_consent_version:
      request.kind === "application" ? consentVersion : null,
  };
}

export async function findEntry(
  db: SupabaseClient,
  userId: string,
  orgId: string,
  inquiry = false,
): Promise<Receipt | null> {
  const { data, error } = await db
    .from("applications")
    .select("id, current_step")
    .eq("user_id", userId)
    .eq("organization_id", orgId)
    .eq("is_chat_only", inquiry)
    .maybeSingle();
  if (error) throw error;
  return data;
}

// 別タブと同時に送信されたときも、既存の受付番号を使い、再通知しない。
export async function saveEntry(
  db: SupabaseClient,
  userId: string,
  orgId: string,
  request: EntryRequest,
) {
  const payload = entryPayload(userId, orgId, request);
  if (payload.is_chat_only) {
    const prior =
      (await findEntry(db, userId, orgId)) ??
      (await findEntry(db, userId, orgId, true));
    if (prior) return { receipt: prior, created: false };
  }
  const { data, error } = await db
    .from("applications")
    .insert(payload)
    .select("id, current_step")
    .single();
  if (error?.code === "23505") {
    const prior = await findEntry(db, userId, orgId, payload.is_chat_only);
    if (prior) return { receipt: prior, created: false };
  }
  if (error || !data) throw error ?? new Error("missing-receipt");
  return { receipt: data as Receipt, created: true };
}
