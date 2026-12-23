// Public, read-only Kocaeli Open Data downloads. No login or private API routes.
const fs=require('node:fs');const fsp=require('node:fs/promises');const path=require('node:path');const {pipeline}=require('node:stream/promises');
const API='https://kavisacikveri.kocaeli.bel.tr/api/public/OpenDataPublic';
const DATASETS={gtfs:'e2a87342-d39a-4742-ae25-165e10d2bc72',smart:'a9604fe2-c723-41fd-bf74-6cea8af16a54',displays:'c7b7c933-7913-4483-937d-4760f7e5e29b',tramWindows:'19542b74-a211-44a4-b732-f7f4245fe976',tramStations:'18479bd4-c5d6-4ba8-ba91-bc925078be81',bikes:'c1008a5f-f54d-4978-8f14-c7ceea9d3586'};
const REQUIRED=['routes.txt','trips.txt','stops.txt','shapes.txt','calendar.txt','stop_times.txt'];
async function downloadPortal(cacheDir,onProgress=()=>{}){
 await fsp.mkdir(cacheDir,{recursive:true});
 const details=await Promise.all(Object.entries(DATASETS).map(async([key,id])=>{const r=await fetch(API+'/'+id,{signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('Portal catalog HTTP '+r.status);const d=await r.json();if(!Array.isArray(d.attachments))throw Error('Portal catalog schema changed');return {...d,key};}));
 const previous=JSON.parse(await fsp.readFile(path.join(cacheDir,'manifest.json'),'utf8').catch(()=>'{}'));
 const resources=[];
 for(const d of details){const chosen=d.attachments.filter(a=>d.key==='gtfs'?REQUIRED.includes(a.fileName)||a.fileName==='calendar_dates.txt':d.key==='smart'?a.fileName.endsWith('.csv'):d.key==='bikes'?a.fileName.endsWith('.json'):a.fileName.endsWith('.xlsx'));
  for(const a of chosen){if(!/^[\da-f-]{36}$/i.test(a.id)||!Number.isFinite(a.fileSize)||a.fileSize>160*1024*1024)throw Error('Invalid portal attachment');resources.push({...a,key:d.key,url:API+'/attachments/'+a.id+'/download',path:path.join(cacheDir,a.id+path.extname(a.fileName))});}}
 for(const file of REQUIRED)if(!resources.some(a=>a.key==='gtfs'&&a.fileName===file))throw Error('Missing GTFS source: '+file);
 let completed=0;
 const queue=[...resources];
 await Promise.all(Array.from({length:3},async()=>{while(queue.length){const a=queue.shift();const old=previous.resources?.find(x=>x.id===a.id);const stat=await fsp.stat(a.path).catch(()=>null);
  if(stat?.size!==a.fileSize||old&&old.uploadedAt!==a.uploadedAt){onProgress(a.fileName+' indiriliyor');const r=await fetch(a.url,{headers:{'Accept-Encoding':'br, gzip'},signal:AbortSignal.timeout(900000)});if(!r.ok)throw Error(a.fileName+' HTTP '+r.status);const temp=a.path+'.partial';try{await pipeline(r.body,fs.createWriteStream(temp));if((await fsp.stat(temp)).size!==a.fileSize)throw Error('Incomplete source: '+a.fileName);await fsp.rename(temp,a.path);}catch(e){await fsp.rm(temp,{force:true});throw e;}}
  onProgress(++completed+'/'+resources.length+' kaynak hazır');
 }}));
 const manifest={source:'https://veri.kocaeli.bel.tr/',api:API,fetchedAt:new Date().toISOString(),datasets:details.map(({key,id,title,lastUpdated,updatedAt,license})=>({key,id,title,lastUpdated,updatedAt,license})),resources};
 await fsp.writeFile(path.join(cacheDir,'manifest.json'),JSON.stringify(manifest,null,2));return manifest;
}
module.exports={downloadPortal,API,DATASETS};
if(require.main===module)downloadPortal(path.resolve(__dirname,'../.portal-cache/raw'),console.log).then(()=>console.log('Portal download complete')).catch(e=>{console.error(e.message);process.exitCode=1;});
