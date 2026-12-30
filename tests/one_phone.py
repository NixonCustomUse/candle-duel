"""同一支手機和單人模式的測試：隨機亂按打到有人認輸，每一步都檢查排版。

用法：python3 tests/one_phone.py [寬x高] [chromium 或 webkit] [solo]
"""
import asyncio
import os
import random
import sys
from pathlib import Path

from playwright.async_api import async_playwright

sys.path.insert(0, str(Path(__file__).parent))
from tap import LAYOUT, TAP  # noqa: E402

PAGE = (Path(__file__).resolve().parent.parent / "dist" / "claude.html").as_uri()
SIZE = dict(zip(("width", "height"), map(int, (sys.argv[1] if len(sys.argv) > 1 else "390x844").split("x"))))
ENGINE = sys.argv[2] if len(sys.argv) > 2 else "chromium"
SOLO = "solo" in sys.argv  # 跟酒保喝


async def main():
    async with async_playwright() as p:
        browser = await (p.webkit.launch() if ENGINE == "webkit" else p.chromium.launch(executable_path=os.environ.get("CHROME") or None, args=["--no-sandbox"]))
        q = await (await browser.new_context(viewport=SIZE, has_touch=True)).new_page()
        errors, bad = [], set()
        q.on("pageerror", lambda e: errors.append(str(e)))
        await q.add_init_script("window.FINGER=1" + (";window.FOCUS=1" if SOLO else ""))
        await q.goto(PAGE, wait_until="domcontentloaded")
        await q.wait_for_selector("text=連不上線")  # 這裡沒有 Claude 的 room，首頁會說連不上
        bad.update(await q.evaluate(LAYOUT))
        await q.click(f"[data-a=mode][data-x='{2 if SOLO else 1}']")
        bad.update(await q.evaluate(LAYOUT))
        await q.click("[data-a=start]")
        if SOLO:  # 從 120 開始，不用等二十幾輪
            await q.evaluate("Candle.poke('S.p.forEach(p=>p.lvl=120)')")
        idle = reload = 0
        for n in range(20000):
            bad.update(await q.evaluate(LAYOUT))
            if n == 300:  # 重新整理之後，要自己回到同一輪
                was = await q.evaluate("Candle.M.round" if SOLO else "JSON.stringify(Candle.M)")
                await q.reload(wait_until="domcontentloaded")
                await q.wait_for_function("()=>Candle.M")
                now = await q.evaluate("Candle.M.round" if SOLO else "JSON.stringify(Candle.M)")
                assert now >= was if SOLO else now == was, "重新整理後沒接上"
                reload = 1
                continue
            result = await q.evaluate(TAP, not SOLO and n > 700 and random.random() < .02)
            if isinstance(result, list):  # 用手指點那個位置，跟真的手機一樣
                await q.touchscreen.tap(*result)
            await asyncio.sleep(.012)
            idle = idle + 1 if result == "none" else 0
            if idle >= (900 if SOLO else 200):  # 酒保要想一下
                raise AssertionError(f"沒得按，卡住了：{await q.evaluate('JSON.stringify(Candle.M)')}")
            if result == "over":
                break
        else:
            raise AssertionError("20000 步還沒分出勝負")
        bad.update(await q.evaluate(LAYOUT))
        assert reload and not errors, errors
        assert not bad, "\n".join(sorted(bad))
        print(f"通過：{'單人，' + await q.inner_text('.bigt') if SOLO else '同一支手機'} {ENGINE} {SIZE['width']}x{SIZE['height']}，{n} 步、{await q.evaluate('Candle.S.round')} 輪")
        await browser.close()


asyncio.run(main())
