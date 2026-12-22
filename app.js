"use strict";
const $=id=>document.getElementById(id),M=NavMath,D=Desert,W=Walk,V=WalkValidation,KEY="hisban-walk-desert-v03";
let autoLocating=false,autoPoint=null;
let trip=null,dest=null,watch=null,starting=false,selecting=false,storageOK=true,gpsError="",map=null,watchToken=0,watchSince=0,permissionDenied=false,initialTimer=null,wake=null,wakePending=false,testMode=false,shadow=null,diagnostic={motion:0,absolute:0,relative:0,steps:0,gaps:0},lastTrial=null;
try{let p=JSON.parse(localStorage.getItem(KEY)||"null");if(p){trip=D.restore(p.trip);if(trip&&p.diagnostic)for(const k of Object.keys(diagnostic)){const v=p.diagnostic[k];if(Number.isSafeInteger(v)&&v>=0)diagnostic[k]=v}dest=p.dest||trip?.dest||null;lastTrial=p.lastTrial||null;if(lastTrial?.active)lastTrial={...lastTrial,active:false,reason:"أعيد فتح التطبيق؛ توقفت المقارنة."}}}catch{storageOK=false}
let detector=new W.Detector(),raw=null,lastHead=0,lastMotion=0,sensorStarted=false,sensorPermission="unknown";
let setup=false,base=null,aim=null,frame=null,manual=!!trip?.manualMode,relative=null,relativeTime=0,abs=null,absTime=0;
let previousLength=trip?.savedStride||null;
let checkOnly=false,stepStart=0,observed=0,liveMotion=[],liveAbs=[],liveRel=[];
let testLog=null,held=false;
function stopCheck(why){
 if(!checkOnly)return;
 checkOnly=false;held=true;
 const count=observed-stepStart;
 testLog.count=count;testLog.end=why;testLog.durationMs=Math.round(performance.now()-testLog.t0);
 $("checkResult").textContent="خطوات الفحص الأخير · "+count+" · "+why;
 $("liveSteps").textContent="الخطوات "+count;
 $("liveHint").textContent=why+" · انتهى العدّ. قارن النتيجة بعدد خطواتك الفعلي.";
 $("liveState").textContent="نتيجة الفحص";
 $("saveSignals").hidden=false;
 if(trip?.status==="active"&&!manual&&!permissionDenied)watchGps(true);
 render()
}
function autoEnd(){
 if(!checkOnly)return false;
 const dt=performance.now()-testLog.t0;
 if(testLog.last!=null&&dt-testLog.last>2500){stopCheck("توقفت النبضات");return true}
 if(dt>=20000){stopCheck("انتهى الوقت");return true}
 return false
}
$("finishSteps").onclick=()=>stopCheck("أوقفت الفحص");
$("saveSignals").onclick=()=>{
 if(!testLog||checkOnly)return;
 const {samples,count,durationMs,end,beats}=testLog;
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob([JSON.stringify({version:"0.8.3",columns:["elapsedMs","accelerationMagnitude"],count,durationMs,end,beats,samples})],{type:"application/json"}));
 a.download="hisban-steps.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};

function liveInfo(){
 const now=Date.now(),min=now-3000;
 for(let a of [liveMotion,liveAbs,liveRel])while(a.length&&a[0]<min)a.shift();
 const m=liveMotion.length&&now-liveMotion.at(-1)<=1000;
 const a=liveAbs.length&&now-liveAbs.at(-1)<=1200,r=liveRel.length&&now-liveRel.at(-1)<=1200;
 const show=held||checkOnly||setup||trip?.status==="active";
 $("finishSteps").hidden=!checkOnly;
 if(held&&!checkOnly){$("liveRate").textContent="";$("liveBox").hidden=false;$("checkSteps").textContent="إعادة فحص الخطوات";$("checkSteps").hidden=false;return}
 $("checkSteps").hidden=setup||starting||!!(trip&&trip.status==="active"&&trip.source!=="lost");
 $("liveBox").hidden=!show;
 if(!checkOnly)$("checkSteps").textContent="فحص الخطوات دون GPS";if(!show){$("liveRate").textContent="";return}
 const count=observed-stepStart;
 const legs=trip?.walkCounts;
 $("legCount").textContent=legs&&!checkOnly&&!setup?"ذهاب "+legs.out+" · عودة "+legs.back+(legs.missing?" · بلا اتجاه "+legs.missing:""):"";
 $("liveSteps").textContent="الخطوات "+(legs&&!checkOnly&&!setup?legs.out+legs.back:count);
 $("liveState").textContent="حركة "+(m?"✓":"—")+" · اتجاه "+(a?"مطلق":r?"نسبي":"غير متاح");
 $("liveRate").textContent="آخر 3 ثوانٍ · حركة "+liveMotion.length+" · مطلق "+liveAbs.length+" · نسبي "+liveRel.length;
 $("liveHint").textContent=!m?"لا تصل قراءات حركة حديثة. افحص الإذن وأبقِ الشاشة مفتوحة.":!detector.ready?"تهيئة العدّاد… أمسك الهاتف أفقيًا.":!a&&!r?"العدّاد جاهز. لا يوجد اتجاه صالح، ضَع الهاتف أفقيًا.":checkOnly?"امشِ بانتظام ثم توقّف. يبدأ العدّ بعد ثلاث خطوات متقاربة الإيقاع.":sketchAnchor&&trip?.source==="lost"?"أبقِ أعلى الهاتف نحو المشي. الرسم تجريبي فقط.":trip?.source==="lost"&&!setup?"العدّ مستقل عن الموقع. لتقدير المسار أكّد مكانك أدناه.":!count?"العدّاد جاهز للمشي.":"";
 $("checkSteps").textContent=checkOnly?"إنهاء فحص الخطوات":"فحص الخطوات دون GPS";
 $("checkSteps").hidden=setup||!!(trip&&trip.status==="active"&&trip.source!=="lost");
}
$("checkSteps").onclick=()=>{$("settings").open=true;$("technical").open=true;cancelPin();
 if(checkOnly){stopCheck("أوقفت الفحص");return}
 if(setup||starting||trip&&trip.status==="active"&&trip.source!=="lost")return;
 freezeSketch();held=false;testLog={samples:[],beats:[],t0:performance.now(),last:null};$("saveSignals").hidden=true;clearGps();detector.reset();checkOnly=true;stepStart=observed;$("checkResult").textContent="";enableSensors(true);render();$("liveBox").scrollIntoView?.({block:"center"});
};

function checkFrame(){
 const n=Date.now();
 if(setup)frame=n-absTime<1200&&abs!==null?'absolute':n-relativeTime<1200&&relative!==null?'relative':null;
 if(!frame)return;
 raw=frame==='absolute'?abs:relative;lastHead=frame==='absolute'?absTime:relativeTime;
}
function manualUI(){
 $('manualOpen').hidden=setup||starting||!!(trip&&trip.status==='active'&&trip.source!=='lost');
 $('manualBox').hidden=!setup;
 if(!setup)return;
 checkFrame();
 $('gps').disabled=true;$('destination').disabled=true;$('return').disabled=true;
 $('manualLast').hidden=!!base||!trip||trip.pos.src!=='gps'||trip.pos.accuracy>15;
 $('mapChoose').textContent=base?'تحديد المعلم أمامي':'تحديد موقعي هنا';
 let now=Date.now(),reason=!base?'كبّر الخريطة، حدّد مكانك ثم أكّده.':!aim?'اختر معلمًا أمامك يبعد 50 م على الأقل.':'وجّه أعلى الهاتف نحو المعلم وأبقِه أفقيًا حتى تبدأ.';
 $('manualHelp').textContent=reason;
 const msg=sensorPermission==='denied'?'إذن المستشعرات مرفوض.':!lastMotion||now-lastMotion>1000?'بانتظار مستشعر الحركة.':!detector.ready?'انتظر ثانيتين لتهيئة العدّاد.':!frame?'لا توجد قراءة اتجاه صالحة. أبقِ الهاتف أفقيًا.':'مستشعرات الحركة والاتجاه جاهزة.';
 $('manualStatus').textContent=msg;
 $('manualGo').disabled=!(base&&aim&&frame&&detector.ready&&now-lastMotion<=1000&&sensorPermission!=='denied');
}
function leaveSetup(){
 setup=false;selecting=false;map.pin=null;$('mapChoose').textContent='اعتماد النقطة كوجهة';$('destination').disabled=false;
 $('manualBox').hidden=true;$('mapSelection').hidden=true;
}
$('manualOpen').onclick=()=>{cancelPin();
 if(!map||starting||trip&&trip.status==='active'&&trip.source!=='lost')return;
 freezeSketch();clearGps();endInitial();stopTrial('بدء ضبط يدوي.');testMode=false;
 held=false;checkOnly=false;stepStart=observed;setup=true;selecting=true;base=aim=frame=null;relative=abs=null;absTime=relativeTime=0;
 $('choosePanel').hidden=true;map.pin=null;map.follow=false;
 if(trip)map.focus(trip.pos,18);
 if(previousLength)$('strideCm').value=String(Math.round(previousLength*100));
 detector.reset();raw=null;lastMotion=lastHead=0;enableSensors(true);render();$("manualBox").scrollIntoView?.({block:"start"})
};
$('manualCancel').onclick=()=>{leaveSetup();frame=null;if(trip?.status==='active'&&!manual&&!permissionDenied)watchGps(true);render()};
$('manualLast').onclick=()=>{
 if(!trip||trip.pos.src!=='gps'||trip.pos.accuracy>15||!confirm('هل أنت الآن عند آخر نقطة GPS المسجلة؟ إن تحركت، اختر موقعك على الخريطة.'))return;
 base={...M.coord(trip.pos),accuracy:Math.max(10,trip.pos.accuracy)};aim=null;map.pin=null;map.focus(base,18);render()
};
function chooseManual(){
 if(!map.pin)return;
 if(map.z<17){map.focus(map.pin,18);map.pin=null;alert('تمّ التكبير. اضغط النقطة الدقيقة من جديد.');return}
 const p=M.coord(map.pin);
 if(!base)base={...p,accuracy:10};
 else{
  let d=M.inverse(base,p);
  if(d.distance<50||d.distance>2000){alert('اختر معلمًا مرئيًا بين 50 م و2 كم.');return}
  aim=p;
 }
 map.pin=null;render();$('manualBox').scrollIntoView?.({block:'nearest'})
}
$('manualGo').onclick=()=>{
 if(!setup)return;manualUI();if($('manualGo').disabled)return;
 const length=Number($('strideCm').value)/100;
 if(!Number.isFinite(length)||length<.35||length>1.2){alert('أدخل طول خطوتك المقاس بالسنتيمتر بين 35 و120.');return}
 const t=Date.now(),p={...base,t,src:'manual',gap:!!trip},offset=M.lon(M.inverse(base,aim).bearing-raw);
 if(!trip){trip=D.newTrip(p,dest);trip.origin={...p}}
 else{
  if(trip.measurements.length+trip.returnTrail.length>=16000){alert('سجل الرحلة ممتلئ.');return}
  (trip.mode==='back'?trip.returnTrail:trip.measurements).push({...p})
 }
 Object.assign(trip,{status:'active',manualMode:true,source:'pdr',pos:p,lastFix:p,cal:{length,offset,quality:'landmark',at:t},steps:[],legs:[],calPoints:[],lastBad:t,anchorBad:false,estimated:0,budget:p.accuracy,pendingGap:false,preReturnGap:false,pdrLast:null,course:null,courseAnchor:null,reason:'',savedStride:length});
 previousLength=length;held=false;checkOnly=false;stepStart=observed;manual=true;detector.prevPeak=null;detector.peak=null;detector.armed=true;detector.steady=false;detector.period=null;detector.run=[];
 gpsError='';leaveSetup();save();render();map.follow=true;map.focus(p,18);keepAwake();
};

