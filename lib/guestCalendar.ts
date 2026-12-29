type PublicEvent = {id:string; title:string; event_date:string; pl_revision:number};

function stamp(d:Date){
  return d.toISOString().replace(/[-:]/g,"").replace(/\.\d{3}/,"");
}

// Keep each physical line within 75 octets without splitting UTF-8 characters.
function fold(line:string){
  const enc=new TextEncoder();
  let out="",length=0;
  for(const c of line){
    const size=enc.encode(c).length;
    if(length+size>75){out+="\r\n ";length=1;}
    out+=c;
    length+=size;
  }
  return out;
}

export function guestCalendar(event:PublicEvent,origin:string,now=new Date()){
  const start=new Date(event.event_date);
  if(!Number.isFinite(+start)||+start<=+now) return null;
  const url=new URL("/events/"+encodeURIComponent(event.id)+"/reserve",origin);
  const title=event.title.replace(/[\u0000-\u001f\u007f]/g," ").replace(/[\\,;]/g,"\\$&");
  return [
    "BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//ProofLoop//Event Reminder//JA",
    "BEGIN:VEVENT","UID:pending-"+encodeURIComponent(event.id)+"@proofloop.jp",
    "DTSTAMP:"+stamp(now),"DTSTART:"+stamp(start),"SEQUENCE:"+Number(event.pl_revision),
    "SUMMARY:【未予約】"+title,"TRANSP:TRANSPARENT","STATUS:TENTATIVE",
    "DESCRIPTION:参加予約はまだ完了していません。大学メールの確認後に予約してください。\\n"+url.href,
    "URL:"+url.href,"END:VEVENT","END:VCALENDAR",""
  ].map(fold).join("\r\n");
}
