/* HISBAN NAV — WGS84 direct/inverse, manual dead reckoning.
   All angles in degrees, all distances in metres, north/east positive.
   Vincenty iterations; spherical fallback for rare non-convergence in inverse.
   No position sensors, geolocation or network. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.NavMath=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const a=6378137,f=1/298.257223563,b=(1-f)*a,R=6371008.8,rad=Math.PI/180,deg=180/Math.PI;
const wrap=x=>((x%360)+360)%360,lon=x=>wrap(x+180)-180,ang=(x,y)=>Math.abs(lon(x-y));
const ok=(v,min,max,label)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)throw new Error(label+' خارج النطاق');return v;};
function coord(p){if(!p||typeof p!=='object')throw Error('إحداثيات غير صالحة');return {lat:ok(p.lat,-89.999999,89.999999,'خط العرض'),lon:lon(ok(p.lon,-180,180,'خط الطول'))};}
function coeff(u2){return [1+u2/16384*(4096+u2*(-768+u2*(320-175*u2))),u2/1024*(256+u2*(-128+u2*(74-47*u2)))];}
function dSigma(B,ss,cs,c2){return B*ss*(c2+B/4*(cs*(-1+2*c2*c2)-B/6*c2*(-3+4*ss*ss)*(-3+4*c2*c2)));}
function forward(first,heading,metres){
 const p=coord(first),h=ok(heading,0,360,'الاتجاه')*rad,s=ok(metres,0,500000,'مسافة المرحلة بالمتر');
 if(s===0)return {...p};
 const U=Math.atan((1-f)*Math.tan(p.lat*rad)),su=Math.sin(U),cu=Math.cos(U),sh=Math.sin(h),ch=Math.cos(h),sa=cu*sh,ca2=1-sa*sa,sigma1=Math.atan2(su,cu*ch);
 const [A,B]=coeff(ca2*(a*a-b*b)/(b*b));
 let sigma=s/(b*A),prev=Infinity,i=0;
 while(Math.abs(sigma-prev)>1e-13&&i++<100){prev=sigma;const c2=Math.cos(2*sigma1+sigma);sigma=s/(b*A)+dSigma(B,Math.sin(sigma),Math.cos(sigma),c2);}
 if(!Number.isFinite(sigma)||i>=100)throw Error('تعذر حساب هذه المرحلة');
 const ss=Math.sin(sigma),cs=Math.cos(sigma),c2=Math.cos(2*sigma1+sigma);
 const tmp=su*ss-cu*cs*ch;
 const lat2=Math.atan2(su*cs+cu*ss*ch,(1-f)*Math.hypot(sa,tmp));
 const lambda=Math.atan2(ss*sh,cu*cs-su*ss*ch),C=f/16*ca2*(4+f*(4-3*ca2));
 const L=lambda-(1-C)*f*sa*(sigma+C*ss*(c2+C*cs*(-1+2*c2*c2)));
 return coord({lat:lat2*deg,lon:lon(p.lon+L*deg)});
}
function spherical(first,second){
 const p=coord(first),q=coord(second),p1=p.lat*rad,p2=q.lat*rad,L=lon(q.lon-p.lon)*rad;
 const k=Math.min(1,Math.max(0,Math.sin((p2-p1)/2)**2+Math.cos(p1)*Math.cos(p2)*Math.sin(L/2)**2));
 const central=2*Math.atan2(Math.sqrt(k),Math.sqrt(1-k));
 const y=Math.sin(L)*Math.cos(p2),x=Math.cos(p1)*Math.sin(p2)-Math.sin(p1)*Math.cos(p2)*Math.cos(L);
 return {distance:R*central,bearing:central<1e-12||Math.abs(Math.PI-central)<1e-9?null:wrap(Math.atan2(y,x)*deg),method:'sphere-fallback'};
}
function inverse(first,second){
 const p=coord(first),q=coord(second);
 if(Math.abs(p.lat-q.lat)<1e-13&&ang(p.lon,q.lon)<1e-13)return {distance:0,bearing:null,method:'WGS84'};
 const U1=Math.atan((1-f)*Math.tan(p.lat*rad)),U2=Math.atan((1-f)*Math.tan(q.lat*rad)),su1=Math.sin(U1),cu1=Math.cos(U1),su2=Math.sin(U2),cu2=Math.cos(U2),L=lon(q.lon-p.lon)*rad;
 let lambda=L,prev=Infinity,ss,cs,sigma,sa,ca2,c2,sl,cl,i=0;
 while(Math.abs(lambda-prev)>1e-12&&i++<200){
  sl=Math.sin(lambda);cl=Math.cos(lambda);ss=Math.hypot(cu2*sl,cu1*su2-su1*cu2*cl);cs=su1*su2+cu1*cu2*cl;
  if(ss<1e-15)return cs>0?{distance:0,bearing:null,method:'WGS84'}:spherical(p,q);
  sigma=Math.atan2(ss,cs);sa=cu1*cu2*sl/ss;ca2=Math.max(0,1-sa*sa);c2=ca2>1e-16?cs-2*su1*su2/ca2:0;
  const C=f/16*ca2*(4+f*(4-3*ca2));prev=lambda;
  lambda=L+(1-C)*f*sa*(sigma+C*ss*(c2+C*cs*(-1+2*c2*c2)));
 }
 if(i>=200||!Number.isFinite(lambda))return spherical(p,q);
 sl=Math.sin(lambda);cl=Math.cos(lambda);
 const [A,B]=coeff(ca2*(a*a-b*b)/(b*b));
 return {distance:b*A*(sigma-dSigma(B,ss,cs,c2)),bearing:wrap(Math.atan2(cu2*sl,cu1*su2-su1*cu2*cl)*deg),method:'WGS84'};
}
function distanceFrom(mode,x,y){
 switch(mode){case 'distance':return ok(x,0.001,500,'المسافة بالكيلومتر')*1000;case 'speed':return ok(x,0.01,300,'السرعة كم/س')*ok(y,0.01,1440,'المدة بالدقائق')/60*1000;case 'steps':return ok(x,1,1000000,'عدد الخطوات')*ok(y,0.1,3,'طول الخطوة بالمتر');default:throw Error('طريقة إدخال غير صالحة');}
}
function estimateError(metres,pct,headingError){
 // A deliberately simple planning budget (not a certified bound or probability).
 return metres*(ok(pct,0,100,'خطأ المسافة')/100+ok(headingError,0,90,'خطأ الاتجاه')*rad);
}
function routeState(start,startError,events){
 let pos=coord(start),error=ok(startError,0,1000000,'عدم يقين نقطة البداية'),moved=0,elapsed=0,track=[{...pos,type:'start',error}],history=[];
 if(!Array.isArray(events)||events.length>2000)throw Error('سجل الرحلة غير صالح أو طويل جدًا');
 for(const e of events){
  if(e.type==='move'){
   const d=ok(e.distance,0.001,500000,'مسافة المرحلة'),h=ok(e.heading,0,360,'الاتجاه');
   pos=forward(pos,h,d);error+=estimateError(d,e.distanceError,e.headingError);moved+=d;elapsed+=e.minutes==null?0:ok(e.minutes,0,1440,'المدة');
  }else if(e.type==='fix'){
   pos=coord(e);error=ok(e.error,0,1000000,'عدم يقين المرجع');
  }else throw Error('نوع سجل غير صالح');
  let point={...pos,error,type:e.type}; track.push(point);history.push({...e,...point});
 }
 return {pos,error,moved,elapsed,track,history};
}
return {forward,inverse,coord,distanceFrom,estimateError,routeState,wrap,lon,ang};
});
