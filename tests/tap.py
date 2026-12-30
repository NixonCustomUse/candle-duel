# 隨機按一個現在能按的東西。回傳 tap / skip / none / over，或是要用手指點的座標 [x, y]
# 一定從「螢幕上那個位置最上層是誰」去點，被別的圖層蓋住就等於點不到
TAP = """(giveUp) => {
  const at = e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  const reach = e => { const t = document.elementFromPoint(...at(e)); return !!t && e.contains(t); };
  const st = document.querySelector('#stage'), S = Candle.S;
  if (!S) return 'none';
  if (Candle.busy) { st.click(); return 'skip'; }
  if (S.phase === 'over') return 'over';
  const one = q => { const e = document.querySelector(q), ok = !!e && reach(e); if (ok) e.click(); return ok; };
  if (giveUp && one('#ui [data-a=menu]') && one('#sheet [data-a=ask]') && one('#sheet [data-a=quit]')) return 'tap';
  const hold = document.querySelector('.hold');
  if (hold && reach(hold) && !document.querySelector('[data-a=peeked]')) {
    if (window.FINGER) return at(hold);
    hold.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true}));
    if (!document.querySelector('.hold.on')) return 'none';
    window.dispatchEvent(new PointerEvent('pointerup'));
    return 'tap';
  }
  const sheet = document.querySelector('#sheet'), never = ['again', 'home', 'no', 'ask', 'quit', 'mute', 'install'];
  const root = sheet.innerHTML ? '#sheet [data-a]' : '#ui [data-a], #marks [data-a]';
  if (window.FOCUS && sheet.innerHTML) { const x = sheet.querySelector('[data-a=shut]') || sheet.querySelector('.x, .b1'); x.click(); return 'tap'; }
  let list = [...document.querySelectorAll(root)].filter(e => !e.disabled && !never.includes(e.dataset.a) && e.getClientRects().length && reach(e));
  // 選單、說明偶爾才開，不然整局都在看說明
  if (!sheet.innerHTML && Math.random() < (window.FOCUS ? .999 : .95)) list = list.filter(e => !['menu', 'tricks'].includes(e.dataset.a));
  if (!list.length) return 'none';
  const e = list[Math.floor(Math.random() * list.length)];
  if (window.FINGER) return at(e);
  e.click();
  return 'tap';
}"""

# 檢查現在這個畫面：字有沒有超出螢幕、按鈕裡的字有沒有被切掉、上下有沒有擠在一起。回傳問題清單
LAYOUT = """() => {
  if (Candle.busy) return [];
  const bad = [], W = innerWidth, H = innerHeight, at = Candle.S ? Candle.S.phase + (Candle.S.flow ? '/' + Candle.S.flow.type : '') : 'home';
  const txt = e => e.textContent.trim().replace(/\\s+/g, ' ').slice(0, 24);
  for (const e of document.querySelectorAll('#ui *, #marks *, #sheet *')) {
    if (e.closest('svg') || ['STYLE', 'IMG'].includes(e.tagName)) continue;
    const own = [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim());
    if (!own) continue;
    const g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect();
    if (!r.width) continue;
    const scroll = e.closest('.pg');
    if (r.left < 3 || r.right > W - 3 || (!scroll && (r.top < -3 || r.bottom > H + 3))) bad.push(`${at} 超出螢幕：${txt(e)} ${[r.left, r.top, r.right, r.bottom].map(Math.round)}`);
    const b = e.closest('button');
    if (b) { const q = b.getBoundingClientRect(); if (r.left < q.left - 1 || r.right > q.right + 1 || r.top < q.top - 4 || r.bottom > q.bottom + 4) bad.push(`${at} 按鈕裡的字太大：${txt(e)}`); }
  }
  const open = !!document.querySelector('#sheet').innerHTML || !!document.querySelector('#lost');
  for (const e of document.querySelectorAll(open ? '#sheet [data-a], #lost [data-a]' : '#ui [data-a], #marks [data-a], .hold')) {
    if (e.disabled || !e.getClientRects().length || e.closest('.off')) continue;
    const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, t = document.elementFromPoint(x, y);
    if (y > 0 && y < H && !(t && e.contains(t)) && !(e.closest('.pg') && !t?.closest('.pg'))) bad.push(`${at} 點不到：${txt(e) || e.getAttribute('aria-label') || e.className}，被 ${t?.id || t?.className || t?.tagName} 蓋住`);
  }
  for (const p of document.querySelectorAll('#panel, .half')) {
    const k = [...p.children].filter(e => e.getClientRects().length && getComputedStyle(e).position !== 'absolute').map(e => [e, e.getBoundingClientRect()]).sort((a, b) => a[1].top - b[1].top);
    for (let i = 1; i < k.length; i++) if (k[i - 1][1].bottom > k[i][1].top + 3 && k[i][1].height && k[i - 1][1].height) bad.push(`${at} 疊在一起：${txt(k[i - 1][0]) || k[i - 1][0].className} ／ ${txt(k[i][0]) || k[i][0].className} ${Math.round(k[i - 1][1].bottom - k[i][1].top)}`);
    const q = p.getBoundingClientRect(); for (const [e, r] of k) if (r.bottom > q.bottom + 3 || r.top < q.top - 9) bad.push(`${at} 超出下半部：${txt(e) || e.className}`);
    for (const m of p.querySelectorAll('.mid')) { const b = m.getBoundingClientRect(); for (const e of m.children) { const r = e.getBoundingClientRect(); if (r.height && (r.top < b.top - 6 || r.bottom > b.bottom + 6)) bad.push(`${at} 中間塞不下：${txt(e) || e.className} ${Math.round(Math.max(b.top - r.top, r.bottom - b.bottom))}`); } }
  }
  return bad;
}"""
