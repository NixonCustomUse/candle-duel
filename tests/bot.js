// 單人模式的對手：打很多局，確認酒保不會出錯、不會卡住，而且亂按的人幾乎贏不了他。
// 用法：node tests/bot.js
const fs = require('fs');
const path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, '../src', f), 'utf8');
const { Core, Bot } = new Function(read('core.js') + read('bot.js') + ';return {Core,Bot}')();
const any = a => a[Math.floor(Math.random() * a.length)];

// 坐在你這邊的人：亂按
function human(S) {
  const p = S.p[0], f = S.flow, l = [];
  if (S.phase === 'reveal') return ['next', S.round];
  if (S.phase === 'rule' && S.turn === 0) return ['accept'];
  if (S.phase === 'kind' && S.turn === 0) return ['pour'];
  if (S.phase === 'cheers' && p.cups.length && !p.ready) return ['ready'];
  if (S.phase !== 'pick') return null;
  if (f) return f.by !== 0 ? null : f.type === 'aim' ? ['cup', any([0, 1, 2].filter(i => Core.canAim(S, i)))] : f.type === 'call' ? ['call', any([0, 1])] : ['peeked'];
  if (Core.over(S, 0)) return ['toss', 0];
  if (S.turn !== 0) return null;
  if (p.skip) return ['done'];
  p.hand.forEach((c, i) => { if (!Core.blocked(S, 0, c)) l.push(['play', i]); });
  if (l.length && Math.random() < .5) return any(l);
  return ['cup', any([0, 1, 2].filter(i => Core.canPick(S, i)))];
}

const N = 300, used = {}, sum = { round: 0, you: 0, bot: 0, win: 0 };
for (let g = 0; g < N; g++) {
  const S = Core.start({ names: [['你'], ['酒保']], limit: Bot.LIMIT }), b = Bot.fresh();
  let n = 0;
  while (S.phase !== 'over') {
    if (++n > 5000) throw Error('打不完 ' + JSON.stringify(S));
    const a = Bot.next(Core.view(S, 1), b), h = human(S);
    if (!a && !h) throw Error('兩邊都沒事做 ' + JSON.stringify(S));
    if (a && (!h || Math.random() < .5)) {
      if (a.k === 'play') used[S.p[1].hand[a.x]] = (used[S.p[1].hand[a.x]] || 0) + 1;
      if (!(a.wait > 0) || !Core.act(S, 1, a.k, a.x)) throw Error(`酒保做了不能做的事 ${JSON.stringify(a)} ${JSON.stringify(S)}`);
    } else if (!Core.act(S, 0, ...h)) throw Error('測試的人按錯 ' + h);
  }
  if (S.gave || Math.max(S.p[0].lvl, S.p[1].lvl) < Bot.LIMIT || S.p[S.loser].lvl <= S.p[1 - S.loser].lvl) throw Error('輸贏判錯 ' + JSON.stringify(S));
  sum.round += S.round - 1; sum.you += S.p[0].lvl; sum.bot += S.p[1].lvl; sum.win += S.loser === 1;
}
const f = x => (x / N).toFixed(1);
console.log(`通過：${N} 局，平均 ${f(sum.round)} 輪；亂按的人贏 ${sum.win} 局，醉酒度平均 ${f(sum.you)}，酒保 ${f(sum.bot)}`);
console.log('他出過的牌：', Object.entries(used).map(([k, v]) => `${Core.CARD[k].n} ${f(v)}`).join('、'));
if (Object.keys(used).length < 10) throw Error('有牌從來不出');
if (sum.win > N * .1) throw Error('酒保太弱了');
