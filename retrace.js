// Ordered local breadcrumbs, metres east/right and north/forward.
(function(root){
function next(path,state,here,h){
 let i=state.cursor??path.length-1;
 const dist=j=>Math.hypot(path[j][0]-here[0],path[j][1]-here[1]);
 if(i<0||!path.length)return null;
 // Only advance through adjacent breadcrumbs. Do not jump across loops.
 while(i>0&&dist(i)<.82)i--;
 state.cursor=i;
 if(i===0&&dist(0)<.82)return {dir:'none',label:'قرب بداية المقطع التقديرية',meters:dist(0),index:0};
 const target=path[i],ang=Math.atan2(target[0]-here[0],target[1]-here[1])*180/Math.PI;
 const d=((ang-h+540)%360+360)%360-180;
 let dir=!Number.isFinite(h)?'none':Math.abs(d)>150?'back':Math.abs(d)<27?'ahead':d>0?'right':'left';
 if(dist(i)>6)dir='none';
 const label=dist(i)>6?'بعيد عن الأثر · راجع الرسم':({back:'استدر',ahead:'مباشرة',left:'يسارًا',right:'يمينًا',none:'بانتظار الاتجاه'})[dir];
 return {dir,label,index:i,meters:dist(i)+i*state.len}
}
root.Retrace={next};
})(globalThis)
