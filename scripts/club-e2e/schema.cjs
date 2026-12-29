const fs=require('fs'),c=new(require('pg').Client)(),d='../../supabase/migrations/'
let file
;(async()=>{await c.connect();await c.query('begin')
for(file of fs.readdirSync(d).filter(x=>x.endsWith('.sql')).sort()){
let sql=fs.readFileSync(d+file,'utf8')
await c.query(sql)
if(file.startsWith('010'))await c.query(fs.readFileSync('baseline.sql','utf8'))
if(file.startsWith('029'))await c.query('grant execute on function public.is_system_admin() to anon, authenticated')
}
await c.query('commit');console.log('Schema OK')
})().catch(e=>{console.log(file,e.message,e.position,e.detail);process.exitCode=1}).finally(()=>c.end())
