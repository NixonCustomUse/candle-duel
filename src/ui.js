{
const $=q=>document.querySelector(q),$$=q=>[...document.querySelectorAll(q)];
const {D,CARD,RULE,TIER}=Core,SC=Scenes.S,ICON=Scenes.ICON;
const esc=t=>String(t).replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const KEY='candle-duel-v6',clone=o=>JSON.parse(JSON.stringify(o));
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
/* M：規則引擎算到哪裡（桌主和同一支手機是完整資料，客人是收到的那份）
   S：畫面演到哪裡。每件事先排進 Q，一件演完才演下一件，兩支手機各演各的，不用互相等 */
let M=null,S=null,Q=[],busy=false,skip=null,evN=0,seen=-1;
let me=null; // null 同一支手機；0 開桌的人；1 坐下的人
let bot=null; // 單人模式：對手酒保記得的事（me 是 0，不連線）
let conf={n:['',''],me:''},mute=false,saved=null;
let sel=[null,null],sheet=null,page='home',code='',lobbyKey='',shownRes=0;
const st=$('#stage'),fx=$('#fx'),ui=$('#ui'),sh=$('#sheet'),marks=$('#marks'),dimEl=$('#dim');
const INK='#120b08',BONE='#efe4cb',TAN='#cbb78e',PINK='#f3a9ba',BLUE='#3f86ad';
$('#lit').src=$('#floor img').src=ART.lit;$('#dark').src=ART.dark;

/* ---------- 尺寸：390 寬的設計稿等比例縮放，高度不夠就把多的部分收掉 ---------- */
const G={};
function fit(){
  const W=innerWidth,H0=innerHeight;
  if(document.activeElement?.tagName==='INPUT'&&W===G.W)return; // 鍵盤跳出來時不要重排
  const cs=getComputedStyle($('#safe')),t=parseFloat(cs.paddingTop)||0,b=parseFloat(cs.paddingBottom)||0;
  const s=Math.min(W/390,(H0-t-b)/716,1.9),H=H0/s,T=t/s,B=b/s,use=H-T-B,d=Math.max(0,844-use),c=d*.5;
  const ex=W/s>480?0:Math.max(0,(W/s-390)/2);st.classList.toggle('wide',!ex);
  Object.assign(G,{W,H,s,T,B,Y:T-c+Math.max(0,use-844)*.4,q:Math.min(1,d/128)});
  st.style.cssText=`left:${(W-390*s)/2}px;height:${H}px;transform:scale(${s});--Y:${G.Y}px;--T:${T}px;--B:${B}px;--q:${G.q};--ex:${ex}px`;
  if(st.classList.contains('hot'))hotScene();
}
addEventListener('resize',fit);addEventListener('orientationchange',()=>setTimeout(fit,250));
// 鍵盤收起來以後，iPhone 常常忘了把畫面放回原位
const settle=()=>{if(document.activeElement?.tagName==='INPUT')return;if(scrollX||scrollY||visualViewport?.offsetTop)scrollTo(0,0);fit()};
addEventListener('focusout',()=>{for(const t of[60,400])setTimeout(settle,t)});
addEventListener('scroll',()=>{if(document.activeElement?.tagName!=='INPUT'&&(scrollX||scrollY))scrollTo(0,0)});

/* ---------- 聲音 ---------- */
let ac=null;
const au=()=>{if(mute)return null;try{ac??=new AudioContext();if(ac.state!=='running')ac.resume();return ac}catch{return null}};
function tone(f,t,d,type='sine',v=.16,to=f){const a=au();if(!a)return;const n=a.currentTime+t,o=a.createOscillator(),g=a.createGain();o.type=type;o.frequency.setValueAtTime(f,n);o.frequency.exponentialRampToValueAtTime(Math.max(20,to),n+d);g.gain.setValueAtTime(v,n);g.gain.exponentialRampToValueAtTime(.001,n+d);o.connect(g).connect(a.destination);o.start(n);o.stop(n+d)}
let hiss=null;
function noise(t,d,v,f,q=1,to=f){const a=au();if(!a)return;if(!hiss){hiss=a.createBuffer(1,a.sampleRate,a.sampleRate);const x=hiss.getChannelData(0);for(let i=0;i<x.length;i++)x[i]=Math.random()*2-1}
  const n=a.currentTime+t,s=a.createBufferSource(),g=a.createGain(),b=a.createBiquadFilter();s.buffer=hiss;s.loop=true;b.type='bandpass';b.Q.value=q;b.frequency.setValueAtTime(f,n);b.frequency.exponentialRampToValueAtTime(to,n+d);g.gain.setValueAtTime(.0001,n);g.gain.exponentialRampToValueAtTime(v,n+Math.min(.04,d/4));g.gain.exponentialRampToValueAtTime(.0001,n+d);s.connect(b).connect(g).connect(a.destination);s.start(n);s.stop(n+d)}
const buzz=p=>{if(!mute)try{navigator.vibrate?.(p)}catch{}};
const sfx={
  tap(){tone(320,0,.07,'triangle',.07)},glass(t=0,v=1){tone(1760,t,.9,'sine',.16*v);tone(2637,t+.02,.7,'sine',.09*v);tone(3520,t+.01,.4,'sine',.05*v)},
  land(t=0){tone(120,t,.18,'sine',.22,52);noise(t,.09,.12,900)},snap(t=0){noise(t,.05,.5,2400,2);tone(1500,t,.05,'square',.05,700)},
  burn(t=0,d=.7){noise(t,d,.16,500,.7,1600)},slam(t=0){tone(90,t,.5,'sine',.34,38);noise(t,.22,.22,300,.6)},
  coin(t=0,k=1){for(let i=0;i<k;i++){tone(1976,t+i*.07,.08,'square',.035);tone(2637,t+i*.07+.05,.22,'square',.03)}},
  pour(t=0,d=1){noise(t,d,.09,900,3,1700)},gulp(t=0){for(let i=0;i<3;i++)tone(210,t+i*.42,.13,'sine',.17,120)},
  end(){for(const t of[0,.8,1.6]){tone(165,t,2,'sine',.18);tone(415,t,1.4,'sine',.06)}}};
addEventListener('pointerdown',()=>{au();idle()},{passive:true});

/* ---------- 語音 ---------- */
// 日文女聲，句子在 voice.js。兩支手機常常放在同一桌，同一件事只有一支出聲：她在對誰說話，就由誰的手機說
let va=null,vn=0,cue=0,turnKey='',nagged='',idleT=0;const said={};
const near=s=>me===null||!!bot||s===me;
const hush=()=>{vn++;if(!va)return;const {n,g}=va;va=null;try{g.gain.setTargetAtTime(0,ac.currentTime,.04);n.stop(ac.currentTime+.2)}catch{}};
/** k 哪種情況、t 幾秒後說、p 多常說、soft 正在說別句的話就算了 */
async function voice(k,t=0,p=1,soft=0){
  if(mute||conf.talk===false||document.hidden||typeof VOICE==='undefined'||soft&&va||Math.random()>p)return;
  const a=au(),l=VOICE[k];if(!a||!l)return;
  let i;do i=Math.floor(Math.random()*l.length);while(l.length>1&&i===said[k]);said[k]=i;
  const left=va?va.end-a.currentTime:0;if(left>0&&left<t+1.3)t=Math.max(t,left+.12);else hush(); // 上一句快說完了就等她說完
  const id=++vn,t0=performance.now(),r=cue;
  try{
    const s=atob(l[i]),u=new Uint8Array(s.length);for(let j=0;j<s.length;j++)u[j]=s.charCodeAt(j);
    const b=await a.decodeAudioData(u.buffer);if(id!==vn||mute||a.state!=='running')return;
    const n=a.createBufferSource(),g=a.createGain();n.buffer=b;g.gain.value=.9;n.connect(g).connect(a.destination);
    n.onended=()=>{if(va?.n===n)va=null};const at=a.currentTime+Math.max(0,t-(performance.now()-t0)/1000);n.start(at);va={n,g,k,r,end:at+b.duration};
  }catch{}
}
const drunk=n=>n<0?'water':!n?'zero':n<4?'low':n<10?'mid':'high'; // 喝了多少說什麼
// 輪到你了：有時候招呼一聲；二十秒沒動靜就催一次，一回合最多催一次
function idle(){
  clearTimeout(idleT);if(!turnKey||nagged===turnKey)return;
  idleT=setTimeout(()=>{if(sheet||busy)return idle();nagged=turnKey;voice('idle',0,1,1)},20000);
}
function myTurn(){
  const k=S&&['rule','kind','pick'].includes(S.phase)&&(me===null||S.turn===me)?[S.round,S.phase,S.turn].join():'';
  if(k===turnKey)return;
  turnKey=k;if(k&&S.phase==='pick')voice('pick',.2,.35,1);idle();
}

/* ---------- 演動畫 ---------- */
const pause=ms=>new Promise(r=>setTimeout(r,ms));
// 可以點一下跳過的等待
const wait=ms=>new Promise(r=>{let t;const f=()=>{clearTimeout(t);if(skip===f)skip=null;r()};skip=f;t=setTimeout(f,calm?Math.min(ms,1400):ms)});
const tok=(t,v)=>t.replace(/\{\{(\w+)\}\}/g,(_,k)=>v[k]??'');
function put(key,v={},vars='',host=fx){const c=SC[key],d=document.createElement('div');d.className='lay';d.style.cssText=vars;d.innerHTML=`<style>${c.css}</style>`+tok(c.html,{...v,...ART});host.append(d);return d}
// 從第 from 毫秒開始播，速度 rate 倍；hold：播到那裡就停住
function go(els,from,rate=1,hold=0){
  const an=els.flatMap(e=>e.getAnimations({subtree:true}));
  for(const a of an){a.currentTime=from;a.playbackRate=calm?rate*3:rate}
  if(hold)setTimeout(()=>{if(els[0].isConnected)for(const a of an)if(a.effect.getTiming().duration===8500){a.currentTime=hold;a.pause()}},(hold-from)/rate);
}
const clearFx=()=>{fx.innerHTML=''};
const shake=()=>{st.classList.remove('shake');void st.offsetWidth;st.classList.add('shake');buzz(40);clearTimeout(shake.t);shake.t=setTimeout(()=>st.classList.remove('shake'),400)};
const night=(on,now)=>{const d=$('#dark');if(now){d.style.transition='none'}st.classList.toggle('night',on);if(now){void d.offsetWidth;d.style.transition=''}};
const dim=v=>dimEl.style.opacity=v;

/* ---------- 圖 ---------- */
const flame=x=>`<g class="fm"><path d="M${x} 202Q${x-11} 194 ${x-7} 182Q${x-4} 172 ${x} 162Q${x+4} 172 ${x+7} 182Q${x+11} 194 ${x} 202Z" fill="#f59a33"/><path d="M${x} 200Q${x-6} 194 ${x-3} 185L${x} 177L${x+3} 185Q${x+6} 194 ${x} 200Z" fill="#fff2c4"/></g>`;
$('#flames').innerHTML=flame(26)+flame(364);
const WALL='M11 28L20 131Q21 140 30 140H70Q79 140 80 131L89 28',X3=[78,195,312];
const lvOf=v=>v?Math.max(40,114-7.4*Math.abs(v)):114,full=q=>({lv:lvOf(val(q.k)),col:q.k==='water'?BLUE:PINK});
const glass=(k,lv=40,col=PINK,live=0)=>`${live===2?'':`<ellipse cx="50" cy="139" rx="46" ry="7" fill="${INK}" opacity=".45"/>`}<clipPath id="gc${k}"><path d="M13.5 28L21.5 114H78.5L86.5 28Z"/></clipPath><path d="${WALL}Z" fill="${INK}" opacity=".5"/><g clip-path="url(#gc${k})"><g class="lq" style="transform:translateY(${lv-40}px)"><path d="M0 40H100V130H0Z" style="fill:${col}"/><path d="M0 40H100V46H0Z" fill="#fff" opacity=".55"/></g><path d="M66 28H90V114H62Z" fill="${INK}" opacity=".22"/></g><path d="M19 114H81L79.5 131Q78.5 139 70 139H30Q21.5 139 20.5 131Z" fill="${BONE}"/><path d="M60 116H80L78.5 131Q77.5 138 70 138H58Z" fill="#b59a6c"/><path d="${WALL}" fill="none" stroke="${BONE}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/><path d="M27 48L31 94" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none" opacity=".8"/>`;
const GHOST=`<path d="${WALL}Z" fill="none" stroke="${TAN}" stroke-width="4" stroke-dasharray="8 8" opacity=".75"/>`;
const at=(x,s,y=460,k=.54,o='')=>`<g transform="translate(${x-50*k} ${y-140*k}) scale(${k})" ${o}>${s}</g>`;
// 打翻的杯子，躺在吧台上
const tipped=(x,k=.5,id='t')=>`<ellipse cx="${x+2}" cy="467" rx="${76*k}" ry="5" fill="${INK}" opacity=".4"/><path transform="translate(${x-26} 0) scale(${k/.6} 1)" d="M32 455Q52 447 92 450Q132 444 162 452Q178 459 156 464Q118 470 70 467Q32 465 32 455Z" fill="${PINK}"/><g transform="translate(${x-30} ${452+(.6-k)*20}) rotate(84) scale(${k}) translate(-50 -140)">${glass('tp'+id,114,PINK,2)}</g>`;
const cupsEl=$('#cups');cupsEl.innerHTML=[0,1,2].map(i=>`<g class="cp" data-i="${i}">${glass(i)}</g>`).join('')+'<g id="tips"></g>';
const cp=[...cupsEl.querySelectorAll('.cp')],lq=cp.map(g=>g.querySelector('.lq'));
/** 三個杯子的樣子：x 位置、y 杯底、k 大小、op 透明度、lv 酒面、col 顏色 */
function cups(list,now){
  list.forEach((c,i)=>{const g=cp[i],k=c.k??.54;if(now)g.style.transition=lq[i].style.transition='none';
    g.style.transform=`translate(${c.x-50*k}px,${(c.y??460)-140*k}px) scale(${k})`;g.style.opacity=c.op??1;lq[i].style.transform=`translateY(${(c.lv??40)-40}px)`;lq[i].firstElementChild.style.fill=c.col??PINK;
    if(now){void g.getBoundingClientRect();g.style.transition=lq[i].style.transition=''}});
  $('#tips').innerHTML=list.map((c,i)=>c.tip?tipped(c.tip,.46,i):'').join('');
}
const none=[0,1,2].map(i=>({x:X3[i],op:0}));
const COIN=(k=18)=>`<svg aria-hidden="true" width="${k}" height="${k}" viewBox="0 0 18 18"><circle cx="9" cy="9" r="8.5" fill="#d9a441"/><circle cx="9" cy="9" r="5" fill="none" stroke="#7d5417" stroke-width="1.8"/></svg>`;
const TINY='<svg class="tf" aria-hidden="true" width="14" height="24" viewBox="0 0 16 26"><path d="M8 26Q-2 20 2 11Q5 6 8 0Q11 6 14 11Q18 20 8 26Z" fill="#f59a33"/></svg>';
const icon=(k,x='')=>`<svg aria-hidden="true" viewBox="0 0 44 44" ${x}>${ICON[k]}</svg>`;
const BACK='<path d="M22 6L35 22L22 38L9 22Z" fill="none" stroke="#2a160c" stroke-width="3"/><circle cx="22" cy="22" r="6" fill="#c3202b"/>';
const DROP=`<svg aria-hidden="true" width="34" height="42" viewBox="0 0 34 42"><path d="M17 2Q32 21 32 28A15 13 0 0 1 2 28Q2 21 17 2Z" fill="${BONE}"/></svg>`;
const SHOT=`<svg aria-hidden="true" width="34" height="42" viewBox="8 24 84 118"><path d="M16 46L22 114H78L84 46Z" fill="${PINK}"/><path d="M19 114H81L79 131Q78 139 70 139H30Q21 139 20 131Z" fill="${BONE}"/><path d="${WALL}" fill="none" stroke="${BONE}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
const MENU=`<svg aria-hidden="true" width="22" height="18" viewBox="0 0 22 18"><path d="M1 2H21M1 9H21M1 16H21" stroke="${TAN}" stroke-width="2.5" stroke-linecap="round"/></svg>`;

/* ---------- 說法 ---------- */
const SIDE=['左邊','中間','右邊'],side=(i,s)=>SIDE[me===null&&s===1?2-i:i];
const sides=(l,s)=>[...l].sort((a,b)=>(me===null&&s===1?b-a:a-b)).map(i=>side(i,s)).join('和')+(l.length>1?'兩杯':'那杯');
const spot=(t,s)=>t.replace(/\{(\d)\}/g,(_,i)=>side(+i,s));
const nm=s=>Core.name(S,s),E=s=>esc(nm(s));
const val=k=>D[k][1]*Core.mult(S),deg=(k,m=1)=>Core.amount(val(k)*m); // 幾度：乘完的數字，水是負的
// 喝了會拿到哪張牌。mini：只放圖案
const tag=(b,mini)=>`<span class="chip tg${mini?' i':''}"${mini?` role="img" aria-label="${CARD[b].n}"`:''}>${icon(b)}${mini?'':b==='liver'?'天使':CARD[b].n}</span>`;
// 選酒時每杯上面的字：什麼酒、哪張牌、幾度。酒名和牌疊在數字上方
const label=q=>`<span class="kw"><span class="wn">${q.b?Core.WINE[q.b]:'水'}</span>${q.b?tag(q.b):''}</span>${deg(q.k)}`;
const hotLabel=q=>`${deg(q.k)}<span class="kh"><span class="wn">${q.b?Core.WINE[q.b]:'水'}</span>${q.b?tag(q.b,1):''}</span>`;
// 洗亂以後提醒這輪有哪三種
const nums=()=>Core.has(S,'blind')?'這輪有什麼，不告訴你':`<span class="nums">${S.menu.map(q=>`<i>${q.b?tag(q.b,1):''}${deg(q.k)}</i>`).join('')}</span>`;
// 只有自己知道的：看過的度數和牌、自己翻了幾倍
const known=c=>[c.k?`<span class="chip${c.k==='water'?' b':''}">${deg(c.k,c.m)}</span>`:c.m>1?`<span class="chip r">× ${c.m}</span>`:'',c.b?tag(c.b):''].filter(Boolean);
const noteFor=s=>S.note?esc(spot(S.note.by===s?S.note.me:S.note.you,s)):'';
const width=t=>[...t].reduce((a,c)=>a+(c===' '?.28:/[0-9−]/.test(c)?.56:1),0),fsize=(t,max,w)=>Math.min(max,Math.floor(w/width(t)));

/* ---------- 共用的零件 ---------- */
const a=(k,x)=>`data-a="${k}"${x===undefined?'':` data-x="${x}"`}`;
const b1=(t,k,x,dis)=>`<button type="button" class="b1" ${a(k,x)}${dis?' disabled':''}>${t}</button>`;
const b2=(t,k,x,dis)=>`<button type="button" class="b2" ${a(k,x)}${dis?' disabled':''}>${t}</button>`;
const b3=(t,k,x)=>`<button type="button" class="b3" ${a(k,x)}>${t}</button>`;
const T=(t,s='',c='')=>`<h2 class="pt ${c}">${t}</h2>${s?`<p class="ps">${s}</p>`:''}`;
const mid=h=>`<div class="mid">${h}</div>`;
const cname=c=>c==='liver'?'<small>Angel <br>Shot</small>':CARD[c].n;
function hand(s,off,up=-1){
  const h=S.p[s].hand,turn=S.phase==='pick'&&S.turn===s&&!S.flow&&!off;if(!h.length)return '';
  const no=c=>turn&&Core.blocked(S,s,c)?' no':'';
  return h.length<5?`<div class="hand${off?' off':''}">${h.map((c,i)=>`<button type="button" class="c${no(c)}${i===up?' up':''}" ${i===up?'style="opacity:1"':''} ${a('sel',i)}>${icon(c)}${cname(c)}</button>`).join('')}</div>`:grid(h,'sel',off,no);
}
const grid=(h,k,off,no=()=>'')=>`<div class="grid${off?' off':''}${h.length>6?' g4':''}">${h.map((c,i)=>`<button type="button" class="w${no(c)}" ${a(k,i)}>${icon(c)}<span>${cname(c)}</span></button>`).join('')}</div>`;
function who(s,on,backs){
  const p=S.p[s],n=p.hand.length,bf=p.buff.reduce((t,b)=>t+b.n,0);
  return `<div class="who${on?' on':''}"><div class="n"><b>${E(s)}</b>${on?TINY:''}</div><div class="st">${backs&&n?`<span class="bk${n>4?' many':''}" role="img" aria-label="${n} 張手牌">${'<i></i>'.repeat(n)}</span>`:''}${!backs&&bf?`<span>${bf<0?'天使':'宿醉'} ${bf<0?'−'+-bf:'+'+bf}</span>`:''}<span class="co" aria-label="硬幣">${COIN()}${p.coins}</span><span>${S.limit&&backs?'':'醉酒度 '}<span class="lv">${p.lvl}</span>${S.limit?`/${S.limit}`:''}</span></div></div>`;
}
const wallet=s=>`<p class="wal"><span class="co">你有 ${COIN()}<b>${S.p[s].coins}</b></span></p>`;
const page1=(h,c='')=>`<div id="over"><div class="pg ${c}">${h}</div></div>`;
const head=t=>`<header><h1>${t}</h1><button type="button" class="x" ${a('shut')}>關上</button></header>`;

/* ---------- 各用各的手機：每個階段的畫面 ---------- */
const chips=(x,l)=>l.length?`<div class="chips" style="left:${x}px">${l.join('')}</div>`:'';
const lab=(x,t,c='',y=352)=>`<div class="lbl ${c}" style="left:${x}px;top:${y}px">${t}</div>`;
function cupMarks(){ // 選杯時，杯子上面的小標籤
  const o=1-me;
  return S.cups.map((c,i)=>{if(c.gone)return '';const l=[];
    if(c.by===o)l.push(`<span style="font-size:19px;line-height:24px;color:${TAN};text-shadow:0 0 6px ${INK},0 0 3px ${INK}">${E(o)}的</span>`);
    if(c.by===me)l.push(`<span style="font-size:19px;line-height:24px;text-shadow:0 0 6px ${INK},0 0 3px ${INK}">你的</span>`);
    return chips(X3[i],[...l,...known(c)])}).join('');
}
const ASK={look:'照哪一杯？',spill:'打翻哪一杯？',flip:'換掉哪一杯？',dbl:'哪一杯加倍？'};
function solo(){
  const o=1-me,P=S.p[me],O=S.p[o],f=S.flow,my=S.turn===me,note=noteFor(me),ph=S.phase;
  let main='',mk='',dm=0,foot=who(me,ph==='cheers'?P.cups.length&&!P.ready:my),cl=[0,1,2].map(i=>({x:X3[i]})),hits=[];
  let bar=`<div id="bar"><button type="button" class="menu" aria-label="選單" ${a('menu')}>${MENU}</button>${who(o,ph==='cheers'?O.cups.length&&!O.ready:!my,1)}</div>`;
  if(S.rules.length&&ph!=='rule')bar+=`<div class="tags">${S.rules.map(r=>`<button type="button" ${a('tricks')}>${RULE[r].n}</button>`).join('')}</div>`;
  if(ph==='kind'){
    cl=S.menu.map((q,i)=>({x:X3[i],...full(q)}));mk=S.menu.map((q,i)=>lab(X3[i],label(q))).join('');
    const cost=Core.wineCost(S,me);
    main=my?T('這輪喝這三種？')+mid('')+`<div class="stack g" style="margin-bottom:12px">${P.coins<cost?b2(`換一組要 ${COIN()}${cost}，硬幣不夠`,'no',0,1):b2(`換一組${COIN()}${cost}`,'reroll')}${b1('就喝這組','pour')}</div>`
      :T(`${E(o)}在選酒`)+mid(hand(me,1));
  }else if(ph==='pick'){
    cl=S.cups.map((c,i)=>({x:X3[i],op:c.gone?0:c.by===o?.42:1,tip:c.gone?X3[i]:0,...(c.k==='water'?{col:BLUE,lv:92}:{})}));mk=cupMarks();
    const menu=nums(),tell=note?`${note}<br>`:'';
    if(Core.over(S,me)){dm=.4;main=T('手牌滿了，丟一張')+mid(grid(P.hand,'toss'))}
    else if(f?.type==='aim'&&f.by===me){
      dm=.3;hits=[0,1,2].filter(i=>Core.canAim(S,i));const up=P.hand[sel[0]]===f.c?sel[0]:P.hand.indexOf(f.c);
      main=T(ASK[f.c])+mid(hand(me,1,up))+`<button type="button" class="b3 pill" ${a('cancel')}>算了</button>`;
      mk+=`<svg aria-hidden="true" width="390" height="844" viewBox="0 0 390 844" style="position:absolute;inset:0;overflow:visible">${hits.map(i=>{const n=(S.cups[i].by!==null)+(S.cups[i].m>1||S.cups[i].k?1:0)+(S.cups[i].b?.8:0);return `<g transform="translate(${X3[i]} ${362-n*36})"><path class="ar" d="M-13-14H13L0 4Z" fill="#ffd873" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/></g>`}).join('')}</svg>`;
    }
    else if(f?.type==='aim'){main=T(`${E(o)}要出「${CARD[f.c].n}」`,CARD[f.c].t(Core.level(S,o)),'m')+mid(hand(me,1))}
    else if(f?.type==='call'){
      if(f.by===me){dm=.4;cl=S.cups.map((c,i)=>({x:X3[i],op:c.gone?0:i===f.cup?1:.4,k:i===f.cup?.68:.54,y:i===f.cup?462:460,tip:c.gone?X3[i]:0}));mk=''}
      main=f.by===me?T('喊哪一面？')+mid(coins())+`<p class="wal" style="margin-bottom:8px">${[50,60,70,80][f.l-1]}% 成真</p>`:T(`${E(o)}在擲硬幣`)+mid(hand(me,1));
    }
    else if(f?.type==='peek')main=T(f.by===me?'看清楚了':`${E(o)}在點火`,'','m')+mid(hand(me,1));
    else if(sel[0]!==null&&P.hand[sel[0]]){
      const c=P.hand[sel[0]],w=Core.blocked(S,me,c),l=Core.level(S,me),base=CARD[c].t(1),now=CARD[c].t(l);
      dm=.45;main=`<div class="big1${c==='liver'?' sm':''}">${icon(c)}<div><b>${CARD[c].n}</b><p>${now===base||!now.startsWith(base)?now:`${base}<br><em>${now.slice(base.length).replace(/^，/,'')}</em>`}${c==='look'?'<br>只有你看得到':''}</p></div></div>`+mid('')+`<div class="stack">${w?`<p class="ps" style="margin:0 0 10px">${w}</p>`:b1('出牌','play',sel[0])}${b3('放回','unsel')}</div>`;foot='';
    }
    else if(P.skip&&my)main=T('還要出牌嗎？')+mid(hand(me))+`<div class="stack" style="margin:4px 24px">${b2('不出了','done').replace('class="b2"','class="b2 lo"')}</div>`;
    else if(P.skip)main=T('這輪你不用喝',note)+mid(hand(me,1));
    else if(my){const n=Core.left(P);hits=[0,1,2].filter(i=>Core.canPick(S,i));main=T(n>1?'選兩杯':P.cups.length?'再選一杯':O.cups.length||O.skip?'換你選一杯':'選一杯',tell+menu)+mid(hand(me))}
    else main=T(P.cups.length?`等${E(o)}選`:`${E(o)}先選`,note)+mid(hand(me,1));
  }else if(ph==='cheers'){
    const mine=P.cups,his=O.cups,xm=mine.length>1?[142,232]:[195],xh=his.length>1?[296,348]:[312];
    cl=S.cups.map((c,i)=>{const q=mine.indexOf(i),r=his.indexOf(i);return q>=0?{x:xm[q],y:462,k:.66,...(c.k==='water'?{col:BLUE,lv:92}:{})}:r>=0?{x:xh[r],y:430,k:.42,op:.8}:{x:X3[i],op:0}});
    mk=mine.map((i,q)=>chips(xm[q],known(S.cups[i]))).join('');
    if(his.length)mk+=lab(his.length>1?322:312,`${E(o)}的`,'s',338);
    main=mine.length?P.ready?T(`等${E(o)}舉杯`)+mid('')+`<div class="stack" style="margin-bottom:26px">${b2('等一下','ready')}</div>`:T(`你拿${sides(mine,me)}`,note,mine.length>1?'m':'')+mid('')+`<div class="stack" style="margin-bottom:26px">${b1('乾杯','ready')}</div>`
      :T('這輪你不用喝',note)+mid('');
  }else if(ph==='rule'){bar='';foot='';cl=none;main=ruleMain(me)}
  else if(ph==='reveal'){bar='';foot='';cl=none;main=resPanel(resInfo(me))}
  else if(ph==='over'){over();return}
  st.classList.remove('cut');night(ph==='rule');dim(dm);cups(cl);
  marks.innerHTML=mk+hits.map(i=>`<button type="button" class="hit" style="left:${X3[i]}px" ${a('cup',i)} aria-label="${side(i,me)}那杯"></button>`).join('');
  ui.innerHTML=bar+`<div id="panel">${main}${foot?`<div class="foot">${foot}</div>`:''}</div>`;
}
const coins=()=>`<div class="coins"><button type="button" class="coin w0" ${a('call',0)}>${DROP}水</button><button type="button" class="coin f1" ${a('call',1)}>${SHOT}${Core.amount(10*Core.mult(S))}</button></div>`;
function over(){
  sheet=null; // 正開著選單或「真的認輸？」時對方先認輸了，不要蓋住輸贏
  const lost=S.loser===2||S.loser===me,o=1-me,full=S.limit&&!S.gave,big=lost?full?'超標了':'認輸了':'你贏了'; // full：單人模式，醉酒度先到上限的輸
  st.classList.remove('cut');clearFx();night(lost);dim(lost?0:.5);cups(lost?[{x:0,op:0,tip:0},{x:X3[1],op:0,tip:170},{x:X3[2],op:0}]:[{x:150,k:.66},{x:240,k:.66},{x:312,op:0}]);marks.innerHTML=`<div class="bigt" style="top:${118+G.q*46}px;font-size:108px">${big}</div>`;
  ui.innerHTML=`<div id="panel">${T(lost?`${E(o)}贏了這局`:`${E(o)}${full?'超標了':'認輸了'}`,'','l')}<p class="ps">撐了 ${S.round} 輪，醉酒度 ${S.p[me].lvl}${S.limit?`，${E(o)} ${S.p[o].lvl}`:''}</p>${mid('')}<div class="stack">${b1('再來一局','again')}${b3('回首頁','home')}</div></div>`;
}

/* ---------- 結算 ---------- */
function resInfo(i){ // 只給數值：喝多少、醉酒度變成多少
  const L=S.last,p=L.p[i];
  return {i,n:p.n,col:p.n<0?BLUE:PINK,hi:p.n<0?'#8cc3dd':'#fbd9e0',got:p.cups.map(c=>L.cups[c].b).filter(Boolean),big:Core.amount(p.n),head:`醉酒度 ${p.to}${S.limit?`/${S.limit}`:''}`,tip:p.skip,sum:p.cups.reduce((t,c)=>t+L.cups[c].v,0)};
}
const gotRow=r=>r.got.length?`<div class="got" aria-label="拿到的牌">${r.got.map(b=>tag(b)).join('')}</div>`:'';
const resPanel=(r,btn)=>T(r.head)+mid(gotRow(r))+`<div class="stack">${btn??b1(r.n?'喝完了':'下一輪','next')}${b3('認輸','ask')}</div>`;
async function result(){
  const r=resInfo(me),o=resInfo(1-me);shownRes=S.last.round;
  if(bot||r.n>o.n||r.n===o.n&&me===0)voice(drunk(r.n),r.n?1.5:.4,.85); // 喝比較多的那支手機說
  clearFx();marks.innerHTML='';cups(none,1);dim(0);night(false);st.classList.remove('cut');
  if(r.n){
    const L0=lvOf(r.n)-84,col=`--wp:${r.col};--wh:${r.hi}`;
    ui.innerHTML=`<div id="panel">${resPanel(r,'<div id="btnslot" data-a="next" style="display:grid"></div>')}</div>`;
    const l=put('drink',{who:`${E(me)}喝`,amt:r.big,fs:fsize(r.big,180,348)},`--l0:${L0};${col}`),b=put('drinkb',{},'position:relative;display:grid',$('#btnslot'));
    go([l,b],650,1.1);sfx.gulp(1);buzz([0,900,30]);await wait(2950);sfx.tap();
  }else{
    fx.innerHTML=`<div style="left:calc(0px - var(--ex));right:calc(0px - var(--ex));top:-60px;height:490px;background:${INK};opacity:.66"></div><svg aria-hidden="true" width="390" height="844" viewBox="0 0 390 844">${r.tip?tipped(170,.6,'r'):at(195,glass('r',114),460,.6)}</svg><div class="bigt" style="top:20px;font-size:23px;color:#dcc99e">${E(me)}</div><div class="bigt" style="top:100px;font-size:112px;line-height:1.5">${r.big}</div>`;
    ui.innerHTML=`<div id="panel">${resPanel(r)}</div>`;sfx.tap();await wait(2400);
  }
  nextRound();
}
// 演完就進下一輪。兩支手機誰先演完誰先送，另一邊把自己的演完再跟上
function nextRound(){if(M?.phase==='reveal'&&M.round===S.last.round)act(me??0,'next',M.round)}
async function clink(){
  const A=resInfo(me),B=resInfo(1-me),lv=r=>lvOf(r.sum),txt=r=>Core.amount(r.sum);
  if(me!==1)voice('clink',.1);
  marks.innerHTML='';clearFx();const long=Math.max(width(txt(A)),width(txt(B)))>2.6;
  ui.innerHTML=`<div id="panel"><div class="am${long?' t':''}">${[A,B].map(r=>`<div><b>${txt(r)}</b><span>${E(r.i)}</span></div>`).join('')}</div></div>`;
  const l=put('clink',{},`--a:${lv(A)-40}px;--b:${lv(B)-40}px;--ca:${PINK};--cb:${PINK}`);cups(none,1);dim(0);
  const R=1.6,F=150,t=ms=>(ms-F)/R;go([l],F,R);sfx.glass(t(1440)/1000);
  setTimeout(()=>buzz(35),t(1440));setTimeout(()=>{if(!l.isConnected)return;if(A.sum<0)l.style.setProperty('--ca',BLUE);if(B.sum<0)l.style.setProperty('--cb',BLUE)},t(3050));
  setTimeout(()=>$('.am')?.classList.add('on'),t(3300));await wait(t(4350));
}

/* ---------- 出牌的動畫 ---------- */
// [開始, 結束, 速度]
const CUT={look:[300,4000,1.45],both:[250,3500,1.35],ice:[250,3700,1.4],spill:[250,3500,1.3],flip:[250,4000,1.25],wash:[60,2500,1],liver:[300,4300,1.45],dbl:[250,4200,1.5],bell:[300,5500,1.75],kiss:[300,4500,1.5]};
const SECRET=['look','dbl','flip'];
const FIRE=[['#f59a33','#f59a33','#fff2c4','#ffb050'],['#f59a33','#f59a33','#fff2c4','#ffb050'],['#f0a35a','#5b8fd8','#fdeed6','#d9a58c'],['#86c0f0','#3d7ddb','#dff0ff','#6fb0ee'],['#3f78f5','#1f3fc8','#a9d0ff','#3f78f5']];
const heat=v=>v>=10?4:v>=5?3:v>=3?2:1;
const gp=(c,b)=>`<div class="gp"><i>${icon(c)}</i><b>${b}</b></div>`;
const spots=n=>n<1?[]:n===1?[1]:n===2?[0,2]:[0,1,2]; // 洗手牌：畫面上最多三張，一兩張時排在哪
async function cut(ev,prev){
  const c=ev.c,own=me===null||ev.s===me,o=1-ev.s,l=ev.l||1;
  const title=()=>me===null?bands(CARD[c].n):ui.innerHTML=`<div id="panel">${gp(c,CARD[c].n)}</div>`;
  if(me===null)hotScene(1);
  if(ev.slip){await card(c,ev.s,1);return}
  if(me!==null&&!own)await card(c,ev.s);
  // 點火、加倍、擲硬幣動了哪一杯是祕密：對方和同一支手機都只看到出了什麼牌
  if(SECRET.includes(c)&&(me===null||!own)){if(me===null)await card(c,ev.s);return}
  clearFx();marks.innerHTML='';dim(.28);night(false);
  const [f,t,R]=CUT[c],ms=(t-f)/R,sec=x=>Math.max(0,(x-f)/R/1000);
  if(c==='look'){
    const list=ev.w,mine=me!==null&&own;st.classList.remove('cut');
    cups(prev.cups.map((k,i)=>({x:X3[i],op:k.gone?0:k.by===null?1:.42,tip:k.gone?X3[i]:0})),1);
    title();
    for(const i of list){
      const k=S.cups[i],w=mine&&k.k==='water',v=mine?Core.val(S,k):1,col=FIRE[mine?heat(v):1],txt=mine?deg(k.k,k.m):'';
      cp[i].style.transition='none';cp[i].style.opacity=0;const d=X3[i]-195,y=put('look',{dx:d,label:mine?`<div style="grid-area:1/1;padding:2px 12px 5px;background:${BONE};color:#2a160c;font-size:26px;line-height:1.3;position:relative">${txt}${k.b?`<div style="position:absolute;left:50%;top:100%;translate:-50% 5px">${tag(k.b)}</div>`:''}</div>`:''},`--ft:${col[0]};--fb:${col[1]};--fc:${col[2]};--fh:${col[3]}`);
      if(w){const s=document.createElement('style');s.textContent='.look-t[style*="look-lit"],.look-t[style*="look-glow"]{display:none}';y.append(s)}
      const r2=R*(list.length>1?1.35:1);go([y],f,r2);sfx.snap(sec(700));if(!w)sfx.burn(sec(1250),.9);await wait((t-f)/r2);cp[i].style.opacity=1;void cp[i].getBoundingClientRect();y.remove();cp[i].style.transition='';
    }
    if(own&&me!==null)act(me,'peeked');return;
  }
  st.classList.add('cut');let v={},from=f,vars='',end=ms;
  if(c==='flip'){v.ten=Core.amount(10*Core.mult(S));if(ev.o!=='water')from+=4500;title();sfx.coin(sec(500));sfx.coin(sec(1700));sfx.land(sec(3000))}
  else if(c==='wash'){
    const was=own&&me!==null?prev.p[me].hand.filter((x,i)=>i!==prev.p[me].hand.indexOf('wash')):[],now=own&&me!==null?S.p[me].hand:[];
    for(let i=0;i<3;i++){v['o'+i]=v['n'+i]=BACK}spots(was.length).forEach((p,i)=>v['o'+p]=ICON[was[i]]);spots(now.length).forEach((p,i)=>v['n'+p]=ICON[now[i]]);
    title();sfx.snap(.17);sfx.burn(.25,.8);for(const i of[0,1,2])sfx.land(1.15+i*.12);
  }
  else if(c==='liver'){v.label=`天使喝 ${l}`;title();sfx.pour(sec(1900),.7);tone(880,sec(700),1.2,'sine',.06);tone(1318,sec(850),1.2,'sine',.05)}
  else if(c==='dbl'){v.label=`× ${ev.m||2}`;title();sfx.glass(sec(2700),.6)}
  else if(c==='bell'){
    v.label=ev.o==='ok'?`${esc(Core.name(S,o))}喝兩杯`:'沒催成';if(ev.o!=='ok')end=(3000-f)/R;
    title();for(let i=0;i<(ev.o==='ok'?5:3);i++)tone(1320,sec(900+i*750),.7,'sine',.09);
  }
  else if(c==='kiss'){v={a:own&&me!==null?'你的':esc(Core.name(S,ev.s)),b:me===1-ev.s?'你的':esc(Core.name(S,o))};title();sfx.pour(sec(2100),.8)}
  else if(c==='spill'){title();sfx.glass(sec(1450),.6);noise(sec(1750),.4,.2,1800,1);buzz([0,Math.round((1700-f)/R),30])}
  else if(c==='ice'){title();sfx.glass(sec(1950),.4);tone(2300,sec(1980),.2,'sine',.08)}
  else{title();sfx.glass(sec(1100),.4)}
  const y=put(c,v,vars);
  if(c==='dbl'){ // 翻幾倍就變出幾杯，從中間往兩邊排開
    const g=y.querySelector('[data-cup]'),n=ev.m||2,gap=[0,0,72,64,57,51][Math.min(5,n)];
    for(let i=0;i<n;i++){const e=i?g.cloneNode(true):g;e.style.setProperty('--dx',`${(i-(n-1)/2)*gap}px`);if(i)g.parentNode.insertBefore(e,g.nextSibling)}
  }
  if(c==='wash'){const a=spots(prev.p[ev.s].hand.length-1),b=spots(S.p[ev.s].hand.length),k=[...y.children].slice(1),g=k[6].children;for(let i=0;i<3;i++){if(!a.includes(i))for(const e of[k[i*2],g[i+1],g[i+4]])e.style.visibility='hidden';if(!b.includes(i))k[i*2+1].style.visibility='hidden'}}
  go([y],from,R);await wait(end);
  if(c==='bell'&&ev.o!=='ok'){y.style.transition='opacity .25s';y.style.opacity=0;sfx.slam();await pause(260);fx.innerHTML=`<div style="left:0;right:0;top:300px;display:flex;justify-content:center"><div class="chip" style="font-size:30px;padding:6px 18px 9px">沒催成</div></div>`;await wait(900)}
}
// 對手出牌：牌先掉在吧台上，再演效果；手滑的話牌直接滑掉
async function card(c,s,slip){
  clearFx();marks.innerHTML='';st.classList.add('cut');dim(.5);
  fx.innerHTML=`<svg aria-hidden="true" width="390" height="844" viewBox="0 0 390 844"><ellipse cx="195" cy="453" rx="88" ry="9" fill="#0a0504" opacity=".55"/></svg><div class="oc${c==='liver'?' sm':''}">${icon(c)}<span>${CARD[c].n}</span></div>`;
  const t=slip?'手滑了，沒發動':CARD[c].t(Core.level(S,s));
  if(me===null)bands(slip?'手滑':CARD[c].n,i=>slip?`${i===s?'你':esc(Core.name(S,s))}的「${CARD[c].n}」沒發動`:t);
  else ui.innerHTML=`<div id="panel">${T(slip?s===me?'手滑了！':`${E(s)}手滑了！`:`${E(s)}出了「${CARD[c].n}」`,slip?`「${CARD[c].n}」沒發動，牌也沒了`:t,'m')}</div>`;
  sfx.land(.4);setTimeout(()=>buzz(20),400);await wait(slip?900:1250);
  if(slip){$('.oc')?.classList.add('fall');tone(700,0,.5,'sine',.1,160);await wait(1000)}
}

/* ---------- 詭計 ---------- */
const costBtn=(s,t)=>{const c=Core.swapCost(S,s);return S.p[s].coins>=c?b2(`${t}${COIN(20)}${c}`,'swap'):b2(`${t}${COIN(20)}${c}，硬幣不夠`,'no',0,1)};
const DOTS='<div class="dots" aria-hidden="true"><i></i><i></i><i></i></div>';
function ruleMain(s){
  const o=1-s,one=S.offer.length===1?`<p class="ps b">${SC['r-'+S.offer[0]].t}</p>`:'';
  return S.turn===s?one+mid('')+`<div style="margin-bottom:12px">${wallet(s)}</div><div class="stack g">${b1('接受','accept')}${costBtn(s,S.offer.length>1?'整組換掉':'換掉')}</div>`
    :one+mid(`${T(`${E(o)}比較醉，由他決定`,'','l')}${DOTS}`);
}
function words(l,c=''){
  const n=l.length,[f,d,g]=n<2?[150,0,0]:n<3?[92,20,24]:[72,18,16],h=n*(f*1.14+(d?d*1.45+4:0))+g*(n-1),y=Math.max(4-G.Y+G.T,(n<3?282:258)-h/2);
  return `<div class="wd ${c}" style="top:${y}px;gap:${g}px">${l.map(r=>`<div><b style="font-size:${Math.min(f,Math.floor(372/[...RULE[r].n].length))}px">${RULE[r].n}</b>${d?`<span style="font-size:${d}px">${RULE[r].t}</span>`:''}</div>`).join('')}</div>`;
}
const listFx=c=>{clearFx();fx.innerHTML=words(S.offer,c)};
async function trick(ev,prev){
  const l=S.offer,n=l.length,sw=ev.k==='swap',hot=me===null;
  marks.innerHTML='';cups(none,1);st.classList.add('cut');dim(0);
  if(hot){hotScene(1);bands('詭計')}else ui.innerHTML='';
  if(sw&&!hot){ // 付錢：硬幣飛上去，舊的一整組掉下來
    const old=prev.offer,c=Core.swapCost(prev,S.turn);clearFx();fx.innerHTML=words(old,'out');night(true,1);
    const k=Math.min(6,c),from=[195,Math.min(844,G.H-G.Y)-60];
    for(let i=0;i<k;i++){const e=document.createElement('div');e.className='pc';e.innerHTML=COIN(18);fx.append(e);const y=[340,240,120][i%Math.max(1,old.length)]??240,x=120+(i*67)%170;
      e.animate([{transform:`translate(${from[0]}px,${from[1]}px)`,opacity:1,easing:'cubic-bezier(.2,.5,.5,1)'},{transform:`translate(${x}px,${y}px) scale(2)`,opacity:1,offset:.8},{transform:`translate(${x}px,${y-16}px) scale(2.6)`,opacity:0}],{duration:420,delay:i*50,fill:'both'})}
    sfx.coin(0,Math.min(4,k));sfx.land(.42);await wait(1100);
  }
  const e=put('e'+n);if(sw){const q=e.querySelector(`.e${n}-lit`);if(q)q.style.display='none'}
  clearOld(e);night(true,1);go([e],0,1);for(let i=0;i<n;i++)sfx.land(.44+i*.1);sfx.snap(1.2);sfx.burn(1.27,.75);if(near(S.turn))voice('trick',1.3,.6);
  await wait(1860);setTimeout(()=>e.remove(),360);
  for(let i=0;i<n;i++){
    const r=l[i],y=put('r-'+r);if(i)clearOld(y);const last=n===1&&!hot;
    if(hot)bands(RULE[r].n,()=>RULE[r].t);else ui.innerHTML=`<div id="panel"><p class="ps b up1" style="animation-delay:.25s">${SC['r-'+r].t}</p></div>`;
    go([y],1870,last?1:1.15,last?8160:0);sfx.slam(.07);setTimeout(shake,80);await wait(last?1000:n===1?2300:1950);
  }
  if(n>1&&!hot){const b=put('boom');listFx('go');fx.prepend(b);go([b],1900,1);sfx.slam(.12);setTimeout(shake,110);ui.innerHTML='';await wait(520);b.remove()}
}
const clearOld=keep=>[...fx.children].forEach(c=>c!==keep&&c.remove());

/* ---------- 洗亂 ---------- */
async function deal(blind){
  clearFx();marks.innerHTML='';dim(0);night(false);st.classList.add('cut');
  if(near(S.turn))voice('deal',.2,.4,1);
  if(me===null){await hotDeal(blind);return}
  ui.innerHTML=`<div id="bar"><span class="menu">${MENU}</span>${who(1-me,0,1)}</div><div id="panel">${T(blind?'這輪不告訴你有什麼':'看清楚，要洗亂了')}${mid(hand(me,1))}<div class="foot">${who(me,0)}</div></div>`;
  const m=blind?[]:S.menu,y=put('deal',Object.fromEntries([0,1,2].map(i=>['l'+i,m[i]?label(m[i]):'？'])),[0,1,2].map(i=>`--v${i}:${m[i]?full(m[i]).lv-40:0}px;--c${i}:${m[i]?full(m[i]).col:PINK}`).join(';'));
  cups([0,1,2].map(i=>({x:X3[i]})),1);go([y],1050,1.05);if(!blind)sfx.pour(.6,.4);for(const t of[1.3,1.5,1.72])sfx.glass(t,.25);await wait(2050);
}

/* ---------- 同一支手機 ---------- */
const HOTSVG=(h,id)=>`<svg id="${id}" viewBox="0 0 390 844"${id==='wood'?' preserveAspectRatio="none"':''} aria-hidden="true">${h}</svg>`;
const topc=(i,x,y,k=.5,o=1,col=PINK,full=1)=>`<g class="tc" data-i="${i}" style="transform:translate(${x}px,${y}px) scale(${k});opacity:${o}"><circle cx="5" cy="7" r="50" fill="${INK}" opacity=".45"/><circle r="50" fill="${BONE}"/><circle r="44" fill="#2a1710"/><circle r="${full?41:30}" fill="${full?col:'#3a2418'}"/>${full?`<path d="M-41 0A41 41 0 0 1 41 0A44 34 0 0 0-41 0Z" fill="${INK}" opacity=".25"/><path d="M-27 18A32 32 0 0 0-2 32" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none" opacity=".8"/>`:''}</g>`;
const RING=(x,y=422,r=34)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#ffd873" stroke-width="3" stroke-dasharray="7 6"/>`;
const HMENU=`<button type="button" class="menu" style="left:0;top:78px" aria-label="選單" ${a('menu')}>${MENU.replaceAll(TAN,BONE)}</button>`;
const both=f=>`<section class="half top" data-s="1">${f(1)}</section><section class="half" data-s="0">${f(0)}</section>`;
const tl=(x,t,c='',y=[352,460])=>`<div class="tl u ${c}" style="left:${x}px;top:${y[0]-322}px">${t}</div><div class="tl ${c}" style="left:${x}px;top:${y[1]-322}px">${t}</div>`;
// 演效果時，把吧台正面那一段放在中間，上下兩條字各朝一邊
function hotScene(on){
  st.classList.add('hot');const s=$('#scene');
  if(on!==undefined)s.style.display=on?'':'none';s.style.transform=`translateY(${(G.H-500)/2}px)`;
}
const bands=(t,f)=>{ui.innerHTML=[1,0].map(i=>`<div class="band${i?' top':''}"><b>${t}</b>${f?`<p>${f(i)}</p>`:''}</div>`).join('')};
function hotView(svg,mark,f){ui.innerHTML=HOTSVG(Scenes.wood,'wood')+HOTSVG(svg,'tcups')+both(f)+`<div id="mid">${mark}</div>`}
const row2=(...b)=>`<div class="row2">${b.join('')}</div>`;
function hot(){
  hotScene(0);clearFx();st.classList.remove('cut','night');
  const f=S.flow,ph=S.phase;let svg='',mk='',hits=[];
  if(ph==='over'){hotOver();return}
  if(ph==='rule'){hotRule('');return}
  if(ph==='reveal'){hotSum();return}
  if(ph==='kind'){svg=S.menu.map((q,i)=>topc(i,X3[i],422,.5,1,full(q).col)).join('');mk=S.menu.map((q,i)=>tl(X3[i],hotLabel(q),'',[334,451])).join('')}
  else if(ph==='cheers'){
    const x={},c0=S.p[0].cups,c1=S.p[1].cups;(c0.length>1?[232,312]:[272]).forEach((v,i)=>c0[i]!==undefined&&(x[c0[i]]=v));(c1.length>1?[78,158]:[118]).forEach((v,i)=>c1[i]!==undefined&&(x[c1[i]]=v));
    svg=S.cups.map((c,i)=>x[i]===undefined?'':topc(i,x[i],422,.6)+(S.p[c.by].ready?RING(x[i],422,40):'')).join('');
    mk=(c1.length?`<div class="tl u s" style="left:${c1.length>1?118:118}px;top:30px">你的</div>`:'')+(c0.length?`<div class="tl s" style="left:272px;top:144px">你的</div>`:'');
  }else{
    svg=S.cups.map((c,i)=>c.gone?topc(i,X3[i],422,.5,.55,PINK,0):topc(i,X3[i],c.by===null?422:c.by?386:458)).join('');
    // 每邊只標自己動過的手腳；點火看到的不標，要按住才看得到
    const own=(s,i)=>{const q=S.p[s].mem[i];return !q||S.cups[i].gone?'':q.k&&!q.l?deg(q.k,q.m):q.m>1?`×${q.m}`:''};
    mk=S.cups.map((c,i)=>`<div class="tl s" style="left:${X3[i]}px;top:${c.by===0?170:146}px">${own(0,i)}</div><div class="tl u s" style="left:${X3[i]}px;top:${c.by===1?4:28}px">${own(1,i)}</div>`).join('');
    if(!Core.over(S,S.turn))hits=[0,1,2].filter(i=>f?Core.canAim(S,i):Core.canPick(S,i));
    if(f?.type==='aim')svg+=hits.map(i=>RING(X3[i],S.cups[i].by===null?422:S.cups[i].by?386:458)).join('');
  }
  hotView(svg,mk+HMENU+hits.map(i=>`<button type="button" class="hit" style="left:${X3[i]}px" ${a('cup',i)} aria-label="${CUPN[i]}那杯"></button>`).join(''),hotHalf);
}
const CUPN=SIDE;
function hotHalf(s){
  const o=1-s,P=S.p[s],O=S.p[o],f=S.flow,my=S.turn===s,ph=S.phase,note=noteFor(s),foot=on=>who(s,on);
  if(ph==='kind'){const c=Core.wineCost(S,s);return my?T('這輪喝這三種？')+mid(row2(b1('就喝這組','pour'),b2(`換一組${COIN()}${c}`,'reroll',0,P.coins<c)))+foot(1):T(`${E(o)}在選酒`)+mid(hand(s,1))+foot(0)}
  if(ph==='cheers')return !P.cups.length?T('這輪你不用喝',note)+mid('')+foot(0):P.ready?T(`等${E(o)}舉杯`)+mid(row2(b2('等一下','ready').replace('class="b2"','class="b2" style="flex:1"')))+foot(0):T(`你拿${sides(P.cups,s)}`,note)+mid(row2(b1('乾杯','ready')))+foot(1);
  if(Core.over(S,s))return T('手牌滿了，丟一張')+mid(grid(P.hand,'toss'))+foot(1);
  const mine=f&&f.by===s;
  if(f?.type==='aim')return mine?T(ASK[f.c])+mid(row2(b2('算了','cancel').replace('class="b2"','class="b2" style="flex:1"')))+foot(1):T(`${E(o)}要出「${CARD[f.c].n}」`,CARD[f.c].t(Core.level(S,o)))+mid(hand(s,1))+foot(0);
  if(f?.type==='call')return mine?T('喊哪一面？')+mid(coins()+`<p class="wal" style="margin-top:8px">${[50,60,70,80][f.l-1]}% 成真</p>`)+foot(1):T(`${E(o)}在擲硬幣`)+mid(hand(s,1))+foot(0);
  if(f?.type==='peek')return mine?T(`照${sides(f.list,s)}`)+mid(`<button type="button" class="hold${f.list.length>1?' two':''}">${icon('look','width="44" height="44"')}按住看</button>`)+(f.seen?`<button type="button" class="b3 pill" style="min-height:40px" ${a('peeked')}>看完了</button>`:'')+foot(1):T(`${E(o)}在點火`)+mid(hand(s,1))+foot(0);
  if(sel[s]!==null&&P.hand[sel[s]]){const c=P.hand[sel[s]],w=Core.blocked(S,s,c);return `<div class="big1">${icon(c)}<div><b>${CARD[c].n}</b><p>${CARD[c].t(Core.level(S,s)).replace('，','，<br>')}</p></div></div>`+mid(w?`<p class="ps" style="margin-bottom:8px">${w}</p>${row2(b2('放回','unsel').replace('class="b2"','class="b2" style="flex:1"'))}`:row2(b1('出牌','play',sel[s]),b2('放回','unsel')))+foot(my)}
  if(P.skip&&my)return T('還要出牌嗎？')+mid(hand(s))+`<div class="stack" style="margin:4px 24px">${b2('不出了','done').replace('class="b2"','class="b2 lo"')}</div>`+foot(1);
  if(P.skip)return T('這輪你不用喝',note)+mid(hand(s,1))+foot(0);
  const menu=nums(),rs=S.rules.length?`<button type="button" class="b4" style="min-height:26px;font-size:16px;padding:0" ${a('tricks')}>${S.rules.map(r=>RULE[r].n).join('・')}</button>`:'';
  if(my){const n=Core.left(P);return T(n>1?'選兩杯':P.cups.length?'再選一杯':O.cups.length||O.skip?'換你選一杯':'選一杯',note||menu)+`<div style="text-align:center">${rs}</div>`+mid(hand(s))+foot(1)}
  return T(P.cups.length?`等${E(o)}選`:`${E(o)}先選`,note)+mid(hand(s,1))+foot(0);
}
async function hotDeal(blind){
  hotScene(0);
  hotView(X3.map((x,i)=>topc(i,x,422,.5,1,blind?PINK:full(S.menu[i]).col)).join(''),`<div id="hl">${X3.map((x,i)=>blind?tl(x,'？'):tl(x,hotLabel(S.menu[i]),'',[334,451])).join('')}</div>`,s=>T(blind?'這輪不告訴你有什麼':'看清楚，要洗亂了')+mid(hand(s,1))+who(s,0));
  await wait(blind?300:650);$('#hl')?.animate([{opacity:1},{opacity:0}],{duration:220,fill:'both'});
  const g=[...document.querySelectorAll('#tcups .tc')],k=(x,y)=>`translate(${x}px,${y}px) scale(.5)`,EZ='cubic-bezier(.45,0,.2,1)';
  g.forEach(e=>e.querySelectorAll('circle')[3].setAttribute('fill',PINK));
  const P=[[78,195,195,223,167,195,195,78],[195,195,195,165,223,195,195,195],[312,195,195,199,191,195,195,312]],Yv=[[422,422,422,406,436,422,422,422],[422,422,422,434,408,422,422,422],[422,422,422,448,398,422,422,422]];
  g.forEach((e,i)=>e.animate(P[i].map((x,j)=>({transform:k(x,Yv[i][j]),offset:[0,.24,.34,.47,.6,.72,.8,1][j],easing:EZ})),{duration:1350,fill:'both'}));for(const t of[.35,.6,.85])sfx.glass(t,.25);
  await wait(1400);
}
async function hotClink(){
  const R=.86,X=195;voice('clink');
  hotView(`<g class="tc" id="u1">${topc(0,0,0,R)}</g><g class="tc" id="u2">${topc(1,0,0,R)}</g><g id="sp" transform="translate(195 422)" opacity="0"><path d="M-46-10L-76-18M-46 10L-76 18M46-10L76-18M46 10L76 18M-50 0H-88M50 0H88" stroke="#fff2c4" stroke-width="5" stroke-linecap="round"/><g fill="#fff2c4"><circle cx="-92" cy="-14" r="5"/><circle cx="-70" cy="26" r="7"/><circle cx="90" cy="16" r="6"/><circle cx="72" cy="-28" r="7"/><circle cx="104" cy="-6" r="4"/></g></g>`,'',()=>mid(''));
  const go2=(e,d)=>e.animate([{transform:`translate(${X}px,${422+d*240}px)`,easing:'cubic-bezier(.6,0,.9,.6)'},{transform:`translate(${X}px,${422+d*40}px)`,offset:.55,easing:'cubic-bezier(.1,.8,.3,1)'},{transform:`translate(${X}px,${422+d*44}px)`}],{duration:850,fill:'both'});
  go2($('#u1'),-1);go2($('#u2'),1);$('#sp').animate([{opacity:0,transform:'translate(195px,422px) scale(.2)',offset:0},{opacity:0,transform:'translate(195px,422px) scale(.3)',offset:.54},{opacity:1,transform:'translate(195px,422px) scale(.4)',offset:.55,easing:'cubic-bezier(.1,.8,.3,1)'},{opacity:1,transform:'translate(195px,422px)',offset:.8},{opacity:0,transform:'translate(195px,422px) scale(1.1)'}],{duration:850,fill:'both'});
  sfx.glass(.46);setTimeout(()=>buzz(35),460);await wait(1050);
}
function hotSum(run){
  const R=[resInfo(0),resInfo(1)];
  hotView([1,0].map((i,j)=>topc(i,j?272:118,422,.6,1,R[i].col,R[i].n)).join(''),'',s=>{const r=R[s];return `<p class="ps" style="margin-top:0">${E(s)}${r.n?'喝':''}</p><div class="huge${width(r.big)>2.5?' t':''}${run&&r.n?' go':''}" style="--wp:${r.col}">${r.n?`<span>${r.big}</span>`:r.big}</div><p class="ps" style="margin-top:0;display:flex;justify-content:center;align-items:center;gap:9px">${r.head}${r.got.map(b=>tag(b,r.got.length>1)).join('')}</p>`+mid('')+row2(b1(r.n?'喝完了':'下一輪','next'),b2('認輸','ask').replace('b2"','b2" style="flex:0 0 92px"'))});
}
function hotRule(c){
  const n=S.offer.length;
  hotView([0,1,2].map(i=>topc(i,X3[i],422,.5,.45)).join(''),HMENU,s=>`<div class="wd2 n${n} ${c}">${S.offer.map((r,i)=>`<div style="animation-delay:${i*.09}s"><b style="font-size:${Math.min(n>2?29:46,Math.floor((n>2?116:n>1?176:350)/[...RULE[r].n].length))}px">${RULE[r].n}</b><span>${RULE[r].t}</span></div>`).join('')}</div>`+(S.turn===s?mid(row2(b1('接受','accept'),(k=>S.p[s].coins>=k?b2(`${n>1?'整組換掉':'換掉'}${COIN()}${k}`,'swap'):b2(`要 ${COIN()}${k}，不夠`,'no',0,1))(Core.swapCost(S,s)))):mid(T(`${E(1-s)}比較醉，由他決定`,'').replace('class="pt','style="font-size:23px" class="pt')))+who(s,S.turn===s));
}
function hotOver(){
  sheet=null;
  hotView(`<path d="M150 424Q178 396 226 404T312 392Q344 404 330 430T260 452Q206 462 178 448T150 424Z" fill="${PINK}"/><path d="M196 420Q236 410 288 412" stroke="#fbd9e0" stroke-width="5" stroke-linecap="round" fill="none"/><g transform="translate(104 424) rotate(8)"><ellipse cx="6" cy="10" rx="50" ry="24" fill="${INK}" opacity=".4"/><g transform="rotate(90) scale(.62) translate(-50 -84)">${glass('he',114,PINK,2)}</g></g>`,'',s=>{const lost=S.loser===2||S.loser===s,n=S.p[s].lvl;return `<div class="huge t" style="font-size:72px">${lost?'認輸了':'你贏了'}</div><p class="ps" style="margin-top:0">${lost?`撐了 ${S.round} 輪，醉酒度 ${n}`:`${E(1-s)}認輸了，你的醉酒度 ${n}`}</p>`+mid('')+row2(b1('再來一局','again'),b2('回首頁','home').replace('b2"','b2" style="flex:0 0 112px"'))});
}

/* ---------- 一件一件演 ---------- */
async function present(ev,prev){
  cue=ev.n; // 正在演哪一件事
  sel=[null,null];
  if(ev.k==='begin'){clearFx();shownRes=0;if(me!==1)voice('start',.3)}
  if(ev.k==='card'){if(!ev.slip&&near(['bell','kiss'].includes(ev.c)?1-ev.s:ev.s))voice(ev.c,.35);await cut(ev,prev)}
  else if(ev.k==='reroll'){sfx.coin(0,2);if(near(ev.s))voice('reroll',.1,.7)}
  else if(ev.k==='over'){sfx.end();const w=me!==null&&S.loser===1-me;voice(w?'win':'lose',w&&!bot?4:.9)} // 先說輸的，再說贏的
  else if(ev.k!=='swap')sfx.tap();
  if(S.last&&S.last.round>shownRes&&(ev.rv||prev&&S.last.round>(prev.last?.round||0))){ // 揭曉
    if(me===null){shownRes=S.last.round;hotScene(0);st.classList.remove('cut');if(S.last.p.every(p=>p.cups.length))await hotClink();hotSum(1);sfx.gulp(.6);voice(drunk(Math.max(S.res[0].n,S.res[1].n)),.7,.85);await wait(4200);nextRound()}
    else{if(S.last.p.every(p=>p.cups.length))await clink();await result()}
  }
  if(S.phase==='rule'&&(ev.ru||!prev||prev.phase!=='rule')){await trick(ev,prev);if(me===null){render();hotRule('go')}}
  if(ev.dl)await deal(Core.has(S,'blind')&&S.phase==='pick');
}
async function pump(){
  if(busy)return;busy=true;
  while(Q.length){
    const {s,ev}=Q.shift(),prev=S;S=s;
    // 落後太多就直接跳到最新的，不要一直追
    if(Q.length>4)continue;
    try{await present(ev,prev)}catch(e){console.error(e)}
    skip=null;if(!S)break;if(!Q.length||!['reveal'].includes(S.phase))render();
  }
  busy=false;lost();save();myTurn();botTurn();
}
// 單人模式：畫面演完，酒保想一下再動。你在看說明的時候他會等
let botT=0,botK=null;
function botTurn(){
  if(!bot||!M||busy||Q.length)return;
  const a=Bot.next(Core.view(M,1),bot),key=a&&[M.round,a.k,a.x].join();
  if(key&&key===botK)return; // 已經在想同一件事，不要重新倒數
  clearTimeout(botT);botK=key;if(!a)return;
  const go=()=>{if(sheet&&bot&&M){botT=setTimeout(go,300);return}botK=null;if(!bot||!M||busy||Q.length)return;const ev=step(1,a.k,a.x);if(ev)show(eyes(0),ev)};
  botT=setTimeout(go,a.wait);
}
function show(s,ev){Q.push({s,ev});pump()}
/** 規則算一步，並記下「剛剛發生什麼」，兩支手機各自照著演 */
function step(s,k,x){
  const b=M.phase,f=M.flow,r=M.round,h=M.p[s].hand,l=Core.level(M,s),c=k==='play'&&h[x]&&!CARD[h[x]].aim?h[x]:k==='cup'&&f?.type==='aim'?f.c:k==='call'?'flip':null,m0=k==='cup'?M.cups[x]?.m:0;
  if(!Core.act(M,s,k,x))return null;
  const ev={n:++evN,s,x:f?.type==='aim'?0:x??0,k:'tap'};
  if(c&&!(c==='flip'&&k==='cup'&&M.flow?.type==='call')){
    Object.assign(ev,{k:'card',c,l,slip:M.note?.me==='手滑，沒發動'?1:0});
    if(c==='look')ev.w=M.flow?.list||[x];if(c==='flip')ev.o=M.cups[f.cup??x].k; // 手滑的時候還沒喊，只有 x
   if(c==='dbl')ev.m=Math.round(M.cups[x].m/m0)||2;if(c==='bell')ev.o=M.extra===1-s?'ok':'no';
  }else if(k==='reroll'||k==='swap')ev.k=k;
  if(M.phase==='reveal'&&b!=='reveal')ev.rv=1;
  if(M.phase==='rule'&&(b!=='rule'||k==='swap'))ev.ru=1;
  if(k==='pour'||M.round!==r&&M.phase==='pick')ev.dl=1;
  if(M.phase==='over')ev.k='over';
  save();return ev; // 先存檔再演，演到一半關掉也接得回來
}
const eyes=s=>me===null?clone(M):Core.view(M,s);
// 傳給對面的那支手機：我動了哪一杯、結果是什麼，動畫資料裡也不能留
const push=ev=>{const {w,o,m,...e}=ev;Net.push(Core.view(M,1),ev.s===0&&SECRET.includes(ev.c)?e:ev)};
function act(s,k,x){
  if(!M)return false;
  if(me===1)return Net.send(k,x);
  const ev=step(s,k,x);if(!ev)return false;
  show(eyes(0),ev);if(me===0)push(ev);return true;
}
function begin(){botK=null;clearTimeout(botT);if(bot)bot=Bot.fresh();M=Core.start({names:conf.names,limit:bot?Bot.LIMIT:0});awake();Q=[];if(skip)skip();const ev={n:++evN,s:0,x:0,k:'begin',dl:M.phase==='pick'?1:0};show(eyes(0),ev);if(me===0)Net.push(Core.view(M,1),ev)}
function awake(){try{navigator.wakeLock?.request('screen').catch(()=>{})}catch{}}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&M)awake()});
function home(){if(!bot&&(me!==null||Net.role||Net.want))Net.leave();me=bot=botK=null;clearTimeout(botT);M=S=null;Q=[];sheet=null;page='home';saved=null;hush();turnKey='';clearTimeout(idleT);if(skip)skip();lobbyKey='';save();render();lost()}
function save(){try{localStorage.setItem(KEY,JSON.stringify({conf,mute,me:me===0?0:null,bot,code:me===0&&!bot&&Net.web?Web.code:undefined,S:!M||M.phase==='over'||me===1?null:M}));
  // 這個分頁正在玩：手機把頁面關掉又重開時，直接接著玩
  if(M&&M.phase!=='over'&&me!==1)sessionStorage.setItem('cx-in','1');else sessionStorage.removeItem('cx-in')}catch{}}

