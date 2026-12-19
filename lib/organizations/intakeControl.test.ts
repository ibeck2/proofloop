import type { SupabaseClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import { fetchIntakeView, setIntakeOpen } from "./intakeControl";

function fixture(
  checked: boolean,
  accepting: boolean | null,
  claim = "claimed",
) {
  const single = vi.fn(async () => ({
    data: { applications_open: checked, claim_status: claim },
    error: null,
  }));
  const eq = vi.fn(() => ({ single }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));
  const rpc = vi.fn(async () => ({ data: accepting, error: null }));
  return { client: { from, rpc } as unknown as SupabaseClient, eq, rpc };
}

it("uses the same club for the saved preference and actual intake status", async () => {
  const { client, eq, rpc } = fixture(false, false);
  expect(await fetchIntakeView(client, "club-a", true)).toMatchObject({
    status: "受付停止中",
    next: true,
  });
  expect(eq).toHaveBeenCalledWith("id", "club-a");
  expect(rpc).toHaveBeenCalledWith("club_accepts_applications", {
    p_org: "club-a",
  });
});

it("shows a stop action only to the owner and never labels a suspended intake as open", async () => {
  const { client } = fixture(true, true);
  expect(await fetchIntakeView(client, "club-a", true)).toMatchObject({
    status: "受付中",
    next: false,
  });
  expect((await fetchIntakeView(client, "club-a", false)).next).toBeNull();
  expect(
    await fetchIntakeView(fixture(true, false).client, "club-a", true),
  ).toMatchObject({ status: "受付保留中", next: false });
  for (const claim of ["frozen", "unclaimed"]) {
    expect(
      await fetchIntakeView(fixture(true, false, claim).client, "club-a", true),
    ).toMatchObject({ status: "受付停止中", next: null });
  }
});

it("cannot toggle from missing or contradictory reads", async () => {
  for (const accepting of [true, null]) {
    await expect(
      fetchIntakeView(fixture(false, accepting).client, "club-a", true),
    ).rejects.toThrow("確認できません");
  }
});

it("writes via the owner-only RPC and validates its acknowledgement", async () => {
  for (const open of [true, false]) {
    const rpc = vi.fn(async () => ({
      data: { ok: true, applications_open: open },
      error: null,
    }));
    const client = { rpc } as unknown as SupabaseClient;
    expect(await setIntakeOpen(client, "club-b", open)).toBeNull();
    expect(rpc).toHaveBeenCalledWith("set_club_applications_open", {
      p_org: "club-b",
      p_open: open,
    });
    expect(await setIntakeOpen(client, "club-b", !open)).toContain(
      "確認できません",
    );
  }
});

it.each(["forbidden", "unavailable", "invalid"])(
  "handles %s without automatic retries",
  async (error) => {
    const rpc = vi.fn(async () => ({
      data: { ok: false, error },
      error: null,
    }));
    const client = { rpc } as unknown as SupabaseClient;
    expect(await setIntakeOpen(client, "club-b", true)).toBeTruthy();
    expect(rpc).toHaveBeenCalledTimes(1);
  },
);