const fmt=m=>!Number.isFinite(m)?"—":m>=1000?(m/1000).toFixed(2)+" كم":Math.round(m)+" م";
let countersSavedAt=0;
function save(){countersSavedAt=Date.now();if(trip?.cal?.quality==="two-leg"){previousLength=trip.cal.length;trip.savedStride=previousLength}try{localStorage.setItem(KEY,JSON.stringify({trip,dest,lastTrial,diagnostic:trip?diagnostic:null}));storageOK=true}catch{storageOK=false}}
function notice(s,lost=false){$("notice").textContent=s;$("notice").classList.toggle("lost",lost)}
function sensors(){return {ready:detector.ready&&Number.isFinite(raw),motion:lastMotion,heading:lastHead}}
function breakSensors(){freezeSketch("انقطعت قراءات الحركة");
 let t=Date.now();diagnostic.gaps++;detector.reset();raw=null;lastMotion=lastHead=0;D.interrupted(trip,t);V.interrupt(shadow,t);
}
function recordedStep(t,h){diagnostic.steps++;D.addStep(trip,t,h);V.step(shadow,t,h)}
function tickTrial(now){if(!shadow)return;V.tick(shadow,now,sensors());lastTrial=V.result(shadow)}
function stopTrial(reason){if(shadow?.active)V.stop(shadow,Date.now(),reason);if(shadow)lastTrial=V.result(shadow)}
// Optional short dead-reckoning sketch. Never a fix, course or navigation input.
let sketchAnchor=null, sketchLive=null;
let relativeRun=null;
const PLACE_KEY=KEY+"-places";
let recentFixes=[],places=[],placeError=false,fastStart=null,slowStart=null,latestRide=null,beatsRide=[],candidate=null;
try{places=JSON.parse(localStorage.getItem(PLACE_KEY)||"[]");if(!Array.isArray(places))places=[]}catch{placeError=true}
function writePlaces(){
 try{localStorage.setItem(PLACE_KEY,JSON.stringify(places));placeError=false}catch{placeError=true}
}
function remember(p,label){
 if(!p)return;
 places.unshift({...p,name:label+" · "+(typeof Date==="function"?new Date(p.t||Date.now()).toLocaleString("ar-DZ"):String(p.t)),savedAt:Date.now()});
 writePlaces();
}
function lastWalk(){
 const s=trip.sketches?.at(-1),q=s?.back.at(-1)||s?.out.at(-1);
 return q&&q.t>trip.pos.t?q:trip.pos;
}
function board(){
 const end=lastWalk();
 selecting=false;$("choosePanel").hidden=true;
 remember(end,"ركوب");
 stopTrial("انتقال إلى وسيلة نقل");freezeSketch();detector.reset();cancelPin();
 trip.ride={start:Date.now(),end};recentFixes=[];fastStart=slowStart=latestRide=candidate=null;beatsRide=[];
 D.lose(trip,"توقّف تسجيل المشي أثناء النقل");save();render();
}
function arrive(p){
 const {previous=[],ride,...old}=trip;
 previous.push({...old,status:"closed",boarding:ride.end,boardingTime:ride.start});
 remember({...p,src:"gps"},"نزول");
 dest=null;shadow=null;trip=D.newTrip(p);trip.previous=previous;
 trip.arrival=p;if(previousLength)trip.savedStride=previousLength;
 recentFixes=[];fastStart=slowStart=latestRide=candidate=null;beatsRide=[];stepStart=observed;detector.reset();
 armSketch(p);if(map){map.follow=true;map.focus(p,17)}
 gpsError="";save();render();
}
function transportFix(f,speed){
 if(!trip||testMode||manual)return false;
 const riding=!!trip.ride;
 const prev=riding?latestRide:(candidate||trip.lastFix);
 if(prev&&f.t<=prev.t)return true;
 const dt=prev?(f.t-prev.t)/1000:0;
 const d=prev?M.inverse(prev,f).distance:0;
 const reliable=f.accuracy<=20;
 const direct=Number.isFinite(speed)&&speed>=0;
 recentFixes=recentFixes.filter(q=>f.t>q.t&&f.t-q.t<=6500);
 const baseFix=recentFixes[0]||prev;
 const span=baseFix?(f.t-baseFix.t)/1000:0;
 if(reliable)recentFixes.push(f);
 const fast=reliable&&(direct?speed>=4.5:span>=3&&span<=15&&M.inverse(baseFix,f).distance>Math.max(5*span,baseFix.accuracy+f.accuracy+4));
 if(!riding){
   if(!fast){candidate=fastStart=null;return false}
   if(!candidate||dt>12)fastStart=f;
   candidate=f;
   if(f.t-fastStart.t>=4000&&M.inverse(fastStart,f).distance>=15){
     board();latestRide=f;
   }
   return true;
 }
 latestRide=f;
 const slow=reliable&&(direct?speed<=2.4:dt>0&&dt<=8&&d<=2.4*dt+3);
 if(!slow||dt>10){slowStart=null;beatsRide=[]}
 if(slow&&!slowStart)slowStart=f;
 return true;
}
function walkingAgain(times){
 const n=Date.now();
 if(!slowStart||!latestRide||n-latestRide.t>4000)return;
 beatsRide=beatsRide.concat(times).filter(t=>t>=slowStart.t&&n-t<=7500);
 if(beatsRide.length>=5&&latestRide.t-slowStart.t>=4000&&n-slowStart.t<30000){
   const p=beatsRide[0]-slowStart.t<4500?slowStart:latestRide;
   arrive(p);
 }else if(beatsRide.length>=5&&latestRide.t-slowStart.t>=4000)arrive(latestRide);
}
function placeUI(){
 const riding=!!trip?.ride,active=trip?.status==="active";
 const here=active&&trip.source!=="lost"&&!riding?trip.pos:null;
 $("board").hidden=!active||manual||testMode||setup||checkOnly;
 $("board").textContent=riding?"نزلت · ابدأ المشي":"ركبت وسيلة نقل";
 $("board").disabled=riding&&(!latestRide||latestRide.accuracy>20||Date.now()-latestRide.t>4000);
 $("bookmark").disabled=!active||riding||setup;
 $("placeList").replaceChildren();
 let near=null;
 for(const p of places){
   const dist=here?M.inverse(here,p).distance:Infinity;
   if(here&&p.t===trip.arrival?.t&&dist>45)trip.leftArrival=true;
   if((p.t!==trip?.arrival?.t||trip?.leftArrival)&&dist<=30&&(!near||dist<near.dist))near={p,dist};
   const b=document.createElement("button");
   b.textContent=p.name+(p.src==="gps"?" · GPS":" · تقديري")+(here?" · "+fmt(dist):"")+" ← عودة";
   b.disabled=riding||trip?.mode==="back"||setup;
   b.onclick=()=>{setDest(p);$("places").open=false};
   $("placeList").append(b);
 }
 $("placeTitle").textContent="أماكن العودة ("+places.length+")"+(near?" · قريب من "+near.p.name+" ≈ "+fmt(near.dist):"")+(placeError?" · تعذّر الحفظ الدائم":"");
 if(riding){
   for(const id of ["return","compareGps","testGps","manualOpen","destination","checkSteps"])$(id).disabled=true;
   $("traceMenu").hidden=true;
   if(active)notice($("board").disabled?"في النقل · المشي متوقف حتى تثبيت موقع الوصول":"في النقل · ننتظر خطوات المشي أو اضغط «نزلت»");
 }else if(!setup)for(const id of ["manualOpen","destination","checkSteps"])$(id).disabled=false;
}
$("board").onclick=()=>{if(!trip?.ride)board();else if(latestRide&&Date.now()-latestRide.t<=4000&&latestRide.accuracy<=20)arrive(latestRide)};
$("bookmark").onclick=()=>{remember(lastWalk(),"عودة");render()};
$("clearPlaces").onclick=()=>{if(confirm("حذف جميع أماكن العودة المحفوظة؟")){places=[];writePlaces();render()}};

function countLegs(beats){
 trip.walkCounts??={out:0,back:0,missing:0};
 for(const b of beats){
  const back=trip.mode==="back"&&b.meta.t>trip.returnAt;
  trip.walkCounts[back?"back":"out"]++;
  if(b.meta.tilted&&Number.isFinite(b.meta.h))trip.tiltSteps=(trip.tiltSteps||0)+1;
  if(!Number.isFinite(b.meta.h))trip.walkCounts.missing++;
 }
}
function detachedStep(q){
 if(document.hidden||manual||!Number.isFinite(q.h)){relativeRun=null;return}
 if(!relativeRun){
  relativeRun={len:previousLength>=.35&&previousLength<=1.2?previousLength:.7,points:[{x:0,y:0}],start:q.t};
  const a=trip.relativeRuns??=[];a.push(relativeRun);

 }
 const pts=relativeRun.points,p=pts.at(-1),r=q.h*Math.PI/180;
 pts.push({x:p.x+Math.sin(r),y:p.y-Math.cos(r),back:trip.mode==="back"&&q.t>trip.returnAt,t:q.t});
 relativeRun.last=q.t;
 updateTrace(relativeRun,q.h,true);
}
function plotDetached(){
 const box=$("relativeBox"),run=trip?.relativeRuns?.at(-1);
 box.hidden=!run||trip.source!=="lost"||setup||checkOnly||!!sketchAnchor;
 if(box.hidden)return;
 const pts=run.points;
 $("relativeInfo").textContent=(relativeRun===run?"المقطع الحالي":"آخر مقطع محفوظ")+" · "+(pts.length-1)+" خطوة باتجاه معلوم";
 const c=$("relativePlot").getContext?.("2d");if(!c)return;
 const xs=pts.map(p=>p.x),ys=pts.map(p=>p.y);
 const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;
 const scale=Math.min(488/Math.max(w,4),192/Math.max(h,4));
 c.clearRect(0,0,560,260);c.lineCap="round";
 for(let i=0;i<pts.length;i++){
  const p=pts[i],u=280+(p.x-x-w/2)*scale,v=130+(p.y-y-h/2)*scale;
  if(i){c.lineWidth=p.back?6:10;c.strokeStyle=p.back?"#087ead":"#b87733";c.lineTo(u,v);c.stroke()}
  if(!i||i===pts.length-1){c.beginPath();c.arc(u,v,10,0,Math.PI*2);c.fillStyle=i?"#087ead":"#143737";c.fill()}
  c.beginPath();c.moveTo(u,v);
 }
}