/* ---------- 規則、手牌、選單、認輸 ---------- */
const HOW=['先看這輪是哪三種酒、各是幾度。先選的人可以付硬幣換一組，越換越貴，下一輪重新算。','全部倒滿再洗亂，看起來都一樣，只有點火看得出哪杯是什麼。先選的挑一杯，對方從剩下的挑。','每種酒對應一張牌，喝到哪種就拿到那張。','兩人都按乾杯，碰完杯才揭曉要喝多少。','抽到水就喝水，醉酒度 −3，加倍的話扣更多，但是沒有牌。水不常來。','喝幾度，醉酒度就加多少，沒有上限。數字越高，手牌上限越高，牌也越強。','選杯前想出幾張牌都行，一張用一次。手牌滿了要丟一張。','對方只看得到你出了哪張牌，看不到你動了哪一杯。你看過的杯子，他也可能再動手腳。','每三輪來一次詭計：第一次一條，之後兩條，有人醉酒度到 45 就三條。','比較醉的人可以付硬幣，把詭計整組換掉。','每輪都會拿到硬幣。換詭計一次比一次貴。','兩個人玩沒有輪數限制，有人認輸才結束。',`跟酒保喝，醉酒度先到 ${Bot.LIMIT} 就輸。他不會認輸。`];
const LOCK='<svg aria-label="還不能出" width="15" height="18" viewBox="0 0 15 18"><path d="M3.5 8V5.5A4 4 0 0 1 11.5 5.5V8" fill="none" stroke="#8a6c40" stroke-width="2.2"/><path d="M1 8H14V17H1Z" fill="#8a6c40"/></svg>';
// 每張牌：表格裡的小標、四級的數字、說明
const INFO={look:['多照一杯',['—','30%','60%','一定'],'照出一杯是什麼','什麼酒、幾度，只有你看得到。火越藍，度數越高；點不著的是水。'],liver:['每輪',['1','2','3','4'],'兩輪都有天使替你喝','從下一輪開始算，連續兩輪。'],both:['只喝一半',['—','20%','40%','60%'],'自己喝兩杯','對方只能拿剩下那杯。'],ice:['完全不喝',['—','10%','20%','30%'],'這輪少喝一半','抽到幾杯都算。運氣好，整輪不用喝。水照退，不會少。'],spill:['拿點火',['—','50%','1 張','2 張'],'打翻一杯，不用喝','只能打翻還沒被拿走的杯子。'],flip:['喊中',['50%','60%','70%','80%'],'喊水或 10','選一杯再喊。喊中就變成你喊的那面，沒中就變成另一面。'],wash:['多拿',['—','50%','1 張','2 張'],'其他手牌全換掉','燒掉手上其他的牌，隨機發新的。'],dbl:['翻倍',['×2','×3','×4','×5'],'選一杯，翻倍','對方已經拿走的那杯也可以。水加倍，退得更多。'],bell:['成功',[LOCK,'70%','85%','一定'],'催眠對方，讓他喝兩杯','你先選一杯，剩下的都算他的。沒催成就各喝各的。'],kiss:['手牌留',[LOCK,'0 張','1 張','2 張'],'你的酒全算他的','這輪你該喝的，全部換他喝。抽到水的話還是你的。']};
const myLvl=()=>S?S.p[me??0].lvl:null;
function drawSheet(){
  if(!sheet){sh.innerHTML='';return}
  const [k,x]=sheet,now=S?Core.tier(myLvl()):-1;let h='';
  if(k==='menu')h=page1(`<header style="padding-bottom:8px"><h1 style="font-size:32px">第 ${S.round} 輪</h1><button type="button" class="x" ${a('shut')}>關上</button></header><button type="button" class="row" ${a('how')}>怎麼玩</button><button type="button" class="row" ${a('deck')}>手牌一覽</button>${soundRows()}<button type="button" class="row r" ${a('ask')}>認輸</button>`,'mn');
  else if(k==='how'){const I=window.Install?.();h=page1(head('怎麼玩')+`<ol class="how">${HOW.map((t,i)=>`<li><i>${i+1}</i><span>${t}</span></li>`).join('')}</ol><button type="button" class="row" style="margin-top:14px" ${a('deck')}>手牌一覽</button>${S?'':soundRows()}${I?`<div style="border-top:1.5px solid #b2935c;padding-top:12px"><p style="font-size:20px">放到主畫面，像 app 一樣開</p><p class="t">${I.text}</p>${I.go?`<button type="button" class="b1" style="margin:12px 0 8px;height:60px;font-size:23px" ${a('install')}>安裝</button>`:''}</div>`:''}<p class="t" style="margin-top:14px">語音：AI 合成（Irodori-TTS）</p>`,'full')}
  else if(k==='deck'){const on=i=>i===now?' class="on"':'';h=page1(head('手牌')+`<div class="dk hd"><div>醉酒度<br>手牌上限</div>${TIER.map((t,i)=>`<div${on(i)}><b>${t.at}</b>${t.hand} 張</div>`).join('')}</div>${Object.keys(INFO).map(c=>`<button type="button" class="dk rw" ${a('info',c)}><span class="k">${icon(c)}<span><b${c==='liver'?' class="s"':''}>${CARD[c].n}</b><small>${Core.WINE[c]}</small></span></span>${INFO[c][1].map((v,i)=>`<span${on(i)}>${v}</span>`).join('')}</button>`).join('')}<p style="border-top:1.5px solid #b2935c;padding-top:7px;font-size:15px;line-height:1.4;font-weight:700;color:#4a3018">喝到左邊寫的酒，就拿到那張牌。點一張看說明。</p>`,'full')}
  else if(k==='info'){const I=INFO[x],lock=i=>I[1][i]===LOCK;h=page1(`<header><h1>${CARD[x].n}</h1><button type="button" class="x" ${a('deck')}>返回</button></header><div class="pic">${icon(x).replace(/#2a160c|#ead8ad/g,c=>c==='#2a160c'?'#ead8ad':'#1c100b')}</div><h2>${I[2]}</h2><p class="t">${I[3]}${CARD[x].lv?`醉酒度 ${CARD[x].lv} 才能出。`:''}</p><p class="t">喝到${Core.WINE[x]}就會拿到。</p><div class="lv4">${TIER.map((t,i)=>{const v=I[1][i],p=lock(i)||v==='—'?0:v==='一定'?100:v.endsWith('%')?parseInt(v):parseInt(v.replace('×',''))/parseInt(I[1][3].replace('×',''))*100;return `<div class="${i===now?'on':lock(i)?'no':''}"><b>醉酒度 ${t.at}</b><u><i style="width:${p}%"></i></u><span>${lock(i)?'還不能出':v==='—'?'沒有加成':v==='一定'?v+I[0]:v.endsWith('%')?`${v} ${I[0]}`:`${I[0]} ${v}`}</span></div>`}).join('')}</div>`,'full');
    }
  else if(k==='tricks'){const left=Math.max(1,Math.ceil((3-S.prog)/(Core.has(S,'x2')?2:1)));h=page1(`<header><span style="font-size:18px;color:#5b4426">再 ${left} 輪換新的一組</span><button type="button" class="x" ${a('shut')}>關上</button></header>${S.rules.map(r=>`<div class="tr"><b>${RULE[r].n}</b><p>${RULE[r].t}</p></div>`).join('')}`)}
  else if(k==='ask'){const s=x??me??0;h=`<div style="position:absolute;inset:0;background:${INK};box-shadow:0 0 0 60px ${INK};${me===null&&s===1?'transform:rotate(180deg)':''}"><div style="position:absolute;inset:0"><img src="${ART.dark}" alt="" style="position:absolute;left:calc(0px - var(--ex));top:${G.Y}px;width:calc(390px + 2*var(--ex));height:844px"><svg aria-hidden="true" width="390" height="844" viewBox="0 0 390 844" style="position:absolute;left:0;top:${G.Y}px">${at(195,glass('q',77),460,.6)}</svg></div><div class="bigt" style="top:${176+G.Y*.6}px;font-size:66px">真的認輸？</div><div id="panel">${T('按下去這局就結束','','l')}${mid('')}<div class="stack">${b1('再撐一下','shut')}${b3('認輸','quit',s)}</div></div></div>`}
  // 同一頁重畫（按了開關）不要跳回最上面
  const y=sh.dataset.k===k?sh.querySelector('.pg')?.scrollTop||0:0;sh.innerHTML=h;sh.dataset.k=k;if(y)sh.querySelector('.pg').scrollTop=y;
}

