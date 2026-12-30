#!/usr/bin/env python3
"""把遊戲用到的字從 Noto Serif TC 裁出來，放進 src/font.css。遊戲裡加了新的字就再跑一次。

用法：python3 design/font.py 字型資料夾
字型：npm pack @expo-google-fonts/noto-serif-tc（SIL Open Font License）
需要：pip install fonttools brotli
"""
import base64
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
src = Path(sys.argv[1])
text = "".join((ROOT / "src" / f).read_text(encoding="utf-8") for f in ("core.js", "bot.js", "ui.js", "scenes.js", "page.html", "net.js", "web.js", "site.js"))
keep = {c for c in text if ord(c) > 0x2000} | {chr(i) for i in range(32, 127)} | set("×−·…—")
out = []
for w, f in ((900, "900Black/NotoSerifTC_900Black.ttf"), (700, "700Bold/NotoSerifTC_700Bold.ttf")):
    with tempfile.TemporaryDirectory() as d:
        t, o = Path(d) / "t.txt", Path(d) / "o.woff2"
        t.write_text("".join(sorted(keep)), encoding="utf-8")
        subprocess.run([sys.executable, "-m", "fontTools.subset", str(src / f), f"--text-file={t}", "--flavor=woff2", f"--output-file={o}", "--layout-features=palt,halt,vert"], check=True)
        b = o.read_bytes()
    print(w, len(keep), "字", len(b) // 1024, "KB")
    out.append(f"@font-face{{font-family:'Candle TC';font-weight:{w};font-display:block;src:url(data:font/woff2;base64,{base64.b64encode(b).decode()}) format('woff2')}}")
(ROOT / "src" / "font.css").write_text("\n".join(out) + "\n", encoding="utf-8")
