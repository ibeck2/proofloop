"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui";
import type { OrganizationClaimStatus } from "@/lib/claims/types";
import { isChatMessagingEnabled } from "@/lib/chat/chatMessagesEnabled";
import { notifyApplication } from "@/lib/email/notifyClient";
import { OPERATIONS_ORGANIZATION_ID } from "@/lib/organizations/directory";
import { resolveEntryAvailability } from "@/lib/organizations/entryAvailability";
import {
  findEntry,
  maxEntryLength,
  saveEntry,
  type Receipt,
} from "@/lib/organizations/studentEntry";
import { supabase } from "@/lib/supabase";
import type { ProfileForEntry } from "@/lib/types/application";

type Props = {
  orgId: string;
  name: string;
  claimStatus: OrganizationClaimStatus | null;
  userId: string | null | undefined;
  hasContacts: boolean;
  showContacts: () => void;
};

const chatEnabled = isChatMessagingEnabled(
  process.env.NEXT_PUBLIC_CHAT_MESSAGES_ENABLED,
);
const textLink = "text-ink font-bold underline underline-offset-4";
const primary =
  "inline-flex justify-center px-5 py-3 rounded-lg bg-ink text-paper text-sm font-bold disabled:opacity-50";
type Profile = ProfileForEntry & { email: string | null };

