const VERSION='29bf366bff41837d'
const FILES=[
  "assets/OFL.txt",
  "assets/alert.wav",
  "assets/apple-touch-icon.png",
  "assets/bar.svg",
  "assets/chrome.webp",
  "assets/cyrillic.woff2",
  "assets/diary-photos.svg",
  "assets/diary-tape.svg",
  "assets/forge-192.png",
  "assets/forge-512.png",
  "assets/forge.webp",
  "assets/latin.woff2",
  "assets/maskable.png",
  "assets/trend.svg",
  "css/base.css",
  "css/detail.css",
  "css/diary.css",
  "css/home.css",
  "css/nav.css",
  "css/training.css",
  "index.html",
  "js/app.js",
  "js/backup.js",
  "js/calendar.js",
  "js/catalog.js",
  "js/controls.js",
  "js/core.js",
  "js/diary.js",
  "js/editor.js",
  "js/history.js",
  "js/home.js",
  "js/icons.js",
  "js/nav.js",
  "js/optics.js",
  "js/profile.js",
  "js/solver.js",
  "js/stats.js",
  "js/tools.js",
  "js/training.js",
  "manifest.webmanifest",
  "shaders/glass.js"
]
// cache logic
const ROOT=self.registration.scope
const PREFIX='forge:'+ROOT+':'
const CACHE=PREFIX+VERSION
// Only activate after old controlled clients close, including any running session.
self.addEventListener('install',event=>event.waitUntil(
 caches.open(CACHE).then(cache=>cache.addAll(FILES.map(f=>new Request(new URL(f,ROOT),{cache:'reload'}))))
))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith(PREFIX)&&key!==CACHE)await caches.delete(key)
 await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
 const req=event.request
 if(req.method!=='GET'||!req.url.startsWith(ROOT))return
 const path=req.url.slice(ROOT.length).split('?')[0]||'index.html'
 if(!FILES.includes(path))return
 event.respondWith((async()=>{
  const cache=await caches.open(CACHE)
  const hit=await cache.match(new URL(path,ROOT).href)
  if(!hit)return fetch(req)
  const range=req.headers.get('Range')?.match(/^bytes=(\d+)-(\d*)$/)
  if(range){
   const data=await hit.arrayBuffer(),a=Number(range[1]),b=range[2]?Math.min(+range[2],data.byteLength-1):data.byteLength-1
   if(a>b)return new Response(null,{status:416})
   return new Response(data.slice(a,b+1),{status:206,headers:{'Content-Range':'bytes '+a+'-'+b+'/'+data.byteLength,'Content-Length':String(b-a+1),'Content-Type':hit.headers.get('Content-Type'),'Accept-Ranges':'bytes'}})
  }
  return hit
 })())
})
