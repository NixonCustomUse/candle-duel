#!/usr/bin/env python3
"""把設計稿（boards/ 裡的畫面）變成遊戲用的動畫零件 src/scenes.js。

改了設計稿之後，把新的 .html 放進 boards/ 再跑一次：python3 design/extract.py
每個零件的 class、id、動畫名稱都會加上自己的字首，放在一起不會互相干擾。
{{名稱}} 是遊戲執行時才填進去的東西（杯子位置、口數、名字）。
"""
import json
import re
from pathlib import Path

from kids import board, kids

HERE = Path(__file__).parent
KEEP = {"fm", "tf", "fk"}  # 燭火由遊戲本身提供
LIT, DARK = "/_blob/2142dd4ffc6d4e04e48ecf53d5f6ade7", "/_blob/fc34b841c517eb3592999c5e0d5d4a42"


def rules(css):
    out, i = [], 0
    while True:
        a = css.find("{", i)
        if a < 0:
            return out
        d, b = 1, a + 1
        while d:
            d += {"{": 1, "}": -1}.get(css[b], 0)
            b += 1
        out.append((css[i:a].strip(), css[a + 1:b - 1]))
        i = b


def pack(key, html, css, tail=""):
    """只留下用得到的樣式，並把名稱加上字首"""
    p = key + "-"
    used = {c for m in re.findall(r'class="([^"]*)"', html) for c in m.split()}
    R = rules(css)
    frames = {s.split()[1]: b for s, b in R if s.startswith("@keyframes")}
    keep = []
    for s, b in R:
        if s.startswith("@") or s in ("body", "a", "a:hover"):
            continue
        sel = [x.strip() for x in s.split(",")]
        sel = [x for x in sel if (c := re.findall(r"\.([\w-]+)", x)) and all(k in used and k not in KEEP for k in c)]
        if sel:
            keep.append((sel, b))
    names = lambda t: {n for v in re.findall(r"animation(?:-name)?:\s*([^;\"}]+)", t) for n in re.findall(r"[A-Za-z_][\w-]*", v)}
    need = {n for _, b in keep for n in names(b)} | names(html)
    need = {n for n in need if n in frames and n not in KEEP}

    def anim(m):
        return m[1] + re.sub(r"[A-Za-z_][\w-]*", lambda q: p + q[0] if q[0] in need else q[0], m[2])

    fix = lambda t: re.sub(r"(animation(?:-name)?:\s*)([^;\"}]+)", anim, t)
    cl = {c for sel, _ in keep for x in sel for c in re.findall(r"\.([\w-]+)", x)}
    out = "".join(",".join(re.sub(r"\.([\w-]+)", rf".{p}\1", x) for x in sel) + "{" + fix(b) + "}" for sel, b in keep)
    out += "".join(f"@keyframes {p}{n}{{{frames[n]}}}" for n in sorted(need))
    ids = set(re.findall(r'\bid="([^"]+)"', html))
    html = re.sub(r'class="([^"]*)"', lambda m: 'class="' + " ".join(p + c if c in cl else c for c in m[1].split()) + '"', html)
    html = fix(html)
    for i in ids:
        html = html.replace(f'id="{i}"', f'id="{p}{i}"').replace(f"url(#{i})", f"url(#{p}{i})").replace(f'href="#{i}"', f'href="#{p}{i}"')
    html = html.replace(LIT, "{{lit}}").replace(DARK, "{{dark}}")
    return {"css": re.sub(r"\s*\n\s*", "", out) + tail.replace("~", p), "html": re.sub(r">\s*\n\s*<", "><", html)}


def one(t, a, b, n=1):
    assert t.count(a) == n, (a[:90], t.count(a))
    return t.replace(a, b)


def load(name):
    return board(HERE / "boards" / f"{name}.html")


def fills(g):
    """fill="var(...)" 要寫在 style 裡才會生效"""
    def tag(m):
        s = m[0]
        f = re.search(r' fill="(var\([^"]*\))"', s)
        if not f:
            return s
        s = s.replace(f[0], "")
        return s.replace('style="', f'style="fill: {f[1]}; ', 1) if 'style="' in s else re.sub(r"^<(\w+)", rf'<\1 style="fill: {f[1]}"', s)
    return re.sub(r"<[a-z][^>]*>", tag, g)


