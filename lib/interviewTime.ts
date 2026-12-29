export function interviewTime(start:string,end:string){
  const options:Intl.DateTimeFormatOptions={timeZone:"Asia/Tokyo",hour:"2-digit",minute:"2-digit",hourCycle:"h23"};
  const startDay=new Date(start).toLocaleDateString("ja-JP",{timeZone:"Asia/Tokyo"});
  const endDay=new Date(end).toLocaleDateString("ja-JP",{timeZone:"Asia/Tokyo"});
  const time=(s:string)=>new Date(s).toLocaleTimeString("ja-JP",options);
  return startDay+" "+time(start)+" 〜 "+(startDay===endDay?"":endDay+" ")+time(end);
}
