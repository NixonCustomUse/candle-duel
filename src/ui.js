{
const $=q=>document.querySelector(q),$$=q=>[...document.querySelectorAll(q)];
const {D,CUP,CARD,RULE}=Core;
const esc=t=>String(t).replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const plus=n=>n<0?`−${-n}`:`+${n}`;
const KEY='wineworm-v4';
// stage：碰杯 clink → 揭曉 show → 結算 sum；整局結束是 end
let S=null,conf={v:4,n:['','']},mute=false,sel=[null,null],give=[false,false],ac=null,stage='',stageT=0,cutT=0,cutEnd=null;
// me：null 同一支手機；0 開桌的人；1 坐下的人
let me=null,evN=0,seen=-1;
const low=()=>me??0,top_=()=>1-low();

/* ---------- 圖 ---------- */
const flame=(x,y,s)=>`<g transform="translate(${x} ${y}) scale(${s})"><g class="fl"><path d="M0 0Q-9-6-6-16Q-3-22 0-32Q4-22 7-15Q9-5 0 0Z" fill="#ffb347"/><path d="M0-2Q-5-6-3-12Q0-15 0-20Q4-13 4-9Q4-3 0-2Z" fill="#fff3c9"/></g></g>`;
const ICON={
  look:'<path d="M2 12q10-13 20 0-10 13-20 0z"/><circle cx="12" cy="12" r="3.200"/>',
  both:'<path d="M2 6h8.500l-1.200 13H3.200zM3 15.500h6.500M13.500 6H22l-1.200 13h-6.100zM14.500 15.500H21"/>',
  ice:'<path d="M12 2v20M3.500 7l17 10M20.500 7l-17 10M9.500 4L12 6.500 14.500 4M9.500 20l2.500-2.500 2.500 2.500"/>',
  spill:'<path d="M5 4h14l-2 17H7zM12.500 4l-2.500 5 4 3-3 5M3 12l-2 2M21 12l2 2"/>',
  flip:'<circle cx="12" cy="12" r="9"/><path d="M12 7l1.500 3.500L17 12l-3.500 1.500L12 17l-1.500-3.500L7 12l3.500-1.500z"/>',
  wash:'<path d="M20 9A8.500 8.500 0 0 0 5 7L3 10M4 15a8.500 8.500 0 0 0 15 2l2-3M3 4v6h6M21 20v-6h-6"/>',
  liver:'<path d="M12 2l8 3v6q0 7-8 11-8-4-8-11V5zM12 7v9M8 11h8"/>',
  dbl:'<path d="M4 13l8-8 8 8M4 20l8-8 8 8"/>',
  bell:'<path d="M12 3q-6 1-6 8 0 4-2 6h16q-2-2-2-6 0-7-6-8zM10 20q2 2 4 0"/>',
  kiss:'<path d="M12 2q7 9 7 13a7 7 0 0 1-14 0q0-4 7-13zM9 15a3.500 3.500 0 0 0 3 3.500"/>'};
const icon=c=>`<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[c]}</svg>`;
$('#cups').innerHTML=CUP.map((c,i)=>`<button type="button" class="cup" data-cup="${i}" aria-label="${c}那杯"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="54" cy="57" r="48" fill="#000" opacity=".5"/><circle cx="50" cy="50" r="48" fill="url(#gls)"/><circle class="own" cx="50" cy="50" r="49.500" fill="none" stroke-width="4"/><circle cx="50" cy="50" r="46" fill="none" stroke="#fff" stroke-width="1.500" opacity=".55"/><circle cx="50" cy="50" r="41" fill="#120a0a"/><circle class="wine" cx="50" cy="50" r="38"/><path d="M22 38a32 32 0 0 1 20-18" stroke="#fff" stroke-width="3" fill="none" opacity=".45" stroke-linecap="round"/><g class="lid"><circle cx="50" cy="50" r="41" fill="#241917"/><path d="M50 9A41 41 0 0 0 9 50H16A34 34 0 0 1 50 16Z" fill="#54403a"/><circle cx="50" cy="50" r="33" fill="none" stroke="#b8934a" stroke-width="1.800"/><circle cx="50" cy="50" r="37" fill="none" stroke="#b8934a" stroke-width="1" stroke-dasharray="1 4"/><circle cx="50" cy="50" r="13" fill="#6b5128"/><circle cx="50" cy="50" r="10" fill="#b8934a"/><path d="M43 47a8 8 0 0 1 7-5" stroke="#f3dda4" stroke-width="2.500" fill="none" stroke-linecap="round"/></g></svg><b class="num"></b><i class="mark" hidden></i></button>`).join('');
$('#deck').innerHTML=Object.values(CARD).map(c=>`<dt>${c.n}</dt><dd>${c.t(1)}。<small>醉酒度 ${c.lv} 能出</small></dd>`).join('');

// 同一支手機面對面坐，對面（s=1）的左右要反過來
const side=(i,s)=>CUP[me===null&&s===1?2-i:i],cupsAt=(l,s)=>l.length?l.map(i=>side(i,s)).join('和')+(l.length>1?'兩杯':'那杯'):'';
const spot=(t,s)=>t.replace(/\{(\d)\}/g,(_,i)=>side(+i,s));
const cupVal=c=>Core.water(S,c)?`${Core.water(S,c)} 口水`:Core.amount(Core.val(S,c));
// 一個高腳杯。f：big 加倍、ice 冰敷、coin 擲硬幣、fall 打翻
function goblet(c,f={}){
  const w=c?Core.water(S,c):0,v=c?Core.val(S,c):0,lv=c?Math.max(.12,Math.min(1,(w||v)/10)):.06,col=c?D[c.k][2]:'#5a0a1a';
  return `<div class="gob${f.big?' big':''}${f.fall?' fall':''}" style="--lv:${lv}"><svg viewBox="0 0 120 190" aria-hidden="true">
  ${f.big?'<g transform="translate(0 20)"><g class="ring" fill="none" stroke="#c06bff"><circle cx="60" cy="58" r="66" stroke-width="2" stroke-dasharray="14 7"/><circle cx="60" cy="58" r="58" stroke-width="1.500" stroke-dasharray="3 6"/><path d="M60-8l57 99H3zM60 124L3 25h114z" stroke-width="1.500" opacity=".7"/></g></g>':''}
  <path d="M10 10L22 140Q23 149 32 149H88Q97 149 98 140L110 10Z" fill="#4a575c"/><path d="M25 122H95L97 140Q96 148 88 148H32Q24 148 23 140Z" fill="url(#gls)"/><path d="M32 124H88L82 137Q60 142 38 137Z" fill="${col}" opacity=".55"/>
  <g clip-path="url(#bowl)"><path d="M10 0h100v130H10z" fill="#1b1212"/><g class="wine"><path d="M0 12Q30 5 60 12T120 12V130H0Z" fill="${col}"/><path d="M0 12Q30 5 60 12T120 12V19Q90 12 60 19T0 19Z" fill="#fff" opacity=".28"/><path d="M74 12H120V130H60Q80 90 74 12Z" fill="#000" opacity=".25"/></g><path class="fog" d="M10 0h100v130H10z" fill="#2a1a1a"/></g>
  <path d="M10 10L22 140Q23 149 32 149H88Q97 149 98 140L110 10" fill="none" stroke="#e9dcc4" stroke-width="2.500" stroke-linejoin="round" opacity=".85"/><path d="M27 24L34 104" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" opacity=".55"/><path d="M93 26L88 78" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" opacity=".35"/>
  <path d="M9 7H111L110.500 13H9.500Z" fill="url(#au)"/><path d="M31 143H72" stroke="#fff" stroke-width="2.500" stroke-linecap="round" opacity=".7"/>
  ${f.ice?'<g fill="#bfe6ff" stroke="#fff" stroke-width="1"><path d="M18 14h84l-4 16-6-9-5 22-7-20-6 14-6-13-7 26-6-24-6 12-6-14-6 22-7-24-5 11z" opacity=".9"/><path d="M42 58l14-6 10 10-6 14-15-2zM66 72l12-3 6 12-12 7-9-7z" opacity=".5"/></g>':''}
  ${f.coin?'<g class="coin"><circle cx="60" cy="-22" r="17" fill="#e3bf74" stroke="#59401a" stroke-width="3"/><path d="M60-33l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill="#59401a"/></g>':''}
  ${f.fall?'<path d="M20 6L6-26Q-8-50 16-66L40-40 62-72 78-34 96-12 100 6Z" fill="#8c1428" opacity=".85"/><g fill="#e9dcc4" opacity=".85"><path d="M12-10l12-18 4 16zM84-26l14-10-2 18zM50-30l8-20 7 16z"/></g>':''}
  </svg>${c&&!f.fall&&!f.mute?`<b class="tag">${cupVal(c)}</b>`:''}</div>`;
}

/* ---------- 聲音 ---------- */
function tone(f,t,d,type='sine',v=.18,to=f){if(mute)return;try{ac??=new AudioContext();const n=ac.currentTime+t,o=ac.createOscillator(),g=ac.createGain();o.type=type;o.frequency.setValueAtTime(f,n);o.frequency.exponentialRampToValueAtTime(to,n+d);g.gain.setValueAtTime(v,n);g.gain.exponentialRampToValueAtTime(.001,n+d);o.connect(g).connect(ac.destination);o.start(n);o.stop(n+d)}catch{}}
const sfx={tap(){tone(320,0,.08,'triangle',.08)},clink(){tone(1760,.96,.9);tone(2637,.98,.7,'sine',.1);tone(3520,.97,.4,'sine',.05)},crash(){[2100,3300,2700,4100].forEach((f,i)=>tone(f,.7+i*.05,.18,'square',.03,f/3))},show(){tone(98,0,1.1,'triangle',.22,65);tone(196,.05,.9,'sine',.08)},glove(k){tone(70,0,.5,'triangle',.2,52);
  if(k==='rule')for(const t of[.3,.85]){tone(220,t,1.6,'sine',.2);tone(554,t,1.1,'sine',.07)}
  else if(k==='bell')for(const t of[.5,.8,1.100])tone(1320,t,.7,'sine',.13);
  else if(k==='spill')sfx.crash();
  else if(k==='flip')for(const t of[.45,.6,.75,.9])tone(2400,t,.12,'sine',.07);
  else if(k==='ice'){tone(1900,1.050,.2,'sine',.1);tone(2300,1.120,.2,'sine',.08)}
  else if(k==='dbl')tone(180,.6,.5,'sawtooth',.07,520);
  else tone(440,.5,.25,'triangle',.07)},end(){for(const t of[0,.8,1.600]){tone(165,t,2,'sine',.2);tone(415,t,1.4,'sine',.07)}}};

/* ---------- 每半邊要說的話 ---------- */
const btn=(t,a,x='',go)=>`<button type="button" data-a="${a}" data-x="${x}"${go?' class="go"':''}>${t}</button>`;
const box=(h,p,b)=>`<h2>${h}</h2>${p?(p.startsWith('<')?p:`<p>${p}</p>`):''}${b?`<div class="btns">${b}</div>`:''}`;
const cardText=(s,c)=>CARD[c].t(Core.level(S,s,c));
const drink=t=>`喝${t.replace(/^(?=\d)/,' ')}`;
const glasses=n=>n<10?'不到 1 杯':`大約 ${Math.floor(n/10)} 杯${n%10?'多':''}`;
function peep(){ // 對手現在在做什麼（各用各的手機時顯示）
  const o=1-me,P=S.p[o],f=S.flow,cups=cupsAt(P.cups,me);
  if(S.phase==='rule')return S.turn===o?'正在決定新規矩':'等你決定';
  if(S.phase==='discard')return P.hand.length>Core.HAND?'正在丟牌':'等你丟牌';
  if(f?.by===o)return f.type==='peek'?`正在偷看${cupsAt(f.list,me)}`:`正在出「${CARD[f.c].n}」`;
  if(S.phase==='cheers')return P.cups.length?`拿著${cups}，${P.ready?'舉杯等你':'還在猶豫'}`:'這輪不用喝';
  return S.turn===o?'正在選杯':P.skip?'這輪不用喝':cups?`拿了${cups}`:'等你先選';
}
function talk(s){
  const f=S.flow,o=1-s,op=esc(Core.name(S,o)),P=S.p[s],mine=f&&f.by===s;
  const note=S.note?esc(spot(S.note.by===s?S.note.me:S.note.you,s)):'',mineCups=cupsAt(P.cups,s);
  if(S.phase==='rule'){const r=S.offer,c=Core.swapCost(S,s),k=Core.kept(S)[0],both=k?`。和「${RULE[k].n}」同時生效`:'';
    return S.turn===s?box(`新規矩：${RULE[r].n}`,RULE[r].t+both,btn('接受','accept','',1)+(P.coins>=c?btn(`換掉（${c} 枚）`,'swap'):'')):box(`新規矩：${RULE[r].n}`,`${RULE[r].t}${both}。${op}比較醉，由他決定`)}
  if(S.phase==='discard')return P.hand.length>Core.HAND?box('手牌太多','點一張丟掉'):box(`等${op}丟牌`);
  if(f?.type==='aim')return mine?box(`${CARD[f.c].n}：選哪一杯？`,'點中間的杯子',btn('算了','cancel')):box(`${op}要出「${CARD[f.c].n}」`,cardText(o,f.c));
  if(f?.type==='peek'){const cn=cupsAt(f.list,s);if(mine&&me!==null)return box(f.list.map(i=>`${side(i,s)}是${cupVal(S.cups[i]).replace(/^(?=\d)/,' ')}`).join('，'),'只有你看得到。隨你怎麼跟對方說',btn('看完了','peeked','',1));return mine?box(`偷看${cn}`,'用手圍起來，按住才看得到',`<button type="button" class="go hold">按住看</button>`+(f.seen?btn('看完了','peeked'):'')):box(`${op}在偷看${cn}`,'盯著他的臉')}
  if(sel[s]!==null&&P.hand[sel[s]]){const c=P.hand[sel[s]],w=Core.blocked(S,s,c);
    return box(CARD[c].n,cardText(s,c)+(w?`（${w}）`:''),(w?'':btn('出牌','play',sel[s],1))+btn('放回','unsel'))}
  if(S.phase==='cheers')return P.cups.length?box(P.ready?`等${op}舉杯`:`你拿${mineCups}`,note||'後悔也來不及了',btn(P.ready?'等一下':'乾杯','ready','',!P.ready)):box('這輪你不用喝',note||`看${op}喝`);
  if(S.turn===s){const n=Core.left(P),c=Core.cost(S,2),can=S.fresh&&(S.free||P.coins>=c);
    return box(n>1?'選兩杯':S.p[o].cups.length||S.p[o].skip?'換你選一杯':P.cups.length?'再選一杯':'你先選一杯',note||'想出牌就先出，再點杯子',can?btn(S.free?'換酒單（免費）':`換酒單（${c} 枚）`,'reroll'):'')}
  return box(P.skip?'這輪你不用喝':P.cups.length?`你拿${mineCups}，等${op}選`:`${op}先選`,note||(P.cups.length?'可以開始唬爛了':'想騙他就趁現在'));
}

/* ---------- 碰杯場景 ---------- */
const tube=(P,from)=>{const max=P.lvl<=18?20:Math.ceil((P.lvl+2)/10)*10,w=n=>Math.min(100,n/max*100);return `<div class="tube">醉酒度<b>${P.lvl}</b><div><i data-w="${w(P.lvl)}" style="width:${w(from??P.lvl)}%"></i>${[10,16].filter(n=>max<=40&&n<max).map(n=>`<u style="left:${w(n)}%"></u>`).join('')}</div></div>`};
function sceneSide(s){
  const P=S.p[s],o=1-s,Q=S.p[o],op=esc(Core.name(S,o)),r=S.res?.[s];
  const tags=[P.both&&'雙杯',S.extra===s&&P.cups.length>1&&'被連灌',S.extra===o&&Q.cups.length>1&&'連灌成功',P.half&&P.cups.length&&'冰敷，少喝一半',P.liver&&P.cups.length&&'養肝',P.kiss&&`吐給${op}`,Q.kiss&&`${op}吐了過來`].filter(Boolean);
  const gobs=stage==='end'?goblet(S.loser===s||S.loser===2?null:{k:'s5',m:2},{fall:S.loser===s||S.loser===2,mute:1}):P.cups.length?P.cups.map(i=>goblet(S.cups[i],{big:S.cups[i].m>1,ice:P.half,coin:S.cups[i].open})).join(''):goblet(null,{fall:1});
  const got=P.cups.map(i=>cupVal(S.cups[i])).join('和').replace(/^(?=\d)/,' ');
  let bill='';
  if(stage==='end'){const lost=S.loser===2||S.loser===s;
    bill=`<div class="big">${S.loser===2?'平手':S.gave?(lost?'你認輸了':'你贏了'):lost?'你最醉':'你較清醒'}</div><h2>撐了 ${S.round} 輪，喝了 ${P.lvl} 口</h2><p>${glasses(P.lvl)}${P.water?`，外加 ${P.water} 口水`:''}</p><div class="btns">${btn('再來一局','again','',1)}${btn('回首頁','home')}</div>`;
  }else{
    const why=P.kiss&&P.cups.length?`抽到${got}，全吐給${op}`:P.cups.length?`抽到${got}${[P.both&&P.luck&&'雙杯只算一半',P.half&&'冰敷少一半',r.b&&`${r.b<0?'肝':'宿醉'} ${plus(r.b)}`,P.cups.some(i=>S.cups[i].x>1)&&'詛咒加倍',Core.has(S,'decree')&&'兩邊互抵',Q.kiss&&`加上${op}吐的`].filter(Boolean).map(x=>'，'+x).join('')}`:r.n?`${op}吐給你的`:'打翻了杯子，不用喝',also=r.n&&r.w?`再喝 ${r.w} 口水`:'';
    const from=P.lvl-r.n,open=Object.values(CARD).filter(c=>c.lv>from&&c.lv<=P.lvl).map(c=>c.n);
    bill=`<div class="big">${r.n?drink(Core.amount(r.n)):r.w?drink(`${r.w} 口水`):'不用喝'}</div>${also?`<h2>${also}</h2>`:''}<p>${why}</p>${tube(P,from)}${open.length?`<p class="new">解鎖：${open.join('、')}</p>`:''}<div class="btns">${btn(P.ready?`等${op}喝完`:r.n||r.w?'喝完了':'好了','next','',!P.ready)}${P.ready?'':btn('認輸','give')}</div>`;
    if(give[s])bill=`<div class="big">真的認輸？</div><p>按下去這局就結束，${op}贏</p><div class="btns">${btn('認輸','quit')}${btn('再撐一下','stay','',1)}</div>`;
  }
  if(me===1-s)bill=stage==='end'?bill.replace(/<div class="btns">.*$/,'').replace('你認輸了',`${esc(Core.name(S,s))}認輸了`).replace('你贏了',`${esc(Core.name(S,s))}贏了`).replace('你最醉',`${esc(Core.name(S,s))}最醉`).replace('你較清醒',`${esc(Core.name(S,s))}較清醒`):`<h2>${esc(Core.name(S,s))}</h2><div class="big">${r.n?drink(Core.amount(r.n)):r.w?drink(`${r.w} 口水`):'不用喝'}</div>${tube(P,P.lvl-r.n)}<p>${P.ready?'喝完了，等你':'還在喝'}</p>`;
  return `<section class="sc${s===low()?'':' top'}" data-s="${s}"><div class="rig"><div class="gobs${P.cups.length>1&&stage!=='end'?' two':''}">${gobs}</div>${S.extra===o&&Q.cups.length>1?`<svg class="bellx" viewBox="0 0 24 24" fill="#e3bf74" stroke="#2c1d0a" stroke-width="1" aria-hidden="true">${ICON.bell}</svg>`:''}${P.kiss&&P.cups.length?'<svg class="stream" viewBox="0 0 170 300" aria-hidden="true"><path d="M20 190C40 60 130 40 60-10" fill="none" stroke="#5a0a1a" stroke-width="17" stroke-linecap="round"/><path d="M20 190C40 60 130 40 60-10" fill="none" stroke="#c21f3a" stroke-width="10" stroke-linecap="round"/><path d="M17 188C37 62 125 42 57-8" fill="none" stroke="#ff8a98" stroke-width="2.500" stroke-linecap="round"/></svg>':''}</div><div class="cap">${stage==='sum'||stage==='end'?'':tags.map(t=>`<span>${t}</span>`).join('')}</div><div class="bill">${bill}</div></section>`;
}
const spark=`<svg class="spark" viewBox="-130 -130 260 260" aria-hidden="true"><circle r="46" fill="#fff3c9" opacity=".55"/><g fill="#ffd98a">${[...Array(14)].map((_,i)=>{const a=i*25.7+(i%3)*7,l=62+(i%4)*17;return `<path transform="rotate(${a})" d="M-3-24L0-${l} 3-24z"/>`}).join('')}</g><g fill="#c21f3a">${[...Array(9)].map((_,i)=>`<circle cx="${Math.cos(i*.7)*(70+i%3*16)}" cy="${Math.sin(i*.7)*(70+i%3*16)}" r="${4+i%3*2}"/>`).join('')}</g></svg>`;
let built='';
function scene(){
  const on=S&&stage!=='hold'&&(S.phase==='reveal'||S.phase==='over'),el=$('#scene');
  if(!on){clearTimeout(stageT);if(stage!=='hold')stage='';built='';el.hidden=true;el.innerHTML='';return}
  if(S.phase==='over')stage='end';else if(!stage||stage==='end')stage='sum';
  const key=S.round+S.phase+(stage==='end');
  if(built!==key){built=key;el.innerHTML=`<i class="wall top" data-s="${top_()}"></i><i class="wall" data-s="${low()}"></i>`+sceneSide(top_())+sceneSide(low())+(stage==='end'?'':spark)}
  else if(stage==='sum')$$('.sc').forEach(x=>{const t=document.createElement('div');t.innerHTML=sceneSide(+x.dataset.s);x.querySelector('.bill').innerHTML=t.querySelector('.bill').innerHTML;x.querySelector('.cap').innerHTML=''});
  el.className=stage;el.hidden=false;
  if(stage==='sum'||stage==='end')setTimeout(()=>$$('#scene .tube i').forEach(i=>i.style.width=i.dataset.w+'%'),stage==='sum'?350:0);
}
function step(to){clearTimeout(stageT);stage=to;scene();if(to==='clink'){sfx.clink();if(S.p.some(p=>!p.cups.length))sfx.crash();stageT=setTimeout(step,1900,'show')}else if(to==='show'){sfx.show();stageT=setTimeout(step,2300,'sum')}}

/* ---------- 白手套出手 ---------- */
// 杯子（置中在 0,0）；f 同 goblet()
const vin=(lv,f={},x=0,k=1)=>{const h=goblet(f.water?{k:'water',m:1}:null,f),i=h.indexOf('<svg'),j=h.lastIndexOf('</svg>');return h.slice(i,j+6).replace('<svg ',`<svg class="vin" style="--lv:${lv}" x="${x-60*k}" y="${-95*k}" width="${120*k}" height="${190*k}" overflow="visible" `)};
const at=(g,x,y,r=0)=>`<g transform="translate(${x} ${y}) rotate(${r} 60 72)">${g}</g>`;
const cube=(x,y,r)=>`<path transform="translate(${x} ${y}) rotate(${r})" d="M-11-9L9-12 13 8-8 12Z" fill="#cdeaff" stroke="#fff" stroke-width="2"/>`;
const candle=`<path d="M136 4h20v130h-20z" fill="#efe0c0" stroke="#0c0709" stroke-width="2"/><path d="M136 4h7v130h-7z" fill="#fff6dd"/><path d="M134 8q6-8 14-6t10 8q1 24-3 24t-3-9-4 1-4 18-5 10-5-46z" fill="#efe0c0"/>${flame(146,3,1.200)}`;
const bellUp=`<path d="M142 20h8v66h-8z" fill="#5a3a1c" stroke="#0c0709" stroke-width="2"/><path d="M146 88Q176 92 178 134Q180 152 192 160H100Q112 152 114 134Q116 92 146 88Z" fill="url(#au)" stroke="#0c0709" stroke-width="2.500"/><circle cx="146" cy="168" r="8" fill="#7d5f28" stroke="#0c0709" stroke-width="2"/>`;
const rod=`<path d="M138-46h16v224h-16z" fill="#5a3a1c" stroke="#0c0709" stroke-width="2.500"/><circle cx="146" cy="-50" r="11" fill="url(#au)" stroke="#0c0709" stroke-width="2"/><circle cx="146" cy="182" r="11" fill="url(#au)" stroke="#0c0709" stroke-width="2"/>`;
const tarot=(r,x)=>`<g transform="rotate(${r}) translate(0 -46)"><rect x="-26" y="-40" width="52" height="80" rx="3" fill="#e6d3ab" stroke="#0c0709" stroke-width="2.500"/><rect x="-21" y="-35" width="42" height="70" fill="#5f0f1f" stroke="#b8934a" stroke-width="1.500"/><path d="M0-18l5 13 13 5-13 5-5 13-5-13-13-5 13-5z" fill="#e3bf74"/></g>`;
const burst='<g class="flash" stroke="#fff3c9" stroke-width="5" stroke-linecap="round"><path d="M0-34V-70M24-24L50-50M34 0H72M24 24L50 50M0 34V70M-24 24L-50 50M-34 0H-72M-24-24L-50-50"/></g>';
// 每張牌：左手、右手的姿勢與位置（右手整隻轉 180 度），中間放什麼
const ACT={
  look:i=>({l:['grip',-268,-66,candle],r:['pinch',-262,-84],mid:`<circle r="62" fill="url(#gls)"/><circle r="55" fill="#120a0a"/><circle r="51" fill="#8c1428" opacity=".55"/><g class="lift" transform="translate(30 -22)"><circle r="55" fill="#241917" stroke="#b8934a" stroke-width="2"/><circle r="17" fill="#6b5128"/><circle r="13" fill="#b8934a"/></g>`}),
  both:()=>({l:['open',-290,-50],r:['open',-290,-50],mid:`<g class="push">${vin(.6,{},-46,.82)}${vin(.6,{},46,.82)}</g>`}),
  ice:()=>({l:['pinch',-222,-190],r:['open',-268,-40],mid:`${vin(.45,{ice:1})}<g class="drop">${cube(-12,-96,12)}${cube(12,-112,-18)}</g>`}),
  spill:()=>({l:['sweep',-286,-96],mid:`<g transform="translate(34 24)"><g class="tip">${'<g transform="rotate(96)">'+vin(.5)+'</g>'}</g></g><g class="shards" fill="#e9dcc4"><path d="M96-20l16-20 6 24zM120 22l24-6-10 22zM88 56l12 20-22-4z"/><path d="M84 8q50-16 76 14t-20 40-60-6-14-44z" fill="#8c1428" opacity=".9"/></g>`}),
  flip:()=>({l:['open',-262,8],r:['pinch',-290,-40],mid:'<g class="toss"><g class="flipx"><circle r="44" fill="url(#au)" stroke="#59401a" stroke-width="4"/><circle r="35" fill="none" stroke="#59401a" stroke-width="2" stroke-dasharray="2 4"/><path d="M0-26l7 19 19 7-19 7-7 19-7-19-19-7 19-7z" fill="#59401a"/></g></g>'}),
  wash:()=>({l:['open',-292,-60],r:['open',-292,-60],mid:`<g class="swirl">${[0,72,144,216,288].map(r=>tarot(r)).join('')}</g>`}),
  liver:()=>({l:['open',-286,-40],r:['open',-286,-40],mid:'<g class="pop"><path d="M0-86L66-62V-6Q66 58 0 92Q-66 58-66-6V-62Z" fill="url(#pew)" stroke="#0c0709" stroke-width="3"/><path d="M0-70L52-51V-6Q52 46 0 74Z" fill="#2c2422"/><path d="M0-70L-52-51V-6Q-52 46 0 74Z" fill="#7a1226"/><path d="M0-40V44M-28-10H28" stroke="#e3bf74" stroke-width="9"/></g>'}),
  dbl:()=>({l:['pinch',-262,-128],r:['pinch',-262,-128],mid:`<g class="pop">${vin(.95,{big:1})}</g>${burst}`}),
  bell:()=>({l:['grip',-152,-104,bellUp,'swing'],r:['open',-300,-60],mid:''}),
  kiss:()=>({l:['grip',-196,14],r:['open',-268,14],mid:`<g transform="translate(-50 84) rotate(16)">${vin(.3,{},0,.78)}</g><g transform="translate(26 -92) rotate(180)">${vin(.7,{},0,.78)}</g><g class="pourit" fill="none" stroke-linecap="round"><path d="M-34 46C-34-26 22 20 22-44" stroke="#5a0a1a" stroke-width="16"/><path d="M-34 46C-34-26 22 20 22-44" stroke="#c21f3a" stroke-width="9"/></g>`}),
  rule:()=>({l:['grip',-281,-66,rod,'pull'],r:['grip',-281,-66,rod,'pull'],still:1,mid:`<g class="roll"><path d="M-132-86Q-66-78 0-86T132-86V86Q66 78 0 86T-132 86Z" fill="#e3cfa2" stroke="#0c0709" stroke-width="2.500"/><path d="M-120-74H120M-120 74H120" stroke="#8c6d3a" stroke-width="2"/></g><g class="ink" fill="#3a1410" text-anchor="middle" font-weight="900" font-size="30"><text y="46">${RULE[S.offer].n}</text><text y="46" transform="rotate(180)">${RULE[S.offer].n}</text></g><circle class="seal" r="13" fill="#9c1a30" stroke="#5a0a1a" stroke-width="3"/>`})};
function glove(kind,s,x,done){
  const a=ACT[kind](x),hand=(h,c)=>h?`<g class="${a.still?h[4]:c+(h[4]?'':'')}"><g transform="translate(${h[1]} ${h[2]})"><g class="${a.still?'':h[4]||''}">${Hands.pose(h[0],h[3]||'')}</g></g></g>`:'';
  const rule=kind==='rule',title=rule?`新規矩：${RULE[S.offer].n}`:CARD[kind].n,cap=i=>rule?RULE[S.offer].t:kind==='look'&&S.flow?.type==='peek'?(i===s?'':`${Core.name(S,s)}在`)+'偷看'+cupsAt(S.flow?.list||[x],i):S.note?spot(i===s?S.note.me:S.note.you,i):'';
  $('#cut').innerHTML=`<svg viewBox="-230 -190 460 380" aria-hidden="true"><g transform="rotate(${s&&!rule&&me===null?180:0})">${a.mid}${hand(a.l,'hl')}<g transform="rotate(180)">${hand(a.r,'hr')}</g></g></svg>${[top_(),low()].map((i,j)=>`<p class="say2${j?'':' top'}"><b>${title}</b><span>${esc(cap(i))}</span></p>`).join('')}`;
  $('#cut').hidden=false;clearTimeout(cutT);cutEnd=done;cutT=setTimeout(endCut,rule?2800:2100,1);sfx.glove(kind);
}
function endCut(go){clearTimeout(cutT);const f=cutEnd;cutEnd=null;const c=$('#cut');c.hidden=true;c.innerHTML='';if(go&&f)f()}

/* ---------- 遊戲畫面 ---------- */
$$('.half').forEach(h=>h.innerHTML='<div class="panel"></div>');
function render(){
  $('#home').hidden=!!S;$('#game').hidden=!S;$('#game').classList.toggle('solo',me!==null);
  $$('.half').forEach(h=>h.dataset.s=h.classList.contains('top')?top_():low());
  scene();lost();if(!S)return;
  $$('.half').forEach(h=>{
    const s=+h.dataset.s,P=S.p[s];
    const buff=P.buff.reduce((a,b)=>a+b.n,0);
    if(me===1-s){h.querySelector('.panel').innerHTML=`<div class="who"><span>${esc(Core.name(S,s))}</span><i aria-label="硬幣">${P.coins}</i>${buff?`<em>${buff<0?'肝':'宿醉'} ${plus(buff)}</em>`:''}<u class="backs" aria-label="${P.hand.length} 張手牌">${'<b></b>'.repeat(P.hand.length)}</u></div>${tube(P)}<p class="peep">${peep()}</p>`;return}
    h.querySelector('.panel').innerHTML=`<div class="who"><span>${esc(Core.name(S,s))}</span><small>第 ${S.round} 輪</small><i aria-label="硬幣">${P.coins}</i>${buff?`<em>${buff<0?'肝':'宿醉'} ${plus(buff)}</em>`:''}</div>${tube(P)}<div class="say">${talk(s)}</div>${S.phase==='rule'?'<div class="hand"></div>':`<div class="hand">${P.hand.map((c,i)=>{const n=Core.need(S,c),dis=S.phase==='discard'&&P.hand.length>Core.HAND;return `<button type="button" class="card${dis||!Core.blocked(S,s,c)?'':' off'}${sel[s]===i&&!S.flow&&!dis?' sel':''}" data-a="${dis?'toss':'sel'}" data-x="${i}">${icon(c)}${CARD[c].n}<small>${P.lvl<n?`醉 ${n}`:`等級 ${Core.level(S,s,c)}`}</small></button>`}).join('')}</div>`}`;
  });
  const open=S.phase==='discard'||S.phase==='rule';
  $$('.cup').forEach((el,i)=>{const c=S.cups[i],show=open||c.gone||c.open,can=(me===null||(S.flow?S.flow.by:S.turn)===me)&&(S.flow?Core.canAim(S,i):Core.canPick(S,i));
    el.className=`cup${c.by===null?'':(c.by===low()?' lo':' hi')+' c'+c.by}${c.gone?' gone':''}${show?' open':''}${can?' can':''}`;el.disabled=!can;
    el.querySelector('.wine').setAttribute('fill',show?D[c.k][2]:'#120a0a');
    el.querySelector('.num').textContent=!show?'':c.k==='water'?'水':cupVal(c).replace(/^半杯加.*/,`${Core.val(S,c)} 口`);
    const m=el.querySelector('.mark');m.hidden=c.m===1||c.gone;m.textContent=`×${c.m}`});
  const list=[...(S.menu||S.cups.map(c=>c.k))].sort((a,b)=>D[a][1]-D[b][1]).map(k=>`<span><i style="background:${D[k][2]}"></i>${cupVal({k,m:1})}</span>`).join('');
  const togo=Math.ceil((3-S.prog)/(Core.has(S,'x2')?2:1)),dark=Core.has(S,'blind')&&S.phase!=='rule'&&S.phase!=='discard';
  $$('.menu').forEach(m=>m.innerHTML=`<div>${dark?'這輪有什麼，不告訴你':list}</div>${S.phase==='rule'?'<div>規矩變了</div>':S.rules.length?S.rules.map(r=>`<div><strong>${RULE[r].n}</strong> ${RULE[r].t}</div>`).join(''):`<div>再 ${togo} 輪，改規矩</div>`}`);
  save();
}
// 規則算完後，把「剛剛發生什麼」記成一個事件，兩支手機各自照著演
function run(s,a,x){
  const before=S.phase,f=S.flow,card=a==='play'?S.p[s].hand[x]:a==='cup'&&f?.type==='aim'?f.c:null;
  if(!Core.act(S,s,a,x))return null;
  const used=card&&!(a==='play'&&CARD[card].aim),clash=S.phase==='reveal'&&before!=='reveal';
  return {n:++evN,s,x:x??0,clash,k:used?card:clash?'clash':S.phase==='rule'&&(before!=='rule'||a==='swap')?'rule':S.phase==='over'?'over':'tap',all:S.phase!==before};
}
function present(ev){
  sel[ev.s]=null;give[ev.s]=false;if(ev.all||ev.k==='chaos'){sel=[null,null];give=[false,false]}
  if(ev.k==='begin'){endCut();clearTimeout(stageT);stage=built='';sel=[null,null];give=[false,false]}
  else if(Object.hasOwn(CARD,ev.k)){if(ev.clash)stage='hold';glove(ev.k,ev.s,ev.x,ev.clash?()=>step('clink'):null)}
  else if(ev.k==='clash'){endCut();step('clink')}
  else if(ev.k==='rule'&&S.offer)glove('rule',S.turn);
  else if(ev.k==='over')sfx.end();else sfx.tap();
  render();
  if(me===0)Net.push(Core.view(S,1),ev);
}
function doAct(s,a,x){
  if(me===1){if(Net.send(a,x)){sel[1]=null;if(a!=='give')give[1]=false;sfx.tap();render()}return} // 坐下的人只送動作，由開桌的手機算
  const ev=run(s,a,x);if(ev)present(ev);
}
function begin(){S=Core.start({names:conf.names});awake();present({n:++evN,s:0,x:0,k:'begin',all:true})}
function awake(){try{navigator.wakeLock?.request('screen').catch(()=>{})}catch{}}
function home(){if(me!==null)Net.leave();me=null;S=null;endCut();save();$('#resume').hidden=true;render()}
function save(){try{localStorage.setItem(KEY,JSON.stringify({conf,mute,me:me===0?0:null,code:me===0&&Net.web?Web.code:undefined,S:S?.phase==='over'||me===1?null:S}))}catch{}}

// 首頁：左手呈上，右手倒酒
$('#hero').innerHTML=`${vin(.62,{},0,1).replace('<svg ','<svg data-p ').replace(/x="[^"]*" y="[^"]*"/,'x="148" y="196"')}<path d="M243 121Q212 134 210 250" stroke="#c21f3a" stroke-width="6" fill="none" stroke-linecap="round"/>${at(Hands.pose('open'),-62,214,-4)}<g transform="translate(368 40) rotate(152)">${Hands.pose('grip','<path d="M128 150V58Q128 44 138 36V-14H154V36Q164 44 164 58V150Z" fill="#1c3326" stroke="#0c0709" stroke-width="2.500"/><path d="M128 150V58Q128 44 138 36V-14H143V38Q135 48 135 60V150Z" fill="#3f6b4c"/><path d="M129 84H163V130H129Z" fill="#cdb98f"/><path d="M136-14H156V-4H136Z" fill="#9c1a30"/>')}</g>${flame(291,289,.95)}${flame(320,315,.65)}${flame(349,307,.7)}${flame(375,283,.95)}`;

/* ---------- 操作 ---------- */
$('#game').addEventListener('click',e=>{
  if(e.target.closest('#cut')){endCut(1);return}
  if(stage==='clink'||stage==='show'){if(e.target.closest('#scene'))step(stage==='clink'?'show':'sum');return}
  const c=e.target.closest('[data-cup]');if(c){const w=S.flow?S.flow.by:S.turn;if(me===null||w===me)doAct(w,'cup',+c.dataset.cup);return}
  const b=e.target.closest('[data-a]');if(!b)return;
  const s=+b.closest('[data-s]').dataset.s,a=b.dataset.a,x=b.dataset.x;
  if(me===1-s)return;
  if(a==='again'){if(me===1)Net.send('again');else begin()}else if(a==='home')home();
  else if(a==='sel'){if(S.flow)return;sel[s]=sel[s]===+x?null:+x;sfx.tap();render()}
  else if(a==='unsel'){sel[s]=null;render()}
  else if(a==='give'||a==='stay'){give[s]=a==='give';render()}
  else doAct(s,a,+x);
});
const release=()=>{const h=$('.hold.on');if(!h)return;h.classList.remove('on');h.textContent='按住看';if(S.flow?.type==='peek'&&!S.flow.seen){Core.act(S,S.flow.by,'seen');render()}};
const press=h=>{h.classList.add('on');h.textContent=S.flow.list.map(i=>`${S.flow.list.length>1?side(i,S.flow.by)[0]+' ':''}${cupVal(S.cups[i])}`).join('　')};
$('#game').addEventListener('pointerdown',e=>{const h=e.target.closest('.hold');if(h){e.preventDefault();press(h)}});
for(const t of['pointerup','pointercancel','blur'])addEventListener(t,release);
$('#game').addEventListener('keydown',e=>{const h=e.target.closest('.hold');if(h&&(e.key===' '||e.key==='Enter')&&!e.repeat){e.preventDefault();press(h)}});
addEventListener('keyup',release);
$('#game').addEventListener('contextmenu',e=>e.preventDefault());

/* ---------- 首頁與連線 ---------- */
const mode=()=>$('[name=mode]:checked').value,myName=()=>$('#nm').value.trim();
function lobby(){
  const net=mode()==='net';$$('[data-m]').forEach(e=>e.hidden=e.dataset.m!==mode());if(!net||S)return;
  const host=Net.role==='host',guest=Net.role==='guest',ts=Net.tables(),el=$('#tables');
  $('#open').hidden=host||guest||!!Net.want;$('#open').disabled=Net.state!=='on';$('#nm').disabled=host||guest||!!Net.want;
  if(Net.web){lobbyWeb(el,host);return}
  el.innerHTML=Net.state==='none'?'<p>這裡連不上線。兩個人都要登入 Claude，而且對方要用你分享的邀請打開這一頁。現在可以先用同一支手機玩。</p>'
    :Net.state==='wait'?'<p>連線中…</p>'
    :host?`<p>桌子開好了。請對方在自己的手機打開這一頁，會看到「${esc(Net.nm)}的桌子」，按坐下就開始。</p><div class="btns">${btn('收桌','close')}</div>`
    :guest?`<p>正在坐下…</p><div class="btns">${btn('算了','close')}</div>`
    :ts.length?ts.map(t=>`<div class="tbl"><span>${esc(t.nm)}的桌子</span>${t.full?'<small>已經滿了</small>':`<button type="button" class="go" data-sit="${esc(t.id)}">${t.mine?'回到桌上':'坐下'}</button>`}</div>`).join(''):'<p>還沒有人開桌。你先開，或等對方開好會出現在這裡。</p>';
}
// 網站版的大廳：桌號、QR code、連結
let shown='';
const invited=()=>{const c=Web.fixCode(location.hash.slice(1));return c.length===5?c:''},link=()=>location.href.split('#')[0]+'#'+Web.code;
function lobbyWeb(el,host){
  const st=Web.status,key=[host,Net.role,!!Net.want,st,Web.code,invited()].join();if(key===shown)return;shown=key;
  if(host){
    if(st==='wait'||st==='offline'){el.innerHTML=`<p>${st==='wait'?'正在開桌…':'連不上網路，正在重試…'}</p><div class="btns">${btn('收桌','close')}</div>`;return}
    const q=qrcode(0,'M');q.addData(link());q.make();const n=q.getModuleCount();let d='';for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(q.isDark(y,x))d+=`M${x} ${y}h1v1h-1z`;
    el.innerHTML=`<div class="invite"><svg viewBox="-3 -3 ${n+6} ${n+6}" role="img" aria-label="邀請用的 QR code" shape-rendering="crispEdges"><path d="M-3-3h${n+6}v${n+6}h-${n+6}z" fill="#f6ead0"/><path d="${d}" fill="#1d1110"/></svg><div><p>請對方掃描，或輸入桌號</p><b class="code">${Web.code}</b></div></div><div class="btns">${btn(navigator.share?'傳連結給他':'複製連結','share','',1)}${btn('收桌','close')}</div>`;
  }else if(Net.want||Net.role==='guest'){
    el.innerHTML=`<p>${st==='nohost'?`找不到 ${Web.code} 這一桌。桌主開桌了嗎？找到就會自動坐下。`:st==='offline'?'連不上網路，正在重試…':'正在坐下…'}</p><div class="btns">${btn('算了','close')}</div>`;
  }else{
    const c=invited();
    el.innerHTML=`${st==='full'?'<p>這桌已經有兩個人了。</p>':c?`<p>有人邀你上桌，填好名字就坐下吧。</p>`:''}<div class="sit"><input id="code" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="桌號" placeholder="輸入桌號" value="${c}"><button type="button" data-a="sit"${c?' class="go"':''}>坐下</button></div>`;
  }
  $('#open').classList.toggle('go',!invited());
}
let gone=0;
function lost(){const off=S&&me!==null&&!Net.partner;clearTimeout(gone);if(!off){$('#lost').hidden=true;return}gone=setTimeout(()=>{$('#lost span').textContent=`${Core.name(S,1-me)}離線了，等他回來`;$('#lost').hidden=false},2500)}
Net.on={
  change(){lobby();lost()},
  seat(nm){const names=[[Net.nm||'紅席'],[nm||'青席']];if(S&&me===0){S.names=names;render();Net.push(Core.view(S,1),{n:evN,s:0,x:0,k:'tap'})}else{me=0;conf={...conf,names};begin()}},
  act(a,x){
    if(!S||me!==0)return;
    if(a==='again'){if(S.phase==='over'){begin();return}}
    else if(['play','cancel','cup','peeked','reroll','ready','next','toss','accept','swap','quit','stop'].includes(a)){const ev=run(1,a,x);if(ev){present(ev);return}}
    Net.push(Core.view(S,1),{n:evN,s:0,x:0,k:'tap'});
  },
  state(st,ev){
    if(st?.v!==5||!Array.isArray(st.p)||!ev)return;
    const first=me!==1;me=1;S=st;if(first){awake();stage=built='';seen=ev.k==='begin'?-1:ev.n}
    try{if(ev.n!==seen){seen=ev.n;present(ev)}else render()}catch(e){console.error(e)}
  },
  full(){if(Net.web){Web.status='full';shown='';lobby();return}$('#tables').innerHTML='<p>這桌剛好被別人坐走了。</p>'}};
$('#setup').addEventListener('change',e=>{if(e.target.name==='mode')lobby()});
$('#open').onclick=()=>{conf={...conf,me:myName()};me=0;save();me=null;shown='';Net.open(myName()||'紅席')};
$('#tables').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.a==='close'){shown='';Net.leave()}
  else if(b.dataset.a==='share'){const t={title:'燭影對飲',text:`${Net.nm}找你喝一杯，桌號 ${Web.code}`,url:link()};if(navigator.share)navigator.share(t).catch(()=>{});else navigator.clipboard.writeText(t.url).then(()=>b.textContent='複製好了').catch(()=>b.textContent=t.url)}
  else if(b.dataset.a==='sit'){const c=Web.fixCode($('#code').value);if(c.length!==5){$('#code').focus();return}conf={...conf,me:myName()};save();shown='';Net.sit(c,myName()||'青席')}
  else if(b.dataset.sit){conf={...conf,me:myName()};save();Net.join(b.dataset.sit,myName()||'青席')}});
