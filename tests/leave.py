"""切到別的 app 再回來（網站版）。把其中一支「手機」的網頁整個凍住，跟牽線伺服器的線也默默斷掉
（iPhone 就是這樣，網頁自己不知道），過一陣子再叫醒，看多久接得回來、中間有沒有跳出擋住畫面的東西。

用法：python3 tests/leave.py [寬x高] [docs 資料夾]     需要的東西跟 website.py 一樣
"""
import asyncio
import functools
import http.server
import os
import signal
import subprocess
import sys
import threading
import time
from pathlib import Path

from playwright.async_api import async_playwright

sys.path.insert(0, str(Path(__file__).parent))
from tap import LAYOUT  # noqa: E402

SIZE = dict(zip(("width", "height"), map(int, (sys.argv[1] if len(sys.argv) > 1 else "390x760").split("x"))))
DOCS = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).resolve().parent.parent / "docs"
WEB, SIGNAL, SHOTS = 8124, 9124, os.environ.get("SHOTS")
VIS = "window.__hid=false;Object.defineProperty(document,'hidden',{get:()=>__hid});window.__vis=h=>{__hid=h;document.dispatchEvent(new Event('visibilitychange'))};"
# 兩支手機之間的直連也默默死掉：不能送、收不到、也沒有任何通知
KILL = """{const all=[],P=RTCPeerConnection.prototype,mk=P.createDataChannel;P.createDataChannel=function(...a){const c=mk.apply(this,a);all.push(c);return c};
const R=window.RTCPeerConnection;window.RTCPeerConnection=class extends R{constructor(...a){super(...a);this.addEventListener('datachannel',e=>all.push(e.channel))}};
const D=RTCDataChannel.prototype,on=D.addEventListener;D.addEventListener=function(k,f,o){return on.call(this,k,k==='message'?e=>{this.__dead===2||f(e)}:f,o)};
window.__kill=n=>{for(const c of all.splice(0)){c.__dead=n;c.onclose=c.onerror=null;c.send=()=>{}}}}"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


class Wire:
    """手機和牽線伺服器中間的線。mute() 之後，舊的線看起來還在，但什麼都傳不過去"""

    def __init__(self, port):
        self.port, self.gen = port, 0

    async def start(self):
        self.srv = await asyncio.start_server(self.link, "127.0.0.1", self.port)

    async def link(self, r, w):
        gen = self.gen
        try:
            r2, w2 = await asyncio.open_connection("127.0.0.1", SIGNAL)
        except OSError:
            w.close()
            return

        async def pipe(a, b):
            try:
                while d := await a.read(65536):
                    if gen == self.gen:
                        b.write(d)
                        await b.drain()
                if gen == self.gen:
                    b.close()
            except (OSError, asyncio.CancelledError):
                pass
        await asyncio.gather(pipe(r, w2), pipe(r2, w))

    def mute(self):
        self.gen += 1


class Phone:
    async def boot(self, p, port, url):
        self.wire = Wire(port)
        await self.wire.start()
        self.br = await p.chromium.launch(executable_path=os.environ.get("CHROME") or None, args=["--no-sandbox", "--disable-features=WebRtcHideLocalIpsWithMdns"])
        c = await self.br.new_context(viewport=SIZE, has_touch=True)
        await c.add_init_script(f"window.PEER_OPTS={{host:'localhost',port:{port},path:'/',secure:false}};" + VIS + KILL)
        self.q = await c.new_page()
        self.errors = []
        self.q.on("pageerror", lambda e: self.errors.append(str(e)))
        await self.q.goto(url, wait_until="domcontentloaded")
        s = await self.br.new_browser_cdp_session()
        self.pids = [i["id"] for i in (await s.send("SystemInfo.getProcessInfo"))["processInfo"] if i["type"] == "renderer"]
        return self

    async def leave(self, dead, oneway=False):
        await self.q.evaluate("__vis(true)")
        await asyncio.sleep(.4)
        if dead:
            await self.q.evaluate(f"__kill({1 if oneway else 2})")
        for x in self.pids:
            os.kill(x, signal.SIGSTOP)
        if dead:
            self.wire.mute()

    async def back(self):
        for x in self.pids:
            os.kill(x, signal.SIGCONT)
        await self.q.evaluate("__vis(false)")


LINKED = "()=>Candle.S&&!document.querySelector('#gone')&&!document.querySelector('#lost')"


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
    web = http.server.ThreadingHTTPServer(("", WEB), functools.partial(Quiet, directory=DOCS))
    threading.Thread(target=web.serve_forever, daemon=True).start()
    # 20 秒沒消息，伺服器就當這支手機不在了（真的伺服器是 90 秒）
    srv = subprocess.Popen(os.environ.get("PEERJS", "npx --yes peer@1.0.2").split() + ["--port", str(SIGNAL), "--host", "0.0.0.0", "--alive_timeout", "20000"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    fail, bad = [], set()

    async def shot(q, name):
        bad.update(await q.evaluate(LAYOUT))
        if SHOTS:
            await q.screenshot(path=f"{SHOTS}/{name}.png")

    async def same(a, b, tag):
        """兩邊真的接上了：桌主動一下，客人看得到；客人動一下，桌主也看得到"""
        n = await a.q.evaluate("Candle.poke('S.p[0].coins=(S.p[0].coins+1)%9');Candle.M.p[0].coins")
        try:
            await b.q.wait_for_function("n=>Candle.S.p[0].coins===n&&!Candle.busy", arg=n, timeout=15000)
        except Exception:
            fail.append(f"{tag}：畫面沒有跟上")

    try:
        async with async_playwright() as p:
            await ready(SIGNAL)
            url = f"http://localhost:{WEB}/"
            host, guest = await Phone().boot(p, 9225, url), await Phone().boot(p, 9226, url)
            await host.q.fill("[data-f=me]", "阿凱")
            await host.q.click("[data-a=open]")
            code = (await host.q.inner_text(".inv b", timeout=15000)).strip()

            # 開好桌，切出去傳連結；朋友比我早點開
            await host.leave(True)
            await guest.q.goto(f"{url}#{code}")
            await guest.q.reload(wait_until="domcontentloaded")
            await guest.q.fill("[data-f=me]", "小美")
            await guest.q.click("[data-a=sitcode]")
            await asyncio.sleep(25)
            await shot(guest.q, "l0")
            await host.back()
            await asyncio.sleep(.5)
            if not await host.q.query_selector(".inv b") and not await host.q.evaluate("!!Candle.S"):
                fail.append("回到桌邊，QR code 不見了")
            t = time.time()
            try:
                for x in (host, guest):
                    await x.q.wait_for_function("()=>Candle.S", timeout=40000)
                print(f"開桌後切出去 25 秒，朋友先點了連結：回來後 {time.time() - t:.1f} 秒自動坐下")
            except Exception:
                fail.append("開桌後切出去再回來，朋友坐不下")
                raise
            await asyncio.sleep(4)

            for who, one, other in (("客人", guest, host), ("桌主", host, guest)):
                for secs, dead in ((4, False), (8, True), (25, True), (60, True)):
                    tag = f"{who}切出去 {secs} 秒{'、線也斷了' if dead else ''}"
                    await other.q.wait_for_function("()=>!Candle.busy")
                    await one.leave(dead, secs == 8)  # 8 秒那次只斷一半：收得到、送不出
                    for i in range(secs):
                        await asyncio.sleep(1)
                        if await other.q.query_selector("#lost"):
                            fail.append(f"{tag}：第 {i + 1} 秒，對方整個畫面被蓋住")
                            break
                        if i == 2:
                            await shot(other.q, f"l-{'g' if one is guest else 'h'}{secs}")
                    else:
                        i = secs - 1
                    await asyncio.sleep(secs - 1 - i)
                    t, t0, seen = time.time(), None, set()
                    await one.back()
                    while time.time() - t < 40:
                        ok = True
                        for x, n in ((one, "自己"), (other, "對方")):
                            if await x.q.query_selector("#lost"):
                                seen.add(n)
                            ok = ok and await x.q.evaluate(LINKED)
                        if not ok:
                            t0 = None
                        elif t0 is None:
                            t0 = time.time()
                        if ok and time.time() - t > 2.5:
                            break
                        await asyncio.sleep(.1)
                    else:
                        fail.append(f"{tag}：40 秒還接不回來")
                    if seen:
                        fail.append(f"{tag}：回來後{'、'.join(sorted(seen))}被斷線畫面蓋住")
                    took = (t0 or time.time()) - t
                    await same(host, guest, tag)
                    print(f"{tag}：回來後 {took:.1f} 秒內接上")

            # 兩個人都切出去
            await host.leave(True)
            await guest.leave(True)
            await asyncio.sleep(15)
            await guest.back()
            await asyncio.sleep(4)
            await shot(guest.q, "l-both")
            await guest.q.click("#gone")
            await shot(guest.q, "l-page")
            await guest.q.click("[data-a=stay]")
            # 對方不在也可以先做自己的事，他一回來就生效
            act = await guest.q.query_selector("#ui [data-a=pour]")
            if act:
                await act.click()
            await host.back()
            for x in (host, guest):
                await x.q.wait_for_function(LINKED, timeout=20000)
            if act:
                await host.q.wait_for_function("()=>Candle.M.phase==='pick'", timeout=10000)
            await same(host, guest, "兩人都切出去")
            print("兩人都切出去，也接得回來")

            # 手機記憶體不夠，把頁面關掉又重開
            for who, one in (("客人", guest), ("桌主", host)):
                r = await host.q.evaluate("Candle.M.round")
                t = time.time()
                await one.q.reload(wait_until="domcontentloaded")
                for x in (host, guest):
                    await x.q.wait_for_function(LINKED, timeout=30000)
                assert await host.q.evaluate("Candle.M.round") == r
                await same(host, guest, f"{who}的頁面被系統關掉")
                print(f"{who}的頁面被系統關掉再打開：{time.time() - t:.1f} 秒自己回到桌上")
            fail += host.errors + guest.errors + sorted(bad)
    finally:
        os.killpg(srv.pid, 15)
    print("\n".join(["沒過："] + fail) if fail else "通過")
    sys.exit(bool(fail))


if __name__ == '__main__':
    asyncio.run(main())
