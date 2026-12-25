"use client";
import React, { useState } from "react";
import { calendarText, reminders, type Reminder } from "../../lib/freshers/calendar";
import css from "./freshers.module.css";

export default function Calendar() {
  const [date, setDate] = useState("");
  const [kind, setKind] = useState<Reminder>("entry");
  const now = new Date();
  const today = new Date(now.getTime() + 9 * 3600000).toISOString().slice(0, 10);
  const text = date >= today && date <= "2027-05-31" ? calendarText(date, kind, now) : null;
  return (
    <div className={css.calendar}>
      <h3>次に確認する日を決める</h3>
      <p>自分用の予定です。大学の締切日は合格通知で確認してください。</p>
      <label>
        確認すること
        <select value={kind} onChange={(e) => setKind(e.target.value as Reminder)}>
          {(Object.keys(reminders) as Reminder[]).map((k) => (
            <option key={k} value={k}>
              {reminders[k]}
            </option>
          ))}
        </select>
      </label>
      <label>
        自分で決めた確認日
        <input
          type="date"
          value={date}
          min={today}
          max="2027-05-31"
          onChange={(e) => setDate(e.target.value)}
        />
      </label>
      {text ? (
        <a
          download={"ProofLoop-" + date + "-" + kind + ".ics"}
          href={"data:text/calendar;charset=utf-8," + encodeURIComponent(text)}
        >
          予定を保存する（.ics） ↓
        </a>
      ) : date ? (
        <small role="alert">今日から2027年5月末までの日を選んでください。</small>
      ) : null}
      <small>保存したファイルをカレンダーで開いて追加してください。日付は送信されません。</small>
    </div>
  );
}
