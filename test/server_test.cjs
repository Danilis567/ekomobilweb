const test=require('node:test'),assert=require('node:assert/strict');
const {createServer}=require('../server.cjs');
test('standalone app serves UI, map library and same-origin transit API',async()=>{
 const server=createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  const base='http://127.0.0.1:'+server.address().port;
  const page=await fetch(base+'/');assert.equal(page.status,200);assert.match(await page.text(),/Ekomobil/);
  for(const asset of ['/app.js','/style.css','/assets/leaflet.js','/assets/manrope.ttf'])assert.equal((await fetch(base+asset)).status,200);
  const status=await fetch(base+'/api/transit/status');assert.equal(status.status,200);assert.equal(typeof (await status.json()).phase,'string');
  assert.equal((await fetch(base+'/.git/config')).status,404);
  assert.equal((await fetch(base+'/server.cjs')).status,404);
 }finally{await new Promise(r=>server.close(r));}
});
