import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getHome, summarize, upcoming, type Thread } from "./home";

function thread(id: string, chat: boolean | null): Thread {
  return { id, organization_id: "a", organizations: { name: "架空の会" }, current_step: null, is_chat_only: chat };
}

// Exercise the same filters and membership joins used by the page, without a network.
type Row = Record<string, unknown>;
function fixture(overrides: Record<string, Row[]> = {}, broken: string[] = []) {
  const tables: Record<string, Row[]> = {
    profiles: [{ id: "me", display_name: "  表示名 ", full_name: "姓名", role: "user" }],
    users: [{ id: "me", name: "以前の氏名" }],
    organization_members: [
      { id: "m1", user_id: "me", role: "owner", organization_id: "a" },
      { id: "m2", user_id: "me", role: "member", organization_id: "b" },
      { id: "m3", user_id: "other", role: "admin", organization_id: "a" },
    ],
    organizations: [{ id: "a", name: "承認済み", is_approved: true }, { id: "b", is_approved: false }],
    organization_admin_requests: [
      { user_id: "me", status: "pending" }, { user_id: "other", status: "pending" },
      { user_id: "me", status: "approved" },
    ],
    saved_events: [], saved_organizations: [], applications: [], application_messages: [],
    ...overrides,
  };
  const batches: number[] = [];
  const db = {
    from(table: string) {
      let rows = tables[table];
      let single = false;
      return {
        select() { return this; },
        order() { return this; },
        maybeSingle() { single = true; return this; },
        eq(key: string, value: unknown) { rows = rows.filter(r => r[key] === value); return this; },
        is(key: string, value: unknown) { return this.eq(key, value); },
        in(key: string, values: unknown[]) {
          if (table === "application_messages") batches.push(values.length);
          rows = rows.filter(r => values.includes(r[key]));
          return this;
        },
        then(resolve: (result: unknown) => void) {
          resolve(broken.includes(table)
            ? { data: null, error: { message: "取得失敗" }, count: null }
            : { data: single ? rows[0] ?? null : rows, count: rows.length, error: null });
        },
      };
    },
  } as unknown as SupabaseClient;
  return { db, batches };
}

describe("マイページの集計", () => {
  it("チャットのみのスレッドも未読に含め、従来の区分なしの応募も残す", () => {
    const result = summarize(
      [thread("chat", true), thread("entry", false), thread("old", null)],
      ["chat", "chat", "old", "unrelated"].map(application_id => ({ application_id })),
    );
    expect(result.entries.map(t => t.id)).toEqual(["entry", "old"]);
    expect(result.inbox.map(t => [t.id, t.unread])).toEqual([["chat", 2], ["old", 1]]);
    expect(result.unreadCount).toBe(3);
  });

  it("保存イベントのうち開始時刻以降の直近3件を日時順に返す", () => {
    const row = (n: number) => ({ id: String(n), title: "見学会", event_date: new Date(n).toISOString() });
    const events = upcoming([{ events: row(4) }, { events: [row(3)] }, { events: null },
      { events: row(0) }, { events: row(1) }, { events: row(2) }, { events: [] }], 1);
    expect(events.map(e => e.id)).toEqual(["1", "2", "3"]);
  });

  it("本人の承認済みの所属と申請だけを返し、団体代表に運営権限を付けない", async () => {
    const { db, batches } = fixture();
    const result = await getHome(db, "me");
    expect(result.clubs?.map(m => [m.membershipId, m.organizationId, m.role])).toEqual([["m1", "a", "owner"]]);
    expect(result.pending).toBe(1);
    expect(result.profile).toMatchObject({ name: "表示名", admin: false });
    expect(result.account).toBe("以前の氏名");
    expect(result.incomplete).toBe(false);
    expect(result.activity?.unreadCount).toBe(0);
    expect(batches).toEqual([]);
  });

  it("表示名が空なら氏名を使い、団体未所属の運営管理者を判定する", async () => {
    const { db } = fixture({ profiles: [{ id: "me", display_name: " ", full_name: " 招待者 ", role: "admin" }], organization_members: [] });
    const result = await getHome(db, "me");
    expect(result.profile).toMatchObject({ name: "招待者", admin: true });
    expect(result.clubs).toEqual([]);
  });

  it("61件の応募を分割して本人宛の未読のみ集計する", async () => {
    const { db, batches } = fixture({
      applications: Array.from({ length: 61 }, (_, i) => ({ ...thread(String(i), false), user_id: "me" })),
      application_messages: [
        { application_id: "0", is_from_club: true, read_at: null },
        { application_id: "60", is_from_club: true, read_at: null },
        { application_id: "60", is_from_club: false, read_at: null },
        { application_id: "0", is_from_club: true, read_at: "2026-01-01" },
      ],
    });
    const result = await getHome(db, "me");
    expect(result.activity?.unreadCount).toBe(2);
    expect(batches).toEqual([60, 1]);
  });

  it("未読取得に失敗しても応募一覧を残し、未読ゼロとは区別する", async () => {
    const { db } = fixture({ applications: [{ ...thread("a", false), user_id: "me" }] }, ["application_messages"]);
    const result = await getHome(db, "me");
    expect(result.activity?.entries).toHaveLength(1);
    expect(result.activity?.unreadCount).toBeNull();
    expect(result.incomplete).toBe(true);
  });

  it("一部の読み込み失敗時は取得済みの区画と件数を維持する", async () => {
    const { db } = fixture({}, ["profiles", "organization_members", "saved_events", "applications"]);
    const result = await getHome(db, "me");
    expect(result).toMatchObject({ profile: null, clubs: null, events: null, activity: null, saved: 0, pending: 1, incomplete: true });
  });
});
