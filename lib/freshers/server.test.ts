import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/freshers/route";
import { housingNames, kPauseEnd, listFor, schools, type Housing, type School } from "./plan";

const { send, rpc } = vi.hoisted(() => ({ send: vi.fn(), rpc: vi.fn() }));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send };
  },
}));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ rpc }) }));
vi.mock("@/lib/site-url", () => ({ SITE_URL: "https://proofloop.jp" }));

const origin = "https://proofloop.jp";
const entry = {
  action: "request",
  email: "  Student@example.org ",
  school: "waseda",
  housing: "solo",
  consent: true,
  website: "",
};
const token = "a".repeat(64);
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
function submit(input: unknown, headers: Record<string, string> = {}) {
  return POST(
    new Request(origin + "/api/freshers", {
      method: "POST",
      headers: { "Content-Type": "application/json", origin, ...headers },
      body: typeof input === "string" ? input : JSON.stringify(input),
    }),
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-19T12:00:00+09:00"));
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.invalid");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-only-service");
  vi.stubEnv("RESEND_API_KEY", "test-only-provider");
  vi.stubEnv("FRESHERS_ENABLED", "true");
  vi.stubEnv("VERCEL", "1");
  rpc.mockResolvedValue({ data: "ready", error: null });
  send.mockResolvedValue({ data: { id: "message-1" }, error: null });
});

afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});

