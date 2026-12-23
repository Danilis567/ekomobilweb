const test=require('node:test'),assert=require('node:assert/strict');
const {createGeocoder}=require('../scripts/place_search.cjs');
const {resolveEndpoint}=require('../scripts/routing_endpoints.cjs');
const feature=(name,lon=29.92,lat=40.82)=>({properties:{name,state:'Kocaeli',countrycode:'TR',osm_type:'W',osm_id:name},geometry:{coordinates:[lon,lat]}});
test('real place search passes coordinates, caches and merges concurrent requests',async()=>{
 let calls=0;
 const search=createGeocoder({interval:0,fetchImpl:async(url)=>{calls++;assert.equal(url.searchParams.get('q'),'Kocaeli Üniversitesi Umuttepe');return {ok:true,json:async()=>({features:[feature('Campus'),feature('Outside',27,39)]})};}});
 const [a,b]=await Promise.all([search('Umuttepe'),search('Umuttepe')]);
 assert.equal(calls,1);assert.deepEqual(a,b);assert.equal(a.length,1);assert.equal(a[0].lat,40.82);
 await search('Umuttepe');assert.equal(calls,1);
});
test('arbitrary POI search is not restricted to predefined aliases',async()=>{
 const search=createGeocoder({interval:0,fetchImpl:async(url)=>{assert.equal(url.searchParams.get('q'),'Seka Kağıt Müzesi');return {ok:true,json:async()=>({features:[feature('Seka Kağıt Müzesi')]})};}});
 assert.equal((await search('Seka Kağıt Müzesi'))[0].name,'Seka Kağıt Müzesi');
});
test('geocoder failure is not converted to invented places',async()=>{
 const search=createGeocoder({interval:0,fetchImpl:async()=>({ok:false})});
 await assert.rejects(search('Museum'));
});
test('coordinate resolution uses nearby served stops of any name, excludes distant and unserved stops',()=>{
 const snapshot={routes:[{variants:[{stops:['a','b','far']}]}],stops:[
  {id:'a',lat:40.82,lon:29.92,name:'Fakülte'},
  {id:'b',lat:40.823,lon:29.922,name:'Hastane'},
  {id:'far',lat:40.7,lon:29.92,name:'Umuttepe'},
  {id:'unused',lat:40.82,lon:29.92,name:'University'},
 ]};
 const resolved=resolveEndpoint(snapshot,'geo:40.82:29.92');
 assert.deepEqual(Object.keys(resolved),['a','b']);assert.equal(resolved.a,0);assert.ok(resolved.b>300);
 assert.deepEqual(resolveEndpoint(snapshot,'geo:91:29.9'),{});
 assert.deepEqual(resolveEndpoint(snapshot,'far'),{far:0});
});
