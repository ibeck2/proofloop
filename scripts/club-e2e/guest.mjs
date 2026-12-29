import {launch} from './chrome.mjs'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
export async function guest(event,email,pw,roster){
 const browser=await launch()
 try{
 const base='http://127.0.0.1:3123',url=base+'/events/'+event.id+'/reserve'
 const page=await browser.newPage({viewport:{width:390,height:844}})
 page.setDefaultTimeout(30000)
 await page.route('**/*',r=>[base,'http://127.0.0.1:54321'].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
 await page.goto(url)
 const login=page.getByRole('link',{name:'ログインして予約へ'})
 await login.waitFor()
 console.log('GUEST',await page.locator('section').first().innerText())
 await page.screenshot({path:process.env.QA_SHOT||'/tmp/club-guest.png'})
 assert.equal(await page.getByRole('button',{name:'参加を予約する'}).count(),0)
 const reminder=page.getByRole('button',{name:'予約ページをカレンダーに保存'})
 assert.equal(await reminder.count(),1,'No calendar option before university email issuance')
 const dl=page.waitForEvent('download')
 await reminder.click()
 const file=await dl
 const ics=(await readFile(await file.path(),'utf8')).replace(/\r\n /g,'')
 assert(ics.includes('URL:'+url)&&ics.includes('未予約')&&!ics.includes(email))
 assert.equal((await roster()).length,0)
 console.log('PASS anonymous calendar reminder, no reservation')
 await login.click()
 await page.locator('input[type=email]').fill(email)
 await page.locator('input[type=password]').fill(pw)
 await page.locator('button[type=submit]').click()
 await page.waitForURL(url)
 await page.getByRole('button',{name:'参加を予約する'}).click()
 await page.getByRole('heading',{name:'予約済み'}).waitFor()
 assert.equal((await roster()).length,1)
 await page.reload()
 await page.getByRole('heading',{name:'予約済み'}).waitFor()
 page.once('dialog',d=>d.accept())
 await page.getByRole('button',{name:'予約を取り消す'}).click()
 await page.getByRole('button',{name:'参加を予約する'}).waitFor()
 assert.equal((await roster()).length,0)
 console.log('PASS guest login return, reserve, reload, cancellation and roster')
 }finally{await browser.close()}
}
