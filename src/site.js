/* 只有網站版才有：離線快取，和「放到主畫面」的提示 */
{
if('serviceWorker'in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});
const box=document.querySelector('#install'),say=box.querySelector('span'),go=box.querySelector('button');
const app=matchMedia('(display-mode: standalone)').matches||navigator.standalone;
if(!app){
  if(/iPhone|iPad|iPod/.test(navigator.userAgent)){say.textContent='在 Safari 按分享，再選「加入主畫面」。';box.hidden=false}
  addEventListener('beforeinstallprompt',e=>{e.preventDefault();say.textContent='不用商店，也不佔什麼空間。';box.hidden=go.hidden=false;go.onclick=()=>e.prompt()});
  addEventListener('appinstalled',()=>box.hidden=true);
}
}
