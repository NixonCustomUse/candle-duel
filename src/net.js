/* 兩支手機連線。開桌的人（host）的手機負責算規則，只把對方看得到的部分傳過去。
   全部走 room 的 presence：只傳「現在的樣子」，漏掉一次也不會壞。
   host：{at:'host',id,nm,to:客人id,st:畫面資料,ev:剛發生的事,ack:處理到第幾個動作}
   guest：{at:'guest',id,nm,to:桌主id,q:第幾個動作,act:{a,x}}
   兩邊都有 w:1＝我切到別的 app 去了，位子還要 */
const Net=(()=>{
const N={room:null,state:'wait',role:null,id:'',nm:'',to:null,ack:0,q:0,partner:false,away:false,on:{},web:null,want:''}; // web：網站版的連線（src/web.js），在 Claude 上是 null
const clean=v=>typeof v==='string'?v.slice(0,90).replace(/[<>&"'`\\]/g,''):Array.isArray(v)?v.slice(0,40).map(clean):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).slice(0,60).map(([k,x])=>[clean(k),clean(x)])):typeof v==='number'?(Number.isFinite(v)?v:0):v===true||v===false?v:null;
const ses={get:k=>{try{return sessionStorage.getItem(k)}catch{return null}},set:(k,v)=>{try{v===null?sessionStorage.removeItem(k):sessionStorage.setItem(k,v)}catch{}}};
N.id=ses.get('cx-id')||Math.random().toString(36).slice(2,12);ses.set('cx-id',N.id);
let mine={}; // 我現在的樣子，連線還沒好也先記著
const tell=p=>{mine={...mine,...p};N.room?.presence(p).catch(()=>{})};
const others=()=>(N.room?.peers()||[]).filter(p=>!p.sameTab&&p.kind!=='agent'&&p.presence&&typeof p.presence.id==='string');
// 位子上的人還在，才算坐滿；整頁關掉再開的人身分會換新的，要讓他坐回去（關掉的那一刻也會留下 w）
const taken=v=>!!v.to&&v.to!==N.id&&others().some(p=>p.presence.at==='guest'&&p.presence.id===v.to&&!p.presence.w);
N.tables=()=>others().filter(p=>p.presence.at==='host').map(p=>({id:p.presence.id,nm:clean(p.presence.nm)||'無名氏',mine:p.presence.to===N.id,full:taken(p.presence)}));
function look(){
  if(N.web?.status==='full'&&(N.want||N.role==='guest')){N.want='';N.role=null;ses.set('cx-code',null);N.on.full?.();return}
  const ps=others();
  if(N.want&&!N.role){const t=N.tables()[0];if(t){const nm=N.want;N.want='';if(t.full){N.leave();N.on.full?.()}else N.join(t.id,nm);return}}
  if(N.role==='host'){
    const c=ps.filter(p=>p.presence.at==='guest'&&p.presence.to===N.id);
    let g=c.find(p=>p.presence.id===N.to);
    const come=!g?c[0]:g.presence.w?c.find(p=>p!==g&&!p.presence.w):null;
    if(come){g=come;N.to=g.presence.id;const k=(ses.get('cx-ack')||'').split(':');N.ack=k[0]===N.to?+k[1]||0:typeof g.presence.q==='number'?g.presence.q:0; // 桌主重新整理過：做過的動作不能再做一次
      ses.set('cx-host',null);N.nm2=clean(g.presence.nm)||'';N.on.seat?.(N.nm2)}
    N.partner=!!g;if(g)N.away=!!g.presence.w;
    const q=g?.presence.q,act=g?.presence.act;
    if(typeof q==='number'&&q>N.ack){N.ack=q;ses.set('cx-ack',N.to+':'+q);if(act&&typeof act.a==='string')N.on.act?.(act.a,Number.isInteger(act.x)?act.x:undefined);else tell({ack:q})}
  }else if(N.role==='guest'){
    const h=ps.find(p=>p.presence.at==='host'&&p.presence.id===N.to),v=h?.presence;
    N.partner=!!v&&v.to===N.id;if(v)N.away=!!v.w;
    if(v&&taken(v)){N.leave();N.on.full?.();return}
    if(N.partner&&v.st){N.seated=true;N.ack=typeof v.ack==='number'?v.ack:0;N.on.state?.(clean(v.st),clean(v.ev))}
  }
  N.on.change?.();
}
N.open=(nm,code)=>{if(N.web)N.web.host(code||N.web.newCode());Object.assign(N,{role:'host',nm,to:null,ack:0,partner:false,away:false});ses.set('cx-host',N.web?.code||'1');tell({at:'host',id:N.id,nm,to:null,st:null,ev:null,ack:0,q:null,act:null});look()};
N.join=(to,nm)=>{Object.assign(N,{role:'guest',nm,to,seated:false,partner:false,away:false});ses.set('cx-seat',to);tell({at:'guest',id:N.id,nm,to,st:null,ev:null,ack:null,q:null,act:null});look()};
// 網站版：用桌號找桌子，找到就坐下
N.sit=(code,nm)=>{N.role=null;N.want=nm||'青席';ses.set('cx-code',code);tell({id:N.id});N.web.join(code)};
N.lastCode=()=>ses.get('cx-code');
N.lastHost=()=>ses.get('cx-host'); // 開了桌還沒人坐下，頁面就被系統關掉
N.leave=()=>{N.want='';for(const k of['cx-code','cx-host','cx-ack'])ses.set(k,null);Object.assign(N,{role:null,to:null,seated:false,partner:false,away:false});ses.set('cx-seat',null);tell({at:null,to:null,st:null,ev:null,ack:null,q:null,act:null});if(N.web)setTimeout(()=>{if(!N.role&&!N.want)N.web.close()},150);N.on.change?.()};
N.push=(st,ev)=>N.role==='host'&&tell({to:N.to,st,ev,ack:N.ack});
N.busy=()=>N.role==='guest'&&N.ack<N.q;
N.send=(a,x)=>{if(N.busy())return false;N.q=Math.max(N.q+1,Date.now());tell({q:N.q,act:Number.isInteger(x)?{a,x}:{a}});return true};
N.lastSeat=()=>ses.get('cx-seat');
N.start=async()=>{
  const late=setTimeout(()=>{if(N.state==='wait'){N.state='none';N.on.change?.()}},15000);
  let r=null;
  if(typeof Web!=='undefined'&&window.Peer){N.web=Web;r=Web.room}
  else try{r=await window.claude?.use?.('room')}catch{}
  clearTimeout(late);
  if(!r){N.state='none';N.on.change?.();return}
  N.room=r;const dead=()=>{N.state='none';N.partner=false;N.on.change?.()};
  tell({...mine,id:N.id,w:document.hidden?1:null});
  r.onConnection(c=>{N.state=c?'on':'wait';N.on.change?.()},dead);r.onPeers(look,dead);
};
document.addEventListener('visibilitychange',()=>tell({w:document.hidden?1:null}));
N.clean=clean;
return N;
})();
