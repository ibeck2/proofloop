import type { OrganizationClaimStatus } from "@/lib/claims/types";

export type EntryAvailability = "available" | "unclaimed" | "frozen" | "checking" | "closed";

// 掲載状態と応募の受付状態は別。公開用キャッシュだけでは応募可としない。
export function resolveEntryAvailability(
  claimStatus: OrganizationClaimStatus | null,
  accepts?: boolean
): EntryAvailability {
  if (claimStatus === "frozen") return "frozen";
  if (claimStatus !== "claimed") return "unclaimed";
  if (accepts === undefined) return "checking";
  return accepts === true ? "available" : "closed";
}
