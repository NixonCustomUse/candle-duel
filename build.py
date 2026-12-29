#!/usr/bin/env python3
"""把 src/ 組成單一檔案 index.html。用法：python3 build.py"""
from pathlib import Path

ROOT = Path(__file__).parent
SRC = ROOT / "src"

parts = [(SRC / "page.html").read_text(encoding="utf-8")]
for name in ("core", "net", "hands", "ui"):
    tag = f'<script id="{name}">' if name != "ui" else "<script>"
    parts.append(f"{tag}\n{(SRC / f'{name}.js').read_text(encoding='utf-8')}</script>\n")
(ROOT / "index.html").write_text("\n".join(parts) + "</body>\n</html>\n", encoding="utf-8")
print("index.html", (ROOT / "index.html").stat().st_size, "bytes")
