import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/emails/approve/route";
import { approvePendingRequest, rejectPendingRequest } from "./reviewRequestClient";

const mock = vi.hoisted(() => ({
  send: vi.fn(),
  revalidate: vi.fn(),
  getUser: vi.fn(),
  rpc: vi.fn(),
  account: vi.fn(),
  getSession: vi.fn(),
  eq: vi.fn(),
  update: vi.fn(),
  select: vi.fn(),
  maybeSingle: vi.fn(),
  fetch: vi.fn(),
}));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: mock.send };
  },
}));
vi.mock("@/lib/organizations/revalidatePage", () => ({ revalidateOrganizationPage: mock.revalidate }));
vi.mock("@/lib/site-url", () => ({ SITE_URL: "https://proofloop.jp" }));
vi.mock("@/lib/supabase", () => ({
  supabase: { auth: { getSession: mock.getSession }, from: () => mock },
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getUser: mock.getUser, admin: { getUserById: mock.account } },
    rpc: mock.rpc,
    from: () => mock,
  }),
}));

const requestId = "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa";
const org = "bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb";
const applicant = "cccccccc-cccc-4ccc-cccc-cccccccccccc";
const record = {
  user_id: applicant,
  organization_id: org,
  status: "approved",
  updated_at: new Date().toISOString(),
};
const user = { id: applicant, email: "checked@example.org", email_confirmed_at: record.updated_at };
function submit(body: unknown = { requestId }, token = "Bearer session") {
  return POST(
    new Request("https://example.invalid/api/emails/approve", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: token },
      body: JSON.stringify(body),
    }),
  );
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("fetch", mock.fetch);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.invalid");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-anon");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-admin");
  vi.stubEnv("RESEND_API_KEY", "test-resend");
  mock.getUser.mockResolvedValue({ data: { user: { ...user, id: "admin" } } });
  mock.getSession.mockResolvedValue({ data: { session: { access_token: "session" } } });
  mock.rpc.mockImplementation(async (name) => ({
    data: name === "is_system_admin" ? true : { ok: true, organization_id: org },
  }));
  for (const method of [mock.select, mock.eq, mock.update]) method.mockReturnValue(mock);
  mock.maybeSingle.mockResolvedValue({ data: record });
  mock.account.mockResolvedValue({ data: { user } });
  mock.send.mockResolvedValue({ data: { id: "sent" } });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("代表者の承認と通知", () => {
  it("運営権限、承認の順に処理し、DBで確定した団体だけを再検証する", async () => {
    expect(await (await submit()).json()).toEqual({ ok: true, emailSent: true });
    expect(mock.getUser).toHaveBeenCalledWith("session");
    expect(mock.rpc.mock.calls).toEqual([
      ["is_system_admin"],
      ["approve_admin_request", { target_request_id: requestId }],
    ]);
    expect(mock.revalidate).toHaveBeenCalledWith(org);
    expect(mock.eq.mock.calls).toEqual([
      ["id", requestId],
      ["status", "approved"],
      ["organization_id", org],
    ]);
    expect(mock.account).toHaveBeenCalledWith(applicant);
    expect(mock.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: user.email,
        text: expect.stringContaining("https://proofloop.jp/mypage"),
      }),
      { idempotencyKey: "proofloop/approve/" + requestId },
    );
  });
  it("旧形式・未認証・運営以外は承認・再検証・送信できない", async () => {
    expect((await submit({ requestId, email: "unchecked@example.org" })).status).toBe(400);
    expect((await submit({ requestId }, "")).status).toBe(401);
    mock.rpc.mockResolvedValueOnce({ data: false });
    expect((await submit()).status).toBe(403);
    expect(mock.rpc).toHaveBeenCalledTimes(1);
    expect(mock.revalidate).not.toHaveBeenCalled();
    expect(mock.send).not.toHaveBeenCalled();
  });
  it("承認済み・競合時は再検証と再送を行わない", async () => {
    mock.rpc
      .mockResolvedValueOnce({ data: true })
      .mockResolvedValueOnce({ error: { message: "not_pending" } });
    expect((await submit()).status).toBe(409);
    expect(mock.revalidate).not.toHaveBeenCalled();
    expect(mock.send).not.toHaveBeenCalled();
  });
  it.each([{ status: "pending" }, { organization_id: "other" }, { updated_at: "2000-01-01" }])(
    "不一致・期限切れは通知しない %o",
    async (change) => {
      mock.maybeSingle.mockResolvedValue({ data: { ...record, ...change } });
      expect(await (await submit()).json()).toEqual({ ok: true, emailSent: false });
      expect(mock.account).not.toHaveBeenCalled();
      expect(mock.send).not.toHaveBeenCalled();
    },
  );
  it("確認前のメールには送らず、送信設定が無い場合も承認と再検証は完了する", async () => {
    mock.account.mockResolvedValueOnce({ data: { user: { ...user, email_confirmed_at: null } } });
    expect(await (await submit()).json()).toEqual({ ok: true, emailSent: false });
    vi.stubEnv("RESEND_API_KEY", "");
    expect(await (await submit()).json()).toEqual({ ok: true, emailSent: false });
    expect(mock.revalidate).toHaveBeenCalledTimes(2);
    expect(mock.send).not.toHaveBeenCalled();
  });
  it("メール例外は承認エラーにしない", async () => {
    mock.send.mockRejectedValueOnce(new Error("transport"));
    expect(await (await submit()).json()).toEqual({ ok: true, emailSent: false });
  });
  it("運営画面からは申請IDだけを渡し、通知失敗と承認結果不明を区別する", async () => {
    mock.fetch
      .mockResolvedValueOnce(Response.json({ ok: true, emailSent: false }))
      .mockRejectedValueOnce(new Error("offline"));
    expect(await approvePendingRequest(requestId)).toBe("approved");
    expect(mock.fetch).toHaveBeenCalledWith(
      "/api/emails/approve",
      expect.objectContaining({
        headers: { Authorization: "Bearer session", "Content-Type": "application/json" },
        body: JSON.stringify({ requestId }),
      }),
    );
    expect(await approvePendingRequest(requestId)).toBe("unknown");
  });
  it("未処理の申請のみ却下し、更新0件を成功としない", async () => {
    mock.maybeSingle
      .mockResolvedValueOnce({ data: null })
      .mockResolvedValueOnce({ data: { id: requestId } });
    expect(await rejectPendingRequest(requestId)).toBe(false);
    expect(mock.update).toHaveBeenCalledWith({ status: "rejected" });
    expect(mock.eq.mock.calls).toEqual([
      ["id", requestId],
      ["status", "pending"],
    ]);
    expect(await rejectPendingRequest(requestId)).toBe(true);
  });
});