S = {}
# ---------- 十張手牌 ----------
css, k = load("C00Look")
svg, head = k[3], k[3][:k[3].index(">") + 1]
inner = kids(svg[len(head):svg.rindex("</svg>")])
assert "translate(51 " in inner[0] and "translate(285 " in inner[1] and "translate(195 460)" in inner[2]
css = re.sub(r"\.ft,\.fb,\.fc,\.fh,\.num\{[^}]*\}\s*\.fb\{[^}]*\}\.fc\{[^}]*\}\.fh\{[^}]*\}\.num\{[^}]*\}", ".ft{stop-color:var(--ft)}.fb{stop-color:var(--fb)}.fc{stop-color:var(--fc)}.fh{stop-color:var(--fh)}", css)
assert "var(--ft)" in css
body = re.sub(r'(<stop class="f[tbch]"[^>]*?) stop-color="[^"]*"', r"\1", "".join(inner[2:]))
lab = k[4][:k[4].index(">") + 1].replace("left: 115px", "left: calc(115px + {{dx}}px)")
S["look"] = dict(d=4.6, **pack("look", f'{head}<g transform="translate({{{{dx}}}} 0)">{body}</g></svg>{lab}{{{{label}}}}</div>', css))

css, k = load("C01Both")
S["both"] = dict(d=5.2, **pack("both", k[3], css))
css, k = load("C02Ice")
S["ice"] = dict(d=4.8, **pack("ice", k[3], css))
css, k = load("C03Spill")
S["spill"] = dict(d=4.4, **pack("spill", k[3], css))
css, k = load("C04Flip")
S["flip"] = dict(d=9, **pack("flip", one(k[3], 'fill="#fff">10<', 'fill="#fff">{{ten}}<'), css))

css, k = load("C05Wash")
h = []
for i, x in enumerate(k[4:10]):
    q, new = divmod(i, 2)
    if new:
        x = re.sub(r'(<svg[^>]*viewBox="0 0 44 44"[^>]*>).*?</svg>', lambda m: m[1] + f"{{{{n{q}}}}}</svg>", x, flags=re.S)
        assert f"{{{{n{q}}}}}" in x
    else:
        x, c = re.subn(r'(<g transform="translate\(16 29\) scale\(1\.045\)">).*?</g>(?=</g>)', lambda m: m[1] + f"{{{{o{q}}}}}</g>", x, flags=re.S)
        assert c >= 1, c
    h.append(x)
S["wash"] = dict(d=4.2, **pack("wash", "".join(h) + k[10], css))

css, k = load("C06Liver")
S["liver"] = dict(d=5.2, **pack("liver", k[3] + one(k[4], "天使喝 1 口", "{{label}}"), css))
css, k = load("C07Dbl")
# 設計稿畫的是一杯變兩杯；遊戲裡翻幾倍就變出幾杯，所以只留一杯當範本，位置交給 --dx
svg = kids(k[3][k[3].index(">") + 1:k[3].rindex("</svg>")])
two = [i for i, x in enumerate(svg) if re.search(r"animation-name: c[lr]\b", x[:200])]
assert len(two) == 2, two
cup = one(one(svg[two[0]], "translate(36px,0)", "translate(var(--dx),0)"), 'class="t"', 'class="t" data-cup="1"')
svg = "".join(cup if i == two[0] else "" if i == two[1] else x for i, x in enumerate(svg))
css = one(css, "@keyframes cr{0%,43%{transform:none}53%,92%{transform:translate(36px,0)}", "@keyframes cr{0%,43%{transform:none}53%,92%{transform:translate(var(--dx),0)}")
S["dbl"] = dict(d=4.8, **pack("dbl", k[3][:k[3].index(">") + 1] + svg + "</svg>" + one(k[4], "× 2", "{{label}}"), css))
css, k = load("C08Bell")
S["bell"] = dict(d=6, **pack("bell", k[3] + one(k[4], "小美喝兩杯", "{{label}}"), css))
css, k = load("C09Kiss")
S["kiss"] = dict(d=5.2, **pack("kiss", k[3] + one(k[4], "你的", "{{a}}") + one(k[5], "小美的", "{{b}}"), css))

