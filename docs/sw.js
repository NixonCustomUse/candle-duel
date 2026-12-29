/* 離線也能玩同一支手機的模式。BUILD 由 build.py 換成內容的雜湊，一改版就換新快取。 */
const CACHE='candle-duel-9ce03e2330',FILES=['./','manifest.webmanifest','icon-192.png','icon-180.png','vendor/peerjs.min.js','vendor/qrcode.js'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n!==CACHE&&n!=='candle-duel-fonts').map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  const r=e.request,u=new URL(r.url);if(r.method!=='GET')return;
  if(/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)){ // 字型：有快取就用
    e.respondWith(caches.open('candle-duel-fonts').then(c=>c.match(r).then(h=>h||fetch(r).then(x=>{if(x.ok)c.put(r,x.clone());return x}))));return}
  if(u.origin!==location.origin)return;
  // 自己的檔案：先抓新的，沒網路才用快取
  e.respondWith(fetch(r).then(x=>{if(x.ok){const y=x.clone();caches.open(CACHE).then(c=>c.put(r.mode==='navigate'?'./':r,y))}return x}).catch(()=>caches.match(r.mode==='navigate'?'./':r)));
});
