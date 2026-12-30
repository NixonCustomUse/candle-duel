/* 單人模式的對手：酒保。
   只看得到 Core.view(S,1)，也就是坐在對面的人本來就看得到的東西，不會偷看蓋著的酒和你的手牌。
   next(v,b) 回傳 {k,x,wait}：做什麼、想多久；沒事做就回傳 null。
   b 是他自己記得的事：cap 酒量、r 第幾輪、seen 點火看過的杯子 */
const Bot=(()=>{
const R=(a=1,b=0)=>b+Math.random()*(a-b),any=a=>a[Math.floor(Math.random()*a.length)],odds=p=>Math.random()<p;
const go=(k,x,wait=1300)=>({k,x,wait:Math.round(wait*R(1.35,.8))});
const {D,CARD}=Core,idx=[0,1,2];
// 手牌太多時先丟誰：越前面越不想留
const DULL=['wash','both','look','ice','dbl','liver','spill','flip','kiss','bell'];

// 每一杯大概要喝幾口：看過的就知道，沒看過的取剩下那幾種的平均
function guess(v,b){
  const known=i=>v.cups[i].k||b.seen[i],pool=[...v.menu],val=k=>D[k][1]*Core.mult(v);
  for(const i of idx){const j=pool.indexOf(known(i));if(j>=0)pool.splice(j,1)}
  const vs=pool.map(val),avg=vs.length?vs.reduce((a,c)=>a+c,0)/vs.length:5*Core.mult(v);
  return {known,e:v.cups.map((c,i)=>(known(i)?val(known(i)):avg)*c.m),gap:vs.length?Math.max(...vs)-Math.min(...vs):5};
}
const free=v=>idx.filter(i=>!v.cups[i].gone&&v.cups[i].by===null);
const low=(l,e)=>[...l].sort((a,b)=>e[a]-e[b])[0];

// 要出哪一張；不出就回傳 -1
function card(v,b){
  const P=v.p[1],his=v.p[0].cups,f=free(v),{known,e,gap}=guess(v,b),dark=f.filter(i=>!known(i)),s=f.map(i=>e[i]).sort((a,c)=>a-c),lo=s[0]??0;
  if(P.lock||P.cups.length||P.played>1||P.played&&odds(.6))return -1; // 一輪通常出一張，偶爾兩張
  if(Core.has(v,'tax')&&P.coins<4&&odds(.6))return -1;
  const want={
    look:dark.length>1&&gap>=2?.85:0,
    flip:his.length||f.length>1?.75:0,
    dbl:his.length?.9:dark.length<2?.5:0,
    bell:.75,
    kiss:lo>=3?.85:.15,
    ice:lo>=3?.7:0,
    spill:lo>=4?.8:.1,
    both:!his.length&&s.length>2&&s[0]+s[1]<s[2]?.9:0,
    liver:P.buff.length?0:.6,
    wash:P.hand.every((c,i)=>c==='wash'||P.lvl<Core.need(v,c))?.8:.08};
  for(const c of['look','flip','dbl','bell','kiss','ice','spill','both','liver','wash']){const i=P.hand.indexOf(c);if(i>=0&&!Core.blocked(v,1,c)&&odds(want[c]))return i}
  return -1;
}
// 指定哪一杯
function aim(v,b,c){
  const {known,e}=guess(v,b),l=idx.filter(i=>Core.canAim(v,i)),f=l.filter(i=>v.cups[i].by===null),his=l.filter(i=>v.cups[i].by===0&&!v.cups[i].open);
  if(c==='look')return any(f.filter(i=>!known(i)).length?f.filter(i=>!known(i)):l);
  if(c==='spill')return low(l,e);
  if(c==='dbl')return his[0]??[...f].sort((a,b)=>e[b]-e[a])[0]??l[0];
  return his[0]??any(f.filter(i=>!v.cups[i].open).length?f.filter(i=>!v.cups[i].open):l); // 擲硬幣：你拿了就害你，不然替自己找水
}
function next(v,b){
  const P=v.p[1],f=v.flow,ph=v.phase;
  if(b.r!==v.round){b.r=v.round;b.seen={}}
  if(ph==='reveal'||ph==='over')return null;
  // 酒量滿了，新的一輪開始就認輸
  if(P.lvl>=b.cap&&!f&&(ph==='kind'||ph==='rule'||ph==='pick'&&!v.p.some(p=>p.cups.length||p.played)))return go('quit',undefined,1500);
  if(ph==='rule')return v.turn!==1?null:P.coins>=Core.swapCost(v,1)+2&&odds(.3)?go('swap',undefined,2200):go('accept',undefined,2200);
  if(ph==='kind')return v.turn!==1?null:!v.changed&&P.coins>=Core.wineCost(v,1)+1&&guess(v,b).e.reduce((a,c)=>a+c,0)>=13*Core.mult(v)&&odds(.6)?go('reroll'):go('pour');
  if(ph==='cheers')return P.cups.length&&!P.ready?go('ready',undefined,1100):null;
  if(f){
    if(f.by!==1)return null;
    if(f.type==='peek'){for(const i of f.list)b.seen[i]=v.cups[i].k;return go('peeked',undefined,350)}
    if(f.type==='call')return go('call',v.cups[f.cup].by===0?1:0);
    return go('cup',aim(v,b,f.c),800);
  }
  if(Core.over(v,1))return go('toss',Math.max(0,P.hand.indexOf(DULL.find(c=>P.hand.includes(c)))),700);
  if(v.turn!==1)return null;
  const c=card(v,b);if(c>=0)return go('play',c,1200);
  const l=idx.filter(i=>Core.canPick(v,i)),{e}=guess(v,b),m=low(l,e),same=l.filter(i=>e[i]===e[m]);
  return go('cup',odds(.08)?any(l):any(same),P.played?900:1300);
}
// 酒量 20 到 32 口，每局不一樣，大約八輪分勝負
const fresh=()=>({cap:Math.floor(R(33,20)),r:0,seen:{}});
return {next,fresh};
})();
