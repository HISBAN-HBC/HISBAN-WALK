const assert=require('node:assert/strict');
require('./buildings.js');require('./dz8-index.js');require('./atlas.js');
const fs=require('fs');
const entries=Object.values({...DZ8.packs,...HisbanAtlas.packs});assert.equal(entries.length,83);
for(const m of entries)assert.equal(require('crypto').createHash('sha256').update(fs.readFileSync(m.file)).digest('hex'),m.sha256);
const els={},saved=new Map;
global.document={baseURI:"https://localhost/walk/",getElementById:id=>els[id]??={scrollIntoView(){}}};
global.caches={open:async()=>({match:async u=>saved.get(u)?.clone(),put:async(u,r)=>saved.set(u,r)})};
const v={z:17,schedule(){},focus(){},overlaps:()=>true,line(){},ctx:{save(){},restore(){},beginPath(){},fill(){this.n=(this.n||0)+1},stroke(){}}};
const f=JSON.stringify({type:"FeatureCollection",features:[{type:"Feature",geometry:{type:"Polygon",coordinates:[[[3,36],[3.001,36],[3,36.001],[3,36]]]}}]});
(async()=>{
 ExtraBuildings.init(v);await new Promise(setImmediate);
 els.extraFile.files=[{size:f.length,text:async()=>f}];await els.extraFile.onchange();
 assert.equal(saved.size,1);ExtraBuildings.paint(v,{});assert.equal(v.ctx.n,1);
 els.extraToggle.onclick();ExtraBuildings.paint(v,{});assert.equal(v.ctx.n,1);
 delete require.cache[require.resolve('./buildings.js')];require('./buildings.js');ExtraBuildings.init(v);await new Promise(r=>setTimeout(r,100));ExtraBuildings.paint(v,{});assert.equal(v.ctx.n,2);
 assert.throws(()=>ExtraBuildings.parse({}));console.log('PASS 83 checksums, import, paint, toggle, offline restore, reject bad data')
})()