function updateTrace(k,h,local){
 const len=local?k.len:k.stride;
 const tip=local?k.points.at(-1):k.back.at(-1)||k.out.at(-1);
 const idx=local?k.points.length-1:k.count;
 trip.stepEstimate={frame:local?'local':'map',t:k.last,heading:h,meters:idx*len,valid:true,
   pos:local?{x:tip.x*len,y:-tip.y*len}:{lat:tip.lat,lon:tip.lon}};
 if(k.reverse)retraceCue(k,local,h)
}
function retraceCue(k,local,h){
 if(!k.reverse||!globalThis.Retrace)return null;
 const point=p=>local?[p.x*k.len,-p.y*k.len]:[(p.lon-k.out[0].lon)*111320*Math.cos(k.out[0].lat*Math.PI/180),(p.lat-k.out[0].lat)*111320];
 const pts=local?k.points:k.out,tip=local?pts.at(-1):k.back.at(-1)||pts.at(-1);
 return Retrace.next(pts.slice(0,k.reverse.size).map(point),k.reverse,point(tip),h)
}
function freezeSketch(why=""){
 if(trip?.stepEstimate)trip.stepEstimate.valid=false;
 if(why&&trip&&(sketchLive||relativeRun||sketchAnchor)){
  (trip.traceGaps??=[]).push({t:Date.now(),reason:why});
  if(trip.stepEstimate)trip.stepEstimate.valid=false;
 }
 if(why&&trip&&sketchAnchor)trip.sketchStop=why;
 relativeRun=null;hiddenRunAt=null;
 sketchAnchor=null;sketchLive=null;
}
function armSketch(f){
 trip.sketchStop=f.accuracy>20?"دقة البداية أضعف من ٢٠ م":Date.now()-f.t>1500?"تثبيت البداية قديم":"";
 freezeSketch();
 if(!manual&&f.accuracy<=20&&Date.now()-f.t<=1500&&!document.hidden)sketchAnchor=f;
}
function drawSteps(){
 if(!trip||!sketchAnchor||trip.source!=="lost"||trip.status!=="active"||checkOnly||setup)return;
 const f=sketchAnchor,n=Date.now();
 if(document.hidden)return;
 if(n<f.t||document.hidden||manual||(!f.confirmed&&(trip.lastFix.t!==f.t||trip.anchorBad||trip.lastBad>f.t||trip.cal))){freezeSketch("تغيّر مرجع الرسم");return}
 if(n-lastMotion>1000&&n-f.t>4000){freezeSketch("انقطع تدفق الحركة");return}
 // Each queued step already carries its own heading. A tilt between steps is harmless.
 for(const q of trip.steps){
  if(q.t<=(sketchLive?.last??f.t)||q.t>n)continue;
  if(!sketchLive){
   const stride=previousLength>=.35&&previousLength<=1.2?previousLength:.70;
   sketchLive={stride,assumed:stride!==previousLength,last:f.t,count:0,out:[{...M.coord(f),src:"pdr"}],back:[]};
   (trip.sketches??=[]).push(sketchLive);
   if(map){map.follow=true;map.focus(f,19)}
  }
  const k=sketchLive;
  let p=k.back.at(-1)||k.out.at(-1);
  const back=trip.mode==="back"&&q.t>trip.returnAt;
  if(back&&!k.back.length)k.back.push({...p});
  (back?k.back:k.out).push({...M.forward(p,q.h,k.stride),src:"pdr",t:q.t});
  k.last=q.t;k.heading=q.h;k.count++;updateTrace(k,q.h,false);
 }
}
$("restartSketch").onclick=()=>{cancelPin();
 if(!trip||trip.source!=="lost"||manual||trip.pos.src!=="gps"||trip.pos.accuracy>20||trip.status!=="active")return;
 if(!confirm("هل تقف الآن عند آخر نقطة GPS فعلًا؟ إن تحركت فلا توافق. سيبدأ رسم جديد من هذه النقطة بخطوات تقديرية دون توجيه."))return;
 freezeSketch();enableSensors(true);detector.reset();lastMotion=lastHead=0;raw=null;
 sketchAnchor={...trip.pos,t:Date.now(),confirmed:true};trip.steps=[];stepStart=observed;
 map?.focus(trip.pos,19);if(map)map.follow=true;
 render()
};
let pinning=false;
function cancelPin(){
 if(!pinning)return;
 pinning=false;selecting=false;map.pin=null;$("mapSelection").hidden=true;
 $("mapChoose").textContent="اعتماد النقطة كوجهة";
}
function traceFrom(p){
 held=false;
 cancelPin();selecting=false;$("choosePanel").hidden=true;clearGps();stopTrial("انتقال للرسم فقط");testMode=false;
 trip.traceOnly=true;
 D.lose(trip,"رسم دون طلب الموقع");
 freezeSketch();trip.steps=[];trip.sketchStop="";
 sketchAnchor={...M.coord(p),t:Date.now(),confirmed:true};
 if(map){map.follow=true;map.focus(p,19)}
 enableSensors(true);keepAwake();save();render();
}
function canSwitch(){
 const n=Date.now();
 return trip?.source==="gps"&&trip.status==="active"&&trip.lastFix.accuracy<=20&&n>=trip.lastFix.t&&n-trip.lastFix.t<=5000&&detector.ready&&Number.isFinite(raw)&&n-lastHead<1200&&n-lastMotion<1000&&!document.hidden;
}
$("switchTrace").onclick=()=>{
 if(!canSwitch()){render();return}
 traceFrom(trip.lastFix)
};
$("pinTrace").onclick=()=>{
 if(!map||(trip&&(trip.status!=="active"||trip.source!=="lost")))return;
 if(starting){clearGps();endInitial();gpsError=""}
 if(pinning){cancelPin();render();return}
 pinning=true;selecting=true;map.follow=false;map.pin=null;
 $("choosePanel").hidden=true;$("mapChoose").textContent="أنا هنا الآن · تابع الرسم";
 render();$("atlasCanvas").scrollIntoView?.({block:"center"});
};
function acceptPin(){
 if(!pinning||!map.pin||(trip&&trip.source!=="lost"))return;
 const p=M.coord(map.pin);
 if(map.z<17){map.focus(p,18);map.pin=null;$("mapSelection").hidden=true;alert("اضغط مكانك من جديد بعد التكبير.");return}
 if(!confirm("هل تقف الآن في النقطة التي اخترتها؟ سيبدأ منها أثر تقريبي جديد. لن نصل الفجوة بالمسار القديم."))return;
 if(!trip){
  const f={...p,t:Date.now(),accuracy:null,src:"manual"};
  trip=D.newTrip(f,dest);trip.origin=trip.pos=trip.lastFix=f;trip.calPoints=[];
  trip.budget=null;detector.reset();raw=null;lastHead=lastMotion=0;stepStart=observed;
 }
 traceFrom(p)
}
function traceButtons(){
 if(pinning&&((trip&&(trip.source!=="lost"||trip.status!=="active"))||setup||checkOnly))cancelPin();
 $("pinHelp").hidden=!pinning;
 $("pinTrace").hidden=setup||checkOnly||manual||!!sketchAnchor||!!(trip&&(trip.status!=="active"||trip.source!=="lost"))||!map;
 $("pinTrace").textContent=pinning?"إلغاء تحديد مكاني":trip?"تحديد مكاني على الخريطة ومتابعة الرسم":"تحديد نقطة الانطلاق على الخريطة";
 const b=$("switchTrace");
 b.hidden=setup||checkOnly||manual||trip?.status!=="active"||trip.source!=="gps";
 b.disabled=!canSwitch();
 b.textContent=b.disabled?"انتظر تثبيتًا حديثًا بدقة ٢٠ م أو أفضل وأمسك الهاتف أفقيًا":"تابع بالخطوات دون GPS";
 if(trip?.traceOnly&&trip.status==="active")$("startLabel").textContent="استئناف GPS";
}

$("pinCancel").onclick=()=>{cancelPin();render()};
function traceMenuState(){
 const menu=$("traceMenu");
 menu.hidden=pinning||selecting||setup||checkOnly||["pinTrace","restartSketch","switchTrace"].every(id=>$(id).hidden);
 if(menu.hidden)menu.open=false;
 $("pinCancel").hidden=!pinning;
 $("pinHelp").hidden=!pinning||!!map?.pin;
}
function mapDirections(){
 const sign=$("mapBearing");sign.hidden=true;
 if(!trip||setup||pinning||selecting||checkOnly||trip.status!=="active")return null;
 const k=trip.source==="lost"?sketchLive:null;
 const pos=k?(k.back.at(-1)||k.out.at(-1)):trip.source!=="lost"?trip.pos:null;
 if(!pos)return null;
 const now=Date.now(),approx=!!k||trip.source==="pdr";
 const move=k?(now>=k.last&&now-k.last<=2500?k.heading:null):D.course(trip,now);
 const back=trip.mode==="back",target=back?(k?k.out[0]:trip.origin):dest;
 const r=target?M.inverse(pos,target):null;
 const limit=k?Math.max(20,k.count*k.stride*.55+20):Math.max(5,pos.accuracy||0);
 const goal=r&&r.distance>limit?r.bearing:null;
 const name=h=>["شمال","شمال شرق","شرق","جنوب شرق","جنوب","جنوب غرب","غرب","شمال غرب"][Math.round(M.wrap(h)/45)%8];
 const lines=[];
 if(Number.isFinite(move))lines.push("حركة "+(approx?"تقديرية ":"")+name(move));
 else if(approx)lines.push("موضع تقديري");
 if(Number.isFinite(goal))lines.push("◇ "+(back?(k?"الانطلاق للمقطع":"الانطلاق"):"الوجهة")+" · "+name(goal)+" مباشر");
 if(lines.length){sign.textContent=lines.join("\n");sign.hidden=false}
 return {pos,move,goal,approx,sketch:!!k};
}
function showSketch(){
 traceButtons();
 plotDetached();
 if(trip?.source==="lost"&&!setup&&!checkOnly&&!sketchAnchor&&!manual&&trip.status==="active"){
   const why=trip.sketchStop||"لا تتوفر نقطة حديثة متصلة بالقياسات";
   notice(why+" · "+(relativeRun?"تسجيل نسبي فقط.":"ثبّت موقعك لاستئناف الرسم على الخريطة."),true);
   $("liveHint").textContent="الموقع غير معروف. أكّد مكانك قبل متابعة الخريطة.";
 }

 $("restartSketch").hidden=pinning||!!sketchAnchor||checkOnly||setup||manual||trip?.status!=="active"||trip.source!=="lost"||trip.pos.src!=="gps"||trip.pos.accuracy>20;
 if(sketchAnchor&&trip?.source==="lost"&&!sketchLive)notice("بانتظار الخطوات والاتجاه. أبقِ الشاشة مفتوحة والهاتف أفقيًا.",true);
 if(pinning)notice("حدّد موقعك الحقيقي على الخريطة ثم أكّده. سيبدأ مقطع منفصل.",true);
 const k=sketchLive;
 if(!k||!trip||trip.source!=="lost"||setup||checkOnly)return;
 $("mapTitle").textContent="أثر الخطوات التقديري";
 $("routeNote").textContent="ذهبي للذهاب وأزرق للعودة. السهم للحركة والمعيّن للاتجاه المباشر فقط. الرسم تقديري ولا يضمن طريقًا آمنًا.";
 $("liveHint").textContent="على الخريطة · "+k.count+" خطوة · طول "+(k.assumed?"مفترض ":"محفوظ ")+Math.round(k.stride*100)+" سم";
 $("cue").textContent="تسجيل تقديري فقط";
 $("cueNote").textContent="الموقع غير مؤكد والتوجيه متوقف";
 notice("رسم تقديري فقط · يزداد الانحراف مع المسافة. أبقِ الشاشة مفتوحة.",true);
 if(raw===null||Date.now()-lastHead>1200)notice("بانتظار الاتجاه. توقّف وأمسك الهاتف أفقيًا قبل الخطوة القادمة.",true);
 if(map?.follow&&!pinning)map.followPosition(k.back.at(-1)||k.out.at(-1));
}

