/* 單人模式的對手：酒保，地獄難度。
   只看得到 Core.view(S,1)，也就是坐在對面的人本來就看得到的東西：知道你出了哪張牌，但不知道你動了哪一杯，也看不到蓋著的酒和你的手牌。
   每一步都把看不到的部分（蓋著的酒、你動的手腳、你的手牌）隨機猜幾十種，每種都照規則試打到這輪揭曉，再選平均最划算的。
   next(v,b) 回傳 {k,x,wait}：做什麼、想多久；沒事做就回傳 null。b.plan 是出牌前就想好的：指定哪一杯、喊哪一面 */
const Bot=(()=>{
const {D,CARD}=Core,idx=[0,1,2],TRY=30;
const LIMIT=200; // 單人模式醉酒度先到這裡就輸。會打的人大約六局贏一局，一局大約 20 輪
const rnd=()=>Math.random(),any=a=>a[Math.floor(rnd()*a.length)],odds=p=>rnd()<p;
const go=(k,x,wait=1200)=>({k,x,wait:Math.round(wait*(.8+rnd()*.5))});
// 一張牌在每一級值多少：划算超過這個數才出，不然留著；手牌滿了先丟最不值錢的
const WORTH={wash:[0.3,0.3,0.3,0.3],look:[1.3,1.6,1.8,2.1],both:[1.6,2.1,2.6,3.1],liver:[1,1.6,2.1,2.6],ice:[3.1,3.6,4.4,5.2],spill:[5.2,6.5,7.8,9.1],flip:[5.2,6.5,7.8,9.1],bell:[6.5,7.8,9.1,10.4],dbl:[9.2,16.8,25.2,33.6],kiss:[14.7,16.8,25.2,33.6]};
const worth=(S,s,c)=>WORTH[c][Core.level(S,s)-1];
// 喝了這種酒會多一張牌，值多少
const GAIN=1,gain=(S,s,b)=>b?GAIN*worth(S,s,b)*(S.p[s].hand.length>=Core.room(S,s)?.35:1):0;
const dull=(S,s)=>{const h=S.p[s].hand;return h.reduce((a,c,i)=>worth(S,s,c)<worth(S,s,h[a])?i:a,0)};
const copy=S=>({...S,cups:S.cups.map(c=>({...c})),p:S.p.map(p=>{const mem={};for(const i in p.mem)mem[i]={...p.mem[i]};return {...p,mem,hand:[...p.hand],cups:[...p.cups],used:[...p.used],buff:p.buff.map(x=>({...x}))}}),flow:S.flow&&{...S.flow}}); // 試打用的複本，比 structuredClone 快很多

const boost=p=>p.used.reduce((a,u)=>u.c==='dbl'&&!u.x?a*(u.l+1):a,1); // 這個人這輪總共翻了幾倍
// 第 s 個人心裡的估計：看過的就知道，沒看過的取剩下那幾種的平均
function guess(S,s){
  const p=S.p[s],o=S.p[1-s],mt=Core.mult(S),known=i=>p.mem[i]?.k||null,pool=[...S.menu];
  for(const i of idx){const m=p.mem[i],j=m?.k?pool.findIndex(q=>q.k===m.k&&(!m.l||q.b===m.b)):-1;if(j>=0)pool.splice(j,1)}
  const vs=pool.map(q=>D[q.k][1]),avg=vs.length?vs.reduce((a,c)=>a+c,0)/vs.length:5;
  // 對方先選完了，又用過加倍：多半翻在他沒拿的那幾杯
  const left=idx.filter(i=>S.cups[i].by===null&&!S.cups[i].gone),sus=S.first===1-s&&!o.kiss&&left.length?1+(boost(o)-1)/left.length:1;
  // 每杯能拿到的牌值多少：看過的就知道，沒看過的取平均
  const gs=pool.map(q=>gain(S,s,q.b)),ga=gs.length?gs.reduce((a,c)=>a+c,0)/gs.length:0;
  return {known,card:i=>p.mem[i]?.l?gain(S,s,p.mem[i].b):known(i)==='water'?0:ga,e:S.cups.map((c,i)=>(known(i)?D[known(i)][1]:avg)*(p.mem[i]?.m||1)*mt*(p.mem[i]?.l||c.by!==null?1:sus)),gap:vs.length?Math.max(...vs)-Math.min(...vs):5};
}
// 試打時兩邊都用的簡單打法：一個有經驗的人會怎麼打
function quick(S,s){
  const p=S.p[s],f=S.flow,his=S.p[1-s].cups,back=S.p[1-s].kiss; // back：對方要吐給我，他那杯越多我越慘
  if(f&&f.type==='peek')return ['peeked'];
  if(f&&f.type==='call')return ['call',S.cups[f.cup].by===1-s?back?0:1:p.kiss?1:0];
  if(!f&&Core.over(S,s))return ['toss',dull(S,s)];
  const {known,e,gap,card}=guess(S,s),fr=idx.filter(i=>!S.cups[i].gone&&S.cups[i].by===null),lowest=(l,g=()=>0)=>l.reduce((a,i)=>a<0||e[i]-g(i)<e[a]-g(a)||e[i]-g(i)===e[a]-g(a)&&odds(.5)?i:a,-1);
  if(f){
    const l=idx.filter(i=>Core.canAim(S,i)),mine=l.filter(i=>S.cups[i].by===null),h=l.filter(i=>S.cups[i].by===1-s),dark=mine.filter(i=>!known(i));
    if(f.c==='look')return ['cup',any(dark.length?dark:l)];
    if(f.c==='spill')return ['cup',lowest(l)];
    if(f.c==='dbl')return ['cup',(p.kiss?undefined:mine.find(i=>e[i]<0))??(p.kiss||back?undefined:h.sort((a,b)=>e[b]-e[a])[0])??mine.sort((a,b)=>e[b]-e[a])[0]??l[0]];
    return ['cup',(p.kiss?undefined:h.filter(i=>!p.mem[i]?.k)[0])??any(dark.length?dark:l)];
  }
  if(!p.cups.length&&p.played<5){
    const dark=fr.filter(i=>!known(i)),v=fr.map(i=>e[i]).sort((a,b)=>a-b),lo=v[0]??0,m=Core.mult(S);
    const want={look:dark.length>1&&gap>=2?.8:0,flip:his.length?.8:.4,dbl:p.kiss||his.length&&!back||lo<0?.95:0,bell:.8,kiss:lo>=3*m?.85:.1,ice:lo>=3*m?.7:0,spill:lo>=4*m?.8:0,both:p.kiss||!his.length&&v.length>2&&v[0]+v[1]<v[2]?.9:0,liver:p.buff.length?0:.5,wash:0};
    for(let i=0;i<p.hand.length;i++)if(odds(want[p.hand[i]])&&!Core.blocked(S,s,p.hand[i]))return ['play',i];
  }
  if(p.skip)return ['done'];
  const l=idx.filter(i=>Core.canPick(S,i));return ['cup',p.kiss?l.sort((a,b)=>e[b]+card(b)-e[a]-card(a))[0]:lowest(l,card)]; // 吐給對方的話，當然拿最多的
}
// 把看不到的補成一種可能：先補原本的酒，再補你偷偷做的事
function imagine(v,s){
  const o=1-s,mine=v.p[s].mem,O=v.p[o],took=O.cups,live=idx.filter(i=>!v.cups[i].gone),rest=live.filter(i=>!took.includes(i));let S;
  for(let t=0;t<6;t++){
    S=copy(v);S.note=S.last=null;const his=S.p[o].mem,cups=S.cups;
    const pool=v.menu.length?[...v.menu]:[any(['water','s1','s3']),any(['s3','s5']),any(['s5','s10'])].map(k=>({k,b:k==='water'?null:Core.anyCard()}));S.menu=[...pool];
    for(const i of idx)if(mine[i]?.l){const j=pool.findIndex(q=>q.k===mine[i].k&&q.b===mine[i].b);if(j>=0)pool.splice(j,1)}
    for(const i of idx){
      const q=mine[i],r=q?.l?q:pool.splice(Math.floor(rnd()*pool.length),1)[0]||{k:'s3',b:Core.anyCard()};
      cups[i].k=q?.k||r.k;cups[i].b=cups[i].k==='water'?null:r.b||Core.anyCard();cups[i].m=q?.m||1;
    }
    const loose=l=>l.filter(i=>!mine[i]?.l); // 我照過的那幾杯，已經包含你動過的手腳
    for(const u of O.used){
      if(u.x)continue;
      if(u.c==='look'){const i=any(live);his[i]={k:cups[i].k,b:cups[i].b,m:cups[i].m,l:1}}
      else if(u.c==='dbl'){ // 翻倍的那杯多半不會留給自己，除非要吐給我
        const l=loose(!took.length?live:odds(.92)!==!!O.kiss?rest:took);if(l.length){const i=any(l);cups[i].m*=u.l+1;his[i]?his[i].m*=u.l+1:his[i]={k:null,m:u.l+1}}
      }else if(u.c==='flip'){
        const l=loose(live);if(l.length){const i=any(l);cups[i].k=odds(!took.length?.5:took.includes(i)!==!!O.kiss?.9:.2)?'water':'s10';cups[i].b=cups[i].k==='water'?null:cups[i].b||Core.anyCard();his[i]={k:cups[i].k,b:cups[i].b,m:his[i]?.m||1}}
      }
    }
    // 你看過某一杯，又選了它（或沒選它），就透露了那杯好不好
    const w=i=>D[cups[i].k][1]*cups[i].m-gain(S,o,cups[i].b),seen=live.filter(i=>his[i]?.k);
    if(!took.length||seen.every(i=>{const r=idx.filter(j=>j!==i),avg=(w(r[0])+w(r[1]))/2;return took.includes(i)!==!!O.kiss?w(i)<=avg:w(i)>=avg}))break;
  }
  if(Core.has(S,'curse'))any(S.cups).x=2;
  S.p[o].hand=S.p[o].hand.map(Core.anyCard);
  return S;
}
// 從現在試打到這輪揭曉，回傳對他多有利
function play(S,s){
  const from=S.p.map(p=>p.lvl);
  for(let n=0;n<40&&S.phase==='pick';n++){
    const t=S.flow?S.flow.by:Core.over(S,s)?s:S.turn;
    if(!Core.act(S,t,...quick(S,t)))break;
  }
  if(S.phase==='cheers')S.p.forEach((p,i)=>p.cups.length&&S.phase==='cheers'&&!p.ready&&Core.act(S,i,'ready'));
  if(S.phase!=='reveal')return 0;
  const [m,h]=[S.p[s].lvl,S.p[1-s].lvl],L=S.limit;
  let g=(h-from[1-s])-(m-from[s])+(S.p[s].liver?S.p[s].liver*1.6:0)-(S.p[1-s].liver?S.p[1-s].liver*1.6:0);
  const got=q=>S.p[q].cups.reduce((a,i)=>a+gain(S,q,S.cups[i].b),0);g+=got(s)-got(1-s);
  if(L){if(m>=L&&m>h)g-=60+m-h;else if(h>=L&&h>m)g+=60}
  return g;
}
// 這一步能做的每一種
function moves(v,s){
  const p=v.p[s],l=p.skip?[{k:'done',cost:0}]:idx.filter(i=>Core.canPick(v,i)).map(i=>({k:'cup',x:i,cost:0})),done={};
  p.hand.forEach((c,i)=>{
    if(done[c]||c==='wash'||Core.blocked(v,s,c))return;done[c]=1;
    const cost=worth(v,s,c)*(p.hand.length>=Core.room(v,s)?.35:1)+(Core.has(v,'tax')?.6:0);
    if(!CARD[c].aim){l.push({k:'play',x:i,cost});return}
    const t={...v,flow:{type:'aim',by:s,c}};
    for(const j of idx)if(Core.canAim(t,j)){if(c==='flip')for(const y of[0,1])l.push({k:'play',x:i,at:j,call:y,cost});else l.push({k:'play',x:i,at:j,cost})}
  });
  return l;
}
function best(v,s){
  const l=moves(v,s);if(l.length<2)return l[0];
  for(const a of l)a.sum=0;
  for(let n=0;n<TRY;n++){
    const S=imagine(v,s);
    for(const a of l){
      const T=copy(S);Core.act(T,s,a.k,a.x);
      if(a.at!==undefined)Core.act(T,s,'cup',a.at);
      if(a.call!==undefined&&T.flow?.type==='call')Core.act(T,s,'call',a.call);
      a.sum+=play(T,s);
    }
  }
  return l.reduce((a,c)=>c.sum/TRY-c.cost>a.sum/TRY-a.cost?c:a);
}
function next(v,b,s=1){
  const P=v.p[s],O=v.p[1-s],f=v.flow,ph=v.phase;
    if(ph==='reveal'||ph==='over')return null;
  if(f&&f.by!==s)return null;
  if(ph==='rule'){
    if(v.turn!==s)return null;
    // 落後就要亂，領先就要穩
    const wild=v.offer.some(r=>['x2','x3','arm','spirit','fight'].includes(r)),bad=P.lvl>O.lvl+8?!wild:P.lvl<O.lvl-8&&wild;
    return bad&&P.coins>=Core.swapCost(v,s)+1?go('swap',undefined,2000):go('accept',undefined,2000);
  }
  if(ph==='kind'){
    if(v.turn!==s)return null;
    const sum=v.menu.reduce((a,q)=>a+D[q.k][1],0),wild=v.menu.some(q=>q.k==='s10'),want=P.lvl>O.lvl+8?!wild:P.lvl<O.lvl-8?wild:sum>=13;
    return want&&P.coins>=Core.wineCost(v,s)+2?go('reroll'):go('pour');
  }
  if(ph==='cheers')return P.cups.length&&!P.ready?go('ready',undefined,1000):null;
  if(f){
    if(f.type==='peek')return go('peeked',undefined,350);
    if(f.type==='call')return go('call',b.plan?.call??(v.cups[f.cup].by===1-s?1:0),900);
    const at=b.plan?.at;return go('cup',at!==undefined&&Core.canAim(v,at)?at:idx.find(i=>Core.canAim(v,i)),700);
  }
  if(Core.over(v,s))return go('toss',dull(v,s),600);
  if(v.turn!==s)return null;
  const w=P.hand.indexOf('wash');
  if(w>=0&&!Core.blocked(v,s,'wash')&&P.hand.reduce((a,c)=>a+(P.lvl<Core.need(v,c)?0:worth(v,s,c)),0)/P.hand.length<2)return go('play',w);
  const a=best(v,s);b.plan=a;
  return go(a.k,a.x,P.played?900:1200);
}
const fresh=()=>({plan:null});
return {next,fresh,LIMIT};
})();
