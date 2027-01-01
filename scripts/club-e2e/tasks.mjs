import assert from 'node:assert/strict'
export async function tasks(o,m,accounts,go,click,inspect){
 const failures=[],notices=[]
 const title='新歓会場の準備', row=(p,name=title)=>p.locator('tbody tr').filter({hasText:name}).first()
 const form=p=>p.locator('form').filter({has:p.getByPlaceholder('タスクのタイトル')})
 const field=(p,i)=>form(p).locator('select').nth(i)
 const save=async p=>{await click(p,'保存');await form(p).waitFor({state:'hidden'})}
 const open=async(p,name=title)=>{await row(p,name).click();await form(p).waitFor()}
 const close=async p=>{await p.keyboard.press('Escape');await form(p).waitFor({state:'hidden'})}
 const day=n=>new Date().toISOString().slice(0,8)+String(n).padStart(2,'0')
 const check=async(name,fn)=>{
   try{await fn();console.log('TASK OK',name)}
   catch(e){failures.push(name);console.log('TASK FAIL',name,e.stack.slice(0,650))
     for(const p of [o,m])console.log('TASK UI',(await p.locator('body').innerText()).slice(-270))
     await Promise.all([go(o,'tasks'),go(m,'tasks')])}
 }
 const wait=async(test,name)=>{
  for(let i=0;i<45;i++){if(await test())return;await new Promise(r=>setTimeout(r,100))}
  throw Error(name)
 }
 const task=async()=> (await inspect()).find(t=>t.title===title)
 for(const p of [o,m]){
   p.setDefaultTimeout(7000)
   p.on('console',x=>{if(x.type()==='error'&&!x.text().includes('net::ERR_FAILED'))console.log('TASK CONSOLE',x.text().slice(0,145))})
   p.on('response',async r=>{
    if(r.url().endsWith('/api/emails/task-notification')){
     const data=r.request().postDataJSON()
     notices.push([data.type,Object.keys(accounts).find(k=>accounts[k].email===data.email),r.status()])
    }
   })
 }
 await check('owner create + delegate',async()=>{
   await click(o,'新規タスク追加')
   await o.getByPlaceholder('タスクのタイトル').fill(title)
   await o.getByPlaceholder('補足・手順など').fill('机と椅子の確認')
   await o.getByPlaceholder('例：デザイン、広報、物品準備').fill('新歓')
   const dates=form(o).locator('input[type=date]')
   await dates.first().fill(day(14));await dates.last().fill(day(12))
   await click(o,'保存');await o.getByText('開始日は期限より後にできません').first().waitFor()
   await dates.first().fill(day(8))
   await field(o,1).selectOption('high')
   await field(o,2).selectOption(accounts.member.id)
   await field(o,3).selectOption(accounts.owner.id)
   await save(o)
   await row(m).getByText('QA member',{exact:true}).waitFor()
   assert.equal((await task()).priority,'high')
   assert.equal((await task()).reviewer_id,accounts.owner.id)
   assert.equal(await m.getByRole('button',{name:'年度アーカイブ'}).count(),0)
 })
 await check('table sort/filter + mobile progress',async()=>{
   for(const h of await o.locator('th button').all()){await h.click();await h.click()}
   await o.locator('#category-filter').selectOption('新歓')
   assert.equal(await o.locator('tbody tr').count(),1)
   await o.locator('#category-filter').selectOption('')
   await open(m)
   assert.equal(await m.getByPlaceholder('補足・手順など').inputValue(),'机と椅子の確認')
   await field(m,0).selectOption('in_progress')
   await save(m);await row(o).getByText('進行中').waitFor({timeout:18000})
 })
 await check('checklist CRUD + comment',async()=>{
   await open(m)
   for(const item of ['仮項目','機材確認']){
    await m.getByPlaceholder('項目を追加').fill(item)
    await click(m,'項目を追加');await m.getByText(item,{exact:true}).waitFor()
   }
   await m.locator('li').filter({hasText:'仮項目'}).getByLabel('削除').click()
   await m.getByText('仮項目',{exact:true}).waitFor({state:'hidden'})
   const box=m.getByRole('checkbox',{name:'機材確認'})
   await box.click();await wait(()=>box.isChecked(),'unchecked')
   await m.getByPlaceholder('コメントを追加').fill('機材を確認しました')
   await click(m,'コメントを投稿');await m.getByText('機材を確認しました',{exact:true}).waitFor()
   await close(m);await open(o)
   await o.getByText('機材を確認しました',{exact:true}).waitFor()
   assert(await o.getByRole('checkbox',{name:'機材確認'}).isChecked());await close(o)
 })
 for(const name of ['map.png','会場案内.png'])await check('file '+name,async()=>{
   await open(m)
   const buffer=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
   await m.locator('input[type=file]').setInputFiles({name,mimeType:'image/png',buffer})
   await m.getByText(name,{exact:true}).waitFor()
   await close(m);await open(o)
   const [tab]=await Promise.all([o.context().waitForEvent('page',{timeout:6500}),o.getByText(name,{exact:true}).click()])
   await tab.waitForLoadState('load')
   assert.deepEqual(await (await o.request.get(tab.url())).body(),buffer)
   await tab.close();await close(o)
   if(name==='map.png'){
     await open(m);await m.locator('li').filter({hasText:name}).getByLabel('削除').click()
     await m.getByText(name,{exact:true}).waitFor({state:'hidden'});await close(m)
   }
 })
 await check('member review request and owner completion',async()=>{
   await open(m);await field(m,0).selectOption('in_review');await save(m)
   await row(o).getByText('レビュー待ち').waitFor({timeout:18000})
   await open(o);await field(o,0).selectOption('done');await save(o)
   await m.reload();await row(m).getByText('完了').waitFor()
   await o.reload();await row(o).getByText('完了').waitFor()
   assert.equal((await task()).status,'done')
 })
 await check('notification recipient and API',async()=>{
   console.log('TASK notifications',JSON.stringify(notices))
   for(const [t,k] of [['assignee_changed','member'],['comment_added','owner'],['review_assigned','owner']])
     assert(notices.some(([type,key,status])=>type==='task_'+t&&key===k&&status===200),t)
 })
 await check('concurrent UI edit, hold and reassignment',async()=>{
   const name='共同作業テスト'
   await Promise.all([open(m,name),open(o,name)])
   await m.getByPlaceholder('補足・手順など').fill('未保存')
   await field(o,0).selectOption('on_hold')
   await field(o,2).selectOption(accounts.member.id)
   await save(o)
   await m.getByText('最新版を読み込む').waitFor({timeout:18000})
   assert(await form(m).getByRole('button',{name:'保存'}).isDisabled())
   assert.equal(await m.getByPlaceholder('補足・手順など').inputValue(),'未保存')
   m.once('dialog',d=>d.accept())
   await click(m,'最新版を読み込む')
   assert.equal(await field(m,0).inputValue(),'on_hold')
   await field(m,0).selectOption('todo');await save(m)
   await row(o,name).getByText('未対応').waitFor({timeout:18000})
 })
 await check('kanban grouping and keyboard drag',async()=>{
   await click(o,'カンバン')
   for(const axis of ['category','assignee','flat']){
     await o.locator('#swimlane-axis').selectOption(axis)
     await o.getByText(title,{exact:true}).first().waitFor()
   }
   const handle=o.locator('[data-rfd-draggable-id]').filter({hasText:'共同作業テスト'}).getByLabel('ドラッグして移動')
   await handle.focus()
   for(const key of ['Space','ArrowRight','Space']){await o.keyboard.press(key);await o.waitForTimeout(350)}
   await wait(async()=> (await inspect()).some(t=>t.title==='共同作業テスト'&&t.status==='in_progress'),'drag not persisted')
   await click(o,'表');await row(o,'共同作業テスト').getByText('進行中').waitFor()
 })
 for(const view of ['カレンダー','ガントチャート'])await check(view+' date drag',async()=>{
   await click(o,view)
   const cal=view==='カレンダー'
   if(cal){await click(o,'次の月');await click(o,'前の月')}
   const bar=o.locator(cal?'[title="'+title+'"]':'[title="完了・'+title+'"]').last()
   const edge=bar.locator(':scope > div').last()
   await edge.scrollIntoViewIfNeeded()
   const box=await edge.boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2
   const before=await task()
   await o.mouse.move(x,y);await o.mouse.down()
   await o.mouse.move(x+(cal?145:28),y,{steps:8});await o.waitForTimeout(120);await o.mouse.up()
   await wait(async()=> (await task()).due_date!==before.due_date,'due date unchanged')
   if(cal){await o.locator('[title="'+title+'"]').first().click();await form(o).waitFor();await close(o)}
   await click(o,'表')
 })
 for(const [rule,n] of [['weekly',15],['biweekly',22],['monthly',8]])await check('recurrence '+rule,async()=>{
   const name='定期-'+rule
   await click(o,'新規タスク追加');await o.getByPlaceholder('タスクのタイトル').fill(name)
   await form(o).locator('input[type=date]').last().fill(day(8))
   await field(o,4).selectOption(rule);await save(o)
   await open(o,name)
   await o.getByPlaceholder('項目を追加').fill('定例作業');await click(o,'項目を追加')
   await o.getByText('定例作業',{exact:true}).waitFor()
   await field(o,0).selectOption('done');await save(o)
   const records=(await inspect()).filter(t=>t.title===name)
   assert.equal(records.length,2)
   const next=records.find(t=>t.status==='todo')
   assert.equal(Number(next.due_date.slice(8,10)),n)
   await o.locator('tbody tr').filter({hasText:name}).filter({hasText:'未対応'}).click()
   await o.getByText('定例作業',{exact:true}).waitFor()
   assert.equal(await o.getByRole('checkbox',{name:'定例作業'}).isChecked(),false);await close(o)
 })
 await check('archive read-only restore',async()=>{
   await click(o,'年度アーカイブ');await o.getByPlaceholder('例：2026年度').fill('新歓検証')
   await click(o,'アーカイブする')
   await o.locator('#archive-view').selectOption('新歓検証')
   await open(o)
   assert(await o.getByPlaceholder('タスクのタイトル').isDisabled())
   assert.equal(await form(o).getByRole('button',{name:'保存'}).count(),0)
   await close(o);await click(o,'このアーカイブを取り消す');await click(o,'取り消す')
   await o.getByText(/現在のタスクに戻しました/).first().waitFor()
   await o.reload();await open(o)
   assert(await o.getByPlaceholder('タスクのタイトル').isEnabled())
   assert.equal(await field(o,0).inputValue(),'done')
   await o.getByText('機材を確認しました',{exact:true}).waitFor()
   await o.getByText('会場案内.png',{exact:true}).waitFor()
   assert(await o.getByRole('checkbox',{name:'機材確認'}).isChecked())
   await close(o)
 })
 for(const p of [o,m])p.setDefaultTimeout(25000)
 assert.deepEqual(failures,[])
}
