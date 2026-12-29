# 隨機按一個現在能按的東西。回傳 tap / skip / none / over
TAP = """(giveUp) => {
  const cut = document.querySelector('#cut'), scene = document.querySelector('#scene');
  if (document.querySelector('#game').hidden) return 'none';
  if (!cut.hidden) { cut.click(); return 'skip'; }
  if (!scene.hidden && /clink|show/.test(scene.className)) { scene.click(); return 'skip'; }
  if (!scene.hidden && scene.className === 'end') return 'over';
  const root = scene.hidden ? '.half:not(.top)' : '#scene .sc:not(.top)';
  const never = ['again', 'home', 'unsel', 'cancel', ...(giveUp ? [] : ['give'])];
  const list = [...document.querySelectorAll(`.cup.can, ${root} [data-a]`)].filter(e =>
    e.offsetParent !== null && !e.disabled && !(!scene.hidden && e.closest('.cup')) &&
    !never.includes(e.dataset.a) && !e.classList.contains('off') && !/^等/.test(e.textContent));
  if (!list.length) return 'none';
  list[Math.floor(Math.random() * list.length)].click();
  return 'tap';
}"""
