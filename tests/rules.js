// 規則的固定測試：牌可以一起用、一輪出幾張都行、換酒可以一直換而且一定不一樣、打翻之後還能出牌
// 用法：node tests/rules.js
const fs = require('fs');
const path = require('path');
const { Core } = new Function(fs.readFileSync(path.join(__dirname, '../src/core.js'), 'utf8') + ';return {Core}')();
const mk=h=>{const S=Core.start({names:[['甲'],['乙']]});S.phase='pick';S.turn=0;S.first=0;S.cups=['s3','s1','s5'].map(k=>({k,m:1,by:null,gone:false}));S.p[0].lvl=S.p[1].lvl=30;S.p[0].hand=h;S.p[1].hand=[];S.p[0].coins=99;S.menu=['s1','s3','s5'];return S};
const ok=(c,m)=>{if(!c)throw Error(m);console.log('✓',m)};
const play=(S,c,x)=>{const i=S.p[0].hand.indexOf(c);if(i<0||!Core.act(S,0,'play',i))return false;return x===undefined||Core.act(S,0,'cup',x)};
let S=mk(['kiss','dbl']);ok(play(S,'kiss')&&play(S,'dbl',2),'先吐給你再加倍');Core.act(S,0,'cup',2);Core.act(S,1,'cup',1);Core.act(S,0,'ready');Core.act(S,1,'ready');ok(S.res[0].n===0&&S.res[1].n===21,`5 ×4 全吐過去：我 ${S.res[0].n}，他 ${S.res[1].n}`);
S=mk(['dbl','kiss']);ok(play(S,'dbl',2)&&play(S,'kiss'),'先加倍再吐給你也行');
S=mk(['liver','ice','look','dbl','flip']);ok(play(S,'liver')&&play(S,'ice')&&play(S,'look',0)&&Core.act(S,0,'peeked')&&play(S,'dbl',1)&&play(S,'flip',2)&&Core.act(S,0,'call',0),'一輪連出五張');ok(S.p[0].hand.length===0,'每張都只用一次');
S=mk(['dbl','dbl']);ok(play(S,'dbl',0)&&play(S,'dbl',0)&&S.cups[0].m===16,'兩張加倍可以疊在同一杯（×4 ×4）');
S=mk(['spill','dbl']);ok(play(S,'spill',0)&&S.turn===0&&Core.idle(S),'打翻之後還是我的回合');ok(play(S,'dbl',2)&&S.turn===1,'加倍完沒牌可出，自動換人');
S=mk(['spill','bell']);ok(play(S,'spill',0)&&Core.act(S,0,'done')&&S.turn===1,'打翻後按「不出了」換人');
S=mk([]);S.phase='kind';const c=[];while(Core.act(S,0,'reroll'))c.push(S.p[0].coins);ok(c.length===12,`同一輪連換 ${c.length} 次，花費 ${[99,...c].map((x,i,a)=>i?a[i-1]-x:0).slice(1).join('、')}`);
S=mk(['kiss','kiss']);ok(play(S,'kiss')&&Core.blocked(S,0,'kiss')==='這輪已經用過了','第二張吐給你沒用，不讓你浪費');
S=mk(['both','ice']);play(S,'both');Core.act(S,0,'cup',0);ok(Core.blocked(S,0,'ice')==='選杯前才能出牌','拿了第一杯就不能再出牌');
S=mk([]);S.phase='kind';let same=0;for(let i=0;i<3000;i++){const a=S.cups.map(c=>c.k).sort().join();S.p[0].coins=999;S.p[0].wines=0;Core.act(S,0,'reroll');same+=a===S.cups.map(c=>c.k).sort().join()}ok(same===0,'換 3000 次，沒有一次換到一樣的量');
for(const r of['blind','spirit','curse']){S=mk([]);S.phase='kind';S.rules=[r];for(let i=0;i<300;i++){S.p[0].coins=999;S.p[0].wines=0;if(!Core.act(S,0,'reroll'))throw Error(r)}}ok(1,'有詭計的時候也不會卡住');
S=mk([]);S.phase='kind';S.rules=['arm'];Core.act(S,0,'reroll');{const a=S.cups.map(c=>c.b).sort().join();ok(Core.act(S,0,'reroll')&&S.cups.map(c=>c.b).sort().join()!==a&&S.cups.map(c=>c.k).sort().join()==='s10,s10,water','量被詭計定死的那輪，換酒還是會換到別種酒')}
// 酒和牌
{let bad=0,mix=0;for(let i=0;i<3000;i++){const S=Core.start({names:[['甲'],['乙']]});bad+=new Set(S.cups.map(c=>c.b)).size!==3||S.cups.some(c=>!Core.CARD[c.b]);const v=Core.view(S,1);bad+=v.cups.some((c,j)=>c.b!==S.cups[j].b||c.k);mix+=S.cups[0].k==='s1'&&S.cups[0].b==='dbl'}ok(!bad&&mix>0,'每輪三種不同的酒，兩邊都看得到是什麼酒，看不到要喝多少')}
S=mk([]);S.cups.forEach((c,i)=>c.b=['spill','dbl','kiss'][i]);S.p[1].hand=['ice'];Core.act(S,0,'cup',2);Core.act(S,1,'cup',0);Core.act(S,0,'ready');Core.act(S,1,'ready');ok(S.last.cups[2].b==='kiss','結算記得是哪種酒');Core.act(S,0,'next',S.round);ok(S.p[0].hand.join()==='kiss'&&S.p[1].hand.join()==='ice,spill','喝了哪種酒，就拿到那張牌');
S=mk(['spill']);S.cups.forEach((c,i)=>c.b=['spill','dbl','kiss'][i]);S.p[0].lvl=0;play(S,'spill',0);Core.act(S,0,'done');Core.act(S,1,'cup',1);Core.act(S,1,'ready');Core.act(S,1,'next',S.round);ok(S.p[0].hand.length===0&&S.p[1].hand.join()==='dbl','沒喝就沒有牌');
{const o=Core.start({names:[['甲'],['乙']]});o.v=6;o.cups.forEach(c=>delete c.b);Core.mend(o);ok(o.v===7&&new Set(o.cups.map(c=>c.b)).size===3,'舊的存檔也接得起來')}
// 保密：同一張牌用在不同杯子、硬幣翻出不同結果，對方那邊拿到的資料要一字不差
const seen=(c,x,call,r)=>{const S=mk([c,'ice']);Core.rnd=()=>r;const out=[];const snap=()=>out.push(JSON.stringify(Core.view(S,1)));
  Core.act(S,0,'play',0);snap();Core.act(S,0,'cup',x);snap();if(c==='look')Core.act(S,0,'peeked');if(c==='flip')Core.act(S,0,'call',call);snap();Core.act(S,0,'cup',2);snap();Core.act(S,1,'cup',1);snap();return out.join('\n')};
