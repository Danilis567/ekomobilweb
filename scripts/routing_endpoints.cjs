// Attach real coordinates to nearby served GTFS stops. Distance is an estimate,
// never a claim that a pedestrian network or a campus gate is passable.
function distance(a,b){const r=Math.PI/180,lat=(a.lat+b.lat)/2*r;return Math.hypot((a.lat-b.lat)*111195,(a.lon-b.lon)*111195*Math.cos(lat));}
function resolveEndpoint(snapshot,key,maxWalk=1100){
 const served=new Set(snapshot.routes.flatMap(r=>r.variants.flatMap(v=>v.stops)));
 if(!key.startsWith('geo:')){
  const ids=[...new Set(key.split(','))];
  if(ids.length>24||ids.some(id=>!served.has(id)))return {};
  return Object.fromEntries(ids.map(id=>[id,0]));
 }
 const parts=key.split(':');const lat=Number(parts[1]),lon=Number(parts[2]);
 if(parts.length!==3||!Number.isFinite(lat)||!Number.isFinite(lon)||lat<40.5||lat>41.25||lon<29.25||lon>30.4)return {};
 const detourFactor=1.25,walkingMetersPerSecond=1.25;
 return Object.fromEntries(snapshot.stops.filter(s=>served.has(s.id)).map(s=>[s.id,distance({lat,lon},s)]).filter(([,d])=>d<=maxWalk).sort((a,b)=>a[1]-b[1]).slice(0,24).map(([id,d])=>[id,Math.ceil(d*detourFactor/walkingMetersPerSecond)]));
}
module.exports={resolveEndpoint,distance};
