// Real OpenStreetMap place search via Photon. This is a prototype-sized,
// throttled upstream adapter, not an unrestricted proxy.
const BOUNDS = [29.25,40.5,30.4,41.25];
function createGeocoder({fetchImpl=fetch, base=process.env.PHOTON_API_URL||'https://photon.komoot.io/api/', interval=1100}={}) {
 const cache=new Map(), pending=new Map(); let tail=Promise.resolve(), last=0, queued=0;
 return async function search(query) {
  const q=query.trim().replace(/\s+/g,' ');
  if(q.length<2||q.length>120) throw Error('Yer adı 2–120 karakter olmalı.');
  const key=q.toLocaleLowerCase('tr-TR');
  const hit=cache.get(key); if(hit&&Date.now()-hit.time<86400000)return hit.data;
  if(pending.has(key))return pending.get(key);
  if(queued>=8)throw Error('Arama servisi meşgul. Tekrar dene.');
  queued++;
  const work=tail.catch(()=>{}).then(async()=>{
   const wait=interval-(Date.now()-last);if(wait>0)await new Promise(r=>setTimeout(r,wait));last=Date.now();
   const url=new URL(base);
   // Resolve common local shorthand through the geocoder, not a fixed stop list.
   const expanded=/^(umut\s?tepe|koü|kou)$/i.test(key)?'Kocaeli Üniversitesi Umuttepe':q;
   Object.entries({q:expanded,limit:'8',lat:'40.79',lon:'29.94',bbox:BOUNDS.join(',')}).forEach(([k,v])=>url.searchParams.set(k,v));
   const response=await fetchImpl(url,{headers:{'User-Agent':'EkomobilPrototype/1.0 (+https://github.com/Danilis567/ekomobilweb)'},signal:AbortSignal.timeout(15000)});
   if(!response.ok)throw Error('Yer arama servisine şu anda erişilemiyor.');
   const body=await response.json(); if(!Array.isArray(body.features))throw Error('Yer arama yanıtı okunamadı.');
   const seen=new Set(), data=[];
   for(const feature of body.features){
    const p=feature.properties||{},c=feature.geometry?.coordinates;
    if(!Array.isArray(c)||!Number.isFinite(c[0])||!Number.isFinite(c[1])||c[0]<BOUNDS[0]||c[0]>BOUNDS[2]||c[1]<BOUNDS[1]||c[1]>BOUNDS[3])continue;
    if(p.countrycode&&p.countrycode!=='TR')continue;
    if(p.state&&p.state!=='Kocaeli')continue;
    const id=`osm:${p.osm_type}:${p.osm_id}`;if(seen.has(id))continue;seen.add(id);
    data.push({id,name:p.name||p.street||q,address:[p.street,p.housenumber,p.district,p.city].filter((v,i,a)=>v&&a.indexOf(v)===i).join(' · '),lat:c[1],lon:c[0],category:p.osm_value||'place',source:'OpenStreetMap / Photon'});
   }
   cache.set(key,{time:Date.now(),data});if(cache.size>100)cache.delete(cache.keys().next().value);
   return data;
  }).finally(()=>{pending.delete(key);queued--;});
  pending.set(key,work);tail=work;return work;
 };
}
module.exports={createGeocoder,search:createGeocoder()};
