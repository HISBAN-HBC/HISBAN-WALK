(function(root,factory){if(typeof module==="object"&&module.exports)module.exports=factory(require("./nav-math.js"));else root.Desert=factory(root.NavMath)})(globalThis,function(M){
"use strict";
const MAX_FIX=30, MAX_AGE=8000, MAX_PDR=100, MAX_PDR_TIME=90000, MAX_BUDGET=35, MAX_TRACE=16000;
const finite=Number.isFinite, distance=(a,b)=>M.inverse(a,b).distance;
const point=(p,src="gps",gap=false)=>({...M.coord(p),t:p.t,accuracy:p.accuracy,src,gap});
function meanAngle(a){let x=0,y=0;for(let h of a){x+=Math.cos(h*Math.PI/180);y+=Math.sin(h*Math.PI/180)}return M.wrap(Math.atan2(y,x)*180/Math.PI)}
function newTrip(f,dest=null){let p=point(f);return {version:5,origin:p,pos:p,lastFix:p,dest,source:"gps",status:"active",mode:"out",measurements:[],returnPath:[],returnTrail:[],returnStart:null,returnAt:null,cal:null,legs:[],calPoints:[p],steps:[],lastBad:f.t,anchorBad:false,estimated:0,budget:p.accuracy,pendingGap:false,reason:"",pdrLast:null,course:null,courseAnchor:p}}
function validFix(f,now){try{M.coord(f);return finite(f.accuracy)&&f.accuracy>=0&&f.accuracy<=MAX_FIX&&finite(f.t)&&f.t<=now+1000&&now-f.t<=5000}catch{return false}}
function append(s,p,force=false){
 let last=s.measurements.at(-1)||s.origin, ret=s.mode==="back", target=ret?s.returnTrail:s.measurements;
 if(ret)last=target.at(-1)||s.returnStart||last;
 let spacing=p.src==="pdr"?1.5:Math.max(2,Math.min(6,((last.accuracy||0)+(p.accuracy||0))/4));
 if(!force&&!p.gap&&distance(last,p)<spacing)return false;
 if(s.measurements.length+s.returnTrail.length>=MAX_TRACE){s.status="paused";s.source="lost";s.reason="امتلأ سجل الرحلة؛ توقف التسجيل.";s.pendingGap=true;s.course=null;return false}
 target.push({...p});return true;
}
function addStep(s,t,h){if(s.status!=="active"||!finite(t)||!finite(h))return;if(s.steps.length&&s.steps.at(-1).t>=t)return;s.steps.push({t,h:M.wrap(h)});while(s.steps.length>2400||s.steps.length&&t-s.steps[0].t>240000)s.steps.shift()}
function lose(s,reason){s.source="lost";s.pendingGap=true;s.reason=reason;s.course=null;s.pdrLast=null}
function interrupted(s,t){if(!s)return;s.lastBad=t;s.calPoints=[];s.legs=[];s.cal=null;s.anchorBad=true;if(s.source==="pdr")lose(s,"انقطعت قياسات الحركة؛ آخر موضع فقط.")}
const CAL_MAX_ACCURACY=15;
function calibrate(s,p){
 if(p.accuracy>CAL_MAX_ACCURACY||s.anchorBad){s.calPoints=[];return}
 // For typical phone fixes (10–15m reported accuracy), require longer,
 // multi-fix, straight segments; never silently lower the quality threshold.
 s.calPoints=s.calPoints.filter(q=>q.accuracy<=CAL_MAX_ACCURACY&&q.t>=s.lastBad&&p.t-q.t<=180000).slice(-180);
 for(let i=0;i<s.calPoints.length;i++){
  let a=s.calPoints[i],r=M.inverse(a,p),qs=s.calPoints.slice(i),worst=Math.max(p.accuracy,...qs.map(q=>q.accuracy)),good=worst<=5,medium=worst<=8;
  let minimum=good?35:medium?45:Math.max(60,6*worst);
  if(r.distance<minimum||r.distance>150||(!medium&&qs.length<5))continue;
  let st=s.steps.filter(q=>q.t>a.t&&q.t<=p.t);
  let length=r.distance/st.length,h=st.length?meanAngle(st.map(q=>q.h)):null;
  let straight=qs.every(q=>{let z=M.inverse(a,q);if(z.distance<5)return true;let angle=M.lon(z.bearing-r.bearing)*Math.PI/180;return Math.abs(z.distance*Math.sin(angle))<=(good?6:medium?8:worst)&&z.distance*Math.cos(angle)>=-worst&&z.distance*Math.cos(angle)<=r.distance+worst});
  if(st.length<(good?30:medium?35:40)||length<.35||length>1.2||!straight||!st.every(q=>M.ang(q.h,h)<18))continue;
  let leg={bearing:r.bearing,raw:h,length,offset:M.lon(r.bearing-h),distance:r.distance,accuracy:worst,fixes:qs.length+1};
  let match=s.legs.find(q=>M.ang(q.bearing,leg.bearing)>=45&&M.ang(q.offset,leg.offset)<=12&&Math.abs(q.length-leg.length)/Math.min(q.length,leg.length)<=.15);
  if(match)s.cal={length:(match.length+leg.length)/2,offset:M.lon(meanAngle([match.offset,leg.offset])),at:p.t,quality:"two-leg"};
  s.legs.push(leg);s.legs=s.legs.slice(-6);s.calPoints=[p];return;
 }
 s.calPoints.push(p);
}
function readiness(s,now,sensors){
 if(!s||s.status!=="active"||s.source!=="gps")return {ok:false,code:"NO_FIX",reason:"يلزم موقع حديث أولًا."};
 if(!s.cal)return {ok:false,code:"NO_CAL",reason:"المعايرة لم تكتمل (مقطعان مستقيمان مختلفا الاتجاه)."};
 if(s.anchorBad||s.lastBad>s.lastFix.t)return {ok:false,code:"GAP",reason:"انقطعت القياسات بعد آخر تثبيت."};
 if(!sensors||!sensors.ready||now-sensors.motion>1000||now-sensors.heading>1200||sensors.motion>now+100||sensors.heading>now+100)return {ok:false,code:"SENSOR",reason:"الحركة أو الاتجاه المطلق غير متاح باستمرار."};
 if(now-s.lastFix.t<0||now-s.lastFix.t>5000||s.lastFix.accuracy>20)return {ok:false,code:"STALE",reason:"انتظر GPS حديثًا بدقة معلنة 20 م أو أفضل."};
 return {ok:true,code:"READY",reason:"جاهز لاختبار قصير بمستشعرات الهاتف."};
}
function updateCourse(s,p,gap){
 if(gap||!s.courseAnchor){s.course=null;s.courseAnchor=p;return}
 let a=s.courseAnchor,elapsed=p.t-a.t;
 if(elapsed<=0||elapsed>20000){s.course=null;s.courseAnchor=p;return}
 let r=M.inverse(a,p),threshold=Math.max(5,a.accuracy+p.accuracy);
 if(r.distance>=threshold&&r.bearing!==null){s.course={bearing:r.bearing,t:p.t,src:"gps"};s.courseAnchor=p}
}
function accept(s,f,now){
 if(!validFix(f,now)||s.status!=="active"||f.t<=s.lastFix.t)return false;
 let p=point(f),dt=(p.t-s.lastFix.t)/1000;
 if(s.lastFix.src!=="manual"&&dt<=60&&distance(s.lastFix,p)>4*dt+s.lastFix.accuracy+p.accuracy+10)return false;
 let wasPdr=s.source==="pdr";
 let gap=!!s.provisional||s.pendingGap||s.source==="lost"||((p.t-s.lastFix.t)>MAX_AGE&&!wasPdr)||(wasPdr&&distance(s.pos,p)>3);
 // The correction after PDR must never be drawn as an observed movement.
 if(gap){p.gap=true;s.calPoints=[];s.legs=[];s.cal=null}
 s.provisional=null;s.headingGap=null;s.awaitMotion=false;s.useFallback=false;s.anchorBad=false;calibrate(s,p);updateCourse(s,p,gap||wasPdr);s.lastFix=p;s.pos=p;s.source="gps";s.estimated=0;s.budget=p.accuracy;s.reason="";s.pendingGap=false;s.pdrLast=null;s.preReturnGap=false;append(s,p,gap);return true;
}
// Absolute device headings only. Keep estimates separate from calibration samples.
function provisional(s,now,sensors){
 const a=s.lastFix;
 if(!sensors.motion&&now-a.t<=4000){s.awaitMotion=true;lose(s,"بانتظار الحركة.");return}
 // Continue normal walking as long as genuine motion samples are arriving.
 // The uncertainty grows; elapsed time alone is not a reason to lose the trace.
 if(now-sensors.motion>1000||!sensors.motion){
  lose(s,"توقفت قراءات الحركة.");return
 }
 const len=s.cal?.length??(sensors.stride>=.35&&sensors.stride<=1.2?sensors.stride:.7);
 const state=s.provisional??={length:len,missing:0};
 if(s.source!=="pdr"){
  const tail=s.mode==="back"?s.returnTrail.at(-1)||s.returnStart:s.measurements.at(-1)||s.origin;
  if(tail&&distance(tail,a)>.1)append(s,a,true);
  if(s.status!=="active")return;
  s.course=null;s.source="pdr";s.pos=point(a,"pdr");s.estimated=0
 }
 s.reason="موضع تقديري من اتجاه الهاتف والخطوات";
 for(const q of s.steps){
  if(q.t<=(s.pdrLast??a.t)||q.t>now)continue;
  if(q.afterGap)state.missing+=q.afterGap;
  s.estimated+=state.length;
  s.budget=a.accuracy+.55*s.estimated+state.missing*state.length;
  const h=M.wrap(q.h+(s.cal?.offset||0));
  const p=point({...M.forward(s.pos,h,state.length),accuracy:s.budget,t:q.t},"pdr",!!q.afterGap);
  s.pos=p;s.pdrLast=q.t;s.course={bearing:h,t:q.t,src:"pdr"};
  if(s.mode==="back"&&q.t<=s.returnAt){s.preReturnGap=true;continue}
  if(s.preReturnGap){p.gap=true;s.preReturnGap=false}
  append(s,p,true);
  if(s.status!=="active")return
 }
 if(s.headingGap)s.course=null
}
function refresh(s,now,sensors,force=false){
 if(!s||s.status!=="active")return;
 if(now-s.lastFix.t<0){lose(s,"تغير وقت الهاتف؛ يلزم موقع جديد.");return}
 if(s.awaitMotion){
  s.awaitMotion=false;
  if(s.source==="lost"&&now-s.lastFix.t<=4000&&!s.anchorBad&&sensors?.allowEstimate&&sensors.motion&&now-sensors.motion<=1000){s.source="gps";force=true}
  else if(!sensors?.motion&&now-s.lastFix.t<=4000)s.awaitMotion=true
 }
 if((s.source!=="pdr"&&!force&&now-s.lastFix.t<=MAX_AGE)||s.source==="lost")return;
 let anchor=s.lastFix,st=s.steps.filter(q=>q.t>anchor.t&&q.t<=now);
 const extend=s.cal&&(!sensors?.ready||now-sensors.heading>1200||now-anchor.t>MAX_PDR_TIME||st.length*s.cal.length>MAX_PDR||anchor.accuracy+st.length*s.cal.length*.55>MAX_BUDGET);
 if((!s.cal||s.useFallback||s.provisional||extend)&&sensors?.allowEstimate&&anchor.src==="gps"&&!s.anchorBad&&s.lastBad<=anchor.t){
  provisional(s,now,sensors);return
 }
 if(!s.cal||!finite(s.cal.length)||s.cal.length<.35||s.cal.length>1.2||!finite(s.cal.offset)||s.anchorBad||s.lastBad>anchor.t||!sensors||!sensors.ready||now-sensors.motion>1000||now-sensors.heading>1200||now-anchor.t>MAX_PDR_TIME){lose(s,now-anchor.t>MAX_PDR_TIME?"انتهت مدة التقدير.":!s.cal?"لم تكتمل معايرة المشي قبل فقد الموقع. المسار محفوظ.":s.anchorBad||s.lastBad>anchor.t?"انقطعت القياسات بعد آخر نقطة.":!sensors||now-sensors.motion>1000?"انقطعت قراءات الحركة.":now-sensors.heading>1200?"انقطع اتجاه الهاتف.":"العدّاد أو الاتجاه غير جاهز.");return}
 let travelled=st.length*s.cal.length,budget=anchor.accuracy+travelled*.55;
 if(travelled>MAX_PDR||budget>MAX_BUDGET){lose(s,"بلغ التقدير حد التجربة؛ لا يوجد موقع حالي موثوق.");return}
 // Replay each measured step, preserving turns, rather than one straight chord
 // between the last GPS position and the position projected after the timeout.
 let cutoff=s.pdrLast??anchor.t, pos=s.source==="pdr"?s.pos:anchor;
 let preReturn=!!s.preReturnGap;
 if(s.source!=="pdr"){
   // GPS may have provided a newer fix than the last saved breadcrumb.
   const tail=s.mode==="back"?s.returnTrail.at(-1)||s.returnStart:s.measurements.at(-1)||s.origin;
   if(tail&&distance(tail,anchor)>.1)append(s,anchor,true);
   if(s.status!=="active")return;
   s.course=null;
 }
 s.source="pdr";s.estimated=travelled;s.budget=budget;s.reason="تقدير قصير من الخطوات والاتجاه؛ قد ينحرف.";
 for(let i=0;i<st.length;i++){let q=st[i];if(q.t<=cutoff)continue;let bearing=M.wrap(q.h+s.cal.offset);
   pos=point({...M.forward(pos,bearing,s.cal.length),t:q.t,accuracy:anchor.accuracy+(i+1)*s.cal.length*.55},"pdr");
   s.pdrLast=q.t;s.course={bearing,t:q.t,src:"pdr"};s.pos=pos;
   // Movement before the return-button timestamp belongs to the outward
   // segment; do not label it as a measured return. Preserve a gap at the
   // transition if it was reconstructed only after the button press.
   if(s.mode==="back"&&finite(s.returnAt)&&q.t<=s.returnAt){preReturn=true;continue}
   if(preReturn){pos.gap=true;append(s,pos,true);preReturn=false}
   else append(s,pos);
   if(s.status!=="active")break;
 }
 s.preReturnGap=preReturn;
 if(s.status==="active"){s.pos=point({...pos,t:s.pdrLast??anchor.t,accuracy:budget},"pdr")}
}
function startReturn(s,now=Date.now()){
 if(!s)return false;if(s.mode==="back")return true;
 let trace=[s.origin,...s.measurements];let last=trace.at(-1);
 if(s.source!=="lost"&&distance(last,s.pos)>1)trace.push({...s.pos});
 s.returnPath=trace.slice();s.returnStart={...s.pos};s.returnAt=now;s.returnTrail=[];s.mode="back";return true;
}
// Return proximity is a prompt, not a GPS fix or a stop command.
function continuationEvent(s,now=Date.now()){
 if(!s||s.status!=="active"||s.ride)return null;
 if(s.source!=="lost")s.continuationLossSeen=false;
 if(s.mode==="back"&&s.source!=="lost"&&finite(s.returnAt)&&s.returnStart&&
    s.continuationNearFor!==s.returnAt&&now>=s.pos.t&&now-s.pos.t<=15000&&
    distance(s.returnStart,s.origin)>45&&distance(s.pos,s.origin)<=30){
   s.continuationNearFor=s.returnAt;
   s.continuationPrompt={kind:"near",at:s.pos.t,point:{...s.pos},
      estimated:s.source!=="gps"||!finite(s.pos.accuracy)||s.pos.accuracy>20};
 }
 if(s.source==="lost"&&!s.continuationLossSeen&&!s.continuationPrompt){
   s.continuationLossSeen=true;s.continuationPrompt={kind:"lost",at:now};
 }
 return s.continuationPrompt||null;
}
// A user may keep walking after passing the origin. Retain the entire old
// return cycle and all samples after the proximity prompt. Never snap PDR to
// the origin or manufacture a connection across a gap.
function continueAfterReturn(s){
 const prompt=s?.continuationPrompt;
 if(!s)return false;
 s.continuationPrompt=null;
 if(!prompt||prompt.kind!=="near"||s.mode!=="back"||!prompt.point)return false;
 const pivot=prompt.point,after=s.returnTrail.filter(p=>p.t>prompt.at);
 (s.completedReturns??=[]).push({origin:{...s.origin},measurements:s.measurements,
   returnPath:s.returnPath,returnTrail:s.returnTrail.filter(p=>p.t<=prompt.at),
   returnStart:s.returnStart,returnAt:s.returnAt,nearAt:prompt.at,estimated:prompt.estimated});
 // The retained origin is the actual original reference, not the estimate.
 const first={...pivot,gap:!!pivot.gap||distance(s.origin,pivot)>6||
   !finite(pivot.accuracy)||pivot.accuracy>20};
 s.measurements=[first,...after];
 s.returnPath=[];s.returnTrail=[];s.returnStart=null;s.returnAt=null;
 s.preReturnGap=false;s.mode="out";
 return true;
}
function restore(s){
 if(!s||![3,4,5].includes(s.version)||!s.origin||!Array.isArray(s.measurements)||!s.lastFix||!s.pos)return null;
 let resume=s.status==="active"||(s.version===3&&s.status==="paused"&&/انقطعت الجلسة|لم يُسمح بالموقع|تعذر استئناف/.test(s.reason||""));
 if(s.version===3){
   s.returnTrail=[];s.returnStart=null;
   if(s.mode==="back"&&Array.isArray(s.returnPath)&&s.returnPath.length){
     let last=s.returnPath.at(-1);s.returnStart={...last};
     // Old records combined outward and return samples. Recover only samples
     // strictly newer than the frozen return snapshot.
     if(finite(last.t))s.returnTrail=s.measurements.filter(p=>p.t>last.t);
     s.measurements=s.measurements.filter(p=>p.t<=last.t);
   }
 }
 s.version=5;s.returnTrail=Array.isArray(s.returnTrail)?s.returnTrail:[];s.returnPath=Array.isArray(s.returnPath)?s.returnPath:[];
 s.source="lost";s.pendingGap=true;s.status=resume?"active":"paused";s.cal=null;s.legs=[];s.steps=[];s.calPoints=[];s.anchorBad=true;s.course=null;s.courseAnchor=null;s.pdrLast=null;
 s.reason=resume?"المسار محفوظ؛ جارٍ استعادة الموقع تلقائيًا.":"التسجيل متوقف؛ آخر موضع محفوظ.";return s;
}
function course(s,now){return s&&s.status==="active"&&s.source!=="lost"&&s.course?.src===s.source&&now>=s.course.t&&now-s.course.t<=(s.source==="pdr"?2500:8000)?s.course.bearing:null}
return {MAX_FIX,MAX_AGE,MAX_PDR,MAX_BUDGET,newTrip,validFix,accept,addStep,interrupted,refresh,startReturn,continuationEvent,continueAfterReturn,restore,course,lose,readiness,CAL_MAX_ACCURACY};
});
