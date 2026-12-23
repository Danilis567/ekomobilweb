// Local/public API bridge. Same-origin transport avoids the official portal's absent CORS headers.
const fs=require('node:fs');const fsp=require('node:fs/promises');const path=require('node:path');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const {downloadPortal}=require('./portal_download.cjs');
const CACHE=path.resolve(__dirname,'../.portal-cache');const PYTHON=process.env.PORTAL_PYTHON||'python';let job=null;let lastStarted=0;
const state={phase:'idle',message:'Henüz eşitlenmedi',checkedAt:null,error:null};
const geocoder=require('./place_search.cjs');
const {resolveEndpoint}=require('./routing_endpoints.cjs');
let snapshotDir=null,snapshotValue=null;
async function routingSnapshot(dir){if(snapshotDir!==dir){snapshotValue=JSON.parse(await fsp.readFile(path.join(dir,'snapshot.json'),'utf8'));snapshotDir=dir;}return snapshotValue;}
async function activeDir(){try{return path.join(CACHE,(await fsp.readFile(path.join(CACHE,'active'),'utf8')).trim());}catch{return null;}}
function python(script,args,onLine){return new Promise((resolve,reject)=>{const child=spawn(PYTHON,[path.join(__dirname,script),...args],{windowsHide:true,env:{...process.env,PYTHONIOENCODING:'utf-8'},stdio:['ignore','pipe','pipe']});let output='',error='';child.stdout.on('data',b=>{output+=b;onLine?.(b.toString().trim());});child.stderr.on('data',b=>error+=b);child.on('error',reject);child.on('close',code=>code===0?resolve(output):reject(Error(error||'Veri işleyici çalışmadı')));});}
function refresh(){if(job)return job;if(Date.now()-lastStarted<30000)return Promise.resolve(null);lastStarted=Date.now();state.phase='loading';state.error=null;
 job=(async()=>{try{await fsp.mkdir(CACHE,{recursive:true});const manifest=await downloadPortal(path.join(CACHE,'raw'),message=>state.message=message);const signature=crypto.createHash('sha256').update(JSON.stringify(['portal-v1',manifest.resources.map(a=>[a.id,a.uploadedAt,a.fileSize])])).digest('hex').slice(0,16);const dir=path.join(CACHE,'data-'+signature);
  if(!fs.existsSync(path.join(dir,'snapshot.json'))){state.phase='processing';await python('portal_normalize.py',[path.join(CACHE,'raw'),dir],message=>state.message=message);}
  await fsp.writeFile(path.join(CACHE,'active.tmp'),path.basename(dir));await fsp.rename(path.join(CACHE,'active.tmp'),path.join(CACHE,'active'));
  state.phase='ready';state.message='Açık veri portalıyla eşitlendi';state.checkedAt=new Date().toISOString();return dir;
 }catch(e){state.phase='error';state.error='Portal verileri şu anda güncellenemiyor. Son başarılı veri korunuyor.';state.message=state.error;console.error('Portal sync:',e.message);return null;}finally{job=null;}})();return job;}
function reply(res,status,value){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));}
async function handle(req,res,url){if(!url.pathname.startsWith('/api/transit/'))return false;
 if(req.method!=='GET'){reply(res,405,{error:'GET only'});return true;}
 const route=url.pathname.slice('/api/transit/'.length);const current=await activeDir();
 if(route==='places'){
  const q=url.searchParams.get('q')||'';
  if(q.trim().length<2||q.length>120){reply(res,400,{error:'Yer adını biraz daha açık yaz.'});return true;}
  try{reply(res,200,await geocoder.search(q));}catch{reply(res,503,{error:'Yer arama servisine erişilemiyor. Durak araması kullanılabilir.'});}return true;
 }
 if(route==='status'){reply(res,200,{...state,hasSnapshot:!!current});return true;}
 if(route==='refresh'){refresh();reply(res,202,{...state,hasSnapshot:!!current});return true;}
 if(route==='snapshot'){
  if(!current){if(!job)refresh();reply(res,state.phase==='error'?503:202,{...state,hasSnapshot:false});return true;}
  const file=path.join(current,req.headers['accept-encoding']?.includes('gzip')?'snapshot.json.gz':'snapshot.json');res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...(file.endsWith('.gz')?{'Content-Encoding':'gzip','Vary':'Accept-Encoding'}:{})});fs.createReadStream(file).pipe(res);return true;
 }
 const stop=/^stops\/([A-Za-z0-9:_-]{1,80})\/departures$/.exec(route);
 if(stop||route==='plan'){
  if(!current){reply(res,503,{error:'Tarife verisi henüz hazır değil.'});return true;}
  const args=stop?{stop:stop[1]}:{from:url.searchParams.get('from'),to:url.searchParams.get('to')};
  const validStops=value=>typeof value==='string'&&( /^geo:-?\d+(\.\d+)?:-?\d+(\.\d+)?$/.test(value)||(value.split(',').length<=24&&value.split(',').every(id=>/^[A-Za-z0-9:_-]{1,80}$/.test(id))));
  if(!stop&&(!validStops(args.from)||!validStops(args.to))){reply(res,400,{error:'Geçersiz durak kimliği'});return true;}
  if(!stop){
   const snapshot=await routingSnapshot(current),radius=url.searchParams.get('lessWalking')==='true'?400:1100;
   args.routes=snapshot.routes.map(r=>r.id);
   args.origins=resolveEndpoint(snapshot,args.from,radius);args.targets=resolveEndpoint(snapshot,args.to,radius);
   if(!Object.keys(args.origins).length||!Object.keys(args.targets).length){reply(res,200,[]);return true;}
  }
  try{const data=JSON.parse(await python('portal_query.py',[path.join(current,'timetable.sqlite'),stop?'stop':'plan',JSON.stringify(args)]));reply(res,200,data);}catch(e){reply(res,503,{error:'Tarifeli sefer bilgisi okunamadı.'});}return true;
 }
 reply(res,404,{error:'Not found'});return true;
}
module.exports={handle,refresh,state,activeDir};
