import { closing, isHousing, isSchool } from "@/lib/freshers/plan";
import { SITE_URL } from "@/lib/site-url";
import Freshers from "./Freshers";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "合格したら、何から始める？ 2027年春の入学準備 | ProofLoop",
  description:
    "早稲田・慶應の合格者へ。大学と住まいを選ぶと入学手続き、PC選び、サークル探しの順番がわかります。大学メールは不要です。",
  alternates: { canonical: SITE_URL + "/freshers" },
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { school, housing } = await searchParams;
  const now = Date.now();
  const enabled =
    process.env.FRESHERS_ENABLED === "true" &&
    now < closing &&
    !!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() &&
    !!process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
    !!process.env.RESEND_API_KEY?.trim();
  return (
    <Freshers
      initialSchool={isSchool(school) ? school : "waseda"}
      initialHousing={isHousing(housing) ? housing : "undecided"}
      now={now}
      enabled={enabled}
    />
  );
}