/* ---------- 首頁、開桌、坐下 ---------- */
const invited=()=>{if(!Net.web)return '';const c=Web.fixCode(location.hash.slice(1));return c.length===5?c:''},link=()=>location.href.split('#')[0]+'#'+Web.code;
const field=(l,k,v,ph='')=>`<label class="fl">${l}<input data-f="${k}" maxlength="${k==='me'?12:30}" autocomplete="off" value="${esc(v)}" placeholder="${ph}"></label>`;
const AGE='<p class="age">未成年請喝無酒精的。喝了酒就別開車。</p>';
let share=null;
function lobby(force){
  if(S)return;
  const host=Net.role==='host',going=!!Net.want||Net.role==='guest',ws=Net.web?Web.status:Net.state,ts=Net.web?[]:Net.tables(),inv=invited()&&page!=='dismiss';
  const view=host?'table':going?'going':page==='join'?'join':inv?'inv':'home';
  const key=[view,ws,Net.state,Net.web&&Web.code,inv,conf.mode,JSON.stringify(ts),!!saved,code.length].join();
  if(!force&&key===lobbyKey)return;
  const same=lobbyKey.split(',')[0]===view&&document.activeElement?.tagName==='INPUT';lobbyKey=key;if(same&&!force&&view!=='join')return;
  st.classList.remove('hot','cut');$('#scene').style.cssText='';clearFx();marks.innerHTML='';
  let top='',p='',L=[{x:X3[0],op:0},{x:140},{x:250}],g='',dark=false;
  const ghost=(x,c='')=>`<svg aria-hidden="true" width="390" height="844" viewBox="0 0 390 844" class="${c}" style="position:absolute;inset:0">${at(x,GHOST)}</svg>`;
  if(view==='home'){
    const one=conf.mode===1,solo=conf.mode===2;g=`<div style="position:absolute;inset:0;transform:translateY(${Math.max(0,-G.Y*.62+G.T*.4)}px)">${Scenes.sign}</div>`;
    top=`<div id="top"><button type="button" class="b4" ${a('how')}>規則和卡牌</button></div>`;
    p=`<div class="seg"><button type="button" class="${one||solo?'':'on'}" ${a('mode',0)}>兩支手機</button><button type="button" class="${one?'on':''}" ${a('mode',1)}>同一支手機</button><button type="button" class="${solo?'on':''}" ${a('mode',2)}>單人</button></div>`;
    const back=saved?b2(`接著玩第 ${saved.S.round} 輪`,'resume'):'';
    if(one)p+=mid(`<div class="two fs" style="flex-direction:row">${field('這邊','n0',conf.n[0],'紅席')}${field('對面','n1',conf.n[1],'青席')}</div>`)+`<div class="stack" style="margin-bottom:0;gap:8px">${b1('開始','start')}${back||'<p class="hint">手機平放在兩人中間</p>'}</div>`+AGE;
    else if(solo)p+=mid(`<div class="fs">${field('你的名字','me',conf.me,'可以不填')}</div>`)+`<div class="stack" style="margin-bottom:0;gap:8px">${b1('跟酒保喝','start')}${back||`<p class="hint">醉酒度先到 ${Bot.LIMIT} 就輸</p>`}</div>`+AGE;
    else{
      const t=ts.find(x=>!x.full),off=Net.state!=='on';
      p+=mid(`<div class="fs">${field('你的名字','me',conf.me,'讓對方認得你')}</div>`);
      p+=`<div class="stack" style="margin-bottom:0;gap:8px">`+(Net.web?b1('開桌','open',0,off)+(back||b3('我有桌號，坐下','join'))
        :Net.state==='none'?`<p class="hint">連不上線，兩人都要先登入 Claude</p>${back||b2('先用同一支手機玩','mode',1)}`
        :t?b1(t.mine?'回到桌上':`坐到${esc(t.nm)}那桌`,'sit',ts.indexOf(t))+(back||b3('自己開一桌','open')):b1(off?'連線中…':'開桌','open',0,off)+(back||'<p class="hint">朋友開好桌，這裡就會出現</p>'))+'</div>'+AGE;
    }
  }else if(view==='table'){
    g=ghost(250);L=[{x:0,op:0},{x:140},{x:250,op:0}];
    top=`<div class="who on" style="position:absolute;left:22px;right:22px;top:calc(var(--T) + 18px)"><div class="n"><b>${esc(Net.nm)}</b></div><span style="font-size:18px;color:var(--tan)">等朋友坐下</span></div>`;
    if(Net.web){
      if(ws==='wait'||ws==='offline')p=T(ws==='wait'?'正在開桌…':'連不上網路')+mid('')+`<div class="stack">${b3('收桌','close')}</div>`;
      else{const q=qrcode(0,'M');q.addData(link());q.make();const n=q.getModuleCount();let d='';for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(q.isDark(y,x))d+=`M${x} ${y}h1v1h-1z`;
        p=`<div class="inv"><svg role="img" aria-label="加入這桌的 QR code" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><path d="${d}" fill="#2a160c"/></svg><div>桌號<b>${Web.code}</b><p style="margin-top:8px">叫他掃這張，<br>或輸入桌號</p></div></div>${mid('')}<div class="stack">${b1(navigator.share?'傳連結給他':'複製連結','share')}${b3('收桌','close')}</div>`}
    }else p=`<div class="inv" style="display:block"><b style="font-size:27px">桌子開好了</b><p style="margin-top:6px;font-size:18px">叫朋友打開這一頁，會看到你的桌子，按坐下就開始。還沒邀請過他，從這裡傳：</p><div id="cs" style="margin-top:10px"></div></div>${mid('')}<div class="stack">${b3('收桌','close')}</div>`;
  }else if(view==='going'){
    const no=ws==='nohost',off=ws==='offline'||ws==='none';dark=off;g=ghost(140,no||off?'':'pul');L=[{x:0,op:0},{x:140,op:0},{x:250}];
    p=no?T(`找不到 ${Web.code}`,'桌主可能剛好離開頁面，<br>他一回來就自動坐下')+mid('')+`<div class="stack">${b1('改桌號','rejoin')}${b3('回首頁','close')}</div>`:T(off?'連不上網路':'正在坐下…',off?'一連上就會自動坐下':'')+mid('')+`<div class="stack">${b3('回首頁','close')}</div>`;
  }else{
    const j=view==='join';g=ghost(j?140:250);L=j?[{x:0,op:0},{x:140,op:0},{x:250}]:[{x:0,op:0},{x:140},{x:250,op:0}];
    if(j)top='<div id="top" style="font-size:21px;line-height:40px">坐下</div>';
    p=j?`<label class="code" style="margin-top:-8px">桌號<div>${[0,1,2,3,4].map(i=>`<span class="${i===Math.min(4,code.length)?'on':''}">${code[i]?esc(code[i]):i===code.length?'<i class="cr"></i>':''}</span>`).join('')}</div><input data-f="code" value="${esc(code)}" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="桌號" inputmode="text"></label>${mid(`<div class="fs">${field('你的名字','me',conf.me,'讓對方認得你')}</div>`)}`
      :T('有人邀你上桌','','m')+mid(`<div class="fs">${field('你的名字','me',conf.me,'讓對方認得你')}</div>`);
    p+=`<div class="stack" style="margin-bottom:calc(26px - var(--q)*14px)">${b1('坐下','sitcode',0,j&&code.length<5)}${b3('回首頁','back')}</div>`;
  }
  night(dark);dim(0);cups(L);marks.innerHTML=g;ui.innerHTML=top+`<div id="panel">${p}</div>`;
  const cs=$('#cs');if(cs){share??=document.createElement('claude-share');cs.append(share)}
}
function tip(t,ms=2600){$('#tip')?.remove();const d=document.createElement('div');d.id='tip';d.setAttribute('role','status');d.textContent=t;st.append(d);setTimeout(()=>d.remove(),ms)}

