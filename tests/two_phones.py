"""Claude artifact 版的測試：用 mock_room.js 假裝 Claude 的 room，開兩個分頁隨機打到有人認輸，
每一步都檢查排版，並確認對方手牌和蓋著的杯子沒有傳出去。最後測斷線再回來。

需要：pip install playwright，並安裝 Chromium（playwright install chromium）。
用法：python3 tests/two_phones.py [寬x高] [chromium 或 webkit]
已經裝了 Chrome 的話，可以用環境變數 CHROME 指定執行檔路徑。
"""
import asyncio
import functools
import http.server
import json
import os
import random
import sys
import threading
from pathlib import Path

from playwright.async_api import async_playwright

sys.path.insert(0, str(Path(__file__).parent))
from tap import LAYOUT, TAP  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
MOCK = str(ROOT / "tests" / "mock_room.js")
SIZE = dict(zip(("width", "height"), map(int, (sys.argv[1] if len(sys.argv) > 1 else "390x844").split("x"))))
ENGINE = sys.argv[2] if len(sys.argv) > 2 else "chromium"

# 客人那個分頁不共用 localStorage，才像真的兩支手機
NO_STORAGE = "Object.defineProperty(window,'localStorage',{value:{getItem:()=>null,setItem(){},removeItem(){}}})"


def leaks(st):
    """傳給客人（座位 1）的資料裡，有沒有他不該知道的東西"""
    out = []
    if st["phase"] in ("kind", "pick", "cheers"):
        mine, f = st["p"][1]["mem"], st["flow"]
        out += [f"第 {i} 杯" for i, c in enumerate(st["cups"]) if c["k"] and not mine.get(str(i), {}).get("k") or c["b"] and not mine.get(str(i), {}).get("b") or c["m"] > 1 and str(i) not in mine or "x" in c]
        out += ["對方知道什麼"] if st["p"][0]["mem"] else []
        out += ["對方動了哪一杯"] if f and f["by"] == 0 and ("cup" in f or "list" in f) else []
        ev = st.get("ev") or {}
        out += ["動畫資料"] if ev.get("s") == 0 and ev.get("c") in ("look", "dbl", "flip") and {"w", "o", "m"} & set(ev) else []
        out += ["對方的訊息"] if st["note"] and st["note"]["by"] == 0 and st["note"]["me"] else []
    return out + (["對方手牌"] if any(st["p"][0]["hand"]) else [])


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


async def main():
    # 用本機網址開，兩個分頁才能互通（WebKit 不讓 file:// 互通）
    web = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=ROOT / "dist"))
    threading.Thread(target=web.serve_forever, daemon=True).start()
    page = f"http://127.0.0.1:{web.server_port}/claude.html"
    async with async_playwright() as p:
        browser = await (p.webkit.launch() if ENGINE == "webkit" else p.chromium.launch(executable_path=os.environ.get("CHROME") or None, args=["--no-sandbox"]))
        ctx = await browser.new_context(viewport=SIZE, has_touch=True)
        await ctx.add_init_script(path=MOCK)
        errors, bad = [], set()

        async def phone(storage=True):
            q = await ctx.new_page()
            if not storage:
                await q.add_init_script(NO_STORAGE)
            q.on("pageerror", lambda e: errors.append(str(e)))
            q.on("console", lambda m: errors.append(m.text) if m.type == "error" and "ERR_" not in m.text and "Failed to load" not in m.text else None)
            await q.goto(page, wait_until="domcontentloaded")
            return q

        async def sit(q):
            await q.bring_to_front()
            await q.fill("[data-f=me]", "乙")
            await q.click("[data-a=sit]")
            await q.wait_for_function("()=>Candle.S")

        host, guest = await phone(), await phone(False)
        await host.bring_to_front()
        await host.fill("[data-f=me]", "甲")
        await host.click("[data-a=open]")
        await sit(guest)

        idle, spoke = 0, set()
        for n in range(6000):
            q = random.choice((host, guest))
            if ENGINE == "chromium":
                await q.bring_to_front()
            bad.update(await q.evaluate(LAYOUT))
            # 兩支手機放同一桌，同一句不能兩邊一起說
            says = [await x.evaluate("Candle.said") for x in (host, guest)]
            spoke.update(x for x in says if x)
            assert not says[0] or says[0] != says[1], f"兩支手機同時說「{says[0]}」"
            if n == 150:  # 客人整頁關掉再開，要能坐回去接著玩
                before = await host.evaluate("Candle.M.round")
                await guest.close()
                guest = await phone(False)
                await sit(guest)
                assert await guest.evaluate("Candle.S.round") >= before, "回來之後牌局不見了"
                continue
            result = await q.evaluate(TAP, n > 700 and random.random() < .02)
            await asyncio.sleep(.012)
            idle = idle + 1 if result == "none" else 0
            if idle >= 200:
                raise AssertionError(f"兩邊都沒得按，卡住了：{await host.evaluate('JSON.stringify(Candle.M)')}")
            if result == "over":
                break
        else:
            raise AssertionError("6000 步還沒分出勝負")

        ends = []
        for q in (host, guest):
            await q.bring_to_front()
            await q.wait_for_function("()=>Candle.S.phase==='over'&&!Candle.busy")
            ends.append(await q.inner_text(".bigt"))
        assert sorted(ends) == sorted(["認輸了", "你贏了"]), ends
        sent = [json.loads(s) for s in await host.evaluate("window.__sent")]
        assert not [x for s in sent for x in leaks(s)], "傳出去的資料裡有不該給對方看的東西"
        big = await host.evaluate("window.__max")
        assert big < 4000, f"單次傳輸 {big} bytes，太大"
        assert not errors, errors
        assert not bad, "\n".join(sorted(bad))
        print(f"通過：{ENGINE} {SIZE['width']}x{SIZE['height']}，{n} 步、{await host.evaluate('Candle.S.round')} 輪打完，單次最多傳 {big} bytes")
        # 一邊開著「真的認輸？」，另一邊先認輸：那一頁要自己關掉
        await guest.evaluate("document.querySelector('[data-a=again]').click()")
        for q in (host, guest):
            await q.wait_for_function("()=>Candle.S.phase!=='over'&&!Candle.busy")
        await guest.evaluate("document.querySelector('#ui [data-a=menu]').click();document.querySelector('#sheet [data-a=ask]').click()")
        assert "真的認輸" in await guest.inner_text("#sheet")
        await host.evaluate("document.querySelector('#ui [data-a=menu]').click();document.querySelector('#sheet [data-a=ask]').click();document.querySelector('#sheet [data-a=quit]').click()")
        await guest.wait_for_function("()=>Candle.S.phase==='over'&&!Candle.busy")
        assert not await guest.evaluate("document.querySelector('#sheet').innerHTML"), "輸贏畫面被「真的認輸？」蓋住"
        await browser.close()


asyncio.run(main())