export default function ClubEntry({
  orgId,
  name,
  claimStatus,
  userId,
  hasContacts,
  showContacts,
}: Props) {
  const router = useRouter();
  const [accepts, setAccepts] = useState<boolean>();
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [consent, setConsent] = useState(false);
  const lock = useRef(false);
  const alive = useRef(true);
  const dialog = useRef<HTMLDialogElement>(null);
  const isOperations = orgId === OPERATIONS_ORGANIZATION_ID;
  const status = isOperations ? null : claimStatus;
  const state = resolveEntryAvailability(status, accepts);
  const available = state === "available" && !failed;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    if (status !== "claimed" || userId === undefined) return;
    let cancelled = false;
    async function check() {
      const [gate, existing] = await Promise.all([
        supabase.rpc("club_accepts_applications", { p_org: orgId }),
        userId ? findEntry(supabase, userId, orgId) : null,
      ]);
      if (cancelled) return;
      if (gate.error || typeof gate.data !== "boolean") throw new Error("gate");
      setReceipt(existing);
      if (gate.data && userId && !existing) {
        const result = await supabase
          .from("profiles")
          .select("display_name, university, faculty, enrollment_year, email")
          .eq("id", userId)
          .maybeSingle();
        if (cancelled) return;
        if (result.error || !result.data) throw new Error("profile");
        setProfile(result.data);
      }
      setAccepts(gate.data);
    }
    check().catch(() => {
      if (!cancelled) setFailed(true);
    });
    return () => {
      cancelled = true;
    };
  }, [orgId, status, userId, retry]);

  async function submit(inquiry: boolean) {
    if (
      lock.current ||
      !userId ||
      !available ||
      (inquiry ? !chatEnabled : !consent || !profile || receipt)
    )
      return;
    lock.current = true;
    setBusy(true);
    try {
      const saved = await saveEntry(
        supabase,
        userId,
        orgId,
        inquiry
          ? { kind: "inquiry", chatEnabled }
          : { kind: "application", consent, message },
      );
      if (!alive.current) return;
      if (inquiry) {
        router.push(
          `/mypage/messages?app=${encodeURIComponent(saved.receipt.id)}`,
        );
        return;
      }
      dialog.current?.close();
      setReceipt(saved.receipt);
      setConsent(false);
      setMessage("");
      toast.success(
        saved.created
          ? "エントリーが完了しました"
          : "この団体にはすでに応募しています",
      );
      if (saved.created) {
        void notifyApplication(saved.receipt.id)
          .catch(() => false)
          .then((ok) => {
            if (!ok && alive.current)
              toast.info(
                "応募は受け付けました。団体への通知メールの送信は確認できませんでした。再応募は不要です。",
              );
          });
      }
    } catch {
      if (!alive.current) return;
      dialog.current?.close();
      setFailed(true);
      setAccepts(undefined);
      toast.error(
        "受付結果を確認できませんでした。再送の前に受付状況を確認してください。",
      );
    } finally {
      lock.current = false;
      if (alive.current) setBusy(false);
    }
  }

  const contacts = hasContacts ? (
    <button type="button" className={textLink} onClick={showContacts}>
      公開されているSNS・連絡先を見る
    </button>
  ) : (
    <p>公開されている連絡先はありません。</p>
  );

  return (
    <section
      aria-label="入会応募"
      className="py-4 border-b border-rule text-sm leading-7"
    >
      {receipt && (
        <p role="status" className="mb-3 font-bold text-ink">
          エントリー済み（{receipt.current_step || "受付済み"}）　
          <Link className={textLink} href="/mypage/applications">
            応募履歴を見る
          </Link>
        </p>
      )}
      {failed ? (
        <div role="alert" className="bg-mist p-4">
          <p>受付状況を確認できませんでした。</p>
          <button
            type="button"
            className={textLink}
            onClick={() => {
              setFailed(false);
              setAccepts(undefined);
              setRetry((v) => v + 1);
            }}
          >
            もう一度確認する
          </button>
        </div>
      ) : state === "checking" ? (
        <p role="status">受付状況を確認しています…</p>
      ) : state === "frozen" ? (
        <p>
          掲載内容の確認中のため、応募とメッセージの受付を一時停止しています。
        </p>
      ) : !available ? (
        <div className="p-5 border border-rule bg-mist">
          <p>
            {state === "unclaimed"
              ? "このページでは現在、応募やメッセージを受け付けていません。"
              : "現在、応募を受け付けていません。"}
          </p>
          {contacts}
          {state === "unclaimed" && !isOperations && (
            <p className="mt-3 pt-3 border-t border-rule">
              団体の代表者の方へ　
              <Link
                href={userId ? "/mypage/applications" : "/for-clubs#start"}
                className={textLink}
              >
                {userId
                  ? "団体を検索して管理者申請へ"
                  : "このページの管理を始める手順"}
              </Link>
            </p>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-4">
          {!userId ? (
            <>
              <Link href={`/login?organization=${orgId}`} className={primary}>
                ログインして入会に応募
              </Link>
              <Link className={textLink} href="/freshers">
                大学メールがまだない方の入学準備
              </Link>
            </>
          ) : (
            <>
              {!receipt && (
                <button
                  type="button"
                  className={primary}
                  disabled={busy || !profile}
                  onClick={() => {
                    setConsent(false);
                    dialog.current?.showModal();
                  }}
                >
                  この団体にエントリーする
                </button>
              )}
              {chatEnabled && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void submit(true)}
                >
                  この団体にメッセージを送る
                </Button>
              )}
            </>
          )}
          {!chatEnabled && contacts}
        </div>
      )}
      {available && userId && profile && !receipt && (
        <dialog
          ref={dialog}
          aria-labelledby="entry-title"
          onCancel={(e) => {
            if (busy) e.preventDefault();
          }}
          className="m-auto w-[min(480px,92vw)] max-h-[88dvh] overflow-y-auto bg-paper text-graphite rounded-xl border border-rule p-5 backdrop:bg-black/40"
        >
          <h3 id="entry-title" className="font-bold text-lg text-ink mb-3">
            {name}への入会応募
          </h3>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void submit(false);
            }}
          >
            <div className="bg-mist p-4 rounded-lg break-words">
              <h4 className="font-bold mb-1">
                応募先の選考担当者が確認できる情報
              </h4>
              <p>表示名　{profile.display_name || "未設定"}</p>
              <p>
                大学・学部　{profile.university || "未設定"}　
                {profile.faculty || "未設定"}
              </p>
              <p>入学年度　{profile.enrollment_year || "未設定"}</p>
              <p>大学メール　{profile.email || "未設定"}</p>
            </div>
            <label htmlFor="applicant-message" className="block font-bold">
              志望動機・自己PR（任意、{maxEntryLength}字まで）
            </label>
            <textarea
              id="applicant-message"
              rows={3}
              maxLength={maxEntryLength}
              value={message}
              disabled={busy}
              className="block w-full rounded-lg p-3 border border-rule text-base"
              onChange={(e) => setMessage(e.target.value)}
            />
            <p>
              送信すると、上記のプロフィールと応募文をこの団体が選考・連絡に利用します。応募から1年後に応募情報を削除します。応募履歴からいつでも取り消せます。
              <Link
                href="/privacy"
                className={textLink}
                target="_blank"
                rel="noopener noreferrer"
              >
                個人情報の取り扱い
              </Link>
            </p>
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                required
                className="mt-1.5 size-4 shrink-0"
                checked={consent}
                disabled={busy}
                onChange={(e) => setConsent(e.target.checked)}
              />
              この団体の選考担当者への情報共有に同意します
            </label>
            <div className="flex justify-end gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => dialog.current?.close()}
              >
                キャンセル
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={!consent || busy}
              >
                {busy ? "送信中…" : "送信する"}
              </Button>
            </div>
          </form>
        </dialog>
      )}
    </section>
  );
}
