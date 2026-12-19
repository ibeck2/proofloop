import { afterEach, describe, expect, it, vi } from "vitest";
import { createStudentProfile, initialStudentProfile } from "./studentProfile";
import { CLAIM_RETURN_KEY } from "@/lib/claims/returnUrl";
import { SITE_URL } from "@/lib/site-url";
import {
  isAllowedUniversityDomainFromEmail, organizationFromSearch, studentCallbackUrl,
  studentDestination, studentPath, UNIVERSITY_DOMAIN_ERROR,
} from "./student";
import {
  changeStudentPassword, openRecovery, requestStudentMail, RESET_EXPIRED, resetAuth,
} from "./studentMail";

const org = "12345678-1234-1234-1234-123456789012";
const claim = "/claim/12345678-0123-4345-9456-123456789012";
function memoryStorage() {
  const memory = new Map<string,string>();
  return {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => memory.set(key, value),
    removeItem: (key: string) => memory.delete(key),
    memory,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("大学メールと復帰先", () => {
  it.each([" s@u.AC.JP ", "s@a.waseda.jp", "s@keio.jp", "s@a.keio.jp", "ibeckzoom@gmail.com"])("%s を従来どおり許可", email => {
    expect(isAllowedUniversityDomainFromEmail(email)).toBe(true);
  });
  it.each(["s@example.org", "s@notkeio.jp", "s@u.ac.jp.example.org", "s@a.ac.jp@b.com", "@u.ac.jp", "s@waseda.jp"])("%s を拒否", email => {
    expect(isAllowedUniversityDomainFromEmail(email)).toBe(false);
  });
  it("団体IDを新規登録・認証メールにも引き継ぐ", () => {
    const id = organizationFromSearch(`?organization=${org}&next=https://example.org`);
    expect(studentPath("/signup", id)).toBe(`/signup?organization=${org}`);
    expect(studentCallbackUrl("/login/confirm", id)).toBe(`${SITE_URL}/login/confirm?organization=${org}`);
    expect(studentDestination(id)).toBe(`/organizations/${org}`);
  });
  it("claim はメールのURLに入れずログイン成功時にだけ消費する", () => {
    const storage = memoryStorage();
    vi.stubGlobal("sessionStorage", storage);
    storage.setItem(CLAIM_RETURN_KEY, claim);
    expect(studentCallbackUrl("/login/reset", org)).not.toContain(claim);
    expect(studentDestination(org)).toBe(claim);
    expect(studentDestination(org, true)).toBe(claim);
    expect(studentDestination(org, true)).toBe(`/organizations/${org}`);
  });
  it.each(["https://example.org", "//example.org", "javascript:void(0)", claim + "?a", claim + "/../", org + "/more"])(
    "指定外の復帰先 %s は採用しない", raw => {
      const storage = memoryStorage();
      vi.stubGlobal("sessionStorage", storage);
      storage.setItem(CLAIM_RETURN_KEY, raw);
      expect(organizationFromSearch(`?organization=${encodeURIComponent(raw)}`)).toBeNull();
      expect(studentDestination(raw, true)).toBe("/mypage");
      expect(studentPath("/login", raw)).toBe("/login");
    },
  );
  it("重複した organization は無効", () => {
    expect(organizationFromSearch(`?organization=${org}&organization=${org}`)).toBeNull();
  });
});

describe("再送・再設定", () => {
  it("大学以外には送らず、認証メールには signup を指定する", async () => {
    const auth = { resend: vi.fn().mockResolvedValue({ error: null }), resetPasswordForEmail: vi.fn() };
    expect(await requestStudentMail("reset", "x@example.org", org, auth)).toBe(UNIVERSITY_DOMAIN_ERROR);
    expect(auth.resetPasswordForEmail).not.toHaveBeenCalled();
    expect(await requestStudentMail("confirm", " S@Uni.AC.JP ", org, auth)).toBeNull();
    expect(auth.resend).toHaveBeenCalledWith({
      type: "signup", email: "s@uni.ac.jp",
      options: { emailRedirectTo: `${SITE_URL}/login/confirm?organization=${org}` },
    });
  });
  it("未登録でも同じ応答とし、送信制限時は時間をおくよう案内する", async () => {
    const auth = {
      resend: vi.fn().mockResolvedValueOnce({ error: { code: "user_not_found" } }).mockResolvedValueOnce({ error: { status: 429 } }),
      resetPasswordForEmail: vi.fn(),
    };
    expect(await requestStudentMail("confirm", "a@u.ac.jp", null, auth)).toBeNull();
    expect(await requestStudentMail("confirm", "a@u.ac.jp", null, auth)).toContain("上限");
  });
  it("空・期限切れ・未認証・対象外のメールからは変更画面を開かない", async () => {
    const auth = { exchangeCodeForSession: vi.fn()
      .mockResolvedValueOnce({ data: { session: null }, error: { code: "expired" } })
      .mockResolvedValueOnce({ data: { session: { user: { id: "x", email: "s@u.ac.jp" } } } })
      .mockResolvedValueOnce({ data: { session: { user: { id: "x", email: "s@example.org", email_confirmed_at: "ok" } } } }),
    };
    for (const code of ["", "expired", "unverified", "external"]) expect(await openRecovery(code, auth)).toBeNull();
    expect(auth.exchangeCodeForSession).toHaveBeenCalledTimes(3);
  });
  it("短い・不一致・別ユーザーのセッションでは更新しない", async () => {
    const auth = {
      getSession: vi.fn().mockResolvedValue({ data: { session: { user: { id: "b" } } } }),
      updateUser: vi.fn(), signOut: vi.fn(),
    };
    expect(await changeStudentPassword("a", "short", "short", auth)).toContain("8文字");
    expect(await changeStudentPassword("a", "abcdefgh", "abcdefgh1", auth)).toContain("一致");
    expect(await changeStudentPassword("a", "abcdefgh", "abcdefgh", auth)).toBe(RESET_EXPIRED);
    expect(auth.updateUser).not.toHaveBeenCalled();
  });
  it("実SDKと模擬通信で、PKCE送信・コード交換・変更・ローカルログアウトを確認する", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://auth.invalid");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "mock-key");
    const local = memoryStorage();
    vi.stubGlobal("localStorage", local);
    const user = { id: "local-student", email: "a@u.ac.jp", email_confirmed_at: "2026-09-01" };
    const calls: { path: string; method: string; body: Record<string, string> }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (input: string, options: RequestInit) => {
      const url = new URL(input);
      const body = JSON.parse(String(options.body ?? "{}"));
      calls.push({ path: url.pathname + url.search, method: options.method ?? "", body });
      if (url.pathname === "/auth/v1/token") {
        return Response.json({ access_token: "mock-access", refresh_token: "mock-refresh", token_type: "bearer", expires_in: 3600, user });
      }
      if (url.pathname === "/auth/v1/user") return Response.json(user);
      return Response.json({});
    }));
    const auth = resetAuth();
    expect(await requestStudentMail("reset", user.email, org, auth)).toBeNull();
    expect(local.memory.size).toBe(1);
    expect(calls[0].body.code_challenge).toBeTruthy();
    expect(new URL(calls[0].path, "https://auth.invalid").searchParams.get("redirect_to"))
      .toBe(`${SITE_URL}/login/reset?organization=${org}`);
    expect(await openRecovery("one-time", auth)).toBe(user.id);
    expect(calls[1].body.code_verifier).toBeTruthy();
    expect(local.memory.size).toBe(0);
    expect(await changeStudentPassword(user.id, "abcdefgh", "abcdefgh", auth)).toBeNull();
    expect(calls.find(c => c.method === "PUT")?.body.password).toBe("abcdefgh");
    expect(calls.at(-1)?.path).toContain("/logout?scope=local");
    expect((await auth.getSession()).data.session).toBeNull();
  });
});

