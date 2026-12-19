// 大学の公式日程を推測せず、本人が選んだ確認日だけを端末で処理する。
export const reminders = {
  entry: "入学手続きの期限と書類を確認",
  dorm: "学生寮の募集条件と受付期間を確認",
  pc: "学部のPC要件と見積もりを比較",
  club: "新歓の日程を確認",
  student: "大学メールの発行と在学生登録を確認",
};
export type Reminder = keyof typeof reminders;
export function calendarText(day: string, kind: Reminder, now: Date) {
  const start = new Date(day + "T00:00:00Z");
  if (
    !/^202[67]-\d{2}-\d{2}$/.test(day) ||
    !Number.isFinite(start.getTime()) ||
    start.toISOString().slice(0, 10) !== day
  )
    return null;
  const stamp = now.toISOString().slice(0, 19).replace(/[-:]/g, "") + "Z";
  const date = day.replace(/-/g, "");
  const end = new Date(start.getTime() + 86400000).toISOString().slice(0, 10).replace(/-/g, "");
  const url = kind === "student" ? "https://proofloop.jp/signup" : "https://proofloop.jp/freshers";
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ProofLoop//Freshers 2027//JA",
    "BEGIN:VEVENT",
    "UID:prep-" + kind + "-" + date + "@proofloop.jp",
    "DTSTAMP:" + stamp,
    "DTSTART;VALUE=DATE:" + date,
    "DTEND;VALUE=DATE:" + end,
    "SUMMARY:" + reminders[kind],
    "DESCRIPTION:自分で選んだ確認日です。",
    "URL:" + url,
    "TRANSP:TRANSPARENT",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}