function tryIndependent(now=Date.now(),switching=false){if(trip?.ride)return;if(relativeRun&&now-lastMotion>1200){freezeSketch("انقطع تدفق الحركة");save()}D.refresh(trip,now,{...sensors(),allowEstimate:!manual&&!testMode&&!trip?.traceOnly&&!document.hidden,stride:previousLength},testMode||permissionDenied||(switching&&now-trip.lastFix.t>3000&&trip.steps.at(-1)?.t>trip.lastFix.t));
 if(trip?.provisional&&!sketchAnchor?.confirmed)sketchAnchor=null;
 drawSteps()}
let tilted=false,hiddenRunAt=null,lastWakeAttempt=-Infinity;
function continuity(){
 const bar=$("continuity");
 bar.hidden=trip?.status!=="active"||!!trip.ride;
 if(bar.hidden)return;
 const now=Date.now();
 const screen=wake&&!wake.released?"الشاشة نشطة":"أبقِ الشاشة مفتوحة";
 const state=!lastMotion||now-lastMotion>1000?"بانتظار الحركة":!Number.isFinite(raw)||now-lastHead>(tilted?300:1200)?"سوِّ الهاتف لاستعادة الاتجاه":tilted?"اتجاه تقديري مع الميل":"الاتجاه متاح";
 bar.textContent=screen+" · "+state;
}
function onHead(e){
 if(!checkOnly&&!setup&&trip?.status!=="active")return;
 if([e.alpha,e.beta,e.gamma].every(Number.isFinite)&&Math.abs(e.beta)<=30&&Math.abs(e.gamma)<=30){
  const list=e.absolute===true?liveAbs:liveRel;list.push(Date.now());if(list.length>2000)list.shift();
 }

 if(setup||manual&&trip?.status==="active"){
  const h=[e.alpha,e.beta,e.gamma].every(Number.isFinite)&&Math.abs(e.beta)<=30&&Math.abs(e.gamma)<=30?M.wrap(360-e.alpha):null;
  if(e.absolute===true){abs=h;absTime=Date.now();diagnostic.absolute++}
  else if(e.absolute===false){relative=h;relativeTime=Date.now();diagnostic.relative++}
  checkFrame();return;
 }
 if(!trip||trip.status!=="active")return;if(e.absolute!==true){diagnostic.relative++;return}diagnostic.absolute++;let h=W.heading(e);
 // Only the uncalibrated sketch can use the projected top edge at moderate tilt.
 tilted=h===null&&trip.traceOnly&&trip.source==="lost"&&
   [e.alpha,e.beta,e.gamma].every(Number.isFinite)&&Math.abs(e.beta)<=50&&Math.abs(e.gamma)<=45;
 if(tilted)h=M.wrap(360-e.alpha);
 if(h===null){raw=null;return}raw=h;lastHead=Date.now()}
