import type { GrantLevel, PermissionFlags } from "./types";

/**
 * 036・076 の承認処理と同じ権限。limited で有効なフラグは会計のみ。
 * 学生向けの掲載・投稿、招待、応募者情報へのアクセスは full 承認後に許可する。
 */
export function resolvePermissions(level: GrantLevel): PermissionFlags {
  const full = level === "full";
  return {
    can_edit_profile: full,
    can_manage_posts: full,
    can_manage_finance: true,
    can_manage_members: full,
    can_manage_applications: full,
  };
}
