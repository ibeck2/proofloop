import {supabase} from "@/lib/supabase";
export async function clubOp<T=boolean>(org:string|null,op:string,x:Record<string,unknown>={}):Promise<T>{
 const {data,error}=await supabase.rpc("club_ops_v90",{org,op,x});
 if(error){
   if(error.code==="23505")throw Error("すでに記録されています。");
   if(error.code==="23P01")throw Error("担当者または会場が重複しています。");
   if(error.message==="no staff")throw Error("この時間に割り当てられる選考担当者がいません。");
   if(error.message==="period or category")throw Error("本日を含む未締めの会計期間と支出費目を設定してください。");
   throw Error("処理できませんでした。最新の内容と権限をご確認ください。");
 }
 return data as T;
}