function onMotion(e){
 if(!checkOnly&&!setup&&(!trip||trip.status!=="active"))return;
 diagnostic.motion++;let t=Date.now(),a=e.accelerationIncludingGravity;
 if(!a||![a.x,a.y,a.z].every(Number.isFinite)){breakSensors();return}
 liveMotion.push(t);if(liveMotion.length>2000)liveMotion.shift();
 if(lastMotion&&(t<lastMotion||t-lastMotion>1000))breakSensors();lastMotion=t;
 const tm=performance.now(),v=Math.hypot(a.x,a.y,a.z);
 if(autoEnd())return;
 if(checkOnly&&testLog.samples.length<6000)testLog.samples.push([Math.round(tm-testLog.t0),Math.round(v*1000)/1000]);
 const fresh=t>=lastHead&&t-lastHead<=(tilted?300:1200);
 const r=detector.push(tm,v,{t,h:raw!==null&&fresh&&(!tilted||trip?.traceOnly)?raw:null,tilted});
 if(r.gap||r.invalid){breakSensors();return}
 if(!r.beats||setup)return;
 observed+=r.beats.length;
 if(checkOnly){testLog.last=tm-testLog.t0;for(let b of r.beats)testLog.beats.push(Math.round(b.t-testLog.t0));return}
 if(!trip||trip.status!=="active")return;
 if(document.hidden)freezeSketch("حركة أثناء غياب الصفحة");
 if(trip.ride){walkingAgain(r.beats.map(b=>b.meta.t));return}
 if(candidate&&t-candidate.t<5000)return;
 countLegs(r.beats);
 if(trip.source==="lost"){
  for(const b of r.beats){
   if(!Number.isFinite(b.meta.h)){freezeSketch("خطوة بلا اتجاه صالح");continue}
   if(sketchAnchor){D.addStep(trip,b.meta.t,b.meta.h);drawSteps()}
   if(!sketchAnchor)detachedStep(b.meta);
  }
  drawSteps();save();render();return
 }
 if(!manual&&!testMode&&!trip.traceOnly&&!document.hidden&&!trip.anchorBad&&trip.lastFix.src==="gps"){
  for(const {meta:q} of r.beats){
   if(!Number.isFinite(q.h)){
    (trip.traceGaps??=[]).push({t:q.t,reason:"خطوة بلا اتجاه"});
    trip.headingGap=(trip.headingGap||0)+1;trip.course=null;
    trip.useFallback=true;trip.legs=[];trip.calPoints=[]
    V.interrupt(shadow,q.t);continue
   }
   recordedStep(q.t,q.h);
   if(trip.headingGap&&trip.steps.at(-1)?.t===q.t){trip.steps.at(-1).afterGap=trip.headingGap;trip.headingGap=null}
  }
  tryIndependent(t);save();render();return
 }
 if(r.beats.some(b=>!Number.isFinite(b.meta?.h))){freezeSketch("خطوة بلا اتجاه صالح");D.interrupted(trip,t);V.interrupt(shadow,t);return}
 for(const b of r.beats)recordedStep(b.meta.t,b.meta.h);
 save();
}
async function enableSensors(gesture=false){
 if(!sensorStarted){
  window.addEventListener("deviceorientationabsolute",onHead);window.addEventListener("deviceorientation",onHead);window.addEventListener("devicemotion",onMotion);sensorStarted=true;
 }
 if(!gesture||sensorPermission==="granted")return;
 try{
  const requests=[window.DeviceMotionEvent,window.DeviceOrientationEvent].filter(C=>typeof C?.requestPermission==="function").map(C=>C.requestPermission());const permissions=requests.length?await Promise.all(requests):[];if(permissions.some(p=>p!=="granted"))throw Error("denied");
  sensorPermission="granted";
 }catch{sensorPermission="denied"}
}
async function keepAwake(){
 if(!navigator.wakeLock||document.hidden||trip?.status!=="active"||wake||wakePending)return;
 wakePending=true;lastWakeAttempt=performance.now();
 try{let w=await navigator.wakeLock.request("screen");if(trip?.status!=="active"||document.hidden){await w.release();return}wake=w;w.addEventListener("release",()=>{if(wake===w){wake=null;continuity()}})}catch{}finally{wakePending=false;continuity()}
}
function releaseAwake(){if(wake){let w=wake;wake=null;w.release().catch(()=>{})}}
function setDest(p){++pickSerial;dest=p;if(trip)trip.dest=p;selecting=false;$("choosePanel").hidden=true;if(map)map.pin=null;save();render()}
function traceDisplay(){
 if(!trip||trip.source!=="lost"||trip.status!=="active"||setup||checkOnly||pinning)return;
 const k=sketchLive||relativeRun,est=trip.stepEstimate;
 if(!k||!est?.valid)return;
 const local=!sketchLive,valid=Date.now()-lastHead<=(tilted?300:1200)&&Number.isFinite(raw)&&Date.now()-lastMotion<=1000;
 $("locationState").textContent=local?"نسبي":"تقديري";
 $("distanceLabel").textContent="مسافة المقطع التقديرية";
 $("distance").textContent=est.meters.toFixed(1)+" م";
 const qual=!valid?"الاتجاه غير متاح":local||est.meters>100?"الثقة منخفضة":"الثقة محدودة";
 const gap=(trip.traceGaps||[]).length;
 const msg=qual+" · "+est.meters.toFixed(1)+" م · فجوات "+gap;
 $("liveHint").textContent=msg;
 if(local)notice("المسير مستمر · مقطع نسبي بعد انقطاع · لا ربط مؤكد بالموقع السابق",true);
 const c=trip.mode==="back"?retraceCue(k,local,valid?raw:null):null;
 $("guide").hidden=false;
 $("guide").classList.toggle("waiting",!c||c.dir==="none");
 $("cue").textContent=c?c.label:trip.mode==="back"?"انقطع مسار العودة":"تتبّع تقديري";
 $("arrow").textContent=c?({right:'→',left:'←',ahead:'↑',back:'↶',none:''})[c.dir]:'';
 $("cueNote").textContent=c?"إلى بداية المقطع فقط · "+qual:msg;
 $("remainLabel").textContent=c?"المتبقي التقديري":"المقطع";
 $("remain").textContent=fmt(c?c.meters:est.meters)
}
function continuationUI(){
 const panel=$("continuationPrompt");
 if(!trip||trip.status!=="active"||trip.ride||setup||checkOnly||pinning){panel.hidden=true;return}
 const old=trip.continuationPrompt,seen=trip.continuationLossSeen;
 const event=D.continuationEvent(trip,Date.now());
 panel.hidden=!event;
 if(event){
  $("continuationText").textContent=event.kind==="near"
   ?(event.estimated?"آخر تقدير قريب من نقطة الانطلاق؛ الوصول غير مؤكد.":"أنت بالقرب من نقطة الانطلاق.")
      +" تسجيل المسير مستمر. هل تريد العودة إلى الانطلاق؟"
   :"انقطع تحديد الموقع. يستمر تسجيل الخطوات المتاحة، والموقع غير مؤكد. هل تريد العودة إلى نقطة الانطلاق؟";
  if(event!==old){try{navigator.vibrate?.(120)}catch{}}
 }
 if(old!==trip.continuationPrompt||seen!==trip.continuationLossSeen)save();
}
$("continueWalk").onclick=()=>{
 if(!trip||trip.status!=="active")return;
 const switched=D.continueAfterReturn(trip);
 if(switched){const k=sketchLive||relativeRun;if(k)delete k.reverse}
 save();render()
};
$("continueReturn").onclick=()=>{
 if(!trip||trip.status!=="active")return;
 const switched=D.continueAfterReturn(trip);
 if(switched){const k=sketchLive||relativeRun;if(k)delete k.reverse}
 $("return").click();
};
function render(){
 continuity();
 liveInfo();
 const pathChoice=window.LocalPaths?.refresh(trip,dest,map,render);
 const cue=trip?.ride?null:WalkGuide.guide(trip,dest,D.course(trip,Date.now()),pathChoice);
 $("guide").classList.toggle("off",!!cue?.off);$("guide").hidden=!cue;
 window.WalkVoice?.update(cue,trip?.source==="lost"&&(sketchLive||relativeRun)?null:trip,dest);
 if(cue){$("arrow").textContent=({right:Number.isFinite(cue.turnMeters)?"↱":"→",left:Number.isFinite(cue.turnMeters)?"↰":"←",ahead:"↑",back:"↶",none:"·"})[cue.dir];$("cue").textContent=cue.label;$("cueNote").textContent=cue.note;$("remainLabel").textContent=cue.kind;$("remain").textContent=fmt(cue.meters);$("guide").classList.toggle("waiting",cue.dir==="none")}
 $("gps").disabled=false;$("startLabel").textContent=starting?"جارٍ التحديد…":trip?(trip.status==="active"&&trip.source!=="lost"?"موقع الانطلاق محفوظ":"استئناف GPS"):"اختيار المكان";
 $("destLabel").textContent=dest?.name||("اختيار المكان");$("return").disabled=!trip;$("return").setAttribute("aria-pressed",String(trip?.mode==="back"));$("mapTitle").textContent=trip?.mode==="back"?"مسار العودة المسجّل":"مسار الرحلة";
 const r=D.readiness(trip,Date.now(),sensors());
 $("testGps").hidden=!trip||trip.status!=="active";$("testGps").disabled=!testMode&&(!r.ok||!!shadow?.active);$("testGps").textContent=testMode?"إنهاء الاستقلال واستعادة GPS":"اختبار مستقل الآن — تجاهل GPS";
 $("compareGps").hidden=!trip||trip.status!=="active";$("compareGps").disabled=!shadow?.active&&(!r.ok||testMode);$("compareGps").textContent=shadow?.active?"إنهاء المقارنة وحفظ النتيجة":"اختبار مقارنة المستشعرات مع GPS";
 $("tripSummary").hidden=!trip;$("stop").hidden=!trip||trip.status!=="active";$("resume").hidden=!trip||trip.status==="active";$("reset").hidden=!trip;$("export").hidden=!trip;$("mapDownload").disabled=trip?.status==="active"||!!map?.saveBusy;
 if(trip){
  const target=trip.mode==="back"?trip.origin:dest;
  $("distanceLabel").textContent=trip.mode==="back"?"إلى الانطلاق (مباشر)":"إلى الوجهة (مباشر)";
  $("distance").textContent=target&&trip.source!=="lost"?fmt(M.inverse(trip.pos,target).distance):"—";
  $("locationState").textContent=trip.source==="gps"?"GPS":trip.source==="pdr"?"مستشعرات فقط":"غير معروف";
  let now=Date.now(),freshMotion=now-lastMotion<=1000&&lastMotion>0,freshHeading=now-lastHead<=1200&&lastHead>0&&raw!==null;
  $("sensor").textContent=sensorPermission==="denied"?"إذن المستشعرات مرفوض.":!freshMotion?"لا تصل بيانات الحركة؛ افحص إذن المستشعرات.":!freshHeading?"لا يصل اتجاه مطلق صالح؛ امسك الهاتف أفقيًا.":!detector.ready?"تهيئة العدّاد، انتظر ثانيتين.":trip.cal?"اكتملت المعايرة التجريبية؛ لا تضمن الدقة.":"معايرة: "+(trip.legs.length? "اتجاه أول مقبول؛ يلزم اتجاه مختلف":"لم يُقبل مقطع بعد")+". امشِ مستقيمًا 35–90 م بحسب جودة GPS.";
  let age=Math.max(0,Math.round((now-trip.lastFix.t)/1000));
  $("trackingInfo").textContent=(trip.source==="gps"?"آخر تثبيت "+age+" ث · دقة معلنة "+Math.round(trip.lastFix.accuracy)+" م":trip.source==="pdr"?"تقدير من "+Math.round(trip.estimated)+" م من المشي · GPS غائب منذ "+age+" ث":"آخر تثبيت قبل "+age+" ث")+(trip.cal?" · المعايرة جاهزة":" · المعايرة غير مكتملة");
  $("trackingInfo").hidden=false;
  $("readiness").hidden=false;$("readiness").textContent=(r.ok?"✓ جاهز للاختبار المستقل":trip.source==="pdr"?"التقدير المستقل جارٍ · المسافة المحسوبة "+Math.round(trip.estimated)+" م":r.reason);
  $("readiness").classList.toggle("ready",r.ok||trip.source==="pdr");
  $("sensorCounters").textContent="عينات الحركة "+diagnostic.motion+" · اتجاه مطلق "+diagnostic.absolute+" · اتجاه نسبي "+diagnostic.relative+" · خطوات دخلت محرك الملاحة "+diagnostic.steps+" · انقطاعات "+diagnostic.gaps;
  $("compareResult").hidden=!lastTrial;
  if(lastTrial){let v=lastTrial;$("compareResult").textContent=(v.active?"المقارنة جارية":"نتيجة آخر مقارنة")+" · "+v.distanceM.toFixed(1)+" م تقديرًا · "+v.samples+" قراءة مقارنة"+(v.samples?" · آخر فرق "+v.lastDifferenceM.toFixed(1)+" م · أكبر فرق "+v.maxDifferenceM.toFixed(1)+" م · دقة GPS المعلنة "+v.lastReferenceAccuracyM.toFixed(1)+" م":" · لا توجد مقارنة كافية بعد.")+(v.reason?" · "+v.reason:"");}

  $("routeNote").textContent=trip.mode==="back"?"ذهبي: طريق الذهاب المحفوظ. أزرق: حركة العودة الجديدة. المتقطع تقديري، والفجوات غير مسجلة.":"الخط الأخضر سجل الذهاب؛ المتقطع تقديري. السهم (عند ظهوره) اتجاه الحركة، وليس أمرًا بتغيير المسار.";
  if(shadow?.active) $("routeNote").textContent+=" البنفسجي: تقدير المقارنة المستقل.";
  if(manual){
   $("testGps").hidden=$("compareGps").hidden=true;
   $("startLabel").textContent="استئناف GPS";
   $("trackingInfo").textContent=trip.source==="pdr"?"تقدير من خطواتك واتجاه الهاتف · "+trip.steps.length+" خطوة":"آخر موضع محفوظ فقط";
   $("readiness").textContent=trip.source==="pdr"?"المسافة التقديرية "+fmt(trip.estimated):"يلزم تأكيد موقعك الحالي من جديد.";
   $("sensor").textContent=trip.source==="pdr"?"اتجاه مضبوط بمعلم مرئي.":"توقفت القياسات أو انتهت مدة التقدير.";
  }
  if(testMode) $("trackingInfo").textContent="اختبار فقد GPS · "+$("trackingInfo").textContent;
  if(checkOnly)notice("فحص العدّاد فقط · المسار لا يتغير.");
  else if(!storageOK)notice("تعذر حفظ الرحلة على الهاتف. لا تعتمد على السجل.",true);
  else if(trip.source==="lost"&&trip.sketches?.length&&!sketchLive)notice("توقّف الرسم التقديري. ثبّت موقعك من جديد. الأثر السابق محفوظ.",true);
  else if(trip.source==="lost"&&(manual||permissionDenied))notice((manual?"توقف تقدير المشي.":"الموقع غير متاح أو الإذن مرفوض.")+" المسار محفوظ. حدّد مكانك يدويًا أو فعّل الموقع واضغط انطلاق.",true);
  else if(trip.source==="lost")notice((gpsError?gpsError+" · ":"")+(trip.reason||"الموقع الحالي غير معروف؛ المسار محفوظ."),true);
  else if(trip.source==="pdr"&&trip.provisional)notice(trip.headingGap?"انتظار الاتجاه · آخر تقدير محفوظ":"موقع تقديري · "+trip.estimated.toFixed(1)+" م منذ آخر تثبيت · خطوة "+Math.round(100*trip.provisional.length)+" سم · هامش تقديري "+fmt(trip.budget),true);
  else if(trip.source==="pdr"&&manual)notice("مشي تقديري من نقطة يدوية · دون GPS · أبقِ الشاشة مفتوحة.",true);
  else if(trip.source==="pdr")notice((testMode?"GPS متجاهَل عمدًا":"GPS غير متاح")+" · التتبع بالمستشعرات فقط (تقديري محدود).",true);
  else notice(trip.mode==="back"?"العودة إلى نقطة الانطلاق · المسار الذهبي": "الانطلاق محفوظ · تسجيل مسار المشي");
 } else { $("readiness").hidden=true;$("compareResult").hidden=!lastTrial;$("trackingInfo").hidden=true;if(!starting)notice(gpsError||"ثبّت الانطلاق بـ GPS، ثم اختر وجهتك.",!!gpsError);}
 manualUI();if(checkOnly)notice("فحص العدّاد فقط · المسار لا يتغير.");if(setup)notice("تحديد يدوي · لن يطلب التطبيق موقع الهاتف.");
 showSketch();traceMenuState();startupView();traceDisplay();
 if(map){map.update({directions:mapDirections(),autoPoint:!trip&&!setup&&!pinning&&!selecting?autoPoint:null,manualBase:setup?base:null,manualAim:setup?aim:null,origin:trip?.origin||null,dest,trip,shadow:shadow?.active?shadow.estimate:null,bearing:D.course(trip,Date.now())});if(!setup&&trip&&trip.source!=="lost"&&map.follow)map.followPosition(trip.pos)}
 placeUI();continuationUI();
 if(!storageOK&&trip)notice("تعذّر حفظ السجل على الهاتف. صدّر الرحلة قبل إغلاق الصفحة.",true);
}
let startedAt=0,fixDetail="",attempts=0;
let geoState=null;
function initGeo(){
 const state=geoState={permission:"غير معروف",entries:{},count:0,preview:null};
 try{navigator.permissions?.query({name:"geolocation"}).then(p=>{
  if(geoState!==state)return;
  state.permission=({granted:"مسموح",prompt:"بانتظار الموافقة",denied:"مرفوض"})[p.state]||"غير معروف";
  showGeo()
 }).catch(()=>{})}catch{}
}
function showGeo(){
 const panel=$("geoPanel"),state=geoState;
 panel.hidden=!state||!!trip||setup||checkOnly||pinning||(!starting&&!gpsError);
 if(panel.hidden)return;
 const p=state.preview,age=p?Math.round((Date.now()-p.t)/1000):null;
 $("geoReport").textContent="إذن المتصفح "+(permissionDenied?"مرفوض":state.permission)+" · القراءات "+state.count+"\n"+
 Object.entries(state.entries).map(([k,v])=>k+" — "+v).join("\n")+
 (p?"\nآخر قراءة تقريبية ±"+Math.ceil(p.accuracy)+" م · عمرها "+age+" ث":"");
 $("geoManual").hidden=!map;
 $("geoRetry").hidden=starting&&Date.now()-startedAt<15000;
}
$("geoRetry").onclick=()=>{if(trip||setup||checkOnly)return;if(starting){clearGps();endInitial()}beginGps()};
$("geoManual").onclick=()=>{
 if(!map||trip||pinning||setup||checkOnly)return;
 const p=geoState?.preview;
 if(starting){clearGps();endInitial()}
 gpsError="";geoState=null;showGeo();
 if(p&&Date.now()-p.t<=60000&&Date.now()>=p.t&&p.accuracy<=2000)map.focus(p,p.accuracy<150?17:14);
 $("pinTrace").click()
};
function clearGps(){
 ++watchToken;
 if(watch!==null){try{navigator.geolocation.clearWatch(watch)}catch{}watch=null}
}
function endInitial(){
 if(initialTimer!==null){clearTimeout(initialTimer);initialTimer=null}
 starting=false;autoLocating=false;
}
function watchGps(force=false){
 if(trip?.traceOnly||checkOnly||setup||manual||document.hidden||permissionDenied||testMode||(!starting&&trip?.status!=="active"))return;
 if(!navigator.geolocation||!window.isSecureContext){gpsError="يتطلب تحديد الموقع HTTPS وإذن الموقع.";render();return}
 if(watch!==null&&!force)return;
 clearGps();let token=watchToken;watchSince=Date.now();if(starting)attempts++;
 try{
 const report=(channel,value)=>{if(starting&&token===watchToken&&geoState){geoState.entries[channel]=value;showGeo()}};
 const onFix=(p,channel="التتبع")=>{
  if(token!==watchToken||(!starting&&trip?.status!=="active"))return;
  let f={lat:p.coords.latitude,lon:p.coords.longitude,accuracy:p.coords.accuracy,t:p.timestamp},n=Date.now();
  if(starting&&geoState){
   geoState.count++;
   if([f.lat,f.lon,f.accuracy,f.t].every(Number.isFinite)&&Math.abs(f.lat)<=90&&Math.abs(f.lon)<=180&&f.accuracy>=0&&n>=f.t&&n-f.t<=60000&&(!geoState.preview||f.t>=geoState.preview.t))geoState.preview=f;
   report(channel,"قراءة ±"+Math.ceil(f.accuracy)+" م")
  }
  if(!D.validFix(f,n)){
   if(starting)fixDetail=n-f.t>5000?"وصلت قراءة قديمة. ننتظر موقعًا حديثًا.":Number.isFinite(f.accuracy)&&f.accuracy>30?"آخر دقة "+Math.ceil(f.accuracy)+" م. المطلوب 30 م أو أفضل.":"وصلت قراءة غير صالحة.";
   gpsError=Number.isFinite(f.accuracy)&&f.accuracy>30?"دقة الموقع الحالية "+Math.ceil(f.accuracy)+" م. ننتظر ٣٠ م أو أفضل.":"بانتظار قراءة موقع حديثة وصالحة.";if(starting)startupView();return}
  if(autoLocating&&!trip){
   autoPoint=f;clearGps();endInitial();gpsError="";geoState=null;
   if(map&&!selecting&&!pinning&&map.follow){map.focus(f,18)}
   render();return
  }
  if(transportFix(f,p.coords.speed)){render();return}
  if(!trip){if($("placeRole").value==="origin")$("choosePanel").hidden=true;stepStart=observed;trip=D.newTrip(f,dest);endInitial();detector.reset();raw=null;lastMotion=lastHead=0;if(map){map.follow=true;map.focus(trip.origin,17)}}
  else if(!D.accept(trip,f,n))return;
  armSketch(f);held=false;checkOnly=false;gpsError="";tickTrial(n);V.observe(shadow,f,n);if(shadow)lastTrial=V.result(shadow);save();render();keepAwake();
 };
 const onError=(err,channel="التتبع")=>{
  if(token!==watchToken)return;
  if(err.code===1){report(channel,"رفض الإذن (1)");denyLocation();return}
  const why=err.code===3?"انتهت المهلة (3)":err.code===2?"الموقع غير متاح (2)":"تعذّر الطلب";
  if(starting){
   report(channel,why);
   if(!geoState?.count)fixDetail=why+" · مستمر في البحث عن قراءة حديثة.";
   startupView()
  }else{gpsError=why;render()}
 };
 const options={enableHighAccuracy:true,maximumAge:0,timeout:starting?45000:15000};
 const request=(high,cache=false)=>{
  if(token!==watchToken||!starting||document.hidden||permissionDenied||!navigator.geolocation.getCurrentPosition)return;
  const name=cache?"قراءة سريعة":high?"طلب دقيق":"طلب عادي";
  report(name,"بانتظار الرد");
  try{navigator.geolocation.getCurrentPosition(
    p=>{if(starting&&token===watchToken)onFix(p,name)},
    e=>{if(starting&&token===watchToken)onError(e,name)},
    {enableHighAccuracy:high,maximumAge:cache?60000:0,timeout:high?24000:9000})
  }catch(e){onError({code:e.name==="SecurityError"?1:0},name)}
 };
 if(starting){
  request(autoLocating,!autoLocating);
  setTimeout(()=>request(true),6000);
  setTimeout(()=>request(false),18000);
  setTimeout(()=>request(true),34000)
 }
 if(token!==watchToken)return;
 report("التتبع","بانتظار الرد");
 try{watch=navigator.geolocation.watchPosition(p=>onFix(p),e=>onError(e),options);
 if(starting&&!autoLocating&&autoPoint){
  const q=autoPoint;autoPoint=null;
  if(D.validFix(q,Date.now())&&Date.now()-q.t<=1000)onFix({coords:{latitude:q.lat,longitude:q.lon,accuracy:q.accuracy,speed:null},timestamp:q.t})
 }
 if(watch===0)report("التتبع","بانتظار تأكيد التشغيل")}
 catch(e){if(!starting)throw e;onError({code:e.name==="SecurityError"?1:0});watch=null}
 }catch{gpsError="تعذر تشغيل الموقع؛ أعد المحاولة.";watch=null;if(starting){endInitial();notice(gpsError,true)}render()}
}
const deniedText="فعّل الإذن بالموقع أو اختر الانطلاق يدويًا.";
function denyLocation(){
 permissionDenied=true;autoPoint=null;clearGps();endInitial();gpsError=deniedText;if(geoState)geoState.preview=null;
 if(trip){tryIndependent();save()}
 render()
}
function startupView(){
 $("openRelative").hidden=setup||pinning||checkOnly;

 showGeo();
 $("startAction").textContent="انطلاق";
 $("backLabel").textContent=!trip?"ثبّت الانطلاق أولًا":trip.mode==="back"?"العودة مفعّلة":"إلى الانطلاق";
 if(trip||setup||checkOnly||pinning)return;
 if(starting){
  const sec=Math.max(0,Math.floor((Date.now()-startedAt)/1000));
  const info=fixDetail||(sec>=10?"بانتظار الموقع في مكان مكشوف.":"جارٍ تحديد مكانك. قف في مكان مكشوف.");
  notice(info+" · "+sec+" ث"+(attempts>1?" · المحاولة "+attempts:"")+(sec>=30?" · يمكنك الاختيار يدويًا.":""),!!fixDetail||sec>=10);
 }else if(gpsError||permissionDenied)notice(gpsError||deniedText,true);
 else if(autoPoint){$("startLabel").textContent="تسجيل الرحلة";notice("موقعك ±"+Math.ceil(autoPoint.accuracy)+" م · اختر انطلاق ثم GPS للتسجيل.")}
 else if(dest)notice("اخترت الوجهة. اختر نقطة الانطلاق.");
 else notice("اختر نقطة الانطلاق.");
}
function cancelInitial(){
 geoState=null;
 clearGps();endInitial();gpsError="أُلغي التثبيت. اضغط انطلاق لإعادة المحاولة.";render()
}

