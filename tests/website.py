"""網站版的端對端測試：真的用 WebRTC 連兩個互不相通的瀏覽器環境，用桌號坐下，打到有人認輸，
再測重新整理、斷線提示和第三個人闖入。

需要：pip install playwright、playwright install chromium、npx（會用到 npm 的 peer 套件當本機牽線伺服器）
用法：python3 tests/website.py        已裝 Chrome 可用環境變數 CHROME 指定路徑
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
from tap import TAP  # noqa: E402

DOCS = Path(__file__).resolve().parent.parent / "docs"
WEB, SIGNAL = 8123, 9123
URL = f"http://localhost:{WEB}/"
OPTS = f"window.PEER_OPTS={{host:'localhost',port:{SIGNAL},path:'/',secure:false}}"


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


async def end_text(q):
    await q.bring_to_front()
    await asyncio.sleep(.5)
    return await q.inner_text(".sc:not(.top) .big")


async def play(a, b):
    idle = 0
    for n in range(6000):
        q = random.choice((a, b))
        r = await q.evaluate(TAP, random.random() < .08)
        await asyncio.sleep(.02)
        idle = idle + 1 if r == "none" else 0
        assert idle < 150, "兩邊都沒得按，卡住了"
        if r == "over":
            return n
    raise AssertionError("還沒分出勝負")


async def main():
    threading.Thread(target=http.server.ThreadingHTTPServer(("", WEB), functools.partial(Quiet, directory=DOCS)).serve_forever, daemon=True).start()
    signal = subprocess.Popen(os.environ.get("PEERJS", "npx --yes peer@1.0.2").split() + ["--port", str(SIGNAL), "--host", "0.0.0.0"], stdout=subprocess.DEVNULL)
    shots = os.environ.get("SHOTS")
    try:
        async with async_playwright() as p:
            br = await p.chromium.launch(executable_path=os.environ.get("CHROME") or None, args=["--no-sandbox", "--disable-features=WebRtcHideLocalIpsWithMdns"])
            await asyncio.sleep(3)
            errors = []

            async def phone():
                c = await br.new_context(viewport={"width": 390, "height": 760}, device_scale_factor=1.3)
                await c.add_init_script(OPTS)
                q = await c.new_page()
                q.on("pageerror", lambda e: errors.append(str(e)))
                await q.goto(URL, wait_until="domcontentloaded")
                return q

            host, guest = await phone(), await phone()
            await host.fill("#nm", "甲")
            await host.click("#open")
            code = await host.inner_text(".code", timeout=15000)
            if shots:
                await asyncio.sleep(.6)
                await host.screenshot(path=f"{shots}/w1.png")
            await guest.goto(f"{URL}#{code}")
            await guest.reload(wait_until="domcontentloaded")
            await guest.fill("#nm", "乙")
            assert await guest.input_value("#code") == code, "連結沒有帶入桌號"
            if shots:
                await guest.screenshot(path=f"{shots}/w2.png")
            await guest.click("[data-a=sit]")
            await guest.wait_for_selector("#game:not([hidden])", timeout=20000)
            print("坐下了，桌號", code)
            if shots:
                await asyncio.sleep(.8)
                await guest.screenshot(path=f"{shots}/w3.png")

            third = await phone()
            await third.fill("#code", code)
            await third.click("[data-a=sit]")
            await third.wait_for_selector("text=這桌已經有兩個人了", timeout=20000)
            print("第三個人被擋下")
            await third.context.close()

            n = await play(host, guest)
            ends = [await end_text(host), await end_text(guest)]
            assert sorted(ends) == ["你認輸了", "你贏了"], ends
            print(f"{n} 步打完：桌主「{ends[0]}」客人「{ends[1]}」")

            await guest.click(".sc:not(.top) [data-a=again]")
            await host.wait_for_selector("#scene", state="hidden")
            await guest.reload(wait_until="domcontentloaded")
            await guest.wait_for_selector("#game:not([hidden])", timeout=20000)
            print("客人重新整理後自動回到桌上")

            await host.reload(wait_until="domcontentloaded")
            await guest.wait_for_selector("#lost:not([hidden])", timeout=20000)
            await host.click("#resume")
            await guest.wait_for_selector("#lost", state="hidden", timeout=40000)
            print("桌主重新整理，按「接著玩」後恢復連線")

            await play(host, guest)
            assert not errors, errors
            print("通過")
            await br.close()
    finally:
        signal.terminate()


asyncio.run(main())