/* ---------- 斷線 ---------- */
let gone=0,since=0; // since：從什麼時候開始連不到對方
// 不擋畫面，只在最上面蓋一條；點它才打開整頁的選項
function lost(){
  clearTimeout(gone);
  if(!S||me===null||bot||S.phase==='over'||Net.partner&&!Net.away){since=0;$('#gone')?.remove();$('#lost')?.remove();return}
  if(document.hidden)return;
  const now=Date.now();since||=now;
  const left=since+(Net.away?700:1500)-now;if(left>0){gone=setTimeout(lost,left);return}
  const {t}=lostWhy();let g=$('#gone');
  if(!g){g=document.createElement('button');g.type='button';g.id='gone';g.dataset.a='gone';g.innerHTML='<i></i><b role="status"></b>';st.append(g)}
  const b=g.lastChild;if(b.textContent!==t)b.textContent=t;
  gone=setTimeout(lost,1500);
}
let back=0; // 我自己什麼時候回到這一頁
function lostWhy(){
  if(!navigator.onLine||Net.web&&Web.status==='offline')return {self:1,t:'沒有網路，連上就接著玩',p:'牌局還在，一連上就回到桌上'};
  if(!Net.away&&Date.now()-back<8000)return {self:1,t:'正在回到桌上…',p:'牌局還在'};
  return {t:`${nm(1-me)}${Net.away?'離開一下':'還沒連回來'}`,p:'位子留著，他回來就接著玩'};
}
function lostPage(){
  const {self,t,p}=lostWhy();$('#lost')?.remove();const d=document.createElement('div');d.id='lost';d.style.cssText=`position:absolute;inset:0;background:${INK};box-shadow:0 0 0 60px ${INK};z-index:7`;
  d.innerHTML=`<img src="${ART.dark}" alt="" style="position:absolute;left:calc(0px - var(--ex));top:${G.Y}px;width:calc(390px + 2*var(--ex));height:844px"><svg aria-hidden="true" width="390" height="844" viewBox="0 0 390 844" style="position:absolute;left:0;top:${G.Y}px">${self?`<g class="pul">${at(140,glass('l0'))}</g>${at(250,glass('l1'))}`:`${at(140,glass('l0'))}<g class="pul">${at(250,GHOST)}</g>`}</svg><div id="panel">${T(esc(t),p)}${mid('')}<div class="stack">${b1('繼續等','stay')}${!self&&me===0&&Net.web?b2('再傳一次連結','share'):''}${b3('結束這局','home')}</div></div>`;st.append(d);
}
// 切到別的 app 再回來：螢幕大小可能變了、鍵盤可能把畫面推走了，重新對一次
document.addEventListener('visibilitychange',()=>{if(document.hidden)return;back=Date.now();since=0;settle();lost()});

