const fs=require('node:fs'),A=require('node:assert/strict');
global.window=global;global.document={baseURI:"https://localhost/HISBAN-WALK/",getElementById:()=>({value:""})};
const saved=new Map();global.caches={open:async()=>({match:async u=>saved.get(u)?.clone(),put:async(u,r)=>saved.set(u,r),delete:async u=>saved.delete(u)})};
let net=true,requests=0,missing=true;
global.fetch=async u=>{requests++;if(!net)throw Error("offline");const file=u.split('/').at(-1);if(missing&&file.startsWith("dz8-c"))return new Response("",{status:404});return new Response(fs.readFileSync(file))};
global.WalkMap=require('./map.js');require('./atlas.js');require('./dz8-index.js');require('./details.js');
(async()=>{
 const atlas=HisbanAtlas,v=Object.create(WalkMap.View.prototype);
 Object.assign(v,{atlas,center:{lat:36.74,lon:3.18},w:360,h:420,d:1,z:17,failed:new Set,pack:new WalkMap.PackStore(atlas),schedule(){},roadBoxes:new WeakMap,ctx:new Proxy({},{get:(o,n)=>o[n]||(()=>{})})});
 const keys=Details.areaKeys(v);console.log(keys);
 const bad=await Details.saveArea(v,keys,()=>{});A.ok(bad.errors[0].includes('404'));
 missing=false;const r=await Details.saveArea(v,keys,()=>{});A.equal(r.errors.length,0);
 net=false;requests=0;
 Details.store.loaded.clear();v.pack.loaded.clear();
 for(const id of keys)await (DZ8.packs[id]?Details.store:v.pack).load(id,false);
 console.log(Details.paint(v,v.getBounds(),true),v.detailCount,requests);
 A.ok(v.detailCount>0);A.equal(requests,0);
 const offline=await Details.saveArea(v,keys,()=>{});A.equal(offline.errors.length,0);A.equal(requests,0);
})().catch(e=>{console.error(e);process.exitCode=1})