# ---------- 碰杯、喝酒 ----------
css, k = load("SimpleClink")
css = one(css, "@keyframes lvl{0%,65%{transform:none}75%,96%{transform:translateY(37px)}", "@keyframes lvl{0%,65%{transform:none}75%,96%{transform:translateY(var(--a))}")
css = one(css, "@keyframes lvr{0%,65%{transform:none}75%,96%{transform:translateY(52px)}", "@keyframes lvr{0%,65%{transform:none}75%,96%{transform:translateY(var(--b))}")
g = k[0]
for nm, v in (("lvl", "a"), ("lvr", "b")):
    g, c = re.subn(rf'(<g class="t" style="animation-name: {nm};)[^"]*">(<path[^>]*?) fill="#f3a9ba"(></path>)(<path[^>]*?) fill="#fbd9e0"(></path>)',
                   rf'\1">\2 style="fill: var(--c{v}); transition: fill .4s"\3\4 fill="#fff" opacity=".55"\5', g)
    assert c == 1, nm
S["clink"] = dict(d=4.8, **pack("clink", g, css))
css, k = load("S03Deal")
g = k[2]
for i, (nm, y) in enumerate((("a1", 67), ("a3", 52), ("a5", 37))):
    css = one(css, f"@keyframes {nm}{{", f"@keyframes c{i}{{0%,100%{{color:var(--c{i})}}}}\n@keyframes {nm}{{")
    m = re.search(rf"@keyframes {nm}\{{(?:0|1).*?\n", css)
    css = css.replace(m[0], m[0].replace(f"translateY({y}px)", f"translateY(var(--v{i}))"))
    g, c = re.subn(rf'<g class="t" style="animation-name: {nm};[^"]*">(<path[^>]*?) fill="#f3a9ba"(></path>)(<path[^>]*?) fill="#fbd9e0"(></path>)',
                   rf'<g class="t" style="animation-name: {nm}, c{i}">\1 fill="currentColor"\2\3 fill="#fff" opacity=".55"\4', g)
    assert c == 1, nm
# 酒有顏色，認得出來：左右兩杯要真的換位置，不能繞一圈又回到原位
for sg in ("", "-"):
    css = one(css, f"68%{{transform:translateX({sg}117px)}}75%,100%{{transform:none}}", f"68%{{transform:translateX({sg}117px)}}75%,100%{{transform:translateX({sg}234px)}}")
labs = "".join(re.sub(r">[^<]*</div>$", f">{{{{l{i}}}}}</div>", x) for i, x in enumerate(k[3:6]))
print("洗亂", [l for l in css.split("\n") if "keyframes" in l and "fk" not in l])
assert labs.count("font-size: 26px") == 3
S["deal"] = dict(d=4.2, **pack("deal", g + labs.replace("font-size: 26px", "font-size: 36px"), css))  # 只剩數字，放大；跟 page.html 的 .lbl 一樣大
css, k = load("SimpleResult")
for nm in ("lu", "ld"):
    m = re.search(rf"@keyframes {nm}\{{(.*?)\}}\n", css)
    s = m[1]
    v = lambda n: re.escape(n)
    sg = 1 if nm == "lu" else -1
    a, b = f"translateY({-7 * sg}px)", f"translateY({-11 * sg}px)"
    assert s.count(a) >= 2 and s.count(b) == 1, (nm, s)
    s = s.replace(a, f"translateY(calc(var(--l0)*{sg}px))").replace(b, f"translateY(calc((var(--l0) - 4)*{sg}px))")
    css = css.replace(m[0], f"@keyframes {nm}{{{s}}}\n")
g = k[3].replace("#f3a9ba", "var(--wp)").replace("#fbd9e0", "var(--wh)")
g = fills(g)
txt = one(k[4], "阿凱喝", "{{who}}") + k[5] + one(one(k[6], "半杯", "{{amt}}"), "font-size: 168px", "font-size: {{fs}}px").replace("#f3a9ba", "var(--wp)")
S["drink"] = dict(d=6, **pack("drink", k[2] + g + txt, css))
b = kids(k[9][k[9].index(">") + 1:k[9].rindex("</div>")])
S["drinkb"] = dict(d=6, **pack("drinkb", b[0], css))

# ---------- 詭計：卡牌落下、彈指、燒掉 ----------
css, k = load("SimpleTrick")
part = [x for x in k if re.search(r'class="(lit|sh|cd|ha|du)\b|class="ha"', x[:4000]) and 'class="up"' not in x[:200]]
e1 = [x for x in k if 'class="lit"' in x[:60] or 'class="sh"' in x or 'class="cd"' in x[:60] or 'class="ha"' in x]
assert len(e1) == 4, len(e1)
S["e1"] = dict(d=8.5, **pack("e1", "".join(e1), css))
for n, b in ((2, "K01Two"), (3, "K02Three")):
    css, k = load(b)
    S[f"e{n}"] = dict(d=8.5, **pack(f"e{n}", k[1] + k[2], css))
