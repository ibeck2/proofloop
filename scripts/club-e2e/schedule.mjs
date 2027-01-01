import assert from 'node:assert/strict'
export async function schedule(o,m,accounts,go,click){
 const failures=[],mail=[],name='新歓練習会の日程',title='新歓練習会・出欠確認'
 const date=new Date(Date.now()+10*86400000).toISOString().slice(0,10)
 const at=i=>date+'T'+(14+i)+':30'
 const wait=async fn=>{for(let i=0;i<70;i++){if(await fn())return;await new Promise(r=>setTimeout(r,100))}throw Error('missing notification')}
 const test=async(label,fn)=>{
   try{await fn();console.log('SCHED OK',label)}
   catch(e){failures.push(label);console.log('SCHED FAIL',label,e.stack.slice(0,430))
     for(const p of [o,m])console.log('SCHED UI', (await p.locator('body').innerText()).replace(/\s+/g,' ').slice(-410))}
 }
 for(const p of [o,m]){
   p.setDefaultTimeout(8500)
   p.on('response',r=>{
     if(r.url().endsWith('/api/emails/schedule-notification')){
       const data=r.request().postDataJSON()
       mail.push([data.type,Object.keys(accounts).find(k=>accounts[k].email===data.email),r.status()])
     }
   })
 }
 const rows=p=>p.locator('table').first().locator('tbody tr')
 const member=p=>p.locator('table').last().locator('tbody tr').filter({hasText:'QA member'})
 const emailButton=p=>p.getByRole('button',{name:/未回答者にリマインド/})
 const response=async(p,i,mark,counts)=>{
    const tr=rows(p).nth(i)
    await tr.getByRole('button',{name:mark,exact:true}).click()
    await tr.getByText(counts,{exact:true}).waitFor()
 }
 await test('create 3 dates, remove extra, member sees same poll',async()=>{
   await go(o,'schedule');await click(o,'新しい日程調整を作成')
   await o.locator('#poll-title').fill(name)
   await o.getByPlaceholder('調整の背景や注意事項があれば入力してください').fill('第1体育館')
   for(let i=0;i<3;i++)await click(o,'候補を追加')
   await o.getByLabel('この候補を削除').last().click()
   for(let i=0;i<3;i++)await o.locator('input[type=datetime-local]').nth(i).fill(at(i))
   await click(o,'作成する')
   await o.getByText(name,{exact:true}).waitFor()
   await wait(()=>mail.some(([t,k,s])=>t==='schedule_poll_created'&&k==='member'&&s===200))
   await o.getByText(name,{exact:true}).click()
   await member(o).getByText('未読',{exact:true}).waitFor()
   await go(m,'schedule');await m.getByText(name,{exact:true}).click()
   await member(m).getByText('既読・未回答',{exact:true}).waitFor()
   assert.equal(await rows(m).count(),3)
   assert.equal(await m.getByRole('button',{name:'この候補に決定'}).count(),0)
   assert.equal(await emailButton(m).count(),0)
 })
 await test('mobile partial then complete and amend',async()=>{
   await response(m,0,'△','○0 / △1 / ×0')
   await member(m).getByText('既読・未回答',{exact:true}).waitFor()
   await response(m,1,'△','○0 / △1 / ×0')
   await response(m,2,'×','○0 / △0 / ×1')
   await response(m,0,'○','○1 / △0 / ×0')
   await m.reload();await member(m).getByText('回答済み',{exact:true}).waitFor()
 })
 await test('no stale or self reminder on open page',async()=>{
   await emailButton(o).click()
   await wait(()=>mail.some(([t])=>t==='schedule_poll_reminder'))
   await emailButton(o).last().waitFor()
   await wait(()=>emailButton(o).isEnabled())
   const sent=mail.filter(([t])=>t==='schedule_poll_reminder')
   console.log('SCHED reminder recipients',JSON.stringify(sent))
   assert.equal(sent.length,8)
   assert(sent.every(([,k,s])=>k!=='member'&&k!=='owner'&&s===200))
 })
 await test('tally, site reminder, same-day suppression',async()=>{
   await o.reload();await member(o).getByText('回答済み',{exact:true}).waitFor()
   await rows(o).first().getByText('○1 / △0 / ×0',{exact:true}).waitFor()
   await click(o,'未回答者にサイト内で通知')
   await o.getByText(/^[1-9][0-9]*人に通知しました/).waitFor()
   await click(o,'未回答者にサイト内で通知')
   await o.getByText(/^0人に通知しました/).waitFor()
 })
 await test('decide and change; single final date after reload',async()=>{
   for(const i of [1,0]){
     await rows(o).nth(i).getByRole('button',{name:'この候補に決定'}).click()
     await rows(o).nth(i).getByText('確定済み',{exact:true}).waitFor()
   }
   await m.reload();await rows(m).first().getByText('確定',{exact:true}).waitFor()
   assert.equal(await rows(m).getByText('確定',{exact:true}).count(),1)
   await go(m,'schedule')
   await m.getByRole('link',{name:new RegExp(name)}).getByText('確定済み').waitFor()
 })
 await test('no more reminders when decided',async()=>{
   await o.reload();await rows(o).first().getByText('確定済み',{exact:true}).waitFor()
   assert.equal(await emailButton(o).count(),0)
   assert.equal(await o.getByText('未回答者にサイト内で通知').count(),0)
 })
 const article=p=>p.locator('article').filter({hasText:title})
 const action=(p,label)=>article(p).getByRole('button',{name:label,exact:true}).click()
 await test('member event create, edit, QR, member-only booking',async()=>{
   await go(o,'events');await click(o,'新規イベントを作成')
   await o.getByPlaceholder('例: 春の新入生歓迎会').fill(title)
   await o.locator('input[type=datetime-local]').fill(at(0))
   await o.getByPlaceholder('イベントの詳細を入力してください').fill('室内履き持参')
   await o.getByLabel('団体メンバーのみ',{exact:true}).check()
   await click(o,'登録する')
   await action(o,'このイベントを編集')
   assert.equal(await o.locator('input[type=datetime-local]').inputValue(),at(0))
   await o.getByPlaceholder(/駒場キャンパス/).fill('第1体育館')
   await click(o,'更新する');await article(o).getByText('第1体育館').waitFor()
   await action(o,'予約用QRコード');await article(o).getByRole('img',{name:/参加予約QRコード/}).waitFor()
   const url=await article(o).getByLabel('予約URL').inputValue()
   await go(m,'events');await article(m).getByRole('link',{name:'予約ページ'}).click()
   await m.getByText('参加を予約する',{exact:true}).waitFor()
   assert.equal(m.url(),url)
   assert.equal(await m.getByRole('button',{name:'参加者リスト'}).count(),0)
 })
 await test('book cancel rebook, attendance correction and persistence',async()=>{
   await click(m,'参加を予約する');await m.getByText('予約を取り消す',{exact:true}).waitFor()
   await click(m,'予約を取り消す');await m.getByText('参加を予約する',{exact:true}).waitFor()
   await action(o,'参加者リスト')
   await article(o).getByText('予約 0人 ・ 出席 0人').waitFor()
   await click(m,'参加を予約する');await m.getByText('予約を取り消す',{exact:true}).waitFor()
   await m.reload();await m.getByText('受付用QRを表示',{exact:true}).click();await m.getByRole('img',{name:'受付用QRコード'}).waitFor()
   await o.reload();await action(o,'参加者リスト')
   const box=article(o).getByRole('checkbox',{name:/QA member/})
   for(const n of [1,0,1]){
     await box.click()
     await article(o).getByText('予約 1人 ・ 出席 '+n+'人').waitFor()
   }
   await o.reload();await action(o,'参加者リスト');await article(o).getByText('予約 1人 ・ 出席 1人').waitFor()
   await m.reload();await m.getByText('出席済み',{exact:true}).waitFor()
 })
 await test('delete test event and remove from member page',async()=>{
   o.once('dialog',d=>d.accept())
   await action(o,'このイベントを削除');await article(o).waitFor({state:'hidden'})
   await m.reload();await m.getByText('対象のイベントが見つかりません。',{exact:true}).waitFor()
 })
 assert.deepEqual(failures,[])
}
