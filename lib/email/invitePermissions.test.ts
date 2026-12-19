import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/emails/invite/route";

const { send } = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send };
  },
}));

const email = "club_new@example.invalid";
let role: "owner" | "admin";
let missingColumns: boolean;
const invitations: unknown[] = [];
const queries: string[] = [];

beforeEach(() => {
  role = "admin";
  missingColumns = false;
  invitations.length = 0;
  queries.length = 0;
  send.mockReset().mockResolvedValue({ data: { id: "sent" }, error: null });
  vi.stubEnv("RESEND_API_KEY", "test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.invalid");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test");
  vi.stubGlobal("fetch", async (url: string, options: RequestInit) => {
    const { pathname, searchParams } = new URL(url);
    queries.push(pathname);
    switch (pathname) {
      case "/auth/v1/user":
        return Response.json({ id: "sender", email: "sender@example.invalid" });
      case "/rest/v1/organization_members":
        return Response.json([{ role }]);
      case "/rest/v1/users":
        expect(searchParams.get("email")).toBe("ilike.club\\_new@example.invalid");
        return Response.json([{ id: "invitee" }]);
      case "/rest/v1/organizations":
        return Response.json([{ name: "サンプル" }]);
      case "/rest/v1/profiles":
        return Response.json([{ display_name: "代表" }]);
      case "/rest/v1/organization_invitations":
        invitations.push(JSON.parse(String(options.body)));
        if (missingColumns) {
          return Response.json({ code: "PGRST204", message: "missing column" }, { status: 400 });
        }
        return Response.json({ token: "test" });
      default:
        throw new Error("Unexpected query " + pathname);
    }
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function invite(overrides = {}) {
  return POST(new Request("https://example.invalid/api/emails/invite", {
    method: "POST",
    headers: { authorization: "Bearer test", "content-type": "application/json" },
    body: JSON.stringify({ email, role: "admin", organization_id: "club", ...overrides }),
  }));
}

describe("団体の招待時に付与する応募者管理権限", () => {
  it.each([{ role: "owner" }, { can_manage_applications: true }])(
    "一般管理者は代表者や応募担当者を招待できない",
    async (target) => {
      expect((await invite(target)).status).toBe(403);
      expect(queries).not.toContain("/rest/v1/users");
      expect(invitations).toHaveLength(0);
      expect(send).not.toHaveBeenCalled();
    },
  );

  it("一般管理者の招待は応募者管理なしが初期値", async () => {
    expect((await invite()).status).toBe(200);
    expect(invitations[0]).toMatchObject({ role: "admin", can_manage_applications: false });
    expect(send).toHaveBeenCalledOnce();
  });

  it.each(["admin", "owner"])("代表者は応募情報を扱う %s を招待できる", async (target) => {
    role = "owner";
    expect((await invite({ role: target, can_manage_applications: target === "admin" })).status).toBe(200);
    expect(invitations[0]).toMatchObject({ role: target, can_manage_applications: true });
    expect(send).toHaveBeenCalledOnce();
  });

  it("権限列がない場合は権限を省略して再試行しない", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    missingColumns = true;
    expect((await invite()).status).toBe(500);
    expect(invitations).toHaveLength(1);
    expect(send).not.toHaveBeenCalled();
  });
});
