// A lookup key only. Attendance still requires event management permission.
export function ticketKey(id:string){
  const hex=id.replace(/-/g,"");
  if(!/^[0-9a-f]{32}$/i.test(hex)) return "";
  const bytes=hex.match(/../g)!.map(pair=>parseInt(pair,16));
  return btoa(String.fromCharCode(...bytes)).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
}

export function ticketUrl(origin:string,org:string,event:string,booking:string){
  const key=ticketKey(booking);
  return key && origin ? origin+"/club/events?orgId="+org+"&event="+event+"&b="+key : "";
}