describe("認証後の初回プロフィール", () => {
  const user = {
    id: "student", email: "a@u.ac.jp", email_confirmed_at: "2026-11-01T00:00:00Z",
    user_metadata: {
      full_name: "大学 花子", university: "早稲田大学", faculty: "商学部",
      admission_year: "2026", graduation_year: "2030", contact_email: "contact@example.org",
      id: "override", role: "admin", email: "override@example.org",
    },
  };
  it("未認証、大学外メール、登録項目の不足は初期化しない", () => {
    expect(initialStudentProfile({ ...user, email_confirmed_at: undefined })).toBeNull();
    expect(initialStudentProfile({ ...user, email: "personal@example.org" })).toBeNull();
    expect(initialStudentProfile({ ...user, user_metadata: { full_name: "田中" } })).toBeNull();
  });
  it("認証されたID・メールと許可した入力項目だけを使う", () => {
    const data = initialStudentProfile(user);
    expect(data?.full).toMatchObject({ id: "student", email: "a@u.ac.jp", university: "早稲田大学", graduation_year: "2030" });
    expect(data?.full).not.toHaveProperty("role");
  });
  it("既存行は上書きせず、追加列がない場合は基本列だけに切り替える", async () => {
    const upsert = vi.fn().mockResolvedValueOnce({ error: { code: "PGRST204" } }).mockResolvedValueOnce({ error: null });
    const from = vi.fn().mockReturnValue({ upsert });
    expect(await createStudentProfile({ from }, user)).toBe(true);
    expect(upsert).toHaveBeenCalledTimes(2);
    for (const [, options] of upsert.mock.calls) expect(options).toEqual({ onConflict: "id", ignoreDuplicates: true });
    expect(upsert.mock.calls[1][0]).not.toHaveProperty("graduation_year");
  });
  it("権限不足時は別形式で再試行しない", async () => {
    const upsert = vi.fn().mockResolvedValue({ error: { code: "42501" } });
    const from = vi.fn().mockReturnValue({ upsert });
    expect(await createStudentProfile({ from }, user)).toBe(false);
    expect(upsert).toHaveBeenCalledTimes(1);
  });
});