function beginGps(preview=false){
 if(starting){cancelInitial();return}
 cancelPin();if(tilted){raw=null;lastHead=0;tilted=false;detector.reset()}if(trip)trip.traceOnly=false;
 relativeRun=null;
 held=false;checkOnly=false;stepStart=observed;
 if(starting||setup)return;
 if(manual){manual=false;frame=null;trip.manualMode=false;D.interrupted(trip,Date.now());D.lose(trip,"بانتظار قراءة موقع جديدة.");save()}
 if(!navigator.geolocation||!window.isSecureContext){gpsError="افتح رابط التطبيق عبر HTTPS في متصفح يدعم الموقع.";notice(gpsError,true);return}
 autoLocating=preview===true&&!trip;if(!autoLocating)enableSensors(true);permissionDenied=false;gpsError="";if(testMode)testMode=false;
 if(trip){
  if(trip.status!=="active"){trip.status="active";D.lose(trip,"جارٍ تثبيت موقع جديد؛ المسار محفوظ.");breakSensors();save()}
  if(map){map.follow=true;map.focus(sketchLive?.back.at(-1)||sketchLive?.out.at(-1)||trip.pos,Math.max(map.z,15))}
 }else{
  selecting=false;$("choosePanel").hidden=true;starting=true;startedAt=Date.now();initGeo();attempts=0;fixDetail="";notice("جارٍ تثبيت الانطلاق… قف في مكان مكشوف.");initialTimer=setTimeout(()=>{if(starting){endInitial();clearGps();gpsError="لم يثبت الموقع خلال دقيقتين. "+(fixDetail||"لم يرسل المتصفح قراءة. راجع نتيجة الفحص أدناه.")+" ثم اضغط انطلاق.";releaseAwake();render()}},120000);
 }
 watchGps(true);if(!autoLocating)keepAwake();render();
}
function recover(){
 if(starting&&!document.hidden){if(!permissionDenied&&(watch===null||Date.now()-watchSince>=60000))watchGps(true);startupView();return}
 if(setup||document.hidden||trip?.status!=="active")return;
 const now=Date.now();
 // A quick settings panel is not itself a sensor failure. Only measured
 // discontinuity invalidates PDR; fresh GPS remains usable.
 if(hiddenRunAt!==null){
  const dt=now-hiddenRunAt;hiddenRunAt=null;
  if(relativeRun&&(dt<0||dt>1000||!lastMotion||now-lastMotion>1000))freezeSketch("انقطعت القياسات أثناء غياب الصفحة");
 }
 if(sketchAnchor?.hiddenAt!=null){
  const dt=now-sketchAnchor.hiddenAt;delete sketchAnchor.hiddenAt;
  if(dt<0||dt>1000||!lastMotion||now-lastMotion>1000)freezeSketch("انقطعت القياسات أثناء غياب الصفحة");
 }
 if(lastMotion&&now-lastMotion>1000)breakSensors();
 tryIndependent(now);tickTrial(now);
 if(!permissionDenied&&(watch===null||now-trip.lastFix.t>D.MAX_AGE&&now-watchSince>=15000))watchGps(true);
 keepAwake();save();render();
}
$("resume").onclick=beginGps;
let area=null;
function choosePlace(p){
 if($("placeRole").value!=="origin"||$("choosePanel").hidden){
  setDest(p);if(!trip&&map){map.follow=false;map.focus(p,17)}return
 }
 if(trip||!map||setup||checkOnly)return;
 if(!confirm("هل أنت الآن عند "+p.name+"؟ سيبدأ رسم تقديري من هذه النقطة دون GPS. تأكد من موضعك."))return;
 if(starting){clearGps();endInitial()}
 autoPoint=null;geoState=null;gpsError="";
 const f={...M.coord(p),name:p.name,t:Date.now(),accuracy:null,src:"manual"};
 trip=D.newTrip(f,dest);trip.origin=trip.pos=trip.lastFix=f;trip.calPoints=[];trip.budget=null;
 detector.reset();raw=null;lastHead=lastMotion=0;stepStart=observed;
 map.pin=null;traceFrom(f);$("atlasCanvas").scrollIntoView?.({block:"center"})
}
function placeRows(rows,ref){
 const box=$("results");box.replaceChildren();box.scrollTop=0;
 let n=0;
 function batch(){
  const end=Math.min(n+25,rows.length);
  for(;n<end;n++){
   const p=rows[n],isZone=!area&&window.Details?.ready&&Details.isArea(p.kind);
   const b=document.createElement("button");
   b.textContent=p.name+(p.category?" · "+p.category:"")+(ref&&p.dist!=null?" · ≈ "+fmt(p.dist*1000):"")+(isZone?" · عرض المعالم":"");
   b.onclick=()=>isZone?openArea(p):choosePlace(p);box.append(b)
  }
  if(n<rows.length){let more=document.createElement("button");more.textContent="عرض المزيد";more.onclick=()=>{more.remove();batch()};box.append(more)}
 }
 batch()
}
function listArea(){
 if(!area)return;
 const r=Number($("poiRadius").value)||3,rows=Details.nearby(area,r,$("poiKind").value,$("poiText").value);
 $("poiStatus").textContent=(rows.length?rows.length+" نتيجة":"لا نتائج، وسّع نطاق البحث")+" · المسافات من مركز "+area.name+" وقد تشمل أحياء مجاورة";
 $("areaCenter").textContent=($("placeRole").value==="origin"?"الانطلاق من مركز ":"اختيار مركز ")+area.name;
 placeRows(rows,true)
}
function openArea(p){
 area=p;$("search").value=p.name;$("poiArea").hidden=false;$("poiKind").value="";$("poiText").value="";
 listArea()
}
$("poiKind").onchange=$("poiRadius").onchange=$("poiText").oninput=listArea;
$("areaCenter").onclick=()=>{if(area)choosePlace(area)};
let pickSerial=0;
function pickMode(mode){
 ++pickSerial;
 $("pickNote").textContent="";
 $("cityForm").hidden=mode!=="city";
 $("coordForm").hidden=mode!=="coord";
 for(const key of ["gps","city","coord"])$(key+"Method").setAttribute("aria-pressed",String(key===mode));
 selecting=mode==="city";
 if(map)map.pin=null;
 $("mapSelection").hidden=true
}
function pickMenu(role){
 cancelPin();
 const panel=$("choosePanel"),same=!panel.hidden&&$("placeRole").value===role;
 pickMode("");panel.hidden=same;
 if(same){render();return}
 $("placeRole").value=role;
 const from=role==="origin";
 $("pickTitle").textContent=from?"نقطة الانطلاق":"الوجهة";
 $("gpsMethod").textContent=from&&starting&&!autoLocating?"إلغاء GPS":"GPS";
 $("noDest").hidden=from||!dest;
 $("mapChoose").textContent=from?"اعتماد نقطة الانطلاق":"اعتماد النقطة كوجهة";
 $("applyCoord").textContent=from?"اعتماد الانطلاق":"اعتماد الوجهة";
 $("inputLat").value=$("inputLon").value="";
 if(from&&trip)$("pickNote").textContent="الانطلاق محفوظ. لتغييره اختر رحلة جديدة من الإعدادات.";
 else if(!from)$("pickNote").textContent="خيار GPS يثبّت موقع الهاتف الحالي كوجهة.";
 $("cityMethod").disabled=$("coordMethod").disabled=from&&!!trip;
}
$("gps").onclick=()=>pickMenu("origin");
$("destination").onclick=()=>pickMenu("dest");
$("pickClose").onclick=()=>{pickMode("");$("choosePanel").hidden=true;render()};
$("cityMethod").onclick=()=>{pickMode("city");$("search").value="";$("search").oninput();$("search").focus()};
$("coordMethod").onclick=()=>{pickMode("coord");$("inputLat").focus()};
function decimal(v){
 const s=v.trim().replace(/[٠-٩۰-۹]/g,x=>String(x.charCodeAt(0)&15)).replace(/[٫,،]/g,".").replace(/−/g,"-");
 return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(s)?Number(s):NaN
}
$("applyCoord").onclick=()=>{
 const lat=decimal($("inputLat").value),lon=decimal($("inputLon").value);
 if(!Number.isFinite(lat)||Math.abs(lat)>89.999999||!Number.isFinite(lon)||Math.abs(lon)>180){
  $("pickNote").textContent="أدخل عرضًا بين ‎−90 و90 دون القطبين، وطولًا بين ‎−180 و180.";return
 }
 $("pickNote").textContent="";
 choosePlace({lat,lon,name:lat.toFixed(5)+", "+lon.toFixed(5),source:"coordinates"})
};
$("gpsMethod").onclick=()=>{
 pickMode("gps");
 if($("placeRole").value==="origin"){
  $("choosePanel").hidden=true;
  if(starting&&autoLocating){clearGps();endInitial()}
  beginGps();return
 }
 const token=pickSerial;
 function fail(){if(token===pickSerial&&!$("choosePanel").hidden)$("pickNote").textContent="تعذّر تثبيت الوجهة. فعّل الموقع أو اختر طريقة أخرى."}
 function use(f){
  if(token!==pickSerial||$("choosePanel").hidden)return;
  if(!D.validFix(f,Date.now()))return fail();
  if(confirm("اعتماد موقع الهاتف الحالي كوجهة ثابتة؟ الدقة المعلنة ±"+Math.ceil(f.accuracy)+" م")){
   choosePlace({lat:f.lat,lon:f.lon,name:"موقع GPS محفوظ",source:"gps",accuracy:f.accuracy,t:f.t})
  }else pickMode("")
 }
 const f=trip?.source==="gps"?trip.lastFix:autoPoint;
 if(f&&D.validFix(f,Date.now()))return use(f);
 $("pickNote").textContent="جارٍ تحديد موقع الهاتف…";
 try{navigator.geolocation.getCurrentPosition(p=>use({lat:p.coords.latitude,lon:p.coords.longitude,accuracy:p.coords.accuracy,t:p.timestamp}),fail,{enableHighAccuracy:true,maximumAge:0,timeout:30000})}catch{fail()}
};
$("search").oninput=()=>{
 area=null;$("poiArea").hidden=true;
 const q=$("search").value.trim(),ref=trip&&trip.source!=="lost"?trip.pos:autoPoint||(map?.z>=10?map.center:null);
 const rows=window.Details?.search(q,ref)||WalkMap.search(HisbanAtlas.places,q);
 const found=window.Details?.ready&&rows.filter(p=>Details.isArea(p.kind)&&WalkMap.normal(p.name)===WalkMap.normal(q));
 if(found?.length===1){openArea(found[0]);return}
 if(window.Details?.ready&&rows.length&&Details.isArea(rows[0].kind)&&rows[0].aliasMatch&&rows.filter(p=>p.aliasMatch).length===1){openArea(rows[0]);return}
 $("poiStatus").textContent=!q?"":window.Details?.unavailable?"فهرس المعالم غير متاح. افتح التطبيق مرة مع الإنترنت.":!window.Details?.ready?"جارٍ تحميل المعالم…":rows.length?"":"لم نجد هذا الاسم. جرّب كتابة جزء منه.";
 placeRows(rows,ref)
};
$("noDest").onclick=()=>setDest(null);
$("return").onclick=()=>{cancelPin();if(!trip||setup)return;const switched=D.continueAfterReturn(trip);if(switched){const trace=sketchLive||relativeRun;if(trace)delete trace.reverse}tryIndependent(Date.now(),true);D.startReturn(trip,Date.now());
 const k=sketchLive||relativeRun;
 if(k&&!k.reverse&&trip.source==="lost"&&!(sketchLive?k.back.length:k.points.at(-1)?.back)){
  const size=sketchLive?k.out.length:k.points.length;
  if(size>1)k.reverse={cursor:size-1,size,len:k.stride||k.len}
 }
 selecting=false;$("choosePanel").hidden=true;save();render();if(map){map.follow=true;map.focus(sketchLive?.back.at(-1)||sketchLive?.out.at(-1)||trip.pos,Math.max(map.z,15))}};
