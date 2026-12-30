// 規則引擎：純資料，不碰畫面。S 可以直接存成 JSON。酒量是純數字：杯子上寫多少，醉酒度就加多少，沒有上限。
const Core=(()=>{
const D={ // 名稱、度數。喝幾度，醉酒度就加多少；水是負的，會退酒
  water:['水',-3],s1:['1',1],s3:['3',3],s5:['5',5],s10:['10',10]};
const CUP=['左邊','中間','右邊']; // 三個杯子長得一樣，只用位置分。訊息裡寫 {0}{1}{2}，畫面再換成讀的人看到的左右
// 醉酒度分四級（0、10、25、45），手牌上限和每張牌的效果都看這一級
const TIER=[{at:0,hand:3},{at:10,hand:4},{at:25,hand:5},{at:45,hand:6}];
const L=(l,a)=>a[l-1];
// lv：醉酒度到多少才能出；t(l)：第 l 級的效果；aim:1 要先指定一杯。一輪想出幾張都行，每張用一次
const LOOK=[0,30,60,100],HALF=[0,20,40,60],DRY=[0,10,20,30],SIDE=[50,60,70,80],MORE=[0,50,100,100],TRAP=[0,70,85,100];
const CARD={
  look:{n:'點火',lv:0,aim:1,t:l=>'照出一杯是什麼、幾度'+(l<2?'':l>3?'，再多照一杯':`，${L(l,LOOK)}% 多照一杯`)},
  liver:{n:'Angel Shot',lv:0,t:l=>`兩輪都有天使替你喝 ${l}`},
  both:{n:'雙杯',lv:0,t:l=>'自己喝兩杯'+(l<2?'':`，${L(l,HALF)}% 只喝一半`)},
  ice:{n:'冰敷',lv:0,t:l=>'這輪少喝一半'+(l<2?'':`，${L(l,DRY)}% 完全不用喝`)},
  spill:{n:'打翻',lv:0,aim:1,t:l=>'打翻一杯，不用喝'+(l<2?'':l<3?'，一半機率拿一張點火':`，再拿${l>3?'兩':'一'}張點火`)},
  flip:{n:'擲硬幣',lv:0,aim:1,t:l=>`喊水或 10，${L(l,SIDE)}% 成真`},
  wash:{n:'洗手牌',lv:0,t:l=>'其他手牌全換掉'+(l<2?'':l<3?'，一半機率多拿一張':`，多拿${l>3?'兩':'一'}張`)},
  dbl:{n:'加倍',lv:0,aim:1,t:l=>`選一杯，×${l+1}`},
  bell:{n:'催眠',lv:10,t:l=>l>3?'對方一定喝兩杯':`${L(Math.max(2,l),TRAP)}% 讓對方喝兩杯`},
  kiss:{n:'吐給你',lv:16,t:l=>'你的酒全算他的'+(l<3?'，手牌清空':`，手牌留${l>3?'兩':'一'}張`)}};
// 每種酒固定對應一張牌：喝了哪種，就拿到那張。水沒有牌。選酒時看得到，洗亂以後只有點火看得出來
const WINE={look:'苦艾酒',liver:'威士忌',both:'啤酒',ice:'伏特加',spill:'紅酒',flip:'蘭姆酒',wash:'琴酒',dbl:'龍舌蘭',bell:'梅酒',kiss:'粉紅酒'};
const RULE={ // 詭計。第二次起，新的和上一條會同時生效
  x2:{n:'雙倍',t:'喝的量和硬幣都 ×2，只有兩輪'},
  x3:{n:'三倍',t:'喝的量和硬幣都 ×3，只有一輪'},
  spirit:{n:'上烈的',t:'每輪混進一杯 10'},
  fight:{n:'只剩烈酒',t:'三杯全是 5 以上'},
  arm:{n:'不是水就是火',t:'一杯水，兩杯 10'},
  blind:{n:'蒙眼',t:'不公布這輪有哪三種酒'},
  curse:{n:'詛咒',t:'三杯裡有一杯暗中加倍，喝了才知道'},
  decree:{n:'以酒解酒',t:'兩邊互抵，喝多的人只喝差額'},
  chaos:{n:'手牌大亂',t:'兩人的手牌馬上全部換掉'},
  fog:{n:'腦袋發昏',t:'出牌門檻 +20'},
  limit:{n:'一輪一張',t:'每人每輪只能出一張牌'},
  slip:{n:'手滑',t:'出牌有三成機率失敗，牌也沒了'},
  hang:{n:'宿醉',t:'兩人各廢一張牌，三輪內多喝 2'},
  tax:{n:'出牌要錢',t:'每出一張牌付 2 枚硬幣'}};
// 不能同時出現的組合
const CLASH=[['x2','x3'],['fight','arm'],['spirit','arm']];
const C={rnd:Math.random};
const any=a=>a[Math.floor(C.rnd()*a.length)],hit=p=>C.rnd()*100<p;
const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(C.rnd()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const has=(S,r)=>S.rules.includes(r);
const mult=S=>has(S,'x2')?2:has(S,'x3')?3:1;
const val=(S,c)=>D[c.k][1]*c.m*(c.x||1)*mult(S); // x：被詛咒的那杯是 2
const amount=v=>v<0?'−'+-v:String(v);
const free=S=>S.cups.filter(c=>!c.gone&&c.by===null).length;
const want=p=>p.skip?0:p.both?2:1,left=p=>Math.max(0,want(p)-p.cups.length),pending=S=>left(S.p[0])+left(S.p[1]);
const name=(S,i)=>S.names[i][(Math.max(1,S.round)-1)%S.names[i].length];
const need=(S,c)=>CARD[c].lv+(has(S,'fog')?20:0);
const tier=n=>TIER.findLastIndex(x=>n>=x.at),level=(S,s)=>tier(S.p[s].lvl)+1,room=(S,s)=>TIER[tier(S.p[s].lvl)].hand,over=(S,s)=>S.p[s].hand.length>room(S,s);
const cost=(S,n)=>n*mult(S),swapCost=(S,s)=>cost(S,2+S.p[s].swaps),wineCost=(S,s)=>cost(S,2+S.p[s].wines); // 都是越換越貴；換酒的價錢每輪重算，換詭計的不會
const BAG=['look','look','look','both','both','ice','ice','spill','flip','wash','liver','dbl','dbl','bell','kiss'],anyCard=()=>any(BAG);
const three=()=>{const l=[];while(l.length<3)l.push(any(BAG.filter(c=>!l.includes(c))));return l}; // 三種不一樣的酒
const say=(S,by,me,you)=>{S.note={by,me,you}};

function start({names,limit=0}){ // limit：醉酒度先到這個數字的人輸；0 是無限，喝到有人認輸
  const S={v:8,names,limit,round:0,first:C.rnd()<.5?0:1,turn:0,phase:'pick',cups:[],rules:[],tricks:0,offer:null,prog:0,extra:null,flow:null,note:null,res:null,last:null,loser:null,gave:false,
    p:[0,1].map(()=>({lvl:0,coins:3,swaps:0,wines:0,hand:['look','ice'],buff:[]}))};
  return newRound(S);
}
const menu=S=>S.cups.map(c=>({k:c.k,b:c.b})).sort((a,b)=>D[a.k][1]-D[b.k][1]||(a.b<b.b?-1:1)); // 照度數排，看不出誰在哪個位置
function deal(S){
  const r=C.rnd();
  const ks=has(S,'fight')?['s5','s5','s10']:has(S,'arm')?['water','s10','s10']:r<.4?['s1','s3','s5']:r<.55?['s1','s1','s5']:r<.7?['s3','s3','s5']:r<.85?['s1','s5','s5']:r<.95?['s1','s3','s10']:['s3','s5','s10'];
  // 水：平常一成，每喝滿一杯多 3%，最多兩成五
  if(!has(S,'fight')&&!has(S,'arm')&&hit(Math.min(25,10+Math.floor(Math.max(S.p[0].lvl,S.p[1].lvl)/10)*3)))ks[0]='water';if(has(S,'spirit'))ks[1]='s10';
  const b=three();S.cups=shuffle([...ks]).map((k,i)=>({k,b:k==='water'?null:b[i],m:1,by:null,gone:false})); // k：幾度，b：什麼酒（用它給的牌當代號）
  if(has(S,'curse'))any(S.cups).x=2;
  S.menu=menu(S); // 公布的是倒酒時的三種，之後誰動了哪一杯都不說
}
const fixed=S=>has(S,'fight')||has(S,'arm'); // 這兩條詭計把三杯的量定死了，換酒只能換成別種酒
const prize=S=>{const n=S.cups.reduce((a,c)=>a+D[c.k][1],0);return cost(S,n<=11?1:2)};
const kinds=S=>S.cups.map(c=>c.k).sort().join(),blend=S=>S.cups.map(c=>c.b).sort().join();
function newRound(S){
  S.round++;S.first=1-S.first;S.turn=S.first;S.phase=has(S,'blind')?'pick':'kind';S.flow=S.note=S.res=S.offer=S.extra=null;
  S.p.forEach(p=>Object.assign(p,{cups:[],mem:{},used:[],wines:0,skip:false,both:false,luck:false,kiss:false,half:false,dry:false,liver:0,played:0,ready:false}));
  deal(S);return S;
}
// 不能出這張牌的原因；可以出就回傳空字串。full：先不管手牌太多
function blocked(S,s,c,full){
  const p=S.p[s],n=need(S,c);
  if(p.lvl<n)return `醉酒度 ${n} 才能出`;
  if(S.flow||S.phase!=='pick'||S.turn!==s)return '輪到你才能出';
  if(over(S,s)&&!full)return '手牌太多，先丟一張';
  if(p.cups.length)return '選杯前才能出牌';
  if(has(S,'limit')&&p.played)return '這輪只能出一張';
  if(has(S,'tax')&&p.coins<2)return '硬幣不夠付錢';
  if(p.skip&&['look','both','ice','spill','kiss'].includes(c))return '這輪已經不用喝了';
  if(c==='kiss'&&p.kiss||c==='ice'&&p.half||c==='liver'&&p.liver)return '這輪已經用過了';
  if(c==='both'&&S.extra!==null)return '剩下那杯已經歸他了';
  if(c==='both'&&free(S)<pending(S)+1)return '杯子不夠';
  if(c==='bell'&&(S.extra!==null||free(S)<pending(S)+1))return '沒有多的酒可以灌';
  if(c==='spill'&&free(S)-1<left(S.p[1-s]))return '杯子不夠打翻';
  if(c==='wash'&&p.hand.length<2)return '沒有其他手牌';
  return '';
}
const canAim=(S,i)=>{const f=S.flow,c=S.cups[i];return f?.type==='aim'&&!c.gone&&(f.c!=='spill'||c.by===null)};
const canPick=(S,i)=>!S.flow&&S.phase==='pick'&&left(S.p[S.turn])>0&&!over(S,S.turn)&&!S.cups[i].gone&&S.cups[i].by===null;
function advance(S){
  if(left(S.p[S.turn]))return;
  const o=1-S.turn;
  if(left(S.p[o])){S.turn=o;return}
  if(S.extra!==null&&!S.p[S.extra].skip)S.cups.forEach((c,i)=>{if(!c.gone&&c.by===null){c.by=S.extra;S.p[S.extra].cups.push(i)}});
  S.phase='cheers';S.p.forEach(p=>p.ready=!p.cups.length);
  if(S.p.every(p=>p.ready))reveal(S);
}
// 打翻之後不用選杯，但還能出牌；沒有能出的了就直接換人
const idle=S=>S.phase==='pick'&&!S.flow&&S.p[S.turn].skip;
function settle(S){if(idle(S)&&!S.p[S.turn].hand.some(c=>!blocked(S,S.turn,c,1)))advance(S)}
// 每個人自己知道的：mem[第幾杯]={k 幾度,b 什麼酒,m 幾倍,l 是不是點火看到的}。對方動過手腳也不會更新，要自己再看一次
const memo=(p,i)=>p.mem[i]||(p.mem[i]={k:null,m:1});
function use(S,s,c,i){
  const p=S.p[s],o=1-s,nm=name(S,s),l=level(S,s,c),cup=S.cups[i],cn=`{${i}}那杯`;
  p.hand.splice(p.hand.indexOf(c),1);p.played++;S.flow=null;
  if(has(S,'tax'))p.coins-=2;
  const slip=has(S,'slip')&&hit(30);p.used.push(slip?{c,l,x:1}:{c,l}); // 出過什麼牌是公開的，動了哪一杯不是
  if(slip){say(S,s,'手滑，沒發動',`${nm}手滑，沒發動`);return}
  if(c==='look'){const list=[i],more=S.cups.map((x,j)=>j).filter(j=>j!==i&&!S.cups[j].gone);if(hit(L(l,LOOK))){const d=more.filter(j=>!p.mem[j]?.k);if(more.length)list.push(any(d.length?d:more))}for(const j of list)p.mem[j]={k:S.cups[j].k,b:S.cups[j].b,m:S.cups[j].m,l:1};S.flow={type:'peek',by:s,list,seen:false}}
  else if(c==='both'){p.both=true;p.luck=hit(L(l,HALF));say(S,s,'',`${nm}要一次拿兩杯`)}
  else if(c==='ice'){p.half=true;p.dry=hit(L(l,DRY));say(S,s,'',`${nm}這輪只喝一半`)}
  else if(c==='spill'){cup.gone=true;p.skip=true;const k=l>3?2:hit(L(l,MORE))?1:0;for(let j=0;j<k;j++)p.hand.push('look');say(S,s,`打翻了「${amount(val(S,cup))}」，這輪不用喝`,`${nm}打翻${cn}，這輪不喝`)}
  else if(c==='flip'){S.flow={type:'call',by:s,cup:i,l}}
  else if(c==='wash'){p.hand=p.hand.map(anyCard);const k=l>3?2:hit(L(l,MORE))?1:0;for(let j=0;j<k;j++)p.hand.push(anyCard());say(S,s,'',`${nm}把手牌全換了`)}
  else if(c==='liver'){p.liver=l;say(S,s,'',`${nm}請了天使`)}
  else if(c==='dbl'){const k=l+1;cup.m*=k;memo(p,i).m*=k;say(S,s,'',`${nm}把一杯 ×${k}`)}
  else if(c==='bell'){if(hit(L(Math.max(2,l),TRAP))){S.extra=o;say(S,s,'成功，剩下那杯也歸他',`你被催眠了，剩下那杯也是你的`)}else say(S,s,'沒催成',`${nm}想催眠你，沒成功`)}
  else if(c==='kiss'){p.kiss=true;p.keep=l>3?2:l>2?1:0;say(S,s,'',`${nm}這輪喝的全算你的`)}
}
function reveal(S){
  S.phase='reveal';S.flow=S.note=null;
  const raw=S.p.map((p,i)=>{let n=p.cups.reduce((a,i)=>a+val(S,S.cups[i]),0);if(n>0&&(p.both&&p.luck||p.half))n=Math.ceil(n/2);if(n>0&&p.dry)n=0;const b=p.buff.reduce((a,x)=>a+x.n,0);return p.cups.length&&n>0?Math.max(0,n+b):n});
  let got=[...raw];
  if(has(S,'decree'))got=got.map((n,i)=>n>0?Math.max(0,n-Math.max(0,raw[1-i])):n);
  const mine=[...got];
  S.p.forEach((p,i)=>{if(p.kiss&&mine[i]>0){got[i]-=mine[i];got[1-i]+=mine[i]}});
  S.res=got.map(n=>({n})); // 負的就是退酒。少喝一半、天使、吐給你都只管酒，不會把水弄少
  // 結算畫面要用的：每杯多少、什麼酒，每個人拿了哪幾杯、這輪加多少、醉酒度變成多少
  S.last={round:S.round,cups:S.cups.map(c=>({v:val(S,c),b:c.b})),p:S.p.map((p,i)=>({cups:[...p.cups],to:Math.max(0,p.lvl+S.res[i].n),n:S.res[i].n,skip:p.skip}))};
  S.p.forEach((p,i)=>{
    p.lvl=S.last.p[i].to;p.coins+=prize(S);
    p.buff=p.buff.map(b=>({n:b.n,t:b.t-1})).filter(b=>b.t>0);
    if(p.liver)p.buff.push({n:-p.liver,t:2});
    p.ready=false;
  });
}
// 詭計：第一次一條，之後兩條，有人醉酒度到 45 就三條。每次全部換新
const howMany=S=>S.tricks?Math.max(S.p[0].lvl,S.p[1].lvl)>=TIER[3].at?3:2:1;
const fits=(r,l)=>!l.includes(r)&&!CLASH.some(c=>c.includes(r)&&c.some(x=>x!==r&&l.includes(x)));
function rollRule(S){ // 一次抽一整組；付錢換的時候，上一組的都不會再出現
  const no=[...S.rules,...(S.offer||[])],l=[];
  for(let k=howMany(S);k--;)l.push(any(Object.keys(RULE).filter(r=>!no.includes(r)&&fits(r,l))));
  S.offer=l;
}
function takeRule(S){
  S.rules=S.offer;S.tricks++;S.prog=has(S,'x3')?2:0;
  if(has(S,'chaos'))S.p.forEach(p=>p.hand=p.hand.map(anyCard));
  if(has(S,'hang'))S.p.forEach(p=>{if(p.hand.length)p.hand.splice(Math.floor(C.rnd()*p.hand.length),1);p.buff.push({n:2,t:3})});
  newRound(S);
}
// 結算後直接開始下一輪，不等人
function next(S){
  const [a,b]=S.p;
  if(S.limit&&Math.max(a.lvl,b.lvl)>=S.limit&&a.lvl!==b.lvl){S.phase='over';S.loser=a.lvl>b.lvl?0:1;return} // 同時超標比誰多，一樣多就再來一輪
  S.p.forEach(p=>{const got=p.cups.map(i=>S.cups[i].b).filter(Boolean);if(p.kiss)p.hand=p.hand.slice(0,p.keep);p.hand.push(...got)});
  S.prog+=has(S,'x2')?2:1;
  if(S.prog>=3){S.phase='rule';S.turn=S.p[0].lvl===S.p[1].lvl?1-S.first:S.p[0].lvl>S.p[1].lvl?0:1;S.offer=null;rollRule(S)}else newRound(S);
}
function act(S,s,type,x){
  const f=S.flow,p=S.p[s];
  if(type==='play'){const c=p.hand[x];if(!c||blocked(S,s,c))return false;if(CARD[c].aim)S.flow={type:'aim',by:s,c};else use(S,s,c)}
  else if(type==='cancel'&&f?.type==='aim'&&f.by===s)S.flow=null;
  else if(type==='cup'){
    if(f){if(f.by!==s||!canAim(S,x))return false;use(S,s,f.c,x)}
    else{if(!canPick(S,x)||S.turn!==s)return false;S.cups[x].by=s;p.cups.push(x);if(!left(p))S.note=null;advance(S)}
  }
  else if(type==='seen'&&f?.type==='peek')f.seen=true;
  else if(type==='peeked'&&f?.type==='peek'){const n=f.list.length>1?'兩':'一';S.flow=null;say(S,s,'',`${name(S,s)}看過${n}杯`)}
  else if(type==='pour'&&S.phase==='kind'&&S.turn===s)S.phase='pick';
  else if(type==='reroll'&&S.phase==='kind'&&S.turn===s&&p.coins>=wineCost(S,s)){const was=kinds(S),old=blend(S);p.coins-=wineCost(S,s);p.wines++;do deal(S);while(blend(S)===old||!fixed(S)&&kinds(S)===was)} // 付了錢，酒和量一定都換到不一樣的
  else if(type==='done'&&idle(S)&&S.turn===s)advance(S)
  else if(type==='call'&&f?.type==='call'&&f.by===s){const c=S.cups[f.cup],yes=hit(L(f.l,SIDE)),cn=`{${f.cup}}那杯`,ten=` ${amount(10*mult(S))}`;c.k=(x===1)===yes?'s10':'water';c.b=c.k==='water'?null:c.b||anyCard();const q=memo(p,f.cup);q.k=c.k;q.l=0;if(!c.b)q.b=null;S.flow=null;say(S,s,`${yes?'喊中了，':'沒喊中，'}${cn}變成${c.k==='water'?'水':ten}`,`${name(S,s)}換掉了一杯`)}
  else if(type==='ready'&&S.phase==='cheers'&&p.cups.length){p.ready=!p.ready;if(S.p.every(q=>q.ready))reveal(S)}
  else if(type==='next'&&S.phase==='reveal'&&(x===undefined||x===S.round))next(S);
  else if(type==='quit'&&S.phase!=='over'){S.phase='over';S.flow=null;S.loser=s;S.gave=true}
  else if(type==='stop'&&S.phase!=='over'){const [a,b]=S.p;S.phase='over';S.flow=null;S.gave=false;S.loser=a.lvl===b.lvl?2:a.lvl>b.lvl?0:1}
  else if(type==='toss'&&S.phase==='pick'&&over(S,s)&&p.hand[x])p.hand.splice(x,1);
  else if(type==='accept'&&S.phase==='rule'&&S.turn===s)takeRule(S);
  else if(type==='swap'&&S.phase==='rule'&&S.turn===s&&p.coins>=swapCost(S,s)){p.coins-=swapCost(S,s);p.swaps++;rollRule(S)}
  else return false;
  settle(S);
  return true;
}
// 某個座位看得到的畫面。杯子只留他自己知道的；對方的手牌、對方動了哪一杯、對方知道什麼，全部拿掉
function view(S,seat){
  const v=JSON.parse(JSON.stringify(S)),all=!['kind','pick','cheers'].includes(S.phase),o=v.p[1-seat],f=v.flow;
  o.hand=o.hand.map(()=>null);
  if(all)return v;
  if(has(S,'blind'))v.menu=[];
  v.cups.forEach((c,i)=>{const q=S.p[seat].mem[i];c.k=q?.k||null;c.b=q?.b||null;c.m=q?.m||1;delete c.x});
  o.mem={};o.luck=o.dry=false;
  if(f&&f.by!==seat){delete f.cup;delete f.list}
  if(v.note)v.note[v.note.by===seat?'you':'me']='';
  return v;
}
// 舊版存檔少了的欄位補上
function mend(S){
  if(S.cups.some(c=>!c.b&&c.k!=='water')){const b=three();S.cups.forEach((c,i)=>c.b||=b[i])}
  S.cups.forEach(c=>{if(c.k==='water')c.b=null});
  if(S.v!==8||!S.menu?.[0]?.k)S.menu=menu(S);
  S.v=8;S.p.forEach(p=>{p.mem||={};p.used||=[]});return S}
return Object.assign(C,{anyCard,view,mend,D,CUP,CARD,WINE,RULE,TIER,start,act,blocked,canAim,canPick,val,need,level,tier,room,over,idle,fixed,cost,swapCost,wineCost,has,name,mult,amount,prize,left});
})();