css, k = load("K01Two")
S["boom"] = dict(d=8.5, **pack("boom", k[3] + k[4] + k[5], css))
RULES = dict(x2="T1Double", x3="T2Triple", spirit="T3Spirit", fight="T4Fight", arm="T5Arm", blind="T6Blind", curse="SimpleTrick",
             decree="T8Decree", chaos="T9Chaos", fog="TAFog", limit="TBLimit", slip="TCSlip", hang="TDHang", tax="TETax")
for r, b in RULES.items():
    css, k = load(b)
    drop = lambda x: 'class="lit"' in x[:60] or 'class="sk"' in x[:60] or 'class="sh"' in x or 'class="cd"' in x[:60] or 'class="ha"' in x or 'class="up"' in x[:60]
    up = [x for x in k if 'class="up"' in x[:60]]
    assert len(up) == 2, b
    rest = [x for x in k if not drop(x)]
    # 有些特效的 class 剛好也叫 cd（落下的卡），上面已經用開頭的位置分開了
    S["r-" + r] = dict(d=8.5, t=up[0][up[0].index(">") + 1:up[0].rindex("</div>")], **pack("r-" + r, "".join(rest), css))

# ---------- 圖示、吧台俯視 ----------
_, k = load("S15Deck")
deck = "".join(k)
icons = re.findall(r'<svg aria-hidden="true" width="28" height="28" viewBox="0 0 44 44"[^>]*>(.*?)</svg>', deck, re.S)
assert len(icons) == 10, len(icons)
ICON = dict(zip(("look", "liver", "both", "ice", "spill", "flip", "wash", "dbl", "bell", "kiss"), icons))
_, k = load("S01Home")
sign = [x for x in k if "<h1" in x[:4]] + [x for x in k if x.startswith("<svg") and "M92 72V104" in x]
assert len(sign) == 2
sv = sign[1]
cut = sv.index("<g><g transform") if "<g><g transform" in sv else sv.index("<g transform")
sign = sv[:cut] + "</svg>" + sign[0]
_, k = load("S16Hot")
wood = k[0][k[0].index(">") + 1:]
wood = wood[:wood.index('<path d="M13 414')]

# 滿版的底色：螢幕比 390:716 還扁時，左右多出來的 --ex 也要蓋到
EX = "calc(-20px - var(--ex))"  # 多 20px 是給震動用的，晃的時候邊邊才不會露出來
n = 0
for v in S.values():
    h = v["html"]
    for a, b in (("position: absolute; inset: 0; background:", f"position: absolute; inset: -20px {EX}; background:"),
                 ("left: 0; right: 0; top: 0; height: 430px", f"left: {EX}; right: {EX}; top: 0; height: 430px"),
                 ("left: 0; right: 0; top: 226px; height: 52px", f"left: {EX}; right: {EX}; top: 226px; height: 52px"),
                 ("M-10-10H400V206Q195 250-10 206Z", "M-60-60H450V206Q195 250-60 206Z"),
                 ("M-10 860H400V300Q195 256-10 300Z", "M-60 900H450V300Q195 256-60 300Z"),
                 ("M0 0H214V478H0Z", "M-60 0H214V478H-60Z"),
                 ("M-40 424q30-16", "M-100 424q30-16 60 0q30-16"), ("M-40 434q30-14", "M-100 434q30-14 60 0q30-14"), ("V500H-40Z", "V500H-100Z"),
                 ('class="r-hang-xb" x="0" y="0" width="390"', 'class="r-hang-xb" x="-60" y="0" width="510"')):
        n += h.count(a)
        h = h.replace(a, b)
    v["html"] = h
assert n == 26, n

out = "/* 由 design/extract.py 從設計稿產生，不要直接改 */\nconst Scenes=" + json.dumps(dict(S=S, ICON=ICON, wood=wood, sign=sign), ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/") + ";\n"
(HERE.parent / "src" / "scenes.js").write_text(out, encoding="utf-8")
print({k: round(len(v["css"] + v["html"]) / 1000, 1) for k, v in S.items()}, "共", round(len(out.encode()) / 1000), "KB")
bad = {k: set(re.findall(r"animation-name: ([\w-]+)", v["html"])) - set(re.findall(r"@keyframes ([\w-]+)", v["css"])) for k, v in S.items()}
print("缺動畫：", {k: v for k, v in bad.items() if v})
