/* 兩支手機連線。開桌的人（host）的手機負責算規則，只把對方看得到的部分傳過去。
   全部走 room 的 presence：只傳「現在的樣子」，漏掉一次也不會壞。
   host：{at:'host',id,nm,to:客人id,st:畫面資料,ev:剛發生的事,ack:處理到第幾個動作}
   guest：{at:'guest',id,nm,to:桌主id,q:第幾個動作,act:{a,x}} */
const Net=(()=>{
const N={room:null,state:'wait',role:null,id:'',nm:'',to:null,ack:0,q:0,partner:false,on:{},web:null,want:''}; // web：網站版的連線（src/web.js），在 Claude 上是 null
const clean=v=>typeof v==='string'?v.slice(0,90).replace(/[<>&"'`\\]/g,''):Array.isArray(v)?v.slice(0,40).map(clean):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).slice(0,60).map(([k,x])=>[clean(k),clean(x)])):typeof v==='number'?(Number.isFinite(v)?v:0):v===true||v===false?v:null;
const ses={get:k=>{try{return sessionStorage.getItem(k)}catch{return null}},set:(k,v)=>{try{v===null?sessionStorage.removeItem(k):sessionStorage.setItem(k,v)}catch{}}};
N.id=ses.get('cx-id')||Math.random().toString(36).slice(2,12);ses.set('cx-id',N.id);
const tell=p=>N.room?.presence(p).catch(()=>{});
const others=()=>(N.room?.peers()||[]).filter(p=>!p.sameTab&&p.kind!=='agent'&&p.presence&&typeof p.presence.id==='string');
// 位子上的人還在，才算坐滿；整頁關掉再開的人身分會換新的，要讓他坐回去
const taken=v=>!!v.to&&v.to!==N.id&&others().some(p=>p.presence.at==='guest'&&p.presence.id===v.to);
N.tables=()=>others().filter(p=>p.presence.at==='host').map(p=>({id:p.presence.id,nm:clean(p.presence.nm)||'無名氏',mine:p.presence.to===N.id,full:taken(p.presence)}));
function look(){
  if(N.web?.status==='full'&&(N.want||N.role==='guest')){N.want='';N.role=null;ses.set('cx-code',null);N.on.full?.();return}
  const ps=others();
  if(N.want&&!N.role){const t=N.tables()[0];if(t){const nm=N.want;N.want='';if(t.full){N.leave();N.on.full?.()}else N.join(t.id,nm);return}}
  if(N.role==='host'){
    const c=ps.filter(p=>p.presence.at==='guest'&&p.presence.to===N.id);
    let g=c.find(p=>p.presence.id===N.to);
    if(!g&&c.length){g=c[0];N.to=g.presence.id;N.ack=0;N.nm2=clean(g.presence.nm)||'';N.on.seat?.(N.nm2)}
    N.partner=!!g;
    const q=g?.presence.q,act=g?.presence.act;
    if(typeof q==='number'&&q>N.ack){N.ack=q;if(act&&typeof act.a==='string')N.on.act?.(act.a,Number.isInteger(act.x)?act.x:undefined);else tell({ack:q})}
  }else if(N.role==='guest'){
    const h=ps.find(p=>p.presence.at==='host'&&p.presence.id===N.to),v=h?.presence;
    N.partner=!!v&&v.to===N.id;
    if(v&&!N.seated&&taken(v)){N.leave();N.on.full?.();return}
    if(N.partner&&v.st){N.seated=true;N.ack=typeof v.ack==='number'?v.ack:0;N.on.state?.(clean(v.st),clean(v.ev))}
  }
  N.on.change?.();
}
N.open=(nm,code)=>{if(N.web)N.web.host(code||N.web.newCode());Object.assign(N,{role:'host',nm,to:null,ack:0,partner:false});tell({at:'host',id:N.id,nm,to:null,st:null,ev:null,ack:0,q:null,act:null});look()};
N.join=(to,nm)=>{Object.assign(N,{role:'guest',nm,to,seated:false,partner:false});ses.set('cx-seat',to);tell({at:'guest',id:N.id,nm,to,st:null,ev:null,ack:null,q:null,act:null});look()};
// 網站版：用桌號找桌子，找到就坐下
N.sit=(code,nm)=>{N.role=null;N.want=nm||'青席';ses.set('cx-code',code);tell({id:N.id});N.web.join(code)};
N.lastCode=()=>ses.get('cx-code');
N.leave=()=>{N.want='';ses.set('cx-code',null);Object.assign(N,{role:null,to:null,seated:false,partner:false});ses.set('cx-seat',null);tell({at:null,to:null,st:null,ev:null,ack:null,q:null,act:null});if(N.web)setTimeout(()=>{if(!N.role&&!N.want)N.web.close()},150);N.on.change?.()};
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
  tell({id:N.id});
  r.onConnection(c=>{N.state=c?'on':'wait';N.on.change?.()},dead);r.onPeers(look,dead);
};
N.clean=clean;
return N;
})();
