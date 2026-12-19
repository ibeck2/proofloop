import type { AffiliateClickEvent } from "@/lib/analytics/affiliateClick";

export const JOB_TAGS = [
  "未経験OK", "高時給", "シフト自由", "週1〜OK", "リモート可",
  "スキルになる", "就活有利", "理系向け", "文系OK", "在宅可",
] as const;

type JobTag = (typeof JOB_TAGS)[number];
type JobType = "baito" | "intern";
export type JobFilters = { type: JobType | "all"; tags: JobTag[] };

// 勤務時間や目標金額そのものをURLに含めず、求人サービスの特徴に置き換える。
export function simulatorJobFilters(hours: number, targetIncome: number): JobFilters {
  const tags: JobTag[] = [];
  if (hours > 0 && hours <= 10) tags.push("週1〜OK");
  if (hours > 0 && hours <= 20) tags.push("シフト自由");
  if (targetIncome >= 80_000) tags.push("高時給");
  return { type: "baito", tags };
}

export function readJobFilters(params: Pick<URLSearchParams, "get" | "getAll">): JobFilters {
  const type = params.get("type");
  const requested = new Set(params.getAll("tags").flatMap((s) => s.split(",").map((t) => t.trim())));
  return {
    type: type === "baito" || type === "intern" ? type : "all",
    tags: JOB_TAGS.filter((tag) => requested.has(tag)),
  };
}

export function jobSearchHref({ type, tags }: JobFilters, query = ""): string {
  const params = new URLSearchParams(query);
  if (type === "all") params.delete("type");
  else params.set("type", type);
  if (tags.length === 0) params.delete("tags");
  else params.set("tags", tags.join(","));
  const search = params.toString();
  return `/guide/baito${search ? "?" + search : ""}#jobs`;
}

// 広告主の識別には固定の値だけを使う。自由入力のタイトルやURLはGA4へ渡さない。
const ADVERTISERS = new Map([
  ["アルバイトEX", "arubaito-ex"],
  ["シゴトin", "shigoto-in"],
  ["クラウドワークス", "crowdworks"],
]);

export function jobAffiliateClick(job: {
  title: string;
  type: JobType;
  is_affiliate: boolean;
  affiliate_url: string | null;
}): AffiliateClickEvent | null {
  if (!job.is_affiliate || !job.affiliate_url?.trim()) return null;
  return {
    page: "/guide/baito",
    advertiser: ADVERTISERS.get(job.title.trim()) ?? "other-job-service",
    position: job.type === "intern" ? "jobs-intern" : "jobs-baito",
  };
}

// 管理画面の入力チェックと公開側の表示判断で同じルールを使う。
// 独自の提携リンクでは既存の is_affiliate の指定を尊重する。
export function jobLinkSettings(input: string | null, isAffiliate: boolean) {
  const href = input?.trim() ?? "";
  if (!href) return { href: null, sponsored: false, error: null };
  const invalid = { href: null, sponsored: false, error: "リンク先は http または https のURLで入力してください。" };
  try {
    const url = new URL(href);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return invalid;
    const asp = ["valuecommerce.com", "a8.net"].some(domain =>
      url.hostname === domain || url.hostname.endsWith("." + domain)
    );
    return {
      href, sponsored: asp || isAffiliate,
      error: asp && !isAffiliate ? "提携先のリンクには「広告」を選んでください。" : null,
    };
  } catch {
    return invalid;
  }
}
