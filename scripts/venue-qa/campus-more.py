from playwright.sync_api import sync_playwright
from pathlib import Path
with sync_playwright() as p:
 b=p.chromium.launch()
 for width in [1360,390]:
  t=b.new_page(viewport=dict(width=width,height=890))
  t.goto((Path(__file__).resolve().parents[2]/'public/tokyo-venues.html').resolve().as_uri())
  t.evaluate("localStorage.clear()"); t.reload()
  gaps=t.evaluate("""()=>{let gaps=[];unis.forEach(([name],i)=>{ $('uni').value=i; for(let k of ['公共施設','バスケ・体育館','ダンス','音楽・リハーサル']){$('use').value=k; refresh(); if(!found.length||found.some(r=>!r[21].includes(i)))gaps.push([name,k])}});return gaps}""")
  print(width,gaps)
  assert not gaps
  for q in ['青学 体育館','日大 京成大久保 ダンス','芝浦工業大学 音楽練習室','千葉大 松戸 ダンス','神奈川大学 みなとみらい 体育館']:
   t.click('#reset');t.fill('#q',q);assert t.evaluate('found.length>0'),q
  t.reload();assert t.evaluate('found.length>0 && document.documentElement.scrollWidth<=innerWidth')
