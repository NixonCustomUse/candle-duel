/* 網站版的連線：兩支手機用 WebRTC 直接互傳（PeerJS），靠五碼桌號找到對方，不用帳號。
   對外長得跟 Claude 的 room 一樣（peers / presence / onPeers / onConnection），所以 net.js 只有一套。
   PeerJS 的公用伺服器只負責牽線，牌局資料不經過它；直連不通時才會走中繼，內容仍是加密的。 */
const Web=(()=>{
const W={status:'idle',code:''},PRE='candle-duel-1-',ABC='ABCDEFGHJKMNPQRSTUVWXYZ23456789';
let peer=null,conn=null,host=false,mine={},theirs=null,seen=0,retry=0,beat=0;const L=[],C=[];
const fire=()=>L.forEach(f=>f());
const set=s=>{if(W.status!==s){W.status=s;fire()}};
const send=o=>{if(conn?.open)try{conn.send(JSON.stringify(o))}catch{}};
W.newCode=()=>[...crypto.getRandomValues(new Uint8Array(5))].map(n=>ABC[n%ABC.length]).join('');
W.fixCode=t=>String(t||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5);
W.room={
  connected:()=>true,onConnection:f=>{C.push(f);setTimeout(()=>f(true));return()=>{}},onPeers:f=>{L.push(f);setTimeout(f);return()=>{}},
  peers:()=>[{peer:'me',sameTab:true,kind:'viewer',presence:mine},...(theirs?[{peer:'them',sameTab:false,kind:'viewer',presence:theirs}]:[])],
  presence:async p=>{mine={...mine};for(const k in p)if(p[k]===null)delete mine[k];else mine[k]=p[k];send({p:mine})}};
function drop(){const c=conn;conn=null;theirs=null;try{c?.close()}catch{}fire()}
function hook(c){
  conn=c;seen=Date.now();
  c.on('data',t=>{
    if(c!==conn)return;seen=Date.now();
    let d;try{d=typeof t==='string'&&t.length<20000?JSON.parse(t):null}catch{}
    if(d?.full){set('full');W.close(true);return}
    if(d?.p&&typeof d.p==='object'){theirs=d.p;W.status='linked';fire()}
  });
  const open=()=>{if(c!==conn)return;seen=Date.now();send({p:mine})};
  if(c.open)open();else c.on('open',open);
  c.on('close',()=>{if(c===conn){drop();later()}});c.on('error',()=>{if(c===conn){drop();later()}});
}
function later(ms=1800){clearTimeout(retry);if(W.code)retry=setTimeout(go,ms)}
// 缺什麼補什麼：沒有 peer 就建、斷了就重連、客人沒連上桌主就再找一次
function go(){
  clearTimeout(retry);if(!W.code)return;
  if(!peer||peer.destroyed){
    const p=peer=host?new Peer(PRE+W.code,window.PEER_OPTS):new Peer(window.PEER_OPTS);
    p.on('open',()=>{if(p!==peer)return;if(host){if(!conn)set('ready')}else go()});
    p.on('disconnected',()=>{if(p===peer)later()});
    p.on('connection',c=>{
      if(p!==peer||!host){c.close();return}
      // 已經有客人在桌上：同一個人重連就換新線，別人就請他離開
      if(conn?.open&&theirs&&Date.now()-seen<7000&&c.metadata?.id!==theirs.id){c.on('open',()=>{c.send('{"full":1}');setTimeout(()=>c.close(),500)});return}
      const old=conn;conn=null;try{old?.close()}catch{}hook(c);
    });
    p.on('error',e=>{
      if(p!==peer)return;
      if(e.type==='peer-unavailable'){drop();set('nohost');later(2500)}
      else if(e.type==='unavailable-id'){peer=null;p.destroy();set('wait');later(3000)}
      else{if(!conn)set(e.type==='network'||e.type==='server-error'||e.type==='socket-error'||e.type==='socket-closed'?'offline':'wait');later(3000)}
    });
    return;
  }
  if(peer.disconnected){try{peer.reconnect()}catch{peer.destroy()}later(3000);return}
  if(!host&&peer.open&&!conn){hook(peer.connect(PRE+W.code,{reliable:true,serialization:'raw',metadata:{id:mine.id}}));later(9000)}
}
function start(code,h){W.close(true);W.code=code;host=h;W.status='wait';beat=setInterval(()=>{send({h:1});if(conn&&Date.now()-seen>9000){drop();later(200)}else if(!conn&&!host&&peer?.open)go()},2500);go();fire()}
W.host=code=>start(code,true);
W.join=code=>start(code,false);
W.close=keep=>{clearTimeout(retry);clearInterval(beat);W.code='';const c=conn,p=peer;conn=peer=null;theirs=null;try{c?.close()}catch{}try{p?.destroy()}catch{}if(!keep){W.status='idle';fire()}};
// 手機鎖屏回來時立刻檢查，不等心跳
document.addEventListener('visibilitychange',()=>{if(document.hidden||!W.code)return;if(conn&&Date.now()-seen>5000)drop();go()});
addEventListener('online',()=>go());
return W;
})();