describe("新入生の先行登録", () => {
  it("本人にだけ確認案内を送り、別々のリンクはダイジェストのみをDBに渡す", async () => {
    const r = await submit(entry, { "x-vercel-forwarded-for": "192.0.2.1" });
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ ok: true });
    expect(send).toHaveBeenCalledTimes(1);
    const mail = send.mock.calls[0][0];
    expect(mail.to).toBe("student@example.org");
    expect(mail.text).toContain(origin + "/freshers?school=waseda&housing=solo");
    expect(mail.text).toContain(origin + "/signup");
    expect(mail.text).not.toContain(mail.to);
    const confirm = mail.text.match(/\/freshers\/verify#confirm=([a-f0-9]{64})\n/)[1];
    const remove = mail.text.match(/\/freshers\/verify#remove=([a-f0-9]{64})\n/)[1];
    expect(confirm).not.toBe(remove);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("freshers_request", {
      p_email: mail.to,
      p_school: "waseda",
      p_housing: "solo",
      p_confirm_digest: sha(confirm),
      p_remove_digest: sha(remove),
      p_source: expect.stringMatching(/^[a-f0-9]{64}$/),
      p_recipient: expect.stringMatching(/^[a-f0-9]{64}$/),
    });
  });

  it.each([
    ["waseda", "solo"],
    ["keio", "home"],
    ["other", "undecided"],
  ] as const)(
    "案内に選択した学校・住まい別の全項目と絶対リンクを載せる %s %s",
    async (s: School, h: Housing) => {
      const r = await submit({ ...entry, school: s, housing: h });
      expect(r.status).toBe(200);
      const text = send.mock.calls[0][0].text as string;
      expect(text).toContain(schools[s] + "　・　" + housingNames[h]);
      const steps = listFor(s, h, Date.now());
      expect(text.match(/^\d+\. /gm)).toHaveLength(steps.length);
      steps.forEach((step, i) => {
        expect(text).toContain(i + 1 + ". " + step.title);
        if (step.link) expect(text).toContain(new URL(step.link, origin).href);
        if (step.source) expect(text).toContain(step.source);
      });
      expect(text).not.toMatch(/^\//m);
      expect(text).not.toContain("student@example.org");
      expect(text).toContain("転送はお控えください");
      expect(text).toContain("確認・削除用のリンクは他の人に共有しない");
    },
  );

  it("慶應生協の受付休止が終了したら該当する案内をメールから外す", async () => {
    vi.setSystemTime(kPauseEnd);
    await submit({ ...entry, school: "keio", housing: "solo" });
    const text = send.mock.calls[0][0].text;
    expect(text).not.toContain("生協加入");
    expect(text).not.toContain("慶應生協｜年末年始のお知らせ");
    expect(text).toContain(origin + "/guide/living-alone#checklist");
    expect(text).toContain(origin + "/freshers?school=keio&housing=solo");
  });

  it.each([
    { email: "invalid" },
    { school: "unknown" },
    { housing: "other" },
    { consent: false },
    { website: "spam" },
    { action: "abort", token },
    { action: "confirm" },
    { email: "bad@example.org\r\nBCC:bad@example.org" },
    { url: "https://example.com" },
  ])("入力を限定する %o", async (fields) => {
    expect((await submit({ ...entry, ...fields })).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("異なる送信元、JSON以外、過大な入力を拒否する", async () => {
    expect((await submit(entry, { origin: "https://example.org" })).status).toBe(403);
    expect((await submit(entry, { "Content-Type": "text/plain" })).status).toBe(415);
    expect((await submit(" ".repeat(5000) + JSON.stringify(entry))).status).toBe(400);
    expect((await submit("{")).status).toBe(400);
    expect(send).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    "FRESHERS_ENABLED",
    "SUPABASE_SERVICE_ROLE_KEY",
    "RESEND_API_KEY",
    "NEXT_PUBLIC_SUPABASE_URL",
  ])("%s が空なら新規送信しない", async (key) => {
    vi.stubEnv(key, "");
    expect((await submit(entry)).status).toBe(503);
    expect(send).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("2027年6月1日午前0時以降は新規受付を終了し、削除は受け付ける", async () => {
    vi.setSystemTime(new Date("2027-06-01T00:00:00+09:00"));
    expect((await submit(entry)).status).toBe(410);
    expect(rpc).not.toHaveBeenCalled();
    vi.stubEnv("FRESHERS_ENABLED", "");
    vi.stubEnv("RESEND_API_KEY", "");
    rpc.mockResolvedValueOnce({ data: { ok: true } });
    const r = await submit({ action: "remove", token });
    expect(rpc).toHaveBeenCalledWith("freshers_apply", { p_action: "remove", p_digest: sha(token) });
    expect(await r.json()).toEqual({ ok: true });
    expect(send).not.toHaveBeenCalled();
  });

  it("確認後は学校・住居のみ返し、案内を追加送信しない", async () => {
    vi.stubEnv("FRESHERS_ENABLED", "false");
    rpc.mockResolvedValueOnce({
      data: { ok: true, email: entry.email, school: "keio", housing: "undecided" },
    });
    const r = await submit({ action: "confirm", token });
    expect(rpc).toHaveBeenCalledWith("freshers_apply", { p_action: "confirm", p_digest: sha(token) });
    expect(await r.json()).toEqual({ ok: true, school: "keio", housing: "undecided" });
    expect(send).not.toHaveBeenCalled();
  });

  it("上限・期限切れ・重複時には送信しない", async () => {
    rpc
      .mockResolvedValueOnce({ data: "limited" })
      .mockResolvedValueOnce({ data: "closed" })
      .mockResolvedValueOnce({ data: { ok: false } });
    expect((await submit(entry)).status).toBe(429);
    expect((await submit(entry)).status).toBe(410);
    expect((await submit({ action: "confirm", token })).status).toBe(410);
    expect((await submit({ action: "remove", token: "bad" })).status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it("DB障害時は配信せず、アドレスやエラー詳細を出さない", async () => {
    rpc.mockResolvedValueOnce({ error: { message: entry.email } });
    const r = await submit(entry);
    expect(r.status).toBe(503);
    expect(await r.text()).not.toContain("example.org");
    expect(send).not.toHaveBeenCalled();
  });

  it("送信失敗時は対象の未確認分だけを取り消し、成功扱いしない", async () => {
    send.mockRejectedValueOnce(new Error(entry.email));
    const r = await submit(entry);
    expect(r.status).toBe(502);
    expect(await r.text()).not.toContain("example.org");
    expect(rpc).toHaveBeenLastCalledWith("freshers_apply", {
      p_action: "abort",
      p_digest: rpc.mock.calls[0][1].p_confirm_digest,
    });
  });
});
