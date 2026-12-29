"""Claude artifact 版的連線測試：開兩個分頁，用 mock_room.js 假裝 Claude 的 room，隨機打到有人認輸。

需要：pip install playwright，並安裝 Chromium（playwright install chromium）。
用法：python3 tests/two_phones.py
已經裝了 Chrome 的話，可以用環境變數 CHROME 指定執行檔路徑。
"""
import asyncio
import os
import random
import sys
from pathlib import Path

from playwright.async_api import async_playwright

sys.path.insert(0, str(Path(__file__).parent))
from tap import TAP  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
PAGE = (ROOT / "dist" / "claude.html").as_uri()
MOCK = str(ROOT / "tests" / "mock_room.js")

# 客人那個分頁不共用 localStorage，才像真的兩支手機
NO_STORAGE = "Object.defineProperty(window,'localStorage',{value:{getItem:()=>null,setItem(){},removeItem(){}}})"


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=os.environ.get("CHROME") or None, args=["--no-sandbox"])
        ctx = await browser.new_context(viewport={"width": 390, "height": 760})
        await ctx.add_init_script(path=MOCK)
        host, guest = await ctx.new_page(), await ctx.new_page()
        await guest.add_init_script(NO_STORAGE)
        errors = []
        for q in (host, guest):
            q.on("pageerror", lambda e: errors.append(str(e)))
            await q.goto(PAGE, wait_until="domcontentloaded")

        await host.bring_to_front()
        await host.fill("#nm", "甲")
        await host.click("#open")
        await guest.bring_to_front()
        await guest.fill("#nm", "乙")
        await guest.click("[data-sit]")
        await asyncio.sleep(.5)

        idle = 0
        for n in range(5000):
            q = random.choice((host, guest))
            await q.bring_to_front()
            await asyncio.sleep(.02)
            result = await q.evaluate(TAP, random.random() < .08)
            idle = idle + 1 if result == "none" else 0
            assert idle < 100, "兩邊都沒得按，卡住了"
            if result == "over":
                break
        else:
            raise AssertionError("5000 步還沒分出勝負")

        ends = []
        for q in (host, guest):
            await q.bring_to_front()
            await asyncio.sleep(.4)
            ends.append(await q.inner_text(".sc:not(.top) .big"))
        assert sorted(ends) == ["你認輸了", "你贏了"], ends
        assert not errors, errors
        print(f"通過：{n} 步打完，桌主「{ends[0]}」，客人「{ends[1]}」")
        await browser.close()


asyncio.run(main())