$('#setup').addEventListener('submit',e=>{e.preventDefault();
  if(mode()==='net'){if(document.activeElement?.id==='code'||Net.web&&invited()){$('#tables [data-a=sit]')?.click();return}
    if(!$('#open').hidden&&!$('#open').disabled)$('#open').click();return}
  const n=[$('#n0').value.trim(),$('#n1').value.trim()],names=n.map((t,i)=>{const a=t.split(/[、,，;；]+/).map(x=>x.trim()).filter(Boolean);return a.length?a:[['紅席'],['青席']][i]});
  if(Net.role)Net.leave();me=null;conf={...conf,v:4,n,names};begin()});
$('#dlgHow').append($('#how').cloneNode(true));$$('#dlgHow [id]').forEach(e=>e.removeAttribute('id'));
const sndText=()=>$('#snd').textContent=mute?'聲音：關':'聲音：開';
$('#more').onclick=()=>{sndText();$('#dlg').showModal()};
$('#back').onclick=()=>$('#dlg').close();
$('#snd').onclick=()=>{mute=!mute;sndText();save()};
$('#lost button').onclick=home;
$('#check').onclick=()=>{$('#dlg').close();endCut();clearTimeout(stageT);doAct(low(),'stop')};
$('#quit').onclick=()=>{$('#dlg').close();home()};

