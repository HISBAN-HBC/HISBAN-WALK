const CACHE="hisban-walk-shell-v02",ATLAS="hisban-walk-atlas-v02";
const SHELL=["./","./index.html","./style.css","./nav-math.js","./walk.js","./map.js","./maps/atlas.js","./app.js","./manifest.json","./icon-192.png","./icon-512.png"];
self.addEventListener("install",e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener("activate",e=>e.waitUntil(self.clients.claim()));
self.addEventListener("fetch",e=>{if(e.request.method!=="GET"||new URL(e.request.url).origin!==location.origin)return;let path=new URL(e.request.url).pathname;if(path.endsWith(".bin")){e.respondWith(caches.open(ATLAS).then(c=>c.match(e.request)).then(r=>r||fetch(e.request)));return}e.respondWith(caches.open(CACHE).then(async c=>{let r=await c.match(e.request);if(r)return r;try{return await fetch(e.request)}catch(err){return e.request.mode==="navigate"?(await c.match("./index.html"))||Response.error():Response.error()}}))});
