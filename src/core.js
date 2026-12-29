// 規則引擎：純資料，不碰畫面。S 可以直接存成 JSON。單位是「口」，半杯＝5 口，一整杯＝10 口。
const Core=(()=>{
const D={ // 名稱、口數、顏色。water 喝的是水，不算進酒量
  water:['水',0,'#2f86c9'],s1:['1 口',1,'#b87410'],s3:['3 口',3,'#c0562e'],s5:['半杯',5,'#d11f55'],s10:['一整杯',10,'#5b1fb0']};
const CUP=['左邊','中間','右邊']; // 三個杯子長得一樣，只用位置分。訊息裡寫 {0}{1}{2}，畫面再換成讀的人看到的左右
// lv：醉酒度（＝喝過幾口）到多少才能出。之後每多 12 口升一級，最高 4 級。go:1 表示用完直接選杯
const CARD={
  look:{n:'聞一聞',lv:1,aim:1,t:l=>'偷看一杯'+(l>1?`，${[0,0,30,60,90][l]}% 機率多看一杯`:'')},
  both:{n:'雙杯',lv:2,go:1,t:l=>'自己喝兩杯，剩的才給對方'+(l>1?`，${[0,0,10,25,50][l]}% 機率只算一半`:'')},
  ice:{n:'冰敷',lv:2,t:()=>'這輪的酒少喝一半'},
  spill:{n:'打翻',lv:2,go:1,aim:1,t:l=>'打翻一杯，這輪你不用喝'+(l>1?`，${l>2?'':'50% 機率'}拿 ${l>3?2:1} 張聞一聞`:'')},
  flip:{n:'擲硬幣',lv:2,aim:1,t:()=>'選一杯，變成水或一整杯'},
  wash:{n:'洗手牌',lv:2,t:()=>'其他手牌全部隨機換掉'},
  liver:{n:'養肝',lv:1,t:l=>`這輪每喝一杯，接下來兩輪都少喝 ${l} 口`},
  dbl:{n:'加倍',lv:10,aim:1,t:l=>`選一杯，變成 ${l+1} 倍`},
  bell:{n:'連灌',lv:10,go:1,t:l=>'剩下那杯也灌給對方，'+(l>3?'必定成功':`${[0,50,30,10][l]}% 機率失敗`)},
  kiss:{n:'吐給你',lv:16,go:1,t:()=>'這輪你該喝的酒全算對方的，之後手牌清空'}};
const RULE={ // 詭計。第二次起，新的和上一條會同時生效
  x2:{n:'雙倍',t:'喝的量和硬幣都 ×2，下次更快改規矩'},
  x3:{n:'三倍',t:'喝的量和硬幣都 ×3，下一輪馬上再改'},
  spirit:{n:'上烈的',t:'每輪混進一整杯'},
  fight:{n:'只剩烈酒',t:'三杯全是半杯以上'},
  arm:{n:'不是水就是火',t:'一杯水，兩杯一整杯'},
  blind:{n:'蒙眼',t:'不公布這輪有哪三種酒'},
  curse:{n:'詛咒',t:'三杯裡有一杯暗中加倍，喝了才知道'},
  decree:{n:'以酒解酒',t:'兩邊互抵，喝多的人只喝差額'},
  chaos:{n:'手牌大亂',t:'兩人的手牌馬上全部換掉'},
  fog:{n:'腦袋發昏',t:'出牌門檻 +20'},
  limit:{n:'一輪一張',t:'每人每輪只能出一張牌'},
  slip:{n:'手滑',t:'出牌有三成機率失敗，牌也沒了'},
  hang:{n:'宿醉',t:'兩人各廢一張牌，三輪內多喝 2 口'},
  tax:{n:'出牌要錢',t:'每出一張牌付 2 枚硬幣'}};
// 不能同時出現的組合
const CLASH=[['x2','x3'],['fight','arm'],['spirit','arm']];
const HAND=4;
const C={rnd:Math.random};
const any=a=>a[Math.floor(C.rnd()*a.length)],hit=p=>C.rnd()*100<p;
const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(C.rnd()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const has=(S,r)=>S.rules.includes(r);
const mult=S=>has(S,'x2')?2:has(S,'x3')?3:1;
const val=(S,c)=>D[c.k][1]*c.m*(c.x||1)*mult(S); // x：被詛咒的那杯是 2
const water=(S,c)=>c.k==='water'?Math.min(10,3*c.m*(c.x||1)*mult(S)):0; // 水喝幾口
const amount=v=>v<=0?'不用喝':v>=10?'一整杯':v===5?'半杯':v>5?`半杯加 ${v-5} 口`:`${v} 口`;
const free=S=>S.cups.filter(c=>!c.gone&&c.by===null).length;
const want=p=>p.skip?0:p.both?2:1,left=p=>Math.max(0,want(p)-p.cups.length),pending=S=>left(S.p[0])+left(S.p[1]);
const name=(S,i)=>S.names[i][(Math.max(1,S.round)-1)%S.names[i].length];
const need=(S,c)=>CARD[c].lv+(has(S,'fog')?20:0);
const level=(S,s,c)=>c==='kiss'?1:Math.max(1,Math.min(4,1+Math.floor((S.p[s].lvl-need(S,c))/12)));
const cost=(S,n)=>n*mult(S),swapCost=(S,s)=>cost(S,2+S.p[s].swaps); // 換掉詭計一次比一次貴
const anyCard=()=>any(['look','look','look','both','both','ice','ice','spill','flip','wash','liver','dbl','dbl','bell','kiss']);
const say=(S,by,me,you)=>{S.note={by,me,you}};

function start({names}){
  const S={v:5,names,round:0,first:C.rnd()<.5?0:1,turn:0,phase:'pick',cups:[],rules:[],tricks:0,offer:null,prog:0,free:true,fresh:true,extra:null,flow:null,note:null,res:null,loser:null,gave:false,
    p:[0,1].map(()=>({lvl:0,water:0,coins:3,swaps:0,hand:['look','both','ice'],buff:[]}))};
  return newRound(S);
}
function deal(S){
  const r=C.rnd();
  const ks=has(S,'fight')?['s5','s5','s10']:has(S,'arm')?['water','s10','s10']:r<.4?['s1','s3','s5']:r<.55?['s1','s1','s5']:r<.7?['s3','s3','s5']:r<.85?['s1','s5','s5']:r<.95?['s1','s3','s10']:['s3','s5','s10'];
  // 水：平常一成，每喝滿一杯多 3%，最多兩成五
  if(!has(S,'fight')&&!has(S,'arm')&&hit(Math.min(25,10+Math.floor(Math.max(S.p[0].lvl,S.p[1].lvl)/10)*3)))ks[0]='water';if(has(S,'spirit'))ks[1]='s10';
  S.cups=shuffle([...ks]).map(k=>({k,m:1,by:null,gone:false,open:false}));
  if(has(S,'curse'))any(S.cups).x=2;
}
const prize=S=>{const n=S.cups.reduce((a,c)=>a+D[c.k][1],0);return cost(S,n<=7?1:n<=11?2:3)};
function newRound(S){
  S.round++;S.first=1-S.first;S.turn=S.first;S.phase='pick';S.flow=S.note=S.res=S.offer=S.extra=null;S.free=S.fresh=true;
  S.p.forEach(p=>Object.assign(p,{cups:[],skip:false,both:false,luck:false,kiss:false,half:false,liver:0,lock:false,played:0,ready:false}));
  deal(S);return S;
}
// 不能出這張牌的原因；可以出就回傳空字串
function blocked(S,s,c){
  const p=S.p[s],n=need(S,c);
  if(p.lvl<n)return `醉酒度 ${n} 才能出`;
  if(S.flow||S.phase!=='pick'||S.turn!==s)return '輪到你選杯時才能出';
  if(p.lock)return '這輪該選杯了';
  if(has(S,'limit')&&p.played)return '這輪只能出一張';
  if(has(S,'tax')&&p.coins<2)return '硬幣不夠付錢';
  if(c==='both'&&free(S)<pending(S)+1)return '杯子不夠';
  if(c==='bell'&&(S.extra!==null||free(S)<pending(S)+1))return '沒有多的酒可以灌';
  if(c==='spill'&&free(S)-1<left(S.p[1-s]))return '杯子不夠打翻';
  if(c==='wash'&&p.hand.length<2)return '沒有其他手牌';
  return '';
}
const canAim=(S,i)=>{const f=S.flow,c=S.cups[i];return f?.type==='aim'&&!c.gone&&(f.c!=='spill'||c.by===null)&&!(f.c==='look'&&c.open)};
const canPick=(S,i)=>!S.flow&&S.phase==='pick'&&!S.cups[i].gone&&S.cups[i].by===null;
function advance(S){
  if(left(S.p[S.turn]))return;
  const o=1-S.turn;
  if(left(S.p[o])){S.turn=o;return}
  if(S.extra!==null&&!S.p[S.extra].skip)S.cups.forEach((c,i)=>{if(!c.gone&&c.by===null){c.by=S.extra;S.p[S.extra].cups.push(i)}});
  S.phase='cheers';S.p.forEach(p=>p.ready=!p.cups.length);
  if(S.p.every(p=>p.ready))reveal(S);
}
function use(S,s,c,i){
  const p=S.p[s],o=1-s,nm=name(S,s),l=level(S,s,c),cup=S.cups[i],cn=`{${i}}那杯`;
  p.hand.splice(p.hand.indexOf(c),1);p.played++;S.fresh=false;S.flow=null;
  if(has(S,'tax'))p.coins-=2;
  if(has(S,'slip')&&hit(30)){say(S,s,'手滑，沒發動',`${nm}手滑，沒發動`);return}
  if(CARD[c].go)p.lock=true;
  if(c==='look'){const list=[i],more=S.cups.map((x,j)=>j).filter(j=>j!==i&&!S.cups[j].gone&&!S.cups[j].open);if(l>1&&more.length&&hit([0,0,30,60,90][l]))list.push(any(more));S.flow={type:'peek',by:s,list,seen:false}}
  else if(c==='both'){p.both=true;p.luck=hit([0,0,10,25,50][l]);say(S,s,'選兩杯，都是你的',`${nm}要一次拿兩杯`)}
  else if(c==='ice'){p.half=true;say(S,s,'這輪少喝一半',`${nm}這輪只喝一半`)}
  else if(c==='spill'){cup.gone=true;p.skip=true;const n=l>3?2:l>2||l>1&&hit(50)?1:0;for(let j=0;j<n;j++)p.hand.push('look');say(S,s,`打翻了「${D[cup.k][0]}」，這輪不用喝`,`${nm}打翻${cn}，這輪不喝`);advance(S)}
  else if(c==='flip'){cup.k=hit(50)?'water':'s10';cup.open=true;say(S,s,`${cn}變成${D[cup.k][0]}`,`${nm}把${cn}變成${D[cup.k][0]}`)}
  else if(c==='wash'){p.hand=p.hand.map(anyCard);say(S,s,'手牌換好了',`${nm}把手牌全換了`)}
  else if(c==='liver'){p.liver=l;say(S,s,'喝越多杯，肝越硬',`${nm}開始養肝`)}
  else if(c==='dbl'){cup.m*=l+1;say(S,s,`${cn}變成 ${cup.m} 倍`,`${nm}把${cn}變成 ${cup.m} 倍`)}
  else if(c==='bell'){if(l>3||!hit([0,50,30,10][l])){S.extra=o;say(S,s,'成功，剩下那杯也歸他',`${nm}連灌，剩下那杯也是你的`)}else say(S,s,'連灌失敗，乖乖選杯',`${nm}想連灌你，失敗了`)}
  else if(c==='kiss'){p.kiss=true;say(S,s,'選吧，喝多少都算他的',`${nm}這輪喝的全算你的`)}
}
function reveal(S){
  S.phase='reveal';S.flow=S.note=null;
  const used=[0,0],raw=S.p.map((p,i)=>{let n=p.cups.reduce((a,i)=>a+val(S,S.cups[i]),0);if(p.both&&p.luck||p.half)n=Math.ceil(n/2);const b=p.buff.reduce((a,x)=>a+x.n,0);if(p.cups.length&&n>0){used[i]=b;n=Math.max(0,n+b)}return n});
  let got=[...raw];
  if(has(S,'decree'))got=got.map((n,i)=>n-raw[1-i]);
  const mine=[...got];
  S.p.forEach((p,i)=>{if(p.kiss&&mine[i]>0){got[i]-=mine[i];got[1-i]+=mine[i]}});
  S.res=got.map((n,i)=>({b:used[i],n:Math.max(0,Math.min(10,n)),w:Math.min(10,S.p[i].cups.reduce((a,j)=>a+water(S,S.cups[j]),0))}));
  S.p.forEach((p,i)=>{
    p.lvl+=S.res[i].n;p.water+=S.res[i].w;p.coins+=prize(S);
    p.buff=p.buff.map(b=>({n:b.n,t:b.t-1})).filter(b=>b.t>0);
    if(p.liver&&p.cups.length)p.buff.push({n:-p.liver*p.cups.length,t:2});
    p.ready=false;
  });
}
const kept=S=>S.tricks?S.rules.slice(-1):[]; // 會留下來一起生效的那條
function rollRule(S,not){const k=kept(S);S.offer=any(Object.keys(RULE).filter(r=>!S.rules.includes(r)&&r!==not&&!CLASH.some(c=>c.includes(r)&&c.includes(k[0]))))}
function takeRule(S){
  const r=S.offer;S.rules=[...kept(S),r];S.tricks++;S.prog=r==='x3'?2:0;
  if(r==='chaos')S.p.forEach(p=>p.hand=p.hand.map(anyCard));
  if(r==='hang')S.p.forEach(p=>{if(p.hand.length)p.hand.splice(Math.floor(C.rnd()*p.hand.length),1);p.buff.push({n:2,t:3})});
  newRound(S);
}
function cont(S){
  if(S.p.some(p=>p.hand.length>HAND)){S.phase='discard';return}
  if(S.prog>=3){S.phase='rule';S.turn=S.p[0].lvl===S.p[1].lvl?1-S.first:S.p[0].lvl>S.p[1].lvl?0:1;rollRule(S)}else newRound(S);
}
function next(S){
  S.p.forEach(p=>{for(const _ of p.cups)p.hand.push(anyCard());if(p.kiss)p.hand=[]});
  S.prog+=has(S,'x2')?2:1;cont(S);
}
function act(S,s,type,x){
  const f=S.flow,p=S.p[s];
  if(type==='play'){const c=p.hand[x];if(!c||blocked(S,s,c))return false;if(CARD[c].aim)S.flow={type:'aim',by:s,c};else use(S,s,c)}
  else if(type==='cancel'&&f?.type==='aim'&&f.by===s)S.flow=null;
  else if(type==='cup'){
    if(f){if(f.by!==s||!canAim(S,x))return false;use(S,s,f.c,x)}
    else{if(!canPick(S,x)||S.turn!==s)return false;S.cups[x].by=s;p.cups.push(x);S.fresh=false;if(!left(p))S.note=null;advance(S)}
  }
  else if(type==='seen'&&f?.type==='peek')f.seen=true;
  else if(type==='peeked'&&f?.type==='peek'){const cn=f.list.map(i=>`{${i}}`).join('和')+(f.list.length>1?'兩杯':'那杯');S.flow=null;say(S,s,'看過了，隨你怎麼說',`${name(S,s)}看過${cn}，說的話別全信`)}
  else if(type==='reroll'&&!f&&S.phase==='pick'&&S.turn===s&&S.fresh&&(S.free||p.coins>=cost(S,2))){if(S.free)S.free=false;else p.coins-=cost(S,2);deal(S)}
  else if(type==='ready'&&S.phase==='cheers'&&p.cups.length){p.ready=!p.ready;if(S.p.every(q=>q.ready))reveal(S)}
  else if(type==='next'&&S.phase==='reveal'){
    p.ready=!p.ready;if(!S.p.every(q=>q.ready))return true;
    next(S)}
  else if(type==='quit'&&S.phase==='reveal'){S.phase='over';S.loser=s;S.gave=true}
  else if(type==='stop'&&S.phase!=='over'){const [a,b]=S.p;S.phase='over';S.flow=null;S.gave=false;S.loser=a.lvl===b.lvl?2:a.lvl>b.lvl?0:1}
  else if(type==='toss'&&S.phase==='discard'&&p.hand.length>HAND&&p.hand[x]){p.hand.splice(x,1);cont(S)}
  else if(type==='accept'&&S.phase==='rule'&&S.turn===s)takeRule(S);
  else if(type==='swap'&&S.phase==='rule'&&S.turn===s&&p.coins>=swapCost(S,s)){p.coins-=swapCost(S,s);p.swaps++;rollRule(S,S.offer)}
  else return false;
  return true;
}
// 傳給另一支手機的畫面：蓋著的杯子和對方手牌都拿掉
function view(S,seat){
  const v=JSON.parse(JSON.stringify(S)),all=S.phase!=='pick'&&S.phase!=='cheers',f=S.flow;
  v.menu=has(S,'blind')&&!all?[]:S.cups.map(c=>c.k).sort();
  v.cups.forEach((c,i)=>{if(!all&&!c.gone&&!c.open&&!(f?.type==='peek'&&f.by===seat&&f.list.includes(i))){c.k=null;delete c.x}});
  v.p[1-seat].hand=S.p[1-seat].hand.map(()=>null);
  if(!all)v.p[1-seat].luck=false;
  return v;
}
return Object.assign(C,{view,D,CUP,CARD,RULE,HAND,start,act,blocked,canAim,canPick,val,water,need,level,cost,swapCost,has,kept,name,mult,amount,prize,left});
})();
