import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { notifyApplication, notifyChatMessage } from "./notifyClient";

const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: { auth: { getSession } } }));
const post = vi.fn();
beforeEach(() => {
  getSession
    .mockReset()
    .mockResolvedValue({ data: { session: { access_token: "session" } }, error: null });
  post.mockReset().mockResolvedValue(Response.json({ ok: true }));
  vi.stubGlobal("fetch", post);
  vi.stubEnv("NEXT_PUBLIC_CHAT_MESSAGES_ENABLED", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it("通知リクエストにはセッションと対象IDのみ渡す", async () => {
  expect(await notifyApplication("one")).toBe(true);
  expect(post).toHaveBeenCalledWith(
    "/api/emails/apply",
    expect.objectContaining({
      method: "POST",
      headers: { Authorization: "Bearer session", "Content-Type": "application/json" },
      body: '{"applicationId":"one"}',
    }),
  );
});
it("期限切れや通信障害を呼び出し元の申込エラーにしない", async () => {
  getSession.mockRejectedValueOnce(new Error("expired"));
  expect(await notifyApplication("one")).toBe(false);
  expect(post).not.toHaveBeenCalled();
  post
    .mockRejectedValueOnce(new Error("network"))
    .mockResolvedValueOnce(new Response(null, { status: 502 }))
    .mockResolvedValueOnce(Response.json({ ok: false }));
  for (let i = 0; i < 3; i++) expect(await notifyApplication("one")).toBe(false);
});
it("DM停止中の通知は要求もしない", async () => {
  expect(await notifyChatMessage("one")).toBe(false);
  expect(post).not.toHaveBeenCalled();
  vi.stubEnv("NEXT_PUBLIC_CHAT_MESSAGES_ENABLED", "true");
  expect(await notifyChatMessage("one")).toBe(true);
  expect(post).toHaveBeenCalledWith(
    "/api/emails/chat",
    expect.objectContaining({ body: '{"messageId":"one"}' }),
  );
});
