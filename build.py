#!/usr/bin/env python3
"""把 src/ 組成兩份成品。用法：python3 build.py

docs/             網站（GitHub Pages 用）。用桌號和 QR code 連線，不用帳號
dist/claude.html  放在 Claude artifact 上的單一檔案，用 Claude 的 room 連線
"""
import base64
import hashlib
import json
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).parent
SRC, DOCS, DIST = ROOT / "src", ROOT / "docs", ROOT / "dist"


def read(name):
    return (SRC / name).read_text(encoding="utf-8")


def page(keep):
    """只留下 keep（site 或 claude）那一份的區塊"""
    drop = "claude" if keep == "site" else "site"
    html = re.sub(rf"<!--{drop}-->.*?<!--/{drop}-->\n", "", read("page.html"), flags=re.S)
    html = html.replace("/*FONT*/", read("font.css"))
    return re.sub(rf"<!--/?{keep}-->\n", "", html)


def art():
    """吧台的兩張底圖直接放進檔案裡"""
    pic = lambda n: "data:image/webp;base64," + base64.b64encode((ROOT / "design" / n).read_bytes()).decode()
    return f'<script>\nconst ART={{lit:"{pic("bar-lit.webp")}",dark:"{pic("bar-dark.webp")}"}};\n</script>\n'


def scripts(names):
    return "\n".join(f"<script>\n{read(n + '.js')}</script>" for n in names)


DOCS.mkdir(exist_ok=True)
DIST.mkdir(exist_ok=True)

claude = page("claude") + art() + scripts(["scenes", "core", "bot", "net", "ui", "voice"]) + "\n</body>\n</html>\n"
(DIST / "claude.html").write_text(claude, encoding="utf-8")

vendor = '<script src="vendor/peerjs.min.js"></script>\n<script src="vendor/qrcode.js"></script>\n'
site = page("site") + vendor + art() + scripts(["scenes", "core", "bot", "web", "net", "site", "ui", "voice"]) + "\n</body>\n</html>\n"
(DOCS / "index.html").write_text(site, encoding="utf-8")
shutil.copytree(ROOT / "vendor", DOCS / "vendor", dirs_exist_ok=True)
for f in (ROOT / "assets").glob("*.png"):
    shutil.copy(f, DOCS / f.name)
(DOCS / "manifest.webmanifest").write_text(json.dumps({
    "name": "燭影對飲", "short_name": "燭影對飲", "description": "兩個人的拼酒遊戲",
    "lang": "zh-Hant", "start_url": "./", "scope": "./", "display": "standalone",
    "orientation": "portrait", "background_color": "#120b08", "theme_color": "#120b08",
    "icons": [
        {"src": "icon-192.png", "sizes": "192x192", "type": "image/png"},
        {"src": "icon-512.png", "sizes": "512x512", "type": "image/png"},
        {"src": "icon-512-maskable.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"},
    ],
}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
build = hashlib.sha256(site.encode()).hexdigest()[:10]
(DOCS / "sw.js").write_text(read("sw.js").replace("candle-duel-BUILD", "candle-duel-" + build), encoding="utf-8")
(DOCS / ".nojekyll").write_text("")
print("docs/index.html", len(site.encode()), "bytes；dist/claude.html", len(claude.encode()), "bytes")
