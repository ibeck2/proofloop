import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as apply } from "@/app/api/emails/apply/route";
import { POST as chat } from "@/app/api/emails/chat/route";

const { send } = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send };
  },
}));
vi.mock("@/lib/site-url", () => ({ SITE_URL: "https://proofloop.jp" }));

const applicationId = "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa";
const messageId = "bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb";
const created = new Date().toISOString();
const student = "00000008-1111-4111-8111-111111111111";
const owner = "00000016-1111-4111-8111-111111111111";
const manager = "00000024-1111-4111-8111-111111111111";
const account = (id: string) => ({
  id,
  email: (id === student ? "student" : id === owner ? "owner" : "manager") + "@example.org",
  email_confirmed_at: created,
});
const member = { user_id: manager, role: "member", can_manage_applications: true };
const lead = { user_id: owner, role: "owner", can_manage_applications: false };
function fixtures() {
  return {
    sender: account(student),
    app: {
      id: applicationId,
      user_id: student,
      organization_id: "group",
      is_chat_only: false,
      status: "active",
      source: "ProofLoop",
      created_at: created,
    },
    msg: { application_id: applicationId, sender_id: student, is_from_club: false, created_at: created },
    staff: [member, lead],
    active: true,
    recipient: vi.fn(account),
  };
}
let rows: ReturnType<typeof fixtures>;
const calls: { path: string; query: URLSearchParams; auth: string | null; body: unknown }[] = [];

// SDK は実物を使い、Supabase Auth・PostgREST への通信だけを置き換える。
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.invalid");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "unit-anon");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "unit-admin");
  vi.stubEnv("RESEND_API_KEY", "unit-resend");
  vi.stubEnv("NEXT_PUBLIC_CHAT_MESSAGES_ENABLED", "");
  rows = fixtures();
  calls.length = 0;
  send.mockReset().mockResolvedValue({ data: { id: "accepted" }, error: null });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const { pathname: path, searchParams: query } = new URL(url);
    const auth = new Headers(init.headers).get("authorization");
    calls.push({ path, query, auth, body: init.body });
    switch (path) {
      case "/auth/v1/user":
        return Response.json(rows.sender);
      case "/rest/v1/applications":
        return Response.json([rows.app]);
      case "/rest/v1/application_messages":
        return Response.json([rows.msg]);
      case "/rest/v1/rpc/club_accepts_applications":
      case "/rest/v1/rpc/club_has_active_recipients":
        return Response.json(rows.active);
      case "/rest/v1/organization_members":
        return Response.json(rows.staff);
      default:
        if (path.startsWith("/auth/v1/admin/users/"))
          return Response.json(rows.recipient(path.split("/").pop()!));
        return new Response(null, { status: 404 });
    }
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function request(body: unknown, auth = "Bearer session") {
  return new Request("https://preview.invalid/api", {
    method: "POST",
    headers: { "Content-Type": "application/json", authorization: auth },
    body: JSON.stringify(body),
  });
}

