const fs=require('node:fs'),A=require('node:assert/strict');
global.window=global;global.document={baseURI:"https://localhost/HISBAN-WALK/",getElementById:()=>({value:""})};
const saved=new Map();global.caches={open:async()=>({match:async u=>saved.get(u)?.clone(),put:async(u,r)=>saved.set(u,r),delete:async u=>saved.delete(u)})};
let net=true,requests=0,missing=true;
global.fetch=async u=>{requests++;if(!net)throw Error("offline");const file=u.split('/').at(-1);if(missing&&file.startsWith("dz8-c"))return new Response("",{status:404});return new Response(fs.readFileSync(file))};
global.WalkMap=require('./map.js');require('./atlas.js');require('./dz8-index.js');require('./details.js');
(async()=>{
 const atlas=HisbanAtlas,v=Object.create(WalkMap.View.prototype);
 Object.assign(v,{atlas,center:{lat:36.74,lon:3.18},w:360,h:420,d:1,z:17,failed:new Set,pack:new WalkMap.PackStore(atlas),schedule(){},roadBoxes:new WeakMap,ctx:new Proxy({},{get:(o,n)=>o[n]||(()=>{})})});
 const els={};document.getElementById=id=>els[id]??={scrollIntoView(){}};
 const {execFileSync}=require('node:child_process'),dir=fs.mkdtempSync('/tmp/sntr-');
 fs.writeFileSync(dir+'/input.json',JSON.stringify({features:[{geometry:{type:"Polygon",coordinates:[[[3.21,36.75],[3.211,36.75],[3.21,36.751],[3.21,36.75]]]}}]}));
 execFileSync('python3',[process.cwd()+'/build-sntr.py','input.json'],{cwd:dir});
 const data=fs.readFileSync(dir+'/maps/SNTR.geojson','utf8');
 fs.rmSync(dir,{recursive:true});
 missing=false;let raw=data;
 const orig=fetch;global.fetch=async u=>u.endsWith('.geojson')?new Response(raw):orig(u);
 v.focus=()=>{};v.line=()=>{};v.overlaps=()=>true;
 let drawn=0;v.ctx.fill=()=>drawn++;
 const init=async()=>{delete require.cache[require.resolve('./buildings.js')];require('./buildings.js');ExtraBuildings.init(v);await new Promise(r=>setTimeout(r,80))};
 await init();await els.expandSNTR.onclick();
 console.log(els.expandResult.textContent);A.match(els.expandResult.textContent,/بنفسجي/);
 const url=new URL('./local-overture.geojson',document.baseURI).href;
 const old=saved.get(url);A.ok(old);
 raw=data.replaceAll('3.21','4.21');await els.expandSNTR.onclick();A.equal(saved.get(url),old);A.match(els.expandResult.textContent,/بقيت/);
 net=false;global.fetch=async()=>{throw Error("offline")};await init();ExtraBuildings.paint(v,{});A.equal(drawn,1);
 await els.expandSNTR.onclick();A.equal(saved.get(url),old);A.match(els.expandResult.textContent,/بقيت/);
 console.log("PASS local SNTR sample, wrong region, offline restore and fallback")
})().catch(e=>{console.error(e);process.exitCode=1})
