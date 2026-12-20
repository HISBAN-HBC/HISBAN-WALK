/* HISBAN WALK research prototype. No geolocation or networking in this engine. */
(function(root,factory){if(typeof module==="object"&&module.exports)module.exports=factory(require("./nav-math.js"));else root.Walk=factory(root.NavMath)})(globalThis,function(M){
"use strict";
const POLICY={maxGap:1000,maxHeadingAge:1200,maxTilt:30,maxDistance:500,maxBudget:100,strideFraction:.15,countFraction:.10,headingDegrees:15,maxStartError:30};
const finite=x=>typeof x==="number"&&Number.isFinite(x);
function heading(e){if(e.absolute!==true||![e.alpha,e.beta,e.gamma].every(finite)||Math.abs(e.beta)>POLICY.maxTilt||Math.abs(e.gamma)>POLICY.maxTilt)return null;return M.wrap(360-e.alpha)}
function calibrate(a,b){if(!a||!b||![a.raw,a.truth,b.raw,b.truth].every(finite))throw Error("معايرة الاتجاه ناقصة");if(M.ang(a.truth,b.truth)<45||M.ang(a.raw,b.raw)<30)throw Error("استخدم اتجاهين حقيقيين يفصل بينهما 45° على الأقل");let x=M.lon(a.truth-a.raw),y=M.lon(b.truth-b.raw);if(M.ang(x,y)>15)throw Error("قراءتا الاتجاه غير متسقتين");return M.lon(x+M.lon(y-x)/2)}
function stride(distance,steps){if(!finite(distance)||distance<10||distance>100||!Number.isInteger(steps)||steps<10||distance/steps<.3||distance/steps>1.3)throw Error("مسافة المعايرة 10–100 م، وطول الخطوة بين 0.30 و1.30 م");return distance/steps}
class Detector{
constructor(){this.reset()}reset(){this.base=null;this.last=null;this.peak=null;this.prevPeak=null;this.armed=true;this.run=[];this.period=null;this.steady=false;this.since=null;this.sum=0;this.samples=0;this.ready=false}
push(t,v,sample=null){if(!finite(t)||!finite(v)||v<0||v>40)return {invalid:true};if(this.last!==null&&(t<=this.last||t-this.last>POLICY.maxGap)){this.reset();return {gap:true}}
let dt=this.last===null?0:t-this.last;this.last=t;if(this.base===null)this.base=v;
const high=v-this.base;this.base+= (1-Math.exp(-dt/500))*high;this.samples++;
if(!this.ready){
 if(this.since===null)this.since=t;
 this.sum+=v;
 // Warm up on a continuous stream with plausible gravity, even if the hand moves.
 if(t-this.since>=1500&&this.samples>=15){
   let mean=this.sum/this.samples;
   if(mean>=7&&mean<=13){this.ready=true;this.base=mean}
   else{this.since=t;this.samples=0;this.sum=0}
 }
 return {};
}
if(high>1.0&&this.armed){
 this.peak=t;this.armed=false;this.hook=sample;
}
if(!this.armed&&high<.22){
 this.armed=true;
 const p=this.peak;this.peak=null;
 if(p===null||t-p<32||t-p>380)return {};
 const gap=this.prevPeak===null?Infinity:p-this.prevPeak;
 if(gap<380)return {};
 const item={t:p,meta:this.hook};this.prevPeak=p;
 if(gap>1150){this.run=[item];this.period=null;this.steady=false;return {}}
 if(this.period!==null&&Math.abs(gap-this.period)>Math.max(120,this.period*.28)){
   this.run=[item];this.period=null;this.steady=false;return {};
 }
 this.period=this.period===null?gap:.7*this.period+.3*gap;
 if(this.steady)return {beats:[item]};
 this.run.push(item);
 if(this.run.length>=3){this.steady=true;const beats=this.run;this.run=[];return {beats}}
}
return {}
}
}
function budget(s){return s.startError+s.walked*(POLICY.strideFraction+POLICY.countFraction+POLICY.headingDegrees*Math.PI/180)}
function newTrip(origin,startError,dest,length,offset){origin=M.coord(origin);if(!finite(startError)||startError<0||startError>POLICY.maxStartError)throw Error("نقطة انطلاق غير دقيقة (حد التجربة 30 م)");if(!finite(length)||length<.3||length>1.3||!finite(offset))throw Error("المعايرة مطلوبة");return {version:1,origin,pos:{...origin},startError,dest:dest?{...M.coord(dest),name:String(dest.name||"الوجهة")}:null,length,offset,walked:0,steps:0,track:[{...origin}],measurements:[],mode:"out",status:"active",returnIndex:0,returnDirect:false,reason:""}}
function block(s,reason){if(s&&s.status==="active"){s.status="blocked";s.reason=reason}return s}
function step(s,h,t=null){if(s.status!=="active")return false;if(!finite(h)){block(s,"فقد اتجاه الخطوة");return false}try{s.pos=M.forward(s.pos,M.wrap(h),s.length)}catch(e){block(s,"تعذر حساب الموقع");return false}s.steps++;s.walked+=s.length;s.measurements.push({step:s.steps,elapsedMs:finite(t)?t:null,heading:M.wrap(h),...s.pos});if(s.mode==="out"&&M.inverse(s.track[s.track.length-1],s.pos).distance>=5)s.track.push({...s.pos});if(s.walked>=POLICY.maxDistance||budget(s)>=POLICY.maxBudget)block(s,"بلغت حد سياسة التجربة؛ لا يوجد توجيه موثوق");return true}
function setReturn(s){if(s.status!=="active")return false;s.mode="back";if(M.inverse(s.track[s.track.length-1],s.pos).distance>=1)s.track.push({...s.pos});s.returnIndex=Math.max(0,s.track.length-2);s.returnDirect=false;return true}
function target(s){if(s.status!=="active")return null;let p=s.mode==="back"?(s.returnDirect?s.origin:s.track[s.returnIndex]):s.dest;if(!p)return null;let r=M.inverse(s.pos,p);return {...r,close:r.distance<=Math.max(5,budget(s)),name:s.mode==="back"?((s.returnIndex===0||s.returnDirect)?"نقطة الانطلاق":"نقطة مسجلة في طريق العودة"):p.name,point:p}}
function confirmWaypoint(s){if(s.status!=="active"||s.mode!=="back")return false;if(s.returnIndex===0||s.returnDirect){s.status="ended";s.reason="أكدت بنفسك الوصول إلى الانطلاق";return true}s.returnIndex--;return true}
function restore(s){if(s&&s.version===1&&s.status==="active")block(s,"انقطعت الجلسة؛ لا يمكن حساب الحركة أثناء الغياب");return s}
function places(obj){if(!obj||obj.type!=="FeatureCollection"||!Array.isArray(obj.features)||obj.features.length>10000)throw Error("GeoJSON FeatureCollection حتى 10000 نقطة");let out=[];for(let f of obj.features){if(f?.geometry?.type!=="Point")continue;let c=f.geometry.coordinates,p=f.properties||{},name=p["name:ar"]||p.name||p["name:fr"];if(!Array.isArray(c)||c.length<2||typeof name!=="string"||!name.trim())continue;try{let q=M.coord({lon:c[0],lat:c[1]});out.push({...q,name:name.trim().slice(0,120),source:"imported"})}catch(e){}}if(!out.length)throw Error("لا توجد نقاط مسماة صالحة");return out}
return {POLICY,heading,calibrate,stride,Detector,budget,newTrip,step,block,setReturn,target,confirmWaypoint,restore,places};
});
