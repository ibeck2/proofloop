import assert from 'node:assert/strict'
import ExcelJS from 'exceljs'
export async function finance(o,m,f,go,click,change){
 const failures=[]
 const test=async(label,fn)=>{
   try{await fn();console.log('FIN OK',label)}
   catch(e){failures.push(label);console.log('FIN FAIL',label,e.stack.slice(0,440));console.log('FIN UI',(await o.locator('body').innerText()).replace(/\s+/g,' ').slice(-490))}
 }
 const exact=(p,t)=>p.getByText(t,{exact:true}).first()
 const row=(p,t)=>p.locator('tbody tr').filter({has: p.getByText(t,{exact:true})})
 const dialog=p=>p.getByRole('dialog')
 const amount=p=>dialog(p).getByPlaceholder('0',{exact:true})
 const save=async p=>{await click(dialog(p),'保存');await dialog(p).waitFor({state:'hidden'})}
 const ledger=async p=>{await go(p,'finance');await exact(p,'現在残高').waitFor()}
 const add=async(p,kind,category,value,memo,day='2027-01-02')=>{
   await click(p,'取引を追加')
   const d=dialog(p)
   await click(d,kind)
   await d.locator('input[type=date]').fill(day)
   await d.locator('select').first().selectOption({label:category})
   await amount(p).fill(String(value))
   await d.getByPlaceholder('支払先・内容など').fill(memo)
 }
 const edit=async(p,t)=>{await click(row(p,t),'編集');await dialog(p).waitFor()}
 const remove=async(p,t)=>{p.once('dialog',d=>d.accept());await click(row(p,t),'削除');await row(p,t).waitFor({state:'hidden'})}
 for(const p of [o,m,f])p.setDefaultTimeout(8500)
 await change(true)
 await test('posted reimbursements and role isolation',async()=>{
   await ledger(o)
   await exact(o,'¥2,734').waitFor()
   for(const n of ['¥700','¥800'])assert.equal(await row(o,n).count(),1)
   await go(m,'finance/report');await m.getByText('この操作には担当権限が必要です').waitFor()
   await ledger(f);await exact(f,'¥2,734').waitFor()
 })
 await test('category, project and opening balance',async()=>{
   await go(o,'finance/settings')
   for(const [i,name] of [[0,'部費・会費'],[1,'支払手数料']]){
     const input=o.getByPlaceholder('新しい費目名').nth(i)
     await input.fill(name);await click(input.locator('..'),'追加')
     await o.locator('input[value="'+name+'"]').waitFor()
   }
   const project=o.getByPlaceholder('新しい事業タグ名')
   await project.fill('春の新歓');await click(o.locator('section').filter({has:project}),'追加')
   await o.getByText(/^春の新歓/).first().waitFor()
   const opening=o.locator('input[type=number]').first()
   await opening.fill('5000');await click(o,'保存')
   await exact(o,'会計期間を更新しました').waitFor()
   await ledger(o);await exact(o,'¥2,266').waitFor()
 })
 await test('save and reload budgets',async()=>{
   await go(o,'finance/budget')
   await o.getByLabel('部費・会費',{exact:true}).fill('15000')
   await o.getByLabel('交通費',{exact:true}).fill('6000')
   await click(o,'保存');await exact(o,'予算を保存しました').waitFor()
   await o.reload()
   assert.equal(await o.getByLabel('交通費',{exact:true}).inputValue(),'6000')
 })
 await test('dues income with project and second account',async()=>{
   await ledger(f)
   await add(f,'収入','部費・会費',12000,'春の会費')
   await dialog(f).locator('select').nth(1).selectOption({label:'春の新歓'})
   await save(f);await ledger(o)
   await row(o,'春の会費').getByText('春の新歓').waitFor()
   await exact(o,'¥14,266').waitFor()
 })
 await test('expense, fee, Japanese receipt, download and edit',async()=>{
   await ledger(o);await add(o,'支出','交通費',2400,'移動費')
   await dialog(o).getByPlaceholder('例: 330').fill('330')
   const buffer=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
   await dialog(o).locator('input[type=file]').setInputFiles({name:'領収書.png',mimeType:'image/png',buffer})
   await save(o);await ledger(f)
   await exact(f,'¥11,536').waitFor()
   const [tab]=await Promise.all([f.context().waitForEvent('page',{timeout:8000}),click(row(f,'移動費'),'領収書を開く')])
   await tab.waitForLoadState('load')
   assert.deepEqual(await (await f.request.get(tab.url())).body(),buffer);await tab.close()
   await edit(f,'移動費');await amount(f).fill('2500')
   await dialog(f).getByPlaceholder('例: 330').fill('220')
   await save(f);await ledger(o);await exact(o,'¥11,546').waitFor()
   assert.equal(await row(o,'移動費').getByLabel('領収書を開く').count(),1)
 })
 await test('report and downloaded Excel reconcile every running balance',async()=>{
   await go(o,'finance/report');await exact(o,'¥11,546').waitFor()
   const [dl]=await Promise.all([o.waitForEvent('download'),click(o,'Excelで出力')])
   const book=new ExcelJS.Workbook()
   await book.xlsx.readFile(await dl.path())
   const report=book.getWorksheet('収支報告書').getSheetValues().filter(Boolean)
   const lines=book.getWorksheet('出納帳').getSheetValues().filter(Boolean).slice(1)
   assert.equal(report.find(r=>r[1]==='期末残高（次期繰越）')[2],11546)
   assert.deepEqual(report.find(r=>r[1]==='部費・会費').slice(2,5),[15000,12000,3000])
   assert.equal(lines.length,6)
   let sum=5000
   for(const r of lines){sum+=Number(r[6]||0)-Number(r[7]||0);assert.equal(r[8],sum)}
   assert.equal(sum,11546)
 })
 await test('concurrent edits and delete with fee',async()=>{
   await Promise.all([ledger(o),ledger(f)])
   await Promise.all([edit(o,'移動費'),edit(f,'移動費')])
   await amount(o).fill('2600');await save(o)
   await f.getByText(/他の担当者が取引または手数料/).waitFor({timeout:18000})
   assert(await dialog(f).getByRole('button',{name:'保存'}).isDisabled())
   await click(f,'キャンセル')
   await remove(o,'移動費');await ledger(o)
   await exact(o,'¥14,266').waitFor()
   assert.equal(await row(o,'¥220').count(),0)
 })
 await test('out-of-period posting rejected',async()=>{
   await ledger(o);await add(o,'収入','部費・会費',999,'期間外','2028-01-01')
   await click(dialog(o),'保存')
   await Promise.race([row(o,'期間外').waitFor(),o.getByText(/会計期間内の日付/).first().waitFor()])
   await ledger(o);assert.equal(await row(o,'期間外').count(),0)
 })
 await test('paid expense amount remains consistent',async()=>{
   await ledger(o)
   const button=row(o,'¥700').getByRole('button',{name:'編集'})
   if(await button.isEnabled()){
     await button.click();await amount(o).fill('701')
     await click(dialog(o),'保存')
     await Promise.race([row(o,'¥701').waitFor(),o.getByText(/精算済みの立替/).first().waitFor()])
   }
   await ledger(o);assert.equal(await row(o,'¥700').count(),1)
 })
 assert.deepEqual(failures,[])
}
