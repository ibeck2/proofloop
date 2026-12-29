const http=require('node:http')
http.createServer((req,res)=>{
const [,svc,v,...rest]=req.url.split('/'),port={auth:59999,storage:55000,rest:55300}[svc]
if(!port||v!=='v1'){res.writeHead(404);return res.end()}
const cors={'access-control-allow-origin':'http://127.0.0.1:3123','access-control-allow-methods':'GET,POST,DELETE,PATCH,PUT,OPTIONS,HEAD','access-control-allow-headers':'*','access-control-expose-headers':'*'}
if(req.method==='OPTIONS'){res.writeHead(204,{...cors,'access-control-allow-headers':req.headers['access-control-request-headers']||'*'});return res.end()}
const headers={...req.headers,host:'127.0.0.1:'+port}
if(headers.authorization==='Bearer local-fixture-only')delete headers.authorization
req.pipe(http.request({hostname:'127.0.0.1',port,method:req.method,path:'/'+rest.join('/'),headers},r=>{res.writeHead(r.statusCode,{...r.headers,...cors});r.pipe(res)}).on('error',()=>{res.writeHead(502);res.end()}))
}).listen(54321,'127.0.0.1')
