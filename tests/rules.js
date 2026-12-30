// 規則的固定測試：牌可以一起用、一輪出幾張都行、換酒可以一直換而且一定不一樣、打翻之後還能出牌
// 用法：node tests/rules.js
const fs = require('fs');
const path = require('path');
const { Core } = new Function(fs.readFileSync(path.join(__dirname, '../src/core.js'), 'utf8') + ';return {Core}')();
const mk=h=>{const S=Core.start({names:[['甲'],['乙']]});S.phase='pick';S.turn=0;S.first=0;S.cups=['s3','s1','s5'].map(k=>({k,m:1,by:null,gone:false,open:false}));S.p[0].lvl=S.p[1].lvl=30;S.p[0].hand=h;S.p[1].hand=[];S.p[0].coins=99;return S};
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
S=mk([]);S.phase='kind';let same=0;for(let i=0;i<3000;i++){const a=S.cups.map(c=>c.k).sort().join();S.p[0].coins=999;S.p[0].wines=0;Core.act(S,0,'reroll');same+=a===S.cups.map(c=>c.k).sort().join()}ok(same===0,'換 3000 次，沒有一次換到一樣的');
for(const r of['blind','spirit','curse']){S=mk([]);S.phase='kind';S.rules=[r];for(let i=0;i<300;i++){S.p[0].coins=999;S.p[0].wines=0;if(!Core.act(S,0,'reroll'))throw Error(r)}}ok(1,'有詭計的時候也不會卡住');
S=mk([]);S.phase='kind';S.rules=['arm'];ok(!Core.act(S,0,'reroll')&&S.p[0].coins===99,'酒被定死的那輪不收錢');
