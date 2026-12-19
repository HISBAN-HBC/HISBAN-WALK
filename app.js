"use strict";
const $=id=>document.getElementById(id),M=NavMath,D=Desert,W=Walk,V=WalkValidation,KEY="hisban-walk-desert-v03";
let trip=null,dest=null,watch=null,starting=false,selecting=false,storageOK=true,gpsError="",map=null,watchToken=0,watchSince=0,permissionDenied=false,initialTimer=null,wake=null,wakePending=false,testMode=false,shadow=null,diagnostic={motion:0,absolute:0,relative:0,steps:0,gaps:0},lastTrial=null;
try{let p=JSON.parse(localStorage.getItem(KEY)||"null");if(p){trip=D.restore(p.trip);dest=p.dest||trip?.dest||null;lastTrial=p.lastTrial||null;if(lastTrial?.active)lastTrial={...lastTrial,active:false,reason:"أعيد فتح التطبيق؛ توقفت المقارنة."}}}catch{storageOK=false}
let detector=new W.Detector(),raw=null,lastHead=0,lastMotion=0,candidate=null,sensorStarted=false,sensorPermission="unknown";
const fmt=m=>!Number.isFinite(m)?"—":m>=1000?(m/1000).toFixed(2)+" كم":Math.round(m)+" م";
function save(){try{localStorage.setItem(KEY,JSON.stringify({trip,dest,lastTrial}));storageOK=true}catch{storageOK=false}}
function notice(s,lost=false){$("notice").textContent=s;$("notice").classList.toggle("lost",lost)}
function sensors(){return {ready:detector.ready&&Number.isFinite(raw),motion:lastMotion,heading:lastHead}}
function breakSensors(){
 let t=Date.now();diagnostic.gaps++;detector.reset();raw=null;lastMotion=lastHead=0;candidate=null;D.interrupted(trip,t);V.interrupt(shadow,t);
}
function recordedStep(t,h){diagnostic.steps++;D.addStep(trip,t,h);V.step(shadow,t,h)}
function tickTrial(now){if(!shadow)return;V.tick(shadow,now,sensors());lastTrial=V.result(shadow)}
function stopTrial(reason){if(shadow?.active)V.stop(shadow,Date.now(),reason);if(shadow)lastTrial=V.result(shadow)}
function tryIndependent(now=Date.now()){D.refresh(trip,now,sensors(),testMode||permissionDenied)}
function onHead(e){if(!trip||trip.status!=="active")return;if(e.absolute!==true){diagnostic.relative++;return}diagnostic.absolute++;let h=W.heading(e);if(h===null){raw=null;return}raw=h;lastHead=Date.now()}
function onMotion(e){
 if(!trip||trip.status!=="active")return;
 diagnostic.motion++;let t=Date.now(),a=e.accelerationIncludingGravity;
 if(!a||![a.x,a.y,a.z].every(Number.isFinite)){breakSensors();return}
 if(lastMotion&&(t<lastMotion||t-lastMotion>1000))breakSensors();lastMotion=t;
 let r=detector.push(performance.now(),Math.hypot(a.x,a.y,a.z));
 if(r.gap||r.invalid){breakSensors();return}
 if(!r.step&&!r.candidate)return;
 if(raw===null||t-lastHead>1200){breakSensors();return}
 if(r.candidate){candidate={t,h:raw};return}
 if(candidate){recordedStep(candidate.t,candidate.h);candidate=null}
 recordedStep(t,raw);
}
async function enableSensors(gesture=false){
 if(!sensorStarted){
  window.addEventListener("deviceorientationabsolute",onHead);window.addEventListener("deviceorientation",onHead);window.addEventListener("devicemotion",onMotion);sensorStarted=true;
 }
 if(!gesture||sensorPermission==="granted")return;
 try{
  for(let C of [window.DeviceMotionEvent,window.DeviceOrientationEvent])if(C&&typeof C.requestPermission==="function"&&await C.requestPermission()!=="granted")throw Error("denied");
  sensorPermission="granted";
 }catch{sensorPermission="denied"}
}
async function keepAwake(){
 if(!navigator.wakeLock||document.hidden||trip?.status!=="active"||wake||wakePending)return;
 wakePending=true;
 try{let w=await navigator.wakeLock.request("screen");if(trip?.status!=="active"||document.hidden){await w.release();return}wake=w;w.addEventListener("release",()=>{if(wake===w)wake=null})}catch{}finally{wakePending=false}
}
function releaseAwake(){if(wake){let w=wake;wake=null;w.release().catch(()=>{})}}
function setDest(p){dest=p;if(trip)trip.dest=p;selecting=false;$("choosePanel").hidden=true;if(map)map.pin=null;save();render()}
function render(){
 const cue=WalkGuide.guide(trip,dest,D.course(trip,Date.now()));$("guide").hidden=!cue;
 window.WalkVoice?.update(cue,trip,dest);
 if(cue){$("arrow").textContent=({right:cue.label.startsWith("منعطف")?"↱":"→",left:cue.label.startsWith("منعطف")?"↰":"←",ahead:"↑",back:"↶",none:"·"})[cue.dir];$("cue").textContent=cue.label;$("cueNote").textContent=cue.note;$("remainLabel").textContent=cue.kind;$("remain").textContent=fmt(cue.meters);$("guide").classList.toggle("waiting",cue.dir==="none")}
 $("gps").disabled=starting;$("startLabel").textContent=starting?"جارٍ التثبيت…":trip?(trip.status==="active"&&trip.source!=="lost"?"موقع الانطلاق محفوظ":"استئناف GPS"):"تثبيت GPS";
 $("destLabel").textContent=dest?.name||"اختيار المكان";$("return").disabled=!trip;$("return").setAttribute("aria-pressed",String(trip?.mode==="back"));$("mapTitle").textContent=trip?.mode==="back"?"مسار العودة المسجّل":"مسار الرحلة";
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
  $("sensor").textContent=sensorPermission==="denied"?"إذن المستشعرات مرفوض.":!freshMotion?"لا تصل بيانات الحركة؛ افحص إذن المستشعرات.":!freshHeading?"لا يصل اتجاه مطلق صالح؛ امسك الهاتف أفقيًا.":!detector.ready?"اثبت ثانيتين لتهيئة عداد الخطوات.":trip.cal?"اكتملت المعايرة التجريبية؛ لا تضمن الدقة.":"معايرة: "+(trip.legs.length? "اتجاه أول مقبول؛ يلزم اتجاه مختلف":"لم يُقبل مقطع بعد")+". امشِ مستقيمًا 35–90 م بحسب جودة GPS.";
  let age=Math.max(0,Math.round((now-trip.lastFix.t)/1000));
  $("trackingInfo").textContent=(trip.source==="gps"?"آخر تثبيت "+age+" ث · دقة معلنة "+Math.round(trip.lastFix.accuracy)+" م":trip.source==="pdr"?"تقدير من "+Math.round(trip.estimated)+" م من المشي · GPS غائب منذ "+age+" ث":"آخر تثبيت قبل "+age+" ث")+(trip.cal?" · المعايرة جاهزة":" · المعايرة غير مكتملة");
  $("trackingInfo").hidden=false;
  $("readiness").hidden=false;$("readiness").textContent=(r.ok?"✓ جاهز للاختبار المستقل":trip.source==="pdr"?"التقدير المستقل جارٍ · المسافة المحسوبة "+Math.round(trip.estimated)+" م":r.reason);
  $("readiness").classList.toggle("ready",r.ok||trip.source==="pdr");
  $("sensorCounters").textContent="عينات الحركة "+diagnostic.motion+" · اتجاه مطلق "+diagnostic.absolute+" · اتجاه نسبي "+diagnostic.relative+" · خطوات ملتقطة "+diagnostic.steps+" · انقطاعات "+diagnostic.gaps;
  $("compareResult").hidden=!lastTrial;
  if(lastTrial){let v=lastTrial;$("compareResult").textContent=(v.active?"المقارنة جارية":"نتيجة آخر مقارنة")+" · "+v.distanceM.toFixed(1)+" م تقديرًا · "+v.samples+" قراءة مقارنة"+(v.samples?" · آخر فرق "+v.lastDifferenceM.toFixed(1)+" م · أكبر فرق "+v.maxDifferenceM.toFixed(1)+" م · دقة GPS المعلنة "+v.lastReferenceAccuracyM.toFixed(1)+" م":" · لا توجد مقارنة كافية بعد.")+(v.reason?" · "+v.reason:"");}

  $("routeNote").textContent=trip.mode==="back"?"ذهبي: طريق الذهاب المحفوظ. أزرق: حركة العودة الجديدة. المتقطع تقديري، والفجوات غير مسجلة.":"الخط الأخضر سجل الذهاب؛ المتقطع تقديري. السهم (عند ظهوره) اتجاه الحركة، وليس أمرًا بتغيير المسار.";
  if(shadow?.active) $("routeNote").textContent+=" البنفسجي: تقدير المقارنة المستقل.";
  if(testMode) $("trackingInfo").textContent="اختبار فقد GPS · "+$("trackingInfo").textContent;
  if(!storageOK)notice("تعذر حفظ الرحلة على الهاتف. لا تعتمد على السجل.",true);
  else if(trip.source==="lost")notice((gpsError?gpsError+" · ":"")+(trip.reason||"الموقع الحالي غير معروف؛ المسار محفوظ."),true);
  else if(trip.source==="pdr")notice((testMode?"GPS متجاهَل عمدًا":"GPS غير متاح")+" · التتبع بالمستشعرات فقط (تقديري محدود).",true);
  else notice(trip.mode==="back"?"العودة إلى نقطة الانطلاق · المسار الذهبي": "الانطلاق محفوظ · تسجيل مسار المشي");
 } else { $("readiness").hidden=true;$("compareResult").hidden=!lastTrial;$("trackingInfo").hidden=true;if(!starting)notice(gpsError||"ثبّت الانطلاق بـ GPS، ثم اختر وجهتك.",!!gpsError);}
 if(map){map.update({origin:trip?.origin||null,dest,trip,shadow:shadow?.active?shadow.estimate:null,bearing:D.course(trip,Date.now())});if(trip&&trip.source!=="lost"&&map.follow)map.followPosition(trip.pos)}
}
function clearGps(){
 ++watchToken;
 if(watch!==null){try{navigator.geolocation.clearWatch(watch)}catch{}watch=null}
}
function endInitial(){
 if(initialTimer!==null){clearTimeout(initialTimer);initialTimer=null}
 starting=false;
}
function watchGps(force=false){
 if(document.hidden||permissionDenied||testMode||(!starting&&trip?.status!=="active"))return;
 if(!navigator.geolocation||!window.isSecureContext){gpsError="يتطلب تحديد الموقع HTTPS وإذن الموقع.";render();return}
 if(watch!==null&&!force)return;
 clearGps();let token=watchToken;watchSince=Date.now();
 try{watch=navigator.geolocation.watchPosition(p=>{
  if(token!==watchToken||(!starting&&trip?.status!=="active"))return;
  let f={lat:p.coords.latitude,lon:p.coords.longitude,accuracy:p.coords.accuracy,t:p.timestamp},n=Date.now();
  if(!D.validFix(f,n)){gpsError="بانتظار قراءة موقع أدق (30 م أو أفضل).";if(starting)notice(gpsError);return}
  if(!trip){trip=D.newTrip(f,dest);endInitial();detector.reset();raw=null;lastMotion=lastHead=0;candidate=null;if(n-f.t>1000)D.interrupted(trip,n);if(map){map.follow=true;map.focus(trip.origin,17)}}
  else if(!D.accept(trip,f,n))return;
  gpsError="";tickTrial(n);V.observe(shadow,f,n);if(shadow)lastTrial=V.result(shadow);save();render();keepAwake();
 },err=>{
  if(token!==watchToken)return;
  if(err.code===1){permissionDenied=true;clearGps();endInitial();gpsError="إذن الموقع مرفوض؛ فعّله من إعدادات الهاتف والمتصفح.";tryIndependent();save()}
  else gpsError=err.code===3?"انتهت مهلة تثبيت GPS؛ المحاولة مستمرة.":"الموقع غير متاح؛ المحاولة مستمرة.";
  if(starting)notice(gpsError,true);else render();
 },{enableHighAccuracy:true,maximumAge:0,timeout:15000})}catch{gpsError="تعذر تشغيل الموقع؛ أعد المحاولة.";watch=null;if(starting){endInitial();notice(gpsError,true)}render()}
}
function beginGps(){
 if(starting)return;
 if(!navigator.geolocation||!window.isSecureContext){notice("يتطلب التثبيت HTTPS وإذن الموقع.",true);return}
 enableSensors(true);permissionDenied=false;gpsError="";if(testMode)testMode=false;
 if(trip){
  if(trip.status!=="active"){trip.status="active";D.lose(trip,"جارٍ تثبيت موقع جديد؛ المسار محفوظ.");breakSensors();save()}
  if(map){map.follow=true;map.focus(trip.pos,Math.max(map.z,15))}
 }else{
  starting=true;notice("جارٍ تثبيت الانطلاق… قف في مكان مكشوف.");initialTimer=setTimeout(()=>{if(starting){endInitial();clearGps();gpsError="لم يثبت الموقع؛ اضغط انطلاق لإعادة المحاولة.";render()}},60000);
 }
 watchGps(true);keepAwake();render();
}
function recover(){
 if(document.hidden||trip?.status!=="active")return;
 const now=Date.now();
 // A quick settings panel is not itself a sensor failure. Only measured
 // discontinuity invalidates PDR; fresh GPS remains usable.
 if(lastMotion&&now-lastMotion>1000)breakSensors();
 tryIndependent(now);tickTrial(now);
 if(!permissionDenied&&(watch===null||now-trip.lastFix.t>D.MAX_AGE&&now-watchSince>=15000))watchGps(true);
 keepAwake();save();render();
}
$("gps").onclick=beginGps;$("resume").onclick=beginGps;
$("destination").onclick=()=>{selecting=!selecting;$("choosePanel").hidden=!selecting;if(selecting){$("search").focus();notice("اكتب اسم المكان أو اضغط نقطة على الخريطة.")}else{map.pin=null;render()}};
$("search").oninput=()=>{let box=$("results");box.replaceChildren();const ref=trip&&trip.source!=="lost"?trip.pos:map?.z>=10?map.center:null;for(let p of (window.Details?.search($("search").value,ref)||WalkMap.search(HisbanAtlas.places,$("search").value))){let b=document.createElement("button");b.textContent=p.name+(p.category?" · "+p.category:"")+(ref&&p.dist!=null?" · ≈ "+fmt(p.dist*1000):"");b.onclick=()=>setDest(p);box.append(b)}};
$("noDest").onclick=()=>setDest(null);
$("return").onclick=()=>{if(!trip)return;D.startReturn(trip,Date.now());selecting=false;$("choosePanel").hidden=true;save();render();if(map){map.follow=true;map.focus(trip.pos,Math.max(map.z,15))}};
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
$("stop").onclick=()=>{if(!trip)return;testMode=false;stopTrial("توقف التسجيل.");clearGps();releaseAwake();trip.status="paused";D.lose(trip,"توقف التسجيل؛ آخر موضع محفوظ.");breakSensors();save();render()};
$("reset").onclick=()=>{if(!confirm("حذف سجل الرحلة الحالية؟"))return;testMode=false;stopTrial("رحلة جديدة.");shadow=null;lastTrial=null;diagnostic={motion:0,absolute:0,relative:0,steps:0,gaps:0};clearGps();releaseAwake();endInitial();trip=null;dest=null;breakSensors();save();render();map?.national()};
$("export").onclick=()=>{if(!trip)return;let blob=new Blob([JSON.stringify({trip,diagnostic,lastTrial,comparison:shadow?.comparisons||[]},null,2)],{type:"application/json"}),a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="hisban-walk-trip.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),500)};
if(window.HisbanAtlas){map=new WalkMap.View($("atlasCanvas"),HisbanAtlas,{canSelect:()=>selecting,selection:(p,blocked)=>{$("mapSelection").hidden=!p||blocked},status:t=>$("mapStatus").textContent=t,progress:(t,b)=>{$("mapProgress").textContent=t;$("mapDownload").disabled=b||trip?.status==="active"},budget:s=>s?.source==="gps"?s.pos.accuracy:s?.source==="pdr"?s.budget:null});$("mapPlus").onclick=()=>map.zoomBy(1);$("mapMinus").onclick=()=>map.zoomBy(-1);$("mapHome").onclick=()=>{map.follow=true;trip?map.focus(trip.pos,Math.max(map.z,15)):map.national()};$("mapNational").onclick=()=>{map.follow=false;map.national()};$("mapChoose").onclick=()=>{if(map.pin)setDest({...M.coord(map.pin),name:"نقطة على الخريطة"})};$("mapDownload").onclick=()=>map.saveAll();if(window.Details){map.combined=new WalkMap.PackStore({packs:{...HisbanAtlas.packs,...Details.meta.packs}});Details.init(map)}
const packs=map.combined||map.pack;packs.count().then(n=>$("mapProgress").textContent=n+" / "+Object.keys(packs.atlas?.packs||HisbanAtlas.packs).length+" حزمة محفوظة. اختبر الخريطة دون إنترنت قبل الرحلة.").catch(()=>$("mapProgress").textContent="التخزين المحلي غير متاح.");}
else $("mapStatus").textContent="ملفات الخريطة غير موجودة؛ احتفظ بملفات الإصدار السابق.";
document.addEventListener("visibilitychange",()=>{if(document.hidden){save();releaseAwake()}else recover()});
window.addEventListener("pagehide",()=>{save();releaseAwake()});
window.addEventListener("pageshow",recover);
window.addEventListener("online",recover);window.addEventListener("offline",recover);
if(navigator.permissions?.query)navigator.permissions.query({name:"geolocation"}).then(p=>{
 permissionDenied=p.state==="denied";
 p.addEventListener("change",()=>{permissionDenied=p.state==="denied";if(!permissionDenied){gpsError="";recover()}});
}).catch(()=>{});
setInterval(()=>{
 if(!trip||trip.status!=="active")return;
 let old=trip.source,n=trip.measurements.length+trip.returnTrail.length,oldStep=trip.pdrLast,wasComparing=!!shadow?.active;
 // The network icon never determines GPS status.
 tryIndependent();tickTrial(Date.now());
 if(!document.hidden&&!permissionDenied&&(watch===null||Date.now()-trip.lastFix.t>20000&&Date.now()-watchSince>=25000))watchGps(true);
 if(old!==trip.source||n!==trip.measurements.length+trip.returnTrail.length||oldStep!==trip.pdrLast||wasComparing!==!!shadow?.active)save();
 if(trip.status!=="active"){clearGps();releaseAwake()}
 render();
},700);
if("serviceWorker" in navigator){navigator.serviceWorker.register("./sw.js").then(()=>navigator.serviceWorker.ready).then(()=>$("offline").textContent="التطبيق الأساسي مخزن. جهّز الخرائط واختبر وضع الطيران.").catch(()=>$("offline").textContent="تعذر التخزين دون إنترنت.");}
render();
if(trip?.status==="active"){if(map){map.follow=true;map.focus(trip.pos,17)}enableSensors(false);watchGps();keepAwake();save()}
