import { CLAIM_RETURN_KEY } from "@/lib/claims/returnUrl";
import { SITE_URL } from "@/lib/site-url";

const OPERATIONS_EMAIL_WHITELIST = "ibeckzoom@gmail.com";
export const UNIVERSITY_DOMAIN_ERROR = "大学発行のメールアドレス（.ac.jpなど）を入力してください";

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isAllowedUniversityDomainFromEmail(email: string): boolean {
  const normalized = normalizeEmail(email);
  if (normalized === OPERATIONS_EMAIL_WHITELIST) return true;
  if (!/^[^\s@]+@[^\s@]+$/.test(normalized)) return false;
  const domain = normalized.split("@")[1];
  return (
    domain.endsWith(".ac.jp") ||
    domain.endsWith(".waseda.jp") ||
    domain === "keio.jp" ||
    domain.endsWith(".keio.jp")
  );
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function organizationFromSearch(search: string): string | null {
  const values = new URLSearchParams(search).getAll("organization");
  return values.length === 1 && uuid.test(values[0]) ? values[0] : null;
}

type CallbackPath = "/login/reset" | "/login/confirm";
export function studentPath(path: "/login" | "/signup" | CallbackPath, org: string | null) {
  return org && uuid.test(org) ? `${path}?organization=${org}` : path;
}

// メールの遷移先に外部URLや非公開の申請トークンを含めない。
export function studentCallbackUrl(path: CallbackPath, org: string | null) {
  return SITE_URL + studentPath(path, org);
}

export function claimReturnPath(consume = false): string | null {
  try {
    const path = sessionStorage.getItem(CLAIM_RETURN_KEY);
    if (consume && path) sessionStorage.removeItem(CLAIM_RETURN_KEY);
    return path?.startsWith("/claim/") && uuid.test(path.slice("/claim/".length)) ? path : null;
  } catch {
    return null;
  }
}

export function studentDestination(org: string | null, consumeClaim = false): string {
  return claimReturnPath(consumeClaim) ??
    (org && uuid.test(org) ? `/organizations/${org}` : "/mypage");
}
