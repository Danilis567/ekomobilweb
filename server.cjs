const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const portal = require('./scripts/portal_bridge.cjs');
const root = path.resolve(__dirname, 'public');
const types = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.png':'image/png','.ttf':'font/ttf','.txt':'text/plain; charset=utf-8'};
function createServer() {
 return http.createServer(async (req,res) => {
  try {
   const url = new URL(req.url, 'http://127.0.0.1');
   if (await portal.handle(req,res,url)) return;
   if (req.method !== 'GET' && req.method !== 'HEAD') {res.writeHead(405);res.end();return;}
   let pathname;
   try {pathname=decodeURIComponent(url.pathname);} catch {res.writeHead(400);res.end();return;}
   const file=path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
   if(!file.startsWith(root+path.sep)){res.writeHead(403);res.end();return;}
   let data;
   try {data=await fs.readFile(file);} catch {res.writeHead(404);res.end('Not found');return;}
   res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache'});
   res.end(req.method==='HEAD'?undefined:data);
  } catch {
   if(!res.headersSent)res.writeHead(503,{'Content-Type':'application/json; charset=utf-8'});
   res.end(JSON.stringify({error:'Veri servisi şu anda kullanılamıyor.'}));
  }
 });
}
if(require.main===module){
 const port=Number(process.env.PORT||3010),host=process.env.HOST||'127.0.0.1';
 createServer().listen(port,host,()=>{console.log(`Ekomobil web: http://${host}:${port}/`);portal.refresh();});
}
module.exports={createServer};
