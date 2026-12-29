import {describe,it,expect} from "vitest";
import {guestCalendar} from "./guestCalendar";

const now=new Date("2027-01-01T00:00:00Z");
const origin="https://proofloop.jp";
const event={id:"00000000-0000-4000-8000-000000000123",title:"新歓説明会",event_date:"2027-04-01T18:30:00+09:00",pl_revision:2};
describe("大学メール発行前の予約ページ保存",()=>{
  it("未予約を明記し、日時・戻り先だけを公開情報から組み立てる",()=>{
    const raw=guestCalendar(event,origin,now)!;
    const file=raw.replace(/\r\n /g,"");
    expect(file).toContain("SUMMARY:【未予約】新歓説明会");
    expect(file).toContain("DTSTART:20270401T093000Z");
    expect(file).toContain("URL:"+origin+"/events/"+event.id+"/reserve\r\n");
    expect(file).toContain("TRANSP:TRANSPARENT");
    expect(file.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });
  it("複数バイトの文字を壊さず改行・区切り記号を無害化する",()=>{
    const title="春🌸".repeat(60);
    const file=guestCalendar({...event,title:title+"\r\nATTENDEE:x,y;z"},origin,now)!;
    for(const line of file.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    const flat=file.replace(/\r\n /g,"");
    expect(flat).toContain(title+"  ATTENDEE:x\\,y\\;z");
    expect(flat).not.toContain("\r\nATTENDEE:");
  });
  it.each(["2026-12-31T23:59:59Z",now.toISOString(),"invalid"])("開始済み・不正な日時を除外 %s",event_date=>{
    expect(guestCalendar({...event,event_date},origin,now)).toBeNull();
  });
});
