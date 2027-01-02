"use client";

import { useEffect, useState } from "react";
import { Megaphone } from "lucide-react";
import { clubOp } from "@/lib/clubOps";
import type { Home } from "@/lib/mypage/home";

type Note = { id: string; body: string; sent: string; seen: string | null; poll?: string | null };
type Notice = Note & { org: string; name: string };

export default function ImportantNotices({ clubs }: { clubs: NonNullable<Home["clubs"]> }) {
  const [items, setItems] = useState<Notice[]>([]);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");
  const [reload, retry] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      const results = await Promise.allSettled(clubs.map(async club => {
        const org = club.organizationId;
        const name = club.organization?.name?.trim() || "所属団体";
        const { inbox } = await clubOp<{ inbox: Note[] }>(org, "board");
        return inbox.filter(n => !n.seen && !n.poll).map(n => ({ ...n, org, name }));
      }));
      if (!active) return;
      setFailed(results.some(r => r.status === "rejected"));
      setItems(results.flatMap(r => r.status === "fulfilled" ? r.value : [])
        .sort((a, b) => Date.parse(b.sent) - Date.parse(a.sent)));
    }
    void load();
    return () => { active = false; };
  }, [clubs, reload]);

  async function confirm(item: Notice) {
    if (saving) return;
    setSaving(item.id);
    setError("");
    try {
      await clubOp(item.org, "ack", { id: item.id });
      setItems(list => list.filter(n => n.id !== item.id));
    } catch {
      setError("確認を記録できませんでした。もう一度お試しください。");
    } finally {
      retry(n => n + 1);
      setSaving("");
    }
  }

  if (!items.length && !failed) return null;
  return (
    <section aria-label="重要連絡" className="rounded-xl border border-rule border-l-4 border-l-seal bg-paper px-4 sm:px-5 py-4 text-ink">
      <h2 className="flex items-center gap-2 font-bold">
        <Megaphone size={18} className="text-seal" aria-hidden />重要連絡
      </h2>
      <div className="divide-y divide-rule">
        {items.map(item => (
          <article key={item.id} className="flex flex-wrap items-center gap-x-5 gap-y-1 pt-3 pb-2 last:pb-0">
            <div className="min-w-0 flex-auto basis-64 [overflow-wrap:anywhere]">
              <p className="text-xs font-bold text-graphite">{item.name}</p>
              <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed">{item.body}</p>
            </div>
            <button className="ml-auto rounded-lg border border-rule px-3 py-2.5 text-sm font-bold hover:bg-mist disabled:opacity-50"
              disabled={!!saving} onClick={() => void confirm(item)}>
              {saving === item.id ? "記録中…" : "確認しました"}
            </button>
          </article>
        ))}
      </div>
      {error && <p role="alert" className="mt-2 text-sm">{error}</p>}
      {failed && <p role="status" className="mt-2 text-sm">
        取得できない連絡があります。<button className="underline" onClick={() => retry(n => n + 1)}>再読み込み</button>
      </p>}
    </section>
  );
}
