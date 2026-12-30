#!/usr/bin/env python3
"""產生 assets/ 裡的圖示和分享預覽圖。需要 playwright；已裝 Chrome 可用環境變數 CHROME 指定路徑。"""
import asyncio
import os
from pathlib import Path

from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent
GLASS = """<g><clipPath id="g"><path d="M13.5 28L21.5 114H78.5L86.5 28Z"/></clipPath><path d="M11 28L20 131Q21 140 30 140H70Q79 140 80 131L89 28Z" fill="#120b08" opacity=".55"/>
<g clip-path="url(#g)"><path d="M0 48H100V130H0Z" fill="#f3a9ba"/><path d="M0 48H100V55H0Z" fill="#fff" opacity=".4"/><path d="M62 48H100V130H56Z" fill="#8f3a55" opacity=".25"/></g>
<path d="M20.500 114H79.500L78 131Q77 139 69 139H31Q23 139 22 131Z" fill="#efe4cb"/><path d="M58 114H79.500L78 131Q77 139 69 139H54Z" fill="#b89d63"/>
<path d="M11 28L20 131Q21 140 30 140H70Q79 140 80 131L89 28" fill="none" stroke="#efe4cb" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/><path d="M27 60L31 96" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".85"/></g>"""


def icon(k):  # k：杯子佔多大
    return f"""<body style="margin:0"><svg width="512" height="512" viewBox="0 0 512 512" style="display:block"><defs><radialGradient id="r" cx=".5" cy=".5" r=".62"><stop offset="0" stop-color="#8a5324"/><stop offset=".55" stop-color="#3d2413"/><stop offset="1" stop-color="#1a100a"/></radialGradient></defs>
<path d="M0 0H512V512H0Z" fill="url(#r)"/><path d="M0 {256+k*62}H512V512H0Z" fill="#5b3218"/><path d="M0 {256+k*62}H512V{256+k*62+9}H0Z" fill="#b87a3e"/><path d="M0 {256+k*84}H512V512H0Z" fill="#24140c"/><path d="M0 {256+k*84}H512V{256+k*84+8}H0Z" fill="#d39a55"/>
<ellipse cx="256" cy="{256+k*70}" rx="{k*46}" ry="{k*6}" fill="#120b08" opacity=".5"/><g transform="translate({256-50*k} {256-70*k}) scale({k})">{GLASS}</g></svg>"""


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get("CHROME") or None, args=["--no-sandbox"])
        q = await b.new_page(viewport=dict(width=512, height=512))
        out = {}
        for name, k in (("icon-512", 3), ("icon-512-maskable", 2.1)):
            await q.set_content(icon(k))
            await q.screenshot(path=ROOT / "assets" / f"{name}.png")
        for s in (180, 192):
            r = await b.new_page(viewport=dict(width=s, height=s))
            await r.set_content(icon(3).replace('width="512" height="512"', f'width="{s}" height="{s}"', 1))
            await r.screenshot(path=ROOT / "assets" / f"icon-{s}.png")
        # 分享預覽：直接拿遊戲首頁的吧台、招牌和兩杯酒來排
        r = await b.new_page(viewport=dict(width=1200, height=630))
        await r.goto((ROOT / "dist" / "claude.html").as_uri())
        await r.evaluate("""async g=>{await document.fonts.ready;const s=Scenes.sign,a=ART.lit;
          document.body.innerHTML=`<div style="position:relative;width:1200px;height:630px;overflow:hidden;background:#120b08"><img src="${a}" style="position:absolute;left:-60px;top:-660px;width:1320px;height:2857px;filter:blur(1px) brightness(.62)">
          <div style="position:absolute;left:0;top:0;width:1200px;height:630px;background:radial-gradient(circle at 50% 40%,transparent 30%,rgb(18 11 8/.75))"></div>
          <div style="position:absolute;left:210px;top:-150px;width:390px;height:844px;transform:scale(2);transform-origin:0 0">${s}</div>
          <div style="position:absolute;left:0;right:0;top:575px;height:60px;background:#7a4a26;border-top:7px solid #b87a3e"></div>
          <svg width="1200" height="630" style="position:absolute;inset:0"><ellipse cx="475" cy="590" rx="95" ry="12" opacity=".45"/><ellipse cx="725" cy="590" rx="95" ry="12" opacity=".45"/><g transform="translate(385 338) scale(1.8)">${g}</g><g transform="translate(635 338) scale(1.8)">${g}</g></svg></div>`;await document.querySelector('img').decode()}""", GLASS)
        await asyncio.sleep(.3)
        await r.screenshot(path=ROOT / "assets" / "og.png")
        await b.close()


asyncio.run(main())