$("testGps").onclick=()=>{
 if(!trip||trip.status!=="active")return;
 if(testMode){testMode=false;gpsError="";watchGps(true)}
 else if(!shadow?.active&&D.readiness(trip,Date.now(),sensors()).ok){
   if(!confirm("اختبار قصير في مكان مألوف وآمن فقط. يُوقف طلب GPS وتُستخدم المستشعرات من آخر نقطة محـددة. لا تعتمد على التقدير وحده. هل تبدأ؟"))return;
   if(!D.readiness(trip,Date.now(),sensors()).ok){render();return}
   testMode=true;clearGps();gpsError="اختبار مستقل";tryIndependent();save();
 }
 render();
};
$("compareGps").onclick=()=>{
 if(shadow?.active){stopTrial("أنهى المستخدم المقارنة.");save();render();return}
 if(testMode||!D.readiness(trip,Date.now(),sensors()).ok)return;
 if(!confirm("مقارنة تجريبية في مكان قريب وآمن: ستُحسب حركة مستقلة من المستشعرات وتُقارن بقراءات GPS دون إدخالها في الحساب. هل تبدأ؟"))return;
 shadow=V.create(trip,Date.now(),sensors());lastTrial=V.result(shadow);save();render();
};
$("stop").onclick=()=>{if(!trip)return;testMode=false;stopTrial("توقف التسجيل.");clearGps();releaseAwake();freezeSketch("توقف التسجيل");trip.status="paused";D.lose(trip,"توقف التسجيل؛ آخر موضع محفوظ.");breakSensors();save();render()};
$("reset").onclick=()=>{if(!confirm("حذف جميع مقاطع هذه الرحلة؟ تبقى أماكن العودة محفوظة."))return;freezeSketch();held=false;checkOnly=false;stepStart=observed;manual=false;frame=null;if(setup)leaveSetup();testMode=false;stopTrial("رحلة جديدة.");shadow=null;lastTrial=null;diagnostic={motion:0,absolute:0,relative:0,steps:0,gaps:0};clearGps();releaseAwake();endInitial();autoPoint=null;trip=null;recentFixes=[];fastStart=slowStart=candidate=latestRide=null;beatsRide=[];dest=null;breakSensors();save();render();map?.national()};
$("export").onclick=()=>{if(!trip)return;let blob=new Blob([JSON.stringify({trip,diagnostic,lastTrial,comparison:shadow?.comparisons||[]},null,2)],{type:"application/json"}),a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="hisban-walk-trip.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),500)};
let areaBusy=false,areaStamp="";
function areaUI(){
 if(!map||!window.Details?.areaKeys)return;
 const b=$("areaSave"),result=$("areaResult"),keys=Details.areaKeys(map);
 const stamp=keys.join(",");
 if(!areaBusy&&stamp!==areaStamp)result.hidden=true;
 b.hidden=!areaBusy&&!keys.length;
 b.disabled=areaBusy||!!map.saveBusy;
 if(!areaBusy)b.textContent=map.missingRoads||map.missingBuildings?"تنزيل تفاصيل المنطقة وإعادة المحاولة":"حفظ مباني المنطقة وطرقها";
}
$("areaSave").onclick=async()=>{
 if(!map||areaBusy||map.saveBusy||!window.Details?.areaKeys)return;
 const keys=Details.areaKeys(map);if(!keys.length)return;
 const bytes=keys.reduce((sum,id)=>sum+(Details.meta.packs[id]||map.atlas.packs[id]).bytes,0);
 if(!confirm("حفظ تفاصيل المنطقة المعروضة على الهاتف؟ قد يصل التنزيل إلى "+(bytes/1e6).toFixed(1)+" ميغابايت. افعل ذلك وأنت متوقف في مكان آمن."))return;
 areaBusy=true;areaStamp=keys.join(",");areaUI();
 const r=$("areaResult");r.hidden=false;r.textContent="التحقق من الملفات المحفوظة…";
 try{
  const res=await Details.saveArea(map,keys,(n,total)=>{$("areaSave").textContent="حُفظ "+n+" من "+total});
  r.textContent=res.errors.length?"حُفظ "+res.count+" من "+keys.length+". تعذّر حفظ "+res.errors[0]:"حُفظت حزم المنطقة المعروضة. اختبر الخريطة في وضع الطيران.";
  const n=await map.combined.count();$("mapProgress").textContent=n+" / "+Object.keys(map.combined.atlas.packs).length+" حزمة محفوظة.";
 }catch(e){r.textContent="تعذّر التحقق من الحفظ. "+e.message}
 finally{areaBusy=false;areaUI();map.schedule()}
};
if(window.HisbanAtlas){map=new WalkMap.View($("atlasCanvas"),HisbanAtlas,{canSelect:()=>selecting,selection:(p,blocked)=>{$("mapSelection").hidden=!p||blocked;$("pinHelp").hidden=!pinning||!!p},status:t=>{$("mapStatus").textContent=t;areaUI()},progress:(t,b)=>{$("mapProgress").textContent=t;$("mapDownload").disabled=b||trip?.status==="active"},budget:s=>s?.source==="gps"?s.pos.accuracy:s?.source==="pdr"?s.budget:null});$("mapPlus").onclick=()=>map.zoomBy(1);$("mapMinus").onclick=()=>map.zoomBy(-1);$("mapHome").onclick=()=>{map.follow=true;trip?map.focus(sketchLive?.back.at(-1)||sketchLive?.out.at(-1)||trip.pos,Math.max(map.z,15)):autoPoint?map.focus(autoPoint,18):map.national()};$("mapNational").onclick=()=>{map.follow=false;map.national()};$("mapChoose").onclick=()=>{if(pinning)return acceptPin();if(setup)return chooseManual();if(map.pin)choosePlace({...M.coord(map.pin),name:"نقطة على الخريطة"})};$("mapDownload").onclick=()=>map.saveAll();if(window.Details){map.combined=new WalkMap.PackStore({packs:{...HisbanAtlas.packs,...Details.meta.packs}});Details.init(map)}
const packs=map.combined||map.pack;packs.count().then(n=>$("mapProgress").textContent=n+" / "+Object.keys(packs.atlas?.packs||HisbanAtlas.packs).length+" حزمة محفوظة. اختبر الخريطة دون إنترنت قبل الرحلة.").catch(()=>$("mapProgress").textContent="التخزين المحلي غير متاح.");}
else $("mapStatus").textContent="ملفات الخريطة غير موجودة؛ احتفظ بملفات الإصدار السابق.";
document.addEventListener("visibilitychange",()=>{if(document.hidden){if(relativeRun)hiddenRunAt=Date.now();if(sketchAnchor)sketchAnchor.hiddenAt=Date.now();if(checkOnly)stopCheck("غادرت الصفحة");save();releaseAwake()}else recover()});
window.addEventListener("pagehide",()=>{save();releaseAwake()});
window.addEventListener("pageshow",recover);
window.addEventListener("online",recover);window.addEventListener("offline",recover);
if(navigator.permissions?.query)navigator.permissions.query({name:"geolocation"}).then(p=>{
 if(p.state==="denied")denyLocation();
 p.addEventListener("change",()=>{permissionDenied=p.state==="denied";if(geoState)geoState.permission=p.state==="granted"?"مسموح":p.state==="prompt"?"بانتظار الموافقة":"مرفوض";if(!permissionDenied){gpsError="";recover();render()}else denyLocation()});
}).catch(()=>{});
setInterval(()=>{
 if(starting){if(!document.hidden&&Date.now()-watchSince>=60000&&attempts<2)watchGps(true);startupView();return}if(autoEnd())return;liveInfo();if(setup){manualUI();return}
 if(!trip||trip.status!=="active")return;
 if(!wake&&performance.now()-lastWakeAttempt>10000)keepAwake();
 let old=trip.source,n=trip.measurements.length+trip.returnTrail.length,oldStep=trip.pdrLast,wasComparing=!!shadow?.active;
 // The network icon never determines GPS status.
 tryIndependent();tickTrial(Date.now());
 if(!document.hidden&&!permissionDenied&&(watch===null||Date.now()-(latestRide||trip.lastFix).t>20000&&Date.now()-watchSince>=25000))watchGps(true);
 if(Date.now()-countersSavedAt>=15000||old!==trip.source||n!==trip.measurements.length+trip.returnTrail.length||oldStep!==trip.pdrLast||wasComparing!==!!shadow?.active)save();
 if(trip.status!=="active"){clearGps();releaseAwake()}
 render();
},700);
if("serviceWorker" in navigator){navigator.serviceWorker.register("./sw.js").then(()=>navigator.serviceWorker.ready).then(()=>$("offline").textContent="التطبيق محفوظ. اختبر وضع الطيران.").catch(()=>$("offline").textContent="تعذر التخزين دون إنترنت.");}
render();
if(trip?.stepEstimate?.valid){trip.stepEstimate.valid=false;(trip.traceGaps??=[]).push({t:Date.now(),reason:"إعادة فتح الصفحة"});save()}
if(trip?.status==="active"){if(map){map.follow=true;map.focus(trip.pos,17)}enableSensors(false);watchGps();keepAwake();save()}


// The normal session snapshot is also the recovery record after power loss.
(function batteryWatch(){
 const support=$('batterySupport'),note=$('batteryNote');
 function unsupported(){support.textContent='المتصفح لا يتيح مستوى البطارية. يستمر الحفظ المعتاد للرحلة.'}
 if(!navigator.getBattery)return unsupported();
 navigator.getBattery().then(b=>{
  let warned=false,previous=null;
  function check(){
   support.textContent='البطارية '+Math.round(b.level*100)+'% · حفظ الرحلة عند 10%';
   if(b.level>.10){warned=false;note.hidden=true;previous=null;return}
   if(previous===trip&&warned&&storageOK){
    note.textContent='البطارية '+Math.round(b.level*100)+'% · '+(trip?'حُفظت الرحلة على الهاتف':'اشحن الهاتف');return
   }
   if(trip)save();
   const text='البطارية '+Math.round(b.level*100)+'% · '+(trip?(storageOK?'حُفظت الرحلة على الهاتف':'تعذّر الحفظ، صدّر سجل الرحلة الآن'):'اشحن الهاتف');
   note.textContent=text;note.hidden=false;
   if(!warned){window.WalkVoice?.alertLow?.(text);try{navigator.vibrate?.([180,120,180])}catch{}}
   previous=trip;warned=true
  }
  b.addEventListener('levelchange',check);document.addEventListener('visibilitychange',check);
  setInterval(check,10000);check()
 }).catch(unsupported)
})();
$("openRelative").onclick=e=>{
 if(trip?.status==="active"){
  if(!confirm("إيقاف الرحلة الحالية وحفظها قبل فتح المشي المستقل؟")){e.preventDefault();return}
  $("stop").click()
 }
 if(starting)cancelInitial()
};

const autoGps=$("autoGps");
try{if(localStorage.getItem("hisban-auto-gps")==="off")autoGps.checked=false}catch{}
function locateOnOpen(){
 if(autoGps.checked&&!trip&&!starting&&!setup&&!pinning&&!selecting&&!manual&&!checkOnly&&!testMode&&!document.hidden)beginGps(true)
}
autoGps.onchange=()=>{
 try{localStorage.setItem("hisban-auto-gps",autoGps.checked?"on":"off")}catch{}
 if(autoGps.checked)locateOnOpen();
 else{autoPoint=null;if(autoLocating)cancelInitial();else render()}
};
if(document.hidden)document.addEventListener("visibilitychange",locateOnOpen,{once:true});
else locateOnOpen();
