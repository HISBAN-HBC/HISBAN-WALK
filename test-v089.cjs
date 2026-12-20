const vm=require("node:vm"),fs=require("node:fs"),A=require("node:assert/strict"),path=process.cwd(),M=require(path+"/nav-math.js"),D=require(path+"/desert-core.js"),W=require(path+"/walk.js"),V=require(path+"/validation.js");
const code=fs.readFileSync("app.js","utf8"),html=fs.readFileSync("index.html","utf8");
let now=12000000;
function harness(saved=null){
 let storage=new Map,events={},documentEvents={},elements={},callbacks={},watchCount=0,clearCount=0;
 if(saved)storage.set("hisban-walk-desert-v03",JSON.stringify(saved));
 const el=()=>({hidden:false,disabled:false,textContent:"",value:"",children:[],classList:{toggle(){}},setAttribute(k,v){this[k]=v},replaceChildren(){this.children=[]},append(b){this.children.push(b)},focus(){}});
 for(let m of html.matchAll(/id="([^"]+)"/g))elements[m[1]]=el();
 const geolocation={getCurrentPosition(s,e){callbacks.once=s},watchPosition(s,e){callbacks.fix=s;callbacks.err=e;watchCount++;return watchCount},clearWatch(){clearCount++}};
 class View{constructor(c,a,o){this.options=o;this.pack={count:()=>Promise.resolve(38)};this.pin=null;this.saveBusy=false;this.follow=true;this.z=15}focus(){}national(){}zoomBy(){}followPosition(){}update(d){this.data=d;this.options.selection(this.pin,!this.options.canSelect())}saveAll(){}}
 const document={hidden:false,getElementById:id=>elements[id],addEventListener:(k,f)=>documentEvents[k]=f,createElement:el};
 const ctx={console,NavMath:M,Desert:D,Walk:W,WalkValidation:V,WalkGuide:require("./guidance.js"),WalkMap:{View,search:()=>[{lat:29,lon:3,name:"وجهة اختبار"}]},HisbanAtlas:{places:[],packs:{}},document,navigator:{geolocation},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},isSecureContext:true,Date:{now:()=>now},performance:{now:()=>now},setTimeout:(f,t)=>{callbacks["timer"+t]=f;return 1},clearTimeout(){},setInterval:f=>callbacks.tick=f,addEventListener:(k,f)=>events[k]=f,confirm:()=>true};ctx.window=ctx;vm.createContext(ctx);vm.runInContext(code,ctx);
 const fix=(lat,lon,accuracy=5)=>callbacks.fix({coords:{latitude:lat,longitude:lon,accuracy},timestamp:now});
 const data=()=>JSON.parse(storage.get("hisban-walk-desert-v03"));
 return {elements,fix,callbacks,document,documentEvents,events,data,ctx,get watchCount(){return watchCount},get clearCount(){return clearCount},trip:()=>vm.runInContext("trip",ctx)};
}
let h=harness(),e=h.elements;
e.gps.onclick();h.fix(28,3);A.equal(e.locationState.textContent,"GPS");
now+=5000;let b=M.forward(h.trip().origin,90,12);h.fix(b.lat,b.lon);A.equal(h.trip().measurements.length,1);
h.events.offline();A.equal(h.trip().source,"gps");
now+=5000;let c=M.forward(b,180,10);h.fix(c.lat,c.lon);e.return.onclick();let gold=JSON.stringify(h.trip().returnPath);
now+=5000;let d=M.forward(c,0,10);h.fix(d.lat,d.lon);A.equal(h.trip().returnTrail.length,1);A.equal(JSON.stringify(h.trip().returnPath),gold);
console.log("PASS 1: network offline event doesn't stop GPS; actual return recorded separately");
let oldCallback=h.callbacks.fix;h.document.hidden=true;h.documentEvents.visibilitychange();A.equal(h.trip().source,"gps");now+=350;h.document.hidden=false;h.documentEvents.visibilitychange();A.equal(h.trip().source,"gps");
now+=26000;h.callbacks.tick();A.equal(h.trip().source,"lost");A.equal(e.distance.textContent,"—");A.ok(h.watchCount>=2);
oldCallback({coords:{latitude:c.lat,longitude:c.lon,accuracy:5},timestamp:now});A.equal(h.trip().source,"lost");h.fix(c.lat,c.lon);A.equal(h.trip().source,"gps");A.equal(h.trip().returnTrail.at(-1).gap,true);
console.log("PASS 2: brief hidden page doesn't pause, stale watch is restarted, old callbacks ignored");
let resumed=harness(h.data());A.equal(resumed.watchCount,1);A.equal(resumed.trip().source,"lost");A.equal(resumed.trip().status,"active");now+=1000;resumed.fix(c.lat,c.lon);A.equal(resumed.trip().source,"gps");A.equal(resumed.trip().origin.lat,28);
resumed.elements.stop.onclick();let paused=harness(resumed.data());A.equal(paused.watchCount,0);A.equal(paused.trip().status,"paused");
console.log("PASS 3: auto resume after reload, manual stop respected");
let p=harness();p.elements.gps.onclick();p.fix(28,3);p.callbacks.err({code:1});A.equal(p.trip().status,"active");now+=9000;p.callbacks.tick();A.equal(p.trip().source,"lost");let n=p.watchCount;now+=30000;p.callbacks.tick();A.equal(p.watchCount,n);p.elements.gps.onclick();A.equal(p.watchCount,n+1);p.fix(28,3);A.equal(p.trip().source,"gps");
console.log("PASS 4: permission denial doesn't masquerade as motion; manual retry recovers");
// Exercise the same device event handlers used by the deployed app, rather
// than injecting steps directly into the navigation core.
let z=harness();z.elements.gps.onclick();z.fix(28,3);
function sample(heading,a){now+=50;z.events.deviceorientationabsolute({absolute:true,alpha:(360-heading)%360,beta:0,gamma:0});z.events.devicemotion({accelerationIncludingGravity:{x:0,y:0,z:a}})}
function step(h){for(let j=0;j<16;j++)sample(h,j>=2&&j<=4?13:9.81)}
for(let j=0;j<50;j++)sample(0,9.81);
let latest=z.trip().lastFix;
for(let h of [0,90]){let start={...latest};for(let i=1;i<=60;i++){step(h);if(i%10===0){latest=M.forward(start,h,i*.8);z.fix(latest.lat,latest.lon)}}}
A.ok(z.trip().cal,JSON.stringify({legs:z.trip().legs,steps:z.trip().steps.length,reason:z.trip().reason}));
A.equal(z.elements.testGps.disabled,false);
z.elements.compareGps.onclick();let v=vm.runInContext("shadow",z.ctx);A.ok(v?.active);
let ref={...z.trip().lastFix};for(let i=1;i<=10;i++){step(90);z.callbacks.tick();if(i===5||i===10){let q=M.forward(ref,90,i*.8);z.fix(q.lat,q.lon)}}
A.ok(V.result(v).samples>=1);A.ok(V.result(v).lastDifferenceM<2);z.elements.compareGps.onclick();A.equal(v.active,false);
console.log("PASS 5a: real sensor-event comparison uses GPS only as reference");

