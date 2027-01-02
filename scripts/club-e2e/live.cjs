if(process.env.PGHOST!=='127.0.0.1'||process.env.PGPORT!=='55432'||!process.env.SERVICE_KEY)throw Error('Local test cluster required')
const {createClient}=require('@supabase/supabase-js'),assert=require('node:assert/strict'),crypto=require('crypto')
const db=new(require('pg').Client)(),url='http://127.0.0.1:54321',client=()=>createClient(url,'local-fixture-only',{auth:{autoRefreshToken:false,persistSession:false}})
const ok=async req=>{let {data,error}=await req;if(error)throw Error(error.message+' '+error.code);return data}
const pass=x=>console.log('PASS',x)
const accounts={},pw=crypto.randomBytes(18).toString('hex')+'A!2',run=crypto.randomUUID().slice(0,8)
async function init(k){
let email=k+run+'@example.ac.jp',c=client()
const r=await fetch(url+'/auth/v1/admin/users',{method:'POST',headers:{Authorization:'Bearer '+process.env.SERVICE_KEY,'Content-Type':'application/json'},body:JSON.stringify({email,password:pw,email_confirm:true})})
if(!r.ok)throw Error('create '+r.status+' '+(await r.text()).slice(0,180))
let {user}=await ok(c.auth.signInWithPassword({email,password:pw}))
assert.equal((await ok(c.auth.getUser())).user.id,user.id)
await ok(c.from('profiles').insert({id:user.id,email,full_name:'QA '+k,university:'東京大学'}))
accounts[k]={email,id:user.id};return c
}
async function main(){
await db.connect()
let [o,f,s,m]=await Promise.all(['owner','finance','student','member'].map(init))
pass('Auth password + verified session + profile x4')
let org=(await db.query("insert into organizations(user_id,name,is_approved,claim_status) values($1,'QA団体',true,'claimed') returning id",[accounts.owner.id])).rows[0].id
await db.query("insert into organization_members(user_id,organization_id,role) values($1,$2,'owner')",[accounts.owner.id,org])
const rec={organization_id:org},sync=c=>ok(c.rpc('club_sync_v86',{p_org:org}))
assert.equal((await sync(o)).access.finance,true)
async function invite(c,k,finance=false){
let {token}=await ok(o.from('club_invitations').insert({...rec,email:accounts[k].email,role:'member',invited_by:accounts.owner.id,can_manage_finance:finance}).select('token').single())
let accept=x=>ok(x.rpc('accept_organization_invitation',{p_token:token}))
assert.equal((await accept(o)).ok,false);assert.equal((await accept(c)).ok,true);assert.equal((await accept(c)).ok,false)
assert.equal((await sync(c)).access.finance,finance)
}
await invite(f,'finance',true);await invite(m,'member');pass('invite, email mismatch, accept once + role')
let entry=p_mode=>ok(s.rpc('club_entry_v87',{p_org:org,p_mode,p_note:'新歓希望'}))
let {application:{id}}=await entry('message')
await ok(s.from('application_messages').insert({application_id:id,sender_id:accounts.student.id,is_from_club:false,content:'質問'}))
let both=await Promise.all([entry('apply'),entry('apply')]);assert.equal(both.filter(x=>x.newEntry).length,1);assert(both.every(x=>x.application.id===id))
assert.equal((await ok(o.from('application_messages').select('*').eq('application_id',id))).length,1)
assert.equal((await ok(m.from('applications').select('*').eq('id',id))).length,0)
await ok(o.from('applications').update({current_step:'面談'}).eq('id',id).select().single())
await invite(s,'student')
assert.equal((await ok(o.from('organization_members').select('id').eq('organization_id',org))).length,4)
pass('inquiry → concurrent applications → message preserved → selection → invitation → roster')
let task=await ok(o.from('tasks').insert({...rec,title:'引継ぎ',status:'todo',priority:'medium'}).select().single())
const edit=(c,title)=>ok(c.from('tasks').update({title}).eq('id',task.id).eq('pl_revision',task.pl_revision).select())
let results=await Promise.all([edit(o,'A'),edit(m,'B')]);assert.equal(results.flat().length,1)
assert.equal((await ok(f.from('tasks').select().eq('id',task.id).single())).title,results.flat()[0].title)
pass('concurrent update, one winner, third session read')
let period=await ok(f.from('finance_periods').insert({...rec,name:'QA',starts_on:'2026-01-01',ends_on:'2027-12-31'}).select().single())
let cat=await ok(f.from('finance_categories').insert({...rec,name:'交通費',kind:'expense'}).select().single())
const bucket=c=>c.storage.from('finance-receipts'),path=org+'/qa.png',bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
await ok(bucket(f).upload(path,bytes,{contentType:'image/png'}))
assert.deepEqual(Buffer.from(await (await ok(bucket(o).download(path))).arrayBuffer()),bytes)
assert((await bucket(m).download(path)).error)
pass('receipt bytes upload → owner download → member denied')
let txn=await ok(f.from('finance_transactions').insert({...rec,period_id:period.id,category_id:cat.id,amount:1234,occurred_on:'2026-12-20',kind:'expense',receipt_path:path,created_by:accounts.finance.id}).select().single())
const ledger=c=>ok(c.from('finance_transactions').select().eq('id',txn.id))
assert.equal((await ledger(o))[0].amount,1234);assert.equal((await ledger(m)).length,0)
pass('ledger saved, cross-session read, member denied')
const change=val=>ok(o.from('organization_members').update({can_manage_finance:val}).eq('user_id',accounts.finance.id).eq('organization_id',org).select().single())
await change(false);assert.equal((await sync(f)).access.finance,false);assert.equal((await ledger(f)).length,0)
assert((await bucket(f).createSignedUrl(path,60)).error)
assert((await bucket(f).download(path)).error)
assert.equal((await ok(f.from('finance_transactions').update({amount:0}).eq('id',txn.id).select())).length,0)
assert.equal((await ledger(o))[0].amount,1234)
pass('revocation same session read/write/storage/sign denied')
await change(true)
let guests={}
for(const k of ['admin','recruit','posts','people','profile','both','other','operator'])guests[k]=await init(k)
for(const k of ['admin','recruit','posts','people','profile','both']){
 const flags={can_manage_posts:k==='posts',can_manage_finance:k==='both',can_edit_profile:k==='profile',can_manage_members:k==='people',can_manage_applications:['recruit','both'].includes(k)}
 const {token}=await ok(o.from('club_invitations').insert({...rec,...flags,invited_by:accounts.owner.id,email:accounts[k].email,role:k==='admin'?'admin':'member'}).select('token').single())
 assert((await ok(guests[k].rpc('accept_organization_invitation',{p_token:token}))).ok)
 let a=(await sync(guests[k])).access
 for(const field of ['posts','finance','profile','people','recruit'])assert.equal(a[field],field===k||(k==='admin'&&field!=='finance')||(k==='both'&&['finance','recruit'].includes(field)),k+' '+field)
 assert.equal((await ledger(guests[k])).length,k==='both'?1:0)
 assert.equal((await ok(guests[k].from('applications').select('id').eq('id',id))).length,['both','admin','recruit'].includes(k)?1:0)
}
const org2=(await db.query("insert into organizations(user_id,name,is_approved,claim_status) values($1,'別団体',true,'claimed') returning id",[accounts.other.id])).rows[0].id
await db.query("insert into organization_members(user_id,organization_id,role) values($1,$2,'owner')",[accounts.other.id,org2])
await db.query("update profiles set role='admin' where id=$1",[accounts.operator.id])
await ok(guests.operator.rpc('list_club_requests_v87'))
assert((await o.rpc('list_club_requests_v87')).error)
for(let c of [guests.operator,guests.other]){
assert.equal(await sync(c),null);assert.equal((await ledger(c)).length,0)
assert.equal((await ok(c.from('organization_members').select('id').eq('organization_id',org))).length,0)
}
assert.deepEqual(await ok(guests.other.from('tasks').select('id').eq('id',task.id)),[])
assert.deepEqual(await ok(guests.other.from('tasks').update({title:'blocked'}).eq('id',task.id).select('id')),[])
assert((await m.rpc('archive_organization_tasks',{p_organization_id:org,p_archive_label:'blocked'})).error)
console.log('TASK OK other club cannot read or edit, member cannot archive')
pass('delegated roles, finance + recruit, other club and platform admin isolated')
const event=await ok(guests.posts.from('events').insert({...rec,title:'新歓',guest_booking_open:true,event_date:new Date(Date.now()+86400000).toISOString()}).select().single())
const reserve=()=>ok(guests.other.rpc('pl_guest_change_v87',{p_event:event.id,p_revision:event.pl_revision,p_booking:null,p_action:'reserve'}))
assert.equal((await Promise.all([reserve(),reserve()])).filter(Boolean).length,1)
const roster=c=>ok(c.rpc('pl_event_roster_v87',{p_event:event.id,p_all:true}))
let booking=(await roster(o))[0];assert(booking.guest);assert.equal((await roster(m)).length,0)
assert(await ok(guests.other.rpc('pl_guest_change_v87',{p_event:event.id,p_revision:booking.pl_revision,p_booking:booking.id,p_action:'cancel'})))
assert.equal((await roster(o)).length,0)
pass('double guest reservation, roster isolation, cancel')
const interviewTable='club_interviews'
const manual=await ok(o.from('applications').insert({...rec,manual_name:'手入力候補',source:'LINE',status:'active',current_step:'新規応募'}).select('id').single())
{
 const table='club_application_reviews'
 const read=c=>ok(c.from(table).select('*').eq('application_id',id))
 const visible=async()=>JSON.stringify(await ok(s.from('applications').select('*').eq('id',id).single()))
 const before=await visible()
 const messages=async()=>JSON.stringify(await ok(s.from('application_messages').select('id,content').eq('application_id',id).order('id')))
 const history=await messages()
 const item={application_id:id,lane:'hold',memo:'内部テスト'}
 for(const c of [s,m,guests.other]){
   assert((await c.from(table).insert(item)).error)
 }
 await ok(guests.recruit.from(table).insert(item).select().single())
 assert.equal((await read(o))[0].memo,item.memo)
 for(const c of [s,m,guests.other]){
   assert.equal((await read(c)).length,0)
   assert.deepEqual(await ok(c.from(table).update({memo:'blocked'}).eq('application_id',id).select()),[])
 }
 let revision=1
 for(const lane of ['accepted','rejected','new']){
   await ok(o.from(table).update({lane,revision:revision+1}).eq('application_id',id).eq('revision',revision++).select().single())
   assert.equal((await read(s)).length,0)
   assert.equal(await visible(),before)
   assert.equal(await messages(),history)
 }
 assert.deepEqual(await ok(o.from(table).update({memo:'stale'}).eq('application_id',id).eq('revision',1).select()),[])
 await ok(o.from(table).insert({application_id:manual.id,memo:'手入力テスト'}))
 console.log('CHECK private ATS permissions, concurrent edit, student record and messages unchanged')
}
const slot={...rec,application_id:id,interviewer_id:accounts.owner.id,venue:'会議室 A',starts_at:new Date(Date.now()+86400000).toISOString(),ends_at:new Date(Date.now()+88200000).toISOString()}
const add=(actor,record)=>actor.from(interviewTable).insert(record).select().single()
const visible=c=>ok(c.from(interviewTable).select('id').eq('organization_id',org))
const mine=c=>ok(c.rpc('my_interviews_v89',{p_application:id}))
for(const c of [m,guests.other,guests.operator,f,s])assert.equal((await add(c,slot)).error?.code,'42501')
assert((await add(o,{...slot,interviewer_id:accounts.other.id})).error)
const conflict=await Promise.all([add(o,slot),add(guests.recruit,slot)])
assert.equal(conflict.filter(r=>!r.error).length,1,JSON.stringify(conflict.map(r=>r.error?.code)))
assert.equal(conflict.filter(r=>r.error?.code==='23P01').length,1,JSON.stringify(conflict.map(r=>r.error?.code)))
const one=conflict.find(r=>!r.error).data
assert.equal((await visible(guests.recruit)).length,1)
for(const c of [m,guests.other,guests.operator,f,s])assert.equal((await visible(c)).length,0)
assert.equal((await mine(s))[0].venue,slot.venue)
assert.equal((await mine(m)).length,0)
const independent={...slot,application_id:manual.id,interviewer_id:accounts.recruit.id,venue:'別室'}
for(const fields of [{venue:' 会議室a '},{application_id:id},{interviewer_id:accounts.owner.id}]){
 const x=await add(o,{...independent,...fields,starts_at:new Date(+new Date(slot.starts_at)+60000).toISOString()})
 assert.equal(x.error?.code,'23P01')
}
const two=await ok(add(guests.recruit,independent))
const next=await ok(add(o,{...slot,starts_at:slot.ends_at,ends_at:new Date(+new Date(slot.ends_at)+1800000).toISOString()}))
const remove=(c,key)=>ok(c.from(interviewTable).delete().eq('id',key).select('id'))
assert.equal((await remove(m,one.id)).length,0)
for(const row of [one,two,next])assert.equal((await remove(guests.recruit,row.id)).length,1)
assert.equal((await mine(s)).length,0)
pass('interviews: manual and registered applicants, isolation, collisions, concurrent insert, adjacent slots and cancel')
const cmd=(actor,op,x={})=>actor.rpc('club_ops_v90',{org,op,x})
const runOp=(...args)=>ok(cmd(...args))
const denied=async(...args)=>assert((await cmd(...args)).error,'expected rejection '+args[1])
const recruiter=accounts.recruit.id
const held=await ok(add(o,{...slot,interviewer_id:recruiter}))
await db.query('begin')
let retained
try {
 await db.query('delete from organization_members where user_id=$1 and organization_id=$2',[recruiter,org])
 retained=(await db.query('select * from club_interviews where id=$1',[held.id])).rows[0]
}finally{await db.query('rollback')}
assert(retained && retained.interviewer_id!==recruiter,'interview lost on staff exit')
await denied(m,'assign',{id:held.id,staff:accounts.owner.id})
await runOp(o,'assign',{id:held.id,staff:accounts.owner.id})
assert.equal((await mine(s)).length,1)
await remove(o,held.id)
pass('staff departure and reassignment preserve booking')
const window90={start:slot.starts_at,end:slot.ends_at,venue:'駒場南棟'}
await denied(m,'offer',window90)
const free=await runOp(o,'offer',window90)
const opts=await runOp(s,'slots',{app:id})
assert(opts.some(v=>v.id===free))
await denied(m,'book',{id:free,app:id})
const race=await Promise.all([cmd(s,'book',{id:free,app:id}),cmd(s,'book',{id:free,app:id})])
assert.equal(race.filter(r=>!r.error).length,1)
assert((await ok(o.from('club_interviews').select().eq('id',free).single())).interviewer_id)
assert.equal((await mine(s))[0].venue,window90.venue)
assert((await ok(s.from('application_messages').select().eq('application_id',id))).some(t=>t.content.includes(window90.venue)))
await runOp(s,'cancel',{id:free,app:id})
assert.equal((await mine(s)).length,0)
const external=await ok(guests.other.rpc('club_entry_v87',{p_org:org,p_mode:'apply',p_note:'外部応募'}))
const extApp=external.application.id
assert((await runOp(guests.other,'slots',{app:extApp})).some(v=>v.id===free))
await runOp(guests.other,'book',{id:free,app:extApp})
assert.equal((await mine(s)).length,0)
await denied(s,'cancel',{id:free,app:extApp})
await runOp(guests.other,'cancel',{id:free,app:extApp})
await remove(o,free)
await denied(o,'result',{app:id,result:'accepted'})
await ok(o.from('applications').update({status:'accepted'}).eq('id',id))
await denied(m,'result',{app:id,result:'accepted'})
await runOp(o,'result',{app:id,result:'accepted'})
await denied(o,'result',{app:id,result:'accepted'})
assert.equal((await ok(s.from('application_messages').select().eq('application_id',id))).filter(t=>t.content.includes('合格')).length,1)
await ok(o.from('applications').update({status:'active'}).eq('id',id))
pass('self booking race, automatic assignment, message, cancellation, result once')
const poll=await ok(o.from('schedule_polls').insert({...rec,title:'面接練習',created_by:accounts.owner.id}).select().single())
const choice=await ok(o.from('schedule_poll_candidates').insert({poll_id:poll.id,starts_at:slot.starts_at}).select().single())
await ok(s.rpc('submit_schedule_poll_response',{p_candidate_id:choice.id,p_response:'maybe'}))
assert((await m.rpc('decide_schedule_poll_candidate',{p_candidate_id:choice.id})).error)
assert((await guests.other.rpc('submit_schedule_poll_response',{p_candidate_id:choice.id,p_response:'yes'})).error)
assert.deepEqual(await ok(guests.other.from('schedule_polls').select('id').eq('id',poll.id)),[])
console.log('SCHED OK member decision denied and other club isolated')
await denied(m,'remind',{id:poll.id})
assert((await runOp(o,'remind',{id:poll.id}))>0)
assert.equal(await runOp(o,'remind',{id:poll.id}),0)
const board=c=>runOp(c,'board')
assert.equal((await board(s)).inbox.length,0)
assert((await board(m)).inbox.some(v=>v.poll===poll.id))
await denied(m,'post',{body:'拒否'})
await runOp(o,'post',{body:'確認事項'})
const note=(await board(m)).inbox.find(v=>v.body==='確認事項')
await denied(guests.other,'ack',{id:note.id})
await runOp(m,'ack',{id:note.id})
assert((await board(o)).sent.some(v=>v.id===note.id&&v.seen))
pass('poll responders excluded, duplicate reminder blocked, acknowledgement isolated')
const claim=await runOp(m,'claim',{body:'印刷代',amount:800})
await denied(m,'approve',{id:claim})
await denied(guests.other,'board')
await denied(o,'pay',{id:claim,category:cat.id})
await runOp(f,'approve',{id:claim})
const pay=()=>cmd(f,'pay',{id:claim,category:cat.id})
assert.equal((await Promise.all([pay(),pay()])).filter(r=>!r.error).length,1)
assert.equal((await ok(o.from('finance_transactions').select().eq('amount',800))).length,1)
assert((await board(m)).claims.some(v=>v.id===claim&&v.state==='paid'))
const posted=await ok(o.from('finance_transactions').select('id').eq('amount',800).single())
assert.equal((await o.from('finance_transactions').update({amount:801}).eq('id',posted.id)).error?.message,'finance_paid_locked')
assert.equal((await o.from('finance_transactions').update({occurred_on:'2025-12-31'}).eq('id',txn.id)).error?.message,'finance_outside_period')
pass('expense approval, one ledger posting despite parallel payment')

// Local API only. No mail provider key in this isolated runner.
async function remindApi(actor,key){
 const {data:{session}}=await actor.auth.getSession()
 const r=await fetch('http://127.0.0.1:3123/api/emails/schedule-notification',{
  method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},
  body:JSON.stringify({type:'schedule_poll_reminder',pollId:poll.id,recipientId:accounts[key].id,email:accounts[key].email})
 })
 return r.ok?(await r.json()).reason:r.status
}
assert.equal(await remindApi(m,'finance'),403)
assert.equal(await remindApi(o,'owner'),403)
assert.equal(await remindApi(o,'other'),403)
assert.equal(await remindApi(o,'student'),'not_pending')
assert.equal(await remindApi(o,'member'),'resend_api_key_missing')
console.log('SCHED OK reminder API checks member, sender, outsider and completed response')
await (await import('./guest.mjs')).guest(event,accounts.other.email,pw,()=>roster(o),accounts.owner.email)
async function postToSecondClub(){
 const {token}=await ok(guests.other.from('club_invitations').insert({
   organization_id:org2,email:accounts.member.email,role:'member',invited_by:accounts.other.id
 }).select('token').single())
 assert((await ok(m.rpc('accept_organization_invitation',{p_token:token}))).ok)
 await ok(guests.other.rpc('club_ops_v90',{org:org2,op:'post',x:{body:'別団体の集合場所'}}))
}
await (await import('./browser.mjs')).test(accounts,pw,org,change,id,poll.id,()=>ok(o.from('tasks').select('*').eq('organization_id',org)),postToSecondClub)
await ok(o.rpc('decide_schedule_poll_candidate',{p_candidate_id:choice.id}))
assert.equal(await remindApi(o,'member'),'not_pending')
console.log('SCHED OK confirmed poll blocks stale API requests')
}
main().then(()=>process.exit(0)).catch(e=>{console.error(e.stack);process.exit(1)})
