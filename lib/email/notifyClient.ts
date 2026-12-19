import { isChatMessagingEnabled } from "@/lib/chat/chatMessagesEnabled";
import { supabase } from "@/lib/supabase";

// 申込・メッセージの保存は完了済み。通知の失敗で再登録を促さない。
async function notify(
  path: "apply" | "chat",
  record: { applicationId: string } | { messageId: string },
): Promise<boolean> {
  try {
    const { data, error } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (error || !token) return false;
    const response = await fetch(`/api/emails/${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(record),
      signal: AbortSignal.timeout(10_000),
      redirect: "error",
    });
    return response.ok && (await response.json())?.ok === true;
  } catch {
    return false;
  }
}

export async function notifyApplication(applicationId: string): Promise<boolean> {
  return notify("apply", { applicationId });
}

export async function notifyChatMessage(messageId: string): Promise<boolean> {
  if (!isChatMessagingEnabled(process.env.NEXT_PUBLIC_CHAT_MESSAGES_ENABLED)) return false;
  return notify("chat", { messageId });
}