describe("新歓の通知 API", () => {
  it("申込者の権限で受付を照合し、確認済みオーナーだけに固定ドメインの案内を送る", async () => {
    const res = await apply(request({ applicationId }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(calls.map(({ path, auth }) => [path, auth])).toEqual([
      ["/auth/v1/user", "Bearer session"],
      ["/rest/v1/applications", "Bearer session"],
      ["/rest/v1/rpc/club_accepts_applications", "Bearer session"],
      ["/rest/v1/organization_members", "Bearer unit-admin"],
      ["/auth/v1/admin/users/" + owner, "Bearer unit-admin"],
    ]);
    expect(calls[1].query.get("id")).toBe("eq." + applicationId);
    expect(calls[1].query.get("select")).not.toMatch(/name|email|applicant_message/);
    expect(calls[2].body).toBe(JSON.stringify({ p_org: "group" }));
    expect(calls[3].query.get("organization_id")).toBe("eq.group");
    const mail = send.mock.calls[0][0];
    expect(mail.to).toBe("owner@example.org");
    expect(mail.text).toContain("https://proofloop.jp/club/ats?orgId=group");
    expect(mail.text).not.toMatch(/student|preview|@|owner/);
  });

  it("同じ申込の再送には大文字小文字によらず同じキーを付与する", async () => {
    await apply(request({ applicationId }));
    await apply(request({ applicationId: applicationId.toUpperCase() }));
    expect(send.mock.calls.map(([, opts]) => opts.idempotencyKey)).toEqual(
      Array(2).fill("proofloop/apply/" + applicationId),
    );
  });

  it("メール・任意のリンク・不正なID・認証なしを受け付けない", async () => {
    for (const body of [
      { applicationId, email: "to@example.org" },
      { applicationId, atsUrl: "https://example.org" },
      { applicationId: "abc" },
      { messageId },
    ]) {
      expect((await apply(request(body))).status).toBe(400);
    }
    expect((await apply(request({ applicationId }, ""))).status).toBe(401);
    expect(calls).toHaveLength(0);
    expect(send).not.toHaveBeenCalled();
  });
  it.each([
    { user_id: "other" },
    { is_chat_only: true },
    { status: "rejected" },
    { source: "LINE" },
    { created_at: "invalid" },
    { created_at: new Date(Date.now() - 301000).toISOString() },
    { created_at: new Date(Date.now() + 60000).toISOString() },
  ])("申込の対象外なら通知しない %o", async (change) => {
    Object.assign(rows.app, change);
    expect((await apply(request({ applicationId }))).status).toBe(403);
    expect(rows.recipient).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
  it("未確認の送信者・受付停止・権限のない担当者を拒否する", async () => {
    rows.sender.email_confirmed_at = "";
    expect((await apply(request({ applicationId }))).status).toBe(401);
    rows.sender = account(student);
    rows.active = false;
    expect((await apply(request({ applicationId }))).status).toBe(403);
    rows.active = true;
    rows.staff = [{ ...member, role: "admin", can_manage_applications: false }];
    expect((await apply(request({ applicationId }))).status).toBe(403);
    expect(rows.recipient).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
  it("担当者が未確認・停止中・退会済みのときは送らない", async () => {
    for (const change of [
      { email_confirmed_at: "" },
      { banned_until: "2099-10-01" },
      { deleted_at: created },
    ]) {
      rows.recipient.mockImplementation((id) => ({ ...account(id), ...change }));
      expect((await apply(request({ applicationId }))).status).toBe(403);
    }
    expect(send).not.toHaveBeenCalled();
  });
  it("オーナーが停止中でも権限のある担当者へ一通だけ送る", async () => {
    rows.recipient.mockImplementation((id) => ({
      ...account(id),
      banned_until: id === owner ? "2099-10-01" : undefined,
    }));
    expect((await apply(request({ applicationId }))).status).toBe(200);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].to).toBe("manager@example.org");
  });
  it("Content-Length がなくても大きなリクエストは拒否する", async () => {
    const body = " ".repeat(1024) + JSON.stringify({ applicationId });
    const req = new Request("https://preview.invalid/api", {
      method: "POST",
      headers: { authorization: "Bearer session", "content-type": "application/json" },
      body,
    });
    expect((await apply(req)).status).toBe(400);
    expect(calls).toHaveLength(0);
  });
  it("送信サービスの失敗を詳細情報なしで返す", async () => {
    send.mockResolvedValueOnce({ error: { message: "owner@example.org" } });
    const response = await apply(request({ applicationId }));
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ ok: false });
  });
});

describe("メッセージ通知 API", () => {
  it("停止時は直接の API 呼び出しでも送らない", async () => {
    for (const setting of ["", "false", "TRUE", "1"]) {
      vi.stubEnv("NEXT_PUBLIC_CHAT_MESSAGES_ENABLED", setting);
      expect((await chat(request({ messageId }))).status).toBe(403);
    }
    expect(calls).toHaveLength(0);
    expect(send).not.toHaveBeenCalled();
  });
  it("質問からの通知もメッセージ ID と権限を確認し、本文を取得しない", async () => {
    vi.stubEnv("NEXT_PUBLIC_CHAT_MESSAGES_ENABLED", "true");
    rows.app.is_chat_only = true;
    rows.staff = [member];
    expect((await chat(request({ messageId }))).status).toBe(200);
    expect(calls[1].query.get("id")).toBe("eq." + messageId);
    expect(calls[1].query.get("sender_id")).toBe("eq." + student);
    expect(calls[1].query.get("select")).not.toContain("content");
    expect(calls[3].path).toBe("/rest/v1/rpc/club_has_active_recipients");
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "manager@example.org",
        text: expect.stringContaining(
          "https://proofloop.jp/club/messages?orgId=group&app=" + applicationId,
        ),
      }),
      { idempotencyKey: "proofloop/chat/" + messageId },
    );
  });
  it("古いメッセージや送信者と紐付かないスレッドは通知しない", async () => {
    vi.stubEnv("NEXT_PUBLIC_CHAT_MESSAGES_ENABLED", "true");
    rows.msg.created_at = new Date(Date.now() - 301000).toISOString();
    expect((await chat(request({ messageId }))).status).toBe(403);
    rows.msg.created_at = created;
    rows.app.user_id = manager;
    expect((await chat(request({ messageId }))).status).toBe(403);
    expect(send).not.toHaveBeenCalled();
  });
  it("団体から学生への連絡は担当者本人に限る", async () => {
    vi.stubEnv("NEXT_PUBLIC_CHAT_MESSAGES_ENABLED", "true");
    rows.msg.is_from_club = true;
    expect((await chat(request({ messageId }))).status).toBe(403);
    rows.sender = account(manager);
    expect((await chat(request({ messageId }))).status).toBe(403);
    rows.msg.sender_id = manager;
    expect((await chat(request({ messageId }))).status).toBe(200);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toMatchObject({
      to: "student@example.org",
      text: expect.stringContaining("https://proofloop.jp/mypage/messages?app=" + applicationId),
    });
  });
});
