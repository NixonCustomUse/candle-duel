"""同一支手機模式的測試：隨機亂按打到有人認輸，每一步都檢查排版。

用法：python3 tests/one_phone.py [寬x高] [chromium 或 webkit]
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


async def main():
    async with async_playwright() as p:
        browser = await (p.webkit.launch() if ENGINE == "webkit" else p.chromium.launch(executable_path=os.environ.get("CHROME") or None, args=["--no-sandbox"]))
        q = await (await browser.new_context(viewport=SIZE, has_touch=True)).new_page()
        errors, bad = [], set()
        q.on("pageerror", lambda e: errors.append(str(e)))
        await q.add_init_script("window.FINGER=1")
        await q.goto(PAGE, wait_until="domcontentloaded")
        await q.wait_for_selector("text=連不上線")  # 這裡沒有 Claude 的 room，首頁會說連不上
        bad.update(await q.evaluate(LAYOUT))
        await q.click("[data-a=mode][data-x='1']")
        bad.update(await q.evaluate(LAYOUT))
        await q.click("[data-a=start]")
        idle = reload = 0
        for n in range(6000):
            bad.update(await q.evaluate(LAYOUT))
            if n == 300:  # 重新整理之後，按「接著玩」要回到同一輪
                was = await q.evaluate("JSON.stringify(Candle.M)")
                await q.reload(wait_until="domcontentloaded")
                await q.click("[data-a=resume]")
                assert await q.evaluate("JSON.stringify(Candle.M)") == was, "重新整理後沒接上"
                reload = 1
                continue
            result = await q.evaluate(TAP, n > 700 and random.random() < .02)
            if isinstance(result, list):  # 用手指點那個位置，跟真的手機一樣
                await q.touchscreen.tap(*result)
            await asyncio.sleep(.012)
            idle = idle + 1 if result == "none" else 0
            if idle >= 200:
                raise AssertionError(f"沒得按，卡住了：{await q.evaluate('JSON.stringify(Candle.M)')}")
            if result == "over":
                break
        else:
            raise AssertionError("6000 步還沒分出勝負")
        bad.update(await q.evaluate(LAYOUT))
        assert reload and not errors, errors
        assert not bad, "\n".join(sorted(bad))
        print(f"通過：同一支手機 {ENGINE} {SIZE['width']}x{SIZE['height']}，{n} 步、{await q.evaluate('Candle.S.round')} 輪")
        await browser.close()


asyncio.run(main())
