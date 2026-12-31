from playwright.sync_api import sync_playwright
from pathlib import Path
with sync_playwright() as p:
 b=p.chromium.launch()
 for w in [1360,390]:
  t=b.new_page(viewport={'width':w,'height':880})
  errors=[]
  t.on('pageerror',lambda e:errors.append(str(e)))
  t.goto((Path(__file__).resolve().parents[2]/'public/tokyo-venues.html').as_uri())
  t.evaluate('localStorage.clear()');t.reload();t.set_default_timeout(2200)
  t.fill('#q','慶應 日吉 会議室');assert t.evaluate('found.length>0')
  t.click('#reset')
  for i in range(19):
   t.select_option('#uni',str(i))
   assert t.evaluate('found.length>0 && found.every(r=>r[21].includes(+$("uni").value))'),i
   assert t.evaluate('document.documentElement.scrollWidth<=innerWidth'),i
   t.locator('[data-open]').first.click()
   assert t.evaluate('new URL(document.querySelector("#modal .foot a").href).searchParams.get("origin")==unis[+$("uni").value][0]')
   assert t.locator('.schoollinks').count()==1
   t.click('#close')
  t.select_option('#uni','9');t.reload();assert t.input_value('#uni')=='9'
  t.click('[data-u="公共施設"]')
  assert '照明工事' in t.inner_text('#list')
  t.click('#reset')
  for q in ['立教 音楽室','早稲田 ダンス','慶応 日吉 ピアノ','東大 柏 ダンス','千葉大 西千葉','埼大 バスケ','横国 体育館','獨協 公共施設']:
   t.fill('#q',q);assert t.evaluate('found.length>0'),q
  assert not errors,errors
  print(w,'OK')
