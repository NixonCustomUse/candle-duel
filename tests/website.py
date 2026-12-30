"""網站版的端對端測試：真的用 WebRTC 連兩個互不相通的瀏覽器環境，用桌號坐下，打到有人認輸，
再測重新整理、斷線提示和第三個人闖入。

需要：pip install playwright、playwright install chromium、npx（會用到 npm 的 peer 套件當本機牽線伺服器）
用法：python3 tests/website.py [寬x高]        已裝 Chrome 可用環境變數 CHROME 指定路徑
"""
import asyncio
import functools
import http.server
import os
import random
import subprocess
import sys
import threading
from pathlib import Path

from playwright.async_api import async_playwright

sys.path.insert(0, str(Path(__file__).parent))
from tap import LAYOUT, TAP  # noqa: E402

DOCS = Path(__file__).resolve().parent.parent / "docs"
WEB, SIGNAL = 8123, 9123
SIZE = dict(zip(("width", "height"), map(int, (sys.argv[1] if len(sys.argv) > 1 else "390x760").split("x"))))
URL = f"http://localhost:{WEB}/"
OPTS = f"window.PEER_OPTS={{host:'localhost',port:{SIGNAL},path:'/',secure:false}}"


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


async def end_text(q):
    await q.wait_for_function("()=>Candle.S.phase==='over'&&!Candle.busy")
    return await q.inner_text(".bigt")


async def play(a, b, bad):
    idle = 0
    for n in range(6000):
        q = random.choice((a, b))
        bad.update(await q.evaluate(LAYOUT))
        r = await q.evaluate(TAP, n > 500 and random.random() < .03)
        if isinstance(r, list):  # 用手指點那個位置，跟真的手機一樣
            await q.touchscreen.tap(*r)
        await asyncio.sleep(.02)
        idle = idle + 1 if r == "none" else 0
        assert idle < 250, "兩邊都沒得按，卡住了"
        if r == "over":
            return n
    raise AssertionError("還沒分出勝負")


async def ready(port):
    """牽線伺服器開好了才開始（npx 有時候要先連網路檢查，會很慢）"""
    for _ in range(240):
        try:
            (await asyncio.open_connection("127.0.0.1", port))[1].close()
            return
        except OSError:
            await asyncio.sleep(.5)
    raise RuntimeError("牽線伺服器沒有啟動")


async def main():
    threading.Thread(target=http.server.ThreadingHTTPServer(("", WEB), functools.partial(Quiet, directory=DOCS)).serve_forever, daemon=True).start()
    signal = subprocess.Popen(os.environ.get("PEERJS", "npx --yes peer@1.0.2").split() + ["--port", str(SIGNAL), "--host", "0.0.0.0"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    shots = os.environ.get("SHOTS")
    try:
        async with async_playwright() as p:
            br = await p.chromium.launch(executable_path=os.environ.get("CHROME") or None, args=["--no-sandbox", "--disable-features=WebRtcHideLocalIpsWithMdns"])
            await ready(SIGNAL)
            errors, bad = [], set()

            async def phone():
                c = await br.new_context(viewport=SIZE, device_scale_factor=1.3, has_touch=True)
                await c.add_init_script(OPTS + ';window.FINGER=1')
                q = await c.new_page()
                q.on("pageerror", lambda e: errors.append(str(e)))
                await q.goto(URL, wait_until="domcontentloaded")
                return q

            async def shot(q, name):
                await asyncio.sleep(.6)
                bad.update(await q.evaluate(LAYOUT))
                if shots:
                    await q.screenshot(path=f"{shots}/{name}.png")

            host, guest = await phone(), await phone()
            await host.fill("[data-f=me]", "甲")
            await shot(host, "w0")
            await host.click("[data-a=open]")
            code = (await host.inner_text(".inv b", timeout=15000)).strip()
            await shot(host, "w1")
            await guest.goto(f"{URL}#{code}")
            await guest.reload(wait_until="domcontentloaded")
            await guest.fill("[data-f=me]", "乙")
            await shot(guest, "w2")
            await guest.click("[data-a=sitcode]")
            await guest.wait_for_function("()=>Candle.S", timeout=20000)
            print("用連結坐下了，桌號", code)

            third = await phone()
            await third.click("[data-a=join]")
            await third.fill("[data-f=code]", code)
            await shot(third, "w3")
            await third.click("[data-a=sitcode]")
            await third.wait_for_selector("text=這桌已經有兩個人了", timeout=20000)
            print("第三個人被擋下")
            await third.click("[data-a=join]")
            await third.fill("[data-f=code]", "ZZZZZ")
            await third.click("[data-a=sitcode]")
            await third.wait_for_selector("text=找不到 ZZZZZ", timeout=20000)
            await shot(third, "w4")
            await third.context.close()

            n = await play(host, guest, bad)
            ends = [await end_text(host), await end_text(guest)]
            assert sorted(ends) == ["你贏了", "認輸了"], ends
            print(f"{n} 步打完：桌主「{ends[0]}」客人「{ends[1]}」")

            await guest.click("[data-a=again]")
            await host.wait_for_function("()=>Candle.S.phase!=='over'")
            await guest.reload(wait_until="domcontentloaded")
            await guest.wait_for_function("()=>Candle.S", timeout=20000)
            print("客人重新整理後自動回到桌上")

            # 客人換了一支手機（身分是新的），輸入桌號也要能坐回去
            await guest.context.close()
            await host.wait_for_selector("#gone", timeout=20000)
            assert not await host.query_selector("#lost"), "對方不在的時候，不能把整個畫面蓋住"
            await shot(host, "w5")
            guest = await phone()
            await guest.click("[data-a=join]")
            await guest.fill("[data-f=code]", code)
            await guest.click("[data-a=sitcode]")
            await guest.wait_for_function("()=>Candle.S", timeout=30000)
            await host.wait_for_selector("#gone", state="detached", timeout=20000)
            print("換一支手機也坐得回去")

            await host.reload(wait_until="domcontentloaded")
            await host.wait_for_function("()=>Candle.S", timeout=5000)
            for q in (host, guest):
                await q.wait_for_function("()=>!document.querySelector('#gone')", timeout=20000)
            print("桌主重新整理，自己回到桌上")
            # 網頁本身不能捲，不然整個畫面會被推走
            for q in (host, guest):
                y = await q.evaluate("()=>{scrollTo(300,300);document.body.scrollTo(300,300);const r=document.querySelector('#stage').getBoundingClientRect();return [scrollX,scrollY,Math.round(r.top)]}")
                assert y == [0, 0, 0], f"畫面可以被捲走 {y}"

            await play(host, guest, bad)
            assert not errors, errors
            assert not bad, "\n".join(sorted(bad))
            print("通過")
            await br.close()
    finally:
        os.killpg(signal.pid, 15)  # npx 底下還有一層 node，要整組收掉


asyncio.run(main())