/* ---------- 畫 ---------- */
function render(){
  if(!S){lobby(true);drawSheet();return}
  if(me===null)hot();else{st.classList.remove('hot');$('#scene').style.cssText='';if(S.phase!=='rule')clearFx();solo();if(S.phase==='rule'&&!fx.children.length)listFx('')}
  drawSheet();
}

const soundRows=()=>`<button type="button" class="row" data-a="mute">聲音<span>${mute?'關':'開'}</span></button><button type="button" class="row" data-a="talk">語音<span>${mute||conf.talk===false?'關':'開'}</span></button>`;

/* ---------- 操作 ---------- */
const doShare=()=>{const t={title:'燭影對飲',text:`${Net.nm}找你喝一杯，桌號 ${Web.code}`,url:link()};if(navigator.share)navigator.share(t).catch(()=>{});else navigator.clipboard.writeText(t.url).then(()=>tip('連結複製好了')).catch(()=>tip(t.url,6000))};
const myName=d=>conf.me.trim()||d;
const DO={
  menu(){sheet=['menu']},how(){sheet=['how']},deck(){sheet=['deck']},info(x){sheet=['info',x]},tricks(){sheet=['tricks']},shut(){sheet=null},ask(x,s){sheet=['ask',s];voice('ask',0,.8)},
  mute(){mute=!mute;if(mute)hush();save()},talk(){const on=mute||conf.talk===false;conf.talk=on;if(on){mute=false;voice('mid')}else hush();save()},install(){window.Install?.().go?.()},
  quit(x){sheet=null;act(+x,'quit')},
  sel(x,s){const i=me===null?s:0;if(S.flow)return;sel[i]=sel[i]===+x?null:+x;sfx.tap();render()},unsel(x,s){sel[me===null?s:0]=null;sfx.tap();render()},
  again(){if(me===1)Net.send('again');else begin()},home,no(){},gone:lostPage,stay(){$('#lost')?.remove()},
  mode(x){conf.mode=+x;save();lobby(true)},
  start(){conf.names=conf.n.map((t,i)=>{const l=t.split(/[、,，;；]+/).map(x=>x.trim()).filter(Boolean);return l.length?l:[['紅席'],['青席']][i]});if(Net.role||Net.want)Net.leave();me=bot=null;if(conf.mode===2){me=0;bot={};conf.names=[[myName('你')],['酒保']]}save();begin()},
  resume(){const o=saved;saved=null;M=Core.mend(o.S);evN=Date.now()%1e9;conf.names=M.names;bot=o.bot||null;if(bot&&!M.limit){M.limit=Bot.LIMIT;bot=Bot.fresh()}if(o.me===0){me=0;if(!bot)Net.open(M.names[0][0],o.code)}awake();S=eyes(0);shownRes=S.last&&S.phase!=='reveal'?S.last.round:0;if(S.phase==='reveal')show(eyes(0),{n:++evN,s:0,x:0,k:'tap',rv:1});else{render();botTurn()}},
  open(){bot=null;save();saved=null;Net.open(myName('紅席'))},close(){page='home';Net.leave();lobby(true)},share:doShare,
  join(){page='join';code='';lobby(true)},rejoin(){Net.leave();page='join';lobby(true)},back(){page=invited()?'dismiss':'home';if(invited())history.replaceState(null,'',location.pathname+location.search);lobby(true)},
  sitcode(){const c=page==='join'?code:invited();if(c.length!==5)return;save();page='home';Net.sit(c,myName('青席'))},
  sit(x){const t=Net.tables()[+x];if(t){save();Net.join(t.id,myName('青席'))}},
};
const GAME=['cup','play','cancel','reroll','pour','ready','toss','accept','swap','call','peeked','done'];
st.addEventListener('click',e=>{
  const b=e.target.closest('[data-a]'),k=b?.dataset.a,x=b?.dataset.x;
  if(b&&(k==='gone'||sh.contains(b)||b.closest('#lost')||!S)){DO[k]?.(x);if(sheet||sh.innerHTML)drawSheet();return}
  if(k==='menu'||k==='tricks'||k==='ask'){DO[k](x,b.closest('[data-s]')?+b.closest('[data-s]').dataset.s:undefined);sfx.tap();drawSheet();return}
  if(busy){if(skip)skip();return}
  if(!b)return;
  const h=b.closest('[data-s]'),s=me??(h?+h.dataset.s:k==='cup'?(S.flow?S.flow.by:S.turn):0);
  if(k==='next'){nextRound();return}
  if(DO[k]){DO[k](x,s);return}
  if(!GAME.includes(k)||me===1&&Net.busy())return;
  if(k==='cup')S.flow||sfx.glass(0,.2);
  act(s,k,x===undefined?undefined:+x);
});
sh.addEventListener('click',e=>{if(e.target.id==='over'){sheet=null;drawSheet()}});
// 同一支手機：按住才看得到
const press=h=>{const f=S.flow;h.classList.add('on');h.innerHTML=f.list.map(i=>`<span>${f.list.length>1?side(i,f.by)+' ':''}${deg(S.cups[i].k,S.cups[i].m)}</span>${S.cups[i].b?tag(S.cups[i].b,f.list.length>1):''}`).join('')};
const release=()=>{const h=$('.hold.on');if(!h)return;if(M.flow?.type==='peek'&&!M.flow.seen){Core.act(M,M.flow.by,'seen');S=eyes(0)}render()};
st.addEventListener('pointerdown',e=>{const h=e.target.closest('.hold');if(h&&!busy){e.preventDefault();press(h)}});
for(const t of['pointerup','pointercancel','blur'])addEventListener(t,release);
st.addEventListener('keydown',e=>{const h=e.target.closest('.hold');if(h&&(e.key===' '||e.key==='Enter')&&!e.repeat){e.preventDefault();press(h)}});
addEventListener('keyup',release);
addEventListener('keydown',e=>{if(e.key==='Escape'&&sheet){sheet=null;drawSheet()}else if(e.key==='Enter'&&e.target.tagName==='INPUT'){e.target.blur();$('#panel .b1:not(:disabled)')?.click()}});
st.addEventListener('contextmenu',e=>e.preventDefault());
st.addEventListener('input',e=>{const k=e.target.dataset.f,v=e.target.value;if(k==='me')conf.me=v;else if(k==='n0')conf.n[0]=v;else if(k==='n1')conf.n[1]=v;
  else if(k==='code'){code=Web.fixCode(v);e.target.value=code;$$('.code span').forEach((s,i)=>{s.className=i===Math.min(4,code.length)?'on':'';s.innerHTML=code[i]?esc(code[i]):i===code.length?'<i class="cr"></i>':''});const b=$('#panel .b1');b.disabled=code.length<5}});

