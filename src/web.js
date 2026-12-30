/* 網站版的連線：兩支手機用 WebRTC 直接互傳（PeerJS），靠五碼桌號找到對方，不用帳號。
   對外長得跟 Claude 的 room 一樣（peers / presence / onPeers / onConnection），所以 net.js 只有一套。
   PeerJS 的公用伺服器只負責牽線，牌局資料不經過它；直連不通時才會走中繼，內容仍是加密的。

   手機一切到別的 app，整個網頁就會被系統凍住，連線多半也跟著死掉，但醒來的那一刻自己看不出來。
   所以每秒檢查一次「缺什麼補什麼」（link），醒來時（wake）先問對方還在不在，不在就立刻重牽。 */
const Web=(()=>{
const W={status:'idle',code:''},PRE='candle-duel-1-',ABC='ABCDEFGHJKMNPQRSTUVWXYZ23456789';
let peer=null,conn=null,host=false,mine={},theirs=null,timer=0,n=0,miss=0; // miss：敲門沒人應的次數
let seen=0,dialed=0,wait=3500,again=0,bad=0,last=0,woke=0,hid=0; // 都是時間。seen：對方最後一次有回應的那聲是什麼時候問的；wait：這次敲門等多久
const L=[];
const fire=()=>L.forEach(f=>f());
const set=s=>{if(W.status!==s){W.status=s;fire()}};
const send=o=>{if(conn?.open)try{conn.send(JSON.stringify(o))}catch{}};
const rand=()=>Math.random().toString(36).slice(2,12)||'x';
// 桌主的通行碼要固定：重新整理後伺服器才認得是同一個人，不會說桌號被占用
const token=()=>{try{let t=sessionStorage.getItem('cx-tok');if(!t)sessionStorage.setItem('cx-tok',t=rand()+rand());return t}catch{return rand()+rand()}};
W.newCode=()=>[...crypto.getRandomValues(new Uint8Array(5))].map(n=>ABC[n%ABC.length]).join('');
W.fixCode=t=>String(t||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5);
W.room={
  connected:()=>true,onConnection:f=>{setTimeout(()=>f(true));return()=>{}},onPeers:f=>{L.push(f);setTimeout(f);return()=>{}},
  peers:()=>[{peer:'me',sameTab:true,kind:'viewer',presence:mine},...(theirs?[{peer:'them',sameTab:false,kind:'viewer',presence:theirs}]:[])],
  presence:async p=>{mine={...mine};for(const k in p)if(p[k]===null)delete mine[k];else mine[k]=p[k];send({p:mine})}};
// 跟牽線伺服器的線通不通。不能等它說「好了」：它還記得我的時候什麼都不會回
const up=()=>!!peer&&!peer.destroyed&&!peer.disconnected&&!!peer.socket?._wsOpen();
function drop(){const c=conn;conn=null;theirs=null;try{c?.close()}catch{}if(W.status==='linked')W.status=host&&up()?'ready':'wait';fire()}
function hook(c){
  conn=c;seen=Date.now();
  const open=()=>{if(c!==conn)return;seen=Date.now();wait=3500;miss=0;send({p:mine})},shut=()=>{if(c===conn){drop();setTimeout(link,300)}};
  c.on('data',t=>{
    if(c!==conn)return;
    let d;try{d=typeof t==='string'&&t.length<20000?JSON.parse(t):null}catch{}
    if(d?.full){set('full');W.close(true);return}
    // 對方回了我問的那一聲，才算兩邊都通；只收得到不算
    if(d?.q)send({r:d.q});
    if(typeof d?.r==='number')seen=Math.max(seen,Math.min(d.r,Date.now()));
    if(d?.p&&typeof d.p==='object'){theirs=d.p;W.status='linked';fire()}
  });
  if(c.open)open();else c.on('open',open);
  c.on('close',shut);c.on('error',shut);
}
function make(){
  const p=peer=new Peer(PRE+(host?W.code:'g-'+rand()),{...window.PEER_OPTS,...(host&&{token:token()})});
  p.on('open',()=>{if(p===peer)link()});
  p.on('connection',c=>{
    if(p!==peer||!host){c.close();return}
    // 已經有客人在桌上：同一個人重連就換新線，別人就請他離開。
    // 客人說過他切出去了的話就讓坐：多半是他把頁面關掉，又重新打開
    if(conn?.open&&theirs&&!theirs.w&&Date.now()-seen<7000&&c.metadata?.id!==theirs.id){c.on('open',()=>{c.send('{"full":1}');setTimeout(()=>c.close(),500)});return}
    const old=conn;conn=null;try{old?.close()}catch{}hook(c);
  });
  p.on('error',e=>{
    if(p!==peer)return;
    if(e.type==='peer-unavailable'){if(!conn?.open)set('nohost')} // 桌主不在，link 會一直敲門
    else if(e.type==='unavailable-id'){peer=null;try{p.destroy()}catch{}}
  });
}
/** 缺什麼補什麼：沒有 peer 就建、跟伺服器斷了就重連、客人沒連上桌主就再敲一次門 */
function link(){
  if(!W.code)return;const now=Date.now();
  if(!up()&&now>=again){
    again=now+5000;
    if(!peer||peer.destroyed)make();
    else try{peer.disconnect();peer.reconnect()}catch{peer.destroy()} // 連到一半卡住的，也重來
  }
  if(up()){bad=0;if(!conn){if(host)set('ready');else{dialed=now;hook(peer.connect(PRE+W.code,{reliable:true,serialization:'raw',metadata:{id:mine.id}}))}}}
  else{bad||=now;if(!conn?.open&&now-bad>6000)set('offline')}
}
function beat(){
  const now=Date.now(),slept=now-last>5000;last=now;
  if(!W.code)return;
  if(slept&&!document.hidden){wake(true);return}
  if(n++%2)send({q:now});
  if(conn){
    const quiet=now-Math.max(seen,woke);
    // 對方說過他切出去了，就多等一會，他很快回來的話線還是通的
    if(conn.open?quiet>(theirs?.w?45000:9000):host?quiet>12000:now-dialed>(conn.peerConnection?.signalingState==='stable'?10000:wait)){
      const deaf=!host&&!conn.open;wait=Math.min(9000,wait*1.4);drop();if(deaf&&++miss>1)set('nohost');
    }
  }
  link();
}
/** 從背景回來。long：離開得夠久，跟伺服器的線多半也死了 */
function wake(long){
  const now=Date.now();if(!W.code||now-woke<1500)return;
  woke=last=now;bad=0;wait=3500;
  if(long&&peer&&!peer.destroyed){again=now+5000;try{peer.disconnect();peer.reconnect()}catch{peer.destroy();again=0}}
  if(conn?.open){const c=conn;send({q:now});setTimeout(()=>{if(c===conn&&seen<now){drop();link()}},1200)} // 問一聲，沒回就重牽
  else if(conn)drop();
  link();for(const t of[250,500,800])setTimeout(link,t);
}
function start(code,h){W.close(true);W.code=code;host=h;W.status='wait';again=bad=n=miss=0;wait=3500;last=Date.now();timer=setInterval(beat,1000);link();fire()}
W.host=code=>start(code,true);
W.join=code=>start(code,false);
W.close=keep=>{clearInterval(timer);W.code='';const c=conn,p=peer;conn=peer=null;theirs=null;try{c?.close()}catch{}try{p?.destroy()}catch{}if(!keep){W.status='idle';fire()}};
document.addEventListener('visibilitychange',()=>{if(document.hidden)hid=Date.now();else wake(Date.now()-hid>3000)});
addEventListener('pageshow',e=>{if(e.persisted)wake(true)});
addEventListener('online',()=>wake(true));addEventListener('offline',fire);
return W;
})();
