import { describe, it, expect } from "vitest";
import { resolvePermissions } from "./permissions";

describe("resolvePermissions", () => {
  it("full はすべて許可", () => {
    expect(resolvePermissions("full")).toEqual({
      can_edit_profile: true,
      can_manage_posts: true,
      can_manage_finance: true,
      can_manage_members: true,
      can_manage_applications: true,
    });
  });

  it("limited は一般部員と同じ権限", () => {
    expect(resolvePermissions("limited")).toEqual({
      can_edit_profile: false,
      can_manage_posts: false,
      can_manage_finance: false,
      can_manage_members: false,
      can_manage_applications: false,
    });
  });

  it("limited の会計には別途付与が必要", () => {
    expect(resolvePermissions("limited").can_manage_finance).toBe(false);
  });
});