z.elements.testGps.onclick();A.equal(z.trip().source,"pdr");let anchor={...z.trip().lastFix};
for(let i=1;i<=13;i++){step(90);z.callbacks.tick()}
A.equal(z.trip().source,"pdr");A.ok(M.inverse(anchor,z.trip().pos).distance>5);z.elements.return.onclick();for(let i=1;i<=6;i++){step(270);z.callbacks.tick()}
A.ok(z.trip().returnTrail.length>0);
z.elements.testGps.onclick();now+=1000;z.fix(z.trip().pos.lat,z.trip().pos.lon);A.equal(z.trip().source,"gps");
console.log("PASS 5: simulated real sensor events → automatic calibration → GPS-off movement → actual return → GPS restored");
let y=harness();y.elements.gps.onclick();y.fix(28,3);
function ys(h,a){now+=50;y.events.deviceorientationabsolute({absolute:true,alpha:(360-h)%360,beta:0,gamma:0});y.events.devicemotion({accelerationIncludingGravity:{x:0,y:0,z:a}})}
function ystep(h){for(let j=0;j<16;j++)ys(h,j>=2&&j<=4?13:9.81)}
for(let j=0;j<50;j++)ys(0,9.81);
let yp=y.trip().lastFix;
for(let hd of [0,90]){let a={...yp};for(let i=1;i<=100;i++){ystep(hd);if(i%10===0){yp=M.forward(a,hd,i*.8);y.fix(yp.lat,yp.lon,10)}}}
A.ok(y.trip().cal,JSON.stringify(y.trip().legs));y.callbacks.err({code:1});A.equal(y.trip().source,"pdr");
let yAnchor={...y.trip().lastFix};for(let i=1;i<=10;i++){ystep(90);y.callbacks.tick()}
A.ok(M.inverse(yAnchor,y.trip().pos).distance>5);y.elements.return.onclick();for(let i=1;i<=8;i++){ystep(270);y.callbacks.tick()}
A.ok(y.trip().returnTrail.length);y.document.hidden=true;y.documentEvents.visibilitychange();now+=2500;y.document.hidden=false;y.documentEvents.visibilitychange();A.equal(y.trip().source,"lost");
console.log("PASS 6: simulated Location denial, 10m GPS calibration, PDR outward/return, then actual sensor-stream gap freezes");
console.log("7 controller checks passed; DOM/API and sensor signals simulated.");
{
 const b=harness(),x=b.elements;
 x.gps.onclick();b.fix(30,3);
 vm.runInContext('setDest({...M.forward(trip.pos,90,180),name:"اختبار"});trip.course={bearing:0,t:Date.now(),src:"gps"};render()',b.ctx);
 A.equal(x.guide.hidden,false);A.equal(x.arrow.textContent,'→');A.equal(x.remain.textContent,'180 م');
 vm.runInContext('trip.course.bearing=180;render()',b.ctx);A.equal(x.arrow.textContent,'←');
 b.callbacks.err({code:1});A.equal(x.remain.textContent,'—');A.equal(x.arrow.textContent,'·');
 console.log('PASS live sign changes right to left then hides direction and range on permission loss');
}
{
 const b=harness(),x=b.elements;
 x.manualOpen.onclick();
 const run=code=>vm.runInContext(code,b.ctx);
 run('map.z=18;map.pin={lat:30,lon:3}');x.mapChoose.onclick();
 run('map.pin=M.forward(base,0,100)');x.mapChoose.onclick();
 function sample(angle,a){now+=50;b.events.deviceorientation({absolute:false,alpha:angle,beta:0,gamma:0});b.events.devicemotion({accelerationIncludingGravity:{x:0,y:0,z:a}})}
 for(let i=0;i<50;i++)sample(115,9.81);
 x.strideCm.value="75";x.manualGo.onclick();
 A.equal(b.trip().source,"pdr");A.equal(b.watchCount,0)
 function go(angle){for(let i=0;i<10;i++){for(let j=0;j<16;j++)sample(angle,j>=2&&j<=4?13:9.81);b.callbacks.tick()}}
 go(115);let a=b.trip().pos;A.ok(a.lat>30);go(25);A.ok(b.trip().pos.lon>a.lon)
 x.return.onclick();go(205);A.ok(b.trip().returnTrail.length>0);A.equal(b.watchCount,0);
 now+=3000;b.callbacks.tick();A.equal(b.trip().source,'lost');A.equal(b.watchCount,0);
 const c=harness(b.data());A.equal(c.watchCount,0);A.equal(c.trip().source,'lost');
 console.log('PASS no initial GPS, relative heading, turning, return, sensor gap and reload')
}
{
 const b=harness(),e=b.elements;
 e.checkSteps.onclick();
 const sample=v=>{now+=50;b.events.devicemotion({accelerationIncludingGravity:{x:0,y:0,z:v}})};
 for(let i=0;i<55;i++)sample(9.81+(i%8===0?.4:0));
 for(let i=0;i<10;i++)for(let j=0;j<13;j++)sample(j===4?10.95:9.81);
 b.callbacks.tick();A.equal(e.liveSteps.textContent,'الخطوات 10');A.equal(b.watchCount,0);A.equal(b.trip(),null);
 now+=4000;b.callbacks.tick();A.equal(e.liveState.textContent,'نتيجة الفحص');A.equal(e.liveSteps.textContent,'الخطوات 10');e.checkSteps.onclick();
 console.log("PASS no GPS, no heading, count ten then freeze")
}
for(let kind of ["denied","timeout","reconfirm"]){
 let z=harness();z.elements.gps.onclick();z.fix(36.74,3.18,10);
 function pulse(h,a){now+=50;z.events.deviceorientationabsolute({absolute:true,alpha:(360-h)%360,beta:0,gamma:0});z.events.devicemotion({accelerationIncludingGravity:{x:0,y:0,z:a}});if(now%500===0)z.callbacks.tick()}
 function walk(h){for(let i=0;i<8;i++)for(let j=0;j<14;j++)pulse(h,j>=2&&j<=4?12:9.81)}
 if(kind!=="timeout")z.callbacks.err({code:1});
 if(kind==="reconfirm"){now+=5500;z.callbacks.tick();A.equal(z.elements.restartSketch.hidden,false);z.elements.restartSketch.onclick()}
 for(let i=0;i<45;i++)pulse(90,9.81);
 walk(90);z.elements.return.onclick();walk(180);
 let k=z.trip().sketches[0];A.equal(k.out.length,9);A.equal(k.back.length,9);A.ok(k.out[8].lon>k.out[0].lon&&k.back[8].lat<k.out[8].lat);A.equal(z.trip().source,"lost");
 now+=2000;z.callbacks.tick();walk(180);A.equal(k.count,16);A.equal(harness(z.data()).trip().sketches[0].count,16);console.log("PASS",kind)
}
{
 const {View}=require('./map.js'),v=Object.create(View.prototype),colors=[];
 const ctx=new Proxy({stroke(){colors.push(this.strokeStyle)}},{get:(o,k)=>o[k]||(()=>{})});
 let p={lat:36,lon:3},q=M.forward(p,90,8),r=M.forward(q,180,7);
 Object.assign(v,{w:340,h:360,d:1,z:19,ctx,resize:()=>true,center:p,atlas:{places:[],packs:{}},data:{trip:{status:'active',source:'lost',origin:p,pos:p,measurements:[],sketches:[{out:[p,q],back:[q,r]}]}},options:{}});
 v.draw();A.ok(colors.includes('#087ead')&&colors.includes('#b87733'));console.log("PASS Canvas strokes")
}
for(const totalBack of [31,52]){
 const z=harness(),el=z.elements;
 z.elements.gps.onclick();z.fix(36.74,3.18,10);z.callbacks.err({code:1});
 function pulse(h,a){now+=50;z.events.deviceorientationabsolute({absolute:true,alpha:360-h,beta:h===-1?60:0,gamma:0});z.events.devicemotion({accelerationIncludingGravity:{x:0,y:0,z:a}});if(now%500===0)z.callbacks.tick()}
 function walk(h,n){for(let i=0;i<n;i++)for(let j=0;j<14;j++)pulse(h,j>=2&&j<=4?12:9.81)}
 for(let i=0;i<45;i++)pulse(90,9.81);
 walk(90,21);el.return.onclick();walk(270,6);
 for(let i=0;i<75;i++)pulse(-1,9.81);
 walk(180,totalBack-6);
 const k=z.trip().sketches[0];
 A.equal(k.out.length,22);A.equal(k.back.length,totalBack+1);A.equal(z.trip().walkCounts.out,21);A.equal(z.trip().walkCounts.back,totalBack);
 A.ok(k.back[6].lon<k.back[0].lon&&k.back.at(-1).lat<k.back[6].lat);
 A.ok(el.legCount.textContent.includes("عودة "+totalBack));A.equal(z.trip().source,'lost');
 console.log("PASS",el.legCount.textContent,"tilt at 6, turn, two tracks");
 const orig=JSON.stringify(k);
 let strokes=0;el.relativePlot.getContext=()=>new Proxy({stroke:()=>strokes++},{get:(o,n)=>o[n]||(()=>{})});
 walk(-1,3);walk(0,6);
 A.equal(JSON.stringify(k),orig);A.equal(z.trip().walkCounts.missing,3);A.equal(z.trip().relativeRuns[0].points.length,7);A.ok(strokes>=6);
 A.equal(harness(z.data()).trip().relativeRuns[0].points.length,7);
 console.log("PASS missing heading, relative drawing, save and reload");
}
{
 const z=harness(),el=z.elements;
 z.elements.gps.onclick();z.fix(36.74,3.18,10);
 function pulse(h,a){now+=50;z.events.deviceorientationabsolute({absolute:true,alpha:360-h,beta:h===-1?60:0,gamma:0});z.events.devicemotion({accelerationIncludingGravity:{x:0,y:0,z:a}});if(now%500===0)z.callbacks.tick()}
 function walk(h,n){for(let i=0;i<n;i++)for(let j=0;j<14;j++)pulse(h,j>=2&&j<=4?12:9.81)}
 for(let i=0;i<45;i++)pulse(90,9.81);
 A.equal(el.switchTrace.disabled,false);el.switchTrace.onclick();
 A.equal(z.trip().source,"lost");A.ok(z.trip().traceOnly);
 walk(90,240);
 z.document.hidden=true;z.documentEvents.visibilitychange();now+=300;z.document.hidden=false;z.documentEvents.visibilitychange();
 walk(180,249);
 A.equal(z.trip().sketches[0].count,489);A.equal(z.watchCount,1);A.equal(z.trip().walkCounts.out,489);
 el.return.onclick();walk(0,35);A.equal(z.trip().sketches[0].back.length,36);A.equal(z.watchCount,1);
 console.log("PASS 489 mapped estimated steps, brief visibility change, 35 return steps, no GPS re-request");
 z.document.hidden=true;z.documentEvents.visibilitychange();now+=5000;z.document.hidden=false;z.documentEvents.visibilitychange();
 for(let i=0;i<45;i++)pulse(90,9.81);
 walk(90,6);A.equal(z.trip().sketches[0].count,524);A.equal(el.pinTrace.hidden,false);A.ok(z.trip().relativeRuns.length);
 el.pinTrace.onclick();vm.runInContext("map.z=18;map.pin={lat:36.741,lon:3.181}",z.ctx);el.mapChoose.onclick();
 walk(270,10);A.equal(z.trip().sketches[1].back.length,11);
 A.equal(z.trip().sketches[1].out[0].lat,36.741);
 walk(-1,4);walk(90,35);A.equal(z.trip().walkCounts.missing,4);A.equal(z.trip().relativeRuns.at(-1).points.length,36);
 A.equal(z.trip().sketches[1].count,10);A.equal(z.watchCount,1);
 const saved=harness(z.data());A.equal(saved.watchCount,0);A.equal(saved.trip().sketches.length,2);saved.elements.gps.onclick();A.equal(saved.watchCount,1);
 console.log("PASS real gap, separate manual map segment, 4 missing directions, 35 relative, GPS opt-in after reload")
}
{
 const z=harness(),el=z.elements;
 el.destination.onclick();el.search.value='حي';el.search.oninput();el.results.children[0].onclick();
 A.ok(el.return.disabled);el.gps.onclick();A.equal(el.startAction.textContent,"إلغاء");
 const stale=z.callbacks.fix;
 vm.runInContext("denyLocation()",z.ctx);A.ok(el.notice.textContent.includes("الإذن"));A.ok(!el.gps.disabled);
 stale({coords:{latitude:30,longitude:3,accuracy:8},timestamp:now});A.ok(!z.trip());
 el.gps.onclick();z.fix(36,3,180);A.ok(el.notice.textContent.includes('180'));A.ok(el.return.disabled);
 now+=12000;z.callbacks.timer12000();z.callbacks.once({coords:{latitude:36,longitude:3,accuracy:8},timestamp:now});
 A.ok(!el.return.disabled);A.equal(z.trip().dest.name,"وجهة اختبار");el.return.onclick();A.equal(z.trip().mode,"back");
 console.log('PASS destination first, permission event before callback, late fix ignored, coarse fix rejected, one-shot fallback, return')
}
{
 const z=harness(),el=z.elements;el.gps.onclick();el.gps.onclick();A.ok(el.notice.textContent.includes("أُلغي"));
 el.gps.onclick();z.callbacks.timer60000();A.ok(el.notice.textContent.includes("لم يثبت"));A.ok(!el.gps.disabled);
 el.gps.onclick();z.callbacks.err({code:1});A.ok(el.notice.textContent.includes("الإذن"));
 el.pinTrace.onclick();vm.runInContext("map.z=18;map.pin={lat:36.74,lon:3.18}",z.ctx);el.mapChoose.onclick();
 A.equal(z.trip().origin.src,'manual');A.equal(z.trip().source,'lost');A.equal(el.return.disabled,false);el.return.onclick();A.equal(z.trip().mode,'back');
 A.equal(harness(z.data()).trip().origin.src,'manual');console.log("PASS cancel, timeout, denied, map origin, return, reload")
}
{
 const z=harness();z.elements.gps.onclick();z.fix(36,3);
 for(let i=0;i<60;i++){now+=50;z.events.deviceorientationabsolute({absolute:true,alpha:90,beta:0,gamma:0});z.events.devicemotion({accelerationIncludingGravity:{x:0,y:0,z:9.81}})}
 z.document.hidden=true;z.documentEvents.visibilitychange();
 A.equal(z.data().diagnostic.motion,60);
 const again=harness(z.data());A.equal(vm.runInContext('diagnostic.absolute',again.ctx),60);
 again.elements.reset.onclick();A.equal(again.data().diagnostic,null);
 console.log("PASS diagnostic counts persisted, restored and reset");
}
{
 const z=harness(),el=z.elements;
 A.equal(el.traceMenu.hidden,false);
 z.elements.gps.onclick();z.fix(36.74,3.18,10);
 vm.runInContext('setDest({lat:36.78,lon:3.18,name:"شمال"})',z.ctx);
 function pulse(a){now+=50;z.events.deviceorientationabsolute({absolute:true,alpha:270,beta:0,gamma:0});z.events.devicemotion({accelerationIncludingGravity:{x:0,y:0,z:a}});if(now%500===0)z.callbacks.tick()}
 for(let i=0;i<45;i++)pulse(9.81);
 el.switchTrace.onclick();
 for(let i=0;i<80;i++)for(let j=0;j<14;j++)pulse(j>=2&&j<=4?12:9.81);
 const dirs=()=>vm.runInContext("map.data.directions",z.ctx);
 A.equal(dirs().move,90);A.ok(M.ang(dirs().goal,0)<2);A.ok(el.mapBearing.textContent.includes("شرق"));
 el.return.onclick();A.ok(M.ang(dirs().goal,270)<2);A.ok(el.mapBearing.textContent.includes("الانطلاق"));
 const {View}=require('./map.js'),v=Object.create(View.prototype),angles=[];
 const ctx=new Proxy({rotate(a){angles.push(a)}},{get:(o,n)=>o[n]||(()=>{})});
 Object.assign(v,{w:340,h:360,d:1,z:19,ctx,resize:()=>true,center:dirs().pos,atlas:{places:[],packs:{}},data:vm.runInContext("map.data",z.ctx),options:{}});
 v.draw();A.ok(angles.some(a=>Math.abs(a-Math.PI/2)<.01));A.ok(angles.some(a=>Math.abs(a-3*Math.PI/2)<.01));
 for(let i=0;i<66;i++)pulse(9.81);
 A.equal(dirs().move,null);A.ok(!el.mapBearing.textContent.includes('حركة'));
 now+=2400;z.callbacks.tick();A.equal(dirs(),null);A.ok(el.mapBearing.hidden);A.equal(el.traceMenu.hidden,false);
 el.pinTrace.onclick();A.equal(el.pinCancel.hidden,false);el.pinCancel.onclick();A.equal(el.pinCancel.hidden,true);
 console.log("PASS east arrow, north target, west origin, canvas rotations, stationary, lost, map controls")
}
