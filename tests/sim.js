// 規則引擎的隨機對局測試：確認不會卡死、數值合法，並印出每輪平均喝多少。
// 用法：node tests/sim.js
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../src/core.js'), 'utf8');
const Core = new Function(src + ';return Core')();

const any = a => a[Math.floor(Math.random() * a.length)];
const chance = p => Math.random() < p;

function check(S) {
  for (const p of S.p) {
    if (p.lvl < 0 || !Number.isInteger(p.lvl) || p.coins < 0 || p.hand.length > 7) throw Error('數值不合法 ' + JSON.stringify(S));
  }
  const taken = S.p.flatMap(p => p.cups);
  if (new Set(taken).size !== taken.length) throw Error('同一杯被拿兩次 ' + JSON.stringify(S));
}

// 傳給對方手機的畫面不能帶出蓋著的杯子或對方手牌
function checkView(S) {
  for (const seat of [0, 1]) {
    const v = Core.view(S, seat);
    if (v.p[1 - seat].hand.some(c => c !== null)) throw Error('手牌外洩');
    if (S.phase !== 'pick' && S.phase !== 'cheers') continue;
    v.cups.forEach((c, i) => {
      const peeking = S.flow?.type === 'peek' && S.flow.by === seat && S.flow.list.includes(i);
      if (c.k && !c.gone && !c.open && !peeking) throw Error('蓋著的杯子外洩');
    });
  }
}

function step(S) {
  const f = S.flow;
  if (f?.type === 'aim') {
    const cups = [0, 1, 2].filter(i => Core.canAim(S, i));
    return cups.length && chance(.95) ? Core.act(S, f.by, 'cup', any(cups)) : Core.act(S, f.by, 'cancel');
  }
  if (f?.type === 'peek') return Core.act(S, f.by, 'peeked');
  switch (S.phase) {
    case 'pick': {
      const s = S.turn;
      if (chance(.1)) Core.act(S, s, 'reroll');
      const playable = S.p[s].hand.map((c, i) => i).filter(i => !Core.blocked(S, s, S.p[s].hand[i]));
      if (playable.length && chance(.4)) return Core.act(S, s, 'play', any(playable));
      return Core.act(S, s, 'cup', any([0, 1, 2].filter(i => Core.canPick(S, i))));
    }
    case 'cheers': return Core.act(S, S.p[0].ready ? 1 : 0, 'ready');
    case 'reveal': return Core.act(S, S.p[0].ready ? 1 : 0, 'next');
    case 'discard': return Core.act(S, S.p[0].hand.length > Core.HAND ? 0 : 1, 'toss', 0);
    case 'rule':
      if (chance(.3)) Core.act(S, S.turn, 'swap');
      return Core.act(S, S.turn, 'accept');
  }
}

const GAMES = 3000, ROUNDS = 20;
let drunk = 0, rounds = 0;
for (let g = 0; g < GAMES; g++) {
  const S = Core.start({ names: [['甲'], ['乙']] });
  let n = 0;
  while (S.phase !== 'over') {
    if (++n > 3000) throw Error('卡住了 ' + JSON.stringify(S));
    if (S.phase === 'reveal' && S.round >= ROUNDS) { Core.act(S, any([0, 1]), any(['quit', 'stop'])); continue; }
    if (!step(S)) throw Error('動作被拒絕 ' + JSON.stringify(S));
    check(S);
    checkView(S);
  }
  drunk += S.p[0].lvl + S.p[1].lvl;
  rounds += S.round * 2;
}
console.log(`通過：${GAMES} 局，每局 ${ROUNDS} 輪，平均每人每輪 ${(drunk / rounds).toFixed(1)} 口`);
