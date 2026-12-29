import type { GrantLevel, PermissionFlags } from "./types";

// v87 の承認処理に合わせ、限定承認は一般部員として追加する。
export function resolvePermissions(level: GrantLevel): PermissionFlags {
  const full = level === "full";
  return {
    can_edit_profile: full,
    can_manage_posts: full,
    can_manage_finance: full,
    can_manage_members: full,
    can_manage_applications: full,
  };
}