/* ---------- 連線 ---------- */
Net.on={
  change(){lobby();lost()},
  seat(name){
    const names=[[Net.nm||'紅席'],[name||'青席']];
    if(M&&me===0){M.names=names;S&&(S.names=names);if(!busy)render();Net.push(Core.view(M,1),{n:evN,s:0,x:0,k:'tap',re:1})}
    else{me=0;conf.names=names;page='home';begin()}
  },
  act(k,x){
    if(!M||me!==0)return;
    if(k==='again'){if(M.phase==='over'){begin();return}}
    else if([...GAME,'next','quit'].includes(k)){const ev=step(1,k,x);if(ev){show(eyes(0),ev);push(ev);return}}
    Net.push(Core.view(M,1),{n:evN,s:0,x:0,k:'tap',re:1});
  },
  state(v,ev){
    if(v&&v.v!==8&&Array.isArray(v.p)){tip('兩支手機的版本不一樣，都重新整理一次',6000);return}
    if(!v||!Array.isArray(v.p)||!ev)return;
    const first=me!==1;me=1;M=v;
    if(first){awake();page='home';seen=ev.k==='begin'?-1:ev.n;if(ev.k!=='begin'){S=v;shownRes=v.last&&v.phase!=='reveal'?v.last.round:0;if(v.phase==='reveal'){show(v,{...ev,k:'tap',rv:1});return}render();return}}
    if(ev.n!==seen){seen=ev.n;show(v,ev)}else if(!busy){S=v;render()}
  },
  full(){if(S)home();page='home';if(Net.web&&invited())history.replaceState(null,'',location.pathname+location.search);lobby(true);tip('這桌已經有兩個人了')}};

