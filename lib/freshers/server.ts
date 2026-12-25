import { createHash, createHmac, randomBytes } from "node:crypto";
import { isIP } from "node:net";
import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";
import { z } from "zod";
import { RESEND_FROM } from "@/lib/email/resendFrom";
import { SITE_URL } from "@/lib/site-url";
import { closing, housingNames, listFor, schools, type Housing, type School } from "./plan";

const school = z.enum(["waseda", "keio", "other"]);
const housing = z.enum(["home", "solo", "undecided"]);
const token = z.string().regex(/^[0-9a-f]{64}$/);
const incoming = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("request"),
      email: z.string().trim().max(254).email().toLowerCase(),
      school,
      housing,
      consent: z.literal(true),
      website: z.literal("").optional(),
    })
    .strict(),
  z.object({ action: z.literal("confirm"), token }).strict(),
  z.object({ action: z.literal("remove"), token }).strict(),
]);
const applied = z.object({ ok: z.literal(true), school, housing });
const maxBytes = 4096;
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const response = (body: object, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
const fail = (status: number, error: string) => response({ ok: false, error }, status);
const unavailable = () => fail(503, "現在手続きを完了できません。時間をおいてもう一度お試しください。");
const closed = () => fail(410, "2027年度の先行登録は終了しました。");

async function parseBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let body = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return null;
      }
      body += decoder.decode(value, { stream: true });
    }
    return JSON.parse(body + decoder.decode()) as unknown;
  } catch {
    return null;
  }
}

function mailText(
  base: string,
  confirm: string,
  remove: string,
  chosenSchool: School,
  chosenHousing: Housing,
) {
  const checklist = listFor(chosenSchool, chosenHousing, Date.now()).map((step, index) => {
    const heading = index + 1 + ". " + step.title;
    if (!step.link) return heading;
    return [heading, step.source ?? "参考ページ", new URL(step.link, base).href].join("\n");
  });
  return [
    "ProofLoop の入学準備リストをお申し込みいただき、ありがとうございます。",
    "このメールにはご本人専用の確認・削除リンクがあります。転送はお控えください。",
    "心当たりのない場合は、確認せず破棄してください。",
    "",
    "次のリンクを開き、確認ボタンを押すと先行登録が完了します。確認後の画面で、ご自身のカレンダーに確認日を追加できます。",
    "確認期限は24時間後、または2027年5月31日（日本時間）の終了時のうち早い方です。",
    base + "/freshers/verify#confirm=" + confirm,
    "",
    "入学準備リスト　｜　" + schools[chosenSchool] + "　・　" + housingNames[chosenHousing],
    "入学手続きの日程や必要な教材は、所属学部・入試方式に対応する大学の最新の案内を優先してください。",
    "",
    checklist.join("\n\n"),
    "先行登録だけでは在学生向けの機能は利用できません。",
    "",
    "同じ条件でリストをもう一度見る（登録操作は行われません）",
    base + "/freshers?school=" + chosenSchool + "&housing=" + chosenHousing,
    "",
    "確認前の申込は期限を過ぎると失効します。",
    "このメールアドレスの先行登録を削除する場合は、以下のリンクを開いて削除を確定してください。",
    base + "/freshers/verify#remove=" + remove,
    "確認・削除用のリンクは他の人に共有しないでください。",
    "",
    "ProofLoop　株式会社iBECK",
    base + "/privacy",
  ].join("\n");
}

export async function handleFresherRegistration(request: Request): Promise<Response> {
  try {
    const site = new URL(SITE_URL);
    if (site.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(site.hostname))
      return unavailable();
    if (request.headers.get("origin") !== site.origin) {
      return fail(403, "公式ページからお手続きください。");
    }
    if (
      request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json"
    ) {
      return fail(415, "入力形式が正しくありません。");
    }
    const parsed = incoming.safeParse(await parseBody(request));
    if (!parsed.success) return fail(400, "入力内容または確認リンクをご確認ください。");
    const input = parsed.data;
    const dbURL = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    if (!dbURL || !serviceKey) return unavailable();
    const db = createClient(dbURL, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    if (input.action !== "request") {
      // メール停止時も既送信分の確認と削除が行える。閲覧(GET)による更新はしない。
      const { data, error } = await db.rpc("freshers_apply", {
        p_action: input.action,
        p_digest: digest(input.token),
      });
      if (error) return unavailable();
      if (data?.ok !== true) return fail(410, "このリンクは使用済みか、有効期限が切れています。");
      if (input.action === "remove") return response({ ok: true });
      const result = applied.safeParse(data);
      return result.success ? response(result.data) : unavailable();
    }

    if (Date.now() >= closing) return closed();
    const apiKey = process.env.RESEND_API_KEY?.trim();
    if (process.env.FRESHERS_ENABLED !== "true" || !apiKey) return unavailable();
    const confirm = randomBytes(32).toString("hex");
    const remove = randomBytes(32).toString("hex");
    // 信頼するのはVercelが設定するヘッダーだけ。不明な送信元は共通枠にまとめる。
    const forwarded = request.headers.get("x-vercel-forwarded-for")?.trim() || "";
    const ip = process.env.VERCEL === "1" && isIP(forwarded) ? forwarded : "shared";
    const pseudonym = (value: string) =>
      createHmac("sha256", serviceKey)
        .update("proofloop/freshers/2027/" + value)
        .digest("hex");
    const confirmationHash = digest(confirm);
    const { data, error } = await db.rpc("freshers_request", {
      p_email: input.email,
      p_school: input.school,
      p_housing: input.housing,
      p_confirm_digest: confirmationHash,
      p_remove_digest: digest(remove),
      p_source: pseudonym("ip/" + ip),
      p_recipient: pseudonym("mail/" + input.email),
    });
    if (error) return unavailable();
    if (data === "limited")
      return fail(
        429,
        "送信回数の上限に達しました。届いたメールをご確認のうえ、時間をおいてお試しください。",
      );
    if (data === "closed") return closed();
    if (data !== "ready") return unavailable();

    try {
      const sent = await new Resend(apiKey).emails.send({
        from: RESEND_FROM,
        to: input.email,
        subject: "【ProofLoop】入学準備リストの先行登録を確認してください",
        text: mailText(site.origin, confirm, remove, input.school, input.housing),
      });
      if (!sent.error && sent.data?.id) return response({ ok: true });
    } catch {
      // 配信先・リンク・事業者のエラー詳細を返さない。
    }
    await db.rpc("freshers_apply", { p_action: "abort", p_digest: confirmationHash });
    return fail(502, "確認メールを送信できませんでした。時間をおいてお試しください。");
  } catch {
    return unavailable();
  }
}
