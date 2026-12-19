(function(root,factory){if(typeof module==="object"&&module.exports)module.exports=factory(require("./nav-math.js"));else root.Desert=factory(root.NavMath)})(globalThis,function(M){
"use strict";
const MAX_FIX=30, MAX_AGE=8000, MAX_PDR=100, MAX_PDR_TIME=90000, MAX_BUDGET=35, MAX_TRACE=16000;
const finite=Number.isFinite, distance=(a,b)=>M.inverse(a,b).distance;
const point=(p,src="gps",gap=false)=>({...M.coord(p),t:p.t,accuracy:p.accuracy,src,gap});
function meanAngle(a){let x=0,y=0;for(let h of a){x+=Math.cos(h*Math.PI/180);y+=Math.sin(h*Math.PI/180)}return M.wrap(Math.atan2(y,x)*180/Math.PI)}
function newTrip(f,dest=null){let p=point(f);return {version:4,origin:p,pos:p,lastFix:p,dest,source:"gps",status:"active",mode:"out",measurements:[],returnPath:[],returnTrail:[],returnStart:null,returnAt:null,cal:null,legs:[],calPoints:[p],steps:[],lastBad:f.t,anchorBad:false,estimated:0,budget:p.accuracy,pendingGap:false,reason:"",pdrLast:null,course:null,courseAnchor:p}}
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
function calibrate(s,p){
 if(p.accuracy>8||s.anchorBad){s.calPoints=[];return}
 // Sliding window: an early turn or short first leg must not permanently
 // disqualify a later straight section. Two independent directions required.
 s.calPoints=s.calPoints.filter(q=>q.accuracy<=8&&q.t>=s.lastBad&&p.t-q.t<=120000).slice(-120);
 for(let i=0;i<s.calPoints.length;i++){
  let a=s.calPoints[i],r=M.inverse(a,p),good=a.accuracy<=5&&p.accuracy<=5;
  let minimum=good?35:45;
  if(r.distance<minimum||r.distance>100)continue;
  let st=s.steps.filter(q=>q.t>a.t&&q.t<=p.t);
  let length=r.distance/st.length,h=st.length?meanAngle(st.map(q=>q.h)):null;
  let straight=s.calPoints.slice(i).every(q=>{let z=M.inverse(a,q);return z.distance<5||Math.abs(z.distance*Math.sin(M.lon(z.bearing-r.bearing)*Math.PI/180))<=(good?6:8)});
  if(st.length<(good?30:35)||length<.35||length>1.2||!straight||!st.every(q=>M.ang(q.h,h)<18))continue;
  let leg={bearing:r.bearing,raw:h,length,offset:M.lon(r.bearing-h)};
  let match=s.legs.find(q=>M.ang(q.bearing,leg.bearing)>=45&&M.ang(q.offset,leg.offset)<=12&&Math.abs(q.length-leg.length)/Math.min(q.length,leg.length)<=.15);
  if(match)s.cal={length:(match.length+leg.length)/2,offset:M.lon(meanAngle([match.offset,leg.offset]))};
  s.legs.push(leg);s.legs=s.legs.slice(-6);s.calPoints=[p];return;
 }
 s.calPoints.push(p);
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
 if(dt<=60&&distance(s.lastFix,p)>4*dt+s.lastFix.accuracy+p.accuracy+10)return false;
 let wasPdr=s.source==="pdr";
 let gap=s.pendingGap||s.source==="lost"||((p.t-s.lastFix.t)>MAX_AGE&&!wasPdr)||(wasPdr&&distance(s.pos,p)>3);
 // The correction after PDR must never be drawn as an observed movement.
 if(gap){p.gap=true;s.calPoints=[];s.legs=[];s.cal=null}
 s.anchorBad=false;calibrate(s,p);updateCourse(s,p,gap||wasPdr);s.lastFix=p;s.pos=p;s.source="gps";s.estimated=0;s.budget=p.accuracy;s.reason="";s.pendingGap=false;s.pdrLast=null;s.preReturnGap=false;append(s,p,gap);return true;
}
function refresh(s,now,sensors){
 if(!s||s.status!=="active")return;
 if(now-s.lastFix.t<0){lose(s,"تغير وقت الهاتف؛ يلزم موقع جديد.");return}
 if(now-s.lastFix.t<=MAX_AGE||s.source==="lost")return;
 let anchor=s.lastFix,st=s.steps.filter(q=>q.t>anchor.t&&q.t<=now);
 if(!s.cal||s.anchorBad||s.lastBad>anchor.t||!sensors||!sensors.ready||now-sensors.motion>1000||now-sensors.heading>1200||now-anchor.t>MAX_PDR_TIME){lose(s,"لا توجد قياسات مستمرة ومعايرة كافية دون GPS؛ المسار محفوظ.");return}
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
function restore(s){
 if(!s||![3,4].includes(s.version)||!s.origin||!Array.isArray(s.measurements)||!s.lastFix||!s.pos)return null;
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
 s.version=4;s.returnTrail=Array.isArray(s.returnTrail)?s.returnTrail:[];s.returnPath=Array.isArray(s.returnPath)?s.returnPath:[];
 s.source="lost";s.pendingGap=true;s.status=resume?"active":"paused";s.cal=null;s.legs=[];s.steps=[];s.calPoints=[];s.anchorBad=true;s.course=null;s.courseAnchor=null;s.pdrLast=null;
 s.reason=resume?"المسار محفوظ؛ جارٍ استعادة الموقع تلقائيًا.":"التسجيل متوقف؛ آخر موضع محفوظ.";return s;
}
function course(s,now){return s&&s.status==="active"&&s.source!=="lost"&&s.course?.src===s.source&&now>=s.course.t&&now-s.course.t<=(s.source==="pdr"?2500:8000)?s.course.bearing:null}
return {MAX_FIX,MAX_AGE,MAX_PDR,MAX_BUDGET,newTrip,validFix,accept,addStep,interrupted,refresh,startReturn,restore,course,lose};
});