for(const c of['look','dbl','flip']){const all=[];for(const x of[0,1,2])for(const call of[0,1])for(const r of[.01,.99]){all.push(seen(c,x,call,c==='look'?.99:r))}ok(new Set(all).size===1,`${Core.CARD[c].n}：對方完全看不出動了哪一杯`)}
Core.rnd=Math.random;
S=mk(['dbl','look']);S.p[1].lvl=0;S.p[1].hand=['look'];play(S,'dbl',1);ok(Core.view(S,0).cups[1].m===4&&Core.view(S,1).cups[1].m===1,'自己看得到 ×4，對方看不到');
Core.act(S,0,'cup',0);Core.act(S,1,'play',0);Core.act(S,1,'cup',1);{const v=Core.view(S,1).cups[1];ok(v.k==='s1'&&v.m===4,'對方點火照到那杯，就會發現被加倍過')}
S=mk([]);S.p[0].coins=50;S.phase='kind';Core.act(S,0,'reroll');Core.act(S,0,'reroll');const c1=Core.wineCost(S,0);Core.act(S,0,'pour');Core.act(S,0,'cup',0);Core.act(S,1,'cup',1);Core.act(S,0,'ready');Core.act(S,1,'ready');Core.act(S,0,'next',S.round);ok(c1===4&&Core.wineCost(S,0)===2,'換酒漲到 4，下一輪回到 2');