function boot(d){
  const read=k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}};
  const live=!!d?.conf,old=live?d:read(KEY)||read('wineworm-v3')||read('wineworm-v2')||read('wineworm-v1'),c=old?.conf;
  if(c){mute=!!old.mute;$('#n0').value=c.n?.[0]||'';$('#n1').value=c.n?.[1]||'';$('#nm').value=c.me||c.n?.[0]||'';
    const back=()=>{S=old.S;evN=Date.now()%1e9;if(old.me===0){me=0;Net.open(S.names[0][0],old.code)}render()};
    if(old.S?.v===5){conf=c;if(live)back();else{$('#resume').hidden=false;$('#resume').onclick=back}}}
  render();
  Net.start();lobby();
  if(Net.web){const c=Net.lastCode();if(c&&!S)Net.sit(c,myName()||'青席');addEventListener('hashchange',()=>{shown='';lobby()});return}
  const seat=Net.lastSeat();if(seat&&!S){const go=Net.on.change;Net.on.change=()=>{go();if(Net.state==='on'&&!Net.role&&Net.tables().some(t=>t.id===seat&&!t.full)){Net.on.change=go;Net.join(seat,myName()||'青席')}}}
}
const hot=window.claude?.hot;
hot?.snapshot?.(()=>({conf,mute,S:me===1?null:S,me:me===0?0:null}));
if(hot?.ready)hot.ready(boot);else boot(hot?.data);
}
