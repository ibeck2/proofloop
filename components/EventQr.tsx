"use client";

import {useMemo,useState,useEffect} from "react";
import {reachMatrix} from "@/lib/reachQr";
import {ticketUrl} from "@/lib/eventTicket";

export function Qr({url,guest,ticket=false}:{url:string;guest:boolean;ticket?:boolean}){
  const grid=useMemo(()=>reachMatrix(url),[url]);
  if(!grid && ticket) return <p>受付でお名前を伝えてください。</p>;
  if(!grid) return <p>このURLは下の欄からコピーしてください。</p>;
  return <svg aria-label={ticket?"受付用QRコード":guest?"学生向け参加予約QRコード":"団体メンバー用の参加予約QRコード"} role="img" width="202" height="202" viewBox={[-4,-4,grid.length+8,grid.length+8].join(" ")} shapeRendering="crispEdges">
    <rect x="-4" y="-4" width="100%" height="100%" fill="#fff"/>
    <path fill="#000" d={grid.map((row,y)=>row.map((v,x)=>v?"M"+x+" "+y+"h1v1h-1z":"").join("")).join("")}/>
  </svg>;
}

export function EventTicket({org,event,booking}:{org:string;event:string;booking:string}){
  const [origin,setOrigin]=useState("");
  useEffect(()=>setOrigin(location.origin),[]);
  const url=ticketUrl(origin,org,event,booking);
  if(!url) return null;
  return <details className="rounded border border-rule p-3 text-sm">
    <summary className="cursor-pointer font-bold">受付用QRを表示</summary>
    <div className="flex flex-col items-center py-2">
      <Qr url={url} guest={false} ticket />
      <p>当日、受付担当者にこの画面を見せてください。</p>
    </div>
  </details>;
}
