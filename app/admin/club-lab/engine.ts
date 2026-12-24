import { digest, parts } from './version'
import { supabase } from '@/lib/supabase'

export type Seat = 'leader' | 'staff' | 'finance' | 'member'
type Release = {html:string, worker:string, seed:string}

export async function readRelease():Promise<Release> {
  // The table exposes only the administrator-readable, immutable exercise.
  const {data,error}=await supabase.from('club_lab_bundles').select('part,content')
    .eq('build',digest).order('part')
  if(error||data?.length!==parts)throw Error('検証用データを取得できません。運営アカウントを確認してください。')
  const blocks=data.map(({part,content},i)=>{
    if(part!==i)throw Error('検証用データを読み直してください。')
    return Uint8Array.from(atob(content),c=>c.charCodeAt(0))
  })
  const packed=new Blob(blocks)
  const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await packed.arrayBuffer())),
    b=>b.toString(16).padStart(2,'0')).join('')
  if(fingerprint!==digest)throw Error('検証用データの版が一致しません。再読み込みしてください。')
  const plain=packed.stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(plain).json()
}

export function engine(source:string,failed:()=>void) {
  const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}))
  const worker=new Worker(url)
  let counter=0
  const pending=new Map<number,{ok:(result:unknown)=>void,fail:(code:number)=>void}>()
  let closed=false
  function close(){
    if(closed)return
    closed=true
    worker.terminate()
    URL.revokeObjectURL(url)
    pending.forEach(p=>p.fail(503))
    pending.clear()
  }
  worker.onerror=()=>{close();failed()}
  worker.onmessage=({data:{id,error,result}})=>{
    const job=pending.get(id)
    pending.delete(id)
    if(error)job?.fail(error)
    else job?.ok(result)
  }
  function call(seat:Seat,name:string,body:object){
    return new Promise<unknown>((ok,fail)=>{
      if(closed)return fail(503)
      const id=++counter
      pending.set(id,{ok,fail})
      worker.postMessage({id,seat,name,body})
    })
  }
  return {close,call}
}
export type Engine=ReturnType<typeof engine>
export function connect(frame:HTMLIFrameElement,db:Engine,seat:Seat,entry:string){
  const {port1,port2}=new MessageChannel()
  port1.onmessage=async({data})=>{
    const {name,id,body}=data
    try{
      let result:unknown
      if(name==='logout'){window.location.assign('/admin');result={ok:true}}
      else if(name==='copy'){
        if(typeof body?.text!=='string'||body.text.length>64000)throw 400
        await navigator.clipboard.writeText(body.text)
        result={ok:true}
      }else if(['me','inbox','rpc'].includes(name)){
        result=await db.call(seat,name,body)
        if(name==='me')result={...(result as object),entry}
      }else throw 404
      port1.postMessage({id,result})
    }catch(e){port1.postMessage({id,error:typeof e==='number'?e:403})}
  }
  frame.contentWindow?.postMessage('club-lab-port','*',[port2])
  return ()=>port1.close()
}