/* ---------- 開場 ---------- */
function boot(d){
  let old=d?.conf?d:null;if(!old)try{old=JSON.parse(localStorage.getItem(KEY))}catch{}
  if(!old)try{const o=JSON.parse(localStorage.getItem('wineworm-v4'));if(o?.conf)old={conf:{n:o.conf.n||['',''],me:o.conf.me||''},mute:o.mute}}catch{}
  if(old?.conf){conf={...conf,...old.conf,n:[...(old.conf.n||['',''])]};conf.me??='';mute=!!old.mute}
  if([6,7,8].includes(old?.S?.v))saved=old;
  let tab=false;try{tab=!!sessionStorage.getItem('cx-in')}catch{}
  fit();if(d?.conf&&saved)DO.resume();else render();
  Net.start();
  const wait=Net.lastHost();
  if(!S&&saved&&tab)try{DO.resume()}catch(e){console.error(e);saved=M=S=me=bot=null;render()}
  else if(!S&&!saved&&wait)Net.open(myName('紅席'),wait==='1'?undefined:wait);
  if(Net.web){const c=Net.lastCode();if(c&&!S)Net.sit(c,myName('青席'));addEventListener('hashchange',()=>{page='home';lobby()});return}
  const seat=Net.lastSeat();if(seat&&!S){const f=Net.on.change;Net.on.change=()=>{f();if(!M&&Net.state==='on'&&!Net.role&&Net.tables().some(t=>t.id===seat&&!t.full)){Net.on.change=f;Net.join(seat,myName('青席'))}}}
}
window.Candle={get said(){return va&&`${va.k}@${va.r}`},get S(){return S},get M(){return M},get busy(){return busy},
  ...(navigator.webdriver&&{poke(f){new Function('S',f)(M);M.v=0;Core.mend(M);const ev={n:++evN,s:0,x:0,k:'tap'};show(eyes(0),ev);if(me===0)Net.push(Core.view(M,1),ev)}})}; // 測試用
const hotr=window.claude?.hot;
hotr?.snapshot?.(()=>({conf,mute,S:me===1?null:M,me:me===0?0:null,bot}));
if(hotr?.ready)hotr.ready(boot);else boot(hotr?.data);
}
