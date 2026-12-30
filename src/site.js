/* 只有網站版才有：離線快取，和「放到主畫面」的提示（規則頁最下面） */
{
if('serviceWorker'in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});
const app=matchMedia('(display-mode: standalone)').matches||navigator.standalone;let ask=null,done=app;
addEventListener('beforeinstallprompt',e=>{e.preventDefault();ask=e});
addEventListener('appinstalled',()=>done=true);
window.Install=()=>done?null:ask?{text:'不用商店，也不佔什麼空間。',go:()=>ask.prompt()}:/iPhone|iPad|iPod/.test(navigator.userAgent)?{text:'在 Safari 按分享，再選「加入主畫面」。'}:null;
}
