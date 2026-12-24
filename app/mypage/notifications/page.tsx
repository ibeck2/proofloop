"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import Link from "next/link";
import { toast } from "sonner";
import {
  fetchMyOrganizationMemberships,
  type OrganizationMembership,
} from "@/lib/organizationMembers";
import { getOptionalNotificationTypes } from "@/lib/notifications/registry";
import { resolveNotificationEnabled } from "@/lib/notifications/resolvePreference";
import type {
  NotificationPreferenceRow,
  NotificationType,
} from "@/lib/types/notificationPreference";

export default function MypageNotificationsPage() {
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [memberships, setMemberships] = useState<OrganizationMembership[]>([]);
  const [rows, setRows] = useState<NotificationPreferenceRow[]>([]);
  const [failed, setFailed] = useState(false);
  const [notice,setNotice] = useState<{key:string;ok:boolean} | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setLoading(false);
      return;
    }
    setUserId(user.id);

    const [membershipResult, prefResult] = await Promise.all([
      fetchMyOrganizationMemberships(supabase, user.id),
      supabase
        .from("notification_preferences")
        .select("id, user_id, notification_type, organization_id, enabled")
        .eq("user_id", user.id),
    ]);

    setFailed(!!(membershipResult.error || prefResult.error));
    if (membershipResult.error) {
      console.error("memberships fetch error:", membershipResult.error);
      toast.error("所属団体の読み込みに失敗しました");
    }
    setMemberships(membershipResult.data);

    if (prefResult.error) {
      console.error("notification_preferences fetch error:", prefResult.error);
      toast.error("通知設定の読み込みに失敗しました");
    } else {
      setRows((prefResult.data as NotificationPreferenceRow[]) ?? []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleToggle = async (
    notificationType: NotificationType,
    organizationId: string,
    nextEnabled: boolean
  ) => {
    if (!userId || savingKey || failed) return;
    const key = `${notificationType}:${organizationId}`;
    setSavingKey(key);
    setNotice(null);
    try {
      const existing = rows.find(
        (r) =>
          r.notification_type === notificationType &&
          r.organization_id === organizationId
      );

      if (existing) {
        const { data:savedRow, error } = await supabase
          .from("notification_preferences")
          .update({ enabled: nextEnabled })
          .eq("id", existing.id).eq("user_id",userId).eq("organization_id",organizationId)
          .select("id").maybeSingle();
        if (error || !savedRow) throw error || new Error("保存対象が変わりました");
        setRows((prev) =>
          prev.map((r) => (r.id === existing.id ? { ...r, enabled: nextEnabled } : r))
        );
      } else if (!nextEnabled) {
        const { data, error } = await supabase
          .from("notification_preferences")
          .insert({
            user_id: userId,
            notification_type: notificationType,
            organization_id: organizationId,
            enabled: false,
          })
          .select("id, user_id, notification_type, organization_id, enabled")
          .single();
        if (error) throw error;
        setRows((prev) => [...prev, data as NotificationPreferenceRow]);
      }
      // nextEnabled=true かつ既存行なし＝既にデフォルトON。書き込み不要。
      setNotice({key,ok:true});
    } catch (err) {
      console.error("notification preference update error:", err);
      setNotice({key,ok:false});
    } finally {
      setSavingKey(null);
    }
  };

  const orgScopedTypes = getOptionalNotificationTypes().filter(
    (t) => t.isOrgScoped
  );

  if (loading) {
    return (
      <main className="p-6 md:p-10">
        <p className="text-graphite/70">読み込み中...</p>
      </main>
    );
  }

  if (!userId) {
    return (
      <main className="p-6 md:p-10">
        <Link href="/login" className="text-ink underline">ログインして通知を設定</Link>
      </main>
    );
  }

  return (
    <main className="max-w-[640px] mx-auto px-4 py-8 md:py-12">
      <h1 className="text-ink text-2xl font-bold font-mincho mb-8">通知設定</h1>

      {failed ? <p role="alert">設定を読み込めませんでした。<button className="text-ink underline ml-2" onClick={()=>void loadAll()}>再読み込み</button></p> : memberships.length === 0 ? (
        <p className="text-graphite/70 text-sm">
          通知設定は所属団体ごとに管理します。所属している団体がまだありません。
          <Link className="block mt-3 font-bold text-ink underline" href="/search">団体を探す</Link>
        </p>
      ) : (
        <div className="space-y-6">
          {memberships.map((m) => (
            <section
              key={m.membershipId}
              className="bg-paper border border-rule rounded-lg p-6 shadow-sm"
            >
              <h2 className="text-ink text-base font-bold mb-4">
                {m.organization?.name?.trim() || "団体"}
              </h2>
              <div className="space-y-3">
                {orgScopedTypes.map((t) => {
                  const enabled = resolveNotificationEnabled(
                    rows,
                    t.id,
                    m.organizationId
                  );

                  return (
                    <label
                      key={t.id}
                      className="flex items-start gap-3 rounded border border-rule px-4 py-3 text-sm"
                    >
                      <input
                        type="checkbox"
                        checked={enabled}
                        disabled={savingKey !== null}
                        onChange={(e) =>
                          handleToggle(t.id, m.organizationId, e.target.checked)
                        }
                        className="mt-0.5"
                      />
                      <span>
                        <span className="block font-bold text-ink">{t.label}</span>
                        <span className="block text-graphite/70 mt-0.5">
                          {t.description}
                        </span>
                        {notice?.key===t.id+":"+m.organizationId && <span
                          role={notice.ok ? "status":"alert"}
                          className={notice.ok ? "block mt-1 text-ink font-bold" : "block mt-1 text-seal"}>
                          {notice.ok ? "通知設定を保存しました":"更新に失敗しました。もう一度お試しください。"}
                        </span>}
                      </span>
                    </label>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </main>
  );
}
