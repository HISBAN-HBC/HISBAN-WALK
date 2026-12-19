"use strict";
const $=id=>document.getElementById(id),M=NavMath,D=Desert,W=Walk,KEY="hisban-walk-desert-v03";
let trip=null,dest=null,watch=null,starting=false,selecting=false,storageOK=true,gpsError="",map=null,watchToken=0,watchSince=0,permissionDenied=false,initialTimer=null,wake=null,wakePending=false,testMode=false;
try{let p=JSON.parse(localStorage.getItem(KEY)||"null");if(p){trip=D.restore(p.trip);dest=p.dest||trip?.dest||null}}catch{storageOK=false}
let detector=new W.Detector(),raw=null,lastHead=0,lastMotion=0,candidate=null,sensorStarted=false,sensorPermission="unknown";
const fmt=m=>!Number.isFinite(m)?"—":m>=1000?(m/1000).toFixed(2)+" كم":Math.round(m)+" م";
function save(){try{localStorage.setItem(KEY,JSON.stringify({trip,dest}));storageOK=true}catch{storageOK=false}}
function notice(s,lost=false){$("notice").textContent=s;$("notice").classList.toggle("lost",lost)}
function sensors(){return {ready:detector.ready&&Number.isFinite(raw),motion:lastMotion,heading:lastHead}}
function breakSensors(){let t=Date.now();detector.reset();raw=null;lastMotion=lastHead=0;candidate=null;D.interrupted(trip,t)}
function onHead(e){if(!trip||trip.status!=="active")return;if(e.absolute!==true)return;let h=W.heading(e);if(h===null){raw=null;return}raw=h;lastHead=Date.now()}
function onMotion(e){
 if(!trip||trip.status!=="active")return;
 let t=Date.now(),a=e.accelerationIncludingGravity;
 if(!a||![a.x,a.y,a.z].every(Number.isFinite)){breakSensors();return}
 if(lastMotion&&(t<lastMotion||t-lastMotion>1000))breakSensors();lastMotion=t;
 let r=detector.push(performance.now(),Math.hypot(a.x,a.y,a.z));
 if(r.gap||r.invalid){breakSensors();return}
 if(!r.step&&!r.candidate)return;
 if(raw===null||t-lastHead>1200){breakSensors();return}
 if(r.candidate){candidate={t,h:raw};return}
 if(candidate){D.addStep(trip,candidate.t,candidate.h);candidate=null}
 D.addStep(trip,t,raw);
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
 $("gps").disabled=starting;$("startLabel").textContent=starting?"جارٍ التثبيت…":trip?(trip.status==="active"&&trip.source!=="lost"?"موقع الانطلاق محفوظ":"استئناف GPS"):"تثبيت GPS";
 $("destLabel").textContent=dest?.name||"اختيار المكان";$("return").disabled=!trip;$("return").setAttribute("aria-pressed",String(trip?.mode==="back"));$("mapTitle").textContent=trip?.mode==="back"?"مسار العودة المسجّل":"مسار الرحلة";
 $("testGps").hidden=!trip||trip.status!=="active";$("testGps").disabled=!testMode&&!(trip?.cal&&trip.source==="gps");$("testGps").textContent=testMode?"إنهاء المحاكاة واستعادة GPS":"اختبار محلي: تجاهل GPS مؤقتًا";$("tripSummary").hidden=!trip;$("stop").hidden=!trip||trip.status!=="active";$("resume").hidden=!trip||trip.status==="active";$("reset").hidden=!trip;$("export").hidden=!trip;$("mapDownload").disabled=trip?.status==="active"||!!map?.saveBusy;
 if(trip){
  const target=trip.mode==="back"?trip.origin:dest;
  $("distanceLabel").textContent=trip.mode==="back"?"إلى الانطلاق (مباشر)":"إلى الوجهة (مباشر)";
  $("distance").textContent=target&&trip.source!=="lost"?fmt(M.inverse(trip.pos,target).distance):"—";
  $("locationState").textContent=trip.source==="gps"?"GPS":trip.source==="pdr"?"تقديري":"غير معروف";
  let now=Date.now(),freshMotion=now-lastMotion<=1000&&lastMotion>0,freshHeading=now-lastHead<=1200&&lastHead>0&&raw!==null;
  $("sensor").textContent=sensorPermission==="denied"?"إذن المستشعرات مرفوض.":!freshMotion?"لا تصل بيانات الحركة؛ افحص إذن المستشعرات.":!freshHeading?"لا يصل اتجاه مطلق صالح؛ امسك الهاتف أفقيًا.":!detector.ready?"اثبت ثانيتين لتهيئة عداد الخطوات.":trip.cal?"اكتملت المعايرة التجريبية؛ لا تضمن الدقة.":"معايرة: "+Math.min(2,trip.legs.length)+"/2 مقطع. امشِ في اتجاهين مختلفين على مقطعين مستقيمين.";
  let age=Math.max(0,Math.round((now-trip.lastFix.t)/1000));
  $("trackingInfo").textContent=(trip.source==="gps"?"آخر تثبيت "+age+" ث · دقة معلنة "+Math.round(trip.lastFix.accuracy)+" م":trip.source==="pdr"?"تقدير من "+Math.round(trip.estimated)+" م من المشي · GPS غائب منذ "+age+" ث":"آخر تثبيت قبل "+age+" ث")+(trip.cal?" · المعايرة جاهزة":" · المعايرة غير مكتملة");
  $("trackingInfo").hidden=false;
  $("routeNote").textContent=trip.mode==="back"?"ذهبي: طريق الذهاب المحفوظ. أزرق: حركة العودة الجديدة. المتقطع تقديري، والفجوات غير مسجلة.":"الخط الأخضر سجل الذهاب؛ المتقطع تقديري. السهم (عند ظهوره) اتجاه الحركة، وليس أمرًا بتغيير المسار.";
  if(testMode) $("trackingInfo").textContent="اختبار فقد GPS · "+$("trackingInfo").textContent;
  if(!storageOK)notice("تعذر حفظ الرحلة على الهاتف. لا تعتمد على السجل.",true);
  else if(trip.source==="lost")notice((gpsError?gpsError+" · ":"")+(trip.reason||"الموقع الحالي غير معروف؛ المسار محفوظ."),true);
  else if(trip.source==="pdr")notice("GPS غير متاح · موضع تقديري قصير من الخطوات والاتجاه، غير مضمون.",true);
  else notice(trip.mode==="back"?"العودة إلى نقطة الانطلاق · المسار الذهبي": "الانطلاق محفوظ · تسجيل مسار المشي");
 } else { $("trackingInfo").hidden=true;if(!starting)notice(gpsError||"ثبّت الانطلاق بـ GPS، ثم اختر وجهتك.",!!gpsError);}
 if(map){map.update({origin:trip?.origin||null,dest,trip,bearing:D.course(trip,Date.now())});if(trip&&trip.source!=="lost"&&map.follow)map.followPosition(trip.pos)}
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
  gpsError="";save();render();keepAwake();
 },err=>{
  if(token!==watchToken)return;
  if(err.code===1){permissionDenied=true;clearGps();endInitial();gpsError="إذن الموقع مرفوض؛ فعّله من إعدادات الهاتف والمتصفح."}
  else gpsError=err.code===3?"انتهت مهلة تثبيت GPS؛ المحاولة مستمرة.":"الموقع غير متاح؛ المحاولة مستمرة.";
  if(starting)notice(gpsError,true);else render();
 },{enableHighAccuracy:true,maximumAge:0,timeout:15000})}catch{gpsError="تعذر تشغيل الموقع؛ أعد المحاولة.";watch=null;if(starting){endInitial();notice(gpsError,true)}render()}
}
function beginGps(){
 if(starting)return;
 if(!navigator.geolocation||!window.isSecureContext){notice("يتطلب التثبيت HTTPS وإذن الموقع.",true);return}
 enableSensors(true);permissionDenied=false;gpsError="";testMode=false;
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
 D.refresh(trip,now,sensors());
 if(!permissionDenied&&(watch===null||now-trip.lastFix.t>D.MAX_AGE&&now-watchSince>=15000))watchGps(true);
 keepAwake();save();render();
}
$("gps").onclick=beginGps;$("resume").onclick=beginGps;
$("destination").onclick=()=>{selecting=!selecting;$("choosePanel").hidden=!selecting;if(selecting){$("search").focus();notice("اكتب اسم المكان أو اضغط نقطة على الخريطة.")}else{map.pin=null;render()}};
$("search").oninput=()=>{let box=$("results");box.replaceChildren();for(let p of WalkMap.search(HisbanAtlas.places,$("search").value)){let b=document.createElement("button");b.textContent=p.name;b.onclick=()=>setDest(p);box.append(b)}};
$("noDest").onclick=()=>setDest(null);
$("return").onclick=()=>{if(!trip)return;D.startReturn(trip,Date.now());selecting=false;$("choosePanel").hidden=true;save();render();if(map){map.follow=true;map.focus(trip.pos,Math.max(map.z,15))}};
$("testGps").onclick=()=>{
 if(!trip||trip.status!=="active")return;
 if(testMode){testMode=false;gpsError="";watchGps(true)}
 else if(trip.cal&&trip.source==="gps"){
   if(!confirm("اختبار قصير في مكان مألوف وآمن فقط. سيُتجاهل موقع الهاتف وتُستعمل القياسات إن كانت مستمرة. هل تبدأ؟"))return;
   testMode=true;clearGps();gpsError="محاكاة فقد GPS";
 }
 render();
};
$("stop").onclick=()=>{if(!trip)return;testMode=false;clearGps();releaseAwake();trip.status="paused";D.lose(trip,"توقف التسجيل؛ آخر موضع محفوظ.");breakSensors();save();render()};
$("reset").onclick=()=>{if(!confirm("حذف سجل الرحلة الحالية؟"))return;testMode=false;clearGps();releaseAwake();endInitial();trip=null;dest=null;breakSensors();save();render();map?.national()};
$("export").onclick=()=>{if(!trip)return;let blob=new Blob([JSON.stringify(trip,null,2)],{type:"application/json"}),a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="hisban-walk-trip.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),500)};
if(window.HisbanAtlas){map=new WalkMap.View($("atlasCanvas"),HisbanAtlas,{canSelect:()=>selecting,selection:(p,blocked)=>{$("mapSelection").hidden=!p||blocked},status:t=>$("mapStatus").textContent=t,progress:(t,b)=>{$("mapProgress").textContent=t;$("mapDownload").disabled=b||trip?.status==="active"},budget:s=>s?.source==="gps"?s.pos.accuracy:s?.source==="pdr"?s.budget:null});$("mapPlus").onclick=()=>map.zoomBy(1);$("mapMinus").onclick=()=>map.zoomBy(-1);$("mapHome").onclick=()=>{map.follow=true;trip?map.focus(trip.pos,Math.max(map.z,15)):map.national()};$("mapNational").onclick=()=>{map.follow=false;map.national()};$("mapChoose").onclick=()=>{if(map.pin)setDest({...M.coord(map.pin),name:"نقطة على الخريطة"})};$("mapDownload").onclick=()=>map.saveAll();map.pack.count().then(n=>$("mapProgress").textContent=n+" / "+Object.keys(HisbanAtlas.packs).length+" مناطق محفوظة. اختبر الخريطة دون إنترنت قبل الرحلة.").catch(()=>$("mapProgress").textContent="التخزين المحلي غير متاح.");}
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
 let old=trip.source,n=trip.measurements.length+trip.returnTrail.length,oldStep=trip.pdrLast;
 // The network icon never determines GPS status.
 D.refresh(trip,Date.now(),sensors());
 if(!document.hidden&&!permissionDenied&&(watch===null||Date.now()-trip.lastFix.t>20000&&Date.now()-watchSince>=25000))watchGps(true);
 if(old!==trip.source||n!==trip.measurements.length+trip.returnTrail.length||oldStep!==trip.pdrLast)save();
 if(trip.status!=="active"){clearGps();releaseAwake()}
 render();
},700);
if("serviceWorker" in navigator){navigator.serviceWorker.register("./sw.js").then(()=>navigator.serviceWorker.ready).then(()=>$("offline").textContent="التطبيق الأساسي مخزن. جهّز الخرائط واختبر وضع الطيران.").catch(()=>$("offline").textContent="تعذر التخزين دون إنترنت.");}
render();
if(trip?.status==="active"){if(map){map.follow=true;map.focus(trip.pos,17)}enableSensors(false);watchGps();keepAwake();save()}
